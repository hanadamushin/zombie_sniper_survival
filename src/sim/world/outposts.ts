// Outposts (spec §8): forward bases in cleared cells. Founding and upgrading, the garrison, the
// daily supply run from the base, resupplying the player, attacks decided in numbers, and the
// little prefab compound that stands in the middle of an outpost cell's operation area.

import { revivalAt } from './conquest.ts';
import { BOSS_LAIRS } from '../../data/bosses/index.ts';
import type { CellId, GameState, Outpost, ResourceId, StaticGrid, Survivor } from '../../core/types.ts';
import { BALANCE } from '../../data/balance.ts';
import { BUILD, type Cost } from '../../data/buildings.ts';
import { FACILITY_IDS, OUTPOST, type FacilityId } from '../../data/outposts.ts';
import { mapSeedFor, type TacticalMap } from '../../gen/index.ts';
import { cacheAmmo } from '../../gen/caches.ts';
import { techUnlocked } from '../build/structures.ts';
import { mealPerDay } from '../colony/jobs.ts';
import { logEntry, moveEars, moveStock, playerAmmoMax, type ColonyCtx } from '../colony/stock.ts';
import { isFit, statSum } from '../colony/survivors.ts';
import { isCleared } from './derive.ts';
import { stashSite, stashSupply } from './stash.ts';
import { cellDistance } from './grid.ts';
import { heightAt } from '../tactical/collision.ts';
import { garrisonOf, isPresent, moveOutpostStock, outpostAt, outpostDefense, tierOf } from './garrison.ts';

// G1: the outposts' numbers and their daily life live in garrison.ts and autonomy.ts.
export { garrisonOf, outpostAt, outpostDefense, supplyDelay } from './garrison.ts';
export { assignGarrison, outpostsDay } from './autonomy.ts';

const O = BUILD.outpost;
type Res = Exclude<ResourceId, 'ears'>;

let lairCells: Set<CellId> | null = null;
/** B1: the cells of the 47 prefectural government offices (the bosses' lairs). */
export function bossLairCells(): Set<CellId> {
  return (lairCells ??= new Set(Object.values(BOSS_LAIRS).map((l) => l.cell)));
}

/** The base, an outpost or (B1) a revival base: where fast travel works, the jeep fills up and the rescued get off. */
export function isStation(state: GameState, cell: CellId): boolean {
  return cell === state.world.homeCell || outpostAt(state, cell) !== undefined || revivalAt(state, cell) !== undefined;
}

function canPay(state: GameState, ears: number, cost: Cost): string | null {
  if (state.colony.stock.ears < ears) return 'noEars';
  for (const res of Object.keys(cost) as Res[]) if (state.colony.stock[res] < (cost[res] ?? 0)) return 'noMaterials';
  return null;
}
function pay(c: ColonyCtx, ears: number, cost: Cost): void {
  moveEars(c, 'other', ears);
  for (const res of Object.keys(cost) as Res[]) moveStock(c, res, -(cost[res] ?? 0));
}

/** Who goes when nobody is named: a guard, then someone idle, then whoever is least missed. */
function pickGuard(state: GameState): Survivor | undefined {
  const fit = state.colony.survivors.filter(isFit);
  return fit.find((s) => s.job === 'defense') ?? fit.find((s) => s.job === 'idle') ?? [...fit].sort((a, b) => statSum(a) - statSum(b) || a.id - b.id)[0];
}

/** Why an outpost cannot be founded on `cell`, or null. */
export function foundError(state: GameState, grid: StaticGrid, cell: CellId): string | null {
  const home = state.world.homeCell;
  if (home === null || !grid.cells[cell]) return 'noMap';
  if (cell === home || outpostAt(state, cell)) return 'occupied';
  // B1: a prefecture boss's lair (and, once it falls, its revival base) is no place for an outpost.
  if (bossLairCells().has(cell)) return 'bossLair';
  if ((state.world.cells.intel[cell] ?? 0) < 2 || !isCleared(state.world.cells.Z[cell] ?? 0)) return 'notCleared';
  const near = [home, ...state.world.outposts.map((o) => o.cell)].some((c) => cellDistance(grid, c, cell) <= O.reach);
  if (!near) return 'tooFar';
  const T = tierOf(1);
  const short = canPay(state, T.ears, T.cost);
  if (short) return short;
  if (!pickGuard(state)) return 'noGuard';
  return null;
}

