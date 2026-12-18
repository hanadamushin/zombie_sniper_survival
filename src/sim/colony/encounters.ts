// Where the player and the colony meet on the tactical map: people hiding at search points
// (E to talk -> candidates), searching a building, handing in ears at home, taking ammunition.

import { isStation, outpostAt, resupplyAtOutpost, resupplyFromCache } from '../world/outposts.ts';
import { resupplyAtRevival, revivalAt } from '../world/conquest.ts';
import { randRange, stream } from '../../core/rng.ts';
import type { EntityId, GameState, ResourceId, StaticGrid, Survivor, TacticalState } from '../../core/types.ts';
import { BALANCE } from '../../data/balance.ts';
import { COLONY } from '../../data/colony.ts';
import { lootYield } from './loot.ts';
import type { SimContext } from '../system.ts';
import { playerAtHome } from './morale.ts';
import { ctxNow, itemsParam, logEntry, moveEars, moveStock, playerAmmoMax, withActor, type ColonyCtx } from './stock.ts';
import { proposeBoat } from '../world/proposals.ts';
import { addCandidates, hideoutGroup } from './survivors.ts';
import { addRescued, rescueRoom } from './rescue.ts';
import { jeepCan, jeepInReach, useJeep } from '../world/jeep.ts';
import { bedInReach, useBed } from './rest.ts';
import { partnerInReach } from './partner.ts';
import { applyKeys, mapOf } from '../tactical/area.ts';
import { feetAt, heightAt, isWalkable } from '../tactical/collision.ts';
import { dropItem, foundWeapon, freshItem, pickupInReach, takePickup, weaponAtSpot } from '../tactical/loadout.ts';
import { sendToSearch } from '../tactical/companions.ts';
import { GROUND, type TacticalMap } from '../../gen/index.ts';
import { clueInReach, dockInReach, eliteHideouts, eliteReachable, meetElite, openVault, readClue, stashInReach, takeBoat, takeFromStash } from '../world/stash.ts';

const N = COLONY.encounter;

/**
 * The first contact of a new game (07b): one person is always hiding within COLONY.encounter.firstRing
 * of the home base — at a search point in that ring if there is one, otherwise camping in the open.
 * Their smoke (render/tactical/signals.ts) is what tells the player that somebody is out there.
 */
/** 07d: people hide on the ground floor only (they are drawn and met at ground level). */
function onGround(map: TacticalMap, s: { id: number; pos: [number, number]; y?: number }): boolean {
  if (s.y === undefined) return true;
  // 09b: the ground storey of its building (on a slope the floor is more than a metre over the low side's ground).
  const bd = map.buildings[map.lootSpots[s.id]?.building ?? -1];
  return s.y - (bd ? bd.base : heightAt(map, s.pos[0], s.pos[1])) < 1;
}

/**
 * P2: feet height of a person in hiding: their own height (an elite on an upper floor), the floor at
 * the search point they hide at (inside a building: its floor, whatever its height above the ground),
 * otherwise where someone at that place stands. Drawn (render/tactical/survivors.ts) and signalled from there.
 */
export function hideoutFeet(t: TacticalState, map: TacticalMap, h: NonNullable<TacticalState['hideouts']>[number]): number {
  if (h.y !== undefined) return h.y;
  const spot = h.spot >= 0 ? t.lootSpots.find((s) => s.id === h.spot) : undefined;
  return spot?.y ?? feetAt(map, h.pos[0], h.pos[1]);
}

