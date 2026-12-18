// Save / load. JSON in IndexedDB with a version number and a migration chain
// (docs/02_systems_spec.md §10). This is the only core file allowed to touch browser APIs;
// the (de)serialisation half is pure and unit-tested against an in-memory store.

import { BALANCE } from '../data/balance.ts';
import { locksOf } from '../data/techs.ts';
import { OUTPOST } from '../data/outposts.ts';
import { JEEP } from '../data/jeep.ts';
import { TACTICAL } from '../data/tactical.ts';
import { createInitialState, defaultAim, defaultLoadout, initialColony, STATE_VERSION, type GameState } from './types.ts';

export const AUTO_SLOT = 'auto';
/** MP4: the one multiplayer save of the host's browser (its own database: the single-player list never sees it). */
export const MP_SLOT = 'mp';
export type SlotId = string; // 'auto' | 'slot1' | 'slot2' | 'slot3' (MP4: 'mp' in the multiplayer store)

export interface SaveMeta {
  slot: SlotId;
  version: number;
  /** Wall-clock ms; only for sorting/display, never read by the sim. */
  savedAt: number;
  day: number;
  minute: number;
  difficulty: number;
  /** MP4: a multiplayer save — the names of everyone in it (the host first). */
  names?: string[];
}

export interface SaveRecord {
  meta: SaveMeta;
  /** JSON text of the packed GameState. */
  json: string;
}

export interface SaveStore {
  put(record: SaveRecord): Promise<void>;
  get(slot: SlotId): Promise<SaveRecord | undefined>;
  list(): Promise<SaveMeta[]>;
  delete(slot: SlotId): Promise<void>;
}

// ---------------------------------------------------------------------------------------------
// Pure part
// ---------------------------------------------------------------------------------------------

/**
 * Reduce the state to what must be persisted. The tactical map is regenerated from its seed on
 * load, so only the diff is kept: live zombies, corpses and bullets are dropped (cell Z / loot
 * live in world.cells; structures in build). Sessions 03/04 extend this if they need more.
 * Returns a new object; the live state is not modified.
 */
export function packState(state: GameState): GameState {
  return {
    ...state,
    // Resuming inside the pause menu would be confusing; the command layer needs no pointer lock.
    mode: state.mode === 'menu' ? 'command' : state.mode,
    // 04: after a load the zombies are placed again from the cell's Z (populated: false); bodies and their ears are gone.
    // B1: a boss is not saved either: it is back asleep in its den at full health after a load.
    tactical: state.tactical ? stripBosses({ ...state.tactical, zombies: [], corpses: [], bullets: [], populated: false }) : null,
    // 06: raiders on the map are not saved either; they come in again with the next waves.
    build: state.build.raid
      ? { ...state.build, raid: { ...state.build.raid, toSpawn: state.build.raid.toSpawn + (state.tactical?.zombies ?? []).reduce((n, z) => n + (z.raid && z.state !== 'down' ? 1 : 0), 0) } }
      : state.build,
  };
}

function stripBosses(t: NonNullable<GameState['tactical']>): NonNullable<GameState['tactical']> {
  delete t.bosses;
  delete t.bossShots;
  return t;
}

export function serialize(state: GameState): string {
  return JSON.stringify(packState(state));
}

type Migration = (old: Record<string, unknown>) => Record<string, unknown>;

/**
 * MIGRATIONS[n] upgrades a save from version n to n+1. When you change the shape of GameState:
 * bump STATE_VERSION in types.ts and add an entry here that fills in / converts the fields.
 */
