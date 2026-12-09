// C1: companions in the operation area — rule-based, like the base's survivors (05) and defenders
// (06), but out in the field with the player. Each companion walks a PlayerState-shaped body
// (updatePlayer: the same collision, steps, stairs, ladders and water as the player) and shoots real
// rounds (spawnBullet: drop, drag, pierce, impacts, noise). The zombies take those bodies for
// players (party.ts setCompanionBodies -> zombies.ts) and bite them through hurtPlayer.
//
//   follow  a place in a loose formation behind the player; where that is not in plain reach (in a
//           building, up a ladder, across a bridge) they walk the player's own trail
//   wait    stay put; search shelves and cut ears nearby
//   goto    walk to a point (the look point of Y), then wait there
//   fight   the nearest / most dangerous zombie in range and in sight, never through a friend; hold
//           fire (U) leaves only what is upon them
//
// Saved: Survivor.party (where they are, orders, kit, pack). The rest here (bodies, trail, targets)
// is runtime and starts afresh after a load or in a new area.

import { gauss, rand, stream } from '../../core/rng.ts';
import type { CompanionOrder } from '../../core/commands.ts';
import type { CompanionState, EntityId, GameState, InputFrame, PlayerState, Survivor, TacticalState, Zombie } from '../../core/types.ts';
import { createInitialState, emptyInputFrame } from '../../core/types.ts';
import { COMPANION, type CompanionGun } from '../../data/companions.ts';
import { TACTICAL } from '../../data/tactical.ts';
import { WEAPONS } from '../../data/weapons.ts';
import { ZOMBIES } from '../../data/zombies.ts';
import type { TacticalMap } from '../../gen/index.ts';
import { findPath } from '../colony/ai.ts';
import { getMod } from '../research/modifiers.ts';
import type { SimContext } from '../system.ts';
import { mapOf, type TacticalArea } from './area.ts';
import { spawnBullet, timeTo, zeroAngle } from './ballistics.ts';
import { ladderAt, raycastWorld, segmentHitsStatic, supportAt } from './collision.ts';
import { indoorStep, type IndoorWalker } from './indoor.ts';
import { setCompanionBodies } from './party.ts';
import { updatePlayer, viewDir } from './player.ts';
import { weaponOf } from './weapon.ts';
import { damageZombie, hearShot, hitShapes, killZombie, zombieById, type HitShapes } from './zombies.ts';

const C = COMPANION;
const F = C.follow;
const P = TACTICAL.player;
const MIL = 0.001;

/** Room id of a companion's body (events, zombies' `pid`): minus the survivor id. */
export const companionPid = (id: EntityId): number => -id;

type Vec3 = [number, number, number];

interface Task {
  kind: 'spot' | 'ears';
  /** Loot spot id / corpse id. */
  id: EntityId;
  pos: Vec3;
  t: number;
}

interface Body {
  id: EntityId;
  p: PlayerState;
  /** The body as indoor.ts walks it (its pos is the body's pos; building / room it is in). */
  walker: IndoorWalker;
  fireT: number;
  reloadT: number;
  aimT: number;
  lookT: number;
  target: EntityId | null;
  /** Where the target was at the last look, and the seconds since (lead). */
  tx: number;
  tz: number;
  tt: number;
  /** Progress towards the current goal (stuck detection). */
  bestD: number;
  stuckT: number;
  /** Absolute index of the trail point being walked to (-1: not on the trail). */
  trail: number;
  skipT: number;
  task: Task | null;
  taskT: number;
  /** Goto route on the 4 m grid (outdoors), its next point and the goal it was made for. */
  route: [number, number][] | null;
  routeAt: number;
  routeFor: string;
  /** Health last step (a bite shows as a drop). */
  hpSeen: number;
  /** Moving this step (aim error). */
  moving: boolean;
  /** Aim (yaw / pitch of the gun) and the last shot, for the renderer. */
  aimYaw: number;
  aimPitch: number;
  aiming: boolean;
  shotT: number;
  /** Seconds a corpse in reach has been worked on. */
  earsT: number;
  /** Seconds the shot at the current target has been blocked by a friend (then they close in and strike). */
  blockedT: number;
}

interface Runtime {
  bodies: Map<EntityId, Body>;
  /** The player's feet, every trailStep metres (absolute index of trail[0] = base). */
  trail: Vec3[];
  base: number;
  /** Searches finished this step (the colony system rolls the loot: colony/companions.ts). */
  searched: { survivor: EntityId; spot: EntityId }[];
  /** Spots claimed by a companion. */
  claimed: Map<EntityId, EntityId>;
}

const runtimes = new WeakMap<TacticalState, Runtime>();
function runtimeOf(t: TacticalState): Runtime {
  let rt = runtimes.get(t);
  if (!rt) runtimes.set(t, (rt = { bodies: new Map(), trail: [], base: 0, searched: [], claimed: new Map() }));
  return rt;
}

/** The survivors out with the player (alive). */
/** A companion's aiming error in mils for a weapon's base error (T1: research `companion.aim`, the shooting range). */
export function companionAimError(state: GameState, errorMil: number): number {
  return getMod(state, 'companion.aim', errorMil);
}

export function companionsOf(state: GameState): Survivor[] {
  const out: Survivor[] = [];
  for (const s of state.colony.survivors) if (s.location.kind === 'party' && s.party && s.status !== 'dead') out.push(s);
  return out;
}

/**
 * V1: the people under the player's protection (colony/rescue.ts) whose bodies are walked here like
 * the companions': those following (wherever the player is) and those waiting in this area. They
 * carry nothing, search nothing and do not fight.
 */
function civiliansHere(state: GameState, t: TacticalState): Survivor[] {
  const out: Survivor[] = [];
  for (const s of state.colony.rescued ?? []) if (s.party && s.hp > 0 && (s.party.order !== 'wait' || s.party.cell === t.cell)) out.push(s);
  return out;
}

/** Everyone whose body walks behind the player in this area: the companions, then the rescued. */
function walkersOf(state: GameState, t: TacticalState): Survivor[] {
  const civil = civiliansHere(state, t);
  return civil.length > 0 ? [...companionsOf(state), ...civil] : companionsOf(state);
}

/** The gun a companion fires (data/weapons.ts id), or null for a melee weapon. */
export function companionGun(cp: CompanionState): string | null {
  if (cp.gun) return cp.gun.id;
  return C.issued[cp.issued] ?? null;
}

/** Whether their gun draws on carried rounds (a bow's arrows are gathered up again). */
export function usesRounds(cp: CompanionState): boolean {
  const g = companionGun(cp);
  return g !== null && WEAPONS[g]?.ammo === 'ammo';
}

