// B1: the prefecture bosses in the operation area (docs/02_systems_spec.md §12, docs/bosses_guide.md).
//
// A boss lives in its den by the prefecture's government office (data/bosses/lairs.ts) and never
// leaves its territory (BossDef.radius round the den). It sleeps until a living player comes into
// the territory or shoots it; then it fights: it walks or runs at its target and picks one of its
// attacks (data) whenever the target is in that attack's range and the attack is ready.
//   windup -> active -> recover; the pose (reared / mouth open) eases in during the windup, and
//   parts marked `exposed` can only be hit while it is up.
// Nobody alive in the territory for BOSS.resetSeconds (or everyone dead): it heals and sleeps.
// Every body down: the boss is beaten (sim/world/conquest.ts builds the revival base).
//
// The bodies are runtime state (TacticalState.bosses, never saved), like the zombies.

import { pick, rand, stream } from '../../core/rng.ts';
import { isNight, toAbsMinutes } from '../../core/time.ts';
import type { BossBody, BossShot, GameState, PlayerState, TacticalState } from '../../core/types.ts';
import { BOSS, BOSS_LAIRS, BOSSES, bossAtCell, type BossAttackDef, type BossBodyDef, type BossDef, type BossPartDef } from '../../data/bosses/index.ts';
import { TACTICAL } from '../../data/tactical.ts';
import type { TacticalMap } from '../../gen/index.ts';
import { computeField, tileOf, type FlowField } from '../build/flowfield.ts';
import type { SimContext } from '../system.ts';
import { bossDefeated, isBeaten } from '../world/conquest.ts';
import type { TacticalArea } from './area.ts';
import { heightAt, pushOut, raycastWorld, sightBlocked, type Vec3 } from './collision.ts';
import { hurtPlayer } from './health.ts';
import { activeParty, byPlayers, companionBodies, ctxFor } from './party.ts';
import { segmentCapsule, segmentSphere } from './shapes.ts';
import { addZombie, zombieById } from './zombies.ts';

const TILE = TACTICAL.tile;
const TILES = TACTICAL.size / TACTICAL.tile;

// ---------------------------------------------------------------------------------------------
// Data lookups
// ---------------------------------------------------------------------------------------------

export function bossDefOf(b: BossBody): BossDef {
  return BOSSES[b.boss]!;
}
export function bodyDefOf(b: BossBody): BossBodyDef {
  return BOSSES[b.boss]!.bodies[b.body]!;
}

/** Speed, cooldown and damage factors of a body now (second phase, the rage of a pair; B4: the night). */
export function factorsOf(b: BossBody, night = false): { speed: number; cooldown: number; damage: number } {
  const def = bossDefOf(b);
  let speed = 1;
  let cooldown = 1;
  let damage = 1;
  if (b.phase >= 1) {
    speed *= def.phase2.speed;
    cooldown *= def.phase2.cooldown;
    damage *= def.phase2.damage;
  }
  if (b.enraged && def.enrage) {
    speed *= def.enrage.speed;
    cooldown *= def.enrage.cooldown;
    damage *= def.enrage.damage;
  }
  if (night && def.night) {
    speed *= def.night.speed;
    cooldown *= def.night.cooldown;
    damage *= def.night.damage;
  }
  return { speed, cooldown, damage };
}

// ---------------------------------------------------------------------------------------------
// The den and the territory
// ---------------------------------------------------------------------------------------------

const dens = new WeakMap<TacticalMap, Map<string, [number, number]>>();

/**
 * Where the boss lies: open ground (a 5 x 5 tile square where possible) nearest the government
 * office of its prefecture, at least `radius x BOSS.denFromEdge` from the edges of the area so that
 * most of the territory lies in the area. Deterministic for a map.
 */
export function denOf(map: TacticalMap, def: BossDef): [number, number] {
  let byMap = dens.get(map);
  if (!byMap) dens.set(map, (byMap = new Map()));
  const known = byMap.get(def.id);
  if (known) return known;
  const lair = BOSS_LAIRS[def.pref];
  const size = map.size;
  const lo = Math.min(size / 2, def.radius * BOSS.denFromEdge);
  const cx = Math.min(size - lo, Math.max(lo, (lair ? lair.x : size / 2) + (def.denShift?.[0] ?? 0)));
  const cz = Math.min(size - lo, Math.max(lo, (lair ? lair.z : size / 2) + (def.denShift?.[1] ?? 0)));
  const n = Math.floor(size / TILE);
  const walk = map.walk;
  const open = (tx: number, tz: number, k: number): boolean => {
    for (let z = tz - k; z <= tz + k; z++) {
      for (let x = tx - k; x <= tx + k; x++) {
        if (x < 0 || z < 0 || x >= n || z >= n || !walk[z * n + x]) return false;
      }
    }
    const wx = (tx + 0.5) * TILE;
    const wz = (tz + 0.5) * TILE;
    return wx >= lo && wx <= size - lo && wz >= lo && wz <= size - lo;
  };
  const t0x = Math.floor(cx / TILE);
  const t0z = Math.floor(cz / TILE);
  let found: [number, number] | null = null;
  for (const k of [2, 1, 0]) {
    let best = Infinity;
    for (let r = 0; r <= 60 && !found; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          if (!open(t0x + dx, t0z + dz, k)) continue;
          const wx = (t0x + dx + 0.5) * TILE;
          const wz = (t0z + dz + 0.5) * TILE;
          const d = Math.hypot(wx - cx, wz - cz);
          if (d < best) {
            best = d;
            found = [wx, wz];
          }
        }
      }
    }
    if (found) break;
  }
  const den: [number, number] = found ?? [cx, cz];
  byMap.set(def.id, den);
  return den;
}

/** The den of the boss of this area's cell, if it has one (beaten or not). */
export function denHere(state: GameState, map: TacticalMap): { def: BossDef; den: [number, number] } | null {
  const t = state.tactical;
  if (!t || state.flags.range) return null;
  const def = bossAtCell(t.cell);
  return def ? { def, den: denOf(map, def) } : null;
}

