// The host's side of a multiplayer game (MP1, MP2). The host's browser runs the world as in the
// single-player game; this module only watches it and talks to the guests:
//   - snapshots of the moving world to every guest (NET.snapshotHz), keyframes to new guests
//   - the slow state (colony, base, research) every few seconds
//   - MP2: each guest's body is a player of the host's sim (GameState.players). The guest's reports
//     (pose, controls, gear) become the PeerFrames of the sim's steps, its shots `peerShot`
//     commands (hit-tested where the zombies were when the guest saw them), its commands are run
//     as that player. Back to each guest goes what the sim keeps about its body (a SelfMsg with its
//     own events), and the world's events to everyone.

import type { Command, CommandType } from '../core/commands.ts';
import { PERSONAL_EVENTS, type EventBus, type GameEvent, type GameEventType } from '../core/events.ts';
import { continuationFrame, type GameState, type InputFrame, type PeerFrame, type PlayerState } from '../core/types.ts';
import { BALANCE } from '../data/balance.ts';
import { NET } from '../data/net.ts';
import { WEAPON_ORDER } from '../data/weapons.ts';
import { BIN, type BossMsg, type GearMsg, type PinMsg, type SelfMsg, type ShotMsg } from './protocol.ts';
import { decodeInput, SnapshotEncoder, type PeerPose } from './snapshot.ts';
import { encodeStateBytes, statePayload } from './sync.ts';

/**
 * Events every guest sees and hears, tagged with the room id of the player they concern (`pid`; the
 * host's own get the host's id). Each guest's personal events (PERSONAL_EVENTS) go to that guest only.
 */
export const FORWARDED_EVENTS: ReadonlySet<GameEventType> = new Set<GameEventType>([
  'bulletHit', 'zombieKilled', 'defenderFired', 'structureDamaged', 'structureDestroyed', 'structureBuilt',
  'hordeWarning', 'hordeArrived', 'raidStarted', 'raidEnded', 'techCompleted', 'eraAdvanced', 'survivorHired',
  'survivorDied', 'expeditionReturned', 'outpostFounded', 'outpostLost', 'travelStarted', 'travelArrived',
  // MP2
  'peerShot', 'mateDown', 'mateBack', 'colonyLog', 'gunshotHeard',
  // MP4: someone joined (or came back): everyone hears it
  'mateJoined',
  // C1: the host's companions are seen and heard by everyone
  'companionShot', 'companionHurt', 'companionChanged',
  // MP3: proposals to move the party
  'proposalMade', 'proposalEnded',
  // N1: the night in bed (everyone sleeps together)
  'sleepStarted', 'sleepEnded', 'sleepVote',
  // V1: the people under the party's protection
  'rescued', 'rescuedLeft', 'rescuedWalked', 'rescuedJoined', 'rescuedLost',
  // B1: the prefecture boss (everyone fights it; its fall counts for everyone)
  'bossWoke', 'bossHit', 'bossAttack', 'bossImpact', 'bossPhase', 'bossReset', 'bossBodyDown', 'bossDefeated', 'prefConquered',
]);

/**
 * Commands a guest may give (MP1): the shared colony, run as that guest. MP3: everyone may run the
 * colony, the base, research, expeditions and the pedlar (same stores; applied in the order they
 * reach the host — the second of two clashing ones is refused, a later setting replaces an earlier).
 * Travel becomes a proposal to everyone, speed a vote (sim/world/proposals.ts, sim/time.ts).
 */
export const GUEST_COMMANDS: ReadonlySet<CommandType> = new Set<CommandType>([
  'assignJob', 'hire', 'dismiss', 'buyFood', 'buySupply', 'sendExpedition', 'setPolicy', 'placeBlueprint',
  'cancelStructure', 'setStructurePriority', 'upgradeOutpost', 'assignGarrison', 'startResearch', 'setAllocation',
  // MP3: the party's journeys and the clock, by agreement
  'travel', 'mpVote', 'setSpeed',
  // G1: an outpost's orders (the sim checks that the guest stands in its cell)
  'outpostRoles', 'outpostPriority', 'outpostHire',
  // MP2: run as the guest's own body (its pack, its weapons)
  'resupply', 'craft', 'rackStore', 'rackTake', 'peerFall',
]);