export function foundOutpost(c: ColonyCtx, cell: CellId): string | null {
  const { state, grid } = c;
  if (!grid) return 'noMap';
  const error = foundError(state, grid, cell);
  if (error) return error;
  const T = tierOf(1);
  pay(c, T.ears, T.cost);
  const guard = pickGuard(state)!;
  const o: Outpost = {
    id: state.nextId++, cell, tier: 1, ammo: 0, garrison: [guard.id], defense: 0, foundedDay: state.time.day, convoy: null,
    stock: {}, roles: { ...OUTPOST.defaultRoles }, facilities: {}, building: null, priority: [], hungryDays: 0, threat: 0, held: null,
  };
  guard.location = { kind: 'outpost', id: o.id };
  guard.task = null;
  guard.role = 'defense'; // the first one keeps watch
  // G1: the guard takes a few days' food along (the supply line brings more when it runs low).
  moveOutpostStock(o, 'food', moveStock(c, 'food', -Math.min(state.colony.stock.food, OUTPOST.supplyFoodDays * mealPerDay(guard))));
  o.defense = outpostDefense(state, o);
  state.world.outposts.push(o);
  logEntry(c, 'outpost', 'log.outpostFounded', { cell, name: guard.name });
  c.emit({ type: 'outpostFounded', id: o.id, cell });
  return null;
}

export function upgradeError(state: GameState, o: Outpost): string | null {
  if (o.tier >= 3) return 'maxTier';
  // G1: only someone standing in the outpost's cell decides that.
  if (!isPresent(state, o)) return 'notPresent';
  const T = tierOf(o.tier + 1);
  if (!techUnlocked(state, (T as { tech?: string }).tech)) return 'locked';
  if (garrisonOf(state, o).length < T.garrison) return 'noGuard';
  return canPay(state, T.ears, T.cost);
}

export function upgradeOutpost(c: ColonyCtx, id: number): string | null {
  const o = c.state.world.outposts.find((x) => x.id === id);
  if (!o) return 'unknownOutpost';
  const error = upgradeError(c.state, o);
  if (error) return error;
  const T = tierOf(o.tier + 1);
  pay(c, T.ears, T.cost);
  o.tier = (o.tier + 1) as 2 | 3;
  o.defense = outpostDefense(c.state, o);
  logEntry(c, 'outpost', 'log.outpostUpgraded', { cell: o.cell, tier: o.tier });
  c.emit({ type: 'outpostUpgraded', id: o.id, tier: o.tier });
  return null;
}

/** The player takes ammunition from the outpost they are standing in. */
export function resupplyAtOutpost(c: ColonyCtx): string | null {
  const { state } = c;
  if (state.world.travel) return 'notHome';
  const o = outpostAt(state, state.player.cell);
  if (!o) return 'notHome';
  const inv = state.player.inv;
  const room = playerAmmoMax(state) - (inv.ammo ?? 0);
  if (room <= 0) return 'full';
  const got = Math.floor(Math.min(room, o.ammo));
  if (got <= 0) return 'noAmmo';
  o.ammo -= got;
  inv.ammo = (inv.ammo ?? 0) + got;
  c.emit({ type: 'resupplied', ammo: got });
  return null;
}

// ---------------------------------------------------------------------------------------------
// The compound in the operation area
// ---------------------------------------------------------------------------------------------

export interface PrefabBox {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** Height above the ground and what it looks like. `solid` boxes collide. */
  h: number;
  look: 'wood' | 'cloth' | 'crate' | 'flag' | 'steel' | 'soil' | 'crop' | 'fire' | 'bed';
  solid: boolean;
}
export interface Prefab {
  /** Middle of the compound (m). */
  site: [number, number];
  boxes: PrefabBox[];
}

