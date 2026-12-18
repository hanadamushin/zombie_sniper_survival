// A guest's side of a multiplayer game (MP1, MP2). The guest does not run the world: it keeps a
// mirror GameState built from the host's keyframes and slow-state messages, and moves the zombies,
// corpses, survivors, bullets and other players of that mirror from the host's snapshots, drawn
// NET.interpDelayMs behind the host's clock so that motion is interpolated between two records.
// The guest's own body walks locally on its own copy of the map (the same seed gives the same
// terrain and buildings) and is reported to the host. MP2: the guest also aims, fires, reloads and
// switches weapons locally (the feel of the gun stays without delay); its shots go to the host,
// whose sim hit-tests them against where the zombies were in the guest's picture. Everything else
// about the body (health, pack, death, revival, the knife, E) is the host's: a SelfMsg brings it.

import type { Command } from '../core/commands.ts';
import type { EventBus, GameEvent } from '../core/events.ts';
import { continuationFrame, createInitialState, emptyInputFrame, type Bullet, type Corpse, type GameState, type InputFrame, type Zombie } from '../core/types.ts';
import { BALANCE } from '../data/balance.ts';
import { NET } from '../data/net.ts';
import type { SimContext } from '../sim/system.ts';
import { mapOf } from '../sim/tactical/area.ts';
import { raycastWorld } from '../sim/tactical/collision.ts';
import { fallDamage } from '../sim/tactical/combat.ts';
import { updateLoadout, weaponDef } from '../sim/tactical/loadout.ts';
import { updatePlayer } from '../sim/tactical/player.ts';
import { syncGround } from '../sim/build/ground.ts';
import { setCompanionMirror, type CompanionPose } from '../sim/tactical/companions.ts';
import { presentIds, setMateMirror, type MateView } from '../sim/tactical/party.ts';
import { lookScale, updateWeapon } from '../sim/tactical/weapon.ts';
import { BIN, type BossMsg, type GearMsg, type PinMsg, type SelfMsg, type ShotMsg } from './protocol.ts';
import { jsonFrame, poseOf } from './host.ts';
import { decodeSnapshot, encodeInput, WALK_PERIOD, Writer, type BulletRec, type CompanionRec, type PeerPose, type Snapshot, type ZombieRec } from './snapshot.ts';
import { decodeState, StateAssembler, type StatePayload } from './sync.ts';

const FIXED = BALANCE.time.fixedStep;
const NO_CONTROLS = Object.freeze(emptyInputFrame());

/** Commands a guest applies to its own mirror (its view, its tutorial notes); everything else goes to the host. */
export const LOCAL_COMMANDS: ReadonlySet<string> = new Set(['setMode', 'markSeen']);

/** One moving thing between two records: values at host times t0 and t1. */
interface Track {
  t0: number;
  t1: number;
  a: number[];
  b: number[];
}

const lerpAngle = (a: number, b: number, k: number): number => {
  let d = b - a;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return a + d * k;
};

function push(track: Track | undefined, t: number, v: number[], interval: number): Track {
  if (!track) return { t0: t, t1: t, a: v, b: v };
  // It stood still for a while (not sent): it starts moving one interval before this record.
  const t0 = t - track.t1 > interval * 2.5 ? t - interval : track.t1;
  return { t0, t1: t, a: track.b, b: v };
}

/** Values of a track at host time rt; `angles` / `walks` are the indexes that wrap. */
function sample(tr: Track, rt: number, out: number[], angles: readonly number[] = [], walks: readonly number[] = []): void {
  const span = tr.t1 - tr.t0;
  let k = span > 0 ? (rt - tr.t0) / span : 1;
  // A little past the last record: keep going for NET.extrapolateMs, then hold.
  k = Math.max(0, Math.min(k, span > 0 ? 1 + NET.extrapolateMs / span : 1));
  for (let i = 0; i < tr.b.length; i++) {
    const a = tr.a[i]!;
    const b = tr.b[i]!;
    if (angles.includes(i)) out[i] = lerpAngle(a, b, k);
    else if (walks.includes(i)) {
      let d = b - a;
      if (d < -WALK_PERIOD / 2) d += WALK_PERIOD;
      else if (d > WALK_PERIOD / 2) d -= WALK_PERIOD;
      out[i] = a + d * k;
    } else out[i] = a + (b - a) * k;
  }
}

