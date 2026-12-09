// Expeditions (spec §4.4): send a party to a cell, wait, roll who comes back, bring home loot, ears
// and sometimes people. E1: a party goes either scavenging or to sweep the cell (many more kills, few
// supplies, worse odds). Nothing of it is drawn — the result is told in the log.

import { chance, randInt, randRange, stream } from '../../core/rng.ts';
import { addMinutes, hasReached } from '../../core/time.ts';
import { allocId, type CellId, type Expedition, type ExpeditionPurpose, type GameState, type ResourceId, type StaticGrid, type Survivor } from '../../core/types.ts';
import { COLONY, expeditionWeapon, type ExpeditionWeapon } from '../../data/colony.ts';
import { lootYield } from './loot.ts';
import { RESEARCH } from '../../data/techs.ts';
import { traitOf } from '../../data/traits.ts';
import { techUnlocked } from '../build/structures.ts';
import { getMod } from '../research/modifiers.ts';
import { dangerOf, isCleared, removeZombies } from '../world/derive.ts';
import { cellDistance, cellsWithin } from '../world/grid.ts';
import { findRoute } from '../world/travel.ts';
import { expeditionHaul, stashTargets } from '../world/stash.ts';
import { jobMul, outputPerHour } from './jobs.ts';
import { killSurvivor } from './morale.ts';
import { itemsParam, logEntry, moveEars, moveStock, type ColonyCtx } from './stock.ts';
import { addCandidates, isFit } from './survivors.ts';
import { rackHas } from './armory.ts';
import { WEAPONS } from '../../data/weapons.ts';

const X = COLONY.expedition;
const SW = X.sweep;

/**
 * Chance that one member comes back unharmed (spec §4.4; E1: a sweep is riskier). T1: `sweepRelief`
 * (research `sweep.return`, sweepRelief(state)) takes off part of a sweep's penalty.
 */
export function returnChance(
  s: Pick<Survivor, 'ath' | 'spd' | 'trait'>, weapon: ExpeditionWeapon, partySize: number, danger: number, bonus = 0, purpose: ExpeditionPurpose = 'scavenge', relief = 0,
): number {
  const sweep = purpose === 'sweep';
  const dangerWeight = X.dangerWeight * (sweep ? SW.dangerWeightMul : 1);
  const penalty = sweep ? Math.max(0, SW.returnPenalty - relief) : 0;
  const p = X.base + X.perAth * s.ath + X.perSpd * s.spd + weapon.bonus + bonus + X.perMember * (partySize - 1) - dangerWeight * danger - penalty + (traitOf(s.trait).returnBonus ?? 0);
  return Math.min(X.max - penalty, Math.max(X.min, p));
}

/**
 * Zombies a party of `members` with `weapon` puts down in a cell of `danger` (before the cell's Z and
 * the rounds cap it). T1: `sweepMul` is the research `sweep.kills` (sweepKillMul(state)).
 */
export function expeditionKills(weapon: ExpeditionWeapon, members: number, danger: number, purpose: ExpeditionPurpose = 'scavenge', sweepMul = 1): number {
  return Math.round(members * weapon.kills * (0.4 + danger) * (purpose === 'sweep' ? SW.killMul * sweepMul : 1));
}

/** T1: the research on sweeps (W17): more kills, and part of the return penalty taken off. */
export const sweepKillMul = (state: GameState): number => getMod(state, 'sweep.kills', 1);
export const sweepRelief = (state: GameState): number => getMod(state, 'sweep.return', 0);

/** Hours spent in the target cell. */
export function expeditionHours(purpose: ExpeditionPurpose = 'scavenge'): number {
  return purpose === 'sweep' ? SW.hours : X.searchHours;
}

/** E1: a weapon a sweep can be sent out with (one that kills at all). */
export function canSweepWith(weapon: ExpeditionWeapon): boolean {
  return weapon.kills > 0;
}

/** W1: a weapon on the rack at home equips a party before its technology (pistol, bow, any rifle). */
const RACK_GEAR: Record<string, (id: string) => boolean> = {
  pistol: (id) => WEAPONS[id]?.cls === 'pistol',
  bow: (id) => WEAPONS[id]?.cls === 'bow',
  rifleArmor: (id) => WEAPONS[id]?.cls === 'rifle' || WEAPONS[id]?.cls === 'shotgun',
  shotgun: (id) => WEAPONS[id]?.cls === 'shotgun',
  rifleAuto: (id) => id === 'marksman' || id === 'carbine',
};
export function weaponAvailable(state: GameState, w: ExpeditionWeapon): boolean {
  const rack = RACK_GEAR[w.id];
  return techUnlocked(state, w.tech) || (rack !== undefined && rackHas(state, rack));
}