/** For the HUD / renderer: what a companion's body is doing right now. */
export interface CompanionPose {
  id: EntityId;
  pos: Vec3;
  yaw: number;
  aimYaw: number;
  aimPitch: number;
  aiming: boolean;
  moving: boolean;
  running: boolean;
  /** Seconds since the last shot (muzzle flash / recoil). */
  shotT: number;
  task: 'spot' | 'ears' | null;
  reloading: boolean;
  /** V1: someone under protection (unarmed), not a companion. */
  civil?: true;
}

export function companionPoses(state: GameState): CompanionPose[] {
  const t = state.tactical;
  if (!t) return [];
  const rt = runtimes.get(t);
  const seen = mirrors.get(t);
  const out: CompanionPose[] = [];
  for (const s of walkersOf(state, t)) {
    const cp = s.party!;
    if (cp.cell !== t.cell) continue;
    const b = rt?.bodies.get(s.id);
    let pose: CompanionPose;
    if (!b && seen) {
      // MP guest: no bodies run here; what the host's snapshots say they do.
      const m = seen.get(s.id);
      if (!m) continue;
      pose = { ...m, id: s.id, pos: cp.pos, yaw: cp.yaw };
    } else {
      pose = {
        id: s.id, pos: cp.pos, yaw: cp.yaw,
        aimYaw: b?.aimYaw ?? cp.yaw, aimPitch: b?.aimPitch ?? 0, aiming: b?.aiming ?? false,
        moving: b?.moving ?? false, running: b ? Math.hypot(b.p.vel[0], b.p.vel[2]) > P.walk * 1.3 : false,
        shotT: b?.shotT ?? 99, task: b?.task?.kind ?? null, reloading: (b?.reloadT ?? 0) > 0,
      };
    }
    if (s.rescued) pose.civil = true;
    out.push(pose);
  }
  return out;
}

/** MP guest: the host's companions as its snapshots show them (by survivor id), for companionPoses. */
const mirrors = new WeakMap<TacticalState, Map<EntityId, CompanionPose>>();
export function setCompanionMirror(t: TacticalState, poses: Map<EntityId, CompanionPose>): void {
  mirrors.set(t, poses);
}

/** Finished searches since the last call (taken by the colony system). */
export function takeSearched(state: GameState): { survivor: EntityId; spot: EntityId }[] {
  const t = state.tactical;
  const rt = t ? runtimes.get(t) : undefined;
  if (!rt || rt.searched.length === 0) return [];
  const out = rt.searched;
  rt.searched = [];
  return out;
}

// ---------------------------------------------------------------------------------------------
// Bodies
// ---------------------------------------------------------------------------------------------

function newBody(state: GameState, s: Survivor): Body {
  const p = createInitialState(0, state.difficulty).player;
  p.id = companionPid(s.id);
  p.name = s.name;
  const cp = s.party!;
  p.pos = [cp.pos[0], cp.pos[1], cp.pos[2]];
  p.yaw = cp.yaw;
  p.hp = s.hp;
  p.infectedUntil = s.infectedUntil;
  p.inv = { ammo: 0, ears: 0 };
  return {
    id: s.id, p, walker: { pos: p.pos }, fireT: 0, reloadT: 0, aimT: 0, lookT: rand(stream(state, 'companion.ai')) * C.sight.look, target: null,
    tx: 0, tz: 0, tt: 0, bestD: Infinity, stuckT: 0, trail: -1, skipT: 0, task: null, taskT: 0,
    route: null, routeAt: 0, routeFor: '', hpSeen: s.hp, moving: false,
    aimYaw: cp.yaw, aimPitch: 0, aiming: false, shotT: 99, earsT: 0, blockedT: 0,
  };
}

/** The formation place of slot `slot` behind `lead` (feet), or null where it is not open ground in plain reach. */
function formationSpot(map: TacticalMap, lead: PlayerState, slot: number, injured: boolean): Vec3 | null {
  const row = Math.floor(slot / 2);
  const side = slot % 2 === 0 ? -1 : 1;
  const back = injured ? F.rear + row * 1.5 : F.behind + row * F.row;
  const across = side * F.side * (injured ? 0.6 : 1);
  const fx = -Math.sin(lead.yaw);
  const fz = -Math.cos(lead.yaw);
  const x = lead.pos[0] - fx * back + fz * -across;
  const z = lead.pos[2] - fz * back + -fx * -across;
  if (x < 2 || z < 2 || x > map.size - 2 || z > map.size - 2) return null;
  const y = supportAt(map, x, z, lead.pos[1] + 0.6);
  if (Math.abs(y - lead.pos[1]) > 0.7) return null;
  if (segmentHitsStatic(map, [lead.pos[0], lead.pos[1] + 1.2, lead.pos[2]], [x, y + 1.2, z])) return null;
  if (segmentHitsStatic(map, [lead.pos[0], lead.pos[1] + 0.5, lead.pos[2]], [x, y + 0.5, z])) return null;
  return [x, y, z];
}

/** Can one walk straight from a to b (about the same height, nothing static at knee and chest height)? */
function walkClear(map: TacticalMap, a: Readonly<Vec3>, b: Readonly<Vec3>): boolean {
  if (Math.abs(a[1] - b[1]) > 0.55) return false;
  if (segmentHitsStatic(map, [a[0], a[1] + 0.5, a[2]], [b[0], b[1] + 0.5, b[2]])) return false;
  return !segmentHitsStatic(map, [a[0], a[1] + 1.3, a[2]], [b[0], b[1] + 1.3, b[2]]);
}

/** Put a body down at `at` (or behind the player), standing still. */
function placeAt(body: Body, cp: CompanionState, map: TacticalMap, at: Readonly<Vec3>): void {
  // In place: the indoor walker shares the array.
  body.p.pos[0] = at[0];
  body.p.pos[1] = supportAt(map, at[0], at[2], at[1] + 0.5);
  body.p.pos[2] = at[2];
  body.p.vel = [0, 0, 0];
  body.walker.inside = undefined;
  body.walker.room = undefined;
  body.trail = -1;
  body.route = null;
  body.bestD = Infinity;
  body.stuckT = 0;
  cp.pos = [body.p.pos[0], body.p.pos[1], body.p.pos[2]];
}

/** A place near the player for a companion arriving / brought up (formation, else the trail behind, else beside). */
function arrivalSpot(map: TacticalMap, rt: Runtime, lead: PlayerState, slot: number): Vec3 {
  const f = formationSpot(map, lead, slot, false);
  if (f) return f;
  for (let i = rt.trail.length - 1; i >= 0; i--) {
    const q = rt.trail[i]!;
    if (Math.hypot(q[0] - lead.pos[0], q[2] - lead.pos[2]) >= F.behind + slot * 0.6) return [q[0], q[1], q[2]];
  }
  return [lead.pos[0], lead.pos[1], lead.pos[2]];
}