/**
 * Where a player arriving in a boss's cell (by road, not over the edge) starts: the edge of the
 * area as the map has it, unless that is inside the territory — then the walkable point on the
 * edge nearest to it that is well outside. Null: keep the map's spawn.
 */
export function bossSafeSpawn(map: TacticalMap, den: readonly [number, number], radius: number): { x: number; z: number; yaw: number } | null {
  const [sx, sz] = map.spawn.edge;
  const away = radius + 40;
  if (Math.hypot(sx - den[0], sz - den[1]) >= away) return null;
  const n = Math.floor(map.size / TILE);
  let best: { x: number; z: number; yaw: number } | null = null;
  let bestD = Infinity;
  const consider = (tx: number, tz: number, yaw: number): void => {
    if (!map.walk[tz * n + tx]) return;
    const x = (tx + 0.5) * TILE;
    const z = (tz + 0.5) * TILE;
    if (Math.hypot(x - den[0], z - den[1]) < away) return;
    const d = Math.hypot(x - sx, z - sz);
    if (d < bestD) {
      bestD = d;
      best = { x, z, yaw };
    }
  };
  // yaw 0 faces north (-z): from the south edge, facing in, is yaw 0; from the north edge, PI.
  for (let i = 1; i < n - 1; i++) {
    consider(i, 1, Math.PI);
    consider(i, n - 2, 0);
    consider(1, i, -Math.PI / 2);
    consider(n - 2, i, Math.PI / 2);
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// Bodies
// ---------------------------------------------------------------------------------------------

/** The bodies of this area's boss, made asleep in the den on the first call (none once it is beaten). */
export function ensureBosses(state: GameState, area: TacticalArea): BossBody[] {
  const t = state.tactical!;
  if (t.bosses) return t.bosses;
  const def = state.flags.range ? undefined : bossAtCell(t.cell);
  if (!def || isBeaten(state, def.pref)) return (t.bosses = []);
  const den = denOf(area.map, def);
  const hpMul = byPlayers(state, 'bossHp');
  t.bosses = def.bodies.map((bd, i) => {
    const x = den[0] + bd.offset[0];
    const z = den[1] + bd.offset[1];
    const hp = Math.round(bd.hp * hpMul);
    return {
      boss: def.id, body: i, pos: [x, heightAt(area.map, x, z), z], yaw: 0, hp, maxHp: hp, state: 'sleep', t: 0, attack: -1,
      cds: bd.attacks.map(() => 0), phase: 0, pose: 0, flinch: 0, weakT: BOSS.weakEvery, gait: 0, speed: 0, aim: [0, -1], target: null,
      away: 0, struck: [], minions: [],
    } satisfies BossBody;
  });
  t.bossShots = [];
  return t.bosses;
}

/** Back in the den at full health, asleep (nobody stayed to fight; a load does the same). */
function resetBoss(state: GameState, area: TacticalArea, bodies: BossBody[]): void {
  const def = bossDefOf(bodies[0]!);
  const den = denOf(area.map, def);
  for (const b of bodies) {
    const bd = bodyDefOf(b);
    b.pos[0] = den[0] + bd.offset[0];
    b.pos[2] = den[1] + bd.offset[1];
    b.pos[1] = heightAt(area.map, b.pos[0], b.pos[2]);
    b.yaw = 0;
    b.hp = b.maxHp;
    b.state = 'sleep';
    b.t = 0;
    b.attack = -1;
    b.cds.fill(0);
    b.phase = 0;
    delete b.enraged;
    b.pose = 0;
    b.flinch = 0;
    b.weakT = BOSS.weakEvery;
    b.speed = 0;
    b.target = null;
    b.away = 0;
    b.struck.length = 0;
  }
  if (state.tactical) state.tactical.bossShots = [];
}

/** Is a boss of this area awake (fighting)? */
export function bossAwake(t: TacticalState | null): boolean {
  return !!t?.bosses?.some((b) => b.state !== 'sleep' && b.state !== 'down');
}

/** Is a living (not beaten) boss in this area? */
export function bossAlive(t: TacticalState | null): boolean {
  return !!t?.bosses?.some((b) => b.state !== 'down');
}

// ---------------------------------------------------------------------------------------------
// Hit shapes
// ---------------------------------------------------------------------------------------------

const reachCache = new WeakMap<BossBodyDef, number>();
/** Radius of a sphere round the body's middle (pos + height / 2) holding every part in every pose. */
function reachOf(bd: BossBodyDef): number {
  let r = reachCache.get(bd);
  if (r !== undefined) return r;
  r = 0;
  const mid = bd.height / 2;
  for (const p of bd.parts) {
    for (const v of [p.a, p.b, p.a1, p.b1]) if (v) r = Math.max(r, Math.hypot(v[0], v[1] - mid, v[2]) + p.r);
  }
  r *= bd.scale;
  reachCache.set(bd, r);
  return r;
}

/** A point of a body's local frame in the world (pose 0..1 between `p` and `p1`). */
export function toWorld(b: BossBody, bd: BossBodyDef, p: readonly number[], p1: readonly number[] | undefined, out: Vec3): Vec3 {
  const k = p1 ? b.pose : 0;
  const lx = p1 ? p[0]! + (p1[0]! - p[0]!) * k : p[0]!;
  const ly = p1 ? p[1]! + (p1[1]! - p[1]!) * k : p[1]!;
  const lz = p1 ? p[2]! + (p1[2]! - p[2]!) * k : p[2]!;
  const s = bd.scale;
  const c = Math.cos(b.yaw);
  const sn = Math.sin(b.yaw);
  out[0] = b.pos[0] + (lx * c + lz * sn) * s;
  out[1] = b.pos[1] + ly * s;
  out[2] = b.pos[2] + (-lx * sn + lz * c) * s;
  return out;
}

/**
 * Can this part be hit now (an `exposed` part only while the body is up; B3: an `inPhase` part only in
 * that phase; B6: an `hpAbove` part only while the body's health is above that share; B7: an `hpBelow`
 * part only while it is at or below that share)?
 */
export function partOpen(b: BossBody, part: BossPartDef): boolean {
  if (part.inPhase !== undefined && part.inPhase !== b.phase) return false;
  if (part.hpAbove !== undefined && b.hp <= b.maxHp * part.hpAbove) return false;
  if (part.hpBelow !== undefined && b.hp > b.maxHp * part.hpBelow) return false;
  return !part.exposed || b.pose >= 0.5;
}

export interface BossRayHit {
  body: BossBody;
  part: BossPartDef;
  t: number;
}

const pa: Vec3 = [0, 0, 0];
const pb: Vec3 = [0, 0, 0];

/** First part of a boss body the segment (o, unit d, len) hits, or null. A weak point just behind another part still counts (BOSS weak bias). */
export function hitBosses(t: TacticalState, o: Readonly<Vec3>, d: Readonly<Vec3>, len: number): BossRayHit | null {
  const list = t.bosses;
  if (!list || list.length === 0) return null;
  let best: BossRayHit | null = null;
  let bestScore = Infinity;
  for (const b of list) {
    if (b.state === 'down') continue;
    const bd = bodyDefOf(b);
    if (segmentSphere(o, d, len, b.pos[0], b.pos[1] + (bd.height * bd.scale) / 2, b.pos[2], reachOf(bd)) < 0) continue;
    for (const part of bd.parts) {
      if (!partOpen(b, part)) continue;
      toWorld(b, bd, part.a, part.a1, pa);
      let hit: number;
      if (part.b) {
        toWorld(b, bd, part.b, part.b1, pb);
        hit = segmentCapsule(o, d, len, pa, pb, part.r * bd.scale);
      } else hit = segmentSphere(o, d, len, pa[0], pa[1], pa[2], part.r * bd.scale);
      if (hit < 0) continue;
      const score = part.weak ? hit - 0.25 : hit;
      if (score < bestScore) {
        bestScore = score;
        best = { body: b, part, t: hit };
      }
    }
  }
  return best;
}

/**
 * A round (or an arrow) hit a body: BOSS.hitBase x the part's multiplier x the weapon's. Wakes a
 * sleeping boss; a weak point staggers it (and breaks off a blow being wound up).
 */
export function damageBoss(state: GameState, area: TacticalArea, ctx: SimContext, hit: BossRayHit, mul: number, pos: Readonly<Vec3>, dir: Readonly<Vec3>): void {
  const b = hit.body;
  if (b.state === 'down') return;
  const bodies = state.tactical!.bosses!;
  const damage = Math.max(1, Math.round(BOSS.hitBase * hit.part.mul * mul));
  b.hp = Math.max(0, b.hp - damage);
  const weak = !!hit.part.weak;
  ctx.emit({ type: 'bossHit', boss: b.boss, body: b.body, part: hit.part.id, weak, damage, hp: b.hp, pos: [pos[0], pos[1], pos[2]], dir: [dir[0], dir[1], dir[2]] });
  if (bodies.some((o) => o.state === 'sleep')) wake(state, area, ctx, bodies);
  if (weak && b.weakT >= BOSS.weakEvery && b.hp > 0) {
    b.flinch = BOSS.weakFlinch;
    b.weakT = 0;
    if (b.state === 'windup' || b.state === 'active') {
      // The blow is broken off: straight to the recovery, the attack's cooldown still runs.
      b.state = 'recover';
      b.t = 0;
    }
  }
  const def = bossDefOf(b);
  if (b.phase === 0 && b.hp > 0 && b.hp <= b.maxHp * def.phaseAt) {
    b.phase = 1;
    ctx.emit({ type: 'bossPhase', boss: b.boss, body: b.body, phase: 1, enraged: !!b.enraged });
  }
  if (b.hp <= 0) bodyDown(state, area, ctx, b);
}

function bodyDown(state: GameState, area: TacticalArea, ctx: SimContext, b: BossBody): void {
  const bodies = state.tactical!.bosses!;
  b.state = 'down';
  b.t = 0;
  b.attack = -1;
  b.flinch = 0;
  b.speed = 0;
  ctx.emit({ type: 'bossBodyDown', boss: b.boss, body: b.body });
  const def = bossDefOf(b);
  const left = bodies.filter((o) => o.state !== 'down');
  if (left.length > 0) {
    // A pair: the other one rages.
    for (const o of left) {
      if (o.enraged || !def.enrage) continue;
      o.enraged = true;
      ctx.emit({ type: 'bossPhase', boss: o.boss, body: o.body, phase: o.phase, enraged: true });
    }
    return;
  }
  state.tactical!.bossShots = [];
  bossDefeated(state, ctx, def, state.tactical!.cell, denOf(area.map, def));
}

// ---------------------------------------------------------------------------------------------
// Who is about
// ---------------------------------------------------------------------------------------------

const fieldList: PlayerState[] = [];
/** Living bodies the boss can go for: the players present and the companions. */
function fieldOf(state: GameState): PlayerState[] {
  fieldList.length = 0;
  if (state.players) for (const p of activeParty(state)) fieldList.push(p);
  else if (state.player.aim.deadT <= 0) fieldList.push(state.player);
  for (const c of companionBodies(state)) if (c.hp > 0 && c.aim.deadT <= 0) fieldList.push(c);
  return fieldList;
}

/** Living players (not companions): they are what keeps a boss awake. */
function livingPlayers(state: GameState): PlayerState[] {
  if (state.players) return activeParty(state);
  return state.player.aim.deadT <= 0 ? [state.player] : [];
}

const idOf = (p: PlayerState): number => p.id ?? 0;

function hurt(state: GameState, ctx: SimContext, p: PlayerState, amount: number): void {
  if (amount <= 0) return;
  if (p === state.player) {
    hurtPlayer(state, ctx, amount, 'boss');
    return;
  }
  const self = state.player;
  const c = ctxFor(state, ctx, p);
  state.player = p;
  try {
    hurtPlayer(state, c, amount, 'boss');
  } finally {
    state.player = self;
  }
}

// ---------------------------------------------------------------------------------------------
// The step
// ---------------------------------------------------------------------------------------------

interface BodyRuntime {
  /** Seconds it has hardly moved while trying to; seconds left following the field. */
  stuck: number;
  fieldT: number;
  field: FlowField | null;
  fieldTile: number;
  fieldAge: number;
  /** Seconds to the next look at the attacks. */
  think: number;
  /** B2: a body that keeps its distance has lost sight of its prey there (it closes in until it sees it). */
  blind: boolean;
}
const runtimes = new WeakMap<BossBody, BodyRuntime>();
function rtOf(b: BossBody): BodyRuntime {
  let r = runtimes.get(b);
  if (!r) runtimes.set(b, (r = { stuck: 0, fieldT: 0, field: null, fieldTile: -1, fieldAge: 0, think: 0, blind: false }));
  return r;
}
/** Game minute this area's boss was last stepped: a gap (the area was parked, or loaded) puts it back to sleep. */
const lastSeen = new WeakMap<TacticalState, number>();

export function updateBosses(state: GameState, area: TacticalArea, ctx: SimContext): void {
  const t = state.tactical;
  if (!t) return;
  const bodies = ensureBosses(state, area);
  if (bodies.length === 0) return;
  const dt = ctx.dt;
  const now = toAbsMinutes(state.time);
  const seen = lastSeen.get(t);
  lastSeen.set(t, now);
  if (seen !== undefined && now - seen > 2 && bodies.some((b) => b.state !== 'sleep' && b.state !== 'down')) resetBoss(state, area, bodies);
  if (bodies.every((b) => b.state === 'down')) {
    for (const b of bodies) b.t += dt;
    return;
  }
  const def = bossDefOf(bodies[0]!);
  const den = denOf(area.map, def);
  const field = fieldOf(state);
  const living = livingPlayers(state);
  const R = def.radius;
  let inside = false;
  for (const p of living) if (Math.hypot(p.pos[0] - den[0], p.pos[2] - den[1]) <= R) inside = true;
  const asleep = bodies.every((b) => b.state === 'sleep' || b.state === 'down');
  if (asleep) {
    // Someone in the territory, or a round landing near the den (a sniper's miss from outside), wakes it.
    let heard = inside;
    if (!heard) {
      for (const e of ctx.prevEvents) {
        if (e.type === 'bulletHit' && Math.hypot(e.pos[0] - den[0], e.pos[2] - den[1]) <= BOSS.hearShot) {
          heard = true;
          break;
        }
      }
    }
    if (heard) wake(state, area, ctx, bodies);
    else return;
  } else {
    // Nobody to fight: it waits a while, then heals and goes back to sleep.
    const away = living.length === 0 ? BOSS.resetSeconds : inside ? 0 : bodies[0]!.away + dt;
    for (const b of bodies) b.away = away;
    if (away >= BOSS.resetSeconds) {
      resetBoss(state, area, bodies);
      ctx.emit({ type: 'bossReset', boss: def.id });
      return;
    }
  }
  for (const b of bodies) {
    if (b.state === 'down') {
      b.t += dt;
      continue;
    }
    stepBody(state, area, ctx, b, def, den, field, dt);
  }
  pruneMinions(t, bodies);
  updateShots(state, area, ctx, field, dt);
}

function wake(state: GameState, area: TacticalArea, ctx: SimContext, bodies: BossBody[]): void {
  const def = bossDefOf(bodies[0]!);
  let woke = false;
  // MP4: its health is set by the players present when it wakes (a first shot's damage kept).
  const hpMul = byPlayers(state, 'bossHp');
  for (const b of bodies) {
    if (b.state !== 'sleep') continue;
    const max = Math.round(bodyDefOf(b).hp * hpMul);
    b.hp = Math.max(1, max - (b.maxHp - b.hp));
    b.maxHp = max;
    b.state = 'wake';
    b.t = 0;
    b.away = 0;
    woke = true;
  }
  if (!woke) return;
  ctx.emit({ type: 'bossWoke', boss: def.id });
  const field = fieldOf(state);
  const lead = bodies.find((b) => b.state !== 'down');
  if (lead && def.minions.onWake > 0) summon(state, area, lead, def, def.minions.onWake, nearest(lead, field));
}

function nearest(b: BossBody, field: readonly PlayerState[]): PlayerState | null {
  let best: PlayerState | null = null;
  let bestD = Infinity;
  for (const p of field) {
    const d = Math.hypot(p.pos[0] - b.pos[0], p.pos[2] - b.pos[2]);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/** Whom a body goes for: whoever it is after while they are still in the territory, else the nearest inside, else the nearest. */
function chooseTarget(b: BossBody, field: readonly PlayerState[], den: readonly [number, number], R: number): PlayerState | null {
  let cur: PlayerState | null = null;
  let nearIn: PlayerState | null = null;
  let nearInD = Infinity;
  for (const p of field) {
    const inTerr = Math.hypot(p.pos[0] - den[0], p.pos[2] - den[1]) <= R;
    if (idOf(p) === b.target && inTerr) cur = p;
    const d = Math.hypot(p.pos[0] - b.pos[0], p.pos[2] - b.pos[2]);
    if (inTerr && d < nearInD) {
      nearInD = d;
      nearIn = p;
    }
  }
  const p = cur ?? nearIn ?? nearest(b, field);
  b.target = p ? idOf(p) : null;
  return p;
}

function ease(b: BossBody, goal: number, dt: number): void {
  b.pose += (goal - b.pose) * Math.min(1, dt * 4);
  if (Math.abs(goal - b.pose) < 1e-3) b.pose = goal;
}

function turnTo(b: BossBody, yaw: number, rate: number, dt: number): number {
  let diff = yaw - b.yaw;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const step = rate * dt;
  b.yaw += Math.abs(diff) <= step ? diff : Math.sign(diff) * step;
  if (b.yaw > Math.PI) b.yaw -= 2 * Math.PI;
  else if (b.yaw < -Math.PI) b.yaw += 2 * Math.PI;
  return Math.abs(diff);
}

const yawTo = (fromX: number, fromZ: number, toX: number, toZ: number): number => Math.atan2(-(toX - fromX), -(toZ - fromZ));

function stepBody(state: GameState, area: TacticalArea, ctx: SimContext, b: BossBody, def: BossDef, den: readonly [number, number], field: readonly PlayerState[], dt: number): void {
  const bd = bodyDefOf(b);
  const f = factorsOf(b, isNight(state.time.minute));
  b.weakT += dt;
  for (let i = 0; i < b.cds.length; i++) b.cds[i] = Math.max(0, b.cds[i]! - dt);
  b.t += dt;
  const target = chooseTarget(b, field, den, def.radius);
  b.speed = 0;
  if (b.flinch > 0) {
    b.flinch -= dt;
    ease(b, 0, dt);
    return;
  }
  const atk = b.attack >= 0 ? bd.attacks[b.attack] : undefined;
  switch (b.state) {
    case 'wake':
      ease(b, 0.6, dt);
      if (target) turnTo(b, yawTo(b.pos[0], b.pos[2], target.pos[0], target.pos[2]), bd.turn, dt);
      if (b.t >= BOSS.wakeSeconds) setState(b, 'move');
      return;
    case 'move':
      ease(b, 0, dt);
      think(state, area, ctx, b, bd, def, den, target, f, dt);
      return;
    case 'windup': {
      if (!atk) return setState(b, 'move');
      ease(b, atk.pose ?? 0, dt);
      if (target) {
        const yaw = yawTo(b.pos[0], b.pos[2], target.pos[0], target.pos[2]);
        turnTo(b, yaw, bd.turn * 1.2, dt);
        b.aim[0] = -Math.sin(b.yaw);
        b.aim[1] = -Math.cos(b.yaw);
      }
      if (b.t >= atk.windup) {
        setState(b, 'active');
        b.struck.length = 0;
        blow(state, area, ctx, b, bd, def, atk, target, f);
      }
      return;
    }
    case 'active':
      if (!atk) return setState(b, 'move');
      ease(b, atk.pose ?? 0, dt);
      if (atk.kind === 'charge' && !charge(state, area, ctx, b, bd, def, den, atk, field, f, dt)) {
        setState(b, 'recover');
        return;
      }
      if (b.t >= atk.active) setState(b, 'recover');
      return;
    case 'recover':
      ease(b, 0, dt);
      if (!atk || b.t >= atk.recover) {
        if (atk) b.cds[b.attack] = atk.cooldown * f.cooldown;
        // A short breath between any two blows.
        for (let i = 0; i < b.cds.length; i++) b.cds[i] = Math.max(b.cds[i]!, 0.4);
        b.attack = -1;
        setState(b, 'move');
      }
      return;
    default:
      return;
  }
}

function setState(b: BossBody, s: BossBody['state']): void {
  b.state = s;
  b.t = 0;
}

/** Moving: pick an attack when one is ready and in range, else walk (to the target, the edge, or back home). */
function think(state: GameState, area: TacticalArea, ctx: SimContext, b: BossBody, bd: BossBodyDef, def: BossDef, den: readonly [number, number], target: PlayerState | null, f: { speed: number }, dt: number): void {
  const rt = rtOf(b);
  const R = def.radius - BOSS.edgeMargin;
  if (!target) {
    const d = Math.hypot(b.pos[0] - den[0], b.pos[2] - den[1]);
    if (d > 3) walk(area.map, b, bd, den[0], den[1], bd.walk, dt, den, R);
    return;
  }
  const dx = target.pos[0] - b.pos[0];
  const dz = target.pos[2] - b.pos[2];
  const dist = Math.hypot(dx, dz);
  const tIn = Math.hypot(target.pos[0] - den[0], target.pos[2] - den[1]) <= def.radius;
  rt.think -= dt;
  if (rt.think <= 0) {
    rt.think = 0.25;
    const i = chooseAttack(state, area, b, bd, target, dist);
    if (i >= 0) {
      const a = bd.attacks[i]!;
      b.attack = i;
      setState(b, 'windup');
      b.aim[0] = dist > 1e-3 ? dx / dist : -Math.sin(b.yaw);
      b.aim[1] = dist > 1e-3 ? dz / dist : -Math.cos(b.yaw);
      ctx.emit({ type: 'bossAttack', boss: b.boss, body: b.body, attack: a.id, kind: a.kind });
      return;
    }
    // A thrower or an archer at its distance with a wall in the way: it comes on until it sees its prey.
    rt.blind = bd.keep > 10 && dist <= bd.keep && sightBlocked(area.map, [b.pos[0], b.pos[1] + bd.height * bd.scale * 0.6, b.pos[2]], [target.pos[0], target.pos[1] + 1.2, target.pos[2]]);
  }
  const run = bd.run * f.speed;
  if (!tIn) {
    // Its prey stands outside: it comes to the edge facing them, and goes no further.
    const ex = target.pos[0] - den[0];
    const ez = target.pos[2] - den[1];
    const el = Math.hypot(ex, ez) || 1;
    const gx = den[0] + (ex / el) * (R - 2);
    const gz = den[1] + (ez / el) * (R - 2);
    const toEdge = Math.hypot(gx - b.pos[0], gz - b.pos[2]);
    if (toEdge > 3) walk(area.map, b, bd, gx, gz, toEdge > 30 ? run : bd.walk * f.speed, dt, den, R, target);
    else turnTo(b, yawTo(b.pos[0], b.pos[2], target.pos[0], target.pos[2]), bd.turn, dt);
    return;
  }
  if (dist > bd.keep || (rt.blind && dist > 3)) {
    walk(area.map, b, bd, target.pos[0], target.pos[2], dist > bd.keep + 12 ? run : bd.walk * f.speed, dt, den, R, target);
  } else if (bd.keep > 10 && dist < bd.keep * 0.5) {
    // A spitter backs off to its distance.
    walk(area.map, b, bd, b.pos[0] - dx, b.pos[2] - dz, bd.walk * f.speed, dt, den, R, null, true);
  } else turnTo(b, yawTo(b.pos[0], b.pos[2], target.pos[0], target.pos[2]), bd.turn, dt);
}

function chooseAttack(state: GameState, area: TacticalArea, b: BossBody, bd: BossBodyDef, target: PlayerState, dist: number): number {
  let total = 0;
  const ok: number[] = [];
  let sight: boolean | undefined;
  for (let i = 0; i < bd.attacks.length; i++) {
    const a = bd.attacks[i]!;
    if ((a.phase ?? 0) > b.phase || b.cds[i]! > 0) continue;
    if (dist < a.range[0] || dist > a.range[1]) continue;
    if (a.kind === 'summon' && livingMinions(state.tactical!, b) >= bossDefOf(b).minions.max) continue;
    if (a.kind === 'shot' || a.kind === 'grab' || a.kind === 'charge') {
      if (sight === undefined) {
        const eye: Vec3 = [b.pos[0], b.pos[1] + bd.height * bd.scale * 0.6, b.pos[2]];
        const at: Vec3 = [target.pos[0], target.pos[1] + 1.2, target.pos[2]];
        sight = !sightBlocked(area.map, eye, at);
      }
      if (!sight) continue;
    }
    ok.push(i);
    total += a.weight;
  }
  if (ok.length === 0) return -1;
  let r = rand(stream(state, 'tactical.boss')) * total;
  for (const i of ok) {
    r -= bd.attacks[i]!.weight;
    if (r <= 0) return i;
  }
  return ok[ok.length - 1]!;
}

// --- moving -----------------------------------------------------------------------------------

const step2: [number, number] = [0, 0];
const costs = new WeakMap<TacticalMap, Float32Array>();
function costOf(map: TacticalMap): Float32Array {
  let c = costs.get(map);
  if (!c) {
    c = new Float32Array(TILES * TILES);
    for (let i = 0; i < c.length; i++) c[i] = map.walk[i] ? 1 : Infinity;
    costs.set(map, c);
  }
  return c;
}

/**
 * Walk towards (gx, gz) at `speed`, turning as it goes; buildings stop it (cars and fences it
 * walks through), the territory and the area hold it in. When it hardly moves for a while it
 * follows a flow field to the goal instead. `back`: step backwards, facing the way it was.
 */
function walk(map: TacticalMap, b: BossBody, bd: BossBodyDef, gx: number, gz: number, speed: number, dt: number, den: readonly [number, number], R: number, target: PlayerState | null = null, back = false): number {
  const rt = rtOf(b);
  let tx = gx;
  let tz = gz;
  if (rt.fieldT > 0) {
    rt.fieldT -= dt;
    const goal = tileOf(gx, gz);
    rt.fieldAge += dt;
    if (!rt.field || (rt.fieldTile !== goal && rt.fieldAge > 1)) {
      rt.field = computeField(costOf(map), [{ tile: goal, bias: 0 }], rt.field ?? undefined);
      rt.fieldTile = goal;
      rt.fieldAge = 0;
    }
    const next = rt.field.next[tileOf(b.pos[0], b.pos[2])] ?? -1;
    if (next >= 0) {
      tx = ((next % TILES) + 0.5) * TILE;
      tz = (Math.floor(next / TILES) + 0.5) * TILE;
    }
  }
  const dx = tx - b.pos[0];
  const dz = tz - b.pos[2];
  const dist = Math.hypot(dx, dz);
  if (dist < 0.05) return 0;
  let fx: number;
  let fz: number;
  let sp = speed;
  if (back) {
    fx = dx / dist;
    fz = dz / dist;
    sp *= 0.6;
    if (target) turnTo(b, yawTo(b.pos[0], b.pos[2], target.pos[0], target.pos[2]), bd.turn, dt);
  } else {
    const off = turnTo(b, yawTo(b.pos[0], b.pos[2], tx, tz), bd.turn, dt);
    fx = -Math.sin(b.yaw);
    fz = -Math.cos(b.yaw);
    // A big body turns before it goes.
    if (off > 0.9) sp *= 0.25;
  }
  const want = Math.min(dist, sp * dt);
  const moved = moveBy(map, b, bd, fx * want, fz * want, den, R);
  b.speed = moved / dt;
  if (want > 1e-3 && moved < want * 0.3) rt.stuck += dt;
  else rt.stuck = Math.max(0, rt.stuck - dt);
  if (rt.stuck > 0.8 && rt.fieldT <= 0) {
    rt.fieldT = 4;
    rt.stuck = 0;
  }
  return moved;
}

/** Move by (mx, mz) within the territory and the area, pushed out of buildings. Returns the distance moved. */
function moveBy(map: TacticalMap, b: BossBody, bd: BossBodyDef, mx: number, mz: number, den: readonly [number, number], R: number): number {
  const ox = b.pos[0];
  const oz = b.pos[2];
  let nx = ox + mx;
  let nz = oz + mz;
  const ex = nx - den[0];
  const ez = nz - den[1];
  const el = Math.hypot(ex, ez);
  if (el > R) {
    nx = den[0] + (ex / el) * R;
    nz = den[1] + (ez / el) * R;
  }
  const r = bd.radius * bd.scale;
  const edge = r + 2;
  nx = Math.min(map.size - edge, Math.max(edge, nx));
  nz = Math.min(map.size - edge, Math.max(edge, nz));
  step2[0] = nx;
  step2[1] = nz;
  pushOut(map, step2, r, b.pos[1], bd.height * bd.scale, BOSS.stepUp);
  b.pos[0] = step2[0];
  b.pos[2] = step2[1];
  b.pos[1] = heightAt(map, b.pos[0], b.pos[2]);
  const moved = Math.hypot(b.pos[0] - ox, b.pos[2] - oz);
  b.gait += moved;
  return moved;
}

// --- attacks ----------------------------------------------------------------------------------

function blow(state: GameState, area: TacticalArea, ctx: SimContext, b: BossBody, bd: BossBodyDef, def: BossDef, a: BossAttackDef, target: PlayerState | null, f: { damage: number }): void {
  const field = fieldOf(state);
  const s = bd.scale;
  const damage = a.damage * f.damage;
  const fx = -Math.sin(b.yaw);
  const fz = -Math.cos(b.yaw);
  switch (a.kind) {
    case 'melee': {
      const reach = (a.reach ?? 5) * s;
      const arc = a.arc ?? 0.8;
      for (const p of [...field]) {
        const dx = p.pos[0] - b.pos[0];
        const dz = p.pos[2] - b.pos[2];
        const d = Math.hypot(dx, dz);
        if (d > reach + 0.5 || p.pos[1] - b.pos[1] > bd.height * s + 1) continue;
        if (d > bd.radius * s + 0.6 && Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / (d || 1)))) > arc) continue;
        hurt(state, ctx, p, damage);
      }
      return;
    }
    case 'slam': {
      const cx = b.pos[0] + fx * (a.ahead ?? 0) * s;
      const cz = b.pos[2] + fz * (a.ahead ?? 0) * s;
      const r = (a.radius ?? 5) * s;
      ctx.emit({ type: 'bossImpact', pos: [cx, heightAt(area.map, cx, cz), cz], radius: r });
      for (const p of [...field]) {
        const d = Math.hypot(p.pos[0] - cx, p.pos[2] - cz);
        if (d > r || p.pos[1] - b.pos[1] > 3) continue;
        hurt(state, ctx, p, damage * (1 - 0.4 * (d / r)));
      }
      return;
    }
    case 'shot':
      if (target) launch(state, b, bd, a, target, damage);
      return;
    case 'grab': {
      const reach = (a.reach ?? 30) * s;
      const arc = a.arc ?? 0.3;
      let best: PlayerState | null = null;
      let bestD = Infinity;
      for (const p of field) {
        const dx = p.pos[0] - b.pos[0];
        const dz = p.pos[2] - b.pos[2];
        const d = Math.hypot(dx, dz);
        if (d > reach || d < 1e-3) continue;
        if (Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / d))) > arc) continue;
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      if (!best) return;
      pull(area.map, b, bd, best, a.pull ?? 20);
      hurt(state, ctx, best, damage);
      return;
    }
    case 'summon':
      summon(state, area, b, def, a.count ?? 4, target);
      return;
    default:
      return;
  }
}