/** The ids of the slots, the weapon in the hands: changes the host's sim made to a guest's weapons show here. */
const gearSig = (p: PlayerState): string => `${p.loadout.active}|${p.loadout.slots.map((s) => s?.id ?? '').join(',')}|${p.weapon.id}`;

/** A guest as the host knows it. */
export interface RemotePeer {
  id: number;
  name: string;
  /** MP4: the player's mark (who they were in a saved game). */
  mark?: string;
  online: boolean;
  /** Latest pose received, and the pose drawn (eased towards it). */
  pose: PeerPose | null;
  shown: PeerPose | null;
  /** Latest controls (MP2: E and the knife act through the host's sim). */
  input: InputFrame | null;
  /** Inputs received (e2e / stats). */
  inputs: number;
  // --- MP2 ---
  /** One-shot presses since the sim last took this guest's controls. */
  knife: boolean;
  interact: boolean;
  /** The body's `warp` the guest last reported. */
  warp: number;
  /** A gear report waiting for the next sim step, and the guest's spending counters it carries. */
  gear: GearMsg | null;
  spent: number;
  spentArrows: number;
  /** Spending counters the sim has taken (sent back so that the guest can reconcile its rounds). */
  ack: number;
  ackArrows: number;
  /** Version of the guest's weapons: bumped when the host's sim changed them; the guest's reports count only once it has the same. */
  rev: number;
  sig: string;
  /** The guest's personal events since the last SelfMsg. */
  events: GameEvent[];
  selfT: number;
  /** Shots and gear messages received (e2e). */
  shots: number;
  /** performance.now() until which the guest's weapons are not taken from its reports. */
  holdUntil: number;
}

export interface HostLink {
  send(bytes: Uint8Array): void;
}

export function poseOf(id: number, p: PlayerState): PeerPose {
  return {
    id,
    pos: [p.pos[0], p.pos[1], p.pos[2]],
    yaw: p.yaw,
    pitch: p.pitch,
    stance: p.stance,
    scoped: p.scoped,
    dead: p.hp <= 0 || p.aim.deadT > 0,
    hp: p.hp,
    weapon: WEAPON_ORDER.indexOf(p.weapon.id),
  };
}

export class HostSession {
  readonly peers = new Map<number, RemotePeer>();
  private enc = new SnapshotEncoder();
  private seq = 0;
  private lastSnap = -Infinity;
  private lastMeta = -Infinity;
  private lastCells = -Infinity;
  private metaSoon = Infinity;
  private keysFor = new Set<number>();
  private keyAll = false;
  private cellsDue = false;
  private area = '';
  private day = -1;
  private events: GameEvent[] = [];
  private out: Promise<void> = Promise.resolve();
  private off: () => void;
  private state: GameState | null = null;
  private remainsSig = '';
  /** B1: the boss as last sent (sent again only when it changed). */
  private bossSig = '';
  private mpSig = '';
  /** MP4: the host's game is under way (a guest who joins now is a late one). */
  private playing = false;
  /** Pins of everyone (shown by the UI and the renderers; MP2). */
  readonly pins: PinMsg[] = [];
  /** Bytes of the last messages of each kind (stats, e2e). */
  readonly sizes = { snap: 0, key: 0, keyRaw: 0, meta: 0, metaRaw: 0, snaps: 0, keys: 0, metas: 0, self: 0, selfs: 0 };
  /** Main-thread ms of the last snapshot / meta serialisation (perf checks). */
  readonly cost = { snapMs: 0, metaMs: 0, keyMs: 0 };
  /** Recent snapshot costs; `cost.snapMs` is their median so one GC pause does not decide a perf check. */
  private readonly snapTimes: number[] = [];

  private readonly link: HostLink;
  private readonly selfId: () => number;
  private readonly apply: (cmd: Command, from: number) => void;
  private readonly onPin: (pin: PinMsg) => void;

  constructor(link: HostLink, selfId: () => number, events: EventBus, apply: (cmd: Command, from: number) => void, onPin: (pin: PinMsg) => void = () => {}) {
    this.link = link;
    this.selfId = selfId;
    this.apply = apply;
    this.onPin = onPin;
    // tap: also the guests' personal events, which the host's own listeners never see.
    this.off = events.tap((e) => this.onEvent(e));
  }