function firstContact(state: GameState): void {
  const t = state.tactical!;
  const map = mapOf(state);
  if (!map || t.cell !== state.world.homeCell || state.flags.firstContact) return;
  state.flags.firstContact = true;
  // Only a colony that has nobody and knows nobody needs the help (old saves included).
  // N1: the partner does not count (she is there from the start).
  if (state.colony.survivors.some((s) => !s.partner) || state.colony.candidates.length > 0) return;
  const rng = stream(state, 'colony.hideout');
  const home = map.spawn.home;
  const inRing = (x: number, z: number): boolean => {
    const d = Math.hypot(x - home[0], z - home[1]);
    return d >= N.firstRing[0] && d <= N.firstRing[1];
  };
  const spots = t.lootSpots.filter((s) => !s.taken && inRing(s.pos[0], s.pos[1]) && onGround(map, s));
  if (spots.length > 0) {
    const spot = spots[Math.floor(randRange(rng, 0, spots.length))]!;
    t.hideouts!.push({ spot: spot.id, pos: [spot.pos[0], spot.pos[1]], met: false, sure: true });
    return;
  }
  for (let i = 0; i < 200; i++) {
    const a = randRange(rng, 0, Math.PI * 2);
    const d = randRange(rng, N.firstRing[0], N.firstRing[1]);
    const x = home[0] + Math.cos(a) * d;
    const z = home[1] + Math.sin(a) * d;
    const tx = Math.floor(x / map.tile);
    const ty = Math.floor(z / map.tile);
    if (x < 12 || z < 12 || x > map.size - 12 || z > map.size - 12 || !isWalkable(map, tx, ty)) continue;
    const g = map.ground[ty * map.tiles + tx];
    if (g === GROUND.road || g === GROUND.track || g === GROUND.field) continue;
    t.hideouts!.push({ spot: -1, pos: [x, z], met: false, sure: true });
    return;
  }
}

/** Decide once per visit which search points of the area hide people (from the cell's H). */
export function ensureHideouts(state: GameState): void {
  const t = state.tactical;
  if (!t || t.hideouts || state.flags.range) return;
  t.hideouts = [];
  firstContact(state);
  const key = String(t.cell);
  const last = state.colony.metCells[key];
  if (last !== undefined && state.time.day - last < N.cooldownDays) return;
  const h = Math.max(0, state.world.cells.H[t.cell] ?? 0);
  const map = mapOf(state);
  const free = t.lootSpots.filter((s) => !s.taken && !t.hideouts!.some((o) => o.spot === s.id) && (!map || onGround(map, s)));
  const want = Math.min(N.maxPerArea - t.hideouts.length, Math.round(Math.log10(1 + h)), free.length);
  if (want <= 0) return;
  const rng = stream(state, 'colony.hideout');
  for (let i = 0; i < want && free.length > 0; i++) {
    const spot = free.splice(Math.floor(randRange(rng, 0, free.length)), 1)[0]!;
    t.hideouts.push({ spot: spot.id, pos: [spot.pos[0], spot.pos[1]], met: false });
  }
  state.colony.metCells[key] = state.time.day;
}

export interface Interaction {
  /** O1: `read` a clue at a landmark, `boat` across to Hashima and back. W1: `weapon` pick up a weapon from the ground. */
  /** N1: `bed` sleep until the morning, `partner` talk to the partner (and name her). */
  /** V1: `jeep` get into the jeep (the strategic map opens), or let the rescued off it at the base. */
  kind: 'talk' | 'search' | 'read' | 'boat' | 'weapon' | 'remains' | 'bed' | 'partner' | 'jeep';
  /** Search point id; -1 when talking to someone camping in the open. */
  spot: number;
  dist: number;
  /** Index into tactical.hideouts for 'talk'. */
  hide?: number;
  /** Index into tactical.pickups for 'weapon', into tactical.remains for 'remains' (MP2). */
  pick?: number;
}