interface ZombieEntry {
  track: Track;
  rec: ZombieRec;
  obj: Zombie;
}

function zombieObject(r: ZombieRec): Zombie {
  return {
    id: r.id, kind: r.kind, pos: [r.x, r.y, r.z], yaw: r.yaw, hp: 1, state: r.state, target: null, crippled: r.crippled,
    t: 0, vy: 0, goal: [r.x, r.z], lost: 0, cd: 0, flinch: 0, detourT: 0, detourSide: 1, stuck: 0, detours: 0, free: 0,
    stair: 0, stairAt: 0, corpseSeen: 0, corpseId: 0, headshot: r.headshot, walk: r.walk, pace: 1,
  };
}

export interface GuestDeps {
  /** Send a binary message to the host. */
  send(bytes: Uint8Array): void;
  selfId(): number;
  /** A keyframe arrived: this mirror is now the game to show (main.start). */
  world(mirror: GameState): void;
  events: EventBus;
  /** A pin arrived (MP2). */
  pin?(pin: PinMsg): void;
}

export class GuestSession {
  mirror: GameState | null = null;
  private assembler = new StateAssembler();
  private chain: Promise<void> = Promise.resolve();
  private zombies = new Map<number, ZombieEntry>();
  private zombieList: Zombie[] = [];
  private zombiesDirty = false;
  private corpses = new Map<number, Corpse>();
  private corpsesDirty = false;
  private survivors = new Map<number, Track>();
  /** C1: the host's companions (survivor id): where they go and what they do. */
  private mates = new Map<number, { track: Track; rec: CompanionRec }>();
  private matePoses = new Map<number, CompanionPose>();
  private peers = new Map<number, { track: Track; pose: PeerPose }>();
  private bullets: { rec: BulletRec; t: number }[] = [];
  /** MP2: the guest's own bullets, flying in its own picture until they hit something static. */
  private own: { b: Bullet; t: number; stop: number }[] = [];
  /** MP2: rounds / arrows loaded on this page since it joined; the weapons' version; the body's warp. */
  private spent = 0;
  private spentArrows = 0;
  private rev = 0;
  private warp = 0;
  private gearKey = '';
  private gearT = 0;
  private latch = { knife: false, interact: false };
  private localEvents: GameEvent[] = [];
  private pending: { t: number; e: GameEvent }[] = [];
  private offsets: number[] = [];
  private offset = 0;
  private acc = 0;
  private sendT = 0;
  private pingT = 0;
  private look = { dx: 0, dy: 0 };
  private lastSeq = -1;
  private stopped = false;
  /** Latest snapshot facts (status line, e2e). */
  readonly stats = { snaps: 0, keys: 0, metas: 0, rtt: NaN, lastSnapAt: 0, cell: -1, hostSpeed: 1, selfs: 0, shots: 0 };
  /** The host's own body (and the other guests'): drawn. */
  readonly bodies: { pose: PeerPose; name: string }[] = [];
  names = new Map<number, string>();
  /** MP4: when the fallen players come back (room id -> absolute game minute), from the slow state. */
  private revive: Record<string, number> = {};

  private readonly deps: GuestDeps;

  constructor(deps: GuestDeps) {
    this.deps = deps;
  }

  /** The room ended: nothing that is still on its way (a keyframe being unpacked) is applied any more. */
  stop(): void {
    this.stopped = true;
  }

  binary(bytes: Uint8Array): void {
    if (this.stopped) return;
    const kind = bytes[1];
    if (kind === BIN.snap) {
      const snap = decodeSnapshot(bytes);
      this.chain = this.chain.then(() => this.applySnap(snap));
    } else if (kind === BIN.state) {
      const whole = this.assembler.add(bytes);
      if (!whole) return;
      const decoded = decodeState(whole);
      this.chain = this.chain.then(async () => this.applyState(await decoded)).catch((err: unknown) => console.warn('[net] bad state', err));
    } else if (kind === BIN.self) {
      const m = parseJson<SelfMsg>(bytes);
      if (m) this.applySelf(m);
    } else if (kind === BIN.pin) {
      const m = parseJson<PinMsg>(bytes);
      if (m && m.from !== this.deps.selfId()) this.deps.pin?.(m);
    } else if (kind === BIN.boss) {
      const m = parseJson<BossMsg>(bytes);
      if (m) this.chain = this.chain.then(() => this.applyBoss(m));
    } else if (kind === BIN.pong) {
      const t = new DataView(bytes.buffer, bytes.byteOffset + 2, 8).getFloat64(0);
      this.stats.rtt = performance.now() - t;
    }
  }

