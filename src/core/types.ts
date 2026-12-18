// Shared state schema — the contract between all sessions (docs/04_architecture.md §5).
// Rules: GameState must stay JSON-serialisable (no classes, Map, Set, cycles, undefined-as-data).
// Fields may be ADDED by later sessions; renames/removals must be recorded in docs/PROGRESS.md.

import { BALANCE } from '../data/balance.ts';
import { COLONY } from '../data/colony.ts';
import { TACTICAL } from '../data/tactical.ts';
import type { FacilityId, OutpostRes, OutpostRole } from '../data/outposts.ts';
import { seedRng, type RngState } from './rng.ts';

/**
 * 6 (09) is the shape the game ships with. Sessions 07..O1 added fields without raising the version
 * (all optional or filled on use); the migration 5 -> 6 fills in whatever such a save lacks, and
 * core/save.ts `validate` rejects a save whose shape cannot be played. From here on: raise this and
 * add a migration whenever a field is added that old saves do not have.
 */
export const STATE_VERSION = 16;

export type CellId = number; // gy * gridW + gx
export type EntityId = number; // allocated from state.nextId (see allocId)
export type ResourceId = 'ears' | 'food' | 'ammo' | 'wood' | 'metal' | 'cement' | 'parts' | 'medicine' | 'fuel';
export type JobId = 'idle' | 'farming' | 'defense' | 'scavenging' | 'construction' | 'research' | 'crafting' | 'medical';
export type Land = 'urban' | 'suburb' | 'rural' | 'forest' | 'mountain';
export type ZombieKind = 'walker' | 'runner' | 'brute' | 'crawler';
export type TechCategory = 'F' | 'W' | 'A' | 'S' | 'C';
export type Difficulty = 0 | 1 | 2;
export type Speed = 0 | 1 | 3 | 10;
export type Mode = 'tactical' | 'command' | 'world' | 'menu';
export type Stance = 'stand' | 'crouch' | 'prone';

export const RESOURCE_IDS: readonly ResourceId[] = ['ears', 'food', 'ammo', 'wood', 'metal', 'cement', 'parts', 'medicine', 'fuel'];
export const TECH_CATEGORIES: readonly TechCategory[] = ['F', 'W', 'A', 'S', 'C'];

export interface GameState {
  version: number;
  seed: number;
  /** Main PRNG stream. Use core/rng.ts; prefer `stream(state, label)` for per-system streams. */
  rng: RngState;
  /** Lazily created per-purpose PRNG streams (see rng.ts `stream`). Added by 01. */
  rngStreams: Record<string, RngState>;
  nextId: EntityId;
  difficulty: Difficulty;
  /**
   * day: days since the outbreak. minute: integer 0..1439.
   * sub: fraction [0,1) of the current game minute (added by 01 so that time is exact across save/load).
   * speed: what the main loop multiplies real time by; `tick` itself always advances by its dt.
   */
  time: { day: number; minute: number; sub: number; speed: Speed };
  mode: Mode;
  world: WorldState;
  player: PlayerState;
  tactical: TacticalState | null; // operation area of the current cell (only a diff is saved)
  colony: ColonyState;
  build: BuildState; // structures of the home base
  research: ResearchState;
  flags: Record<string, boolean | number>; // tutorial, victory, ...
  /**
   * MP2: the OTHER players of a multiplayer game, by room id (string keys of the ids). Absent in
   * single-player. `player` is always the local one: the host's own body in the host's state, a
   * guest's own body in its mirror (the mirror carries no `players`). Present (possibly empty) =
   * this is a multiplayer game (its death rules, docs/04_architecture.md §11).
   */
  players?: Record<string, PlayerState>;
  /**
   * MP3: what the room agrees on (a multiplayer game only; the host keeps it, the guests' mirrors get
   * it with the slow state). Absent in single-player.
   */
  mp?: MpState;
  /**
   * N1: the player (MP: everyone) is asleep in a bed until the morning. The night is run faster, not
   * skipped (sim/colony/rest.ts). Absent while awake.
   */
  sleep?: SleepState;
  /**
   * B1: the prefecture bosses beaten, the prefectures conquered and the revival bases. Absent in
   * a save from before B1 (= every boss alive, nothing conquered; the load fills it in).
   */
  bosses?: BossesState;
}

/** B1: what has become of the prefecture bosses (docs/02_systems_spec.md §12). Keys: JIS prefecture code. */
export interface BossesState {
  /** Prefecture → the day its boss fell. */
  beaten: Record<string, number>;
  /** Prefecture → the day all its cells were clear (制覇). */
  conquered: Record<string, number>;
  /** The revival bases, one in each beaten boss's cell. */
  bases: RevivalBase[];
}

/** B1: 復興拠点 — a camp where a boss fell: rounds, a bed, fuel; nobody lives there. */
export interface RevivalBase {
  id: EntityId;
  pref: number;
  cell: CellId;
  day: number;
  /** Rounds in its store (REVIVAL.ammoCap; refilled every day). */
  ammo: number;
  /** Where it stands in the cell's area (the boss's den). */
  pos: [number, number];
}

/**
 * B1: a body of a prefecture boss in the operation area (runtime only, like the zombies: never
 * saved, so a loaded game finds the boss asleep in its den at full health).
 */
