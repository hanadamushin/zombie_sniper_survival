// Binary codec of the fast game data (MP1): the host's snapshots of the moving world, and the
// guests' pose and controls. Pure (no DOM): unit-tested in tests/net-snapshot.test.ts.
//
// A snapshot carries only what changed since the previous one (zombies, corpses and survivors
// whose quantised record differs), the ids that disappeared, every bullet in flight, the players'
// poses, the clock and the events worth showing. `full` snapshots carry everything (after a
// keyframe: a guest joined, the area changed). Zombies far from every player are refreshed every
// other snapshot (BALANCE_NET.farEvery).

import type { GameEvent } from '../core/events.ts';
import type { Bullet, Corpse, GameState, InputFrame, Stance, Zombie, ZombieKind } from '../core/types.ts';
import { NET } from '../data/net.ts';
import { companionPoses } from '../sim/tactical/companions.ts';
import { BIN, ROUTE_ALL } from './protocol.ts';

export const KINDS: readonly ZombieKind[] = ['walker', 'runner', 'brute', 'crawler'];
export const ZSTATES: readonly Zombie['state'][] = ['wander', 'alert', 'chase', 'attack', 'down'];
export const STANCES: readonly Stance[] = ['stand', 'crouch', 'prone'];

/** Quantisation: horizontal 1/32 m from -512 m, height 1/16 m from -1000 m, angles 1/65536 turn. */
const Q = { xy: 32, xyOff: 512, y: 16, yOff: 1000, walk: 172.5 };
const TAU = Math.PI * 2;
const qx = (v: number): number => Math.max(0, Math.min(65535, Math.round((v + Q.xyOff) * Q.xy)));
const dx = (v: number): number => v / Q.xy - Q.xyOff;
const qy = (v: number): number => Math.max(0, Math.min(65535, Math.round((v + Q.yOff) * Q.y)));
const dy = (v: number): number => v / Q.y - Q.yOff;
const qa = (a: number): number => Math.round((((a % TAU) + TAU) % TAU) / TAU * 65536) & 0xffff;
const da = (v: number): number => (v / 65536) * TAU;
/** Gait distance modulo the common multiple of every kind's stride (render/tactical/zombies.ts), so the phase never jumps. */
const qw = (w: number): number => Math.round(((((w % Q.walk) + Q.walk) % Q.walk) / Q.walk) * 65535) & 0xffff;
const dw = (v: number): number => (v / 65535) * Q.walk;
export const WALK_PERIOD = Q.walk;

// ---------------------------------------------------------------------------------------------
// Byte writer / reader
// ---------------------------------------------------------------------------------------------

export class Writer {
  buf = new Uint8Array(4096);
  view = new DataView(this.buf.buffer);
  n = 0;
  private ensure(k: number): void {
    if (this.n + k <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.n + k) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buf.subarray(0, this.n));
    this.buf = next;
    this.view = new DataView(next.buffer);
  }
  u8(v: number): void { this.ensure(1); this.view.setUint8(this.n, v); this.n += 1; }
  i8(v: number): void { this.ensure(1); this.view.setInt8(this.n, Math.max(-128, Math.min(127, Math.round(v)))); this.n += 1; }
  u16(v: number): void { this.ensure(2); this.view.setUint16(this.n, v); this.n += 2; }
  i16(v: number): void { this.ensure(2); this.view.setInt16(this.n, Math.max(-32768, Math.min(32767, Math.round(v)))); this.n += 2; }
  u32(v: number): void { this.ensure(4); this.view.setUint32(this.n, v >>> 0); this.n += 4; }
  i32(v: number): void { this.ensure(4); this.view.setInt32(this.n, v | 0); this.n += 4; }
  f32(v: number): void { this.ensure(4); this.view.setFloat32(this.n, v); this.n += 4; }
  f64(v: number): void { this.ensure(8); this.view.setFloat64(this.n, v); this.n += 8; }
  bytes(b: Uint8Array): void { this.ensure(b.length); this.buf.set(b, this.n); this.n += b.length; }
  /** Patch a u16 written earlier (counts). */
  setU16(at: number, v: number): void { this.view.setUint16(at, v); }
  done(): Uint8Array { return this.buf.slice(0, this.n); }
}

