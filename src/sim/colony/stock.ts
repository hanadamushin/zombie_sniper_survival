// The colony's books: every change of the stock goes through here so that the ledger always
// explains the stores (tests/colony.test.ts checks 30 days of it), plus the log.

import type { GameEvent } from '../../core/events.ts';
import type { GameState, LedgerDay, LogEntry, ResourceId, StaticGrid } from '../../core/types.ts';
import { BALANCE } from '../../data/balance.ts';
import { COLONY } from '../../data/colony.ts';
import { getMod } from '../research/modifiers.ts';

const E = COLONY.economy;

/**
 * What colony code needs while it simulates one game minute. `day` / `minute` are the minute being
 * simulated, which lags state.time while the colony catches up (large steps, the three days after
 * the player's death).
 */
export interface ColonyCtx {
  state: GameState;
  grid: StaticGrid | null;
  emit(event: GameEvent): void;
  day: number;
  minute: number;
}

export type EarColumn = 'income' | 'wages' | 'food' | 'other';

export function ledgerOf(state: GameState, day: number): LedgerDay {
  const ledger = state.colony.ledger;
  const last = ledger[ledger.length - 1];
  if (last && last.day === day) return last;
  const entry: LedgerDay = { day, income: 0, wages: 0, food: 0, other: 0, flow: {} };
  ledger.push(entry);
  while (ledger.length > E.ledgerDays) ledger.shift();
  return entry;
}

/** Ears coming in (`income`) or going out (any other column). Returns the amount actually moved. */
export function moveEars(c: ColonyCtx, column: EarColumn, amount: number): number {
  const stock = c.state.colony.stock;
  if (!(amount > 0)) return 0;
  const moved = column === 'income' ? amount : Math.min(amount, stock.ears);
  stock.ears += column === 'income' ? moved : -moved;
  ledgerOf(c.state, c.day)[column] += moved;
  return moved;
}

/**
 * Add (amount > 0) or take (amount < 0) a resource other than ears. What does not fit is lost
 * (and booked as going out); taking stops at zero. Returns the amount that actually went in / out.
 */
export function moveStock(c: ColonyCtx, res: Exclude<ResourceId, 'ears'>, amount: number): number {
  const colony = c.state.colony;
  if (amount === 0 || !Number.isFinite(amount)) return 0;
  const day = ledgerOf(c.state, c.day);
  const flow = ((day.flow ??= {})[res] ??= [0, 0]);
  if (amount > 0) {
    const room = Math.max(0, colony.capacity[res] - colony.stock[res]);
    const kept = Math.min(amount, room);
    colony.stock[res] += kept;
    flow[0] += amount;
    flow[1] += amount - kept;
    return kept;
  }
  const taken = Math.min(-amount, colony.stock[res]);
  colony.stock[res] -= taken;
  flow[1] += taken;
  return taken;
}

/**
 * MP3: the name of the player whose doing is being run (their command, their E), so that the log
 * says who did it. Set around the call by sim/index.ts and colony/encounters.ts in a multiplayer game;
 * never part of the state (a command is applied within one call).
 */
let actor: string | undefined;

/** Run `fn` with log entries signed by `name` (undefined: unsigned). */
export function withActor<T>(name: string | undefined, fn: () => T): T {
  const prev = actor;
  actor = name;
  try {
    return fn();
  } finally {
    actor = prev;
  }
}

export function logEntry(c: ColonyCtx, kind: string, text: string, params?: Record<string, string | number>): void {
  const log = c.state.colony.log;
  const entry: LogEntry = params ? { day: c.day, minute: c.minute, kind, text, params } : { day: c.day, minute: c.minute, kind, text };
  if (actor !== undefined) entry.who = actor;
  log.push(entry);
  while (log.length > E.logMax) log.shift();
  const e: Extract<GameEvent, { type: 'colonyLog' }> = params ? { type: 'colonyLog', kind, text, params } : { type: 'colonyLog', kind, text };
  if (actor !== undefined) e.who = actor;
  c.emit(e);
}

/**
 * MP3: a line only a multiplayer game writes, so that everyone sees who placed or researched what.
 * The same line again by the same player is counted on the last one (a wall drawn tile by tile is
 * one line, `n` blueprints).
 */
export function logMp(c: ColonyCtx, kind: string, text: string, params: Record<string, string | number>): void {
  if (!c.state.mp) return;
  const log = c.state.colony.log;
  const last = log[log.length - 1];
  if (last?.params && last.text === text && last.who === actor && last.day === c.day && Object.keys(params).every((k) => last.params![k] === params[k])) {
    last.params.n = Number(last.params.n ?? 1) + 1;
    return;
  }
  logEntry(c, kind, text, { ...params, n: 1 });
}

/** "food:3|metal:1.5" — the form the UI turns into a list of resources. */
export function itemsParam(items: Partial<Record<ResourceId, number>>): string {
  return Object.entries(items)
    .filter(([, n]) => (n ?? 0) > 0)
    .map(([id, n]) => `${id}:${Math.round((n ?? 0) * 10) / 10}`)
    .join('|');
}

/** Context for code that runs outside the minute loop (commands, per-step interactions). */
export function ctxNow(state: GameState, grid: StaticGrid | null, emit: (e: GameEvent) => void): ColonyCtx {
  return { state, grid, emit, day: state.time.day, minute: state.time.minute };
}

/** T1: rounds the player can carry (BALANCE.player.maxAmmo and the research `player.ammoMax`). */
export function playerAmmoMax(state: GameState): number {
  return getMod(state, 'player.ammoMax', BALANCE.player.maxAmmo);
}