/** A charge: along its line at the attack's speed; hurts each body it runs into once. False: it ran into something (or the edge) and stops. */
function charge(state: GameState, area: TacticalArea, ctx: SimContext, b: BossBody, bd: BossBodyDef, def: BossDef, den: readonly [number, number], a: BossAttackDef, field: readonly PlayerState[], f: { speed: number; damage: number }, dt: number): boolean {
  const want = (a.speed ?? 12) * f.speed * dt;
  const moved = moveBy(area.map, b, bd, b.aim[0] * want, b.aim[1] * want, den, def.radius - BOSS.edgeMargin);
  b.speed = moved / dt;
  const r = (a.radius ?? 2.5) * bd.scale;
  for (const p of [...field]) {
    const id = idOf(p);
    if (b.struck.includes(id)) continue;
    if (Math.hypot(p.pos[0] - b.pos[0], p.pos[2] - b.pos[2]) > r + 0.4 || p.pos[1] - b.pos[1] > bd.height * bd.scale) continue;
    b.struck.push(id);
    hurt(state, ctx, p, a.damage * f.damage);
  }
  return b.t < 0.15 || moved > want * 0.5;
}

/** A long arm drags its prey `pull` m in (not through walls; never closer than its reach of the body). */
function pull(map: TacticalMap, b: BossBody, bd: BossBodyDef, p: PlayerState, by: number): void {
  const dx = b.pos[0] - p.pos[0];
  const dz = b.pos[2] - p.pos[2];
  const d = Math.hypot(dx, dz);
  const keep = bd.radius * bd.scale + 3;
  const len = Math.max(0, Math.min(by, d - keep));
  if (len <= 0) return;
  const ux = dx / d;
  const uz = dz / d;
  const n = Math.floor(map.size / TILE);
  let moved = 0;
  for (let s = 1; s <= len; s += 1) {
    const x = p.pos[0] + ux * s;
    const z = p.pos[2] + uz * s;
    const tx = Math.floor(x / TILE);
    const tz = Math.floor(z / TILE);
    if (tx < 0 || tz < 0 || tx >= n || tz >= n || !map.walk[tz * n + tx]) break;
    moved = s;
  }
  if (moved <= 0) return;
  p.pos[0] += ux * moved;
  p.pos[2] += uz * moved;
  p.pos[1] = Math.max(p.pos[1] - 6, heightAt(map, p.pos[0], p.pos[2]));
  if (p.vel) {
    p.vel[0] = 0;
    p.vel[2] = 0;
  }
}