/** What E would do where the player stands: talk to someone hiding, or search a building. */
export function interactionAt(state: GameState): Interaction | null {
  const t = state.tactical;
  if (!t) return null;
  const [px, , pz] = state.player.pos;
  let best: Interaction | null = null;
  const hideouts = t.hideouts ?? [];
  for (const s of t.lootSpots) {
    const hide = hideouts.findIndex((h) => h.spot === s.id && !h.met);
    if (s.taken && hide < 0) continue;
    const dist = Math.hypot(s.pos[0] - px, s.pos[1] - pz);
    // 07d: inside a building only the shelves of the floor the player is on.
    if (s.y !== undefined && Math.abs(s.y - state.player.pos[1]) > 1.4) continue;
    if (dist <= N.reach && (!best || dist < best.dist)) best = hide >= 0 ? { kind: 'talk', spot: s.id, dist, hide } : { kind: 'search', spot: s.id, dist };
  }
  let elitesOpen: boolean | null = null;
  hideouts.forEach((h, hide) => {
    if (h.met || h.spot >= 0) return;
    // O1: the elites hide behind the locked doors until the safe's key has opened them.
    if (h.elite !== undefined && !(elitesOpen ??= eliteReachable(state))) return;
    if (h.y !== undefined && Math.abs(h.y - state.player.pos[1]) > 1.6) return;
    const dist = Math.hypot(h.pos[0] - px, h.pos[1] - pz);
    // An elite within reach is talked to before the shelves of their room are searched.
    if (dist <= N.reach && (!best || dist < best.dist || (h.elite !== undefined && best.kind === 'search'))) best = { kind: 'talk', spot: -1, dist, hide };
  });
  // W1: a weapon on the ground goes before a shelf at the same distance.
  const gun = pickupInReach(state);
  if (gun && (!best || gun.dist <= (best as Interaction).dist + 0.5)) best = { kind: 'weapon', spot: -1, dist: gun.dist, pick: gun.index };
  // MP2: a fallen player's pack goes before everything else at the same distance.
  const pack = remainsInReach(state);
  if (pack && (!best || pack.dist <= (best as Interaction).dist + 0.5)) best = { kind: 'remains', spot: -1, dist: pack.dist, pick: pack.index };
  // N1: the partner waiting for her name goes before a shelf at the same distance.
  const mate = partnerInReach(state);
  if (mate && (!best || mate.dist <= (best as Interaction).dist + 0.5)) best = { kind: 'partner', spot: -1, dist: mate.dist };
  // N1: a bed, when nothing nearer (the headquarters' bedroom has nothing else to do in it).
  const bed = bedInReach(state);
  if (bed && (!best || bed.dist < (best as Interaction).dist)) best = { kind: 'bed', spot: -1, dist: bed.dist };
  // V1: the jeep, when nothing is nearer than its body.
  const jeep = jeepInReach(state, mapOf(state));
  if (jeep && (!best || jeep.dist < (best as Interaction).dist)) best = { kind: 'jeep', spot: -1, dist: jeep.dist };
  // O1: a clue board, or the boat at a landing, when nothing nearer.
  const found = best as Interaction | null;
  if (!found) {
    const clue = clueInReach(state);
    if (clue) return { kind: 'read', spot: -1, dist: Math.hypot(clue.pos[0] - px, clue.pos[2] - pz) };
    if (dockInReach(state)) return { kind: 'boat', spot: -1, dist: 0 };
  }
  return found;
}

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

/**
 * Nearest person still hiding in this area (HUD hint): distance, bearing relative to the view
 * (`turn`, for the arrow) and the compass direction they are in (07b).
 */
export function nearestHideout(state: GameState): { dist: number; turn: number; dir: (typeof COMPASS)[number] } | null {
  const p = state.player;
  let best: { dist: number; turn: number; dir: (typeof COMPASS)[number] } | null = null;
  for (const h of state.tactical?.hideouts ?? []) {
    if (h.met) continue;
    const dx = h.pos[0] - p.pos[0];
    const dz = h.pos[1] - p.pos[2];
    const dist = Math.hypot(dx, dz);
    if (dist > N.senseDist || (best && dist >= best.dist)) continue;
    // Bearing: 0 = north (-z), clockwise; eight sectors.
    const bearing = (Math.atan2(dx, -dz) + Math.PI * 2) % (Math.PI * 2);
    best = { dist, turn: Math.atan2(-dx, -dz) - p.yaw, dir: COMPASS[Math.round(bearing / (Math.PI / 4)) % 8]! };
  }
  return best;
}

function integerShare(amount: number, roll: number): number {
  return Math.floor(amount) + (roll < amount - Math.floor(amount) ? 1 : 0);
}