  /** B1: the host's boss in the area both are in. */
  private applyBoss(m: BossMsg): void {
    const t = this.mirror?.tactical;
    if (this.stopped || !t || t.cell !== m.cell || t.mapSeed !== m.seed) return;
    t.bosses = m.bosses;
    t.bossShots = m.shots;
  }

  /** A command from the UI or the input layer of the guest. */
  command(cmd: Command): void {
    this.deps.send(jsonFrame(0, BIN.command, cmd));
  }

  /** A pin of this player's (MP2): to the host, which passes it on. */
  pin(pin: PinMsg): void {
    this.deps.send(jsonFrame(0, BIN.pin, pin));
  }

  /** An event of the host's world as this guest sees it: its own (pid = its id) lose the tag. */
  private emit(e: GameEvent): void {
    const self = this.deps.selfId();
    if (e.pid === self) {
      if (e.type === 'peerShot') return; // the guest fired it: shown and heard already
      const { pid: _pid, ...own } = e;
      this.deps.events.emit(own as GameEvent);
    } else this.deps.events.emit(e);
  }

  // -------------------------------------------------------------------------------------------
  // MP2: the guest's body as the host's sim keeps it
  // -------------------------------------------------------------------------------------------

  private applySelf(msg: SelfMsg): void {
    const m = this.mirror;
    if (this.stopped || !m) return;
    this.stats.selfs++;
    const me = m.player;
    me.hp = msg.hp;
    me.inv = { ...(msg.inv as GameState['player']['inv']) };
    // Rounds the guest has loaded since the host counted are not in the host's figure yet.
    me.inv.ammo = Math.max(0, (msg.inv.ammo ?? 0) - Math.max(0, this.spent - msg.ack));
    me.stats = { ...msg.stats };
    me.aim.deadT = msg.deadT;
    me.aim.interactT = msg.interactT;
    me.aim.interactId = msg.interactId;
    // Timers that count down here too: a fresher (larger) value means something happened.
    if (msg.hurtT > me.aim.hurtT + 0.05) me.aim.hurtT = msg.hurtT;
    if (msg.knifeT > me.aim.knifeT + 0.05) me.aim.knifeT = msg.knifeT;
    me.infectedUntil = msg.infectedUntil;
    if (msg.reviveAt !== undefined) me.reviveAt = msg.reviveAt;
    else delete me.reviveAt;
    if (msg.cell >= 0) me.cell = msg.cell;
    if (msg.warp > this.warp) {
      this.warp = msg.warp;
      me.warp = msg.warp;
      if (msg.pos) {
        me.pos = [msg.pos[0], msg.pos[1], msg.pos[2]];
        me.vel = [0, 0, 0];
        me.yaw = msg.yaw ?? me.yaw;
        me.aim.airPeak = null;
        if (msg.deadT <= 0) me.stance = 'stand';
      }
    }
    if (msg.rev > this.rev && msg.weapon && msg.loadout) {
      this.rev = msg.rev;
      me.weapon = { ...msg.weapon, boltT: 0, reloadT: 0 };
      me.loadout = { ...msg.loadout, slots: msg.loadout.slots.map((x) => (x ? { ...x } : null)), switchT: 0, next: null };
    }
    me.loadout.arrows = Math.max(0, msg.arrows - Math.max(0, this.spentArrows - msg.ackArrows));
    if (msg.ev.length) {
      for (const e of msg.ev as GameEvent[]) this.emit(e);
      this.deps.events.flush();
    }
  }

  // -------------------------------------------------------------------------------------------
  // Slow state
  // -------------------------------------------------------------------------------------------

  private applyState(p: StatePayload): void {
    if (this.stopped) return;
    this.revive = p.revive ?? {};
    if (p.kind === 'key') {
      this.stats.keys++;
      this.applyKey(p);
    } else {
      this.stats.metas++;
      this.applyMeta(p);
    }
  }

