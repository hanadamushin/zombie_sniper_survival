// Colony numbers: survivors, jobs, economy, morale, health, expeditions (docs/02_systems_spec.md §4, §5).
// Owner: 05 colony. Later sessions tune values here; logic never carries literals.

import type { JobId, Land, ResourceId } from '../core/types.ts';

export type LootTable = Partial<Record<ResourceId, number>>;

/** 09b: what ears buy (economy.supply). */
export type SupplyId = 'ammo' | 'metal' | 'parts' | 'medicine' | 'fuel';
export const SUPPLY_IDS: readonly SupplyId[] = ['ammo', 'metal', 'parts', 'medicine', 'fuel'];

export const COLONY = {
  /** 07d: how wide survivors are when the base's buildings pick the doors they use (m, radius). */
  walkRadius: 0.3,
  // --- §4.1 generation ---
  survivor: {
    /** Stats are (dice)d(sides) - offset, clamped to 1..10: 3d4-2 gives a bell around 5.5. */
    statDice: 3,
    statSides: 4,
    statOffset: 2,
    /** Where a person grew up shifts one stat. */
    landBias: { urban: { kno: 1 }, suburb: {}, rural: { ath: 1 }, forest: { ath: 1 }, mountain: { ath: 1 } } as Record<Land, { ath?: number; kno?: number }>,
    /**
     * wage = max(wageMin, round to wageStep((wageBase + wagePerPoint * (sum - wageSumRef)) * trait factor)) ears / day.
     * 07e: one sixth of the 05 values (mean wage 6 -> 1, mean fee 30 -> 5). Fractions of an ear build up
     * per person (Survivor.wageOwed) and are paid as whole ears (spec §4.1 / §5).
     */
    wageBase: 0.33,
    wagePerPoint: 0.1,
    wageSumRef: 16,
    wageStep: 0.1,
    wageMin: 0.2,
    /** Signing fee = max(1, round(wage x this)) whole ears. */
    feeDays: 5,
    morale: 60,
    hp: 100,
    defaultWeapon: 'melee',
  },

  // --- §4.2 work ---
  work: {
    /** output/h = aptitude * (speedBase + speedPer * spd) * moraleFactor * healthFactor * facility * trait. */
    speedBase: 0.5,
    speedPer: 0.1,
    /** moraleFactor = moraleBase + morale / 100. */
    moraleBase: 0.5,
    /** healthFactor = healthBase + (1 - healthBase) * hp / 100 while fit for work, 0 otherwise. */
    healthBase: 0.6,
    /** Daily working hours = hoursBase + hoursPerSta * sta. */
    hoursBase: 6,
    hoursPerSta: 0.6,
    /** Food per day = mealBase - mealPerSta * sta, eaten in `meals` equal parts. */
    mealBase: 1.3,
    mealPerSta: 0.06,
  },
  /** Aptitude weights per job: [athletics, knowledge]. */
  aptitude: {
    idle: [0, 0],
    farming: [0.6, 0.4],
    defense: [0.8, 0.2],
    scavenging: [0.7, 0.3],
    construction: [0.9, 0.1],
    research: [0, 1],
    crafting: [0.4, 0.6],
    medical: [0.1, 0.9],
  } as Record<JobId, readonly [number, number]>,

  /** The day in game minutes. Work runs from workStart for the survivor's hours, with the lunch break on top. */
  schedule: {
    wake: 5 * 60,
    breakfast: 5 * 60 + 30,
    workStart: 6 * 60,
    lunch: 12 * 60,
    lunchEnd: 13 * 60,
    dinner: 19 * 60 + 30,
    dinnerEnd: 20 * 60,
    sleep: 21 * 60 + 30,
    /** Morning settlement: wages (spec §5). */
    payday: 6 * 60,
  },

  // --- §5 economy ---
  economy: {
    /** Stock at the start (the 100 rounds of spec §5 are carried by the player, see BALANCE.player.startAmmo). */
    initialStock: { food: 6, medicine: 1 } as LootTable,
    /** Storage of the bare headquarters; buildings add to it (06). Ears take no room. */
    baseCapacity: { ears: 1e9, food: 60, ammo: 600, wood: 200, metal: 120, cement: 120, parts: 60, medicine: 20, fuel: 60 } as Record<ResourceId, number>,
    /** 07e: one sixth of the 05 value (2), like wages. */
    foodBasePrice: 0.33,
    /** price = base * clamp(priceTop - pricePerDay * days of food in stock, priceMin, priceMax). */
    priceTop: 1.6,
    pricePerDay: 0.1,
    priceMin: 0.6,
    priceMax: 2.5,
    /** The community buys from its farmers until the stock covers this many days. */
    targetFoodDays: 3,
    /** Unsold produce the farmers can keep: a flat amount plus this much per farmer; the rest rots. */
    marketBase: 10,
    marketPerFarmer: 8,
    /** Neutral farming villages: price factor, daily limit, and how to tell that one is near. */
    villageFactor: 1.8,
    villageDailyCap: 12,
    villageRadius: 3,
    villageMinPeople: 50,
    /** With the auto-buy policy on, the village is used when the stock falls below this many days. */
    autoBuyBelowDays: 1,
    /**
     * 09b: supplies for ears (pedlars who come to the base and to the outposts). From day 30 on a settled
     * colony earned more ears than wages and food could use (3,800 to 4,400 left over on day 150); this is
     * where they go. `price`: ears per unit. `dailyEars`: ears that can be spent per day at the base,
     * `marketEars` more with a market standing, `outpostEars` more per tier of every manned outpost.
     * `marketPrice`: prices with a market standing; `tradePrice`: with the trade technology (C4a).
     * `lotEars`: about how many ears one press of the button spends.
     */
    supply: {
      price: { ammo: 0.5, metal: 1, parts: 2.5, medicine: 3, fuel: 1.5 } as Record<SupplyId, number>,
      dailyEars: 12,
      marketEars: 12,
      outpostEars: 4,
      marketPrice: 0.8,
      tradePrice: 0.85,
      lotEars: 6,
      /** Pedlars come from this era on (1: the settlement era, about day 17): before it every ear is needed for people. */
      fromEra: 1,
    },
    ledgerDays: 30,
    logMax: 200,
  },
  /**
   * Kitchen garden of the headquarters (07b+, playtest: "early on there is no food at all"): food that
   * goes straight into the stores every day without anyone working, whatever the season — about two
   * people's meals (2 × mealBase). Farm produce, by contrast, belongs to the farmers and is bought.
   */
  garden: { foodPerDay: 2.6 },
  farm: {
    /** One plot yields this much food per day from a reference farmer (refPoints of farming output per day). */
    foodPerPlotDay: 4,
    refPoints: 45,
    /** Farmers one plot keeps fully busy; the others on it work at crowdedFactor. */
    workersPerPlot: 2,
    crowdedFactor: 0.3,
    /** Day of the year (0..364) on which the outbreak began; the game starts 90 days later, in early summer. */
    outbreakDayOfYear: 60,
    /** Yield factor per month, January first (winter 0.4). */
    season: [0.4, 0.4, 0.7, 1, 1, 1, 1.1, 1.1, 1, 0.9, 0.7, 0.4],
  },
  craft: {
    /** One batch: `work` crafting points and these materials make `ammo` rounds. */
    work: 6,
    metal: 1,
    parts: 0.2,
    ammo: 10,
    /** Efficiency without a workshop (hand work). */
    handFactor: 0.5,
  },
  /** Research points wait here for 07 (takeResearchPoints); construction points for 06. Caps keep them bounded. */
  buffers: { research: 600, build: 60, medical: 24 },
  /** Work per blueprint for distributeBuildWork() callers that pass none (the game uses data/buildings.ts through sim/build/construction.ts). */
  defaultBuildWork: 40,

  // --- §4.3 morale ---
  morale: {
    fed: 2,
    hungry: -10,
    starving: -25,
    unpaid: -15,
    housed: 1,
    homeless: -3,
    death: -8,
    /** Below `desertBelow` for `desertDays` days in a row: gone, with some of the stores. */
    desertBelow: 20,
    desertDays: 3,
    /** A deserter takes up to wage x stealWageDays ears and stealFood food. */
    stealWageDays: 3,
    stealFood: 2,
  },

  // --- health ---
  health: {
    /** A day without any meal costs this much hp. */
    starveHp: 15,
    /** Hp per hour for anyone resting at home; the injured are fit again at fitHp. */
    restPerHour: 0.5,
    fitHp: 70,
    /** Anyone can dress a wound: medical points per hour the colony has without a medic. */
    firstAidPerHour: 0.5,
    /** Curing an infection: medical points and medicine. Hp healed per spare medical point. */
    cureWork: 8,
    cureMedicine: 1,
    hpPerPoint: 1.5,
    infectionHours: 48,
    /** The player resting in the home cell. */
    playerRestPerHour: 2,
    /** Days the player is out after dying (spec §3.5). */
    recoverDays: 3,
    /** The colony scrapes together at least this many rounds for the player's return. */
    recoverAmmo: 20,
  },

  // --- §4.4 expeditions ---
  expedition: {
    minMembers: 2,
    maxMembers: 6,
    radius: 3,
    searchHours: 8,
    /** p = clamp(base + ath * perAth + spd * perSpd + weapon + (n - 1) * perMember - danger * dangerWeight, min, max). */
    base: 0.55,
    perAth: 0.04,
    perSpd: 0.02,
    perMember: 0.03,
    dangerWeight: 0.45,
    min: 0.05,
    max: 0.99,
    /** Those who fail: this share dies, the rest come back injured (hp in the given range); some of them bitten. */
    deathShare: 0.5,
    injuredHp: [25, 55],
    infectedShare: 0.3,
    /** The injured carry this share of a healthy load. */
    injuredCarry: 0.4,
    /** Cell loot used up per scavenging point. */
    lootPerPoint: 0.0004,
    /** Ears brought home per zombie killed on the way. */
    earsPerKill: 0.8,
    /** Chance to find hidden people (when the cell has any), plus perMember for each extra member; group size range. */
    rescueChance: 0.3,
    rescuePerMember: 0.05,
    rescueGroup: [1, 2],
    /**
     * E1: a party sent to thin out a cell instead of searching it. Kills = killMul x the scavenging
     * formula (members x weapon kills x (0.4 + danger)), never more than the cell holds or the rounds
     * carried pay for. p = clamp(scavenging p - returnPenalty with danger weighted dangerWeightMul
     * times, min, max - returnPenalty): a sweep is always the riskier trip.
     */
    sweep: {
      killMul: 4,
      /** Rounds per planned kill, for weapons that use ammunition (pistol, rifle). What is not fired comes home with the survivors. */
      ammoPerKill: 1,
      /** Ears per kill (scaled by the share that came back, as for scavenging). */
      earsPerKill: 0.8,
      /** Supplies picked up on the way: this share of a scavenging haul (and of the cell's loot used). */
      lootMul: 0.2,
      returnPenalty: 0.2,
      dangerWeightMul: 1.3,
      /** Hours in the cell (instead of searchHours). */
      hours: 10,
    },
  },
  /** Scavengers who stay home comb the home cell: same table, this share of the points, no risk. */
  forageFactor: 0.3,

  // --- recruits ---
  encounter: {
    /** Hideouts in an operation area = clamp(round(log10(1 + H)), 0, maxPerArea), at most one per search point. */
    maxPerArea: 3,
    /** Chance that two people share a hideout. */
    pairChance: 0.25,
    /** Days before a cell hides new people after its hideouts were set up. */
    cooldownDays: 2,
    /** Reach of E (m), and how far the HUD senses a hideout. */
    reach: 3,
    senseDist: 200,
    /** 07b: a new game always has one person hiding this far from the middle of the home base (m) — [min, max]. */
    firstRing: [250, 450],
    /** Candidates wait this many days for an offer. */
    waitDays: 4,
    maxCandidates: 12,
  },
  /** The player searching a building: scavenging points per search point. */
  search: { points: 14, spread: [0.5, 1.5] },

  // --- where people stand inside the base (metres from the centre of the headquarters; x east, z south).
  // Work and sleep happen in the real buildings (06); these are the spots used while a building is missing.
  camp: {
    fire: [-6, 13],
    bench: [-10, 9.5],
    desk: [5, 8.5],
    clinic: [10, 10],
    yard: [0, 22],
    /** Foragers roam between the two radii. */
    forage: [60, 105],
    /** New arrivals walk in from here (metres from the map centre). */
    gate: [20, 70],
    walkSpeed: 1.5,
    /** Minutes after which a worker picks another spot inside the work site. */
    shuffleMinutes: 20,
  },
} as const;

