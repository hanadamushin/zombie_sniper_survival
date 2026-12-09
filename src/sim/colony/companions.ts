// C1: the colony's side of companions — who may go, what they take along, what they cost, what
// they bring back. Their walking and fighting is tactical/companions.ts.
//
//   join       at the base, a fit survivor who is at home (not injured / infected), up to
//              COMPANION.max in the whole party; MP: the host only. They draw rounds and a day's
//              food from the stores and leave their job (location `party`; the job is kept).
//   release    at the base: the pack goes into the stores, the rack gun back on the rack, and they
//              take up their job again.
//   wages      COMPANION.wageMul times the wage while out (farmers too: they are not farming).
//   meals      from the stores in the home cell, else from their pack, else from the player's.
//   resupply   B tops them up as well (base, outpost, cache, the stash's supply point).
//   death      killSurvivor (morale of everyone, memorial) — the pack stays with the body (pack.ts).

import type { EntityId, GameState, ResourceId, Survivor } from '../../core/types.ts';
import { COMPANION, COMPANION_ISSUED } from '../../data/companions.ts';
import { DEFENDER_WEAPONS } from '../../data/buildings.ts';
import { LOADOUT, WEAPONS } from '../../data/weapons.ts';
import { techUnlocked } from '../build/structures.ts';
import { getMod } from '../research/modifiers.ts';
import type { SimContext } from '../system.ts';
import { mapOf } from '../tactical/area.ts';
import { companionGun, companionsOf, takeSearched, usesRounds } from '../tactical/companions.ts';
import { dropItem } from '../tactical/loadout.ts';
import { weaponOf } from '../tactical/weapon.ts';
import { outpostAt } from '../world/outposts.ts';
import { mealPerDay } from './jobs.ts';
import { killSurvivor, playerAtHome } from './morale.ts';
import { roundsHeld } from './pack.ts';
import { ctxNow, itemsParam, logEntry, moveEars, moveStock, type ColonyCtx } from './stock.ts';
import { arrivalPos } from './survivors.ts';

const C = COMPANION;

export { companionsOf };

/** Is this survivor out with the player? */
/** T1: rounds a companion carries at most (COMPANION.maxAmmo and the research `companion.ammo`, W15). */
export function companionAmmoMax(state: GameState): number {
  return Math.round(getMod(state, 'companion.ammo', C.maxAmmo));
}

export function isCompanion(s: Survivor): boolean {
  return s.location.kind === 'party' && s.party !== undefined && s.status !== 'dead';
}

/** The issued weapons the colony can hand out now (best first; melee always). */
export function issuedWeapons(state: GameState): string[] {
  return COMPANION_ISSUED.filter((id) => techUnlocked(state, DEFENDER_WEAPONS.find((w) => w.id === id)?.tech));
}

/** Is the companion in the home cell (their pack can go into the stores, they eat from them)? */
function inHomeCell(state: GameState, s: Survivor): boolean {
  return state.world.homeCell !== null && s.party?.cell === state.world.homeCell && !state.world.travel;
}

/** Why `s` cannot join now (null: they can). */
export function cannotJoin(state: GameState, s: Survivor | undefined, pid?: number): string | null {
  if (pid !== undefined) return 'hostOnly';
  if (!s) return 'unknownSurvivor';
  if (s.location.kind === 'party') return 'already';
  if (s.location.kind !== 'home') return 'outNow';
  if (s.status !== 'ok') return 'notFit';
  if (!playerAtHome(state)) return 'notHome';
  if (companionsOf(state).length >= C.max) return 'partyFull';
  return null;
}

/** Load the gun from the carried rounds (arrows: always full). */
function loadGun(c: ColonyCtx, s: Survivor): void {
  const cp = s.party!;
  const g = companionGun(cp);
  if (!g) {
    cp.mag = 0;
    return;
  }
  const def = weaponOf(c.state, g);
  if (!usesRounds(cp)) {
    cp.mag = def.magSize;
    return;
  }
  const n = Math.min(def.magSize - cp.mag, Math.floor(cp.ammo / def.ammoPerShot + 1e-9));
  if (n <= 0) return;
  cp.mag += n;
  cp.ammo = Math.max(0, Math.round((cp.ammo - n * def.ammoPerShot) * 1000) / 1000);
}

/** Take rounds from the stores up to `want` carried (home cell only). */
function drawRounds(c: ColonyCtx, s: Survivor, want: number): number {
  const cp = s.party!;
  if (!usesRounds(cp)) return 0;
  const got = Math.floor(moveStock(c, 'ammo', -Math.max(0, Math.min(want - roundsHeld(s), Math.floor(c.state.colony.stock.ammo)))));
  cp.ammo += got;
  loadGun(c, s);
  return got;
}