  private applyKey(p: StatePayload): void {
    const s = p.state as GameState;
    const prev = this.mirror;
    const host = s.player;
    // MP2: the guest's own body as the host's sim has it; the others are drawn from the snapshots.
    const mine = s.players?.[String(this.deps.selfId())];
    delete s.players;
    const sameArea = prev?.tactical && s.tactical && prev.tactical.cell === s.tactical.cell && prev.tactical.mapSeed === s.tactical.mapSeed;
    if (prev && sameArea) {
      s.player = prev.player;
    } else if (mine && s.tactical && mine.cell === s.tactical.cell) {
      s.player = mine;
      this.warp = Math.max(this.warp, mine.warp ?? 0);
      this.own = [];
    } else {
      // A fresh body beside the host's.
      const me = JSON.parse(JSON.stringify(host)) as GameState['player'];
      const a = (this.deps.selfId() * 2.1) % (Math.PI * 2);
      me.pos = [host.pos[0] + Math.cos(a) * NET.joinOffset, host.pos[1], host.pos[2] + Math.sin(a) * NET.joinOffset];
      me.vel = [0, 0, 0];
      me.scoped = false;
      // MP1: the guest's body only walks; it starts fresh even when the host's is hurt or down.
      const fresh = createInitialState(0, s.difficulty).player;
      me.hp = fresh.hp;
      me.stamina = fresh.stamina;
      me.winded = false;
      me.breath = fresh.breath;
      me.infectedUntil = null;
      me.aim = fresh.aim;
      me.stance = 'stand';
      if (mine) {
        // Not placed in this area by the host's sim yet: its pack and weapons are the sim's all the same.
        me.inv = mine.inv;
        me.weapon = mine.weapon;
        me.loadout = mine.loadout;
        me.stats = mine.stats;
        me.hp = mine.hp;
      } else {
        me.inv = fresh.inv;
        me.weapon = fresh.weapon;
        me.loadout = fresh.loadout;
        me.stats = fresh.stats;
      }
      delete me.reviveAt;
      me.id = this.deps.selfId();
      s.player = me;
    }
    s.player.cell = host.cell;
    s.mode = s.world.travel ? 'world' : prev && prev.mode !== 'menu' ? prev.mode : 'tactical';
    if (prev) for (const [k, v] of Object.entries(prev.flags)) if (k.startsWith('seen.')) s.flags[k] = v;
    this.zombies.clear();
    this.zombieList = [];
    this.corpses.clear();
    this.survivors.clear();
    this.mates.clear();
    this.bullets = [];
    this.zombiesDirty = this.corpsesDirty = true;
    if (s.tactical) {
      s.tactical.zombies = [];
      s.tactical.corpses = [];
      s.tactical.bullets = [];
    }
    this.mirror = s;
    this.deps.world(s);
  }

  private applyMeta(p: StatePayload): void {
    const m = this.mirror;
    if (!m) return;
    const s = p.state;
    m.seed = s.seed ?? m.seed;
    if (s.rng) m.rng = s.rng;
    if (s.rngStreams) m.rngStreams = s.rngStreams;
    if (s.nextId !== undefined) m.nextId = s.nextId;
    if (s.difficulty !== undefined) m.difficulty = s.difficulty;
    if (s.colony) m.colony = s.colony;
    if (s.build) m.build = s.build;
    if (s.research) m.research = s.research;
    if (s.world) m.world = p.cells ? s.world : { ...s.world, cells: m.world.cells };
    if (s.mp) m.mp = s.mp; // MP3: speeds, proposals, who is here
    // N1: the night in bed (absent: everyone is awake).
    if (s.sleep) m.sleep = s.sleep;
    else delete m.sleep;
    if (s.flags) {
      const seen = Object.entries(m.flags).filter(([k]) => k.startsWith('seen.'));
      m.flags = { ...s.flags };
      for (const [k, v] of seen) m.flags[k] = v;
    }
    const t = m.tactical;
    const h = s.tactical;
    if (t && h && t.cell === h.cell && t.mapSeed === h.mapSeed) {
      // Everything but the moving things, which the snapshots keep.
      const { zombies: _z, corpses: _c, bullets: _b, ...rest } = h;
      Object.assign(t, rest);
    }
    if (m.world.travel && m.mode === 'tactical') m.mode = 'world';
  }

  // -------------------------------------------------------------------------------------------
  // Snapshots
  // -------------------------------------------------------------------------------------------