  private onEvent(e: GameEvent): void {
    if (this.onlineGuests() === 0) return;
    if (PERSONAL_EVENTS.has(e.type)) {
      if (e.pid === undefined) {
        // The host's own shot: the guests see and hear it like any other player's.
        if (e.type === 'shotFired') this.events.push({ type: 'peerShot', pos: e.pos, dir: e.dir, weapon: e.weapon, pid: this.selfId() });
        return;
      }
      const peer = this.peers.get(e.pid);
      if (peer?.online) peer.events.push(e);
      return;
    }
    if (!FORWARDED_EVENTS.has(e.type)) return;
    this.events.push(e.pid === undefined ? { ...e, pid: this.selfId() } : e);
  }

  dispose(): void {
    this.off();
  }

  onlineGuests(): number {
    let n = 0;
    for (const p of this.peers.values()) if (p.online) n++;
    return n;
  }

  /** A guest (re)connected: it gets a keyframe and a full snapshot. MP4: `mark` — who it was in a saved game. */
  joined(id: number, name: string, mark?: string): void {
    const p = this.peers.get(id);
    if (p) {
      p.online = true;
      p.name = name;
      if (mark) p.mark = mark;
    } else {
      this.peers.set(id, {
        id, name, mark, online: true, pose: null, shown: null, input: null, inputs: 0, knife: false, interact: false, warp: 0,
        gear: null, spent: 0, spentArrows: 0, ack: 0, ackArrows: 0, rev: 0, sig: '', events: [], selfT: -Infinity, shots: 0, holdUntil: 0,
      });
    }
    // A guest that comes back starts its counters again (a fresh page).
    Object.assign(this.peers.get(id)!, { spent: 0, spentArrows: 0, ack: 0, ackArrows: 0, gear: null, warp: 0, events: [] });
    this.keysFor.add(id);
    this.apply({ type: 'mpPeer', peer: id, name, online: true, mark: mark || undefined, late: this.playing }, 0);
    for (const pin of this.pins) this.sendPin(pin, id);
  }

  left(id: number, gone: boolean): void {
    if (gone) this.peers.delete(id);
    else {
      const p = this.peers.get(id);
      if (p) p.online = false;
    }
    this.apply({ type: 'mpPeer', peer: id, name: '', online: false, gone }, 0);
  }

  /** The host's game started: its own seat in the sim and everyone already in the room. */
  seat(name: string, mark?: string): void {
    this.playing = true;
    this.apply({ type: 'mpSetup', self: this.selfId(), name, mark: mark || undefined }, 0);
    for (const p of this.peers.values()) this.apply({ type: 'mpPeer', peer: p.id, name: p.name, online: p.online, mark: p.mark }, 0);
  }

  /** MP4: the game to watch from now on (its first messages go out with the next frame). */
  watch(state: GameState): void {
    this.state = state;
  }

  /**
   * The guests' reports for the next sim step (by room id). Presses, gear and the shots' spending
   * go into the first step after they arrived; later steps of the frame get the held controls only.
   */
  peerFrames(): Record<string, PeerFrame> {
    const out: Record<string, PeerFrame> = {};
    for (const p of this.peers.values()) {
      if (!p.online || !p.pose || !p.input) continue;
      const input = continuationFrame(p.input);
      input.knife = p.knife;
      input.interact = p.interact;
      p.knife = p.interact = false;
      const q = p.pose;
      const f: PeerFrame = { input, warp: p.warp, pose: { pos: [q.pos[0], q.pos[1], q.pos[2]], yaw: q.yaw, pitch: q.pitch, stance: q.stance, scoped: q.scoped } };
      const g = p.gear;
      if (g) {
        // A command of the guest's that may change its weapons is on its way into the sim: its report
        // must not undo the change (sendSelf sees it and the guest takes it over).
        const fresh = g.rev === p.rev && performance.now() >= p.holdUntil;
        f.gear = {
          weapon: fresh ? g.weapon : undefined, loadout: fresh ? g.loadout : undefined,
          spent: Math.max(0, g.spent - p.ack), spentArrows: Math.max(0, g.arrows - p.ackArrows),
        };
        p.ack = Math.max(p.ack, g.spent);
        p.ackArrows = Math.max(p.ackArrows, g.arrows);
        if (fresh) p.sig = `${g.loadout.active}|${g.loadout.slots.map((s) => s?.id ?? '').join(',')}|${g.weapon.id}`;
        p.gear = null;
      }
      out[String(p.id)] = f;
    }
    return out;
  }