/** How far a party may go (cells): field rations (A6a) and a tier-2 outpost extend it. */
export function expeditionRadius(state: GameState): number {
  return getMod(state, 'expedition.radius', X.radius) + (state.world.outposts.some((o) => o.tier >= 2) ? RESEARCH.outpostReach : 0);
}
/** Danger of a target as the party meets it (scouts, C6b, take the edge off) and what technology adds to the return chance. */
export function expeditionDanger(state: GameState, cell: CellId): number {
  return Math.min(1, Math.max(0, getMod(state, 'expedition.danger', dangerOf(state.world.cells.Z[cell] ?? 0))));
}
export function expeditionBonus(state: GameState): number {
  return getMod(state, 'expedition.bonus', 0);
}
/** Rounds a party draws from the stores. */
export function expeditionAmmo(state: GameState, weapon: ExpeditionWeapon, members: number): number {
  return Math.ceil(getMod(state, 'ammo.issue', weapon.ammo) * members);
}

/**
 * E1: what a party would do out there, for the order screen and the sweep itself: the kills it
 * plans (capped by the cell's Z now), the rounds it wants (`ammo`) and how many of those the
 * stores can give (`rounds`), and the kills those rounds allow (`kills`).
 */
export interface ExpeditionPlan {
  purpose: ExpeditionPurpose;
  planned: number;
  kills: number;
  ammo: number;
  rounds: number;
  /** The least the party leaves with (the scavenging issue): fewer rounds in the stores and it cannot go. */
  minAmmo: number;
}
export function expeditionPlan(state: GameState, weapon: ExpeditionWeapon, members: number, cell: CellId, purpose: ExpeditionPurpose = 'scavenge'): ExpeditionPlan {
  const minAmmo = expeditionAmmo(state, weapon, members);
  const z = Math.max(0, Math.floor(state.world.cells.Z[cell] ?? 0));
  const planned = Math.min(z, expeditionKills(weapon, members, expeditionDanger(state, cell), purpose, sweepKillMul(state)));
  if (purpose !== 'sweep' || weapon.ammo <= 0) return { purpose, planned, kills: planned, ammo: minAmmo, rounds: minAmmo, minAmmo };
  const ammo = Math.max(minAmmo, Math.ceil(planned * SW.ammoPerKill));
  const rounds = Math.min(ammo, Math.max(minAmmo, Math.floor(state.colony.stock.ammo)));
  return { purpose, planned, kills: Math.min(planned, sweepCap(weapon, rounds)), ammo, rounds, minAmmo };
}
/** Kills the rounds a sweep carries pay for (no cap for weapons without ammunition). */
function sweepCap(weapon: ExpeditionWeapon, rounds: number): number {
  return weapon.ammo > 0 && SW.ammoPerKill > 0 ? Math.floor(rounds / SW.ammoPerKill) : Infinity;
}

export interface ExpeditionTarget {
  cell: CellId;
  /** Minutes one way, and for the whole trip including the search. */
  travelMinutes: number;
  totalMinutes: number;
  /** E1: the whole trip for a sweep. */
  sweepMinutes: number;
  danger: number;
}

/** Cells a party can be sent to: within the radius of the home cell and reachable over land. */
export function expeditionTargets(state: GameState, grid: StaticGrid): ExpeditionTarget[] {
  const home = state.world.homeCell;
  if (home === null) return [];
  const out: ExpeditionTarget[] = [];
  const timeMul = getMod(state, 'expedition.time', 1);
  // O1: a hidden stash whose cell is known is a target whatever the distance (the way to carry it home).
  const cells = cellsWithin(grid, home, expeditionRadius(state));
  for (const c of stashTargets(state)) if (!cells.includes(c)) cells.push(c);
  for (const cell of cells) {
    if (cell === home) continue;
    const route = findRoute(grid, home, cell);
    if (!route) continue;
    out.push({ cell, travelMinutes: route.minutes, totalMinutes: Math.round((2 * route.minutes + X.searchHours * 60) * timeMul), sweepMinutes: Math.round((2 * route.minutes + SW.hours * 60) * timeMul), danger: expeditionDanger(state, cell) });
  }
  return out.sort((a, b) => a.travelMinutes - b.travelMinutes || a.cell - b.cell);
}