  private applySnap(sn: Snapshot): void {
    if (this.stopped) return;
    const now = performance.now();
    if (sn.seq <= this.lastSeq && sn.seq > this.lastSeq - 1000) return; // stale
    this.lastSeq = sn.seq;
    this.stats.snaps++;
    this.stats.lastSnapAt = now;
    this.stats.cell = sn.cell;
    this.stats.hostSpeed = sn.time.speed;
    // Clock: the snapshot that travelled fastest tells how far ahead the host's clock is.
    this.offsets.push(sn.hostTime - now);
    if (this.offsets.length > 40) this.offsets.shift();
    this.offset = Math.max(...this.offsets);

    const m = this.mirror;
    if (!m) return;
    m.time.day = sn.time.day;
    m.time.minute = sn.time.minute;
    m.time.sub = sn.time.sub;
    m.time.speed = (sn.time.speed === 0 || sn.time.speed === 3 || sn.time.speed === 10 ? sn.time.speed : 1) as GameState['time']['speed'];

    const interval = 1000 / NET.snapshotHz;
    const selfId = this.deps.selfId();
    const seenPeers = new Set<number>();
    for (const p of sn.players) {
      if (p.id === selfId) continue;
      seenPeers.add(p.id);
      const e = this.peers.get(p.id);
      const v = [p.pos[0], p.pos[1], p.pos[2], p.yaw, p.pitch];
      this.peers.set(p.id, { track: push(e?.track, sn.hostTime, v, interval), pose: { ...p, pos: [...p.pos] } });
    }
    for (const id of [...this.peers.keys()]) if (!seenPeers.has(id)) this.peers.delete(id);

    const t = m.tactical;
    if (!t || t.cell !== sn.cell || t.mapSeed !== sn.mapSeed) return; // a keyframe for the new area is on its way

    if (sn.full) {
      const keep = new Set(sn.zombies.changed.map((z) => z.id));
      for (const id of this.zombies.keys()) if (!keep.has(id)) this.zombies.delete(id);
      const keepC = new Set(sn.corpses.changed.map((c) => c.id));
      for (const id of this.corpses.keys()) if (!keepC.has(id)) this.corpses.delete(id);
      this.zombiesDirty = this.corpsesDirty = true;
    }
    for (const r of sn.zombies.changed) {
      const e = this.zombies.get(r.id);
      const v = [r.x, r.y, r.z, r.yaw, r.walk];
      if (e) {
        e.track = push(e.track, sn.hostTime, v, interval);
        e.rec = r;
      } else {
        this.zombies.set(r.id, { track: push(undefined, sn.hostTime, v, interval), rec: r, obj: zombieObject(r) });
        this.zombiesDirty = true;
      }
    }
    for (const id of sn.zombies.removed) if (this.zombies.delete(id)) this.zombiesDirty = true;

    for (const c of sn.corpses.changed) {
      this.corpses.set(c.id, {
        id: c.id, pos: [c.x, c.y, c.z], ears: c.ears, expiresDay: m.time.day + 1, expiresMinute: m.time.minute,
        kind: c.kind, yaw: c.yaw, headshot: c.headshot, crippled: c.crippled,
      });
      this.corpsesDirty = true;
    }
    for (const id of sn.corpses.removed) if (this.corpses.delete(id)) this.corpsesDirty = true;

    for (const s of sn.survivors.changed) this.survivors.set(s.id, push(this.survivors.get(s.id), sn.hostTime, [s.x, s.z], interval));
    for (const id of sn.survivors.removed) this.survivors.delete(id);

    const mates = new Set<number>();
    for (const c of sn.companions) {
      mates.add(c.id);
      this.mates.set(c.id, { track: push(this.mates.get(c.id)?.track, sn.hostTime, [c.x, c.y, c.z, c.yaw, c.pitch], interval), rec: c });
    }
    for (const id of [...this.mates.keys()]) if (!mates.has(id)) this.mates.delete(id);

    this.bullets = sn.bullets.filter((b) => b.owner !== selfId).map((rec) => ({ rec, t: sn.hostTime }));
    for (const e of sn.events) {
      if (e.pid === selfId && e.type === 'peerShot') continue;
      this.pending.push({ t: sn.hostTime, e });
    }
  }