// ---------------------------------------------------------------------------------------------
// The step
// ---------------------------------------------------------------------------------------------

const input: InputFrame = emptyInputFrame();
const shapes: HitShapes = { head: [0, 0, 0], headR: 0, torsoA: [0, 0, 0], torsoB: [0, 0, 0], torsoR: 0, legsA: [0, 0, 0], legsB: [0, 0, 0], legsR: 0 };
const near: number[] = [];

/**
 * Every step, after the player's own weapon and before the bullets fly: bring the companions into
 * this area, move them, let them shoot. Runs on the host only (MP guests see them in the snapshot).
 */
export function updateCompanions(state: GameState, area: TacticalArea, ctx: SimContext): void {
  const t = state.tactical;
  if (!t) return;
  const list = state.flags.range ? [] : walkersOf(state, t);
  const rt = runtimeOf(t);
  if (list.length === 0) {
    if (rt.bodies.size > 0) rt.bodies.clear();
    setCompanionBodies(t, [], state.player);
    return;
  }
  const map = area.map;
  const lead = state.player;
  recordTrail(rt, lead);
  const alive: PlayerState[] = [];
  for (const [id] of rt.bodies) if (!list.some((s) => s.id === id)) rt.bodies.delete(id);
  for (const s of list) {
    const cp = s.party!;
    let body = rt.bodies.get(s.id);
    if (cp.cell !== t.cell || !body) {
      if (!body) rt.bodies.set(s.id, (body = newBody(state, s)));
      if (cp.cell !== t.cell) {
        // A new area (travel, the boat, over the edge with the player, back from the dead): they came along.
        cp.cell = t.cell;
        placeAt(body, cp, map, arrivalSpot(map, rt, lead, cp.slot));
        body.p.yaw = lead.yaw;
        if (cp.order !== 'follow') {
          cp.order = 'follow';
          cp.goal = null;
        }
        body.task = null;
      }
    }
    // The colony may have changed them (cured, healed, a load): the body follows the survivor.
    body.p.hp = s.hp;
    body.p.infectedUntil = s.infectedUntil;
    body.hpSeen = s.hp;
    if (s.hp <= 0) continue;
    think(state, area, ctx, rt, s, cp, body);
    cp.pos[0] = body.p.pos[0];
    cp.pos[1] = body.p.pos[1];
    cp.pos[2] = body.p.pos[2];
    cp.yaw = body.aiming ? body.aimYaw : body.p.yaw;
    if (body.p.aim.deadT <= 0) alive.push(body.p);
  }
  setCompanionBodies(t, alive, lead);
}

/**
 * After the zombies moved (and bit): what the bites did. Health and infection go to the survivor;
 * a companion at 0 is left for the colony system (colony/companions.ts) to bury and to leave their pack.
 */
export function companionsAfterZombies(state: GameState, ctx: SimContext): void {
  const t = state.tactical;
  if (!t) return;
  const rt = runtimes.get(t);
  if (!rt || rt.bodies.size === 0) return;
  for (const s of walkersOf(state, t)) {
    const b = rt.bodies.get(s.id);
    if (!b || s.party!.cell !== t.cell) continue;
    const p = b.p;
    // V1: the rescued are not followed through an infection (nobody is there to treat or to bury them).
    if (s.rescued) p.infectedUntil = null;
    if (p.hp >= b.hpSeen - 1e-9 && (p.infectedUntil === null || s.infectedUntil !== null)) continue;
    const infected = p.infectedUntil !== null && s.infectedUntil === null;
    s.hp = Math.max(0, p.hp);
    b.hpSeen = s.hp;
    if (infected) {
      s.infectedUntil = { day: p.infectedUntil!.day, minute: p.infectedUntil!.minute };
      s.status = 'infected';
    } else if (s.status === 'ok' && s.hp < C.retreatHp) s.status = 'injured';
    // Bitten: they drop what they were doing and fall back.
    b.task = null;
    ctx.emit({ type: 'companionHurt', survivor: s.id, hp: s.hp, infected });
  }
}

function recordTrail(rt: Runtime, lead: PlayerState): void {
  const last = rt.trail[rt.trail.length - 1];
  const pos = lead.pos;
  if (last) {
    const d = Math.hypot(pos[0] - last[0], pos[1] - last[1], pos[2] - last[2]);
    if (d < F.trailStep) return;
    // A jump (revival, a teleport, over the edge into the next cell): the old trail leads nowhere.
    if (d > 8) {
      rt.base += rt.trail.length;
      rt.trail.length = 0;
    }
  }
  rt.trail.push([pos[0], pos[1], pos[2]]);
  if (rt.trail.length > F.trailMax) {
    rt.trail.shift();
    rt.base += 1;
  }
}

function think(state: GameState, area: TacticalArea, ctx: SimContext, rt: Runtime, s: Survivor, cp: CompanionState, b: Body): void {
  const map = area.map;
  const dt = ctx.dt;
  const lead = state.player;
  const down = b.p.aim.deadT > 0;
  b.shotT += dt;
  if (down) return;
  // V1: the rescued keep to the rear like the injured, search nothing and do not fight.
  const civil = s.rescued !== undefined;
  const injured = civil || s.status !== 'ok';
  // --- where to be ---
  const danger = civil || threatNear(state, area, b.p.pos, C.ears.safe);
  if (!danger) pickTask(state, map, rt, s, cp, b, dt);
  else if (b.task?.kind === 'spot') dropTask(rt, b);
  let goal: Vec3 | null = null;
  let stopAt: number = F.near;
  let trailOk = false;
  if (b.task) {
    goal = b.task.pos;
    stopAt = b.task.kind === 'spot' ? 1.2 : 1.0;
  } else if (cp.order === 'follow') {
    const slot = civil ? cp.slot - C.max : cp.slot;
    const spot = formationSpot(map, lead, slot, injured);
    goal = spot ?? lead.pos;
    trailOk = true;
    if (!spot) stopAt = (injured ? F.rear : F.behind) + Math.floor(slot / 2) * F.row * 0.5;
  } else if (cp.goal) {
    goal = cp.goal;
    stopAt = cp.order === 'goto' ? F.gotoNear : F.near;
  }
  if (goal && cp.order === 'follow' && !b.task) goal = outOfLine(map, lead, goal);
  const way = goal ? waypoint(map, rt, b, goal, stopAt, trailOk, dt) : null;
  // --- fight (picks the target, may hold the body still to shoot) ---
  const target = civil ? null : fight(state, area, ctx, s, cp, b, injured);
  // A zombie close by that cannot be shot for the friends in the way: step up to it and strike.
  const close = target && b.blockedT >= C.closeIn && Math.hypot(target.pos[0] - b.p.pos[0], target.pos[2] - b.p.pos[2]) < C.selfDefence ? target.pos : null;
  // --- move ---
  drive(map, b, close ?? way, target, dt, goal ? Math.hypot(goal[0] - b.p.pos[0], goal[2] - b.p.pos[2]) : 0);
  separate(rt, b, lead);
  // --- arrived ---
  if (goal && !way) {
    if (cp.order === 'goto' && !b.task) {
      cp.order = 'wait';
      cp.goal = [b.p.pos[0], b.p.pos[1], b.p.pos[2]];
    }
    if (b.task) workTask(state, rt, s, cp, b, dt);
  }
  unstick(map, rt, cp, b, lead, goal, dt);
}