  /** MP3: the host's own command for the shared state: the guests see its result soon (not at the next 2 s). */
  hostCommand(): void {
    this.metaSoon = Math.min(this.metaSoon, performance.now() + NET.metaAfterCommandMs);
  }

  /** A pin of the host's own (sent to everyone). */
  pin(pin: PinMsg): void {
    this.addPin(pin);
    this.sendPin(pin, 0);
  }

  private addPin(pin: PinMsg): void {
    const i = this.pins.findIndex((p) => p.from === pin.from);
    if (i >= 0) this.pins.splice(i, 1);
    if (pin.kind !== 'clear') this.pins.push(pin);
  }

  private sendPin(pin: PinMsg, route: number): void {
    if (this.onlineGuests() === 0) return;
    this.queue(() => this.link.send(jsonFrame(route, BIN.pin, pin)));
  }

  /** The world changed hands (a new game started): every guest needs it again. */
  restart(): void {
    this.keyAll = true;
    this.enc.reset();
  }

  binary(bytes: Uint8Array): void {
    const from = bytes[0]!;
    const kind = bytes[1];
    const peer = this.peers.get(from);
    if (kind === BIN.input) {
      if (!peer) return;
      const m = decodeInput(bytes);
      peer.pose = m.pose;
      peer.input = m.input;
      peer.warp = m.warp;
      peer.knife ||= m.input.knife;
      peer.interact ||= m.input.interact;
      peer.inputs++;
      peer.shown ??= { ...m.pose, pos: [...m.pose.pos] };
    } else if (kind === BIN.command) {
      const cmd = parseJson<Command>(bytes);
      if (!cmd || !GUEST_COMMANDS.has(cmd.type)) return;
      if (peer && (cmd.type === 'craft' || cmd.type === 'rackStore' || cmd.type === 'rackTake')) peer.holdUntil = performance.now() + NET.gearHoldMs;
      this.apply({ ...cmd, pid: from }, from);
      this.metaSoon = Math.min(this.metaSoon, performance.now() + NET.metaAfterCommandMs);
    } else if (kind === BIN.shot) {
      const m = parseJson<ShotMsg>(bytes);
      if (!peer || !m || !Array.isArray(m.d) || m.warp < (this.state?.players?.[String(from)]?.warp ?? 0)) return;
      peer.shots++;
      // Where the zombies were when the guest saw them: its picture is this far behind the host's clock.
      const speed = this.state?.time.speed ?? 1;
      const steps = ((performance.now() - m.vt) / 1000) * 60 * speed;
      const rewind = Math.max(0, Math.min(BALANCE.multiplayer.historySteps - 2, Math.round(Number.isFinite(steps) ? steps : 0)));
      this.apply({ type: 'peerShot', pid: from, weapon: String(m.w), origin: m.o, dirs: m.d, rewind }, from);
    } else if (kind === BIN.gear) {
      const m = parseJson<GearMsg>(bytes);
      if (!peer || !m || !m.weapon || !m.loadout) return;
      // Spending adds up; the newest weapons win.
      peer.gear = m;
    } else if (kind === BIN.pin) {
      const m = parseJson<PinMsg>(bytes);
      if (!peer || !m) return;
      const pin: PinMsg = { ...m, from, name: peer.name };
      this.addPin(pin);
      this.sendPin(pin, 0);
      this.onPin(pin);
    } else if (kind === BIN.ping) {
      const back = bytes.slice();
      back[0] = from;
      back[1] = BIN.pong;
      this.link.send(back);
    }
  }

