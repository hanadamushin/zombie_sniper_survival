// B1: what follows a prefecture boss's fall (docs/02_systems_spec.md §12).
//   - the revival base (復興拠点) goes up in its den: rounds that fill up again, a bed, fuel, fast
//     travel (outposts.ts isStation); nobody lives there
//   - the prefecture is cleared: its cells, nearest the capital first, lose their zombies over a
//     few days each (CONQUEST.ramp); the last is empty CONQUEST.days after the fall: 制覇
//   - no zombies migrate into a cell being cleared, nor into any cell of a conquered prefecture
//     (infection.ts `closed`); there the living no longer turn
// The number of prefectures conquered is the victory condition (research/victory.ts).

import type { GameEvent } from '../../core/events.ts';
import type { BossesState, CellId, GameState, RevivalBase, StaticGrid } from '../../core/types.ts';
import { BOSS_LAIRS, CONQUEST, REVIVAL, type BossDef } from '../../data/bosses/index.ts';
import { ctxNow, logEntry, moveEars, moveStock, playerAmmoMax, type ColonyCtx } from '../colony/stock.ts';
import type { SimContext } from '../system.ts';

/** The record of the bosses (made on first use: a state built by hand in a test has none). */
export function bossesOf(state: GameState): BossesState {
  return (state.bosses ??= { beaten: {}, conquered: {}, bases: [] });
}

export function isBeaten(state: GameState, pref: number): boolean {
  return state.bosses?.beaten[String(pref)] !== undefined;
}

export function isConquered(state: GameState, pref: number): boolean {
  return state.bosses?.conquered[String(pref)] !== undefined;
}

/** Prefectures conquered (the victory condition). */
export function conqueredCount(state: GameState): number {
  return state.bosses ? Object.keys(state.bosses.conquered).length : 0;
}

/** The revival base in this cell, if there is one. */
export function revivalAt(state: GameState, cell: CellId): RevivalBase | undefined {
  return state.bosses?.bases.find((b) => b.cell === cell);
}

/**
 * The boss of this area fell (sim/tactical/boss.ts): the revival base goes up in its den, the
 * colony gets the reward, the prefecture starts to clear from the next day. Every player present
 * shares it (the colony is theirs).
 */
export function bossDefeated(state: GameState, ctx: SimContext, def: BossDef, cell: CellId, den: readonly [number, number]): void {
  const b = bossesOf(state);
  const key = String(def.pref);
  if (b.beaten[key] !== undefined) return;
  const day = state.time.day;
  b.beaten[key] = day;
  if (!b.bases.some((x) => x.cell === cell)) b.bases.push({ id: state.nextId++, pref: def.pref, cell, day, ammo: def.reward.ammo, pos: [den[0], den[1]] });
  const c = ctxNow(state, ctx.grid, ctx.emit);
  const ears = moveEars(c, 'income', def.reward.ears);
  for (const [res, n] of Object.entries(def.reward.stock)) if (res !== 'ears' && n) moveStock(c, res as Exclude<keyof typeof def.reward.stock, 'ears'>, n);
  const intel = state.world.cells.intel;
  if ((intel[cell] ?? 0) < 2) intel[cell] = 2;
  logEntry(c, 'boss', 'log.bossDefeated', { boss: def.id, pref: def.pref, days: CONQUEST.days });
  ctx.emit({ type: 'bossDefeated', boss: def.id, pref: def.pref, cell, ears });
}

// ---------------------------------------------------------------------------------------------
// Clearing a prefecture
// ---------------------------------------------------------------------------------------------

const orderCache = new WeakMap<StaticGrid, Map<number, CellId[]>>();

/** The land cells of a prefecture, nearest its capital (the boss's lair) first. */
export function prefCells(grid: StaticGrid, pref: number): CellId[] {
  let byPref = orderCache.get(grid);
  if (!byPref) orderCache.set(grid, (byPref = new Map()));
  let list = byPref.get(pref);
  if (list) return list;
  const lair = BOSS_LAIRS[pref];
  const w = grid.gridW;
  const lx = lair ? lair.cell % w : 0;
  const ly = lair ? Math.floor(lair.cell / w) : 0;
  const dist = (id: number): number => Math.hypot((id % w) - lx, Math.floor(id / w) - ly);
  list = grid.landIds.filter((id) => grid.cells[id]?.pref === pref).sort((a, b) => dist(a) - dist(b) || a - b);
  byPref.set(pref, list);
  return list;
}

/** The day by which the i-th of m cells (nearest the capital first) is empty, its boss having fallen on day d0. */
export function clearDay(d0: number, i: number, m: number): number {
  const frac = m > 1 ? i / (m - 1) : 0;
  return d0 + 1 + Math.round(frac * (CONQUEST.days - 1));
}