function interact(c: ColonyCtx, grid: StaticGrid | null): void {
  const { state } = c;
  const t = state.tactical;
  const at = interactionAt(state);
  if (!t || !at) return;
  if (at.kind === 'read') {
    const clue = clueInReach(state);
    if (clue) readClue(c, clue);
    return;
  }
  if (at.kind === 'remains') {
    lootRemains(c, at.pick!);
    return;
  }
  if (at.kind === 'bed') {
    const bed = bedInReach(state);
    const why = bed ? useBed(state, c, bed) : 'bedNone';
    if (why) c.emit({ type: 'commandRejected', command: 'interact', reason: why });
    return;
  }
  if (at.kind === 'partner') {
    const mate = partnerInReach(state);
    if (mate) c.emit({ type: 'partnerTalk', id: mate.s.id, naming: state.flags.partnerNamed !== true });
    return;
  }
  if (at.kind === 'jeep') {
    useJeep(c);
    return;
  }
  if (at.kind === 'weapon') {
    const before = state.tactical?.pickups?.[at.pick!]?.item.id;
    takePickup(state, c.emit, at.pick!);
    if (before) logEntry(c, 'search', 'log.weaponTaken', { gun: before });
    return;
  }
  if (at.kind === 'boat') {
    // MP3: the party takes the boat together: E asks everyone first.
    const why = state.mp ? proposeBoat(state, c) : takeBoat(c);
    if (why) c.emit({ type: 'commandRejected', command: 'interact', reason: why });
    return;
  }
  if (at.kind === 'talk') {
    const hide = t.hideouts![at.hide!]!;
    hide.met = true;
    if (hide.elite !== undefined) {
      meetElite(c, hide.elite);
      return;
    }
    // The first contact is there whatever the cell's numbers say.
    const H = state.world.cells.H;
    if (hide.sure && (H[t.cell] ?? 0) < 1) H[t.cell] = 1;
    // V1: far from the base and the outposts nobody can be told to come and wait at the gate: they
    // come under the player's protection and have to be driven home (colony/rescue.ts).
    if (!isStation(state, t.cell)) {
      if (rescueRoom(state) <= 0) {
        hide.met = false; // no more can be looked after now: they stay hidden
        logEntry(c, 'people', 'log.rescueFull', {});
        c.emit({ type: 'commandRejected', command: 'interact', reason: 'rescueFull' });
        return;
      }
      const saved = addRescued(c, t.cell, hideoutGroup(state));
      if (saved.length > 0) logEntry(c, 'people', 'log.rescued', { names: saved.map((s) => s.name).join('、'), n: saved.length });
      else logEntry(c, 'people', 'log.metNobody', {});
      return;
    }
    const found = addCandidates(c, t.cell, hideoutGroup(state), 'player');
    if (found.length > 0) logEntry(c, 'people', 'log.met', { names: found.map((s) => s.name).join('、'), n: found.length });
    else logEntry(c, 'people', 'log.metNobody', {});
    return;
  }
  const spot = t.lootSpots.find((s) => s.id === at.spot)!;
  // Search the building: a handful of things into the pack, and the cell is that much poorer.
  const text = rollSpot(c, spot, state.player.inv, grid);
  logEntry(c, 'search', text ? 'log.searched' : 'log.searchedNothing', { items: text });
  c.emit({ type: 'spotSearched', spot: spot.id, items: text });
  // C1: the companions with the player take the other shelves nearby.
  sendToSearch(state, spot.id, [spot.pos[0], spot.y ?? state.player.pos[1], spot.pos[1]]);
  // W1: armories, police lockers, farmhouse cupboards may hold a weapon (data/weapons.ts WEAPON_FINDS).
  const searchMap = mapOf(state);
  const gun = searchMap ? weaponAtSpot(state, searchMap, spot) : null;
  if (gun) {
    const slot = foundWeapon(state, c.emit, searchMap, gun, spot);
    logEntry(c, 'search', slot === null ? 'log.weaponLeft' : 'log.weaponFound', { gun });
  }
  if (spot.key) {
    // 07d-2f: the commander's safe held the key: the armories and depots of this base open.
    const map = mapOf(state);
    if (map) applyKeys(state, map);
    logEntry(c, 'search', 'log.keyFound', {});
    openVault(c, spot); // O1: the hidden stash's safe also holds its ears
  }
}