const MIGRATIONS: Record<number, Migration> = {
  // 1 -> 2 (03): player.vel / eye / winded for first-person movement.
  1: (old) => {
    const player = { ...(old.player as Record<string, unknown>) };
    player.vel ??= [0, 0, 0];
    player.eye ??= 1.7;
    player.winded ??= false;
    return { ...old, player };
  },
  // 2 -> 3 (04): player.aim (scope / sway / knife timers) and carried ammunition.
  2: (old) => {
    const player = { ...(old.player as Record<string, unknown>) };
    player.aim ??= defaultAim();
    const inv = { ...(player.inv as Record<string, number> | undefined) };
    inv.ammo ??= BALANCE.player.startAmmo;
    inv.ears ??= 0;
    player.inv = inv;
    return { ...old, player };
  },
  // 3 -> 4 (05): the colony gets its market, work buffers, policy and stores; no survivors existed before.
  3: (old) => {
    const colony = { ...initialColony(), ...(old.colony as Record<string, unknown>) };
    colony.capacity = initialColony().capacity;
    colony.stock = initialColony().stock;
    colony.foodPrice = initialColony().foodPrice;
    return { ...old, colony };
  },
  // 4 -> 5 (06): raids and outposts. Older bases get their headquarters and first field when the build system next runs.
  4: (old) => {
    const build = { raid: null, pendingEars: 0, lastRaid: null, ...(old.build as Record<string, unknown>) };
    return { ...old, build };
  },
  // 5 -> 6 (09): the release baseline. Whatever 07..O1 added without a version of its own is filled
  // in from a fresh game, section by section; what the save has always wins.
  5: (old) => {
    const fresh = createInitialState(typeof old.seed === 'number' ? old.seed : 0, 1) as unknown as Record<string, Record<string, unknown>>;
    const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
    const fill = (key: string, nested: string[] = []): Record<string, unknown> => {
      const out = { ...fresh[key], ...obj(old[key]) };
      for (const n of nested) out[n] = { ...obj(fresh[key]![n]), ...obj(obj(old[key])[n]) };
      return out;
    };
    const colony = fill('colony', ['market', 'work', 'policy', 'stock', 'capacity']);
    const person = (s: unknown): unknown => ({ meals: 0, missed: 0, infectedUntil: null, unpaidDays: 0, lowMoraleDays: 0, task: null, ...obj(s) });
    for (const list of ['survivors', 'candidates']) colony[list] = Array.isArray(colony[list]) ? (colony[list] as unknown[]).map(person) : [];
    return {
      ...old,
      rngStreams: obj(old.rngStreams),
      flags: obj(old.flags),
      world: fill('world'),
      player: fill('player', ['weapon', 'stats', 'aim', 'inv']),
      colony,
      build: fill('build'),
      research: fill('research', ['allocation', 'active']),
    };
  },
};

export class SaveError extends Error {}

const RESOURCES = ['ears', 'food', 'ammo', 'wood', 'metal', 'cement', 'parts', 'medicine', 'fuel'] as const;

/**
 * 09: refuse a save that cannot be played instead of crashing somewhere in the first frame (a file
 * cut off by a full disk, hand-edited, or from a build whose shape this one does not know). Checks
 * the skeleton every system reads on its first tick — not the game rules.
 */
