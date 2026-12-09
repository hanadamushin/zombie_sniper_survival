// G1: outposts that run themselves (docs/02_systems_spec.md §8). Every morning, after the infection
// step, each outpost lives through the day just ended in numbers:
//
//   attack     the zombies that walked in (held back a day while a player stands in the cell)
//   work       food workers farm its fields or hunt and gather, scavengers search the cleared cells
//              it watches, builders put up its facilities; the defenders stand guard
//   supply     the convoy from the base: ammunition, and food when the outpost is about to run out
//   meals      the residents eat from the outpost's own stores; hunger costs morale, two hungry days
//              in a row and some of them walk off
//   roles      for the new day: the player's split, bent by what is short (defence, food, nothing to build)
//
// People move between the base and the outposts along the road (transit: counted nowhere until they
// arrive). Only a player standing in the outpost's cell may change its roles, its building order,
// its tier or hire there (`isPresent`); moving people is allowed from anywhere.

import { rand, randRange, stream, type RngState } from '../../core/rng.ts';
import type { CellId, GameState, JobId, Outpost, OutpostReport, StaticGrid, Survivor } from '../../core/types.ts';
import { BALANCE } from '../../data/balance.ts';
import { BUILD } from '../../data/buildings.ts';
import { COLONY } from '../../data/colony.ts';
import { FACILITIES, FACILITY_IDS, OUTPOST, OUTPOST_ROLES, isOutpostRes, type FacilityId, type OutpostRes, type OutpostRole } from '../../data/outposts.ts';
import { traitOf } from '../../data/traits.ts';
import { techUnlocked } from '../build/structures.ts';
import { foodNeedPerDay } from '../colony/economy.ts';
import { aptitude, jobMul, mealPerDay, outputPerHour, seasonOf, workHours } from '../colony/jobs.ts';
import { lootYield } from '../colony/loot.ts';
import { changeMorale, killSurvivor } from '../colony/morale.ts';
import { logEntry, moveEars, moveStock, type ColonyCtx } from '../colony/stock.ts';
import { arrivalPos, askedWage, homeRoom, payFee, returnHidden, takeCandidate } from '../colony/survivors.ts';
import { getMod, hasFlag } from '../research/modifiers.ts';
import { dangerOf, isCleared, removeZombies } from './derive.ts';
import {
  ammoCap, facilityCount, facilityMorale, facilityMul, facilitySum, farmPlotsAt, garrisonOf, guardValue, isPresent, outpostById, outpostDefense, outpostRoom,
  playersThere, prep, stockOf, storeCap, moveOutpostStock, supplyDelay, tierOf, watchRange,
} from './garrison.ts';
import { cellDistance, cellsWithin } from './grid.ts';
import { findRoute, travelFactor } from './travel.ts';

const O = BUILD.outpost;
const DAY = BALANCE.time.minutesPerDay;

/** The job at the base whose aptitude and technology a role draws on. */
export const ROLE_JOB: Readonly<Record<OutpostRole, JobId>> = { defense: 'defense', food: 'farming', scavenge: 'scavenging', build: 'construction' };

// ---------------------------------------------------------------------------------------------
// Numbers the outpost screen shows as well
// ---------------------------------------------------------------------------------------------

/** One resident's output in a role over a working day (the base's formula, technology included). */
export function dayOutput(state: GameState, s: Survivor, role: OutpostRole): number {
  const job = ROLE_JOB[role];
  return outputPerHour(s, job) * workHours(s) * jobMul(state, job);
}

/** Food the residents eat per day (a field kitchen saves some: T1). */
export function outpostFoodNeed(state: GameState, o: Outpost): number {
  let need = 0;
  for (const s of garrisonOf(state, o)) need += mealPerDay(s);
  return need * getMod(state, 'food.use', 1) * facilityMul(o, 'eatMul');
}

/** Days the outpost's food lasts (Infinity when nobody lives there). */
export function outpostFoodDays(state: GameState, o: Outpost): number {
  const need = outpostFoodNeed(state, o);
  return need > 0 ? stockOf(o, 'food') / need : Infinity;
}

/**
 * Food these workers make in a day: the best on the fields (two a plot), the others hunting and
 * gathering. T1: `forage.yield` helps the gatherers, `outpost.farm` the whole of it.
 */
export function foodMade(state: GameState, o: Outpost, workers: readonly Survivor[], day: number): number {
  if (workers.length === 0) return 0;
  const F = COLONY.farm;
  const perPoint = getMod(state, 'farm.yield', F.foodPerPlotDay / F.refPoints) * seasonOf(state, day) * getMod(state, 'outpost.farm', 1);
  const outs = workers.map((s) => dayOutput(state, s, 'food')).sort((a, b) => b - a);
  const full = Math.round(farmPlotsAt(o) * F.workersPerPlot);
  const forage = Math.min(1, OUTPOST.forageShare * getMod(state, 'forage.yield', 1));
  let food = 0;
  outs.forEach((v, i) => (food += v * (i < full ? 1 : forage)));
  return food * perPoint;
}