  /** Host time the guest draws now. */
  renderTime(): number {
    return performance.now() + this.offset - NET.interpDelayMs;
  }

  // -------------------------------------------------------------------------------------------
  // Every frame
  // -------------------------------------------------------------------------------------------

  /**
   * Move the guest's own body, place every mirrored thing at the render time, report the pose.
   * Returns the interpolation factor of the body's fixed steps (for the camera).
   */
  frame(m: GameState, realDt: number, input: InputFrame, consumed: () => void): number {
    const map = mapOf(m);
    // P2: the base's felled trees and levelled sites (the host's `build`) on the local copy of the map.
    if (map) syncGround(m, map);
    // --- own body: the same walking as the single-player game, on the local copy of the map ---
    this.look.dx += input.lookDX;
    this.look.dy += input.lookDY;
    const me = m.player;
    // E and the knife act on the host: a press between two reports is kept for the next one.
    this.latch.knife ||= input.knife;
    this.latch.interact ||= input.interact;
    if (map && m.mode === 'tactical' && !m.world.travel) {
      // MP3: the body keeps the room's pace (x3 when everyone chose it; still when everyone paused).
      const pace = m.time.speed;
      this.acc = Math.min(this.acc + realDt * pace, FIXED * 8 * Math.max(1, pace));
      let first = true;
      while (this.acc >= FIXED) {
        this.acc -= FIXED;
        const dead = me.aim.deadT > 0 || me.hp <= 0;
        const step = dead ? NO_CONTROLS : first ? input : continuationFrame(input);
        // MP3: over an open edge as in single-player (updatePlayer keeps the shut ones): the host's sim
        // then takes the whole party into the next cell (sim/tactical/peers.ts partyCross).
        updatePlayer(me, map, step, FIXED, lookScale(me), weaponDef(me.weapon.id).moveMul);
        if (!dead) {
          const fall = fallDamage(me, map);
          if (fall > 0) this.command({ type: 'peerFall', amount: fall });
          this.weaponStep(m, step);
        }
        if (me.aim.hurtT > 0) me.aim.hurtT = Math.max(0, me.aim.hurtT - FIXED);
        if (me.aim.knifeT > 0) me.aim.knifeT = Math.max(0, me.aim.knifeT - FIXED);
        if (first) consumed();
        first = false;
      }
      if (this.localEvents.length) {
        for (const e of this.localEvents) this.deps.events.emit(e);
        this.localEvents.length = 0;
        this.deps.events.flush();
      }
    } else consumed();

    const rt = this.renderTime();
    const v: number[] = [0, 0, 0, 0, 0];
    // --- zombies ---
    if (this.zombiesDirty && m.tactical) {
      this.zombieList = [...this.zombies.values()].map((e) => e.obj);
      m.tactical.zombies = this.zombieList;
      this.zombiesDirty = false;
    }
    for (const e of this.zombies.values()) {
      sample(e.track, rt, v, [3], [4]);
      const z = e.obj;
      const r = e.rec;
      z.pos[0] = v[0]!;
      z.pos[1] = v[1]!;
      z.pos[2] = v[2]!;
      z.yaw = v[3]!;
      z.walk = v[4]!;
      z.kind = r.kind;
      z.state = r.state;
      z.crippled = r.crippled;
      z.headshot = r.headshot;
      if (r.raid) z.raid = true;
      if (r.state === 'down') z.t = r.aux;
      else z.flinch = r.aux;
    }
    if (this.corpsesDirty && m.tactical) {
      m.tactical.corpses = [...this.corpses.values()].sort((a, b) => a.id - b.id);
      this.corpsesDirty = false;
    }
    // --- survivors of the base ---
    if (this.survivors.size) {
      const sv = [0, 0];
      for (const s of m.colony.survivors) {
        const tr = this.survivors.get(s.id);
        if (!tr) continue;
        sample(tr, rt, sv);
        s.pos[0] = sv[0]!;
        s.pos[1] = sv[1]!;
      }
    }
    // --- C1: the host's companions (their slow state comes with the colony in the meta messages) ---
    if (m.tactical) {
      this.matePoses.clear();
      // V1: and the people under protection, who walk with them.
      const walkers = m.colony.rescued?.length ? [...m.colony.survivors, ...m.colony.rescued] : m.colony.survivors;
      for (const s of walkers) {
        const e = s.party ? this.mates.get(s.id) : undefined;
        if (!e || !s.party) continue;
        sample(e.track, rt, v, [3]);
        const cp = s.party;
        cp.pos = [v[0]!, v[1]!, v[2]!];
        cp.yaw = v[3]!;
        cp.cell = m.tactical.cell;
        s.hp = e.rec.hp;
        const r = e.rec;
        this.matePoses.set(s.id, {
          id: s.id, pos: cp.pos, yaw: cp.yaw, aimYaw: cp.yaw, aimPitch: v[4]!, aiming: r.aiming, moving: r.moving,
          running: r.running, shotT: r.shotT, task: r.task, reloading: r.reloading,
        });
      }
      setCompanionMirror(m.tactical, this.matePoses);
    }
    // --- bullets: straight on from their last record; the guest's own from its own copy ---
    if (m.tactical) {
      const list: Bullet[] = [];
      const nowS = performance.now();
      this.own = this.own.filter((o) => {
        const dt = (nowS - o.t) / 1000;
        const b = o.b;
        const speed = Math.hypot(b.vel[0], b.vel[1], b.vel[2]);
        if (dt > NET.ownBulletSeconds || speed * dt > o.stop) return false;
        list.push({ ...b, pos: [b.pos[0] + b.vel[0] * dt, b.pos[1] + b.vel[1] * dt - 0.5 * b.gravity * dt * dt, b.pos[2] + b.vel[2] * dt], dist: speed * dt });
        return true;
      });
      for (const b of this.bullets) {
        const dt = (rt - b.t) / 1000;
        if (dt > 0.25) continue;
        const r = b.rec;
        const speed = Math.hypot(r.vel[0], r.vel[1], r.vel[2]);
        list.push({
          id: 0, pos: [r.pos[0] + r.vel[0] * dt, r.pos[1] + r.vel[1] * dt, r.pos[2] + r.vel[2] * dt], vel: r.vel, pierceLeft: 0, dmgMul: 1, life: 1,
          dist: r.dist + speed * dt, drag: 0, gravity: 0, weapon: '', pierceFactor: 0, maxRange: 0, lastHit: null,
        });
      }
      m.tactical.bullets = list;
    }
    // --- other players ---
    this.bodies.length = 0;
    for (const [id, p] of this.peers) {
      sample(p.track, rt, v, [3]);
      const pose: PeerPose = { ...p.pose, pos: [v[0]!, v[1]!, v[2]!], yaw: v[3]!, pitch: v[4]! };
      this.bodies.push({ pose, name: this.names.get(id) ?? `P${id}` });
    }
    // --- MP4: the others for the HUD (compass, party list) ---
    if (m.mp) {
      const self = this.deps.selfId();
      const list: MateView[] = [];
      for (const id of [...presentIds(m), ...Object.keys(m.mp.members).map(Number).filter((id) => m.mp!.members[String(id)]!.away)]) {
        if (id === self) continue;
        const body = this.bodies.find((b) => b.pose.id === id);
        const v: MateView = {
          id, name: m.mp.members[String(id)]?.name ?? this.names.get(id) ?? `P${id}`,
          pos: body ? body.pose.pos : null, hp: body?.pose.hp ?? 0, dead: body?.pose.dead ?? false, away: m.mp.members[String(id)]?.away === true,
        };
        const r = this.revive[String(id)];
        if (r !== undefined) v.reviveAt = r;
        list.push(v);
      }
      setMateMirror(m, list);
    }
    // --- events, when the picture reaches them ---
    if (this.pending.length) {
      let n = 0;
      while (n < this.pending.length && this.pending[n]!.t <= rt) this.emit(this.pending[n++]!.e);
      if (n) {
        this.pending.splice(0, n);
        this.deps.events.flush();
      }
      if (this.pending.length > 500) this.pending.splice(0, this.pending.length - 500);
    }

    // --- report the body and the controls ---
    const now = performance.now();
    if (now - this.sendT >= 1000 / NET.inputHz) {
      this.sendT = now;
      const frame: InputFrame = { ...input, lookDX: this.look.dx, lookDY: this.look.dy };
      this.look.dx = this.look.dy = 0;
      frame.knife = this.latch.knife;
      frame.interact = this.latch.interact;
      this.latch.knife = this.latch.interact = false;
      this.deps.send(encodeInput(poseOf(this.deps.selfId(), me), frame, this.warp));
      this.sendGear(m, now);
    }
    if (now - this.pingT >= NET.pingSeconds * 1000) {
      this.pingT = now;
      const w = new Writer();
      w.u8(0);
      w.u8(BIN.ping);
      w.f64(now);
      this.deps.send(w.done());
    }
    return Math.min(1, this.acc / FIXED);
  }