const sites = new WeakMap<TacticalMap, [number, number] | null>();

/** The flat, open spot nearest the middle of the map that fits the compound (5 x 5 tiles), or null. */
export function outpostSite(map: TacticalMap): [number, number] | null {
  const known = sites.get(map);
  if (known !== undefined) return known;
  const mid = map.tiles / 2;
  const fits = (tx: number, ty: number): boolean => {
    let lo = Infinity, hi = -Infinity;
    for (let y = ty - 3; y <= ty + 3; y++) {
      for (let x = tx - 3; x <= tx + 3; x++) {
        if (!map.walk[y * map.tiles + x]) return false;
        const h = map.height[y * map.n + x]!;
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
    }
    if (hi - lo > 2) return false;
    const x0 = (tx - 3) * map.tile, z0 = (ty - 3) * map.tile, x1 = (tx + 4) * map.tile, z1 = (ty + 4) * map.tile;
    for (let i = 0; i < map.trees.n; i++) if (map.trees.x[i]! > x0 && map.trees.x[i]! < x1 && map.trees.z[i]! > z0 && map.trees.z[i]! < z1) return false;
    return true;
  };
  let found: [number, number] | null = null;
  search: for (let r = 0; r < 60; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (fits(mid + dx * 2, mid + dy * 2)) {
          found = [(mid + dx * 2 + 0.5) * map.tile, (mid + dy * 2 + 0.5) * map.tile];
          break search;
        }
      }
    }
  }
  sites.set(map, found);
  return found;
}

/** What the compound looks like changes with the tier and the facilities: one number for both (the solids' cache key). */
export function prefabRev(o: Pick<Outpost, 'tier' | 'facilities'>): number {
  let rev: number = o.tier;
  let mul = 4;
  for (const id of FACILITY_IDS) {
    rev += (o.facilities?.[id] ?? 0) * mul;
    mul *= 5;
  }
  return rev;
}

/**
 * Fence with a gap to the south, shelters, ammunition crates and a flag; more of each with the tier.
 * G1: what the residents built shows — huts instead of tents (bunks), a taller fence (walls, steel from
 * the second), a watchtower in the south-east corner, a storehouse and a workshop inside, fields with
 * their rows of crops outside the west and east fences (the site search keeps 14 m around flat and clear).
 */
/** N1: where the visitors' cot stands, from the middle of the compound (m). */
const OUTPOST_BED: readonly [number, number] = [-5.4, -2.75];

/** N1: the feet position at the outpost's bed on this map (the player sleeps there), or null. */
export function outpostBed(map: TacticalMap): [number, number, number] | null {
  const site = outpostSite(map);
  if (!site) return null;
  const x = site[0] + OUTPOST_BED[0];
  const z = site[1] + OUTPOST_BED[1];
  return [x, heightAt(map, x, z), z];
}