/** Why this facility cannot be started now, or null. */
export function facilityError(state: GameState, o: Outpost, id: FacilityId): string | null {
  const def = FACILITIES[id];
  if (!def) return 'unknownFacility';
  if (!techUnlocked(state, def.tech)) return 'locked';
  const building = o.building?.id === id ? 1 : 0;
  if (facilityCount(o, id) + building >= def.max[o.tier - 1]!) return 'maxed';
  for (const [res, n] of Object.entries(def.cost) as [OutpostRes, number][]) if (stockOf(o, res) < n - 1e-9) return 'noMaterials';
  return null;
}

/** What the residents put up next on their own: what is short first, then the rest in a fixed order. */
function autoOrder(state: GameState, o: Outpost): FacilityId[] {
  const order: FacilityId[] = [];
  const threatened = (o.threat ?? 0) * OUTPOST.threatMargin > o.defense * O.fallFactor;
  if (threatened) order.push('wall', 'watchtower');
  if ((o.report?.food ?? 0) < outpostFoodNeed(state, o) || facilityCount(o, 'field') === 0) order.push('field');
  if (outpostRoom(state, o) <= 1) order.push('bunk');
  if (threatened) order.push('rampart');
  if ((o.report?.food ?? 0) < outpostFoodNeed(state, o)) order.push('kitchen');
  if (outpostRoom(state, o) <= 1) order.push('hall');
  order.push('field', 'bunk', 'wall', 'watchtower', 'store', 'workshop', 'kitchen', 'infirmary', 'rampart', 'hall');
  return order;
}

/** The next facility to start: the player's order first (as far as it can be started), then the residents' own. */
export function nextFacility(state: GameState, o: Outpost): FacilityId | null {
  for (const id of [...(o.priority ?? []), ...autoOrder(state, o)]) if (facilityError(state, o, id) === null) return id;
  return null;
}

/** Anything left to build that the tier and the base's technology allow (whether or not the materials are there). */
function moreToBuild(state: GameState, o: Outpost): boolean {
  return FACILITY_IDS.some((id) => {
    const e = facilityError(state, o, id);
    return e === null || e === 'noMaterials';
  });
}

// ---------------------------------------------------------------------------------------------
// Roles
// ---------------------------------------------------------------------------------------------

/** Split n people by percentages: largest remainder, ties in role order. */
export function apportion(n: number, roles: Record<OutpostRole, number>): Record<OutpostRole, number> {
  let total = 0;
  for (const r of OUTPOST_ROLES) total += Math.max(0, roles[r] ?? 0);
  const shares = total > 0 ? roles : OUTPOST.defaultRoles;
  if (total <= 0) total = 100;
  const out = { defense: 0, food: 0, scavenge: 0, build: 0 } as Record<OutpostRole, number>;
  const frac: [OutpostRole, number][] = [];
  let used = 0;
  for (const r of OUTPOST_ROLES) {
    const exact = (n * Math.max(0, shares[r] ?? 0)) / total;
    out[r] = Math.floor(exact + 1e-9);
    used += out[r];
    frac.push([r, exact - out[r]]);
  }
  frac.sort((a, b) => b[1] - a[1] || OUTPOST_ROLES.indexOf(a[0]) - OUTPOST_ROLES.indexOf(b[0]));
  for (let i = 0; used < n; i++, used++) out[frac[i % frac.length]![0]] += 1;
  return out;
}

/** Defenders the expected attack calls for (the others still help at OUTPOST.civilShare). */
function defendersNeeded(state: GameState, o: Outpost, fit: readonly Survivor[]): number {
  const want = ((o.threat ?? 0) * OUTPOST.threatMargin) / O.fallFactor;
  let d = tierOf(o.tier).defense + facilitySum(o, 'defense');
  for (const s of fit) d += guardValue(s, 'food');
  if (d >= want) return 0;
  const extra = fit.map((s) => guardValue(s, 'defense') - guardValue(s, 'food')).sort((a, b) => b - a);
  for (let k = 0; k < extra.length; k++) {
    d += extra[k]!;
    if (d >= want) return k + 1;
  }
  return fit.length;
}

/** Move one person into `role` from the first of `from` that has anyone above its floor. */
function shift(counts: Record<OutpostRole, number>, role: OutpostRole, from: readonly OutpostRole[], floor: Partial<Record<OutpostRole, number>> = {}): boolean {
  for (const r of from) {
    if (counts[r] > (floor[r] ?? 0)) {
      counts[r]--;
      counts[role]++;
      return true;
    }
  }
  return false;
}