export interface BossBody {
  /** BossDef id and which of its bodies (data/bosses). */
  boss: string;
  body: number;
  pos: [number, number, number];
  yaw: number;
  hp: number;
  /** Health at the start (× the players present in a multiplayer room). */
  maxHp: number;
  state: 'sleep' | 'wake' | 'move' | 'windup' | 'active' | 'recover' | 'down';
  /** Time in this state (s). */
  t: number;
  /** The attack under way (index into the body's attacks), -1 none. */
  attack: number;
  /** Cooldown left of each attack (s). */
  cds: number[];
  phase: number;
  /** A pair whose other half fell. */
  enraged?: boolean;
  /** Pose 0..1 (reared / mouth open), eased; stagger left (s); time since a weak hit last staggered it. */
  pose: number;
  flinch: number;
  weakT: number;
  /** Distance walked (the gait of the shape), ground speed now (m/s). */
  gait: number;
  speed: number;
  /** A charge's locked direction (unit x, z); where a blow is aimed. */
  aim: [number, number];
  /** Whom it is after: a player's room id (0 the local / host player), a companion's body (< 0); null nobody. */
  target: number | null;
  /** Seconds with no living player in the territory. */
  away: number;
  /** Who this blow has hit already (a charge hurts each once). */
  struck: number[];
  /** Zombies it has called up that are still about. */
  minions: number[];
}

/** B1: a boss's projectile in flight (a shisa's fireball). */
export interface BossShot {
  id: EntityId;
  pos: [number, number, number];
  vel: [number, number, number];
  t: number;
  damage: number;
  radius: number;
}

/** N1: a night in bed. */
export interface SleepState {
  /** Absolute game minutes: when sleep began, and the morning it ends (REST.bed.wakeMinute). */
  from: number;
  until: number;
  /** Where: the base (`home`) or an outpost (its id). */
  at: 'home' | EntityId;
  cell: CellId;
}

/** MP3: the party's shared decisions in a multiplayer game (docs/04_architecture.md §11 MP3). */
export interface MpState {
  /** Room id of the host (the sim runs in its browser). */
  host: number;
  /** Everyone seated, the host included, by room id: name, and `away` while their connection is down. */
  members: Record<string, { name: string; away?: boolean }>;
  /** The speed each player asked for (room id -> speed; missing = x1). The clock runs at it only when everyone present asks the same. */
  speeds: Record<string, Speed>;
  /** The open proposal to move the party, or null. */
  proposal: PartyProposal | null;
  /** Next proposal id. */
  nextProposal: number;
  /**
   * MP4: bodies of the players saved with a continued game who have not come back yet (their old
   * room id, name and mark). A guest who joins with the same mark (or, failing that, the same name)
   * takes their body back (sim/tactical/peers.ts `mpPeer`). Absent in a game that was never saved.
   */
  resting?: PlayerState[];
  /** N1: room ids of the players who have lain down to sleep (all present: the night passes). */
  beds?: number[];
}

/**
 * MP3: a proposal to move the whole party: over the strategic map (`travel`, the sea routes
 * included) or by boat to Hashima and back (`boat`, O1). It goes ahead once everyone present has
 * agreed; one refusal ends it.
 */
export interface PartyProposal {
  id: number;
  kind: 'travel' | 'boat';
  /** Room id of the player who proposed it. */
  by: number;
  /** travel: the destination; boat: the cell of the landings. */
  to: CellId;
  /** travel: between the base and outposts (06). */
  fast?: boolean;
  /** V1: travel by jeep (the fuel as proposed is in `fuel`). */
  jeep?: boolean;
  fuel?: number;
  /** boat: over to the island, or back to the shore. */
  boat?: 'over' | 'back';
  /** Game minutes the journey takes (as proposed). */
  minutes: number;
  /** travel: the route crosses the sea (a sea link). */
  sea?: boolean;
  /** Room ids of those who have agreed (the proposer agrees by proposing). */
  yes: number[];
}

export interface WorldState {
  scenario: number; // bundled infection scenario index
  gridW: number;
  gridH: number;
  cells: {
    // struct of arrays (length = gridW*gridH, sea cells have Z = -1)
    S: number[];
    Z: number[];
    H: number[];
    loot: number[];
    visited: boolean[];
    intel: number[]; // 0 unknown / 1 rough / 2 detailed
  };
  homeCell: CellId | null;
  /**
   * P2 (save version 16): radius of the base's levelled clearing (m) when it is not TACTICAL.homeFlatRadius —
   * a base founded before P2 keeps its 120 m, so that its map (and what stands on it) stays as it was.
   */
  homeFlat?: number;
  outposts: Outpost[];
  /** 07c: rounds already taken from the ammunition caches of a cell (cell id -> per cache index). Sparse; absent = untouched. */
  cacheTaken?: Record<string, number[]>;
  expeditions: Expedition[];
  /** W1: weapon shelves already searched (cell id -> "<placement>:<find entry>:<spot>" keys; data/weapons.ts WEAPON_FINDS). Sparse; absent = none. */
  weaponsTaken?: Record<string, string[]>;
  /** O1: the hidden stashes (Okinawa, Hashima; BALANCE.okinawa / hashima): what has been taken. Absent = untouched. */
  stashes?: Partial<Record<StashId, StashState>>;
  /** `fast` (06): between the base and outposts, one cell per game hour. V1: `jeep` — by car (data/jeep.ts). */
  travel: { from: CellId; to: CellId; path: CellId[]; progress: number; fast?: boolean; jeep?: boolean } | null;
  /** V1: the jeep (one per game; absent in a state that never began at a base). */
  jeep?: JeepState;
  hordeMeter: number;
  /** A horde on its way (06). `dir` is the bearing it comes from (radians, 0 = north, clockwise); `warned` once the colony knows. */
  pendingHorde: { arrivesDay: number; arrivesMinute: number; size: number; dir: number; warned?: boolean } | null;
}

