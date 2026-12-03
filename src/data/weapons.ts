// Weapon definitions (docs/02_systems_spec.md §3.2, §3.13). Owner: 04 sniping; 07 adds tech variants;
// W1 adds the other seven weapons, the loadout, where they are found and how loud they are.
//
// A weapon is a plain record. Technology changes it through modifiers (data/techs.ts): `weapon.*`
// applies to every firearm, `rifle.*` to the rifles, `bolt.*` to the bolt-action rifles
// (sim/tactical/weapon.ts `weaponOf` chains them). Every number that shapes the feel of a weapon
// (sway, recoil, the time to switch, the noise) lives here so that it can be tuned in one place.

import type { Stance } from '../core/types.ts';

/** What kind of gun: decides which tech modifiers reach it (rifle.*, bolt.*). */
export type WeaponClass = 'rifle' | 'shotgun' | 'pistol' | 'bow';
/** Long guns go into one of the two long slots, the pistol into the side slot. */
export type WeaponSlotKind = 'long' | 'side';
/** Reticle drawn by render/tactical/scope.ts. Open sights (`open`) leave the view around them clear. */
export type ReticleStyle = 'mildot' | 'fine' | 'chevron' | 'heavy' | 'dot' | 'bead' | 'irons' | 'pins';

export interface WeaponDef {
  id: string;
  cls: WeaponClass;
  slot: WeaponSlotKind;
  /**
   * A bolt-action rifle that W5 can rebuild (the `bolt.*` modifiers reach it): the hunting rifle and the
   * sniper rifle. The anti-materiel rifle works a bolt too, but is already as large as calibres go.
   */
  bolt: boolean;
  /** Muzzle velocity (m/s). */
  muzzleVelocity: number;
  /** Simple air drag: the speed decays by this factor per km travelled (v = v0 * exp(-drag * km)). */
  dragPerKm: number;
  gravity: number;
  magSize: number;
  /** Seconds to cycle the action after a shot (bolt, pump, or the trigger reset of a semi-automatic). */
  boltTime: number;
  reloadTime: number;
  /** Reload by itself as soon as the magazine is empty (the bow nocks the next arrow). */
  autoReload?: boolean;
  /** Scope / sight magnification range and the factor of one wheel notch. */
  zoomMin: number;
  zoomMax: number;
  zoomStep: number;
  /** Selectable zero distances (m). */
  zeroes: readonly number[];
  /** Bodies one bullet can pass through, and the damage factor after each one. */
  pierce: number;
  pierceFactor: number;
  /** Multiplies the damage table of data/zombies.ts; torsoMul on top for torso hits. */
  damageMul: number;
  torsoMul: number;
  /** Stock rounds one shot costs (anti-materiel 4, pistol 0.5). The bow uses arrows instead. */
  ammoPerShot: number;
  ammo: 'ammo' | 'arrows';
  /** Bullets are removed after flying this far (m). */
  maxRange: number;
  /** Recoil kick in mil (up) and random sideways share, hip-fire spread (mil, 1 sigma). */
  recoilMil: number;
  recoilSideMil: number;
  hipSpreadMil: number;
  /** Projectiles per shot (shotgun pellets) and their cone (mil, 1 sigma). */
  pellets?: number;
  pelletSpreadMil?: number;
  /** Mechanical dispersion of the gun and its ammunition, aimed or not (mil, 1 sigma). */
  spreadMil: number;
  /** Sway factor by stance on top of BALANCE.combat.swayBase (the anti-materiel rifle only behaves lying down). */
  sway: Record<Stance, number>;
  /** Recoil factor by stance, multiplied with BALANCE.combat.recoilStance. */
  recoilStance: Record<Stance, number>;
  /** How fast the recoil settles (factor on BALANCE.combat.recoilStiffness). */
  recoilReturn: number;
  /** Seconds to raise the sight, and to bring this weapon up when switching to it. */
  adsTime: number;
  drawTime: number;
  /** Walking speed factor while it is in the hands. */
  moveMul: number;
  /** Radius (m) within which zombies hear the shot in the open (§3.4). 0 = nobody. */
  noise: number;
  reticle: ReticleStyle;
}

const DEFAULT_STANCE: Record<Stance, number> = { stand: 1, crouch: 1, prone: 1 };