/**
 * The residents decide who does what today: the player's split (OUTPOST.defaultRoles until set),
 * then what is short — always someone on watch, enough defenders for the attack they expect, food
 * workers when the stores run low, and no builders when there is nothing to build — and then each
 * to the role that suits them best compared with their other skills.
 */
export function assignRoles(state: GameState, o: Outpost, day = state.time.day): void {
  prep(o);
  const fit = garrisonOf(state, o).filter((s) => s.status === 'ok').sort((a, b) => a.id - b.id);
  const n = fit.length;
  if (n === 0) return;
  const counts = apportion(n, o.roles!);
  // Defence: someone always keeps watch; more when an attack is expected.
  const guards = Math.min(n, Math.max(1, defendersNeeded(state, o, fit)));
  while (counts.defense < guards && shift(counts, 'defense', ['scavenge', 'build', 'food']));
  // Food: the stores are low and the food workers would make less than is eaten.
  const need = outpostFoodNeed(state, o);
  if (stockOf(o, 'food') < OUTPOST.foodDays * need) {
    const farmers = [...fit].sort((a, b) => dayOutput(state, b, 'food') - dayOutput(state, a, 'food') || a.id - b.id);
    while (counts.food < n && foodMade(state, o, farmers.slice(0, counts.food), day) < need) {
      if (!shift(counts, 'food', ['scavenge', 'build', 'defense'], { defense: guards })) break;
    }
  }
  // Nothing the tier and the technology allow is left to build: the builders search instead.
  if (counts.build > 0 && !o.building && !moreToBuild(state, o)) {
    counts.scavenge += counts.build;
    counts.build = 0;
  }
  // Each to the role that suits them best, relative to their own other skills.
  const score = (s: Survivor, r: OutpostRole): number => {
    let mean = 0;
    for (const q of OUTPOST_ROLES) mean += aptitude(s, ROLE_JOB[q]);
    return aptitude(s, ROLE_JOB[r]) - mean / OUTPOST_ROLES.length;
  };
  const left = new Set(fit);
  const slots = { ...counts };
  for (let k = 0; k < n; k++) {
    let best: { s: Survivor; r: OutpostRole; v: number } | null = null;
    for (const s of left) {
      for (const r of OUTPOST_ROLES) {
        if (slots[r] <= 0) continue;
        const v = score(s, r);
        if (!best || v > best.v + 1e-9) best = { s, r, v };
      }
    }
    if (!best) break;
    best.s.role = best.r;
    slots[best.r]--;
    left.delete(best.s);
  }
  o.defense = outpostDefense(state, o);
}

/** Residents by role (the injured keep theirs but rest). */
export function roleCounts(state: GameState, o: Outpost): Record<OutpostRole, number> {
  const out = { defense: 0, food: 0, scavenge: 0, build: 0 } as Record<OutpostRole, number>;
  for (const s of garrisonOf(state, o)) out[s.role ?? 'defense']++;
  return out;
}

// ---------------------------------------------------------------------------------------------
// Moving people (transit)
// ---------------------------------------------------------------------------------------------

const nowOf = (c: ColonyCtx): number => c.day * DAY + c.minute;

/** Game minutes on the road between two cells (the expeditions' route; vehicles shorten it). Null when there is no way. */
export function moveMinutes(state: GameState, grid: StaticGrid | null, from: CellId, to: CellId): number | null {
  if (from === to || !grid) return 0;
  const route = findRoute(grid, from, to);
  if (!route) return null;
  return Math.max(1, Math.round(route.minutes * travelFactor(state)));
}

/** Where someone is now (cell), or null. */
function cellOfPerson(state: GameState, s: Survivor): CellId | null {
  const loc = s.location;
  if (loc.kind === 'outpost') return outpostById(state, loc.id)?.cell ?? null;
  if (loc.kind === 'transit') return loc.cell;
  return state.world.homeCell;
}

/** Why this survivor cannot be sent there (`to` null: the base) now, or null. */
export function moveError(state: GameState, grid: StaticGrid | null, s: Survivor, to: Outpost | null): string | null {
  const loc = s.location;
  if (loc.kind === 'transit') return 'onTheRoad';
  if (loc.kind !== 'home' && loc.kind !== 'outpost') return 'notAvailable';
  const from = loc.kind === 'outpost' ? outpostById(state, loc.id) : null;
  if (loc.kind === 'outpost' && !from) return 'unknownOutpost';
  if ((from?.id ?? null) === (to?.id ?? null)) return to ? 'samePlace' : 'notPosted';
  // Only the fit go out to an outpost; anyone may come back.
  if (to && s.status !== 'ok') return 'notAvailable';
  if (to ? outpostRoom(state, to) <= 0 : homeRoom(state) <= 0) return to ? 'outpostFull' : 'popCap';
  const a = cellOfPerson(state, s);
  const b = to ? to.cell : state.world.homeCell;
  if (a === null || b === null) return 'noMap';
  if (moveMinutes(state, grid, a, b) === null) return 'noRoute';
  return null;
}