/**
 * V1: the Self-Defense Force jeep. It stands in `cell` (while the party drives: the cell they are in);
 * `pos` is where in that cell's operation area (null until the area has been entered and a free spot
 * found: sim/world/jeep.ts `parkJeep`), `rot` its heading in quarter turns (0: nose to the north).
 */
export interface JeepState {
  cell: CellId;
  pos: [number, number] | null;
  rot?: 0 | 1 | 2 | 3;
  /** Fuel aboard. */
  fuel: number;
}

/** O1: the hidden stashes. */
export type StashId = 'okinawa' | 'hashima';
export const STASH_IDS: readonly StashId[] = ['okinawa', 'hashima'];
export interface StashState {
  /** Amounts already taken from the supply point (B, expeditions). */
  taken: Partial<Record<ResourceId, number>>;
  /** The safe's ears have been taken. */
  vault?: boolean;
  /** Indexes (BALANCE.<stash>.elites) of the elites met (they became candidates; never hidden again). */
  met?: number[];
}

// Static per-cell data is NOT part of GameState. It is loaded from public/data/grid.json
// and handed to the sim via createSim({ grid }) / sim.setGrid(). Session 02 owns the exact shape
// (fields below follow docs/02_systems_spec.md §2.1 and may be extended).
export interface StaticCell {
  id: CellId;
  gx: number;
  gy: number;
  lat: number;
  lon: number;
  pop0: number;
  land: Land;
  coastal: boolean;
  region: number; // index into StaticGrid.regionNames (0..7)
  pref: number; // JIS prefecture code 1..47 (index into StaticGrid.prefNames)
  hubId?: number; // index into StaticGrid.hubs
  /** R0: facts from the real open data (absent in grids built before R0). */
  real?: CellFacts;
}
/**
 * R0: what the real map says about a cell (tools/real/grid.ts; police / fire / SDF are refined by the
 * region builds, public/data/areas/<region>/index.json, merged in by sim/world/realAreas.ts).
 */
export interface CellFacts {
  /** Mean elevation of the land (m) and its standard deviation. */
  elev: number;
  relief: number;
  /** Municipality holding most of the population (or the area) of the cell. */
  muni: string;
  /** Grade of that municipality: 0 none, 1 village, 2 town, 3 city, 4 prefectural capital, 5 ordinance-designated city. */
  town: number;
  schools: number;
  hospitals: number;
  police: number;
  fire: number;
  /** Busiest station: grade 0 unstaffed, 1 town, 2 city, 3 prefectural capital, 4 designated city (from daily passengers). */
  station?: { name: string; grade: number; pax: number };
  airports?: { name: string; size: number }[];
  /** Self-Defense Force sites (from the GSI annotations of a region build). */
  sdf?: { kind: SdfKind; name: string }[];
  /** Region whose area data covers this cell (public/data/areas/<region>/<cell>.bin), when built. */
  area?: string;
}
export type SdfKind = 'gsdf_s' | 'gsdf_m' | 'gsdf_l' | 'msdf' | 'asdf';
/** Transport hub (Shinkansen station / airport cell). `links` are hub ids. Added by 02. */
export interface Hub {
  id: number;
  name: string;
  cell: CellId;
  /** Name of the international gateway (outbreak source candidate), or null. */
  intl: string | null;
  links: number[];
}
export interface StaticGrid {
  gridW: number;
  gridH: number;
  /** Cell edge length in km (10). */
  cellKm: number;
  /** Equirectangular projection: lon = lon0 + x_km / kmPerLon, lat = latTop - y_km / kmPerLat. */
  proj: { lon0: number; latTop: number; kmPerLon: number; kmPerLat: number };
  /** Indexed by CellId; null for sea cells. */
  cells: (StaticCell | null)[];
  /** Ids of all land cells, ascending. Bundled infection data is indexed in this order. */
  landIds: CellId[];
  hubs: Hub[];
  prefNames: string[];
  regionNames: string[];
  /** Named places (largest town of a cell) for map labels. */
  places: { name: string; cell: CellId; grade?: number }[];
  /** Fixed crossings between landmasses (tunnels, bridges, ferries; 06). People use them, the dead do not. */
  seaLinks?: SeaLink[];
}
export interface SeaLink {
  name: string;
  a: CellId;
  b: CellId;
  /** Game minutes to cross. */
  minutes: number;
}

export interface PlayerState {
  cell: CellId;
  /** Feet position in the operation area (x east, y up, z south; metres). */
  pos: [number, number, number];
  /** Velocity in m/s (added by 03, save version 2). */
  vel: [number, number, number];
  /** Yaw 0 looks north (-z), positive turns left; pitch positive looks up (radians). */
  yaw: number;
  pitch: number;
  stance: Stance;
  /** Current eye height above pos (eases between stances; added by 03). */
  eye: number;
  hp: number;
  stamina: number;
  /** Ran out of stamina: no sprinting until it has partly recovered (added by 03). */
  winded: boolean;
  breath: number;
  infectedUntil: { day: number; minute: number } | null;
  /** The weapon in the hands right now (live state). W1: the loadout's active slot holds the same weapon. */
  weapon: { id: string; mag: number; zeroIdx: number; zoom: number; boltT: number; reloadT: number };
  /** W1 (save version 8): what the player carries — two long guns, a sidearm — and the switch in progress. */
  loadout: Loadout;
  scoped: boolean;
  inv: Partial<Record<ResourceId, number>>; // carried (ears, ammo, medicine, ...)
  stats: { kills: number; headshots: number; shots: number; earsCollected: number };
  /** Aiming / close-combat working state (added by 04, save version 3). */
  aim: AimState;
  // --- MP2 (multiplayer only; absent in single-player) ---
  /** Room id and name of the player. */
  id?: number;
  name?: string;
  /** Bumped whenever the host's sim moves the body by force (joining, revival, a new area): the guest takes the host's position then. */
  warp?: number;
  /** Dead: the absolute game minute of the return (BALANCE.multiplayer.reviveMinutes after the fall). */
  reviveAt?: number;
  /** A guest whose connection is down: zombies leave the body alone, nothing happens to it. */
  away?: boolean;
  // --- MP4 ---
  /** The player's mark (a random id their browser keeps): who takes this body back in a continued game. */
  mark?: string;
  /** Joined a game under way: put down at the base (or where the road comes in), not beside the host. */
  fromBase?: boolean;
}

