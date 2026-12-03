// The host's side of a multiplayer game (MP1). The host's browser runs the world as in the
// single-player game; this module only watches it and talks to the guests:
//   - snapshots of the moving world to every guest (NET.snapshotHz), keyframes to new guests
//   - the slow state (colony, base, research) every few seconds
//   - guests' poses (shown as bodies) and their controls (kept for MP2), their commands (applied)
// MP1: guests do not take part in the fighting yet (MP2 puts them into the sim).

import type { Command, CommandType } from '../core/commands.ts';
import type { EventBus, GameEvent, GameEventType } from '../core/events.ts';
import type { GameState, InputFrame } from '../core/types.ts';
import { NET } from '../data/net.ts';
import { WEAPON_ORDER } from '../data/weapons.ts';
import { BIN } from './protocol.ts';
import { decodeInput, SnapshotEncoder, type PeerPose } from './snapshot.ts';
import { encodeStateBytes, statePayload } from './sync.ts';

/** Events the guests see and hear (the shooter's own effects — recoil, camera kick — are not among them). */
export const FORWARDED_EVENTS: ReadonlySet<GameEventType> = new Set<GameEventType>([
  'bulletHit', 'zombieKilled', 'defenderFired', 'structureDamaged', 'structureDestroyed', 'structureBuilt',
  'hordeWarning', 'hordeArrived', 'raidStarted', 'raidEnded', 'techCompleted', 'eraAdvanced', 'survivorHired',
  'survivorDied', 'expeditionReturned', 'outpostFounded', 'outpostLost', 'travelStarted', 'travelArrived',
]);

/** Commands a guest may give the shared colony (MP1). Travel and speed wait for MP3's agreement rules. */
export const GUEST_COMMANDS: ReadonlySet<CommandType> = new Set<CommandType>([
  'assignJob', 'hire', 'dismiss', 'buyFood', 'buySupply', 'sendExpedition', 'setPolicy', 'placeBlueprint',
  'cancelStructure', 'setStructurePriority', 'upgradeOutpost', 'assignGarrison', 'startResearch', 'setAllocation',
]);

/** A guest as the host knows it. */
export interface RemotePeer {
  id: number;
  name: string;
  online: boolean;
  /** Latest pose received, and the pose drawn (eased towards it). */
  pose: PeerPose | null;
  shown: PeerPose | null;
  /** Latest controls (MP2 drives the guest's body with these). */
  input: InputFrame | null;
  /** Inputs received (e2e / stats). */
  inputs: number;
}

export interface HostLink {
  send(bytes: Uint8Array): void;
}

export function poseOf(id: number, state: GameState): PeerPose {
  const p = state.player;
  return {
    id,
    pos: [p.pos[0], p.pos[1], p.pos[2]],
    yaw: p.yaw,
    pitch: p.pitch,
    stance: p.stance,
    scoped: p.scoped,
    dead: p.hp <= 0,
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
  /** Bytes of the last messages of each kind (stats, e2e). */
  readonly sizes = { snap: 0, key: 0, keyRaw: 0, meta: 0, metaRaw: 0, snaps: 0, keys: 0, metas: 0 };
  /** Main-thread ms of the last snapshot / meta serialisation (perf checks). */
  readonly cost = { snapMs: 0, metaMs: 0, keyMs: 0 };

  private readonly link: HostLink;
  private readonly selfId: () => number;
  private readonly apply: (cmd: Command, from: number) => void;

  constructor(link: HostLink, selfId: () => number, events: EventBus, apply: (cmd: Command, from: number) => void) {
    this.link = link;
    this.selfId = selfId;
    this.apply = apply;
    this.off = events.onAny((e) => {
      if (!FORWARDED_EVENTS.has(e.type) || this.onlineGuests() === 0) return;
      // The host's kills are not the guest's own (no hit stop, no kill mark there).
      this.events.push(e.type === 'zombieKilled' && e.by === 'player' ? { ...e, by: -this.selfId() } : e);
    });
  }

  dispose(): void {
    this.off();
  }

  onlineGuests(): number {
    let n = 0;
    for (const p of this.peers.values()) if (p.online) n++;
    return n;
  }

  /** A guest (re)connected: it gets a keyframe and a full snapshot. */
  joined(id: number, name: string): void {
    const p = this.peers.get(id);
    if (p) {
      p.online = true;
      p.name = name;
    } else this.peers.set(id, { id, name, online: true, pose: null, shown: null, input: null, inputs: 0 });
    this.keysFor.add(id);
  }

  left(id: number, gone: boolean): void {
    if (gone) this.peers.delete(id);
    else {
      const p = this.peers.get(id);
      if (p) p.online = false;
    }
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
      peer.inputs++;
      peer.shown ??= { ...m.pose, pos: [...m.pose.pos] };
    } else if (kind === BIN.command) {
      let cmd: Command;
      try {
        cmd = JSON.parse(new TextDecoder().decode(bytes.subarray(2))) as Command;
      } catch {
        return;
      }
      if (!cmd || !GUEST_COMMANDS.has(cmd.type)) return;
      this.apply(cmd, from);
      this.metaSoon = Math.min(this.metaSoon, performance.now() + NET.metaAfterCommandMs);
    } else if (kind === BIN.ping) {
      const back = bytes.slice();
      back[0] = from;
      back[1] = BIN.pong;
      this.link.send(back);
    }
  }

  /** Bodies of the guests to draw (eased). */
  bodies(realDt: number): { pose: PeerPose; name: string }[] {
    const k = 1 - Math.exp(-NET.peerSmoothing * realDt);
    const out: { pose: PeerPose; name: string }[] = [];
    for (const p of this.peers.values()) {
      if (!p.online || !p.pose || !p.shown) continue;
      const s = p.shown;
      const far = Math.abs(p.pose.pos[0] - s.pos[0]) + Math.abs(p.pose.pos[2] - s.pos[2]) > 8;
      for (let i = 0; i < 3; i++) s.pos[i] = far ? p.pose.pos[i]! : s.pos[i]! + (p.pose.pos[i]! - s.pos[i]!) * k;
      let dy = p.pose.yaw - s.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      s.yaw += dy * k;
      s.pitch += (p.pose.pitch - s.pitch) * k;
      s.stance = p.pose.stance;
      s.scoped = p.pose.scoped;
      s.dead = p.pose.dead;
      s.hp = p.pose.hp;
      s.weapon = p.pose.weapon;
      out.push({ pose: s, name: p.name });
    }
    return out;
  }

  /** Every frame after the sim: send what is due. `speed` is the speed the host runs at. */
  frame(state: GameState, speed: number): void {
    if (this.onlineGuests() === 0) {
      this.events.length = 0;
      return;
    }
    const now = performance.now();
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
    const players: PeerPose[] = [poseOf(this.selfId(), state)];
    for (const p of this.peers.values()) if (p.online && p.pose) players.push(p.pose);
    const snap = this.enc.encode(state, {
      seq: this.seq++, hostTime: now, full, speed: speed === 0 ? 0 : state.time.speed, players, events: this.events, farTurn: this.seq % NET.farEvery === 0,
    });
    this.events = [];
    this.cost.snapMs = performance.now() - t0;
    this.sizes.snap = snap.length;
    this.sizes.snaps++;
    this.queue(() => this.link.send(snap));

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