export const WEAPONS: Record<string, WeaponDef> = {
  // The hunting rifle the game starts with: the yardstick everything else is measured against.
  rifle: {
    id: 'rifle', cls: 'rifle', slot: 'long', bolt: true,
    muzzleVelocity: 800, dragPerKm: 0.6, gravity: 9.81,
    magSize: 5, boltTime: 1.2, reloadTime: 2.8,
    zoomMin: 4, zoomMax: 12, zoomStep: 1.15, zeroes: [100, 200, 300, 400],
    pierce: 2, pierceFactor: 0.6, damageMul: 1, torsoMul: 1, ammoPerShot: 1, ammo: 'ammo', maxRange: 800,
    recoilMil: 14, recoilSideMil: 3, hipSpreadMil: 35, spreadMil: 0.12,
    sway: DEFAULT_STANCE, recoilStance: DEFAULT_STANCE, recoilReturn: 1,
    adsTime: 0.25, drawTime: 1.0, moveMul: 1, noise: 140, reticle: 'mildot',
  },
  // JGSDF sniper rifle: steadier, finer, more magnification, a little slower to work.
  sniper: {
    id: 'sniper', cls: 'rifle', slot: 'long', bolt: true,
    muzzleVelocity: 850, dragPerKm: 0.5, gravity: 9.81,
    magSize: 5, boltTime: 1.35, reloadTime: 3.0,
    zoomMin: 5, zoomMax: 20, zoomStep: 1.15, zeroes: [100, 200, 300, 400, 500, 600, 700, 800],
    pierce: 2, pierceFactor: 0.6, damageMul: 1.1, torsoMul: 1, ammoPerShot: 1, ammo: 'ammo', maxRange: 1100,
    recoilMil: 12, recoilSideMil: 2.4, hipSpreadMil: 42, spreadMil: 0.05,
    sway: { stand: 0.85, crouch: 0.7, prone: 0.55 }, recoilStance: DEFAULT_STANCE, recoilReturn: 1.1,
    adsTime: 0.3, drawTime: 1.1, moveMul: 0.95, noise: 150, reticle: 'fine',
  },
  // Semi-automatic marksman rifle: ten rounds as fast as the trigger, kicks hard, scatters at range.
  marksman: {
    id: 'marksman', cls: 'rifle', slot: 'long', bolt: false,
    muzzleVelocity: 780, dragPerKm: 0.7, gravity: 9.81,
    magSize: 10, boltTime: 0.28, reloadTime: 2.6,
    zoomMin: 3, zoomMax: 9, zoomStep: 1.15, zeroes: [100, 200, 300],
    pierce: 1, pierceFactor: 0.6, damageMul: 0.9, torsoMul: 0.9, ammoPerShot: 1, ammo: 'ammo', maxRange: 700,
    recoilMil: 19, recoilSideMil: 6, hipSpreadMil: 30, spreadMil: 0.55,
    sway: { stand: 1.1, crouch: 1.1, prone: 1.25 }, recoilStance: DEFAULT_STANCE, recoilReturn: 0.85,
    adsTime: 0.25, drawTime: 1.0, moveMul: 1, noise: 140, reticle: 'chevron',
  },
  // Anti-materiel rifle: through three of them, a brute's head in one. Only lying down (bipod).
  antimat: {
    id: 'antimat', cls: 'rifle', slot: 'long', bolt: false,
    muzzleVelocity: 880, dragPerKm: 0.35, gravity: 9.81,
    magSize: 5, boltTime: 1.6, reloadTime: 4.2,
    zoomMin: 4, zoomMax: 16, zoomStep: 1.15, zeroes: [100, 200, 300, 400, 500, 600, 800, 1000],
    pierce: 3, pierceFactor: 0.8, damageMul: 2.3, torsoMul: 2.4, ammoPerShot: 4, ammo: 'ammo', maxRange: 1500,
    recoilMil: 40, recoilSideMil: 9, hipSpreadMil: 70, spreadMil: 0.1,
    sway: { stand: 3.4, crouch: 2.6, prone: 0.75 }, recoilStance: { stand: 1.8, crouch: 1.4, prone: 0.55 }, recoilReturn: 0.55,
    adsTime: 0.45, drawTime: 1.5, moveMul: 0.8, noise: 230, reticle: 'heavy',
  },
  // Suppressed carbine: subsonic rounds, a short low-power scope, quiet enough to work a street.
  carbine: {
    id: 'carbine', cls: 'rifle', slot: 'long', bolt: false,
    muzzleVelocity: 320, dragPerKm: 1.4, gravity: 9.81,
    magSize: 20, boltTime: 0.14, reloadTime: 2.2,
    zoomMin: 1.5, zoomMax: 4, zoomStep: 1.15, zeroes: [50, 100, 150],
    pierce: 1, pierceFactor: 0.5, damageMul: 0.75, torsoMul: 0.9, ammoPerShot: 1, ammo: 'ammo', maxRange: 350,
    recoilMil: 6, recoilSideMil: 1.6, hipSpreadMil: 16, spreadMil: 0.6,
    sway: { stand: 0.85, crouch: 0.9, prone: 1 }, recoilStance: DEFAULT_STANCE, recoilReturn: 1.4,
    adsTime: 0.18, drawTime: 0.8, moveMul: 1, noise: 22, reticle: 'dot',
  },
  // Pump shotgun: nine pellets that spread, for rooms and corridors; useless past 50 m.
  shotgun: {
    id: 'shotgun', cls: 'shotgun', slot: 'long', bolt: false,
    muzzleVelocity: 380, dragPerKm: 9, gravity: 9.81,
    magSize: 6, boltTime: 0.8, reloadTime: 4.0,
    zoomMin: 1.25, zoomMax: 1.25, zoomStep: 1, zeroes: [25],
    pierce: 1, pierceFactor: 0.5, damageMul: 0.32, torsoMul: 1, ammoPerShot: 1, ammo: 'ammo', maxRange: 80,
    recoilMil: 28, recoilSideMil: 7, hipSpreadMil: 9, spreadMil: 0.5,
    pellets: 9, pelletSpreadMil: 24,
    sway: { stand: 0.8, crouch: 0.9, prone: 1 }, recoilStance: DEFAULT_STANCE, recoilReturn: 0.9,
    adsTime: 0.18, drawTime: 0.9, moveMul: 1, noise: 130, reticle: 'bead',
  },
  // Sidearm: comes up in half a second, close range only, half a stock round a shot.
  pistol: {
    id: 'pistol', cls: 'pistol', slot: 'side', bolt: false,
    muzzleVelocity: 350, dragPerKm: 2.2, gravity: 9.81,
    magSize: 8, boltTime: 0.22, reloadTime: 1.6,
    zoomMin: 1.2, zoomMax: 1.2, zoomStep: 1, zeroes: [15, 25],
    pierce: 1, pierceFactor: 0.5, damageMul: 0.6, torsoMul: 1, ammoPerShot: 0.5, ammo: 'ammo', maxRange: 160,
    recoilMil: 14, recoilSideMil: 4, hipSpreadMil: 12, spreadMil: 1.4,
    sway: { stand: 1.2, crouch: 1.1, prone: 1.1 }, recoilStance: DEFAULT_STANCE, recoilReturn: 1.4,
    adsTime: 0.14, drawTime: 0.5, moveMul: 1, noise: 80, reticle: 'irons',
  },
  // Bow: silent, arrows can be picked up again, falls like a stone beyond 40 m. Made in the workshop.
  bow: {
    id: 'bow', cls: 'bow', slot: 'long', bolt: false,
    muzzleVelocity: 72, dragPerKm: 3, gravity: 9.81,
    magSize: 1, boltTime: 0, reloadTime: 0.9, autoReload: true,
    zoomMin: 1.4, zoomMax: 1.4, zoomStep: 1, zeroes: [20, 30, 40],
    pierce: 1, pierceFactor: 0.5, damageMul: 0.9, torsoMul: 0.9, ammoPerShot: 1, ammo: 'arrows', maxRange: 160,
    recoilMil: 3, recoilSideMil: 1, hipSpreadMil: 22, spreadMil: 1.0,
    sway: { stand: 1.25, crouch: 1.1, prone: 1.2 }, recoilStance: DEFAULT_STANCE, recoilReturn: 1.5,
    adsTime: 0.3, drawTime: 0.9, moveMul: 1, noise: 0, reticle: 'pins',
  },
};

