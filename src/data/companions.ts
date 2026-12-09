// C1: survivors who go out with the player — how many, what they cost, how they walk, shoot and
// search. Their bullets fly like the player's (data/weapons.ts); this table only says how well and
// how often they aim. Spec: docs/02_systems_spec.md §4.7.

/** How a companion handles a weapon: engagement range, time between shots, aim error. */
export interface CompanionGun {
  /** Engages zombies up to this far (m). */
  range: number;
  /** Seconds between shots on the same target (on top of the weapon's bolt / reload). */
  interval: number;
  /** Seconds to settle on a new target before the first shot. */
  acquire: number;
  /** Aim error of an average shot (athletics 5), mil, 1 sigma; grows with distance past `steady`. */
  errorMil: number;
  /** Share of shots aimed at the head (the rest at the chest). */
  head: number;
}

export interface CompanionMelee {
  reach: number;
  interval: number;
  damage: number;
  /** Chance a blow is a kill (to the head; not on brutes). */
  kill: number;
}

export const COMPANION = {
  /** Companions in the whole party (MP: shared by everyone; only the host takes them). */
  max: 4,
  /** Wage factor while out with the player (danger money). */
  wageMul: 1.5,
  /** Rounds drawn from the stores on joining (as many as the stores spare) and the most they carry. */
  joinAmmo: 40,
  maxAmmo: 60,
  /** Days of meals packed from the stores on joining and topped up with B at the base. */
  packFoodDays: 1,
  /** Below this health they count as injured and keep to the rear. */
  retreatHp: 45,
  /** Morale each day out, on top of the meals (the strain; a fed companion still gains overall). */
  moralePerDay: -1,
  follow: {
    /** First row: this far behind the player; rows `row` apart; `side` apart across. */
    behind: 2.8,
    row: 2.2,
    side: 1.7,
    /** Injured: this far behind. */
    rear: 9,
    /** Close enough to the spot / waypoint (m). */
    near: 0.9,
    /** Farther than this from the spot: run. */
    run: 6,
    /** Player positions remembered for the way through (every `trailStep` m, the last `trailMax`). */
    trailStep: 0.7,
    trailMax: 260,
    /** No progress for this long (s), or farther than `warp` m from the player for `stuck` s: brought up behind the player. */
    stuck: 6,
    warp: 70,
    /** Out of the player's line of fire: keep this far (m) from the view ray, within `lane` m ahead. */
    giveWay: 1.3,
    lane: 80,
    /** Stop this far from a goto point that cannot be reached exactly. */
    gotoNear: 1.6,
  },
  /** Looking for targets: every `look` s, the nearest `max` zombies within range. */
  sight: { look: 0.35, max: 16 },
  /** Do not fire when a friend's body is within this distance (m) of the line of fire. */
  friendClear: 0.9,
  /** Athletics (1..10) scales the aim error: base - perAth * ath (5 -> 1). */
  skill: { base: 1.4, perAth: 0.08 },
  /** Aim error multiplier while moving. */
  movingError: 1.6,
  /** Error grows past this range (m): factor 1 + (d - steady) / growth. */
  steady: 25,
  growth: 60,
  /** The issued weapons (as the defenders': data/buildings.ts DEFENDER_WEAPONS) and the gun each fires. */
  issued: { rifleAuto: 'marksman', rifleArmor: 'rifle', shotgun: 'shotgun', pistol: 'pistol', bow: 'bow', melee: null } as Record<string, string | null>,
  /** How they handle each gun (data/weapons.ts ids). */
  guns: {
    rifle: { range: 70, interval: 1.4, acquire: 0.9, errorMil: 6, head: 0.3 },
    sniper: { range: 110, interval: 1.6, acquire: 1.1, errorMil: 4.5, head: 0.35 },
    marksman: { range: 80, interval: 0.9, acquire: 0.8, errorMil: 6, head: 0.25 },
    antimat: { range: 110, interval: 2.2, acquire: 1.3, errorMil: 6, head: 0.2 },
    carbine: { range: 45, interval: 0.45, acquire: 0.6, errorMil: 9, head: 0.15 },
    shotgun: { range: 22, interval: 0.9, acquire: 0.5, errorMil: 8, head: 0.1 },
    pistol: { range: 28, interval: 0.8, acquire: 0.6, errorMil: 10, head: 0.15 },
    bow: { range: 32, interval: 1.6, acquire: 1.0, errorMil: 9, head: 0.15 },
  } as Record<string, CompanionGun>,
  /** Blows: with no gun, and with a gun at a zombie within `reach` (the butt; at arm's length a friend is always in the way). */
  melee: { reach: 1.9, interval: 1.6, damage: 34, kill: 0.1 } as CompanionMelee,
  /** Zombies this close to a companion are engaged even under "hold fire". */
  selfDefence: 4,
  /** A shot blocked by a friend this long (s), the zombie within `selfDefence`: they step up to it and strike. */
  closeIn: 0.75,
  /** Searching: E at a shelf sends the free companions to other shelves within `radius` m (same floor); waiting ones search within `waitRadius`. */
  search: { radius: 22, waitRadius: 16, seconds: 3, floor: 1.4 },
  /** Ears: corpses within `reach` m are cut while passing; waiting ones walk to corpses within `walk` m; nobody does it with a chaser within `safe` m. */
  ears: { reach: 2.4, walk: 12, safe: 14, seconds: 1.2 },
} as const;

/** The issued weapons a companion can be given, best first (same techs as the defenders'). */
export const COMPANION_ISSUED: readonly string[] = ['rifleAuto', 'rifleArmor', 'shotgun', 'pistol', 'bow', 'melee'];