function launch(state: GameState, b: BossBody, bd: BossBodyDef, a: BossAttackDef, target: PlayerState, damage: number): void {
  const t = state.tactical!;
  const shots = (t.bossShots ??= []);
  const mouth = (a.from ? bd.parts.find((p) => p.id === a.from) : undefined) ?? bd.parts.find((p) => p.id === 'mouth') ?? bd.parts.find((p) => p.id === 'head') ?? bd.parts[0]!;
  const o = toWorld(b, bd, mouth.a, mouth.a1, [0, 0, 0]);
  const tx = target.pos[0];
  const ty = target.pos[1] + 1;
  const tz = target.pos[2];
  const hx = tx - o[0];
  const hz = tz - o[2];
  const x = Math.hypot(hx, hz) || 1;
  const y = ty - o[1];
  const v = a.speed ?? 40;
  const g = BOSS.shotGravity;
  const disc = v ** 4 - g * (g * x * x + 2 * y * v * v);
  const theta = disc >= 0 ? Math.atan((v * v - Math.sqrt(disc)) / (g * x)) : Math.PI / 4;
  const n = a.count ?? 1;
  const arc = a.arc ?? 0;
  const base = Math.atan2(hz, hx);
  const rng = stream(state, 'tactical.boss');
  for (let i = 0; i < n; i++) {
    const off = n > 1 ? (i - (n - 1) / 2) * (arc * 2 / (n - 1)) : 0;
    const ang = base + off + (rand(rng) - 0.5) * 0.02;
    const th = theta + (rand(rng) - 0.5) * 0.02;
    const shot: BossShot = {
      id: state.nextId++,
      pos: [o[0], o[1], o[2]],
      vel: [Math.cos(ang) * Math.cos(th) * v, Math.sin(th) * v, Math.sin(ang) * Math.cos(th) * v],
      t: 0,
      damage,
      radius: (a.radius ?? 3) * bd.scale,
    };
    shots.push(shot);
  }
}

