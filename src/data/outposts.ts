// G1: outposts that run themselves (docs/02_systems_spec.md §8). Their people are counted apart from
// the base's, eat from the outpost's own stores, split themselves into four roles and build a few
// abstract facilities with what they bring in. Founding, the tiers and the supply convoy stay in
// data/buildings.ts (`BUILD.outpost`). Logic never carries these numbers: sim/world/autonomy.ts.

import type { ResourceId } from '../core/types.ts';

/** What the residents of an outpost do (their job at the base is kept in `Survivor.job`). */
export type OutpostRole = 'defense' | 'food' | 'scavenge' | 'build';
export const OUTPOST_ROLES: readonly OutpostRole[] = ['defense', 'food', 'scavenge', 'build'];

/** The outpost's own stores (ammunition is the outpost's `ammo`, as since 06). */
export type OutpostRes = 'food' | 'wood' | 'metal' | 'parts' | 'medicine';
export const OUTPOST_RES: readonly OutpostRes[] = ['food', 'wood', 'metal', 'parts', 'medicine'];

/** The abstract facilities of an outpost. */
export type FacilityId = 'bunk' | 'wall' | 'field' | 'store' | 'watchtower' | 'workshop' | 'rampart' | 'kitchen' | 'infirmary' | 'hall';
export const FACILITY_IDS: readonly FacilityId[] = ['bunk', 'wall', 'field', 'store', 'watchtower', 'workshop', 'rampart', 'kitchen', 'infirmary', 'hall'];

export interface FacilityDef {
  id: FacilityId;
  /** Materials from the outpost's stores (taken when the work starts) and the construction points it takes. */
  cost: Partial<Record<OutpostRes, number>>;
  work: number;
  /** The technology at the base that unlocks it (the same node as the base's building of that kind); undefined = from the start. */
  tech?: string;
  /** How many may stand at tier 1 / 2 / 3. */
  max: readonly [number, number, number];
  /** Residents it adds room for, defence it adds, farm plots, a store's room (factor of the tier's base), watch range, construction factor. */
  beds?: number;
  defense?: number;
  plots?: number;
  store?: number;
  watch?: number;
  buildMul?: number;
  /**
   * T1: factors on what the residents eat, on their daily rest and on the scavengers' chance of being
   * hurt, and morale every resident gains a day. Each counts once however many stand (a second kitchen
   * does not halve the meals again).
   */
  eatMul?: number;
  healMul?: number;
  hurtMul?: number;
  moraleDay?: number;
}

const DEFS: readonly FacilityDef[] = [
  // The base's hut (F1): bunks for more people.
  { id: 'bunk', cost: { wood: 16 }, work: 30, tech: 'F1', max: [1, 2, 3], beds: 2 },
  // A taller palisade: from the start, like the base's wooden fence.
  { id: 'wall', cost: { wood: 24 }, work: 30, max: [1, 2, 3], defense: 8 },
  // A field (A1): one plot, two farmers at full output.
  { id: 'field', cost: { wood: 4 }, work: 24, tech: 'A1', max: [1, 2, 4], plots: 1 },
  // A storehouse (A2): room for as much again as the tier holds.
  { id: 'store', cost: { wood: 24 }, work: 40, tech: 'A2', max: [1, 1, 2], store: 1 },
  // A watchtower (F2): one more cell watched and searched, and some defence.
  { id: 'watchtower', cost: { wood: 20, metal: 4 }, work: 60, tech: 'F2', max: [1, 1, 1], defense: 6, watch: 1 },
  // A workshop (W2): the builders work faster.
  { id: 'workshop', cost: { wood: 20, metal: 8 }, work: 50, tech: 'W2', max: [0, 1, 1], buildMul: 1.5 },
  // T1. A rampart of scrap plates (F14): much defence for metal.
  { id: 'rampart', cost: { metal: 20 }, work: 50, tech: 'F14', max: [0, 1, 2], defense: 18 },
  // A field kitchen (A14): the residents eat a fifth less.
  { id: 'kitchen', cost: { wood: 16, metal: 4 }, work: 40, tech: 'A14', max: [1, 1, 1], eatMul: 0.8 },
  // An infirmary (S16): rest heals twice as fast, and the scavengers come to less harm.
  { id: 'infirmary', cost: { wood: 16, medicine: 2 }, work: 50, tech: 'S16', max: [0, 1, 1], healMul: 2, hurtMul: 0.5 },
  // A meeting hall (C16): bunks for three and a little morale every day.
  { id: 'hall', cost: { wood: 30, metal: 6 }, work: 60, tech: 'C16', max: [0, 1, 1], beds: 3, moraleDay: 1 },
];
export const FACILITIES: Readonly<Record<FacilityId, FacilityDef>> = Object.fromEntries(DEFS.map((d) => [d.id, d])) as Record<FacilityId, FacilityDef>;