/** Off they go: out of their outpost, onto the road (arriving at once when the way takes no time). */
function depart(c: ColonyCtx, s: Survivor, to: Outpost | null): number {
  const { state, grid } = c;
  const fromCell = cellOfPerson(state, s) ?? state.world.homeCell!;
  if (s.location.kind === 'outpost') {
    const from = outpostById(state, s.location.id);
    if (from) {
      from.garrison = from.garrison.filter((id) => id !== s.id);
      from.defense = outpostDefense(state, from);
    }
  }
  const toCell = to ? to.cell : state.world.homeCell!;
  let minutes = moveMinutes(state, grid, fromCell, toCell);
  if (minutes === null) minutes = grid ? cellDistance(grid, fromCell, toCell) * BALANCE.world.travel.minutesPerCell : 0; // over the hills
  delete s.role;
  s.task = null;
  s.location = { kind: 'transit', to: to ? to.id : null, cell: toCell, arrive: nowOf(c) + minutes };
  c.emit({ type: 'residentMoving', id: s.id, to: to ? to.id : null, minutes });
  if (minutes <= 0) arrive(c, s);
  return minutes;
}

/** Someone on the road gets there: into the outpost (if it still stands), else home. */
function arrive(c: ColonyCtx, s: Survivor): void {
  const { state } = c;
  const loc = s.location;
  if (loc.kind !== 'transit') return;
  const o = loc.to !== null ? outpostById(state, loc.to) : undefined;
  if (o) {
    s.location = { kind: 'outpost', id: o.id };
    s.task = null;
    o.garrison.push(s.id);
    delete o.fallenDay;
    assignRoles(state, o, c.day);
    logEntry(c, 'outpost', 'log.residentArrived', { name: s.name, cell: o.cell });
  } else {
    s.location = { kind: 'home' };
    s.pos = arrivalPos(state);
    s.task = null;
    logEntry(c, 'people', 'log.residentHome', { name: s.name });
  }
  c.emit({ type: 'residentArrived', id: s.id, to: o ? o.id : null });
}

/** Every colony minute: whoever's journey ends now arrives. */
export function transitMinute(c: ColonyCtx): void {
  const now = nowOf(c);
  for (const s of c.state.colony.survivors) if (s.location.kind === 'transit' && s.location.arrive <= now) arrive(c, s);
}

/** Send a survivor to an outpost, or back to the base (outpost null). Allowed from anywhere. */
export function assignGarrison(c: ColonyCtx, survivorId: number, outpostId: number | null): string | null {
  const { state, grid } = c;
  const s = state.colony.survivors.find((x) => x.id === survivorId);
  if (!s) return 'unknownSurvivor';
  const to = outpostId === null ? null : outpostById(state, outpostId);
  if (to === undefined) return 'unknownOutpost';
  const error = moveError(state, grid, s, to);
  if (error) return error;
  const minutes = depart(c, s, to);
  if (to) logEntry(c, 'outpost', 'log.outpostPosted', { cell: to.cell, name: s.name, hours: Math.round(minutes / 6) / 10 });
  else logEntry(c, 'outpost', 'log.residentRecalled', { name: s.name, hours: Math.round(minutes / 6) / 10 });
  return null;
}

/**
 * Where people from a fallen or starving outpost go: the base when it has room (if `homeFirst`),
 * else the nearest place with room (the base included). Undefined: nowhere has room.
 */
function refuge(state: GameState, grid: StaticGrid | null, from: Outpost, homeFirst: boolean): Outpost | null | undefined {
  const home = state.world.homeCell;
  const homeOk = home !== null && homeRoom(state) > 0;
  if (homeFirst && homeOk) return null;
  let best: { o: Outpost | null; d: number } | null = homeOk && grid ? { o: null, d: cellDistance(grid, from.cell, home) } : homeOk ? { o: null, d: 0 } : null;
  for (const o of state.world.outposts) {
    if (o === from || outpostRoom(state, o) <= 0) continue;
    const d = grid ? cellDistance(grid, from.cell, o.cell) : 0;
    if (!best || d < best.d) best = { o, d };
  }
  return best ? best.o : undefined;
}