const sp0: Vec3 = [0, 0, 0];
const sd: Vec3 = [0, 0, 0];
function updateShots(state: GameState, area: TacticalArea, ctx: SimContext, field: readonly PlayerState[], dt: number): void {
  const shots = state.tactical!.bossShots;
  if (!shots || shots.length === 0) return;
  const map = area.map;
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i]!;
    sp0[0] = s.pos[0];
    sp0[1] = s.pos[1];
    sp0[2] = s.pos[2];
    s.vel[1] -= BOSS.shotGravity * dt;
    s.pos[0] += s.vel[0] * dt;
    s.pos[1] += s.vel[1] * dt;
    s.pos[2] += s.vel[2] * dt;
    s.t += dt;
    sd[0] = s.pos[0] - sp0[0];
    sd[1] = s.pos[1] - sp0[1];
    sd[2] = s.pos[2] - sp0[2];
    const len = Math.hypot(sd[0], sd[1], sd[2]);
    let burst: Vec3 | null = null;
    if (len > 1e-6) {
      sd[0] /= len;
      sd[1] /= len;
      sd[2] /= len;
      // Straight into someone?
      for (const p of field) {
        const tHit = segmentSphere(sp0, sd, len, p.pos[0], p.pos[1] + 1, p.pos[2], 1);
        if (tHit >= 0) {
          burst = [sp0[0] + sd[0] * tHit, sp0[1] + sd[1] * tHit, sp0[2] + sd[2] * tHit];
          break;
        }
      }
      if (!burst) {
        const wall = raycastWorld(map, sp0, sd, len);
        if (wall) burst = [wall.pos[0], wall.pos[1], wall.pos[2]];
      }
    }
    const x = s.pos[0];
    const z = s.pos[2];
    const out = x < 0 || z < 0 || x > map.size || z > map.size;
    if (!burst && !out && s.pos[1] <= heightAt(map, x, z)) burst = [x, heightAt(map, x, z), z];
    if (burst) {
      ctx.emit({ type: 'bossImpact', pos: burst, radius: s.radius });
      for (const p of [...field]) {
        const d = Math.hypot(p.pos[0] - burst[0], p.pos[1] + 0.9 - burst[1], p.pos[2] - burst[2]);
        if (d <= s.radius) hurt(state, ctx, p, s.damage * (1 - 0.5 * (d / s.radius)));
      }
    }
    if (burst || out || s.t > BOSS.shotLife) {
      shots[i] = shots[shots.length - 1]!;
      shots.pop();
    }
  }
}