/** Pack food for COMPANION.packFoodDays from the stores. */
function packFood(c: ColonyCtx, s: Survivor): void {
  const cp = s.party!;
  const want = mealPerDay(s) * C.packFoodDays - (cp.carry.food ?? 0);
  if (want <= 0) return;
  const got = moveStock(c, 'food', -want);
  if (got > 0) cp.carry.food = Math.round(((cp.carry.food ?? 0) + got) * 100) / 100;
}

export function join(c: ColonyCtx, id: EntityId, pid?: number): string | null {
  const { state } = c;
  const s = state.colony.survivors.find((x) => x.id === id);
  const why = cannotJoin(state, s, pid);
  if (why || !s) return why;
  const used = new Set(companionsOf(state).map((x) => x.party!.slot));
  let slot = 0;
  while (used.has(slot)) slot++;
  const issued = issuedWeapons(state)[0] ?? 'melee';
  s.location = { kind: 'party' };
  s.task = null;
  s.party = { order: 'follow', hold: false, cell: -1, pos: [s.pos[0], 0, s.pos[1]], yaw: 0, goal: null, issued, gun: null, mag: 0, ammo: 0, carry: {}, slot };
  drawRounds(c, s, C.joinAmmo);
  packFood(c, s);
  logEntry(c, 'people', 'log.companionJoined', { name: s.name, gun: companionGun(s.party) ?? 'melee' });
  c.emit({ type: 'companionChanged', survivor: s.id, on: true });
  return null;
}

/** Hand in the pack: ears are income, everything else goes into the stores (`keep`: food and rounds stay). */
function handIn(c: ColonyCtx, s: Survivor, keep: boolean): void {
  const cp = s.party!;
  const items: Partial<Record<ResourceId, number>> = {};
  let ears = 0;
  for (const res of Object.keys(cp.carry) as ResourceId[]) {
    const n = cp.carry[res] ?? 0;
    if (n <= 0 || (keep && res === 'food')) continue;
    if (res === 'ears') {
      ears = moveEars(c, 'income', n);
    } else {
      moveStock(c, res as Exclude<ResourceId, 'ears'>, n);
      items[res] = n;
    }
    delete cp.carry[res];
  }
  if (ears > 0 || Object.keys(items).length > 0) logEntry(c, 'economy', 'log.companionDeposited', { name: s.name, ears, items: itemsParam(items) });
}

/** Send a companion home: the pack goes into the stores, the gun back on the rack, back to their job. */
export function release(c: ColonyCtx, id: EntityId, pid?: number, force = false): string | null {
  const { state } = c;
  if (pid !== undefined) return 'hostOnly';
  const s = state.colony.survivors.find((x) => x.id === id);
  if (!s || !isCompanion(s)) return 'unknownSurvivor';
  if (!force && !playerAtHome(state)) return 'notHome';
  const cp = s.party!;
  const home = state.world.homeCell !== null && cp.cell === state.world.homeCell;
  handIn(c, s, false);
  const rounds = Math.floor(roundsHeld(s) + 1e-9);
  if (rounds > 0) moveStock(c, 'ammo', rounds);
  if (cp.gun) {
    const rack = (state.colony.rack ??= []);
    if (rack.length < LOADOUT.rackSize) rack.push({ ...cp.gun, mag: 0 });
    else if (home && state.tactical) dropItem(state, cp.gun, cp.pos);
  }
  s.location = { kind: 'home' };
  s.pos = home && force !== true ? [cp.pos[0], cp.pos[2]] : arrivalPos(state);
  s.task = null;
  delete s.party;
  logEntry(c, 'people', force ? 'log.companionCarried' : 'log.companionHome', { name: s.name, job: s.job });
  c.emit({ type: 'companionChanged', survivor: s.id, on: false });
  return null;
}