/** A resident leaves: for the base or another outpost, or (nowhere has room) away for good. */
function leave(c: ColonyCtx, s: Survivor, from: Outpost, homeFirst: boolean): 'moved' | 'gone' {
  const to = refuge(c.state, c.grid, from, homeFirst);
  if (to !== undefined) {
    depart(c, s, to);
    return 'moved';
  }
  const colony = c.state.colony;
  colony.survivors = colony.survivors.filter((x) => x !== s);
  from.garrison = from.garrison.filter((id) => id !== s.id);
  returnHidden(c.state, from.cell);
  logEntry(c, 'outpost', 'log.residentLeft', { name: s.name, cell: from.cell });
  c.emit({ type: 'survivorLeft', id: s.id, reason: 'outpost' });
  return 'gone';
}

// ---------------------------------------------------------------------------------------------
// Orders given at the outpost
// ---------------------------------------------------------------------------------------------

function presentAt(c: ColonyCtx, id: number): Outpost | string {
  const o = outpostById(c.state, id);
  if (!o) return 'unknownOutpost';
  if (!isPresent(c.state, o)) return 'notPresent';
  return prep(o);
}

/** The split of the residents by role (percent; normalised to 100). */
export function setRoles(c: ColonyCtx, id: number, roles: Record<OutpostRole, number>): string | null {
  const o = presentAt(c, id);
  if (typeof o === 'string') return o;
  let total = 0;
  for (const r of OUTPOST_ROLES) {
    const v = roles?.[r];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return 'badRoles';
    total += v;
  }
  if (total <= 0) return 'badRoles';
  const next = {} as Record<OutpostRole, number>;
  for (const r of OUTPOST_ROLES) next[r] = Math.round((roles[r] / total) * 1000) / 10;
  o.roles = next;
  assignRoles(c.state, o, c.day);
  logEntry(c, 'outpost', 'log.outpostRoles', { cell: o.cell });
  return null;
}

/** The facilities to build first, in this order (empty: the residents choose). */
export function setPriority(c: ColonyCtx, id: number, order: readonly FacilityId[]): string | null {
  const o = presentAt(c, id);
  if (typeof o === 'string') return o;
  if (!Array.isArray(order as unknown)) return 'unknownFacility';
  const list: FacilityId[] = [];
  for (const f of order as readonly FacilityId[]) {
    if (!(FACILITY_IDS as readonly string[]).includes(f)) return 'unknownFacility';
    if (!techUnlocked(c.state, FACILITIES[f].tech)) return 'locked';
    if (!list.includes(f)) list.push(f);
  }
  o.priority = list;
  // Builders on hand start at once when nothing is going up.
  if (!o.building) startNext(c, o);
  assignRoles(c.state, o, c.day);
  return null;
}

/** Hire a candidate found within the outpost's watch: they live there. */
export function hireAtOutpost(c: ColonyCtx, id: number, candidateId: number): string | null {
  const o = presentAt(c, id);
  if (typeof o === 'string') return o;
  const { state, grid } = c;
  const s = state.colony.candidates.find((x) => x.id === candidateId);
  if (!s) return 'unknownCandidate';
  if (s.fromCell === undefined || !grid || cellDistance(grid, s.fromCell, o.cell) > Math.max(1, watchRange(o))) return 'tooFar';
  if (outpostRoom(state, o) <= 0) return 'outpostFull';
  const fee = payFee(c, s);
  if (fee === null) return 'noEars';
  takeCandidate(state, s);
  s.task = null;
  s.location = { kind: 'outpost', id: o.id };
  state.colony.survivors.push(s);
  o.garrison.push(s.id);
  delete o.fallenDay;
  assignRoles(state, o, c.day);
  logEntry(c, 'outpost', 'log.hiredAtOutpost', { name: s.name, fee, wage: askedWage(state, s), cell: o.cell });
  c.emit({ type: 'survivorHired', id: s.id });
  return null;
}

// ---------------------------------------------------------------------------------------------
// The day
// ---------------------------------------------------------------------------------------------

/** Start the next facility if one can be started: its materials leave the stores now. */
function startNext(c: ColonyCtx, o: Outpost): boolean {
  const id = nextFacility(c.state, o);
  if (!id) return false;
  for (const [res, n] of Object.entries(FACILITIES[id].cost) as [OutpostRes, number][]) moveOutpostStock(o, res, -n);
  o.building = { id, work: 0 };
  if (o.priority?.[0] === id) o.priority = o.priority.slice(1);
  return true;
}