/**
 * MP2: what a guest's browser reports about its own body to the host's sim (src/net): the guest
 * walks, aims, fires and reloads locally; the host's sim takes the pose and the gear from here.
 */
export interface PeerFrame {
  /** Controls the host acts on for the guest: E (search, talk, ears), the knife. */
  input: InputFrame;
  /** The body's `warp` the guest has seen: pose and gear sent before a forced move (or before a death) are ignored. */
  warp?: number;
  /** Latest pose, applied on the step it arrives. */
  pose?: { pos: [number, number, number]; yaw: number; pitch: number; stance: Stance; scoped: boolean };
  /**
   * The guest's weapons, on the step a report arrives: `weapon` / `loadout` (its arrows aside) replace
   * the host's copy when given (absent while the guest has not yet taken a change the host made);
   * `spent` rounds and `spentArrows` went into magazines on the guest since its previous report.
   */
  gear?: { weapon?: PlayerState['weapon']; loadout?: Loadout; spent: number; spentArrows: number };
}

/** W1: a weapon that is carried (or lies on the rack / the ground) with its own magazine and sight settings. */
export interface WeaponItem {
  id: string; // data/weapons.ts
  mag: number;
  zeroIdx: number;
  zoom: number;
}
/**
 * W1: slots 0 and 1 hold long guns, slot 2 the sidearm (data/weapons.ts LOADOUT). The active slot's
 * entry names the weapon in the hands; its live magazine / zero / zoom are in PlayerState.weapon and
 * are written back to the slot when it is put away.
 */
export interface Loadout {
  slots: (WeaponItem | null)[];
  active: number;
  /** Seconds left of a switch (nothing can be fired or raised meanwhile), and the slot coming up. */
  switchT: number;
  next: number | null;
  /** Arrows in the quiver (the bow's ammunition; not a colony resource). */
  arrows: number;
}
export function defaultLoadout(id: string, mag: number, zoom: number): Loadout {
  return { slots: [{ id, mag, zeroIdx: 0, zoom }, null, null], active: 0, switchT: 0, next: null, arrows: 0 };
}

/** Scope, sway, recoil, knife, ear collection and death timers of the player (04). */
export interface AimState {
  /** 0 = hip, 1 = fully scoped (eases over BALANCE.combat.scope.transition). */
  scopeT: number;
  /** Clock of the sway pattern (s) and its current amplitude (mil, eased towards the target). */
  swayT: number;
  swayAmp: number;
  /** Just-moved factor 0..1 (1 while moving, decays after stopping). */
  moved: number;
  /** View offset [yaw, pitch] in radians from sway + recoil. The camera and every shot use yaw/pitch + off. */
  off: [number, number];
  recoil: [number, number];
  recoilV: [number, number];
  holding: boolean;
  /** Seconds of out-of-breath penalty left. */
  breathLock: number;
  /** Trigger was down on the previous step (shots fire on the press). */
  trigger: boolean;
  /** Seconds until the knife can swing again. */
  knifeT: number;
  /** Ear collection in progress: seconds held and the corpse it applies to. */
  interactT: number;
  interactId: EntityId | null;
  /** Highest feet height since leaving the ground (fall damage), null on the ground. */
  airPeak: number | null;
  /** Seconds since the last damage taken counts down from 1 (HUD flash). */
  hurtT: number;
  /** > 0 while dead: seconds until the provisional revival. */
  deadT: number;
}

export function defaultAim(): AimState {
  return {
    scopeT: 0, swayT: 0, swayAmp: 0, moved: 0, off: [0, 0], recoil: [0, 0], recoilV: [0, 0], holding: false,
    breathLock: 0, trigger: false, knifeT: 0, interactT: 0, interactId: null, airPeak: null, hurtT: 0, deadT: 0,
  };
}