export const OUTPOST = {
  /** Residents an outpost holds by tier (bunks add to it). The base's limit (data/techs.ts popCap) does not count them. */
  popCap: [4, 10, 24] as readonly [number, number, number],
  /** Its own stores by tier (a store adds as much again). Ammunition keeps BUILD.outpost.tiers[].ammoCap. */
  capacity: [
    { food: 30, wood: 60, metal: 30, parts: 10, medicine: 5 },
    { food: 60, wood: 120, metal: 60, parts: 20, medicine: 10 },
    { food: 120, wood: 240, metal: 120, parts: 40, medicine: 20 },
  ] as readonly Record<OutpostRes, number>[],
  /** Rounds a store adds. */
  storeAmmo: 100,
  /** The split a new outpost starts with (percent; the player changes it while there). */
  defaultRoles: { defense: 30, food: 40, scavenge: 20, build: 10 } as Record<OutpostRole, number>,
  /**
   * Role choice (every morning): who is short of what. Defence: enough defenders that the expected
   * attack (the larger of the last day's and a running average) stays below defence x fallFactor /
   * `threatMargin`. Food: when the stores hold less than `foodDays` days and the food workers make less
   * than is eaten. Everyone defends a little when the dead come: those on other duties add `civilShare`
   * of a defender's value.
   */
  threatMargin: 1.25,
  threatDecay: 0.6,
  foodDays: 2,
  civilShare: 0.4,
  /** Food workers: a field keeps `F.workersPerPlot` (data/colony.ts farm) busy at full output; without one (or beyond) they hunt and gather at this share. */
  forageShare: 0.5,
  /**
   * Scavengers: the base's foragers' share of a point (COLONY.forageFactor) from the cleared cell with
   * the most loot within the watch range (the outpost's own at least). Cement and fuel are left where
   * they lie (no use at an outpost). Each puts down `kills` of that cell's dead a day (ears to the base
   * at the raid rate), and is hurt with `hurt` x (0.5 + danger) a day (hp in `hurtHp`).
   */
  scavengeShare: 0.3,
  kills: 1,
  hurt: 0.03,
  hurtHp: [40, 60] as readonly [number, number],
  /** Rest heals this much a day; the injured are fit again at COLONY.health.fitHp. */
  restPerDay: 12,
  /**
   * Hunger: a day with less food than needed costs morale like at the base (COLONY.morale.hungry /
   * starving, hp on a day without any). After `withdrawDays` such days in a row, this share of them
   * (the unhappiest first, at least one) walks off: to the base if it has room, else to the nearest
   * outpost with room, else away for good.
   */
  withdrawDays: 2,
  withdrawShare: 0.5,
  /**
   * Supply line: when the food falls below `supplyBelowDays` days (plus the days on the road), the
   * convoy brings up to `supplyFoodDays` days' worth (never what the base needs for its own next day),
   * at most `supplyFoodBase + supplyFoodPerTier x tier` a day of the road (the convoy's carts, like the
   * rounds of BUILD.outpost.supplyBase): about four people's meals at tier 1, seven at tier 3. A larger
   * outpost has to feed itself.
   */
  supplyBelowDays: 1,
  supplyFoodDays: 2,
  supplyFoodBase: 3,
  supplyFoodPerTier: 2,
  /** When it falls: each facility is lost with this chance, the stores are lost. An outpost left with no facility is gone. */
  fallBreak: 0.5,
  /** Morale of residents who are fed and have a bed (the bunks are the beds; every tier has its tents). */
  fedMorale: 2,
  housedMorale: 1,
} as const;

/** The resources an outpost keeps, in the order of OUTPOST_RES (for code that walks ResourceId). */
export function isOutpostRes(r: ResourceId): r is OutpostRes {
  return (OUTPOST_RES as readonly string[]).includes(r);
}
