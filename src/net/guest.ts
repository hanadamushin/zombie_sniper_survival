// A guest's side of a multiplayer game (MP1). The guest does not run the world: it keeps a mirror
// GameState built from the host's keyframes and slow-state messages, and moves the zombies,
// corpses, survivors, bullets and other players of that mirror from the host's snapshots, drawn
// NET.interpDelayMs behind the host's clock so that motion is interpolated between two records.
// The guest's own body walks locally on its own copy of the map (the same seed gives the same
// terrain and buildings) and is reported to the host. MP1: the guest only watches and walks;
// MP2 lets it fight.

import type { Command } from '../core/commands.ts';
import type { EventBus, GameEvent } from '../core/events.ts';
import { continuationFrame, createInitialState, type Bullet, type Corpse, type GameState, type InputFrame, type Zombie } from '../core/types.ts';
import { BALANCE } from '../data/balance.ts';
import { NET } from '../data/net.ts';
import { mapOf } from '../sim/tactical/area.ts';
import { updatePlayer } from '../sim/tactical/player.ts';
import { lookScale } from '../sim/tactical/weapon.ts';
import { BIN } from './protocol.ts';
import { poseOf } from './host.ts';
import { decodeSnapshot, encodeInput, WALK_PERIOD, Writer, type BulletRec, type PeerPose, type Snapshot, type ZombieRec } from './snapshot.ts';
import { decodeState, StateAssembler, type StatePayload } from './sync.ts';

const FIXED = BALANCE.time.fixedStep;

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
  private peers = new Map<number, { track: Track; pose: PeerPose }>();
  private bullets: { rec: BulletRec; t: number }[] = [];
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
  readonly stats = { snaps: 0, keys: 0, metas: 0, rtt: NaN, lastSnapAt: 0, cell: -1, hostSpeed: 1 };
  /** The host's own body (and the other guests'): drawn. */
  readonly bodies: { pose: PeerPose; name: string }[] = [];
  names = new Map<number, string>();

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
    } else if (kind === BIN.pong) {
      const t = new DataView(bytes.buffer, bytes.byteOffset + 2, 8).getFloat64(0);
      this.stats.rtt = performance.now() - t;
    }
  }

  /** A command from the UI or the input layer of the guest. */
  command(cmd: Command): void {
    const text = new TextEncoder().encode(JSON.stringify(cmd));
    const out = new Uint8Array(text.length + 2);
    out[1] = BIN.command;
    out.set(text, 2);
    this.deps.send(out);
  }

  // -------------------------------------------------------------------------------------------
  // Slow state
  // -------------------------------------------------------------------------------------------

  private applyState(p: StatePayload): void {
    if (this.stopped) return;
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
    const sameArea = prev?.tactical && s.tactical && prev.tactical.cell === s.tactical.cell && prev.tactical.mapSeed === s.tactical.mapSeed;
    if (prev && sameArea) {
      s.player = prev.player;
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
      s.player = me;
    }
    s.player.cell = host.cell;
    s.mode = s.world.travel ? 'world' : prev && prev.mode !== 'menu' ? prev.mode : 'tactical';
    if (prev) for (const [k, v] of Object.entries(prev.flags)) if (k.startsWith('seen.')) s.flags[k] = v;
    this.zombies.clear();
    this.zombieList = [];
    this.corpses.clear();
    this.survivors.clear();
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

    this.bullets = sn.bullets.map((rec) => ({ rec, t: sn.hostTime }));
    for (const e of sn.events) this.pending.push({ t: sn.hostTime, e });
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
    // --- own body: the same walking as the single-player game, on the local copy of the map ---
    this.look.dx += input.lookDX;
    this.look.dy += input.lookDY;
    if (map && m.mode === 'tactical' && !m.world.travel) {
      this.acc = Math.min(this.acc + realDt, FIXED * 8);
      let first = true;
      while (this.acc >= FIXED) {
        this.acc -= FIXED;
        updatePlayer(m.player, map, first ? input : continuationFrame(input), FIXED, lookScale(m.player));
        const p = m.player.pos;
        p[0] = Math.max(1, Math.min(map.size - 1, p[0]));
        p[2] = Math.max(1, Math.min(map.size - 1, p[2]));
        if (first) consumed();
        first = false;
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
    // --- bullets: straight on from their last record ---
    if (m.tactical) {
      const list: Bullet[] = [];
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
    // --- events, when the picture reaches them ---
    if (this.pending.length) {
      let n = 0;
      while (n < this.pending.length && this.pending[n]!.t <= rt) this.deps.events.emit(this.pending[n++]!.e);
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
      this.deps.send(encodeInput(poseOf(this.deps.selfId(), m), frame));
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