/** Search a shelf: its finds go into `inv` (the player's pack or a companion's); the cell is that much poorer. Returns the finds (itemsParam). */
function rollSpot(c: ColonyCtx, spot: TacticalState['lootSpots'][number], inv: Partial<Record<ResourceId, number>>, grid: StaticGrid | null): string {
  const { state } = c;
  const t = state.tactical!;
  spot.taken = true;
  const land = grid?.cells[t.cell]?.land ?? 'rural';
  const rng = stream(state, 'colony.search');
  const cells = state.world.cells;
  const items: Partial<Record<ResourceId, number>> = {};
  // 07d: a shelf inside a building yields what its room holds.
  for (const [res, expected] of lootYield(spot.table ? { table: spot.table, land } : land, COLONY.search.points)) {
    const n = integerShare(expected * randRange(rng, COLONY.search.spread[0], COLONY.search.spread[1]), randRange(rng, 0, 1));
    if (n <= 0) continue;
    items[res] = n;
    inv[res] = (inv[res] ?? 0) + n;
  }
  cells.loot[t.cell] = Math.max(0, (cells.loot[t.cell] ?? 0) - 1 / BALANCE.world.lootSpots[land]);
  return itemsParam(items);
}

/** C1: a companion searched a shelf (tactical/companions.ts walked them there): the finds go into their pack; a weapon is left on the shelf for the player. */
export function companionSearch(c: ColonyCtx, s: Survivor, spotId: EntityId): void {
  const { state } = c;
  const t = state.tactical;
  const spot = t?.lootSpots.find((x) => x.id === spotId);
  if (!t || !spot || spot.taken || !s.party) return;
  const text = rollSpot(c, spot, s.party.carry, c.grid);
  logEntry(c, 'search', text ? 'log.companionSearched' : 'log.companionSearchedNothing', { name: s.name, items: text });
  const map = mapOf(state);
  const gun = map ? weaponAtSpot(state, map, spot) : null;
  if (gun && map) {
    const y = spot.y ?? s.party.pos[1];
    dropItem(state, freshItem(gun), [spot.pos[0], y, spot.pos[1]]);
    logEntry(c, 'search', 'log.companionWeapon', { name: s.name, gun });
  }
}

/** Every step: set up hideouts for a new area and react to E. */
export function updateEncounters(state: GameState, ctx: SimContext): void {
  if (!state.tactical) return;
  if (state.flags.range) {
    // W1: on the firing range E only takes a weapon from the table (nobody to talk to, nothing to search).
    const reach = ctx.input.interact && state.mode === 'tactical' ? pickupInReach(state) : null;
    if (reach) takePickup(state, ctx.emit, reach.index);
    return;
  }
  ensureHideouts(state);
  eliteHideouts(state);
  if (state.mode === 'tactical') interactStep(state, ctx);
}

/** E pressed by state.player this step (MP2: also run as each other player, whose view the host does not know). */
export function interactStep(state: GameState, ctx: SimContext): void {
  if (!state.tactical || state.flags.range || state.sleep) return;
  // MP3: what a player finds or meets is signed with their name in the colony's log.
  if (ctx.input.interact && state.player.aim.deadT <= 0) withActor(state.mp ? state.player.name : undefined, () => interact(ctxNow(state, ctx.grid, ctx.emit), ctx.grid));
}

/** MP2: the nearest fallen player's pack within reach of state.player (index into tactical.remains). */
export function remainsInReach(state: GameState): { index: number; dist: number } | null {
  const list = state.tactical?.remains;
  if (!list || list.length === 0) return null;
  const p = state.player.pos;
  let best: { index: number; dist: number } | null = null;
  list.forEach((r, index) => {
    if (Object.keys(r.inv).length === 0 || Math.abs(r.pos[1] - p[1]) > 2) return;
    const dist = Math.hypot(r.pos[0] - p[0], r.pos[2] - p[2]);
    if (dist <= N.reach && (!best || dist < best.dist)) best = { index, dist };
  });
  return best;
}