/** Zombies after someone near `pos` (chasing or attacking within `r` m). */
function threatNear(state: GameState, area: TacticalArea, pos: Readonly<Vec3>, r: number): boolean {
  const t = state.tactical!;
  near.length = 0;
  area.dynamic.query(pos[0], pos[2], r, near);
  for (const id of near) {
    const z = zombieById(t, id);
    if (!z || z.state === 'down' || z.dummy) continue;
    if ((z.state === 'chase' || z.state === 'attack') && Math.hypot(z.pos[0] - pos[0], z.pos[2] - pos[2]) < r) return true;
  }
  return false;
}

/** Keep out of the player's line of fire: a goal in the lane ahead of the player moves to its side. */
function outOfLine(map: TacticalMap, lead: PlayerState, goal: Vec3): Vec3 {
  const fx = -Math.sin(lead.yaw);
  const fz = -Math.cos(lead.yaw);
  const vx = goal[0] - lead.pos[0];
  const vz = goal[2] - lead.pos[2];
  const along = vx * fx + vz * fz;
  if (along <= 0.3 || along > F.lane) return goal;
  const lateral = vx * -fz + vz * fx;
  if (Math.abs(lateral) >= F.giveWay) return goal;
  const side = lateral >= 0 ? 1 : -1;
  const push = F.giveWay + 0.4 - Math.abs(lateral);
  const x = goal[0] - fz * side * push;
  const z = goal[2] + fx * side * push;
  const y = supportAt(map, x, z, goal[1] + 0.6);
  return Math.abs(y - goal[1]) < 0.6 ? [x, y, z] : goal;
}

/**
 * The next point to walk to on the way to `goal`, or null when there (within `stopAt`). Straight
 * where nothing is in the way; else through the buildings (indoor routes), the player's own trail
 * (following), or a grid route round the walls (goto).
 */
function waypoint(map: TacticalMap, rt: Runtime, b: Body, goal: Readonly<Vec3>, stopAt: number, trailOk: boolean, dt: number): Vec3 | null {
  const pos = b.p.pos;
  const d = Math.hypot(goal[0] - pos[0], goal[2] - pos[2]);
  const level = Math.abs(goal[1] - pos[1]) < 0.9;
  if (d < stopAt && level) {
    b.trail = -1;
    return null;
  }
  if (walkClear(map, pos, goal)) {
    b.trail = -1;
    return [goal[0], goal[1], goal[2]];
  }
  // Following: walk where the player walked.
  if (trailOk) {
    const w = trailStep(map, rt, b, dt);
    if (w) return w;
  }
  if (map.placements.length > 0) {
    const w = indoorStep(map, b.walker, P.radius, goal);
    if (w) return w;
  }
  // Round the walls on the grid (outside; goto and tasks).
  const key = `${Math.round(goal[0])},${Math.round(goal[2])}`;
  if (b.routeFor !== key || !b.route) {
    b.routeFor = key;
    b.route = findPath(map, pos[0], pos[2], goal[0], goal[2]);
    b.routeAt = 0;
  }
  const r = b.route;
  if (r && r.length > 0) {
    while (b.routeAt < r.length - 1 && Math.hypot(r[b.routeAt]![0] - pos[0], r[b.routeAt]![1] - pos[2]) < 1.2) b.routeAt++;
    const q = r[Math.min(b.routeAt, r.length - 1)]!;
    return [q[0], supportAt(map, q[0], q[1], pos[1] + 0.6), q[1]];
  }
  return [goal[0], goal[1], goal[2]];
}

/** On the player's trail: the next point, skipping ahead where the way is clear. */
function trailStep(map: TacticalMap, rt: Runtime, b: Body, dt: number): Vec3 | null {
  const tr = rt.trail;
  if (tr.length === 0) return null;
  const pos = b.p.pos;
  const at = (i: number): Vec3 => tr[i - rt.base]!;
  const last = rt.base + tr.length - 1;
  if (b.trail < rt.base || b.trail > last) {
    // Join it where it is nearest (and on about the same level).
    let best = -1;
    let bestD = 6;
    for (let i = tr.length - 1; i >= 0; i--) {
      const q = tr[i]!;
      if (Math.abs(q[1] - pos[1]) > 1.2) continue;
      const d = Math.hypot(q[0] - pos[0], q[2] - pos[2]);
      if (d < bestD) {
        bestD = d;
        best = i + rt.base;
      }
    }
    if (best < 0) return null;
    b.trail = best;
  }
  // Reached the point: on to the next.
  let q = at(b.trail);
  while (b.trail < last && Math.hypot(q[0] - pos[0], q[2] - pos[2]) < 0.5 && Math.abs(q[1] - pos[1]) < 0.6) q = at(++b.trail);
  // Now and then look further along for a straight way.
  b.skipT -= dt;
  if (b.skipT <= 0) {
    b.skipT = 0.3;
    for (let k = 6; k >= 1; k--) {
      const i = Math.min(last, b.trail + k * 2);
      if (i <= b.trail) continue;
      const w = at(i);
      if (Math.hypot(w[0] - pos[0], w[2] - pos[2]) > 14) continue;
      if (ladderBetween(map, b.trail, i, rt)) continue;
      if (walkClear(map, pos, w)) {
        b.trail = i;
        q = w;
        break;
      }
    }
  }
  return [q[0], q[1], q[2]];
}

function ladderBetween(map: TacticalMap, from: number, to: number, rt: Runtime): boolean {
  for (let i = from; i <= to; i++) {
    const q = rt.trail[i - rt.base]!;
    if (ladderAt(map, q[0], q[2], q[1]) !== null) return true;
  }
  return false;
}