/**
 * Cells no zombie may migrate into (infection.ts): those being cleared or cleared, and every cell
 * of a conquered prefecture. Null when there are none.
 */
export function closedCells(state: GameState, grid: StaticGrid): Uint8Array | null {
  const b = state.bosses;
  if (!b || Object.keys(b.beaten).length === 0) return null;
  const out = new Uint8Array(grid.gridW * grid.gridH);
  const day = state.time.day;
  for (const key of Object.keys(b.beaten)) {
    const pref = Number(key);
    const cells = prefCells(grid, pref);
    const d0 = b.beaten[key]!;
    const all = b.conquered[key] !== undefined;
    cells.forEach((id, i) => {
      if (all || day >= clearDay(d0, i, cells.length) - CONQUEST.ramp) out[id] = 1;
    });
  }
  return out;
}

export interface SweepInfo {
  pref: number;
  /** Cells of the prefecture, and how many of them are empty now. */
  total: number;
  cleared: number;
  /** Days until it is conquered (0: conquered). */
  daysLeft: number;
  conquered: boolean;
}

/** How the clearing of a prefecture whose boss fell is going (strategic map, journal). */
export function sweepInfo(state: GameState, grid: StaticGrid, pref: number): SweepInfo | null {
  const b = state.bosses;
  const key = String(pref);
  const d0 = b?.beaten[key];
  if (!b || d0 === undefined) return null;
  const cells = prefCells(grid, pref);
  const Z = state.world.cells.Z;
  const cleared = cells.reduce((n, id) => n + ((Z[id] ?? 0) <= 0 ? 1 : 0), 0);
  const conquered = b.conquered[key] !== undefined;
  return { pref, total: cells.length, cleared, daysLeft: conquered ? 0 : Math.max(0, d0 + CONQUEST.days - state.time.day), conquered };
}

/**
 * The morning (world.ts day(), after the infection step): the revival bases' stores fill up, the
 * prefectures being cleared lose their zombies, and those whose time has come are conquered.
 */
export function conquestDay(state: GameState, grid: StaticGrid, emit: (e: GameEvent) => void): void {
  const b = state.bosses;
  if (!b) return;
  for (const base of b.bases) base.ammo = Math.min(REVIVAL.ammoCap, base.ammo + REVIVAL.ammoPerDay);
  const day = state.time.day;
  const { Z, intel } = state.world.cells;
  const c = ctxNow(state, grid, emit);
  for (const key of Object.keys(b.beaten).sort((x, y) => Number(x) - Number(y))) {
    if (b.conquered[key] !== undefined) continue;
    const pref = Number(key);
    const d0 = b.beaten[key]!;
    const cells = prefCells(grid, pref);
    cells.forEach((id, i) => {
      const due = clearDay(d0, i, cells.length);
      if (day < due - CONQUEST.ramp) return;
      const z = Z[id] ?? 0;
      if (z > 0) Z[id] = day >= due ? 0 : z - Math.ceil(z / (due - day + 1));
      // The clearing parties report back: the cell is known.
      if ((Z[id] ?? 0) <= 0 && (intel[id] ?? 0) < 2) intel[id] = 2;
    });
    if (day >= d0 + CONQUEST.days) {
      for (const id of cells) Z[id] = 0;
      b.conquered[key] = day;
      const n = Object.keys(b.conquered).length;
      logEntry(c, 'boss', 'log.prefConquered', { pref, n });
      emit({ type: 'prefConquered', pref, n });
    } else {
      const info = sweepInfo(state, grid, pref)!;
      logEntry(c, 'boss', 'log.prefSweep', { pref, cleared: info.cleared, total: info.total, days: info.daysLeft });
    }
  }
}

// ---------------------------------------------------------------------------------------------
// The revival base's store
// ---------------------------------------------------------------------------------------------

/** B at a revival base (anywhere in its cell, like an outpost): rounds from its store. */
export function resupplyAtRevival(c: ColonyCtx): string | null {
  const { state } = c;
  if (state.world.travel) return 'notHome';
  const base = revivalAt(state, state.player.cell);
  if (!base) return 'notHome';
  const inv = state.player.inv;
  const room = playerAmmoMax(state) - (inv.ammo ?? 0);
  if (room <= 0) return 'full';
  const got = Math.floor(Math.min(room, base.ammo));
  if (got <= 0) return 'noAmmo';
  base.ammo -= got;
  inv.ammo = (inv.ammo ?? 0) + got;
  c.emit({ type: 'resupplied', ammo: got });
  return null;
}