  /** Bodies of the guests to draw (eased towards where the sim has them). */
  bodies(realDt: number): { pose: PeerPose; name: string }[] {
    const k = 1 - Math.exp(-NET.peerSmoothing * realDt);
    const out: { pose: PeerPose; name: string }[] = [];
    const t = this.state?.tactical;
    for (const p of this.peers.values()) {
      const body = this.state?.players?.[String(p.id)];
      const pose = body && t && body.cell === t.cell ? poseOf(p.id, body) : p.pose;
      if (!p.online || !pose) continue;
      const s = (p.shown ??= { ...pose, pos: [...pose.pos] });
      const far = Math.abs(pose.pos[0] - s.pos[0]) + Math.abs(pose.pos[2] - s.pos[2]) > 8;
      for (let i = 0; i < 3; i++) s.pos[i] = far ? pose.pos[i]! : s.pos[i]! + (pose.pos[i]! - s.pos[i]!) * k;
      let dy = pose.yaw - s.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      s.yaw += dy * k;
      s.pitch += (pose.pitch - s.pitch) * k;
      s.stance = pose.stance;
      s.scoped = pose.scoped;
      s.dead = pose.dead;
      s.hp = pose.hp;
      s.weapon = pose.weapon;
      out.push({ pose: s, name: p.name });
    }
    return out;
  }

  /** What the sim keeps about each guest's body, to that guest (NET.selfHz, at once when it has news). */
  private sendSelf(state: GameState, now: number): void {
    for (const peer of this.peers.values()) {
      const p = state.players?.[String(peer.id)];
      if (!peer.online || !p) continue;
      const sig = gearSig(p);
      if (sig !== peer.sig) {
        if (peer.sig) peer.rev++; // the host's sim changed its weapons: the guest takes them over
        peer.sig = sig;
      }
      if (now - peer.selfT < 1000 / NET.selfHz && peer.events.length === 0) continue;
      peer.selfT = now;
      const msg: SelfMsg = {
        hp: p.hp, inv: p.inv, arrows: p.loadout.arrows, ack: peer.ack, ackArrows: peer.ackArrows, stats: p.stats,
        deadT: p.aim.deadT, hurtT: p.aim.hurtT, knifeT: p.aim.knifeT, interactT: p.aim.interactT, interactId: p.aim.interactId,
        infectedUntil: p.infectedUntil, cell: p.cell, warp: p.warp ?? 0, rev: peer.rev, ev: peer.events,
      };
      if (p.reviveAt !== undefined) msg.reviveAt = p.reviveAt;
      if ((p.warp ?? 0) > peer.warp) {
        msg.pos = [p.pos[0], p.pos[1], p.pos[2]];
        msg.yaw = p.yaw;
      }
      if (peer.rev > 0) {
        msg.weapon = p.weapon;
        msg.loadout = p.loadout;
      }
      peer.events = [];
      const bytes = jsonFrame(peer.id, BIN.self, msg);
      this.sizes.self = bytes.length;
      this.sizes.selfs++;
      this.queue(() => this.link.send(bytes));
    }
  }