/** Walk the body towards `way` (strafing while it aims at `target`); stop when null. */
function drive(map: TacticalMap, b: Body, way: Vec3 | null, target: Zombie | null, dt: number, goalDist: number): void {
  const p = b.p;
  input.moveX = 0;
  input.moveZ = 0;
  input.sprint = false;
  b.moving = false;
  let yaw = b.aiming ? b.aimYaw : p.yaw;
  if (way) {
    const dx = way[0] - p.pos[0];
    const dz = way[2] - p.pos[2];
    const d = Math.hypot(dx, dz);
    const ladder = ladderAt(map, p.pos[0], p.pos[2], p.pos[1]);
    const climb = ladder !== null && Math.abs(way[1] - p.pos[1]) > 0.3;
    if (d > 0.05 || climb) {
      const ux = d > 1e-6 ? dx / d : 0;
      const uz = d > 1e-6 ? dz / d : 0;
      if (climb || !target) {
        // Facing the way (a ladder is climbed facing it, looking up or down).
        yaw = d > 0.05 ? Math.atan2(-ux, -uz) : p.yaw;
        input.moveZ = 1;
        p.pitch = climb ? (way[1] > p.pos[1] ? 0.4 : -1.1) : 0;
        if (climb) b.aiming = false;
      } else {
        // Facing the target, the legs go where they must (mx / mz in the view's frame).
        const s = Math.sin(yaw);
        const c = Math.cos(yaw);
        input.moveX = c * ux - s * uz;
        input.moveZ = -s * ux - c * uz;
        p.pitch = 0;
      }
      input.sprint = !target && goalDist > F.run;
      b.moving = true;
    }
  }
  p.yaw = yaw;
  updatePlayer(p, map, input, dt, 1, 1);
  // Never over the edge alone: they cross with the player (area.ts walkAcross brings them along).
  const lo = P.edgeMargin;
  const hi = map.size - P.edgeMargin;
  if (p.pos[0] < lo || p.pos[0] > hi || p.pos[2] < lo || p.pos[2] > hi) {
    p.pos[0] = Math.min(hi, Math.max(lo, p.pos[0]));
    p.pos[2] = Math.min(hi, Math.max(lo, p.pos[2]));
  }
}

/** Do not stand in one another (or in the player). */
function separate(rt: Runtime, b: Body, lead: PlayerState): void {
  const pos = b.p.pos;
  const push = (o: Readonly<Vec3>, min: number): void => {
    const dx = pos[0] - o[0];
    const dz = pos[2] - o[2];
    const d = Math.hypot(dx, dz);
    if (d >= min || d < 1e-4 || Math.abs(pos[1] - o[1]) > 1.2) return;
    pos[0] += (dx / d) * (min - d) * 0.5;
    pos[2] += (dz / d) * (min - d) * 0.5;
  };
  push(lead.pos, 0.8);
  for (const o of rt.bodies.values()) if (o !== b) push(o.p.pos, 0.7);
}

/** No way forward for a while, or left far behind: brought up behind the player. */
function unstick(map: TacticalMap, rt: Runtime, cp: CompanionState, b: Body, lead: PlayerState, goal: Vec3 | null, dt: number): void {
  if (!goal) return;
  const d = Math.hypot(goal[0] - b.p.pos[0], goal[2] - b.p.pos[2]) + Math.abs(goal[1] - b.p.pos[1]);
  if (d < b.bestD - 0.3) {
    b.bestD = d;
    b.stuckT = 0;
    return;
  }
  if (!b.moving || b.aiming) {
    b.bestD = Math.min(b.bestD, d);
    b.stuckT = Math.max(0, b.stuckT - dt);
    return;
  }
  b.stuckT += dt;
  const far = Math.hypot(lead.pos[0] - b.p.pos[0], lead.pos[2] - b.p.pos[2]) + Math.abs(lead.pos[1] - b.p.pos[1]);
  if (b.stuckT < F.stuck) return;
  b.stuckT = 0;
  b.bestD = Infinity;
  if (b.task) {
    dropTask(rt, b);
    return;
  }
  if (cp.order === 'goto') {
    // Cannot get there: wait where they are.
    cp.order = 'wait';
    cp.goal = [b.p.pos[0], b.p.pos[1], b.p.pos[2]];
    return;
  }
  if (cp.order === 'follow' && (far > 6 || far > F.warp)) placeAt(b, cp, map, arrivalSpot(map, rt, lead, cp.slot));
}

// ---------------------------------------------------------------------------------------------
// Fighting
// ---------------------------------------------------------------------------------------------

const MUZZLE: Vec3 = [0, 0, 0];
const AIM: Vec3 = [0, 0, 0];

function skillOf(s: Survivor): number {
  return Math.max(0.5, C.skill.base - C.skill.perAth * s.ath);
}

/** Choose and engage a target; returns the zombie aimed at (null: none). */
function fight(state: GameState, area: TacticalArea, ctx: SimContext, s: Survivor, cp: CompanionState, b: Body, injured: boolean): Zombie | null {
  const t = state.tactical!;
  const dt = ctx.dt;
  const gunId = companionGun(cp);
  const prof: CompanionGun | null = gunId ? (C.guns[gunId] ?? C.guns.rifle!) : null;
  b.fireT = Math.max(0, b.fireT - dt);
  b.aimT = Math.max(0, b.aimT - dt);
  if (b.reloadT > 0) {
    b.reloadT -= dt;
    if (b.reloadT <= 0) finishReload(state, cp, gunId);
  }
  const range = prof ? (cp.hold ? C.selfDefence : prof.range) : C.melee.reach + 0.3;
  b.lookT -= dt;
  let z = b.target !== null ? zombieById(t, b.target) : null;
  if (z && (z.state === 'down' || Math.hypot(z.pos[0] - b.p.pos[0], z.pos[2] - b.p.pos[2]) > range * 1.1)) z = null;
  if (b.lookT <= 0) {
    b.lookT = C.sight.look;
    const next = pickTarget(state, area, b, range, injured, prof !== null);
    if (next && next !== z) {
      b.aimT = prof?.acquire ?? 0;
      b.blockedT = 0;
    }
    z = next;
    b.target = z ? z.id : null;
    if (z) {
      // Where it was at this look: the next shot leads it by the speed seen since (shoot()).
      b.tx = z.pos[0];
      b.tz = z.pos[2];
      b.tt = 0;
    }
  }
  b.tt += dt;
  b.aiming = z !== null;
  if (!z) {
    b.blockedT = 0;
    return null;
  }
  // Turn the gun to it.
  const dx = z.pos[0] - b.p.pos[0];
  const dz = z.pos[2] - b.p.pos[2];
  b.aimYaw = Math.atan2(-dx, -dz);
  // No gun, or one at arm's length (biting someone in the crowd, where every line of fire is
  // blocked by a friend): a blow with the butt / the blade.
  if (!prof || !gunId || Math.hypot(dx, dz) < C.melee.reach + ZOMBIES[z.kind].radius) {
    melee(state, area, ctx, s, b, z);
    return z;
  }
  const def = weaponOf(state, gunId);
  if (b.reloadT > 0) return z;
  if (cp.mag <= 0) {
    startReload(cp, b, def.reloadTime, gunId);
    return z;
  }
  if (b.fireT > 0 || b.aimT > 0) return z;
  shoot(state, area, ctx, s, cp, b, z, gunId, prof);
  return z;
}