function build(c: ColonyCtx, o: Outpost, points: number): void {
  let left = points * (facilityCount(o, 'workshop') > 0 ? FACILITIES.workshop.buildMul ?? 1 : 1);
  while (left > 1e-9) {
    if (!o.building && !startNext(c, o)) break;
    const b = o.building!;
    const need = FACILITIES[b.id].work - b.work;
    if (left < need) {
      b.work += left;
      break;
    }
    left -= need;
    (o.facilities ??= {})[b.id] = facilityCount(o, b.id) + 1;
    o.building = null;
    logEntry(c, 'outpost', 'log.outpostBuilt', { cell: o.cell, facility: b.id });
    c.emit({ type: 'outpostBuilt', id: o.id, facility: b.id });
  }
}

/** The cleared cell with the most left to find within the outpost's watch; its own cell at least. */
export function searchCell(state: GameState, grid: StaticGrid, o: Outpost): CellId {
  const { loot, Z } = state.world.cells;
  let best = o.cell;
  let bestLoot = loot[o.cell] ?? 0;
  const range = watchRange(o);
  if (range <= 0) return best;
  for (const id of cellsWithin(grid, o.cell, range)) {
    if (id === o.cell || !grid.cells[id] || !isCleared(Z[id] ?? 0)) continue;
    const l = loot[id] ?? 0;
    if (l > bestLoot + 1e-9) {
      best = id;
      bestLoot = l;
    }
  }
  return best;
}

/** Ears from the scavengers' kills wait here until they make a whole ear (flags: JSON-safe). */
const EAR_CARRY = 'outpostEarCarry';

function scavenge(c: ColonyCtx, o: Outpost, workers: readonly Survivor[], rng: RngState, report: OutpostReport): number {
  const { state, grid } = c;
  if (!grid || workers.length === 0) return 0;
  const cells = state.world.cells;
  let points = 0;
  for (const s of workers) points += dayOutput(state, s, 'scavenge');
  points *= OUTPOST.scavengeShare;
  const cell = searchCell(state, grid, o);
  report.searched = cell;
  const land = grid.cells[cell]?.land;
  const loot = Math.max(0, cells.loot[cell] ?? 0);
  if (land && loot > 0 && points > 0) {
    for (const [res, expected] of lootYield(land, points)) {
      const amount = expected * loot;
      let kept = 0;
      if (res === 'ammo') {
        kept = Math.max(0, Math.min(amount, ammoCap(o) - o.ammo));
        o.ammo += kept;
      } else if (isOutpostRes(res)) kept = moveOutpostStock(o, res, amount);
      if (kept > 0) report.haul[res as OutpostRes | 'ammo'] = (report.haul[res as OutpostRes | 'ammo'] ?? 0) + kept;
    }
    cells.loot[cell] = Math.max(0, loot - points * COLONY.expedition.lootPerPoint);
  }
  // They put down what crosses their path, and now and then one of them gets hurt.
  const danger = dangerOf(cells.Z[cell] ?? 0);
  let kills = 0;
  for (const s of workers) {
    kills += removeZombies(state, cell, OUTPOST.kills);
    if (rand(rng) < OUTPOST.hurt * (0.5 + danger) * facilityMul(o, 'hurtMul')) {
      s.hp = Math.min(s.hp, randRange(rng, OUTPOST.hurtHp[0], OUTPOST.hurtHp[1]));
      if (s.hp < COLONY.health.fitHp) s.status = 'injured';
      logEntry(c, 'outpost', 'log.residentHurt', { name: s.name, cell: o.cell });
    }
  }
  report.kills += kills;
  return kills * BALANCE.combat.ears.perCorpse * BUILD.raid.earRate;
}

/** The outpost falls: some die, the rest flee; each facility may be wrecked, the stores are lost. */
function fall(c: ColonyCtx, o: Outpost, attack: number, rng: RngState, report: OutpostReport): void {
  const { state } = c;
  let dead = 0;
  for (const s of garrisonOf(state, o)) {
    if (rand(rng) < O.deathChance) {
      killSurvivor(c, s, 'outpost');
      dead++;
    } else leave(c, s, o, false);
  }
  o.garrison = [];
  let kept = 0;
  for (const id of FACILITY_IDS) {
    const n = facilityCount(o, id);
    if (n === 0) continue;
    let left = 0;
    for (let k = 0; k < n; k++) if (rand(rng) >= OUTPOST.fallBreak) left++;
    if (left > 0) o.facilities![id] = left;
    else delete o.facilities![id];
    kept += left;
  }
  o.stock = {};
  o.ammo = 0;
  o.building = null;
  o.convoy = null;
  o.held = null;
  o.hungryDays = 0;
  report.fell = true;
  o.report = report;
  if (kept === 0) {
    // Nothing left standing: the place is gone.
    state.world.outposts = state.world.outposts.filter((x) => x !== o);
    logEntry(c, 'outpost', 'log.outpostLost', { cell: o.cell, n: Math.round(attack), dead });
    c.emit({ type: 'outpostLost', id: o.id, cell: o.cell });
    return;
  }
  o.fallenDay = state.time.day;
  o.defense = outpostDefense(state, o);
  logEntry(c, 'outpost', 'log.outpostRuined', { cell: o.cell, n: Math.round(attack), dead, kept });
  c.emit({ type: 'outpostLost', id: o.id, cell: o.cell, ruin: true });
}