/** Handle `sendExpedition`. Returns a rejection reason or null. */
export function sendExpedition(c: ColonyCtx, memberIds: number[], target: CellId, weaponId: string, purpose: ExpeditionPurpose = 'scavenge'): string | null {
  const { state, grid } = c;
  const home = state.world.homeCell;
  if (!grid || home === null) return 'noMap';
  const ids = [...new Set(memberIds)];
  if (ids.length < X.minMembers || ids.length > X.maxMembers) return 'partySize';
  const members = ids.map((id) => state.colony.survivors.find((s) => s.id === id));
  if (members.some((s) => !s || !isFit(s))) return 'memberUnavailable';
  const weapon = expeditionWeapon(weaponId);
  if (!weapon || !weaponAvailable(state, weapon)) return 'weapon';
  if (purpose !== 'scavenge' && purpose !== 'sweep') return 'purpose';
  if (purpose === 'sweep' && !canSweepWith(weapon)) return 'sweepWeapon';
  if (!grid.cells[target] || target === home || (cellDistance(grid, home, target) > expeditionRadius(state) && !stashTargets(state).includes(target))) return 'tooFar';
  const route = findRoute(grid, home, target);
  if (!route) return 'noRoute';
  const plan = expeditionPlan(state, weapon, ids.length, target, purpose);
  if (state.colony.stock.ammo < plan.minAmmo) return 'noAmmo';
  if (plan.rounds > 0) moveStock(c, 'ammo', -plan.rounds);

  const back = addMinutes({ day: c.day, minute: c.minute }, Math.round((2 * route.minutes + expeditionHours(purpose) * 60) * getMod(state, 'expedition.time', 1)));
  const exp: Expedition = {
    id: allocId(state), members: ids, target, from: home, weapon: weapon.id, purpose,
    departDay: c.day, departMinute: c.minute, returnDay: back.day, returnMinute: back.minute, resolved: false,
  };
  if (purpose === 'sweep') exp.rounds = plan.rounds;
  state.world.expeditions.push(exp);
  for (const s of members as Survivor[]) {
    s.status = 'away';
    s.location = { kind: 'expedition', id: exp.id };
    s.weapon = weapon.id;
    s.task = null;
  }
  logEntry(c, 'expedition', purpose === 'sweep' ? 'log.expSentSweep' : 'log.expSent', { names: (members as Survivor[]).map((s) => s.name).join('、'), n: ids.length, cell: target, weapon: weapon.id, rounds: plan.rounds });
  c.emit({ type: 'expeditionSent', id: exp.id, target, members: ids, purpose });
  return null;
}

/** Resolve every party whose return time has come. */
export function expeditionsMinute(c: ColonyCtx): void {
  const world = c.state.world;
  if (world.expeditions.length === 0) return;
  const now = { day: c.day, minute: c.minute };
  for (const exp of world.expeditions) {
    if (!exp.resolved && hasReached(now, { day: exp.returnDay, minute: exp.returnMinute })) resolve(c, exp);
  }
  world.expeditions = world.expeditions.filter((e) => !e.resolved);
}

