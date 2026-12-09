// V1: people rescued far from the base. Someone found hiding in a cell that is neither the base's
// nor an outpost's cannot simply be told to come and wait at the gate: they come under the player's
// protection (`colony.rescued`), walk with the player as the companions do (tactical/companions.ts
// walks their bodies; they carry nothing and do not fight) and become candidates only when the jeep
// has brought them to the base or an outpost (sim/world/jeep.ts: arriving by jeep, or E at the jeep
// standing there). Spec: docs/02_systems_spec.md §4.10.
//
//   following   `party.order === 'follow'`: wherever the player goes (on foot, by boat, by jeep while
//               there are seats)
//   waiting     `party.order === 'wait'`, `rescued.left` the day: left where they were (no seat, the
//               player fell). They join again when a player comes near; after JEEP.waitDays they go
//               back into hiding there.

import { stream } from '../../core/rng.ts';
import type { CellId, GameState, Survivor } from '../../core/types.ts';
import { COMPANION } from '../../data/companions.ts';
import { JEEP } from '../../data/jeep.ts';
import { getMod } from '../research/modifiers.ts';
import type { SimContext } from '../system.ts';
import { nearestPlayerDist } from '../tactical/party.ts';
import { ctxNow, logEntry, type ColonyCtx } from './stock.ts';
import { candidateMax, candidateWait, generateSurvivor, returnHidden, takeHidden } from './survivors.ts';

/** Everyone under the player's protection (alive). */
export function rescuedOf(state: GameState): Survivor[] {
  return state.colony.rescued ?? [];
}

/** Those walking with the player. */
export function followers(state: GameState): Survivor[] {
  return rescuedOf(state).filter((s) => s.party?.order !== 'wait');
}

/** Those left waiting in `cell`. */
export function waitingIn(state: GameState, cell: CellId): Survivor[] {
  return rescuedOf(state).filter((s) => s.party?.order === 'wait' && s.party.cell === cell);
}

/** Cells where somebody waits to be fetched, with the number of people and the days they still wait. */
export function waitingCells(state: GameState): { cell: CellId; n: number; days: number }[] {
  const out: { cell: CellId; n: number; days: number }[] = [];
  for (const s of rescuedOf(state)) {
    if (s.party?.order !== 'wait') continue;
    const days = Math.max(0, (s.rescued?.left ?? state.time.day) + rescueWaitDays(state) - state.time.day);
    const known = out.find((o) => o.cell === s.party!.cell);
    if (known) {
      known.n++;
      known.days = Math.min(known.days, days);
    } else out.push({ cell: s.party.cell, n: 1, days });
  }
  return out;
}

/** How many more people can be taken under protection. */
/** T1: days people left behind wait for the jeep (JEEP.waitDays and the research `rescue.wait`, S18). */
export function rescueWaitDays(state: GameState): number {
  return Math.round(getMod(state, 'rescue.wait', JEEP.waitDays));
}

export function rescueRoom(state: GameState): number {
  return Math.max(0, JEEP.maxRescued - rescuedOf(state).length);
}

/**
 * People found hiding in `cell` (not a station) come under the player's protection. Like
 * addCandidates the cell's H drops by the number found; they stand up beside the player
 * (`party.cell` -1: tactical/companions.ts places them) and follow.
 */
export function addRescued(c: ColonyCtx, cell: CellId, want: number): Survivor[] {
  const { state, grid } = c;
  const n = takeHidden(state, cell, Math.min(want, rescueRoom(state)));
  const land = grid?.cells[cell]?.land ?? 'rural';
  const rng = stream(state, 'colony.people');
  const list = (state.colony.rescued ??= []);
  const found: Survivor[] = [];
  for (let i = 0; i < n; i++) {
    const s = generateSurvivor(state, land, rng);
    s.location = { kind: 'party' };
    s.rescued = { from: cell, day: c.day };
    const used = new Set(list.map((x) => x.party?.slot ?? -1));
    let slot = COMPANION.max;
    while (used.has(slot)) slot++;
    const p = state.player.pos;
    s.party = { order: 'follow', hold: true, cell: -1, pos: [p[0], p[1], p[2]], yaw: state.player.yaw, goal: null, issued: 'melee', gun: null, mag: 0, ammo: 0, carry: {}, slot };
    list.push(s);
    found.push(s);
    c.emit({ type: 'rescued', id: s.id, cell });
  }
  return found;
}