export function outpostPrefab(map: TacticalMap, tier: number, facilities: Partial<Record<FacilityId, number>> = {}): Prefab | null {
  const site = outpostSite(map);
  if (!site) return null;
  const [cx, cz] = site;
  const boxes: PrefabBox[] = [];
  const count = (id: FacilityId): number => facilities[id] ?? 0;
  const half = 9;
  const t = 0.25;
  const walls = count('wall');
  const fenceH = (tier >= 2 ? 2.2 : 1.6) + 0.8 * walls;
  const look = tier >= 3 || walls >= 2 ? 'steel' : 'wood';
  const add = (x0: number, z0: number, x1: number, z1: number, h: number, l: PrefabBox['look'], solid = true): void => {
    boxes.push({ x0, z0, x1, z1, h, look: l, solid });
  };
  add(cx - half, cz - half, cx + half, cz - half + t, fenceH, look); // north
  add(cx - half, cz - half, cx - half + t, cz + half, fenceH, look); // west
  add(cx + half - t, cz - half, cx + half, cz + half, fenceH, look); // east
  add(cx - half, cz + half - t, cx - 1.6, cz + half, fenceH, look); // south, with the entrance in the middle
  add(cx + 1.6, cz + half - t, cx + half, cz + half, fenceH, look);
  // Shelters along the north fence: the bunks are huts, the rest tents.
  const huts = count('bunk');
  for (let i = 0; i < Math.min(4, Math.max(tier + 1, huts)); i++) {
    if (i < huts) add(cx - 7 + i * 4.2, cz - 7.4, cx - 3.6 + i * 4.2, cz - 3.4, 2.6, 'wood');
    else add(cx - 7 + i * 4.2, cz - 7, cx - 3.8 + i * 4.2, cz - 3.5, 2, 'cloth');
  }
  for (let i = 0; i < tier * 2; i++) add(cx + 4 + (i % 2) * 1.1, cz + 2 + Math.floor(i / 2) * 1.1, cx + 5 + (i % 2) * 1.1, cz + 3 + Math.floor(i / 2) * 1.1, 0.8, 'crate');
  add(cx - 0.08, cz + 3, cx + 0.08, cz + 3.16, 6, 'wood', false); // flag pole
  add(cx + 0.08, cz + 3.04, cx + 1.5, cz + 3.1, 0.9, 'flag', false); // (drawn at the top of the pole)
  add(cx - 2.7, cz + 4.3, cx - 2.1, cz + 4.9, 0.4, 'fire', false); // G1: the residents' fire
  // N1: the visitors' cot under the first shelter's awning (the player's bed here; outpostBed).
  const [bx, bz] = OUTPOST_BED;
  add(cx + bx - 1, cz + bz - 0.45, cx + bx + 1, cz + bz + 0.45, 0.5, 'bed', false);
  // Storehouses in the south-west, a workshop by the east fence, the watchtower in the south-east corner.
  for (let i = 0; i < count('store'); i++) add(cx - 8.2, cz + 0.6 + i * 3.8, cx - 4.6, cz + 3.8 + i * 3.8, 2.4, 'wood');
  if (count('workshop') > 0) add(cx + 5.4, cz - 2.6, cx + 8.4, cz + 0.8, 2.3, 'steel');
  if (count('watchtower') > 0) {
    add(cx + 6.6, cz + 6.4, cx + 8.4, cz + 8.4, 6.5, 'wood');
    add(cx + 7.45, cz + 7.35, cx + 7.55, cz + 7.45, 8.5, 'steel', false); // the lookout's pole
  }
  // T1: a meeting hall and an infirmary in the middle, the kitchen by the fire, the rampart's plates inside the fence.
  if (count('hall') > 0) add(cx - 3.6, cz - 2.6, cx + 0.8, cz + 0.4, 2.8, 'wood');
  if (count('infirmary') > 0) add(cx + 1.6, cz - 2.6, cx + 4.6, cz + 0.4, 2.2, 'cloth');
  if (count('kitchen') > 0) add(cx - 4.4, cz + 6, cx - 2, cz + 8.2, 2, 'wood');
  const plates = count('rampart');
  if (plates > 0) {
    add(cx - half + t, cz - half + t, cx + half - t, cz - half + t + 0.3, fenceH + 0.6, 'steel'); // north
    add(cx - half + t, cz + half - t - 0.3, cx - 1.6, cz + half - t, fenceH + 0.6, 'steel'); // south, both sides of the entrance
    add(cx + 1.6, cz + half - t - 0.3, cx + half - t, cz + half - t, fenceH + 0.6, 'steel');
  }
  if (plates > 1) {
    add(cx - half + t, cz - half + t, cx - half + t + 0.3, cz + half - t, fenceH + 0.6, 'steel'); // west
    add(cx + half - t - 0.3, cz - half + t, cx + half - t, cz + half - t, fenceH + 0.6, 'steel'); // east
  }
  // Fields: soil and three rows of crops, west and east of the compound.
  for (let i = 0; i < count('field'); i++) {
    const x0 = i % 2 === 0 ? cx - 13.6 : cx + 9.7;
    const z0 = Math.floor(i / 2) === 0 ? cz - 8.4 : cz + 0.4;
    add(x0, z0, x0 + 3.9, z0 + 8, 0.12, 'soil', false);
    for (let r = 0; r < 3; r++) add(x0 + 0.5 + r * 1.2, z0 + 0.4, x0 + 0.9 + r * 1.2, z0 + 7.6, 0.45, 'crop', false);
  }
  return { site, boxes };
}