export class Reader {
  private view: DataView;
  readonly buf: Uint8Array;
  n = 0;
  constructor(buf: Uint8Array) {
    this.buf = buf;
    this.view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  u8(): number { return this.view.getUint8(this.n++); }
  i8(): number { return this.view.getInt8(this.n++); }
  u16(): number { const v = this.view.getUint16(this.n); this.n += 2; return v; }
  i16(): number { const v = this.view.getInt16(this.n); this.n += 2; return v; }
  u32(): number { const v = this.view.getUint32(this.n); this.n += 4; return v; }
  i32(): number { const v = this.view.getInt32(this.n); this.n += 4; return v; }
  f32(): number { const v = this.view.getFloat32(this.n); this.n += 4; return v; }
  f64(): number { const v = this.view.getFloat64(this.n); this.n += 8; return v; }
  bytes(k: number): Uint8Array { const b = this.buf.subarray(this.n, this.n + k); this.n += k; return b; }
  get left(): number { return this.buf.length - this.n; }
}

// ---------------------------------------------------------------------------------------------
// Records
// ---------------------------------------------------------------------------------------------

/** A player's body as everyone else sees it. */
export interface PeerPose {
  id: number;
  pos: [number, number, number];
  yaw: number;
  pitch: number;
  stance: Stance;
  scoped: boolean;
  dead: boolean;
  hp: number;
  /** Index in data/weapons.ts WEAPON_ORDER, -1 unknown. */
  weapon: number;
}

export interface ZombieRec {
  id: number;
  x: number; y: number; z: number;
  yaw: number;
  walk: number;
  kind: ZombieKind;
  state: Zombie['state'];
  crippled: boolean;
  headshot: boolean;
  raid: boolean;
  /** Seconds lying down (state 'down') or of flinch left (otherwise). */
  aux: number;
}

export interface CorpseRec {
  id: number;
  x: number; y: number; z: number;
  yaw: number;
  kind: ZombieKind;
  headshot: boolean;
  crippled: boolean;
  ears: number;
}

export interface SurvivorRec { id: number; x: number; z: number }

/** C1: a companion of the host's party in this area (survivor id). `yaw` / `pitch` as drawn (aim while aiming). */
export interface CompanionRec {
  id: number;
  x: number; y: number; z: number;
  yaw: number;
  pitch: number;
  hp: number;
  aiming: boolean;
  moving: boolean;
  running: boolean;
  reloading: boolean;
  task: 'spot' | 'ears' | null;
  /** Seconds since the last shot (to 25.5). */
  shotT: number;
}

/** `owner`: room id of the player who fired it (0: a defender's or unknown). */
export interface BulletRec { pos: [number, number, number]; vel: [number, number, number]; dist: number; owner: number }

export interface Table<T> { changed: T[]; removed: number[] }

export interface Snapshot {
  seq: number;
  /** Host clock (performance.now) when the snapshot was taken, ms. */
  hostTime: number;
  full: boolean;
  time: { day: number; minute: number; sub: number; speed: number };
  /** Cell and map seed of the host's area (-1: none, on the road). */
  cell: number;
  mapSeed: number;
  players: PeerPose[];
  zombies: Table<ZombieRec>;
  corpses: Table<CorpseRec>;
  survivors: Table<SurvivorRec>;
  /** C1: every companion in the host's area, each snapshot (at most 4). */
  companions: CompanionRec[];
  bullets: BulletRec[];
  events: GameEvent[];
}

// ---------------------------------------------------------------------------------------------
// Host side: change tracking per table
// ---------------------------------------------------------------------------------------------

/** Remembers the last record sent per id; writes only the ones that changed. */
class TableWriter {
  private last = new Map<number, Uint8Array>();
  private seen = new Set<number>();
  private scratch = new Writer();
  private body = new Writer();
  private count = 0;

  begin(): void {
    this.seen.clear();
    this.body.n = 0;
    this.count = 0;
  }
  /** Record one entity: `write` fills its quantised record. `skip`: leave it as it was (not removed, not sent). */
  put(id: number, full: boolean, skip: boolean, write: (w: Writer) => void): void {
    this.seen.add(id);
    const prev = this.last.get(id);
    if (skip && prev && !full) return;
    this.scratch.n = 0;
    write(this.scratch);
    const rec = this.scratch.buf.subarray(0, this.scratch.n);
    if (!full && prev && prev.length === rec.length && prev.every((b, i) => b === rec[i])) return;
    this.last.set(id, rec.slice());
    this.body.u32(id);
    this.body.bytes(rec);
    this.count++;
  }
  /** Changed records, then the ids gone since the last snapshot. */
  end(out: Writer): void {
    out.u16(this.count);
    out.bytes(this.body.buf.subarray(0, this.body.n));
    const gone: number[] = [];
    for (const id of this.last.keys()) if (!this.seen.has(id)) gone.push(id);
    out.u16(gone.length);
    for (const id of gone) {
      this.last.delete(id);
      out.u32(id);
    }
  }
  reset(): void {
    this.last.clear();
  }
}

export interface EncodeOptions {
  seq: number;
  hostTime: number;
  full: boolean;
  /** Effective speed the host runs at (0 paused). */
  speed: number;
  players: PeerPose[];
  events: GameEvent[];
  /** Refresh zombies far from every player this time (true every NET.farEvery-th snapshot). */
  farTurn: boolean;
  /** Room id of the host (owner of its own bullets). */
  hostId?: number;
}

export class SnapshotEncoder {
  private zombies = new TableWriter();
  private corpses = new TableWriter();
  private survivors = new TableWriter();
  private out = new Writer();
  private area = '';