/** 07e: every yield of the 05 table times this ("more from searching buildings"); the land ratios stay. */
export const LOOT_SCALE = 3;

/** Scavenging yield per point at loot = 1, by land class (spec §4.4 "land table"), before LOOT_SCALE. */
const LOOT_BASE: Record<Land, LootTable> = {
  urban: { food: 0.07, ammo: 0.05, wood: 0.02, metal: 0.08, cement: 0.04, parts: 0.045, medicine: 0.015, fuel: 0.02 },
  suburb: { food: 0.08, ammo: 0.025, wood: 0.04, metal: 0.05, cement: 0.025, parts: 0.025, medicine: 0.01, fuel: 0.015 },
  rural: { food: 0.07, ammo: 0.01, wood: 0.07, metal: 0.025, cement: 0.01, parts: 0.01, medicine: 0.004, fuel: 0.01 },
  forest: { food: 0.03, ammo: 0.002, wood: 0.12, metal: 0.006, parts: 0.003, medicine: 0.001 },
  mountain: { food: 0.015, wood: 0.06, metal: 0.01, parts: 0.002 },
};
/** What sim/colony/loot.ts lootYield() reads; 07d replaces the land key with building kinds. */
export const LOOT_TABLE: Record<Land, LootTable> = Object.fromEntries(
  Object.entries(LOOT_BASE).map(([land, t]) => [land, Object.fromEntries(Object.entries(t).map(([r, v]) => [r, v * LOOT_SCALE]))]),
) as Record<Land, LootTable>;