/** Arm a companion at the base: an issued weapon, or a gun from the rack (the old one goes back). */
export function arm(c: ColonyCtx, id: EntityId, issued?: string, rackIndex?: number, pid?: number): string | null {
  const { state } = c;
  if (pid !== undefined) return 'hostOnly';
  const s = state.colony.survivors.find((x) => x.id === id);
  if (!s || !isCompanion(s)) return 'unknownSurvivor';
  if (!playerAtHome(state)) return 'notHome';
  const cp = s.party!;
  const rack = (state.colony.rack ??= []);
  // Whatever was in the gun goes back to the stores first (rounds stay with them as carried rounds).
  const g = companionGun(cp);
  if (g && usesRounds(cp)) cp.ammo += cp.mag * (WEAPONS[g]?.ammoPerShot ?? 1);
  cp.mag = 0;
  if (rackIndex !== undefined) {
    const item = rack[rackIndex];
    if (!item) return 'unknownWeapon';
    rack.splice(rackIndex, 1);
    if (cp.gun) rack.push({ ...cp.gun, mag: 0 });
    cp.gun = { ...item, mag: 0 };
  } else {
    if (!issued || !issuedWeapons(state).includes(issued)) return 'locked';
    if (cp.gun) {
      if (rack.length >= LOADOUT.rackSize) return 'rackFull';
      rack.push({ ...cp.gun, mag: 0 });
    }
    cp.gun = null;
    cp.issued = issued;
  }
  // A gun without rounds of its own kind: hand the rounds in (bows and blades carry none).
  if (!usesRounds(cp) && cp.ammo > 0) {
    moveStock(c, 'ammo', Math.floor(cp.ammo));
    cp.ammo = 0;
  }
  drawRounds(c, s, C.joinAmmo);
  loadGun(c, s);
  logEntry(c, 'people', 'log.companionArmed', { name: s.name, gun: companionGun(cp) ?? 'melee' });
  return null;
}

/**
 * B (resupply) also tops the companions up, from the same place the player draws on: the stores
 * at the base, an outpost's ammunition elsewhere. Returns the rounds handed out.
 */
export function resupplyCompanions(c: ColonyCtx): number {
  const { state } = c;
  const here = companionsOf(state).filter((s) => s.party!.cell === state.player.cell && usesRounds(s.party!));
  if (here.length === 0 && !playerAtHome(state)) return 0;
  let total = 0;
  if (playerAtHome(state)) {
    for (const s of companionsOf(state)) {
      if (!inHomeCell(state, s)) continue;
      total += drawRounds(c, s, companionAmmoMax(state));
      packFood(c, s);
    }
    return total;
  }
  const o = outpostAt(state, state.player.cell);
  if (!o) return 0;
  for (const s of here) {
    const cp = s.party!;
    const room = Math.floor(companionAmmoMax(state) - roundsHeld(s));
    const got = Math.max(0, Math.min(room, Math.floor(o.ammo)));
    if (got <= 0) continue;
    o.ammo -= got;
    cp.ammo += got;
    total += got;
    loadGun(c, s);
  }
  return total;
}

/** Every colony minute: companions in the home cell hand in what they picked up (ears, finds). */
export function depositCompanions(c: ColonyCtx): void {
  for (const s of companionsOf(c.state)) if (inHomeCell(c.state, s) && Object.keys(s.party!.carry).some((r) => r !== 'food')) handIn(c, s, true);
}

/**
 * A meal for a companion: from the stores in the home cell, else from their pack, else from the
 * player's. Returns whether they ate.
 */
export function companionMeal(c: ColonyCtx, s: Survivor, need: number): boolean {
  const { state } = c;
  const cp = s.party!;
  if (inHomeCell(state, s) && state.colony.stock.food >= need - 1e-9) {
    moveStock(c, 'food', -need);
    return true;
  }
  const pack = cp.carry.food ?? 0;
  const inv = state.player.cell === cp.cell ? (state.player.inv.food ?? 0) : 0;
  if (pack + inv < need - 1e-9) return false;
  const fromPack = Math.min(pack, need);
  cp.carry.food = Math.round((pack - fromPack) * 1000) / 1000;
  if (cp.carry.food <= 0) delete cp.carry.food;
  const rest = need - fromPack;
  if (rest > 0) state.player.inv.food = Math.round((inv - rest) * 1000) / 1000;
  return true;
}

/**
 * The player woke up at the base three days later (single-player death): the companions who
 * lived made their own way home and are back at their jobs.
 */
export function companionsHome(c: ColonyCtx): void {
  for (const s of companionsOf(c.state)) release(c, s.id, undefined, true);
}

/**
 * Every step (colony system): companions bitten to death are buried (their pack stays: pack.ts);
 * the searches they finished (tactical/companions.ts) are rolled here.
 */
export function companionStep(state: GameState, ctx: SimContext, search: (c: ColonyCtx, s: Survivor, spot: EntityId) => void): void {
  for (const s of companionsOf(state)) if (s.hp <= 0) killSurvivor(ctxNow(state, ctx.grid, ctx.emit), s, 'bitten');
  const done = takeSearched(state);
  if (done.length === 0) return;
  const c = ctxNow(state, ctx.grid, ctx.emit);
  for (const d of done) {
    const s = state.colony.survivors.find((x) => x.id === d.survivor);
    if (s && isCompanion(s) && mapOf(state)) search(c, s, d.spot);
  }
}
