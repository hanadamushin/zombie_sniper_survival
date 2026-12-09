// G1: what an outpost is made of, as numbers: its residents, room, stores, facilities and defence,
// and who may give it orders. Shared by outposts.ts (founding, tiers, supply, the compound) and
// autonomy.ts (the daily life of the residents); imports neither, so that both can use it.

import type { CellId, GameState, Outpost, StaticGrid, Survivor } from '../../core/types.ts';
import { BUILD } from '../../data/buildings.ts';
import { FACILITIES, FACILITY_IDS, OUTPOST, OUTPOST_RES, type FacilityId, type OutpostRes, type OutpostRole } from '../../data/outposts.ts';
import { aptitude } from '../colony/jobs.ts';
import { getMod, hasFlag } from '../research/modifiers.ts';
import { cellDistance } from './grid.ts';
import { party } from '../tactical/party.ts';

const O = BUILD.outpost;

export const tierOf = (tier: number) => O.tiers[Math.min(3, Math.max(1, tier)) - 1]!;

export function outpostAt(state: GameState, cell: CellId): Outpost | undefined {
  return state.world.outposts.find((o) => o.cell === cell);
}

export function outpostById(state: GameState, id: number): Outpost | undefined {
  return state.world.outposts.find((o) => o.id === id);
}

/** Fill in what an outpost from before G1 (or a test literal) lacks. Returns the same object. */
export function prep(o: Outpost): Required<Pick<Outpost, 'stock' | 'roles' | 'facilities' | 'priority'>> & Outpost {
  o.stock ??= {};
  o.roles ??= { ...OUTPOST.defaultRoles };
  o.facilities ??= {};
  o.priority ??= [];
  o.building ??= null;
  return o as Required<Pick<Outpost, 'stock' | 'roles' | 'facilities' | 'priority'>> & Outpost;
}

export function garrisonOf(state: GameState, o: Outpost): Survivor[] {
  return o.garrison.map((id) => state.colony.survivors.find((s) => s.id === id)).filter((s): s is Survivor => s !== undefined);
}

export const facilityCount = (o: Outpost, id: FacilityId): number => o.facilities?.[id] ?? 0;

/** Sum of a facility property over what stands. */
export function facilitySum(o: Outpost, key: 'beds' | 'defense' | 'plots' | 'store' | 'watch'): number {
  let n = 0;
  for (const id of FACILITY_IDS) n += facilityCount(o, id) * (FACILITIES[id][key] ?? 0);
  return n;
}

/**
 * T1: a factor a facility brings (eatMul, healMul, hurtMul), once per kind that stands; and the morale
 * the facilities give every resident a day.
 */
export function facilityMul(o: Outpost, key: 'eatMul' | 'healMul' | 'hurtMul'): number {
  let m = 1;
  for (const id of FACILITY_IDS) if (facilityCount(o, id) > 0) m *= FACILITIES[id][key] ?? 1;
  return m;
}
export function facilityMorale(o: Outpost): number {
  let n = 0;
  for (const id of FACILITY_IDS) if (facilityCount(o, id) > 0) n += FACILITIES[id].moraleDay ?? 0;
  return n;
}

/** People an outpost holds: its tier, its bunks and the base's research (T1 `outpost.popCap`). */
export function outpostCap(o: Outpost, state: GameState): number {
  return OUTPOST.popCap[o.tier - 1]! + facilitySum(o, 'beds') + getMod(state, 'outpost.popCap', 0);
}

/** People on the road to this outpost (their place is kept). */
export function inbound(state: GameState, o: Outpost): number {
  let n = 0;
  for (const s of state.colony.survivors) if (s.location.kind === 'transit' && s.location.to === o.id) n++;
  return n;
}

/** Places left at an outpost, counting those on their way there. */
export function outpostRoom(state: GameState, o: Outpost): number {
  return outpostCap(o, state) - o.garrison.length - inbound(state, o);
}

/** Cells around the outpost that its people watch and search: tier n sees n - 1, a watchtower one more. */
export function watchRange(o: Outpost): number {
  return Math.max(0, o.tier - 1) + facilitySum(o, 'watch');
}

export const farmPlotsAt = (o: Outpost): number => facilitySum(o, 'plots');

/** Room in the outpost's own stores. */
export function storeCap(o: Outpost, res: OutpostRes): number {
  return OUTPOST.capacity[o.tier - 1]![res] * (1 + facilitySum(o, 'store'));
}
export function ammoCap(o: Outpost): number {
  return tierOf(o.tier).ammoCap + OUTPOST.storeAmmo * facilityCount(o, 'store');
}

export const stockOf = (o: Outpost, res: OutpostRes): number => o.stock?.[res] ?? 0;

/** Put in (amount > 0) or take out (< 0); what does not fit is lost. Returns what actually moved. */
export function moveOutpostStock(o: Outpost, res: OutpostRes, amount: number): number {
  const stock = (o.stock ??= {});
  const have = stock[res] ?? 0;
  if (amount > 0) {
    const kept = Math.max(0, Math.min(amount, storeCap(o, res) - have));
    stock[res] = have + kept;
    return kept;
  }
  const taken = Math.min(-amount, have);
  stock[res] = have - taken;
  return taken;
}

export function emptyStock(): Record<OutpostRes, number> {
  return Object.fromEntries(OUTPOST_RES.map((r) => [r, 0])) as Record<OutpostRes, number>;
}

/** A resident's part in the defence: a defender in full, anyone else at OUTPOST.civilShare. */
export function guardValue(s: Survivor, role: OutpostRole | undefined): number {
  if (s.status !== 'ok') return 0;
  const v = (O.defensePerGuard * aptitude(s, 'defense')) / 5;
  // Old saves and test literals: someone posted without a role was posted as a guard.
  return role === undefined || role === 'defense' ? v : v * OUTPOST.civilShare;
}

/** Defence value: the works of its tier, its walls and tower, and what the residents add. */
export function outpostDefense(state: GameState, o: Outpost): number {
  let d: number = tierOf(o.tier).defense + facilitySum(o, 'defense');
  for (const s of garrisonOf(state, o)) d += guardValue(s, s.role);
  return d * getMod(state, 'outpost.defense', 1);
}

/**
 * The player giving the order stands in the outpost's cell (not on the road, not on the range).
 * MP: commands run as the player who sent them (tactical/party.ts asPlayer), so this is theirs.
 */
export function isPresent(state: GameState, o: Outpost): boolean {
  return !state.flags.range && !state.world.travel && state.player.cell === o.cell;
}

/** Any player in the field stands in the outpost's cell (the day's attack waits for them: spec §8). */
export function playersThere(state: GameState, o: Outpost): boolean {
  if (state.flags.range || state.world.travel) return false;
  return party(state).some((p) => !p.away && p.cell === o.cell);
}

/** Days a convoy from the nearest supplied point takes (0 = same day). */
export function supplyDelay(state: GameState, grid: StaticGrid, o: Outpost): number {
  if (hasFlag(state, 'supply.noDelay')) return 0; // vehicles (S7b)
  const home = state.world.homeCell;
  let dist = home === null ? 0 : cellDistance(grid, home, o.cell);
  // Other outposts that already hold ammunition can pass it on.
  for (const other of state.world.outposts) if (other !== o && other.ammo > 0) dist = Math.min(dist, cellDistance(grid, other.cell, o.cell));
  return Math.floor(dist / O.delayCells);
}