/** The zombie to shoot: in range and in sight, the most pressing first. */
function pickTarget(state: GameState, area: TacticalArea, b: Body, range: number, injured: boolean, gun: boolean): Zombie | null {
  const t = state.tactical!;
  const pos = b.p.pos;
  near.length = 0;
  area.dynamic.query(pos[0], pos[2], range, near);
  if (near.length === 0) return null;
  const lead = state.player;
  const scored: { z: Zombie; score: number }[] = [];
  for (const id of near) {
    const z = zombieById(t, id);
    if (!z || z.state === 'down' || z.dummy) continue;
    const d = Math.hypot(z.pos[0] - pos[0], z.pos[2] - pos[2]);
    if (d > range || Math.abs(z.pos[1] - pos[1]) > 12) continue;
    // Pressing: after someone, near the player or near this companion; runners close fast; brutes soak rounds.
    const after = z.state === 'chase' || z.state === 'attack';
    const toLead = Math.hypot(z.pos[0] - lead.pos[0], z.pos[2] - lead.pos[2]);
    let score = d;
    if (after) score *= 0.55;
    if (z.state === 'attack' || toLead < 4) score *= 0.4;
    if (z.kind === 'runner') score *= 0.75;
    if (z.kind === 'brute') score *= 1.6;
    // Wandering ones far off are left alone (a shot draws the rest): only those coming, or near.
    if (!after && d > range * 0.6 && gun) continue;
    if (injured && !after && d > 10) continue;
    scored.push({ z, score });
  }
  scored.sort((a, c) => a.score - c.score);
  MUZZLE[0] = pos[0];
  MUZZLE[1] = pos[1] + b.p.eye;
  MUZZLE[2] = pos[2];
  const n = Math.min(scored.length, C.sight.max);
  for (let i = 0; i < n; i++) {
    const z = scored[i]!.z;
    hitShapes(z, shapes);
    AIM[0] = (shapes.torsoA[0] + shapes.torsoB[0]) / 2;
    AIM[1] = (shapes.torsoA[1] + shapes.torsoB[1]) / 2;
    AIM[2] = (shapes.torsoA[2] + shapes.torsoB[2]) / 2;
    if (!segmentHitsStatic(area.map, MUZZLE, AIM)) return z;
  }
  return null;
}

/** Is a friend (the player, another companion, another player) close to the line from `a` to `b`? */
function friendInLine(state: GameState, a: Readonly<Vec3>, bx: number, by: number, bz: number, self: Body): boolean {
  const check = (o: PlayerState): boolean => {
    if (o === self.p || o.aim.deadT > 0) return false;
    // Closest point of the segment to the body's middle.
    const cx = o.pos[0];
    const cy = o.pos[1] + 1.0;
    const cz = o.pos[2];
    const vx = bx - a[0];
    const vy = by - a[1];
    const vz = bz - a[2];
    const len2 = vx * vx + vy * vy + vz * vz;
    const raw = len2 > 0 ? ((cx - a[0]) * vx + (cy - a[1]) * vy + (cz - a[2]) * vz) / len2 : 0;
    // Beyond the target is not in the way (rounds do not hurt friends; the zombie is what is hit).
    if (raw >= 1) return false;
    const k = Math.max(0, raw);
    const px = a[0] + vx * k - cx;
    const py = a[1] + vy * k - cy;
    const pz = a[2] + vz * k - cz;
    return Math.hypot(px, py * 0.6, pz) < C.friendClear;
  };
  if (check(state.player)) return true;
  if (state.players) for (const k in state.players) if (check(state.players[k]!)) return true;
  const rt = runtimes.get(state.tactical!);
  if (rt) for (const o of rt.bodies.values()) if (check(o.p)) return true;
  return false;
}

function shoot(state: GameState, area: TacticalArea, ctx: SimContext, s: Survivor, cp: CompanionState, b: Body, z: Zombie, gunId: string, prof: CompanionGun): void {
  const def = weaponOf(state, gunId);
  const rng = stream(state, 'companion.shot');
  const pos = b.p.pos;
  const origin: Vec3 = [pos[0], pos[1] + b.p.eye, pos[2]];
  hitShapes(z, shapes);
  const head = z.kind !== 'brute' && rand(rng) < prof.head;
  let ax: number;
  let ay: number;
  let az: number;
  if (head) {
    ax = shapes.head[0];
    ay = shapes.head[1];
    az = shapes.head[2];
  } else {
    ax = (shapes.torsoA[0] + shapes.torsoB[0]) / 2;
    ay = (shapes.torsoA[1] + shapes.torsoB[1]) / 2;
    az = (shapes.torsoA[2] + shapes.torsoB[2]) / 2;
  }
  const dist = Math.hypot(ax - origin[0], az - origin[2]);
  // Lead a moving target by the flight time (rough: the speed seen between two looks).
  if (b.tt > 0.05) {
    const vx = Math.max(-6, Math.min(6, (z.pos[0] - b.tx) / b.tt));
    const vz = Math.max(-6, Math.min(6, (z.pos[2] - b.tz) / b.tt));
    const tf = timeTo(def, dist);
    ax += vx * tf;
    az += vz * tf;
  }
  if (friendInLine(state, origin, ax, ay, az, b)) {
    // Someone in the way: wait for a clear line (close by, think() steps up to it after `closeIn`).
    b.fireT = 0.25;
    b.blockedT += 0.25;
    return;
  }
  b.blockedT = 0;
  const dx = ax - origin[0];
  const dy = ay - origin[1];
  const dz = az - origin[2];
  const len = Math.hypot(dx, dy, dz);
  let yaw = Math.atan2(-dx, -dz);
  let pitch = Math.asin(Math.max(-1, Math.min(1, dy / Math.max(1e-6, len))));
  pitch += zeroAngle(def, Math.max(5, dist));
  const sigma = companionAimError(state, prof.errorMil) * MIL * skillOf(s) * (b.moving ? C.movingError : 1) * (1 + Math.max(0, dist - C.steady) / C.growth);
  yaw += gauss(rng) * sigma;
  pitch += gauss(rng) * sigma;
  const pellets = def.pellets ?? 1;
  const cone = (def.pelletSpreadMil ?? 0) * MIL;
  const dir = viewDir(yaw, pitch);
  const fire = (d: Readonly<Vec3>): void => {
    const bullet = spawnBullet(state, def, origin, d);
    if (bullet) bullet.companion = s.id;
  };
  if (pellets <= 1) fire(dir);
  else for (let i = 0; i < pellets; i++) fire(viewDir(yaw + gauss(rng) * cone, pitch + gauss(rng) * cone));
  cp.mag -= 1;
  b.fireT = Math.max(def.boltTime, prof.interval);
  b.aimYaw = yaw;
  b.aimPitch = pitch;
  b.shotT = 0;
  ctx.emit({ type: 'companionShot', survivor: s.id, pos: origin, dir, weapon: def.id });
  if (def.noise > 0 && !state.flags.range) {
    const heard = hearShot(state, area, origin, def.noise);
    ctx.emit({ type: 'gunshotHeard', pos: origin, radius: def.noise, heard });
  }
}