/** The supply run: what arrives today, and what leaves the base for the outpost. */
function supply(c: ColonyCtx, o: Outpost, grid: StaticGrid): void {
  const { state } = c;
  if (o.convoy && state.time.day >= o.convoy.day) {
    o.ammo = Math.min(ammoCap(o), o.ammo + o.convoy.ammo);
    if (o.convoy.food) moveOutpostStock(o, 'food', o.convoy.food);
    c.emit({ type: 'outpostSupplied', id: o.id, ammo: o.convoy.ammo });
    o.convoy = null;
  }
  if (o.garrison.length === 0) return;
  const delay = supplyDelay(state, grid, o);
  // Food when the outpost is about to run out, counting the days on the road and what is already on
  // it (never what the base needs for its own next day). It goes with a convoy that is on its way.
  let food = 0;
  const need = outpostFoodNeed(state, o);
  const onRoad = o.convoy?.food ?? 0;
  if (need > 0 && stockOf(o, 'food') + onRoad < (OUTPOST.supplyBelowDays + delay) * need) {
    const spare = state.colony.stock.food - foodNeedPerDay(state);
    const room = storeCap(o, 'food') - stockOf(o, 'food') - onRoad;
    const carts = (OUTPOST.supplyFoodBase + OUTPOST.supplyFoodPerTier * o.tier) * Math.max(1, delay) - onRoad;
    const want = Math.min((OUTPOST.supplyFoodDays + delay) * need - stockOf(o, 'food') - onRoad, spare, room, carts);
    if (want > 0.05) food = moveStock(c, 'food', -Math.round(want * 10) / 10);
  }
  if (o.convoy) {
    if (food > 0) o.convoy.food = (o.convoy.food ?? 0) + food;
    return;
  }
  const short = ammoCap(o) - o.ammo;
  const rate = getMod(state, 'outpost.supply', O.supplyBase + O.supplyPerTier * o.tier);
  const ammoWant = Math.floor(Math.min(short, rate, state.colony.stock.ammo));
  const ammo = ammoWant > 0 ? moveStock(c, 'ammo', -ammoWant) : 0;
  if (ammo <= 0 && food <= 0) return;
  if (delay <= 0) {
    o.ammo += ammo;
    if (food > 0) moveOutpostStock(o, 'food', food);
    c.emit({ type: 'outpostSupplied', id: o.id, ammo });
  } else o.convoy = food > 0 ? { day: state.time.day + delay, ammo, food } : { day: state.time.day + delay, ammo };
}

/** Meals, morale and rest for the day just ended. Returns whether everyone ate their fill. */
function meals(c: ColonyCtx, o: Outpost, report: OutpostReport): boolean {
  const { state } = c;
  const people = garrisonOf(state, o);
  if (people.length === 0) return true;
  const need = outpostFoodNeed(state, o);
  const eaten = moveOutpostStock(o, 'food', -Math.min(stockOf(o, 'food'), need));
  report.eaten = eaten;
  const fed = eaten >= need - 1e-6;
  const M = COLONY.morale;
  const H = COLONY.health;
  const hungerMul = getMod(state, 'morale.hungry', 1);
  const moraleMax = getMod(state, 'morale.max', 100);
  const noStarve = hasFlag(state, 'noStarve');
  for (const s of people) {
    if (fed) changeMorale(s, OUTPOST.fedMorale);
    else if (eaten > 0) changeMorale(s, M.hungry * hungerMul);
    else {
      changeMorale(s, M.starving * hungerMul);
      if (!noStarve) s.hp -= H.starveHp;
    }
    changeMorale(s, OUTPOST.housedMorale + facilityMorale(o) + (traitOf(s.trait).moralePerDay ?? 0));
    if (s.morale > moraleMax) s.morale = moraleMax;
    if (s.hp <= 0) {
      killSurvivor(c, s, 'starvation');
      continue;
    }
    // Rest.
    if (s.hp < 100) s.hp = Math.min(100, s.hp + OUTPOST.restPerDay * facilityMul(o, 'healMul'));
    if (s.status === 'injured' && s.hp >= H.fitHp - 1e-6) s.status = 'ok';
  }
  o.garrison = o.garrison.filter((id) => state.colony.survivors.some((s) => s.id === id));
  return fed;
}