  /** Encode one snapshot of `state`, routed to every guest. */
  encode(state: GameState, o: EncodeOptions): Uint8Array {
    const t = state.tactical;
    const areaKey = t ? `${t.cell}:${t.mapSeed}` : '';
    let full = o.full;
    if (areaKey !== this.area) {
      // Another area: nothing of the old one carries over.
      this.area = areaKey;
      this.zombies.reset();
      this.corpses.reset();
      this.survivors.reset();
      full = true;
    }
    const w = this.out;
    w.n = 0;
    w.u8(ROUTE_ALL);
    w.u8(BIN.snap);
    w.u32(o.seq);
    w.f64(o.hostTime);
    w.u8(full ? 1 : 0);
    w.u32(state.time.day);
    w.u16(state.time.minute);
    w.u16(Math.min(65535, Math.round(state.time.sub * 65535)));
    w.u8(o.speed);
    w.i32(t ? t.cell : -1);
    w.u32(t ? t.mapSeed : 0);

    w.u8(o.players.length);
    for (const p of o.players) writePose(w, p);

    const nearSq = NET.nearRange * NET.nearRange;
    const near = (x: number, z: number): boolean => o.players.some((p) => (p.pos[0] - x) ** 2 + (p.pos[2] - z) ** 2 < nearSq);
    this.zombies.begin();
    for (const z of t?.zombies ?? []) {
      const moving = z.state === 'chase' || z.state === 'attack' || z.state === 'down';
      this.zombies.put(z.id, full, !o.farTurn && !moving && !near(z.pos[0], z.pos[2]), (r) => writeZombie(r, z));
    }
    this.zombies.end(w);

    this.corpses.begin();
    for (const c of t?.corpses ?? []) this.corpses.put(c.id, full, false, (r) => writeCorpse(r, c));
    this.corpses.end(w);

    // Survivors walk about the base only while the host is there.
    this.survivors.begin();
    if (t && t.cell === state.world.homeCell) {
      for (const s of state.colony.survivors) {
        if (s.location.kind !== 'home' || s.status === 'dead' || s.status === 'away') continue;
        this.survivors.put(s.id, full, false, (r) => {
          r.u16(qx(s.pos[0]));
          r.u16(qx(s.pos[1]));
        });
      }
    }
    this.survivors.end(w);

    // C1: the companions (few and always moving: sent whole every time).
    const mates = t ? companionPoses(state) : [];
    w.u8(mates.length);
    for (const q of mates) {
      // V1: the rescued walk with them (their hp is in colony.rescued).
      const s = (q.civil ? state.colony.rescued : state.colony.survivors)?.find((x) => x.id === q.id);
      w.u32(q.id);
      w.u16(qx(q.pos[0]));
      w.u16(qx(q.pos[2]));
      w.u16(qy(q.pos[1]));
      w.u16(qa(q.aiming ? q.aimYaw : q.yaw));
      w.i16(Math.round((q.aiming ? q.aimPitch : 0) * 10000));
      w.u8(Math.max(0, Math.min(255, Math.round(s?.hp ?? 0))));
      w.u8((q.aiming ? 1 : 0) | (q.moving ? 2 : 0) | (q.running ? 4 : 0) | (q.reloading ? 8 : 0) | (q.task === 'spot' ? 16 : q.task === 'ears' ? 32 : 0));
      w.u8(Math.max(0, Math.min(255, Math.round(q.shotT * 10))));
    }

    const bullets = t?.bullets ?? [];
    const nb = Math.min(255, bullets.length);
    w.u8(nb);
    for (let i = 0; i < nb; i++) writeBullet(w, bullets[i]!, o.hostId ?? 0);

    if (o.events.length) {
      const text = new TextEncoder().encode(JSON.stringify(o.events));
      w.u32(text.length);
      w.bytes(text);
    } else w.u32(0);
    return w.done();
  }