export function validate(state: GameState): GameState {
  const bad = (what: string): never => {
    throw new SaveError(`Save data is damaged: ${what}`);
  };
  const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
  const num = (v: unknown, what: string): number => (typeof v === 'number' && Number.isFinite(v) ? v : bad(what));
  const s = state as unknown as Record<string, unknown>;
  for (const key of ['time', 'world', 'player', 'colony', 'build', 'research', 'flags', 'rng', 'rngStreams']) if (!isObj(s[key])) bad(key);
  num(s.seed, 'seed');
  if (![0, 1, 2].includes(s.difficulty as number)) bad('difficulty');
  if (!['tactical', 'command', 'world', 'menu'].includes(s.mode as string)) bad('mode');
  const t = state.time;
  num(t.day, 'time.day');
  if (!(num(t.minute, 'time.minute') >= 0 && t.minute < BALANCE.time.minutesPerDay)) bad('time.minute');
  num(t.sub, 'time.sub');
  const w = state.world;
  if (!isObj(w.cells)) bad('world.cells');
  const size = num(w.gridW, 'world.gridW') * num(w.gridH, 'world.gridH');
  for (const key of ['S', 'Z', 'H', 'loot', 'visited', 'intel'] as const) if (!Array.isArray(w.cells[key]) || w.cells[key].length !== size) bad(`world.cells.${key}`);
  if (!Array.isArray(w.outposts) || !Array.isArray(w.expeditions)) bad('world.outposts');
  if (w.homeCell !== null && !(num(w.homeCell, 'world.homeCell') >= 0 && w.homeCell < Math.max(1, size))) bad('world.homeCell');
  num(w.hordeMeter, 'world.hordeMeter');
  const body = (p: GameState['player'], what: string): void => {
    if (!isObj(p) || !Array.isArray(p.pos) || p.pos.length !== 3 || !isObj(p.inv) || !isObj(p.weapon) || !isObj(p.stats) || !isObj(p.aim) || !isObj(p.loadout) || !Array.isArray((p.loadout as { slots?: unknown }).slots)) bad(what);
    for (const v of p.pos) num(v, `${what}.pos`);
    num(p.hp, `${what}.hp`);
  };
  body(state.player, 'player');
  // MP4: a multiplayer save carries everyone's body and the room's state.
  if (state.players !== undefined) {
    if (!isObj(state.players)) bad('players');
    for (const k in state.players) body(state.players[k]!, 'players');
  }
  if (state.mp !== undefined) {
    const mp = state.mp as unknown as Record<string, unknown>;
    if (!isObj(mp) || !isObj(mp.members) || !isObj(mp.speeds)) bad('mp');
    if (mp.resting !== undefined) {
      if (!Array.isArray(mp.resting)) bad('mp.resting');
      for (const r of mp.resting as GameState['player'][]) body(r, 'mp.resting');
    }
  }
  const c = state.colony;
  if (!isObj(c.stock) || !isObj(c.capacity) || !isObj(c.market) || !isObj(c.work) || !isObj(c.policy)) bad('colony');
  for (const r of RESOURCES) {
    num(c.stock[r], `colony.stock.${r}`);
    num(c.capacity[r], `colony.capacity.${r}`);
  }
  for (const key of ['survivors', 'candidates', 'ledger', 'log', 'memorial'] as const) if (!Array.isArray(c[key])) bad(`colony.${key}`);
  // V1: the jeep, and the people under protection (they walk with the party like companions).
  if (w.jeep !== undefined) {
    const j = w.jeep as unknown;
    if (!isObj(j) || (j.pos !== null && (!Array.isArray(j.pos) || j.pos.length !== 2))) bad('world.jeep');
    num((j as { cell: unknown }).cell, 'world.jeep.cell');
    num((j as { fuel: unknown }).fuel, 'world.jeep.fuel');
  }
  if (c.rescued !== undefined && !Array.isArray(c.rescued)) bad('colony.rescued');
  for (const person of [...c.survivors, ...c.candidates, ...(c.rescued ?? [])]) {
    if (!isObj(person) || !isObj(person.location)) bad('colony.survivors');
    num(person.id, 'survivor.id');
    num(person.hp, 'survivor.hp');
    // C1: a companion carries where they are and what they hold.
    if (person.location.kind === 'party') {
      const cp = person.party as unknown;
      if (!isObj(cp) || !Array.isArray(cp.pos) || cp.pos.length !== 3 || !isObj(cp.carry)) bad('colony.survivors.party');
      for (const v of (cp as { pos: unknown[] }).pos) num(v, 'survivor.party.pos');
      num((cp as { ammo: unknown }).ammo, 'survivor.party.ammo');
    }
    // G1: on the road between two places.
    if (person.location.kind === 'transit') {
      num(person.location.arrive, 'survivor.location.arrive');
      num(person.location.cell, 'survivor.location.cell');
    }
  }
  if (!Array.isArray(state.build.structures)) bad('build.structures');
  for (const st of state.build.structures) {
    if (!isObj(st) || typeof st.def !== 'string' || !isObj(st.delivered)) bad('build.structures');
    num(st.tx, 'structure.tx');
    num(st.ty, 'structure.ty');
    num(st.hp, 'structure.hp');
    num(st.progress, 'structure.progress');
  }
  const r = state.research;
  if (!Array.isArray(r.done) || !Array.isArray(r.locked) || !isObj(r.active) || !isObj(r.allocation)) bad('research');
  if (state.tactical !== null && (!isObj(state.tactical) || !Array.isArray(state.tactical.lootSpots))) bad('tactical');
  // B1: the bosses beaten, the prefectures conquered, the revival bases.
  if (state.bosses !== undefined) {
    const b = state.bosses as unknown as Record<string, unknown>;
    if (!isObj(b) || !isObj(b.beaten) || !isObj(b.conquered) || !Array.isArray(b.bases)) bad('bosses');
    for (const k in state.bosses.beaten) num(state.bosses.beaten[k], 'bosses.beaten');
    for (const k in state.bosses.conquered) num(state.bosses.conquered[k], 'bosses.conquered');
    for (const base of state.bosses.bases) {
      if (!isObj(base) || !Array.isArray(base.pos) || base.pos.length !== 2) bad('bosses.bases');
      num(base.cell, 'bosses.bases.cell');
      num(base.pref, 'bosses.bases.pref');
      num(base.ammo, 'bosses.bases.ammo');
    }
  }
  return state;
}

// 6 -> 7 (09b): ears spent on supplies today.
MIGRATIONS[6] = (old) => ({ ...old, colony: { supplyBought: 0, ...(old.colony as Record<string, unknown>) } });