  /**
   * One fixed step of the guest's own weapons (the same code as the host's sim, on the mirror): new
   * bullets become a ShotMsg; the rounds loaded are counted for the host.
   */
  private weaponStep(m: GameState, input: InputFrame): void {
    const t = m.tactical;
    if (!t) return;
    const me = m.player;
    const ctx: SimContext = { dt: FIXED, input, emit: (e) => void this.localEvents.push(e), prevEvents: [], grid: null, warn: (msg) => console.warn(msg) };
    const ammo0 = me.inv.ammo ?? 0;
    const arrows0 = me.loadout.arrows;
    const shown = t.bullets;
    t.bullets = [];
    updateLoadout(m, ctx);
    updateWeapon(m, ctx); // no area: the noise of the shot is made on the host
    const fresh = t.bullets;
    t.bullets = shown;
    this.spent += Math.max(0, ammo0 - (me.inv.ammo ?? 0));
    this.spentArrows += Math.max(0, arrows0 - me.loadout.arrows);
    if (fresh.length === 0) return;
    const map = mapOf(m);
    const now = performance.now();
    const dirs: [number, number, number][] = [];
    for (const b of fresh) {
      const v = Math.hypot(b.vel[0], b.vel[1], b.vel[2]) || 1;
      const d: [number, number, number] = [b.vel[0] / v, b.vel[1] / v, b.vel[2] / v];
      dirs.push(d);
      const hit = map ? raycastWorld(map, b.pos, d, Math.min(b.maxRange, 600)) : null;
      this.own.push({ b, t: now, stop: hit ? hit.dist : b.maxRange });
    }
    // Pose and gear first, so that the host fires from where the guest stands with what it holds.
    this.deps.send(encodeInput(poseOf(this.deps.selfId(), me), { ...continuationFrame(input), lookDX: 0, lookDY: 0 }, this.warp));
    this.sendGear(m, now, true);
    const f = fresh[0]!;
    const shot: ShotMsg = { w: f.weapon, o: [f.pos[0], f.pos[1], f.pos[2]], d: dirs, vt: this.renderTime(), warp: this.warp };
    this.stats.shots++;
    this.deps.send(jsonFrame(0, BIN.shot, shot));
  }