// --- the dead it calls up ---------------------------------------------------------------------

function livingMinions(t: TacticalState, b: BossBody): number {
  let n = 0;
  for (const id of b.minions) {
    const z = zombieById(t, id);
    if (z && z.state !== 'down') n++;
  }
  return n;
}

function pruneMinions(t: TacticalState, bodies: BossBody[]): void {
  if ((t.step ?? 0) % 60 !== 0) return;
  for (const b of bodies) {
    if (b.minions.length === 0) continue;
    b.minions = b.minions.filter((id) => {
      const z = zombieById(t, id);
      return !!z && z.state !== 'down';
    });
  }
}

/** Zombies come out round the boss (BOSS.summonRing) and make for `target` (data: the boss's minions). */
function summon(state: GameState, area: TacticalArea, b: BossBody, def: BossDef, count: number, target: PlayerState | null): void {
  const t = state.tactical!;
  const room = def.minions.max - livingMinions(t, b);
  const n = Math.min(count, room);
  if (n <= 0) return;
  const rng = stream(state, 'tactical.boss');
  const map = area.map;
  const nt = Math.floor(map.size / TILE);
  let made = 0;
  for (let tries = 0; tries < n * 4 && made < n; tries++) {
    const ang = rand(rng) * Math.PI * 2;
    const r = BOSS.summonRing * (0.8 + rand(rng) * 0.6);
    const x = b.pos[0] + Math.cos(ang) * r;
    const z = b.pos[2] + Math.sin(ang) * r;
    const tx = Math.floor(x / TILE);
    const tz = Math.floor(z / TILE);
    if (tx < 0 || tz < 0 || tx >= nt || tz >= nt || !map.walk[tz * nt + tx]) continue;
    const zb = addZombie(state, area, pick(rng, def.minions.kinds), x, z, ang);
    if (!zb) break;
    if (target) {
      zb.state = 'chase';
      zb.goal[0] = target.pos[0];
      zb.goal[1] = target.pos[2];
      zb.lost = 0;
      zb.t = 0;
      if (target.id !== undefined) zb.pid = target.id;
    }
    b.minions.push(zb.id);
    made++;
  }
}