// 7 -> 8 (W1): the loadout — the weapon in the hands becomes the first long slot (a pistol: the side slot).
MIGRATIONS[7] = (old) => {
  const player = { ...(old.player as Record<string, unknown>) };
  if (!player.loadout) {
    const w = (player.weapon ?? {}) as { id?: string; mag?: number; zeroIdx?: number; zoom?: number };
    const item = { id: typeof w.id === 'string' ? w.id : BALANCE.player.startWeapon, mag: w.mag ?? 0, zeroIdx: w.zeroIdx ?? 0, zoom: w.zoom ?? BALANCE.player.startZoom };
    const loadout = defaultLoadout(item.id, item.mag, item.zoom);
    loadout.slots[0] = item;
    player.loadout = loadout;
  }
  return { ...old, player };
};

// 8 -> 9 (P1): infectious diseases and engineering (S5a / S5b) are no longer one or the other. A save
// that took one side had the other and its route (the vaccine behind engineering) locked for good: only
// what the techs taken still lock stays locked.
MIGRATIONS[8] = (old) => {
  const research = { ...(old.research as Record<string, unknown>) };
  const done = Array.isArray(research.done) ? (research.done as string[]) : [];
  if (Array.isArray(research.locked)) research.locked = (research.locked as string[]).filter((id) => done.some((d) => locksOf(d, done).includes(id)));
  return { ...old, research };
};

// 9 -> 10 (C1): companions (`Survivor.party`, location `party`, `Bullet.companion`). Nobody is out
// with the player in an older save: nothing to convert.
MIGRATIONS[9] = (old) => ({ ...old });

// 10 -> 11 (E1): an expedition has a purpose. Every party out in an older save went scavenging.
MIGRATIONS[10] = (old) => {
  const world = { ...(old.world as Record<string, unknown>) };
  if (Array.isArray(world.expeditions)) world.expeditions = (world.expeditions as Record<string, unknown>[]).map((e) => ({ purpose: 'scavenge', ...e }));
  return { ...old, world };
};

// 11 -> 12 (G1): outposts run themselves. An older outpost starts with no facilities, nothing in its
// stores but the ammunition it had (`ammo`), the default split of roles, and nothing under way. Its
// people get their roles on the next morning; nobody is on the road between two places yet.
MIGRATIONS[11] = (old) => {
  const world = { ...(old.world as Record<string, unknown>) };
  if (Array.isArray(world.outposts)) {
    world.outposts = (world.outposts as Record<string, unknown>[]).map((o) => ({
      stock: {}, roles: { ...OUTPOST.defaultRoles }, facilities: {}, building: null, priority: [], hungryDays: 0, threat: 0, held: null, ...o,
    }));
  }
  return { ...old, world };
};

// 15 -> 16 (P2): the base's clearing shrank from 120 m to 60 m. A base founded before keeps its
// 120 m (`world.homeFlat`): its area is generated as it was, so nothing built there ends up among
// trees or on a slope. No tree has been felled and no ground levelled (`build.felled`, `Structure.pad` are optional).
MIGRATIONS[15] = (old) => {
  const world = old.world as { homeCell?: number | null; homeFlat?: number } | undefined;
  if (!world || world.homeFlat !== undefined || world.homeCell === null || world.homeCell === undefined) return { ...old };
  return { ...old, world: { ...world, homeFlat: TACTICAL.homeLegacy.flat } };
};

export function migrate(raw: Record<string, unknown>): GameState {
  let data = raw;
  let version = typeof data.version === 'number' ? data.version : NaN;
  if (!Number.isInteger(version) || version < 1) throw new SaveError('Save data has no valid version');
  if (version > STATE_VERSION) throw new SaveError(`Save version ${version} is newer than this build (${STATE_VERSION})`);
  while (version < STATE_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) throw new SaveError(`No migration from save version ${version}`);
    data = step(data);
    version += 1;
    data.version = version;
  }
  return validate(data as unknown as GameState);
}

export function deserialize(json: string): GameState {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new SaveError('Save data is not valid JSON');
  }
  if (typeof raw !== 'object' || raw === null) throw new SaveError('Save data is not an object');
  return migrate(raw as Record<string, unknown>);
}

export async function saveGame(store: SaveStore, slot: SlotId, state: GameState, savedAt: number): Promise<SaveMeta> {
  const meta: SaveMeta = {
    slot,
    version: state.version,
    savedAt,
    day: state.time.day,
    minute: state.time.minute,
    difficulty: state.difficulty,
  };
  if (state.mp) meta.names = mpNames(state);
  // Serialise synchronously (a consistent snapshot between ticks), then write asynchronously.
  const json = serialize(state);
  await store.put({ meta, json });
  return meta;
}

export async function loadGame(store: SaveStore, slot: SlotId): Promise<GameState | null> {
  const record = await store.get(slot);
  return record ? deserialize(record.json) : null;
}