/**
 * Once a day, after the infection step. `inflow[i]` is the number of zombies that walked into
 * outpost i's cell today: the attack. Then the day's work, the supply run, meals, and the roles
 * for the new day.
 */
export function outpostsDay(c: ColonyCtx, inflow: readonly number[]): void {
  const { state, grid } = c;
  if (!grid) return;
  const rng = stream(state, 'world.outposts');
  const Z = state.world.cells.Z;
  let ears = 0;
  const list = [...state.world.outposts];
  list.forEach((o, i) => {
    prep(o);
    // Residents who died or left elsewhere.
    o.garrison = o.garrison.filter((id) => state.colony.survivors.some((s) => s.id === id && s.location.kind === 'outpost' && s.location.id === o.id));
    o.defense = outpostDefense(state, o);
    const report: OutpostReport = { day: state.time.day, food: 0, eaten: 0, haul: {}, build: 0, attack: 0, defense: o.defense, kills: 0 };
    const before = o.report;

    // --- the attack (a player in the cell fights it there: it waits a day) ---
    let attack = inflow[i] ?? 0;
    if (o.held) {
      const z = Z[o.cell] ?? 0;
      attack += o.held.n * (o.held.z > 0 ? Math.min(1, z / o.held.z) : 1);
      o.held = null;
    }
    report.attack = attack;
    o.threat = Math.max(attack, (o.threat ?? 0) * OUTPOST.threatDecay);
    if (attack >= 1 && playersThere(state, o)) {
      o.held = { n: attack, z: Z[o.cell] ?? 0 };
      report.held = true;
      logEntry(c, 'outpost', 'log.outpostAttackHeld', { cell: o.cell, n: Math.round(attack) });
      attack = 0;
    }
    if (attack > o.defense * O.fallFactor) {
      fall(c, o, attack, rng, report);
      return;
    }
    if (attack >= 1 && o.garrison.length > 0) {
      const killed = removeZombies(state, o.cell, Math.round(attack * O.killShare));
      if (killed > 0) {
        report.kills += killed;
        moveEars(c, 'income', Math.floor(killed * BALANCE.combat.ears.perCorpse * BUILD.raid.earRate));
        logEntry(c, 'outpost', 'log.outpostHeld', { cell: o.cell, n: killed });
      }
    }

    // --- the day's work, by the roles they had ---
    const fit = garrisonOf(state, o).filter((s) => s.status === 'ok');
    const by = (r: OutpostRole): Survivor[] => fit.filter((s) => (s.role ?? 'defense') === r);
    report.food = foodMade(state, o, by('food'), state.time.day - 1);
    moveOutpostStock(o, 'food', report.food);
    ears += scavenge(c, o, by('scavenge'), rng, report);
    for (const s of by('build')) report.build += dayOutput(state, s, 'build');
    build(c, o, report.build);

    // --- supply, meals, rest ---
    supply(c, o, grid);
    const fed = meals(c, o, report);
    o.hungryDays = fed ? 0 : (o.hungryDays ?? 0) + 1;
    if (!fed && o.hungryDays === 1) logEntry(c, 'outpost', 'log.outpostHungry', { cell: o.cell });

    // --- two hungry days in a row: some of them walk off ---
    if ((o.hungryDays ?? 0) >= OUTPOST.withdrawDays && o.garrison.length > 0) {
      const people = garrisonOf(state, o).sort((a, b) => a.morale - b.morale || a.id - b.id);
      const n = Math.max(1, Math.ceil(people.length * OUTPOST.withdrawShare));
      let gone = 0;
      for (const s of people.slice(0, n)) if (leave(c, s, o, true) === 'gone') gone++;
      o.hungryDays = 0;
      logEntry(c, 'outpost', 'log.outpostWithdrew', { cell: o.cell, n, gone });
      c.emit({ type: 'outpostWithdrew', id: o.id, n });
    }

    // --- the new day ---
    assignRoles(state, o, state.time.day);
    o.defense = outpostDefense(state, o);
    report.defense = o.defense;
    report.danger = o.garrison.length > 0 && o.threat * OUTPOST.threatMargin > o.defense * O.fallFactor;
    if (report.danger && !before?.danger) logEntry(c, 'outpost', 'log.outpostDanger', { cell: o.cell, n: Math.round(o.threat), defense: Math.round(o.defense) });
    o.report = report;
  });
  // The scavengers' kills: ears to the base, in whole ears.
  const total = ears + Number(state.flags[EAR_CARRY] ?? 0);
  const whole = Math.floor(total + 1e-9);
  state.flags[EAR_CARRY] = Math.round((total - whole) * 1000) / 1000;
  if (whole > 0) moveEars(c, 'income', whole);
}