  /** Every frame after the sim: send what is due. `speed` is the speed the host runs at. */
  frame(state: GameState, speed: number): void {
    this.state = state;
    if (this.onlineGuests() === 0) {
      this.events.length = 0;
      return;
    }
    const now = performance.now();
    this.sendSelf(state, now);
    // Bodies' packs (MP2) are part of the slow state: a fall or a looting reaches the others soon.
    const rs = (state.tactical?.remains ?? []).map((r) => `${r.id}:${Object.values(r.inv).reduce((a, n) => a + (n ?? 0), 0)}`).join(',');
    if (rs !== this.remainsSig) {
      this.remainsSig = rs;
      this.metaSoon = Math.min(this.metaSoon, now + NET.metaAfterCommandMs);
    }
    // MP3: a proposal, a vote or a speed choice reaches everyone at once (whoever made it).
    const ms = (state.mp ? JSON.stringify(state.mp) : '') + (state.sleep ? `|sleep:${state.sleep.until}` : ''); // N1: and the night in bed
    if (ms !== this.mpSig) {
      this.mpSig = ms;
      this.metaSoon = Math.min(this.metaSoon, now + NET.metaAfterCommandMs);
    }
    const t = state.tactical;
    const area = `${t?.cell ?? -1}:${t?.mapSeed ?? 0}:${state.world.travel ? 1 : 0}`;
    if (area !== this.area) {
      this.area = area;
      this.keyAll = true;
    }
    if (state.time.day !== this.day) {
      this.day = state.time.day;
      this.cellsDue = true;
    }
    if (now - this.lastCells > NET.cellsSeconds * 1000) this.cellsDue = true;
    if (now - this.lastSnap < 1000 / NET.snapshotHz) return;
    this.lastSnap = now;

    let full = false;
    if (this.keyAll || this.keysFor.size) {
      this.bossSig = ''; // B1: the boss follows the keyframe
      const t0 = performance.now();
      const route = this.keyAll || this.keysFor.size > 1 ? 0 : [...this.keysFor][0]!;
      const json = new TextEncoder().encode(JSON.stringify(statePayload(state, 'key', true)));
      this.cost.keyMs = performance.now() - t0;
      this.queueState(json, route, 'key');
      this.keyAll = false;
      this.keysFor.clear();
      this.lastMeta = now;
      this.lastCells = now;
      this.cellsDue = false;
      this.metaSoon = Infinity;
      full = true;
    }

    const t0 = performance.now();
    const players: PeerPose[] = [poseOf(this.selfId(), state.player)];
    for (const p of this.peers.values()) {
      if (!p.online) continue;
      const body = state.players?.[String(p.id)];
      const pose = body && body.cell === t?.cell ? poseOf(p.id, body) : p.pose;
      if (pose) players.push(pose);
    }
    const snap = this.enc.encode(state, {
      seq: this.seq++, hostTime: now, full, speed: speed === 0 ? 0 : state.time.speed, players, events: this.events, farTurn: this.seq % NET.farEvery === 0,
      hostId: this.selfId(),
    });
    this.events = [];
    this.snapTimes.push(performance.now() - t0);
    if (this.snapTimes.length > 9) this.snapTimes.shift();
    const sorted = [...this.snapTimes].sort((a, b) => a - b);
    this.cost.snapMs = sorted[sorted.length >> 1]!;
    this.sizes.snap = snap.length;
    this.sizes.snaps++;
    this.queue(() => this.link.send(snap));
    this.sendBoss(state);

    if (now - this.lastMeta >= NET.metaSeconds * 1000 || now >= this.metaSoon) {
      const t1 = performance.now();
      const json = new TextEncoder().encode(JSON.stringify(statePayload(state, 'meta', this.cellsDue)));
      this.cost.metaMs = performance.now() - t1;
      if (this.cellsDue) this.lastCells = now;
      this.cellsDue = false;
      this.lastMeta = now;
      this.metaSoon = Infinity;
      this.queueState(json, 0, 'meta');
    }
  }

  /** B1: the area's boss (not part of the snapshots or the slow state), whenever it changed. */
  private sendBoss(state: GameState): void {
    const t = state.tactical;
    if (!t?.bosses || t.bosses.length === 0) return;
    const msg: BossMsg = { cell: t.cell, seed: t.mapSeed, bosses: t.bosses, shots: t.bossShots ?? [] };
    const text = JSON.stringify(msg);
    if (text === this.bossSig) return;
    this.bossSig = text;
    const bytes = new TextEncoder().encode(text);
    const out = new Uint8Array(bytes.length + 2);
    out[0] = 0;
    out[1] = BIN.boss;
    out.set(bytes, 2);
    this.queue(() => this.link.send(out));
  }

  /** Keep the order of everything sent: a keyframe is compressed before the snapshots after it go out. */
  private queue(fn: () => void | Promise<void>): void {
    this.out = this.out.then(fn).catch((err: unknown) => console.warn('[net] send failed', err));
  }

  private queueState(json: Uint8Array, route: number, kind: 'key' | 'meta'): void {
    this.queue(async () => {
      const { frames, raw } = await encodeStateBytes(json, route);
      let size = 0;
      for (const f of frames) {
        size += f.length;
        this.link.send(f);
      }
      if (kind === 'key') {
        this.sizes.key = size;
        this.sizes.keyRaw = raw;
        this.sizes.keys++;
      } else {
        this.sizes.meta = size;
        this.sizes.metaRaw = raw;
        this.sizes.metas++;
      }
    });
  }
}

function parseJson<T>(bytes: Uint8Array): T | null {
  try {
    return JSON.parse(new TextDecoder().decode(bytes.subarray(2))) as T;
  } catch {
    return null;
  }
}

/** A JSON message as a binary frame: route, kind, then the text. */
export function jsonFrame(route: number, kind: number, msg: unknown): Uint8Array {
  const text = new TextEncoder().encode(JSON.stringify(msg));
  const out = new Uint8Array(text.length + 2);
  out[0] = route;
  out[1] = kind;
  out.set(text, 2);
  return out;
}
