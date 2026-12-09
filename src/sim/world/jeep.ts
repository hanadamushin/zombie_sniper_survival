// V1: the Self-Defense Force jeep. There is one; it stands in a cell (beside the headquarters at
// the start) and the party gets into it there to drive over the strategic map: faster than walking,
// for fuel (docs/02_systems_spec.md §2.6). Nobody drives it inside an area: there it is a thing that
// stands (collision boxes through build/index.ts, E opens the strategic map).
//
//   fuel     the jeep carries its own (`jeep.fuel`, JEEP.tank at most). Leaving the base or an outpost
//            it is filled up from the colony's stores; elsewhere what the party carries in its packs is
//            poured in (E at the jeep, or when the tank does not reach). A journey's fuel is spent
//            when it starts. A jeep left dry far out is walked a can from the base (jeepCan).
//   seats    JEEP.seats for the players, the companions (C1) and the people under protection
//            (colony/rescue.ts). Players and companions must all fit, or the jeep does not go; of the
//            rescued the first get the free seats and the others are left to wait.
//   rescue   people under protection who arrive at the base or an outpost in the jeep (or who are
//            let off it there: E) become candidates.

import type { CellId, GameState, JeepState, StaticGrid } from '../../core/types.ts';
import { JEEP } from '../../data/jeep.ts';
import type { Solid, TacticalMap } from '../../gen/index.ts';
import { overlayOf } from '../build/structures.ts';
import { followers, leaveBehind, walkedIn, welcome } from '../colony/rescue.ts';
import { logEntry, moveStock, type ColonyCtx } from '../colony/stock.ts';
import { getMod } from '../research/modifiers.ts';
import { companionsOf } from '../tactical/companions.ts';
import { heightAt, isWalkable, waterDepthAt } from '../tactical/collision.ts';
import { party, partySize } from '../tactical/party.ts';
import { cellDistance } from './grid.ts';
import { isStation } from './outposts.ts';
import { findRoute, isSeaLeg, legFactor } from './travel.ts';

/** `Solid.ref` of the jeep's boxes (props have -1). */
export const JEEP_REF = -2;

const round1 = (v: number): number => Math.round(v * 10) / 10;

/** The jeep, when it stands in the cell the party is in (and nobody is on the road). */
export function jeepHere(state: GameState): JeepState | null {
  const j = state.world.jeep;
  return j && !state.world.travel && j.cell === state.player.cell ? j : null;
}

// ---------------------------------------------------------------------------------------------
// Fuel
// ---------------------------------------------------------------------------------------------

/** Fuel a drive along `path` burns: JEEP.fuelPerCell per land cell (diagonals and mountains more), none at sea; vehicles (S7b) save some. */
export function tripFuel(state: GameState, grid: StaticGrid, path: readonly CellId[]): number {
  let f = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    if (!isSeaLeg(grid, a, b)) f += JEEP.fuelPerCell * legFactor(grid, a, b);
  }
  return round1(getMod(state, 'jeep.fuel', f));
}

/** Where the jeep is filled up from the colony's stores: at the base and at the outposts (on the supply line). */
function atPump(state: GameState, j: JeepState): boolean {
  return isStation(state, j.cell);
}

/** What the party carries in its packs. */
function packFuel(state: GameState): number {
  let n = 0;
  for (const p of party(state)) if (!p.away) n += p.inv.fuel ?? 0;
  return n;
}

/** T1: seats in the jeep and fuel its tank holds (JEEP and the research `jeep.seats` / `jeep.tank`, S17). */
export function jeepSeats(state: GameState): number {
  return Math.round(getMod(state, 'jeep.seats', JEEP.seats));
}
export function jeepTank(state: GameState): number {
  return getMod(state, 'jeep.tank', JEEP.tank);
}

/** The tank once it has been filled up here (jeepTank at most; only a station has a pump). */
function filled(state: GameState, j: JeepState): number {
  return atPump(state, j) ? Math.max(j.fuel, Math.min(jeepTank(state), j.fuel + state.colony.stock.fuel)) : j.fuel;
}