// ---------------------------------------------------------------------------------------------
// Where to get ammunition (07c: map markers, the HUD hint and the beacons)
// ---------------------------------------------------------------------------------------------

export interface SupplyPoint {
  cell: CellId;
  /** O1: `stash` a hidden stash's supply point (data/balance okinawa), once its cell is known. */
  kind: 'home' | 'outpost' | 'cache' | 'stash' | 'revival';
  /** For a cache: its index in TacticalMap.caches / cacheAmmo(). */
  index?: number;
  /** Rounds there now. */
  ammo: number;
  /** Where in the cell's area to head for (m, the area's own frame): the headquarters, or the compound's site when `map` is known (else the middle). */
  pos: [number, number];
  /** O1: the floor it stands on (a stash inside a building), when known. */
  y?: number;
}

/** Rounds left in each ammunition cache of a cell (07c). */
export function cachesLeft(state: GameState, grid: StaticGrid, cell: CellId): number[] {
  const info = grid.cells[cell];
  if (!info) return [];
  const taken = state.world.cacheTaken?.[String(cell)] ?? [];
  return cacheAmmo(mapSeedFor(state.seed, cell), info.land).map((a, i) => Math.max(0, a - (taken[i] ?? 0)));
}

/** The cache in reach of the player in the current area, if any rounds are left in it. */
export function cacheInReach(state: GameState, grid: StaticGrid | null, map: TacticalMap | null): { index: number; left: number } | null {
  if (!grid || !map || state.flags.range || state.world.travel) return null;
  const left = cachesLeft(state, grid, state.player.cell);
  const [px, , pz] = state.player.pos;
  let best: { index: number; left: number; d: number } | null = null;
  map.caches.forEach((c, i) => {
    const d = Math.hypot(c.pos[0] - px, c.pos[1] - pz);
    if ((left[i] ?? 0) > 0 && d <= BALANCE.world.caches.reach && (!best || d < best.d)) best = { index: i, left: left[i]!, d };
  });
  const found = best as { index: number; left: number; d: number } | null;
  return found ? { index: found.index, left: found.left } : null;
}

/** B next to a cache: take what fits from it (07c). */
export function resupplyFromCache(c: ColonyCtx, map: TacticalMap | null): string | null {
  const { state, grid } = c;
  const at = cacheInReach(state, grid, map);
  if (!at) return 'notHome';
  const inv = state.player.inv;
  const room = playerAmmoMax(state) - (inv.ammo ?? 0);
  if (room <= 0) return 'full';
  const got = Math.min(room, at.left);
  const key = String(state.player.cell);
  const taken = ((state.world.cacheTaken ??= {})[key] ??= []);
  while (taken.length <= at.index) taken.push(0);
  taken[at.index] = taken[at.index]! + got;
  inv.ammo = (inv.ammo ?? 0) + got;
  c.emit({ type: 'resupplied', ammo: got });
  return null;
}

/**
 * Everywhere B takes ammunition: the base and the outposts (anywhere in that cell), and — for the
 * cells listed in `cacheCells` — the caches with rounds left (07c; next to them). `mapOfCell` gives
 * exact positions where the area's map is known.
 */