// ---------------------------------------------------------------------------------------------
// For the HUD, the debug API and the tests
// ---------------------------------------------------------------------------------------------

/** Where a body's parts are now (world), e.g. to aim at a weak point in a test. */
export function partWorld(b: BossBody, partId: string): Vec3 | null {
  const bd = bodyDefOf(b);
  const part = bd.parts.find((p) => p.id === partId);
  if (!part) return null;
  const a = toWorld(b, bd, part.a, part.a1, [0, 0, 0]);
  if (!part.b) return a;
  const e = toWorld(b, bd, part.b, part.b1, [0, 0, 0]);
  return [(a[0] + e[0]) / 2, (a[1] + e[1]) / 2, (a[2] + e[2]) / 2];
}

/** Debug: take `share` of every living body's health away (1 = kill), as if shot. */
export function debugHurtBoss(state: GameState, area: TacticalArea, ctx: SimContext, share: number): boolean {
  const bodies = state.tactical?.bosses;
  if (!bodies || bodies.length === 0) return false;
  for (const b of bodies) {
    if (b.state === 'down') continue;
    const part = bodyDefOf(b).parts[0]!;
    const dmg = Math.ceil(b.maxHp * share) / (BOSS.hitBase * part.mul);
    const at = partWorld(b, part.id)!;
    damageBoss(state, area, ctx, { body: b, part, t: 0 }, dmg, at, [0, 0, -1]);
  }
  return true;
}