function resolve(c: ColonyCtx, exp: Expedition): void {
  const { state, grid } = c;
  exp.resolved = true;
  const rng = stream(state, 'colony.expedition');
  const cells = state.world.cells;
  const party = exp.members.map((id) => state.colony.survivors.find((s) => s.id === id)).filter((s): s is Survivor => !!s);
  const weapon = expeditionWeapon(exp.weapon) ?? expeditionWeapon('unarmed')!;
  const danger = expeditionDanger(state, exp.target);
  const bonus = expeditionBonus(state);
  const land = grid?.cells[exp.target]?.land ?? 'rural';
  const purpose: ExpeditionPurpose = exp.purpose === 'sweep' ? 'sweep' : 'scavenge';
  const sweep = purpose === 'sweep';

  const fine: Survivor[] = [];
  const hurt: Survivor[] = [];
  const dead: Survivor[] = [];
  for (const s of party) {
    if (chance(rng, returnChance(s, weapon, party.length, danger, bonus, purpose, sweepRelief(state)))) fine.push(s);
    else if (chance(rng, X.deathShare)) dead.push(s);
    else hurt.push(s);
  }

  // What they carry home: scavenging output over the search hours, scaled by what the cell still holds.
  const loot = Math.max(0, cells.loot[exp.target] ?? 0);
  const pointsOf = (s: Survivor): number => outputPerHour({ ...s, status: 'ok' }, 'scavenging') * jobMul(state, 'scavenging') * X.searchHours * (sweep ? SW.lootMul : 1);
  let points = 0;
  let best: Survivor | null = null;
  for (const s of fine) {
    points += pointsOf(s);
    if (!best || pointsOf(s) > pointsOf(best)) best = s;
  }
  for (const s of hurt) points += pointsOf(s) * X.injuredCarry;
  const haul: Partial<Record<ResourceId, number>> = {};
  let top: ResourceId | null = null;
  for (const [res, expected] of lootYield(land, points)) {
    const amount = Math.round(expected * loot * randRange(rng, 0.8, 1.2) * 10) / 10;
    if (amount <= 0) continue;
    haul[res] = amount;
    moveStock(c, res, amount);
    if (top === null || amount > (haul[top] ?? 0)) top = res;
  }
  cells.loot[exp.target] = Math.max(0, loot - points * X.lootPerPoint);

  // Zombies put down on the way (E1: a sweep, as many as its rounds pay for), and their ears.
  const share = (fine.length + hurt.length) / Math.max(1, party.length);
  const rounds = sweep ? Math.max(0, exp.rounds ?? 0) : 0;
  const kills = removeZombies(state, exp.target, Math.min(expeditionKills(weapon, party.length, danger, purpose, sweepKillMul(state)), sweep ? sweepCap(weapon, rounds) : Infinity));
  const ears = Math.floor(kills * (sweep ? SW.earsPerKill : X.earsPerKill) * share);
  if (ears > 0) {
    moveEars(c, 'income', ears);
    haul.ears = ears;
  }
  // Rounds a sweep did not fire come home with whoever came back.
  const unfired = sweep && weapon.ammo > 0 ? Math.floor((rounds - kills * SW.ammoPerKill) * share) : 0;
  if (unfired > 0) moveStock(c, 'ammo', unfired);
  if ((cells.intel[exp.target] ?? 0) < 2) cells.intel[exp.target] = 2;
  // O1: from a hidden stash, as much as the people who came back can carry and the stores can hold.
  const fromStash = expeditionHaul(c, exp.target, fine.length + hurt.length);

  // The story, one line per thing that happened.
  const back = fine.length + hurt.length;
  logEntry(c, 'expedition', back > 0 ? 'log.expBack' : 'log.expLost', { cell: exp.target, land, n: party.length, back });
  if (back > 0 && Object.keys(haul).length > 0) logEntry(c, 'expedition', 'log.expHaul', { items: itemsParam(haul) });
  else if (back > 0) logEntry(c, 'expedition', 'log.expEmpty', {});
  if (best && top) logEntry(c, 'expedition', 'log.expFind', { name: best.name, items: itemsParam({ [top]: haul[top] }) });
  if (Object.keys(fromStash).length > 0) logEntry(c, 'expedition', 'log.expStash', { items: itemsParam(fromStash) });
  if (sweep) {
    const left = Math.max(0, Math.floor(cells.Z[exp.target] ?? 0));
    logEntry(c, 'expedition', 'log.expSwept', { cell: exp.target, n: kills, left, weapon: weapon.id });
    if (isCleared(left) && kills > 0) logEntry(c, 'expedition', 'log.expCleared', { cell: exp.target });
    if (unfired > 0) logEntry(c, 'expedition', 'log.expUnfired', { n: unfired });
  } else if (kills > 0) logEntry(c, 'expedition', 'log.expKills', { n: kills, weapon: weapon.id });

  for (const s of [...fine, ...hurt]) {
    s.location = { kind: 'home' };
    s.status = 'ok';
    s.task = null;
  }
  for (const s of hurt) {
    s.hp = Math.min(s.hp, randInt(rng, X.injuredHp[0], X.injuredHp[1]));
    if (chance(rng, getMod(state, 'infection.chance', X.infectedShare))) {
      s.status = 'infected';
      const until = addMinutes({ day: c.day, minute: c.minute }, getMod(state, 'infection.hours', COLONY.health.infectionHours) * 60);
      s.infectedUntil = { day: until.day, minute: until.minute };
      logEntry(c, 'expedition', 'log.expBitten', { name: s.name });
    } else {
      s.status = 'injured';
      logEntry(c, 'expedition', 'log.expHurt', { name: s.name });
    }
  }
  for (const s of dead) {
    logEntry(c, 'expedition', 'log.expDead', { name: s.name });
    killSurvivor(c, s, 'expedition');
  }

  // People found hiding out there follow the party home.
  if (back > 0 && (cells.H[exp.target] ?? 0) > 0 && chance(rng, X.rescueChance + X.rescuePerMember * (party.length - 1))) {
    const found = addCandidates(c, exp.target, randInt(rng, X.rescueGroup[0], X.rescueGroup[1]), 'expedition');
    if (found.length > 0) logEntry(c, 'expedition', 'log.expRescue', { names: found.map((s) => s.name).join('、'), n: found.length });
  }
  c.emit({ type: 'expeditionReturned', id: exp.id, survivors: [...fine, ...hurt].map((s) => s.id), lost: dead.map((s) => s.id), purpose, kills });
}