export interface TacticalState {
  cell: CellId;
  mapSeed: number;
  zombies: Zombie[]; // max 150
  corpses: Corpse[]; // max 200
  bullets: Bullet[];
  reserve: number; // rough number of zombies that can still be spawned this visit
  wind: [number, number];
  /** 07d: `y` floor height of a search point inside a building, `table` its loot table (data/colony.ts ROOM_LOOT). */
  /** 07d-2f: `key` the spot holds the area's key (the HQ safe), `enter` the building's TacticalMap.placements index. */
  lootSpots: { id: number; pos: [number, number]; taken: boolean; y?: number; table?: string; key?: boolean; enter?: number }[];
  /** The initial zombies of this visit have been placed (04; false again after a load). */
  populated?: boolean;
  /** 07d-3: zombies of the first lot still to be placed inside the enterable buildings (a few buildings a step). */
  indoorLeft?: number;
  /** Seconds until the next reinforcement from the map edge (04). */
  spawnT?: number;
  /** Fixed steps simulated in this area (staggers LOD and sight checks deterministically; 04). */
  step?: number;
  /** Firing range only: seconds each target lane has been empty (04). */
  rangeT?: number[];
  /** W1: weapons lying on the ground (found in a search with no free slot, or put down for another). */
  pickups?: { id: number; pos: [number, number, number]; item: WeaponItem }[];
  /** W1: spent arrows lying about (walk over them to pick them up). */
  arrows?: { id: number; pos: [number, number, number] }[];
  /** People hiding at search points of this area (05). `met` once the player has talked to them. */
  /** 07b: `spot` is -1 for a camp away from any building; `sure` = someone is there even if the cell's H says nobody is left (the first contact of a new game). */
  /** O1: `elite` the index of a hidden stash's elite (BALANCE.<stash>.elites), `y` the floor they stand on. */
  hideouts?: { spot: number; pos: [number, number]; met: boolean; sure?: boolean; elite?: number; y?: number }[];
  /** MP2: where players fell in a multiplayer game, with what they carried (their team-mates can take it with E). */
  remains?: Remains[];
  /** B1: the boss of this cell (runtime only; packState drops it) and its projectiles. */
  bosses?: BossBody[];
  bossShots?: BossShot[];
}
/** MP2: a fallen player's body and pack. `pid` the player's room id. */
export interface Remains {
  id: EntityId;
  pid: number;
  name: string;
  pos: [number, number, number];
  yaw: number;
  inv: Partial<Record<ResourceId, number>>;
}
export interface Zombie {
  id: EntityId;
  kind: ZombieKind;
  pos: [number, number, number];
  yaw: number;
  hp: number;
  state: 'wander' | 'alert' | 'chase' | 'attack' | 'down';
  target: EntityId | 'player' | null;
  crippled: boolean;
  /** State timer (s): pause / alert time left / attack wind-up / time since death. */
  t: number;
  // --- working fields of sim/tactical/zombies.ts (04). Zombies are never saved. ---
  /** Vertical speed while falling. */
  vy: number;
  /** Where it is heading: wander goal, the thing that alerted it, or the player's last known position. */
  goal: [number, number];
  /** Seconds since it last saw the player (chase). */
  lost: number;
  /** Seconds until it may attack again; stagger time left after a hit. */
  cd: number;
  flinch: number;
  /** Side-stepping around an obstacle: seconds left and the side (-1 / 1). */
  detourT: number;
  detourSide: number;
  /** Progress bookkeeping for the stuck test. */
  stuck: number;
  /** Detours taken in a row, and seconds of unhindered walking since. */
  detours: number;
  free: number;
  /** Outside staircase being climbed: building id and next waypoint, or -1. */
  stair: number;
  stairAt: number;
  /** Highest corpse id it has already reacted to. */
  corpseSeen: number;
  /** Id its body will have (allocated at death, so corpse ids ascend in order of death). */
  corpseId: number;
  /** Killed by a head shot (falls backwards). */
  headshot: boolean;
  /** Distance walked (drives the gait animation). */
  walk: number;
  /** Personal speed factor. */
  pace: number;
  /** Raider (06): heads for the base along the flow field instead of wandering. */
  raid?: boolean;
  /** Seconds it has been pressing into a moat, and the structure it is working on. */
  moatT?: number;
  /** Firing-range target: 1 stands still, 2 paces sideways; never attacks. `spot` is its lane. */
  dummy?: number;
  spot?: number;
  /** 07d: enterable building it is in (TacticalMap.placements index) and the last room it was seen in. */
  inside?: number;
  room?: number;
  /** MP2: room id of the player it is after (multiplayer; `target` stays 'player'). */
  pid?: number;
}
export interface Corpse {
  id: EntityId;
  pos: [number, number, number];
  ears: number;
  expiresDay: number;
  expiresMinute: number;
  // --- 04: what the body looks like ---
  kind: ZombieKind;
  yaw: number;
  headshot: boolean;
  crippled: boolean;
}
export interface Bullet {
  id: EntityId;
  pos: [number, number, number];
  vel: [number, number, number];
  pierceLeft: number;
  dmgMul: number;
  life: number;
  /** Distance flown (m), drag constant (1/m) and gravity of the round, weapon id (04). */
  dist: number;
  drag: number;
  gravity: number;
  weapon: string;
  pierceFactor: number;
  maxRange: number;
  /** Zombie hit last (not tested again while passing through it). */
  lastHit: EntityId | null;
  /** Extra factor on torso hits (07: the semi-automatic's lighter round). */
  torsoMul?: number;
  /** MP2: room id of another player who fired it (absent: the local player), and the fixed steps the zombies are taken back to when it is tested against them (what that player saw). */
  owner?: number;
  rewind?: number;
  /** C1: fired by a companion (survivor id): their kill, no arrow left lying about. */
  companion?: EntityId;
}