  /** The guest's weapons to the host, when they changed (and once a second). */
  private sendGear(m: GameState, now: number, force = false): void {
    const me = m.player;
    const w = me.weapon;
    const L = me.loadout;
    const key = `${this.spent}|${this.spentArrows}|${this.rev}|${w.id}:${w.mag}:${w.zeroIdx}:${w.zoom}|${L.active}|${L.next}|${L.slots.map((s) => (s ? `${s.id}:${s.mag}` : '')).join(',')}`;
    if (!force && key === this.gearKey && now - this.gearT < 1000) return;
    this.gearKey = key;
    this.gearT = now;
    const msg: GearMsg = {
      weapon: { ...w }, loadout: { ...L, slots: L.slots.map((s) => (s ? { ...s } : null)) },
      spent: this.spent, arrows: this.spentArrows, rev: this.rev,
    };
    this.deps.send(jsonFrame(0, BIN.gear, msg));
  }

  /** Where the mirror puts a zombie now vs. its last record (e2e: interpolation error). */
  zombieAt(id: number): { shown: [number, number, number]; last: [number, number, number]; lastT: number } | null {
    const e = this.zombies.get(id);
    if (!e) return null;
    return { shown: [e.obj.pos[0], e.obj.pos[1], e.obj.pos[2]], last: [e.rec.x, e.rec.y, e.rec.z], lastT: e.track.t1 };
  }

  zombieCount(): number {
    return this.zombies.size;
  }
}

function parseJson<T>(bytes: Uint8Array): T | null {
  try {
    return JSON.parse(new TextDecoder().decode(bytes.subarray(2))) as T;
  } catch {
    return null;
  }
}