function drop(state: GameState, s: Survivor): void {
  state.colony.rescued = rescuedOf(state).filter((x) => x !== s);
}

/**
 * The jeep has brought them to a station (`cell`): they become candidates there (as many as the
 * list holds; the others stay under protection and can be let off later). Returns the new candidates.
 */
export function welcome(c: ColonyCtx, cell: CellId, list: readonly Survivor[]): Survivor[] {
  const { state } = c;
  const out: Survivor[] = [];
  const max = candidateMax(state);
  for (const s of list) {
    if (state.colony.candidates.length >= max) break;
    drop(state, s);
    delete s.rescued;
    delete s.party;
    s.location = { kind: 'home' };
    s.fromCell = cell;
    s.waitsUntilDay = c.day + candidateWait(state);
    state.colony.candidates.push(s);
    out.push(s);
    c.emit({ type: 'candidateFound', id: s.id, cell, by: 'player' });
  }
  if (out.length > 0) logEntry(c, 'people', 'log.rescuedArrived', { names: out.map((s) => s.name).join('、'), n: out.length });
  if (out.length < list.length) logEntry(c, 'people', 'log.rescuedListFull', { n: list.length - out.length });
  return out;
}

/** They are left to wait in `cell` (no seat in the jeep; the player fell). */
export function leaveBehind(c: ColonyCtx, list: readonly Survivor[], cell: CellId, why: 'seats' | 'fell'): void {
  if (list.length === 0) return;
  for (const s of list) {
    const cp = s.party!;
    cp.order = 'wait';
    delete s.rescued!.drove;
    cp.goal = null;
    // Not placed yet (found a moment ago): they wait where the player stands.
    if (cp.cell !== cell) {
      cp.cell = cell;
      const p = c.state.player.pos;
      cp.pos = [p[0], p[1], p[2]];
    }
    s.rescued!.left = c.day;
  }
  logEntry(c, 'people', why === 'seats' ? 'log.rescuedLeft' : 'log.rescuedLeftFell', { names: list.map((s) => s.name).join('、'), n: list.length, cell, days: rescueWaitDays(c.state) });
  c.emit({ type: 'rescuedLeft', cell, n: list.length, why });
}

/** Arrived at a station on foot with people under protection: say once that they must be driven. */
export function walkedIn(c: ColonyCtx): void {
  const n = followers(c.state).length;
  if (n === 0) return;
  logEntry(c, 'people', 'log.rescuedWalked', { n });
  c.emit({ type: 'rescuedWalked', n });
}

/**
 * Every step (colony system): those bitten to death are gone; those waiting in this area join the
 * player again when one comes near.
 */
export function rescueStep(state: GameState, ctx: SimContext): void {
  const list = state.colony.rescued;
  if (!list || list.length === 0) return;
  const t = state.tactical;
  for (const s of [...list]) {
    if (s.hp <= 0) {
      drop(state, s);
      logEntry(ctxNow(state, ctx.grid, ctx.emit), 'death', 'log.rescuedDied', { name: s.name });
      ctx.emit({ type: 'rescuedLost', id: s.id, reason: 'died' });
      continue;
    }
    const cp = s.party;
    if (!t || !cp || cp.order !== 'wait' || cp.cell !== t.cell) continue;
    if (nearestPlayerDist(state, cp.pos[0], cp.pos[2]) > JEEP.rejoin) continue;
    cp.order = 'follow';
    delete s.rescued!.left;
    logEntry(ctxNow(state, ctx.grid, ctx.emit), 'people', 'log.rescuedRejoined', { name: s.name });
    ctx.emit({ type: 'rescuedJoined', id: s.id });
  }
}

/** Every day: those who waited too long go back into hiding where they were left. */
export function rescueDay(c: ColonyCtx): void {
  const { state } = c;
  for (const s of [...rescuedOf(state)]) {
    const left = s.rescued?.left;
    if (s.party?.order !== 'wait' || left === undefined || c.day - left < rescueWaitDays(state)) continue;
    // The party is standing right there: they will join in a moment.
    if (state.tactical && state.tactical.cell === s.party.cell && !state.world.travel) continue;
    drop(state, s);
    returnHidden(state, s.party.cell);
    logEntry(c, 'people', 'log.rescuedGone', { name: s.name, cell: s.party.cell });
    c.emit({ type: 'rescuedLost', id: s.id, reason: 'left' });
  }
}