export interface ColonyState {
  stock: Record<ResourceId, number>;
  capacity: Record<ResourceId, number>;
  survivors: Survivor[];
  candidates: Survivor[]; // hireable
  foodPrice: number;
  ledger: LedgerDay[]; // last 30 days, today's entry last
  log: LogEntry[]; // last 200 entries
  // --- added by 05 (save version 4) ---
  /** Produce the farmers have on sale; the community buys from here at foodPrice. */
  market: { food: number };
  /** Work that waits for its consumer: construction points (06), research points (07), ammunition batch and medical points. */
  work: { build: number; research: number; craft: number; medical: number };
  policy: { autoBuyFood: boolean };
  /** Food bought from the village today. */
  villageBought: number;
  /** 09b: ears spent on supplies today (economy.supply). */
  supplyBought: number;
  /** W1: weapons on the rack at home (put there or taken by the player; data/weapons.ts LOADOUT.rackSize). Absent = empty. */
  rack?: WeaponItem[];
  /** Absolute game minute the colony has been simulated up to (-1: not started). */
  lastMinute: number;
  /** The dead. */
  memorial: { name: string; day: number; cause: string }[];
  /** Day on which the hideouts of a cell were last set up (cell id -> day). */
  metCells: Record<string, number>;
  /**
   * V1: people met away from the base and the outposts, under the player's protection: they walk with
   * the player (or wait where the jeep had no seat for them) until the jeep has brought them to the
   * base or an outpost, where they become candidates (sim/colony/rescue.ts). Each has `rescued` and a
   * `party` (their body in the field, as a companion's). Absent = nobody.
   */
  rescued?: Survivor[];
}
/**
 * One day of the ledger. Ears: income - wages - food - other = change of the ear stock.
 * `flow` holds [in, out] per other resource (out includes what was lost to full stores).
 */
export interface LedgerDay {
  day: number;
  income: number;
  wages: number;
  food: number;
  other: number;
  flow?: Partial<Record<ResourceId, [number, number]>>;
}
/**
 * `text` is a key of ui/i18n/ja.ts (the sim never formats Japanese); `params` fill its placeholders.
 * The UI translates a few parameter names: cell, land, job, trait, weapon, cause, items ("food:3|metal:1").
 */
export interface LogEntry {
  day: number;
  minute: number;
  kind: string;
  text: string;
  params?: Record<string, string | number>;
  /** MP3: the name of the player whose command did it (a multiplayer game only). */
  who?: string;
}
export interface Survivor {
  id: EntityId;
  name: string;
  ath: number;
  kno: number;
  spd: number;
  sta: number; // 1..10
  wage: number; // ears per day, may be fractional (07e: steps of 0.1)
  trait: string;
  job: JobId;
  morale: number;
  hp: number;
  status: 'ok' | 'injured' | 'infected' | 'away' | 'dead';
  weapon: string; // id in data/weapons.ts
  /**
   * G1: `transit` — on the road between the base and an outpost (or two outposts), counted nowhere:
   * `to` the outpost (null: the base), `cell` where that is, `arrive` the absolute game minute they get there.
   */
  location: { kind: 'home' } | { kind: 'outpost'; id: EntityId } | { kind: 'expedition'; id: EntityId } | { kind: 'party' } | { kind: 'transit'; to: EntityId | null; cell: CellId; arrive: number };
  // For drawing / behaviour inside the base (only valid when location.kind === 'home')
  pos: [number, number];
  task: { kind: string; target: EntityId | null; t: number } | null;
  unpaidDays: number;
  lowMoraleDays: number;
  /** 07e: wage earned but not yet paid (below one whole ear); missing in older saves = 0. */
  wageOwed?: number;
  // --- added by 05 (save version 4) ---
  /** Meals eaten / missed today. */
  meals: number;
  missed: number;
  infectedUntil: { day: number; minute: number } | null;
  /** Candidates only: where they were found and the day they stop waiting. */
  fromCell?: CellId;
  waitsUntilDay?: number;
  // --- added by C1 (save version 10) ---
  /** Out with the player (location.kind === 'party'): where they are, their orders, kit and pack. */
  party?: CompanionState;
  // --- added by G1 (save version 12) ---
  /** What a resident of an outpost does there (location.kind === 'outpost'); their job at the base stays in `job`. */
  role?: OutpostRole;
  // --- added by N1 (save version 13) ---
  /** The protagonist's partner (one per game, the host's in multiplayer; never in a save from before 13). */
  partner?: true;
  // --- added by V1 (save version 14) ---
  /**
   * Under the player's protection (in ColonyState.rescued, not yet a candidate): the cell they were
   * found in and the day; `left` — the day they were left behind to wait (no seat in the jeep, or the
   * player fell). Their `party.order` says whether they walk with the player (`follow`) or wait.
   */
  /** `drove`: the station cell the jeep brought them to while the candidate list was full (E at the jeep there lets them off). */
  rescued?: { from: CellId; day: number; left?: number; drove?: CellId };
  // --- added by N2 (no version change: missing = the first look) ---
  /** The partner's look (data/partner.ts PARTNER.looks: hair style, hair colour, the scarf's colour); missing = 0. */
  look?: number;
}

/**
 * C1: a hired survivor who goes out with the player (at most COMPANION.max in the whole party). Their
 * job stays in `Survivor.job` and is taken up again when they are sent home.
 */
export interface CompanionState {
  /** follow: keep behind the player; wait: stay put (searching what is near); goto: walk to `goal`, then wait. */
  order: 'follow' | 'wait' | 'goto';
  /** Hold fire: shoot only what is upon them. */
  hold: boolean;
  /** Where they are: the cell (-1: not placed yet) and the feet. */
  cell: CellId;
  pos: [number, number, number];
  yaw: number;
  /** goto / wait point (feet). */
  goal: [number, number, number] | null;
  /** The weapon: issued from the stores (data/companions.ts) or a gun from the rack (then `gun`). */
  issued: string;
  gun: WeaponItem | null;
  /** Rounds in the gun and carried (stock rounds, as the player's pack counts them). */
  mag: number;
  ammo: number;
  /** What they picked up (search finds, ears); handed in at the base. */
  carry: Partial<Record<ResourceId, number>>;
  /** Their place in the formation (0..max-1). */
  slot: number;
}