export function supplyPoints(state: GameState, mapOfCell?: (cell: CellId) => TacticalMap | null, grid?: StaticGrid | null, cacheCells: readonly CellId[] = []): SupplyPoint[] {
  const out: SupplyPoint[] = [];
  const home = state.world.homeCell;
  if (home !== null) {
    const hq = state.build.structures.find((s) => s.def === 'hq');
    const pos: [number, number] = hq ? [(hq.tx + 1.5) * 4, (hq.ty + 1.5) * 4] : [512, 512];
    out.push({ cell: home, kind: 'home', ammo: Math.floor(state.colony.stock.ammo), pos });
  }
  for (const o of state.world.outposts) {
    const map = mapOfCell?.(o.cell) ?? null;
    out.push({ cell: o.cell, kind: 'outpost', ammo: Math.floor(o.ammo), pos: (map && outpostSite(map)) ?? [512, 512] });
  }
  // B1: the revival bases (their camp stands in the boss's den).
  for (const b of state.bosses?.bases ?? []) out.push({ cell: b.cell, kind: 'revival', ammo: Math.floor(b.ammo), pos: [b.pos[0], b.pos[1]] });
  if (grid) {
    for (const cell of cacheCells) {
      const left = cachesLeft(state, grid, cell);
      if (left.length === 0) continue;
      const map = mapOfCell?.(cell) ?? null;
      left.forEach((n, i) => {
        if (n <= 0) return;
        const pos = map?.caches[i]?.pos;
        if (map && !pos) return;
        out.push({ cell, kind: 'cache', index: i, ammo: n, pos: pos ? [pos[0], pos[1]] : [512, 512] });
      });
    }
    // O1: the hidden stash with rounds, where its place is known (like a cache: next to it).
    for (const sp of stashSupply(state, grid, mapOfCell)) {
      if (!cacheCells.includes(sp.cell)) continue;
      const map = mapOfCell?.(sp.cell) ?? null;
      const site = map ? stashSite(map) : null;
      if (map && !site) continue;
      out.push(site ? { cell: sp.cell, kind: 'stash', ammo: sp.ammo, pos: sp.pos, y: site.supply[1] } : { cell: sp.cell, kind: 'stash', ammo: sp.ammo, pos: sp.pos });
    }
  }
  return out;
}

const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

/**
 * Nearest supply point to the player on foot (07c: the world is continuous, an area is 1,024 m):
 * straight-line distance in metres, compass direction, and the turn from the view for an arrow.
 * Null when the player already stands in a supply cell, or there is none.
 */
export function nearestSupply(
  state: GameState, size = 1024, mapOfCell?: (cell: CellId) => TacticalMap | null, grid?: StaticGrid | null, cacheCells: readonly CellId[] = [],
): { point: SupplyPoint; dist: number; dir: (typeof DIRS)[number]; turn: number } | null {
  const w = state.world.gridW;
  if (!w) return null;
  const here = state.player.cell;
  // Caches only where their place is known (the areas whose maps are made).
  const points = supplyPoints(state, mapOfCell, grid, cacheCells.filter((c) => mapOfCell?.(c)));
  if (points.some((p) => p.cell === here && p.kind !== 'cache' && p.kind !== 'stash')) return null;
  const px = (here % w) * size + state.player.pos[0];
  const pz = Math.floor(here / w) * size + state.player.pos[2];
  let best: { point: SupplyPoint; dist: number; dir: (typeof DIRS)[number]; turn: number } | null = null;
  // Where there is ammunition first; only when there is none anywhere, the nearest empty one ("no ammunition").
  const stocked = points.filter((p) => p.ammo > 0);
  for (const p of stocked.length > 0 ? stocked : points) {
    const dx = (p.cell % w) * size + p.pos[0] - px;
    const dz = Math.floor(p.cell / w) * size + p.pos[1] - pz;
    const dist = Math.hypot(dx, dz);
    if (best && dist >= best.dist) continue;
    const bearing = (Math.atan2(dx, -dz) + Math.PI * 2) % (Math.PI * 2);
    best = { point: p, dist, dir: DIRS[Math.round(bearing / (Math.PI / 4)) % 8]!, turn: Math.atan2(-dx, -dz) - state.player.yaw };
  }
  return best;
}