/** MP2: take what a fallen player carried (rounds up to the carry limit; the rest stays in the pack). */
export function lootRemains(c: ColonyCtx, index: number): void {
  const { state } = c;
  const r = state.tactical?.remains?.[index];
  if (!r) return;
  const p = state.player;
  const got: Partial<Record<ResourceId, number>> = {};
  for (const res of Object.keys(r.inv) as ResourceId[]) {
    const n = r.inv[res] ?? 0;
    const take = res === 'ammo' ? Math.max(0, Math.min(n, playerAmmoMax(state) - (p.inv.ammo ?? 0))) : n;
    if (take > 0) {
      p.inv[res] = (p.inv[res] ?? 0) + take;
      got[res] = take;
    }
    if (n - take > 0) r.inv[res] = n - take;
    else delete r.inv[res];
  }
  const text = itemsParam(got);
  logEntry(c, 'search', 'log.mpLooted', { name: r.name, items: text });
  c.emit({ type: 'remainsLooted', owner: r.name, items: text });
}

/** Back at the base: everything carried except ammunition goes into the stores (ears are income). */
export function depositCarried(c: ColonyCtx): void {
  const { state } = c;
  if (!playerAtHome(state) || state.player.aim.deadT > 0) return;
  const inv = state.player.inv;
  const ears = inv.ears ?? 0;
  if (ears > 0) {
    inv.ears = 0;
    moveEars(c, 'income', ears);
    c.emit({ type: 'earsDeposited', amount: ears });
  }
  const items: Partial<Record<ResourceId, number>> = {};
  // V1: while the jeep stands in another cell a can of fuel stays in the pack, to be walked out to it.
  const can = jeepCan(state);
  for (const res of Object.keys(inv) as ResourceId[]) {
    if (res === 'ears' || res === 'ammo') continue;
    const keep = res === 'fuel' ? Math.min(can, inv.fuel ?? 0) : 0;
    const n = (inv[res] ?? 0) - keep;
    if (n > 0) {
      moveStock(c, res, n);
      items[res] = n;
    }
    if (keep > 0) inv[res] = keep;
    else delete inv[res];
  }
  if (ears > 0 || Object.keys(items).length > 0) logEntry(c, 'economy', 'log.deposited', { ears, items: itemsParam(items) });
  const fill = Math.floor(Math.min(can - (inv.fuel ?? 0), state.colony.stock.fuel));
  if (fill >= 1) {
    moveStock(c, 'fuel', -fill);
    inv.fuel = (inv.fuel ?? 0) + fill;
    logEntry(c, 'economy', 'log.jeepCan', { n: fill });
  }
}

/** Handle `resupply`: stock ammunition -> the player, up to the carry limit. Home cell only (outposts: 06). */
export function resupply(c: ColonyCtx): string | null {
  const { state } = c;
  if (!playerAtHome(state)) {
    // 06: outposts hold their own ammunition; 07c: elsewhere, a cache within reach.
    if (outpostAt(state, state.player.cell)) return resupplyAtOutpost(c);
    // B1: a revival base keeps a store of rounds.
    if (revivalAt(state, state.player.cell)) return resupplyAtRevival(c);
    // O1: a hidden stash's supply point, when the player stands at it.
    if (stashInReach(state)) return takeFromStash(c);
    return resupplyFromCache(c, mapOf(state));
  }
  const inv = state.player.inv;
  const room = playerAmmoMax(state) - (inv.ammo ?? 0);
  if (room <= 0) return 'full';
  const got = Math.floor(Math.min(room, state.colony.stock.ammo));
  if (got <= 0) return 'noAmmo';
  moveStock(c, 'ammo', -got);
  inv.ammo = (inv.ammo ?? 0) + got;
  c.emit({ type: 'resupplied', ammo: got });
  return null;
}