function startReload(cp: CompanionState, b: Body, seconds: number, gunId: string): void {
  const def = WEAPONS[gunId];
  if (!def) return;
  if (def.ammo === 'ammo' && cp.ammo < def.ammoPerShot - 1e-9) return; // nothing left to load
  b.reloadT = seconds;
}

function finishReload(state: GameState, cp: CompanionState, gunId: string | null): void {
  if (!gunId) return;
  const def = weaponOf(state, gunId);
  const room = def.magSize - cp.mag;
  if (room <= 0) return;
  if (def.ammo !== 'ammo') {
    cp.mag = def.magSize; // arrows: gathered up again
    return;
  }
  const n = Math.min(room, Math.floor(cp.ammo / def.ammoPerShot + 1e-9));
  cp.mag += n;
  cp.ammo = Math.max(0, Math.round((cp.ammo - n * def.ammoPerShot) * 1000) / 1000);
}

/** A blow with a melee weapon at a zombie in reach. */
function melee(state: GameState, area: TacticalArea, ctx: SimContext, s: Survivor, b: Body, z: Zombie): void {
  const d = Math.hypot(z.pos[0] - b.p.pos[0], z.pos[2] - b.p.pos[2]);
  if (d > C.melee.reach + ZOMBIES[z.kind].radius || b.fireT > 0 || Math.abs(z.pos[1] - b.p.pos[1]) > 1.2) return;
  b.fireT = C.melee.interval;
  b.shotT = 0;
  const rng = stream(state, 'companion.shot');
  if (z.kind !== 'brute' && rand(rng) < C.melee.kill) killZombie(state, area, ctx, z, true, true, s.id);
  else damageZombie(state, area, ctx, z, 'torso', 1, undefined, C.melee.damage, 1, s.id);
}

// ---------------------------------------------------------------------------------------------
// Searching and ears
// ---------------------------------------------------------------------------------------------

function dropTask(rt: Runtime, b: Body): void {
  if (b.task?.kind === 'spot') rt.claimed.delete(b.task.id);
  b.task = null;
  b.taskT = 0;
}

/** A shelf nobody has searched or claimed, on the floor of `y`, within `r` m of (x, z). */
function freeSpot(state: GameState, map: TacticalMap, rt: Runtime, x: number, y: number, z: number, r: number, exclude = -1): { id: EntityId; pos: Vec3 } | null {
  const t = state.tactical!;
  const hide = new Set<EntityId>();
  for (const h of t.hideouts ?? []) if (!h.met && h.spot >= 0) hide.add(h.spot);
  let best: { id: EntityId; pos: Vec3 } | null = null;
  let bestD = r;
  for (const sp of t.lootSpots) {
    if (sp.taken || sp.key || sp.id === exclude || hide.has(sp.id) || rt.claimed.has(sp.id)) continue;
    const sy = sp.y ?? supportAt(map, sp.pos[0], sp.pos[1], y + 0.6);
    if (Math.abs(sy - y) > C.search.floor) continue;
    const d = Math.hypot(sp.pos[0] - x, sp.pos[1] - z);
    if (d < bestD) {
      bestD = d;
      best = { id: sp.id, pos: [sp.pos[0], sy, sp.pos[1]] };
    }
  }
  return best;
}

/**
 * C1: the player searched a shelf at `pos`: each companion following and free goes to another
 * unsearched one nearby (same floor). Called by the colony system (encounters.ts).
 */
export function sendToSearch(state: GameState, spot: EntityId, pos: Readonly<Vec3>): void {
  const t = state.tactical;
  const map = t ? mapOf(state) : null;
  if (!t || !map) return;
  const rt = runtimeOf(t);
  for (const s of companionsOf(state)) {
    const b = rt.bodies.get(s.id);
    const cp = s.party!;
    if (!b || b.task || cp.order !== 'follow' || s.status !== 'ok' || cp.cell !== t.cell) continue;
    if (Math.hypot(cp.pos[0] - pos[0], cp.pos[2] - pos[2]) > C.search.radius + 10 || Math.abs(cp.pos[1] - pos[1]) > 4) continue;
    const free = freeSpot(state, map, rt, pos[0], pos[1], pos[2], C.search.radius, spot);
    if (!free) break;
    rt.claimed.set(free.id, s.id);
    b.task = { kind: 'spot', id: free.id, pos: free.pos, t: 0 };
    b.taskT = 0;
  }
}

/** Waiting companions search nearby shelves; everyone cuts the ears of corpses close by when it is safe. */
function pickTask(state: GameState, map: TacticalMap, rt: Runtime, s: Survivor, cp: CompanionState, b: Body, dt: number): void {
  const t = state.tactical!;
  const pos = b.p.pos;
  // Ears within reach: cut them on the spot.
  let corpse: { id: EntityId; pos: Vec3; d: number } | null = null;
  const reach = cp.order === 'wait' && !b.task ? C.ears.walk : C.ears.reach;
  for (const c of t.corpses) {
    if (c.ears <= 0 || Math.abs(c.pos[1] - pos[1]) > 1.5) continue;
    const d = Math.hypot(c.pos[0] - pos[0], c.pos[2] - pos[2]);
    if (d < reach && (!corpse || d < corpse.d)) corpse = { id: c.id, pos: c.pos, d };
  }
  if (corpse && (!b.task || (b.task.kind === 'ears' && b.task.id !== corpse.id && corpse.d < 1))) {
    if (b.task?.kind !== 'ears') {
      dropTask(rt, b);
      b.task = { kind: 'ears', id: corpse.id, pos: [corpse.pos[0], corpse.pos[1], corpse.pos[2]], t: 0 };
    }
    return;
  }
  if (b.task || cp.order !== 'wait' || s.status !== 'ok') return;
  b.taskT -= dt;
  if (b.taskT > 0) return;
  b.taskT = 2; // look round every two seconds
  const home = cp.goal ?? pos;
  const free = freeSpot(state, map, rt, home[0], home[1], home[2], C.search.waitRadius);
  if (!free) return;
  rt.claimed.set(free.id, s.id);
  b.task = { kind: 'spot', id: free.id, pos: free.pos, t: 0 };
}