export const WEAPON_IDS: readonly string[] = Object.keys(WEAPONS);

/** Order the weapons are listed in (HUD, range, help). */
export const WEAPON_ORDER: readonly string[] = ['rifle', 'sniper', 'marksman', 'antimat', 'carbine', 'shotgun', 'pistol', 'bow'];

export const LOADOUT = {
  /** Long slots, then the side slot: index 0, 1 long, 2 side. */
  longSlots: 2,
  sideSlot: 2,
  /** Seconds a holstered weapon needs at least to be put away before the next comes up (added to its drawTime / 2). */
  holster: 0.25,
  /** Arrows at most in the quiver. */
  maxArrows: 30,
  /** A weapon on the ground: how close E reaches it (m). */
  pickupReach: 2.2,
  /** Arrows on the ground are picked up by walking over them within this (m). */
  arrowReach: 1.4,
  /** Share of the arrows that can be used again after a hit (the rest break). */
  arrowSurvive: 0.8,
  /** The weapon rack at home holds this many. */
  rackSize: 12,
} as const;

/**
 * Gunshots (W1, spec §3.4): zombies within `noise` of the shot (scaled) turn towards it. A wall or a
 * building in between shortens the radius. Kept modest: a shot is a nudge, not a summons.
 */
export const NOISE = {
  /** Global factor on every weapon's radius (tune here first). */
  scale: 1,
  /** Radius factor when solid things are between the shot and the zombie, and for one inside a building. */
  muffled: 0.45,
  /** Seconds a zombie looks for the source. */
  alertSeconds: 18,
  /** It does not know exactly where: its goal is off by up to this share of the distance. */
  error: 0.2,
  /** At most this many zombies react to one shot (nearest first; keeps a crowded map cheap). */
  maxHeard: 40,
};