/** MP4: everyone in a multiplayer game, the host first, then the others (seated or waiting to come back). */
export function mpNames(state: GameState): string[] {
  const out = [state.player.name ?? ''];
  for (const k in state.players ?? {}) out.push(state.players![k]!.name ?? '');
  for (const p of state.mp?.resting ?? []) out.push(p.name ?? '');
  return out.filter((n) => n);
}

/** Newest first. */
export async function listSaves(store: SaveStore): Promise<SaveMeta[]> {
  return (await store.list()).sort((a, b) => b.savedAt - a.savedAt);
}

/** In-memory store for tests and as a fallback when IndexedDB is unavailable. */
export class MemorySaveStore implements SaveStore {
  private records = new Map<SlotId, SaveRecord>();
  async put(record: SaveRecord): Promise<void> {
    this.records.set(record.meta.slot, record);
  }
  async get(slot: SlotId): Promise<SaveRecord | undefined> {
    return this.records.get(slot);
  }
  async list(): Promise<SaveMeta[]> {
    return [...this.records.values()].map((r) => r.meta);
  }
  async delete(slot: SlotId): Promise<void> {
    this.records.delete(slot);
  }
}

// ---------------------------------------------------------------------------------------------
// IndexedDB part
// ---------------------------------------------------------------------------------------------

const DB_NAME = 'zombie-sniper-survival';
/** MP4: the multiplayer save lives in a database of its own (the single-player saves never list it). */
const MP_DB_NAME = 'zombie-sniper-survival-mp';
const DB_VERSION = 1;
const STORE = 'saves';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

export class IndexedDbSaveStore implements SaveStore {
  private db: Promise<IDBDatabase> | null = null;
  private readonly name: string;

  constructor(name = DB_NAME) {
    this.name = name;
  }

  private open(): Promise<IDBDatabase> {
    if (!this.db) {
      this.db = new Promise((resolve, reject) => {
        const req = indexedDB.open(this.name, DB_VERSION);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'meta.slot' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error('Cannot open IndexedDB'));
      });
      this.db.catch(() => (this.db = null));
    }
    return this.db;
  }

  private async tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.open();
    const tx = db.transaction(STORE, mode);
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    });
    const result = await request(run(tx.objectStore(STORE)));
    await done;
    return result;
  }

  async put(record: SaveRecord): Promise<void> {
    await this.tx('readwrite', (s) => s.put(record));
  }
  async get(slot: SlotId): Promise<SaveRecord | undefined> {
    return this.tx('readonly', (s) => s.get(slot) as IDBRequest<SaveRecord | undefined>);
  }
  async list(): Promise<SaveMeta[]> {
    const all = await this.tx('readonly', (s) => s.getAll() as IDBRequest<SaveRecord[]>);
    return all.map((r) => r.meta);
  }
  async delete(slot: SlotId): Promise<void> {
    await this.tx('readwrite', (s) => s.delete(slot));
  }
}

/** IndexedDB when available (browser), otherwise a volatile in-memory store. */
export function createDefaultSaveStore(): SaveStore {
  return typeof indexedDB !== 'undefined' ? new IndexedDbSaveStore() : new MemorySaveStore();
}

/** MP4: the host's multiplayer save (a store of its own, slot MP_SLOT). */
export function createMpSaveStore(): SaveStore {
  return typeof indexedDB !== 'undefined' ? new IndexedDbSaveStore(MP_DB_NAME) : new MemorySaveStore();
}

// 12 -> 13 (N1): beds and the partner. A game under way does not get a partner out of nowhere, and
// nobody is asleep: nothing to convert (`Survivor.partner`, `GameState.sleep`, `MpState.beds` are optional).
MIGRATIONS[12] = (old) => ({ ...old });

// 13 -> 14 (V1): the jeep and the people under protection. A game under way gets the jeep beside
// its headquarters (the area gives it its place) with the fuel of a new game; nobody is under
// protection yet (`ColonyState.rescued` is optional).
MIGRATIONS[13] = (old) => {
  const world = old.world as { homeCell?: number | null; jeep?: unknown } | undefined;
  if (!world || world.jeep !== undefined || world.homeCell === null || world.homeCell === undefined) return { ...old };
  return { ...old, world: { ...world, jeep: { cell: world.homeCell, pos: null, fuel: JEEP.startFuel } } };
};

// 14 -> 15 (B1): the prefecture bosses. In an older game every boss is alive and no prefecture is
// conquered; the bosses themselves are runtime (TacticalState.bosses) and come back asleep in their dens.
MIGRATIONS[14] = (old) => (old.bosses !== undefined ? { ...old } : { ...old, bosses: { beaten: {}, conquered: {}, bases: [] } });