/** Fuel a drive starting now could use: the tank (filled up at a station) and the packs. */
export function fuelOnHand(state: GameState): number {
  const j = state.world.jeep;
  if (!j) return 0;
  return round1(filled(state, j) + packFuel(state));
}

/** Fuel left to drive on (tank and packs) after driving `path` from here: what burnFuel will leave. */
export function fuelAfter(state: GameState, grid: StaticGrid, path: readonly CellId[]): number {
  return Math.max(0, round1(fuelOnHand(state) - tripFuel(state, grid, path)));
}

/** Stations looked at for the way back (the nearest by distance; a route is searched for each). */
const NEAREST = 3;

/**
 * Fuel the drive from `cell` to the nearest pump takes: 0 at a station (or when no road leads to
 * one). What a drive should leave in the tank to get the jeep back.
 */
export function fuelToPump(state: GameState, grid: StaticGrid, cell: CellId): number {
  if (isStation(state, cell)) return 0;
  const home = state.world.homeCell;
  const stations = [...(home === null ? [] : [home]), ...state.world.outposts.map((o) => o.cell), ...(state.bosses?.bases ?? []).map((b) => b.cell)];
  stations.sort((a, b) => cellDistance(grid, cell, a) - cellDistance(grid, cell, b) || a - b);
  let best = Infinity;
  for (const s of stations.slice(0, NEAREST)) {
    const back = findRoute(grid, cell, s, 'jeep');
    if (back) best = Math.min(best, tripFuel(state, grid, back.path));
  }
  return Number.isFinite(best) ? best : 0;
}

/**
 * The can of fuel a player at the base keeps in the pack: JEEP.can while the jeep stands in a cell
 * without a pump (it is walked out to it).
 */
export function jeepCan(state: GameState): number {
  const j = state.world.jeep;
  return j && state.world.homeCell !== null && !atPump(state, j) ? JEEP.can : 0;
}

/** Fill up (at a station) and take `need` out of the tank; the packs make up what is short. */
export function burnFuel(c: ColonyCtx, need: number): void {
  const { state } = c;
  const j = state.world.jeep;
  if (!j) return;
  if (atPump(state, j)) j.fuel = round1(j.fuel + moveStock(c, 'fuel', -Math.max(0, jeepTank(state) - j.fuel)));
  for (const p of party(state)) {
    if (j.fuel >= need - 1e-9) break;
    const take = Math.min(p.inv.fuel ?? 0, need - j.fuel);
    if (take <= 0 || p.away) continue;
    j.fuel += take;
    p.inv.fuel = round1((p.inv.fuel ?? 0) - take);
    if (p.inv.fuel <= 0) delete p.inv.fuel;
  }
  j.fuel = Math.max(0, round1(j.fuel - need));
}

/**
 * Away from the stations, what the party carries goes into the tank (E at the jeep): the fuel found on
 * the road, the can walked out to a jeep that ran dry. Returns the fuel poured in.
 */
export function pourFuel(c: ColonyCtx): number {
  const { state } = c;
  const j = jeepHere(state);
  if (!j || atPump(state, j)) return 0;
  let poured = 0;
  for (const p of party(state)) {
    const take = Math.min(p.inv.fuel ?? 0, jeepTank(state) - j.fuel);
    if (take <= 0 || p.away) continue;
    j.fuel = round1(j.fuel + take);
    p.inv.fuel = round1((p.inv.fuel ?? 0) - take);
    if (p.inv.fuel <= 0) delete p.inv.fuel;
    poured += take;
  }
  if (poured > 0) logEntry(c, 'economy', 'log.jeepPoured', { n: round1(poured), fuel: j.fuel });
  return poured;
}

// ---------------------------------------------------------------------------------------------
// Seats
// ---------------------------------------------------------------------------------------------

export interface Seats {
  /** Players and companions: they must all ride. */
  crew: number;
  /** People under protection walking with the party, and how many of them get a seat. */
  rescued: number;
  riding: number;
  /** Seats still empty after everyone who rides. */
  free: number;
  /** Crew over the seats (> 0: the jeep cannot go). */
  over: number;
}