export interface BuildState {
  structures: Structure[]; // walls, moats, gates, towers, buildings
  gridRev: number; // +1 whenever the walkability grid changes (flow-field recompute signal)
  // --- added by 06 (save version 5) ---
  /** The attack on the base that is under way, if any. */
  raid: RaidState | null;
  /** Zombies put down near the walls whose ears are picked up in the morning (spec §4.5). */
  pendingEars: number;
  /** What the last attack did (shown when the player comes back). */
  lastRaid: RaidReport | null;
  // --- added by P2 (save version 16; optional) ---
  /** Trees of the home area that have been felled (indexes into TacticalMap.trees; the map is regenerated from its seed). */
  felled?: number[];
}
/** An attack on the home base (06). While the player is there the raiders are real zombies; otherwise it is resolved in numbers. */
export interface RaidState {
  kind: 'night' | 'horde';
  /** Bearing the raiders come from (radians, 0 = north, clockwise). */
  dir: number;
  size: number;
  /** Raiders that have not entered the map yet / that have been put down. */
  toSpawn: number;
  killed: number;
  /** Absolute game minute it began, and seconds until the next wave. */
  startedAbs: number;
  waveT: number;
  // --- added by P1 (optional: no save version change) ---
  /** Absolute game minute since which `BUILD.raid.lastFew` or fewer are left and none was put down. */
  quietSince?: number;
  /** Nearest any of those last few has come to the base centre since then (m). */
  quietNear?: number;
}
export interface RaidReport {
  kind: 'night' | 'horde';
  day: number;
  minute: number;
  size: number;
  killed: number;
  wallsLost: number;
  dead: number;
  /** Resolved in numbers because the player was away. */
  away: boolean;
  repelled: boolean;
}
export interface Structure {
  id: EntityId;
  def: string; // id in data/buildings.ts
  tx: number;
  ty: number;
  rot: 0 | 1 | 2 | 3; // 4 m tile coordinates
  hp: number;
  progress: number; // < 1 means under construction (blueprint)
  delivered: Partial<Record<ResourceId, number>>;
  corpsesInMoat?: number;
  level: number;
  priority: 0 | 1 | 2;
  // --- added by 06 ---
  /** Destroyed: rubble that stays until this absolute game minute (hp is 0, nothing collides). */
  ruinUntil?: number;
  /** Fractional wear that has not yet been reported as damage (keeps events rare). */
  wear?: number;
  // --- added by P2 ---
  /** The ground under it was levelled to this height (m) when it was placed (sim/build/ground.ts); absent: it stands on the ground as it is. */
  pad?: number;
  /** Construction output the levelling adds to the structure's own. */
  padWork?: number;
}

export interface ResearchState {
  era: 0 | 1 | 2 | 3;
  done: string[]; // acquired node ids
  locked: string[]; // ids made unavailable by exclusive branches
  active: Partial<Record<TechCategory, { id: string; rp: number }>>;
  allocation: Record<TechCategory, number>; // sums to 100
  // --- added by 07 ---
  /** Points already put into nodes that are not in progress right now (the player switched away). */
  progress?: Record<string, number>;
  /** Set when the nation has been declared: when, and the goal technology that names the ending. */
  victory?: { day: number; minute: number; tech: string } | null;
}

export interface Outpost {
  id: EntityId;
  cell: CellId;
  tier: 1 | 2 | 3;
  ammo: number;
  garrison: EntityId[];
  defense: number;
  // --- added by 06 ---
  foundedDay?: number;
  /** Ammunition on its way from the base: arrives on `day`. G1: and food. */
  convoy?: { day: number; ammo: number; food?: number } | null;
  // --- added by G1 (save version 12; the migration gives older outposts no facilities and only their ammunition) ---
  /** Its own stores (the ammunition is `ammo`, as before). */
  stock?: Partial<Record<OutpostRes, number>>;
  /** The split of the residents by role, in percent (data/outposts.ts OUTPOST.defaultRoles). */
  roles?: Record<OutpostRole, number>;
  /** Facilities that stand: id -> how many. */
  facilities?: Partial<Record<FacilityId, number>>;
  /** What is being built: the facility and the construction points put in (its materials were taken when it began). */
  building?: { id: FacilityId; work: number } | null;
  /** Facilities the player wants built first, in this order (set while there); the residents choose when it is empty. */
  priority?: FacilityId[];
  /** Days in a row the food ran short. */
  hungryDays?: number;
  /** The attack the residents expect (a running average of the daily attacks). */
  threat?: number;
  /** An attack held back for a day because a player stood in the cell: its size and the cell's Z at the time. */
  held?: { n: number; z: number } | null;
  /** Fell and stands empty since this day (the facilities left are still there to be manned again). */
  fallenDay?: number;
  /** What the last day brought (shown on the outpost screen). */
  report?: OutpostReport;
}
/** G1: one day at an outpost, as the outpost screen tells it. */
export interface OutpostReport {
  day: number;
  /** Food made and eaten, what the scavengers brought, construction points, the attack and the defence. */
  food: number;
  eaten: number;
  haul: Partial<Record<OutpostRes | 'ammo', number>>;
  build: number;
  attack: number;
  defense: number;
  kills: number;
  /** The attack was held back (a player stood there), the outpost fell. */
  held?: boolean;
  fell?: boolean;
  /** The attack the residents expect could overrun the place. */
  danger?: boolean;
  /** The cell the scavengers searched. */
  searched?: CellId;
}
/** E1: what a party goes out for — `scavenge` (supplies, spec §4.4) or `sweep` (thin out the cell's zombies). */
export type ExpeditionPurpose = 'scavenge' | 'sweep';
export const EXPEDITION_PURPOSES: readonly ExpeditionPurpose[] = ['scavenge', 'sweep'];