/**
 * 07d: what a search point inside a building yields, by its loot table id (the room's use, or a
 * special shelf: pharmacy / grocery / tools / weapons), per point at loot = 1 before LOOT_SCALE.
 * Same scale as LOOT_BASE (a suburban building is about 0.27 a point in all). Unknown ids fall back
 * to the land table. 07d-2 adds rows here for new room uses.
 */
const ROOM_LOOT_BASE: Record<string, LootTable> = {
  living: { food: 0.06, wood: 0.03, metal: 0.02, parts: 0.02, medicine: 0.01 },
  kitchen: { food: 0.16, metal: 0.02, fuel: 0.02 },
  bedroom: { food: 0.02, wood: 0.02, parts: 0.01, medicine: 0.02, ammo: 0.005 },
  tatami: { food: 0.03, wood: 0.04, medicine: 0.01 },
  closet: { food: 0.02, wood: 0.05, parts: 0.02, medicine: 0.01 },
  bath: { medicine: 0.04, parts: 0.01 },
  toilet: { medicine: 0.03 },
  genkan: { wood: 0.01, metal: 0.01 },
  hall: { wood: 0.01, metal: 0.01 },
  stairs: { metal: 0.01 },
  lobby: { metal: 0.01, parts: 0.01 },
  roof: { metal: 0.02 },
  platform: { metal: 0.02, food: 0.01 },
  sales: { food: 0.12, parts: 0.02, medicine: 0.02 },
  grocery: { food: 0.2, fuel: 0.01 },
  pharmacy: { medicine: 0.1, food: 0.02 },
  backroom: { food: 0.06, wood: 0.05, metal: 0.04, parts: 0.03, cement: 0.02, fuel: 0.02 },
  storage: { food: 0.06, wood: 0.05, metal: 0.04, parts: 0.03, cement: 0.02, fuel: 0.02 },
  office: { food: 0.02, wood: 0.02, metal: 0.03, parts: 0.04 },
  clinic: { medicine: 0.12, parts: 0.02 },
  bar: { food: 0.06, fuel: 0.04 },
  classroom: { food: 0.02, wood: 0.03, parts: 0.02 },
  lab: { metal: 0.02, parts: 0.06, medicine: 0.04 },
  workshop: { metal: 0.08, cement: 0.02, parts: 0.06, fuel: 0.03 },
  tools: { metal: 0.08, cement: 0.02, parts: 0.06, fuel: 0.03 },
  machine: { metal: 0.06, parts: 0.06, fuel: 0.04 },
  garage: { metal: 0.06, parts: 0.05, fuel: 0.06 },
  canteen: { food: 0.14, fuel: 0.02 },
  barracks: { food: 0.04, ammo: 0.04, medicine: 0.02 },
  command: { ammo: 0.03, parts: 0.03 },
  armory: { ammo: 0.15, metal: 0.04, parts: 0.03 },
  weapons: { ammo: 0.15, metal: 0.04, parts: 0.03 },
  fuel: { fuel: 0.16, metal: 0.02, parts: 0.01 },
  // V1: the store of a petrol station (07d-2b): cans and drums for the jeep — about 12 a shelf.
  gasoline: { fuel: 0.3, parts: 0.01 },
  ward: { medicine: 0.14, food: 0.02 },
  stock: { metal: 0.18, cement: 0.05, wood: 0.04, parts: 0.05 },
  train: { food: 0.04, medicine: 0.03, parts: 0.01 },
  baggage: { food: 0.05, medicine: 0.04, parts: 0.02, wood: 0.01 },
  tower: { parts: 0.07, metal: 0.02, ammo: 0.01 },
  field: { ammo: 0.06, medicine: 0.05, fuel: 0.05, food: 0.05 },
  safe: { ammo: 0.04, parts: 0.04, medicine: 0.02 },
};
export const ROOM_LOOT: Readonly<Record<string, LootTable>> = Object.fromEntries(
  Object.entries(ROOM_LOOT_BASE).map(([id, t]) => [id, Object.fromEntries(Object.entries(t).map(([r, v]) => [r, v * LOOT_SCALE]))]),
);