/**
 * Where weapons are found (W1). Searching a search point inside a building whose type starts with
 * `where` (and whose loot table is in `tables`, when given) may turn up a weapon. `seq` hands out the
 * weapons of that building in order (the first such shelf searched gives seq[0], ...); after the list,
 * `chance` and `weights` decide. `cell` restricts an entry to one cell (Okinawa's depot).
 */
export interface WeaponFind {
  where: string;
  tables?: readonly string[];
  cell?: number;
  seq?: readonly string[];
  chance: number;
  weights: Readonly<Record<string, number>>;
}
export const WEAPON_FINDS: readonly WeaponFind[] = [
  // Okinawa's depot (O1): the one sure anti-materiel rifle in the country.
  { where: 'base.', cell: 35906, tables: ['weapons', 'armory'], seq: ['antimat', 'sniper'], chance: 0.3, weights: { marksman: 1, carbine: 1 } },
  // Police: the armory's locker and crate hold a pistol and a shotgun; the koban's desk sometimes a pistol.
  { where: 'public.police', tables: ['weapons'], seq: ['pistol', 'shotgun', 'carbine'], chance: 0.3, weights: { pistol: 2, carbine: 1 } },
  { where: 'public.police', chance: 0.03, weights: { pistol: 1 } },
  { where: 'public.koban', chance: 0.25, weights: { pistol: 1 } },
  // JGSDF garrisons and bases: the HQ armory has the sniper rifle; the others marksman rifles and carbines.
  { where: 'base.jgsdf', tables: ['weapons', 'armory'], seq: ['sniper', 'marksman'], chance: 0.25, weights: { marksman: 2, carbine: 2, pistol: 1 } },
  // Air / naval bases: carbines and pistols, very rarely an anti-materiel rifle.
  { where: 'base.jasdf', tables: ['weapons', 'armory'], chance: 0.3, weights: { carbine: 3, pistol: 2, antimat: 0.15 } },
  { where: 'base.jmsdf', tables: ['weapons', 'armory'], chance: 0.3, weights: { carbine: 3, pistol: 2, antimat: 0.15 } },
  { where: 'base.', tables: ['weapons', 'armory'], chance: 0.25, weights: { marksman: 1, carbine: 2, pistol: 1 } },
  // Field camps (the wrecks of the last stands): marksman rifles in the weapons container.
  { where: 'military.', tables: ['weapons', 'armory'], seq: ['marksman'], chance: 0.25, weights: { marksman: 1, carbine: 1 } },
  // Farmhouses and villas: the hunting shotgun in the cupboard.
  { where: 'house.noka', chance: 0.05, weights: { shotgun: 1 } },
  { where: 'house.kominka', chance: 0.03, weights: { shotgun: 1 } },
  { where: 'house.bessou', tables: ['weapons'], chance: 0.6, weights: { shotgun: 3, rifle: 1 } },
];

/** The workshop (W1): what the player can make at home, and from what (colony stores). */
export const CRAFT = {
  /** The bow: needs the W3 technology and a standing workshop. */
  bow: { tech: 'W3', building: 'workshop', cost: { wood: 6, parts: 2 } },
  /** A bundle of arrows: needs the bow technology too. */
  arrows: { tech: 'W3', building: 'workshop', n: 12, cost: { wood: 2, metal: 1 } },
} as const;
export type CraftItem = keyof typeof CRAFT;