  /** Forget what was sent (the next snapshot is full). */
  reset(): void {
    this.area = '';
  }
}

function writePose(w: Writer, p: PeerPose): void {
  w.u8(p.id);
  w.f32(p.pos[0]);
  w.f32(p.pos[1]);
  w.f32(p.pos[2]);
  w.u16(qa(p.yaw));
  w.i16(p.pitch * 10000);
  w.u8(Math.max(0, STANCES.indexOf(p.stance)));
  w.u8((p.scoped ? 1 : 0) | (p.dead ? 2 : 0));
  w.u8(Math.max(0, Math.min(255, Math.round(p.hp))));
  w.i8(p.weapon);
}
function readPose(r: Reader): PeerPose {
  const id = r.u8();
  const pos: [number, number, number] = [r.f32(), r.f32(), r.f32()];
  const yaw = da(r.u16());
  const pitch = r.i16() / 10000;
  const stance = STANCES[r.u8()] ?? 'stand';
  const flags = r.u8();
  const hp = r.u8();
  const weapon = r.i8();
  return { id, pos, yaw, pitch, stance, scoped: (flags & 1) !== 0, dead: (flags & 2) !== 0, hp, weapon };
}

function writeZombie(r: Writer, z: Zombie): void {
  r.u16(qx(z.pos[0]));
  r.u16(qx(z.pos[2]));
  r.u16(qy(z.pos[1]));
  r.u16(qa(z.yaw));
  r.u16(qw(z.walk));
  r.u8(Math.max(0, KINDS.indexOf(z.kind)) | (Math.max(0, ZSTATES.indexOf(z.state)) << 2));
  r.u8((z.crippled ? 1 : 0) | (z.headshot ? 2 : 0) | (z.raid ? 4 : 0));
  r.u8(Math.max(0, Math.min(255, Math.round(z.state === 'down' ? z.t * 10 : z.flinch * 100))));
}
function readZombie(r: Reader, id: number): ZombieRec {
  const x = dx(r.u16());
  const z = dx(r.u16());
  const y = dy(r.u16());
  const yaw = da(r.u16());
  const walk = dw(r.u16());
  const ks = r.u8();
  const flags = r.u8();
  const aux = r.u8();
  const state = ZSTATES[(ks >> 2) & 7] ?? 'wander';
  return {
    id, x, y, z, yaw, walk, kind: KINDS[ks & 3] ?? 'walker', state,
    crippled: (flags & 1) !== 0, headshot: (flags & 2) !== 0, raid: (flags & 4) !== 0,
    aux: state === 'down' ? aux / 10 : aux / 100,
  };
}

function writeCorpse(r: Writer, c: Corpse): void {
  r.u16(qx(c.pos[0]));
  r.u16(qx(c.pos[2]));
  r.u16(qy(c.pos[1]));
  r.u16(qa(c.yaw));
  r.u8(Math.max(0, KINDS.indexOf(c.kind)) | (c.headshot ? 4 : 0) | (c.crippled ? 8 : 0));
  r.u8(Math.max(0, Math.min(255, c.ears)));
}
function readCorpse(r: Reader, id: number): CorpseRec {
  const x = dx(r.u16());
  const z = dx(r.u16());
  const y = dy(r.u16());
  const yaw = da(r.u16());
  const f = r.u8();
  const ears = r.u8();
  return { id, x, y, z, yaw, kind: KINDS[f & 3] ?? 'walker', headshot: (f & 4) !== 0, crippled: (f & 8) !== 0, ears };
}

function writeBullet(w: Writer, b: Bullet, hostId: number): void {
  w.f32(b.pos[0]);
  w.f32(b.pos[1]);
  w.f32(b.pos[2]);
  w.f32(b.vel[0]);
  w.f32(b.vel[1]);
  w.f32(b.vel[2]);
  w.u16(Math.min(65535, Math.round(b.dist)));
  w.u8(b.owner ?? hostId);
}

function readTable<T>(r: Reader, rec: (r: Reader, id: number) => T): Table<T> {
  const changed: T[] = [];
  const n = r.u16();
  for (let i = 0; i < n; i++) changed.push(rec(r, r.u32()));
  const removed: number[] = [];
  const m = r.u16();
  for (let i = 0; i < m; i++) removed.push(r.u32());
  return { changed, removed };
}

/** Decode a BIN.snap message (route and kind bytes included). */
export function decodeSnapshot(bytes: Uint8Array): Snapshot {
  const r = new Reader(bytes);
  r.u8(); // route
  if (r.u8() !== BIN.snap) throw new Error('not a snapshot');
  const seq = r.u32();
  const hostTime = r.f64();
  const full = r.u8() === 1;
  const time = { day: r.u32(), minute: r.u16(), sub: r.u16() / 65535, speed: r.u8() };
  const cell = r.i32();
  const mapSeed = r.u32();
  const players: PeerPose[] = [];
  const np = r.u8();
  for (let i = 0; i < np; i++) players.push(readPose(r));
  const zombies = readTable(r, readZombie);
  const corpses = readTable(r, readCorpse);
  const survivors = readTable(r, (rr, id) => ({ id, x: dx(rr.u16()), z: dx(rr.u16()) }));
  const companions: CompanionRec[] = [];
  const nm = r.u8();
  for (let i = 0; i < nm; i++) {
    const id = r.u32();
    const x = dx(r.u16());
    const z = dx(r.u16());
    const y = dy(r.u16());
    const yaw = da(r.u16());
    const pitch = r.i16() / 10000;
    const hp = r.u8();
    const f = r.u8();
    const shotT = r.u8() / 10;
    companions.push({
      id, x, y, z, yaw, pitch, hp, shotT,
      aiming: (f & 1) !== 0, moving: (f & 2) !== 0, running: (f & 4) !== 0, reloading: (f & 8) !== 0,
      task: (f & 16) !== 0 ? 'spot' : (f & 32) !== 0 ? 'ears' : null,
    });
  }
  const bullets: BulletRec[] = [];
  const nb = r.u8();
  for (let i = 0; i < nb; i++) bullets.push({ pos: [r.f32(), r.f32(), r.f32()], vel: [r.f32(), r.f32(), r.f32()], dist: r.u16(), owner: r.u8() });
  const ne = r.u32();
  const events = ne ? (JSON.parse(new TextDecoder().decode(r.bytes(ne))) as GameEvent[]) : [];
  return { seq, hostTime, full, time, cell, mapSeed, players, zombies, corpses, survivors, companions, bullets, events };
}

// ---------------------------------------------------------------------------------------------
// Guest -> host: pose and controls
// ---------------------------------------------------------------------------------------------

export interface GuestInput {
  pose: PeerPose;
  input: InputFrame;
  /** MP2: the body's `warp` the guest has taken over (PlayerState.warp). */
  warp: number;
}

const BUTTONS = ['fire', 'scope', 'holdBreath', 'sprint', 'reload', 'knife', 'interact', 'interactHeld'] as const;

export function encodeInput(pose: PeerPose, input: InputFrame, warp = 0): Uint8Array {
  const w = new Writer();
  w.u8(0); // route: the room writes the sender's id here
  w.u8(BIN.input);
  writePose(w, pose);
  w.i8(input.moveX * 127);
  w.i8(input.moveZ * 127);
  w.f32(input.lookDX);
  w.f32(input.lookDY);
  let b = 0;
  BUTTONS.forEach((k, i) => {
    if (input[k]) b |= 1 << i;
  });
  w.u16(b);
  w.u8(input.stance ? STANCES.indexOf(input.stance) + 1 : 0);
  w.i8(input.zoomDelta);
  w.i8(input.zeroDelta);
  w.i8(input.weaponSlot ?? -1);
  w.u32(warp);
  return w.done();
}

/** Decode a BIN.input message; `from` is the sender (byte 0, written by the room). */
export function decodeInput(bytes: Uint8Array): { from: number } & GuestInput {
  const r = new Reader(bytes);
  const from = r.u8();
  r.u8();
  const pose = readPose(r);
  pose.id = from;
  const moveX = r.i8() / 127;
  const moveZ = r.i8() / 127;
  const lookDX = r.f32();
  const lookDY = r.f32();
  const b = r.u16();
  const st = r.u8();
  const zoomDelta = r.i8();
  const zeroDelta = r.i8();
  const slot = r.i8();
  const warp = r.left >= 4 ? r.u32() : 0;
  const input: InputFrame = {
    moveX, moveZ, lookDX, lookDY,
    fire: (b & 1) !== 0, scope: (b & 2) !== 0, holdBreath: (b & 4) !== 0, sprint: (b & 8) !== 0,
    reload: (b & 16) !== 0, knife: (b & 32) !== 0, interact: (b & 64) !== 0, interactHeld: (b & 128) !== 0,
    stance: st ? (STANCES[st - 1] ?? null) : null, zoomDelta, zeroDelta, weaponSlot: slot < 0 ? null : slot,
  };
  return { from, pose, input, warp };
}