export function seatsOf(state: GameState): Seats {
  const crew = partySize(state) + companionsOf(state).length;
  const rescued = followers(state).length;
  const seats = jeepSeats(state);
  const room = Math.max(0, seats - crew);
  const riding = Math.min(room, rescued);
  return { crew, rescued, riding, free: room - riding, over: Math.max(0, crew - seats) };
}

/** Why the party cannot drive off along `path` now (a `commandRejected` reason), or null. */
export function cannotDrive(state: GameState, grid: StaticGrid, path: readonly CellId[]): string | null {
  if (!jeepHere(state)) return 'noJeep';
  if (seatsOf(state).over > 0) return 'jeepSeats';
  if (tripFuel(state, grid, path) > fuelOnHand(state) + 1e-9) return 'noFuel';
  return null;
}

/** The party gets in and drives off: the fuel is spent, the rescued without a seat stay behind. */
export function boardJeep(c: ColonyCtx, grid: StaticGrid, path: readonly CellId[]): void {
  const { state } = c;
  const j = state.world.jeep;
  if (!j) return;
  burnFuel(c, tripFuel(state, grid, path));
  const walkers = followers(state);
  leaveBehind(c, walkers.slice(seatsOf(state).riding), j.cell, 'seats');
  j.pos = null;
  delete j.rot;
}

/**
 * The party has arrived (`byJeep`: in the jeep). At the base or an outpost the people under
 * protection who rode along become candidates; those who walked in are told that they have to be driven.
 */
export function partyArrived(c: ColonyCtx, cell: CellId, byJeep: boolean): void {
  const { state } = c;
  if (!isStation(state, cell)) return;
  if (byJeep) {
    welcome(c, cell, followers(state));
    // The list was full: they rode here, so E at the jeep lets them off later.
    for (const s of followers(state)) s.rescued!.drove = cell;
  } else walkedIn(c);
}

/**
 * E at the jeep. At the base or an outpost, those the jeep brought here while the candidate list
 * was full get out and become candidates (those who walked in do not: the owner's rule, "only
 * brought home by jeep"). Otherwise the strategic map
 * opens (the UI's doing: `jeepUsed`).
 */
export function useJeep(c: ColonyCtx): void {
  const { state } = c;
  const j = jeepHere(state);
  if (!j) return;
  pourFuel(c);
  // Only those the jeep brought here (the list was full on arrival); those who walked in must be driven.
  const mine = followers(state).filter((s) => s.rescued?.drove === j.cell);
  if (mine.length > 0 && isStation(state, j.cell)) {
    welcome(c, j.cell, mine);
    return;
  }
  c.emit({ type: 'jeepUsed' });
}

/** The player fell and was carried home (single-player; MP: the whole party): the jeep that stood there comes along, the rescued stay. */
export function jeepAfterFall(c: ColonyCtx, cell: CellId): void {
  const { state } = c;
  leaveBehind(c, followers(state), cell, 'fell');
  const j = state.world.jeep;
  const home = state.world.homeCell;
  if (!j || home === null || j.cell !== cell || cell === home) return;
  j.cell = home;
  j.pos = null;
  delete j.rot;
}

// ---------------------------------------------------------------------------------------------
// In the area: where it stands
// ---------------------------------------------------------------------------------------------

/** Half extents (x, z) of the body for a heading. */
function half(rot: number): [number, number] {
  return rot % 2 === 0 ? [JEEP.size.w / 2, JEEP.size.l / 2] : [JEEP.size.l / 2, JEEP.size.w / 2];
}

/** Unit vector of the nose for a heading (0 north = -z, 1 east, 2 south, 3 west). */
export function jeepNose(rot: number): [number, number] {
  return rot === 0 ? [0, -1] : rot === 1 ? [1, 0] : rot === 2 ? [0, 1] : [-1, 0];
}

function overlapsSolid(map: TacticalMap, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number): boolean {
  const hash = map.hash;
  const clamp = (v: number): number => Math.min(hash.n - 1, Math.max(0, Math.floor(v / hash.cell)));
  for (let cz = clamp(z0); cz <= clamp(z1); cz++) {
    for (let cx = clamp(x0); cx <= clamp(x1); cx++) {
      for (const i of hash.solids[cz * hash.n + cx]!) {
        const s = map.solids[i]!;
        if (s.ref === JEEP_REF && s.kind === 'prop') continue; // its own boxes (parking again)
        if (s.x1 > x0 && s.x0 < x1 && s.z1 > z0 && s.z0 < z1 && s.y1 > y0 && s.y0 < y1) return true;
      }
    }
  }
  return false;
}