export interface Expedition {
  id: EntityId;
  members: EntityId[];
  target: CellId;
  from: CellId;
  weapon: string;
  /** E1: absent = `scavenge` (every save before version 11). */
  purpose?: ExpeditionPurpose;
  /** E1: rounds a sweep carried out of the stores (the kills cannot exceed what they pay for). Absent = none. */
  rounds?: number;
  departDay: number;
  departMinute: number;
  returnDay: number;
  returnMinute: number;
  resolved: boolean;
}

/** Real-time player controls, sampled by input/ and handed to every sim step (not a Command). */
export interface InputFrame {
  moveX: number; // -1..1 (right +)
  moveZ: number; // -1..1 (forward +)
  lookDX: number; // radians-agnostic raw mouse delta (px); one-shot, see continuationFrame()
  lookDY: number;
  fire: boolean;
  scope: boolean;
  holdBreath: boolean;
  sprint: boolean;
  reload: boolean; // one-shot
  stance: Stance | null; // one-shot request
  zoomDelta: number; // one-shot
  zeroDelta: number; // one-shot
  knife: boolean; // one-shot
  interact: boolean; // one-shot
  /** E is held down (ear collection needs a long press; added by 04). */
  interactHeld: boolean;
  /** W1: one-shot weapon switch: a slot 0..2, or -1 for the next one (keys 4 / 5 / 6, X). */
  weaponSlot: number | null;
}

export function emptyInputFrame(): InputFrame {
  return {
    moveX: 0, moveZ: 0, lookDX: 0, lookDY: 0,
    fire: false, scope: false, holdBreath: false, sprint: false, reload: false,
    stance: null, zoomDelta: 0, zeroDelta: 0, knife: false, interact: false, interactHeld: false, weaponSlot: null,
  };
}

/**
 * When several sim steps run in one rendered frame, only the first step receives the one-shot
 * parts (deltas / presses); later steps get this copy with held controls only.
 */
export function continuationFrame(f: InputFrame): InputFrame {
  return { ...f, lookDX: 0, lookDY: 0, reload: false, stance: null, zoomDelta: 0, zeroDelta: 0, knife: false, interact: false, weaponSlot: null };
}

function zeroResources(): Record<ResourceId, number> {
  return { ears: 0, food: 0, ammo: 0, wood: 0, metal: 0, cement: 0, parts: 0, medicine: 0, fuel: 0 };
}

/** The colony of a fresh game (also used by the save migration to version 4). */
export function initialColony(): ColonyState {
  const E = COLONY.economy;
  return {
    stock: { ...zeroResources(), ...E.initialStock },
    capacity: { ...E.baseCapacity },
    survivors: [],
    candidates: [],
    foodPrice: E.foodBasePrice,
    ledger: [],
    log: [],
    market: { food: 0 },
    work: { build: 0, research: 0, craft: 0, medical: 0 },
    policy: { autoBuyFood: false },
    villageBought: 0,
    supplyBought: 0,
    lastMinute: -1,
    memorial: [],
    metCells: {},
  };
}

/** Allocate a unique entity id. */
export function allocId(state: GameState): EntityId {
  return state.nextId++;
}

/**
 * A fresh game. World cells are empty until session 02 fills them from a bundled scenario;
 * `tactical` is null until session 03 generates the operation area.
 */
export function createInitialState(seed: number, difficulty: Difficulty): GameState {
  const t = BALANCE.time;
  const p = BALANCE.player;
  return {
    version: STATE_VERSION,
    seed: seed >>> 0,
    rng: seedRng(seed),
    rngStreams: {},
    nextId: 1,
    difficulty,
    time: { day: t.startDay, minute: t.startMinute, sub: 0, speed: 1 },
    mode: 'tactical',
    world: {
      scenario: 0,
      gridW: 0,
      gridH: 0,
      cells: { S: [], Z: [], H: [], loot: [], visited: [], intel: [] },
      homeCell: null,
      outposts: [],
      expeditions: [],
      travel: null,
      hordeMeter: 0,
      pendingHorde: null,
    },
    player: {
      cell: 0,
      pos: [0, 0, 0],
      vel: [0, 0, 0],
      yaw: 0,
      pitch: 0,
      stance: 'stand',
      eye: TACTICAL.player.eyeHeight.stand,
      hp: p.hp,
      stamina: p.stamina,
      winded: false,
      breath: p.breath,
      infectedUntil: null,
      weapon: { id: p.startWeapon, mag: p.startMag, zeroIdx: 0, zoom: p.startZoom, boltT: 0, reloadT: 0 },
      loadout: defaultLoadout(p.startWeapon, p.startMag, p.startZoom),
      scoped: false,
      inv: { ammo: p.startAmmo, ears: 0 },
      stats: { kills: 0, headshots: 0, shots: 0, earsCollected: 0 },
      aim: defaultAim(),
    },
    tactical: null,
    colony: initialColony(),
    build: { structures: [], gridRev: 0, raid: null, pendingEars: 0, lastRaid: null },
    research: {
      era: 0,
      done: [],
      locked: [],
      active: {},
      allocation: { ...BALANCE.research.defaultAllocation },
    },
    flags: {},
    bosses: { beaten: {}, conquered: {}, bases: [] },
  };
}