/** At the task's place: search the shelf / cut the ears. */
function workTask(state: GameState, rt: Runtime, s: Survivor, cp: CompanionState, b: Body, dt: number): void {
  const task = b.task!;
  task.t += dt;
  const t = state.tactical!;
  if (task.kind === 'ears') {
    const c = t.corpses.find((x) => x.id === task.id);
    if (!c || c.ears <= 0) {
      dropTask(rt, b);
      return;
    }
    if (task.t < C.ears.seconds) return;
    cp.carry.ears = (cp.carry.ears ?? 0) + c.ears;
    c.ears = 0;
    dropTask(rt, b);
    return;
  }
  const spot = t.lootSpots.find((x) => x.id === task.id);
  if (!spot || spot.taken) {
    dropTask(rt, b);
    return;
  }
  if (task.t < C.search.seconds) return;
  rt.searched.push({ survivor: s.id, spot: spot.id });
  dropTask(rt, b);
}

// ---------------------------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------------------------

/**
 * Handle `companionOrder` (T / Y / U). Returns a reason when there is nobody to give it to.
 * `at`: goto point; default where the player looks (the first thing the view ray hits).
 */
export function giveOrder(state: GameState, map: TacticalMap | null, order: CompanionOrder, who?: EntityId, at?: Vec3): string | null {
  const t = state.tactical;
  const all = companionsOf(state).filter((s) => who === undefined || s.id === who);
  const here = all.filter((s) => t && s.party!.cell === t.cell);
  if (here.length === 0) return 'noCompanions';
  const rt = t ? runtimeOf(t) : null;
  const cps = here.map((s) => s.party!);
  const waitNow = (cp: CompanionState): void => {
    cp.order = 'wait';
    cp.goal = [cp.pos[0], cp.pos[1], cp.pos[2]];
  };
  switch (order) {
    case 'follow':
      for (const cp of cps) {
        cp.order = 'follow';
        cp.goal = null;
      }
      break;
    case 'wait':
      cps.forEach(waitNow);
      break;
    case 'toggleWait': {
      const anyFollowing = cps.some((cp) => cp.order === 'follow');
      for (const cp of cps) {
        if (anyFollowing) waitNow(cp);
        else {
          cp.order = 'follow';
          cp.goal = null;
        }
      }
      break;
    }
    case 'goto': {
      const point = at ?? (map ? lookPoint(state, map) : null);
      if (!point || !map) return 'noPoint';
      cps.forEach((cp, i) => {
        // Spread round the point so that they do not stand in one another.
        const a = (i / Math.max(1, cps.length)) * Math.PI * 2;
        const r = cps.length > 1 ? 1.4 : 0;
        const x = Math.min(map.size - 3, Math.max(3, point[0] + Math.cos(a) * r));
        const z = Math.min(map.size - 3, Math.max(3, point[2] + Math.sin(a) * r));
        cp.order = 'goto';
        cp.goal = [x, supportAt(map, x, z, point[1] + 0.6), z];
      });
      break;
    }
    case 'fire':
      for (const cp of cps) cp.hold = false;
      break;
    case 'hold':
      for (const cp of cps) cp.hold = true;
      break;
    case 'toggleFire': {
      const anyFiring = cps.some((cp) => !cp.hold);
      for (const cp of cps) cp.hold = anyFiring;
      break;
    }
  }
  // A new order ends what they were doing.
  if (rt && (order === 'follow' || order === 'goto' || order === 'toggleWait')) {
    for (const s of here) {
      const b = rt.bodies.get(s.id);
      if (b) {
        dropTask(rt, b);
        b.route = null;
        b.stuckT = 0;
        b.bestD = Infinity;
      }
    }
  }
  return null;
}

/** Where the player's view ray first meets the world (within 300 m), feet height there. */
export function lookPoint(state: GameState, map: TacticalMap): Vec3 | null {
  const p = state.player;
  const eye: Vec3 = [p.pos[0], p.pos[1] + p.eye, p.pos[2]];
  const dir = viewDir(p.yaw, p.pitch);
  const hit = raycastWorld(map, eye, dir, 300);
  let x: number;
  let y: number;
  let z: number;
  if (hit) {
    // Just short of the wall / on the spot of ground hit.
    x = hit.pos[0] - dir[0] * 0.6;
    z = hit.pos[2] - dir[2] * 0.6;
    y = supportAt(map, x, z, hit.pos[1] + 0.3);
  } else {
    const d = 60;
    x = eye[0] + dir[0] * d;
    z = eye[2] + dir[2] * d;
    y = supportAt(map, x, z, eye[1]);
  }
  x = Math.min(map.size - 3, Math.max(3, x));
  z = Math.min(map.size - 3, Math.max(3, z));
  return [x, y, z];
}

/** Where a fallen companion lies (for their pack): the body's place in this area, else their saved place. */
export function bodyPos(state: GameState, s: Survivor): Vec3 | null {
  const t = state.tactical;
  if (!t || !s.party || s.party.cell !== t.cell) return null;
  const b = runtimes.get(t)?.bodies.get(s.id);
  return b ? [b.p.pos[0], b.p.pos[1], b.p.pos[2]] : [s.party.pos[0], s.party.pos[1], s.party.pos[2]];
}

/** What an order (a toggle) came to, for the notice: the state of the companions in this area now. */
export function resolvedOrder(state: GameState, order: CompanionOrder): 'follow' | 'wait' | 'goto' | 'fire' | 'hold' {
  const t = state.tactical;
  const here = companionsOf(state).filter((s) => t && s.party!.cell === t.cell);
  if (order === 'toggleWait') return here.some((s) => s.party!.order === 'follow') ? 'follow' : 'wait';
  if (order === 'toggleFire') return here.some((s) => s.party!.hold) ? 'hold' : 'fire';
  return order;
}