/** Can the jeep stand at (x, z) heading `rot`: level dry open ground, nothing built or standing there? */
function canStand(state: GameState, map: TacticalMap, x: number, z: number, rot: number): boolean {
  const [hx, hz] = half(rot);
  const m = 0.5; // room to walk round it
  const x0 = x - hx - m, x1 = x + hx + m, z0 = z - hz - m, z1 = z + hz + m;
  if (x0 < 8 || z0 < 8 || x1 > map.size - 8 || z1 > map.size - 8) return false;
  let lo = Infinity, hi = -Infinity;
  const occ = map.params.isHome ? overlayOf(state, map.walk).occ : null;
  for (let iz = 0; iz <= 2; iz++) {
    for (let ix = 0; ix <= 2; ix++) {
      const px = x0 + ((x1 - x0) * ix) / 2;
      const pz = z0 + ((z1 - z0) * iz) / 2;
      const tx = Math.floor(px / map.tile), ty = Math.floor(pz / map.tile);
      if (!isWalkable(map, tx, ty) || waterDepthAt(map, px, pz) > 0) return false;
      if (occ && occ[ty * map.tiles + tx] !== 0) return false;
      const h = heightAt(map, px, pz);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
  }
  if (hi - lo > 0.7) return false;
  return !overlapsSolid(map, x0, z0, x1, z1, lo + 0.3, hi + JEEP.size.top);
}

/** Where the jeep would like to stand in this area: beside the headquarters at the base, beside the road in elsewhere. */
function wanted(state: GameState, map: TacticalMap): { x: number; z: number; rot: 0 | 1 | 2 | 3 } {
  if (map.params.isHome) {
    const hq = state.build.structures.find((s) => s.def === 'hq');
    const tx = hq?.tx ?? map.tiles / 2 - 2;
    const ty = hq?.ty ?? map.tiles / 2 - 2;
    // West of the headquarters, level with its middle, nose to the south (the door's side).
    return { x: tx * map.tile - JEEP.homeGap - JEEP.size.w / 2, z: (ty + 1.5) * map.tile, rot: 2 };
  }
  const [ex, ez] = map.spawn.edge;
  const fx = -Math.sin(map.spawn.edgeYaw);
  const fz = -Math.cos(map.spawn.edgeYaw);
  const rot = Math.abs(fz) >= Math.abs(fx) ? (fz < 0 ? 0 : 2) : fx > 0 ? 1 : 3;
  return { x: ex - fz * JEEP.arriveSide + fx * JEEP.arriveAhead, z: ez + fx * JEEP.arriveSide + fz * JEEP.arriveAhead, rot };
}

/** Find the jeep a place in this area (it has just arrived, or something was built where it stood). */
export function parkJeep(state: GameState, map: TacticalMap): void {
  const j = state.world.jeep;
  if (!j) return;
  const want = wanted(state, map);
  let best: [number, number] | null = null;
  // Rings of 2 m around the wanted place, the nearest free one.
  search: for (let r = 0; r <= 60; r += 2) {
    const n = r === 0 ? 1 : Math.max(8, Math.round((Math.PI * r) / 2));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = want.x + Math.cos(a) * r;
      const z = want.z + Math.sin(a) * r;
      if (!canStand(state, map, x, z, want.rot)) continue;
      best = [Math.round(x * 100) / 100, Math.round(z * 100) / 100];
      break search;
    }
  }
  // Nowhere free (a map of water and walls): where it wanted to be.
  j.pos = best ?? [want.x, want.z];
  j.rot = want.rot;
}

const checked = new WeakMap<JeepState, number>();

/**
 * Every step in an area (tactical system): the jeep that stands in this cell has a place; at the
 * base it moves aside when something is built over it.
 */