/** What an expedition can be sent out with (spec §4.4). `tech` (07) gates availability when set. */
export interface ExpeditionWeapon {
  id: string;
  bonus: number;
  /** Rounds taken from the stock per member. */
  ammo: number;
  /** Zombies one member puts down on a trip into a fully dangerous cell. */
  kills: number;
  tech?: string;
}
export const EXPEDITION_WEAPONS: readonly ExpeditionWeapon[] = [
  { id: 'unarmed', bonus: 0, ammo: 0, kills: 0 },
  { id: 'melee', bonus: 0.08, ammo: 0, kills: 2, tech: 'W1' },
  { id: 'bow', bonus: 0.15, ammo: 0, kills: 4, tech: 'W3' },
  { id: 'pistol', bonus: 0.22, ammo: 6, kills: 5, tech: 'W4' },
  { id: 'shotgun', bonus: 0.24, ammo: 8, kills: 6, tech: 'W12' }, // T1
  { id: 'rifleArmor', bonus: 0.3, ammo: 12, kills: 10, tech: 'W4' },
  { id: 'rifleAuto', bonus: 0.36, ammo: 16, kills: 14, tech: 'W18' }, // T1
];
export function expeditionWeapon(id: string): ExpeditionWeapon | undefined {
  return EXPEDITION_WEAPONS.find((w) => w.id === id);
}