export function keepJeep(state: GameState, map: TacticalMap): void {
  const j = state.world.jeep;
  const t = state.tactical;
  if (!j || !t || j.cell !== t.cell || state.flags.range) return;
  if (j.pos === null) {
    parkJeep(state, map);
    checked.set(j, state.build.gridRev);
    return;
  }
  if (!map.params.isHome || checked.get(j) === state.build.gridRev) return;
  checked.set(j, state.build.gridRev);
  const occ = overlayOf(state, map.walk).occ;
  const [hx, hz] = half(j.rot ?? 0);
  for (const dz of [-hz, hz]) {
    for (const dx of [-hx, hx]) {
      const tx = Math.floor((j.pos[0] + dx) / map.tile), ty = Math.floor((j.pos[1] + dz) / map.tile);
      if (occ[ty * map.tiles + tx] !== 0) return parkJeep(state, map);
    }
  }
}

/** The jeep standing in this area: its place, heading and the ground under it. Null when it is elsewhere. */
export function jeepInArea(state: GameState, map: TacticalMap | null): { x: number; y: number; z: number; rot: number } | null {
  const j = state.world.jeep;
  const t = state.tactical;
  if (!j || !t || !map || j.cell !== t.cell || j.pos === null || state.flags.range) return null;
  return { x: j.pos[0], y: heightAt(map, j.pos[0], j.pos[1]), z: j.pos[1], rot: j.rot ?? 0 };
}

/** A number that changes when the jeep's boxes in this area do (0: none here). For syncSolids. */
export function jeepKey(state: GameState): number {
  const j = state.world.jeep;
  const t = state.tactical;
  if (!j || !t || j.cell !== t.cell || j.pos === null) return 0;
  return 1 + Math.round(j.pos[0] * 4) + Math.round(j.pos[1] * 4) * 8192 + (j.rot ?? 0) * 8192 * 8192;
}

/** Its collision boxes: the body up to the bonnet's height, the cab behind the bonnet up to the top. */
export function jeepSolids(state: GameState, map: TacticalMap, solids: Solid[]): void {
  const at = jeepInArea(state, map);
  if (!at) return;
  const [hx, hz] = half(at.rot);
  const [nx, nz] = jeepNose(at.rot);
  solids.push({ x0: at.x - hx, z0: at.z - hz, x1: at.x + hx, z1: at.z + hz, y0: at.y - 2, y1: at.y + JEEP.size.hood, kind: 'prop', ref: JEEP_REF });
  // The cab: the rear 62 % of the length.
  const cut = JEEP.size.l * 0.38;
  solids.push({
    x0: at.x - hx + (nx < 0 ? cut : 0), x1: at.x + hx - (nx > 0 ? cut : 0),
    z0: at.z - hz + (nz < 0 ? cut : 0), z1: at.z + hz - (nz > 0 ? cut : 0),
    y0: at.y - 2, y1: at.y + JEEP.size.top, kind: 'prop', ref: JEEP_REF,
  });
}

/** Is state.player within reach of the jeep (E)? The distance to its body. */
export function jeepInReach(state: GameState, map: TacticalMap | null): { dist: number } | null {
  const at = jeepInArea(state, map);
  if (!at || state.world.travel) return null;
  const [hx, hz] = half(at.rot);
  const p = state.player.pos;
  if (Math.abs(p[1] - at.y) > 2.2) return null;
  const dist = Math.hypot(Math.max(at.x - hx - p[0], 0, p[0] - (at.x + hx)), Math.max(at.z - hz - p[2], 0, p[2] - (at.z + hz)));
  return dist <= JEEP.reach ? { dist } : null;
}

/** For the HUD: how far and which way the jeep is from state.player (`turn` relative to the view), when it is in this area. */
export function jeepBearing(state: GameState, map: TacticalMap | null): { dist: number; turn: number; bearing: number } | null {
  const at = jeepInArea(state, map);
  if (!at) return null;
  const p = state.player;
  const dx = at.x - p.pos[0];
  const dz = at.z - p.pos[2];
  return { dist: Math.hypot(dx, dz), turn: Math.atan2(-dx, -dz) - p.yaw, bearing: (Math.atan2(dx, -dz) + Math.PI * 2) % (Math.PI * 2) };
}
