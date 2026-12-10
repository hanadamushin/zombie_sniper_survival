// Victory (spec §13; B1 changed what it asks): the founding of a nation. In the revival era, with
// enough prefectures conquered (their bosses beaten and every cell cleared, sim/world/conquest.ts)
// and one of the three goal technologies, the colony builds the capitol — and that is the
// declaration. The goal technology decides the ending. The game goes on afterwards.
// Before B1 it asked for 60 people and 6 outposts in 3 regions (docs/balance_log.md §18).

import type { GameState, StaticGrid } from '../../core/types.ts';
import { BALANCE } from '../../data/balance.ts';
import { GOAL_TECHS, RESEARCH } from '../../data/techs.ts';
import { buildNow } from '../build/blueprints.ts';
import { isBuilt, isUnlocked } from '../build/structures.ts';
import { BUILD } from '../../data/buildings.ts';
import { BOSS_BY_PREF } from '../../data/bosses/index.ts';
import { grantTech } from './index.ts';
import { ctxNow, logEntry } from '../colony/stock.ts';
import type { SimContext } from '../system.ts';
import { bossesOf, conqueredCount, prefCells } from '../world/conquest.ts';

const V = RESEARCH.victory;

/**
 * Prefectures the founding asks for: RESEARCH.victory.prefectures, but never more than the
 * prefectures that have a boss yet (B1 made 4, B2–B7 add the rest), so the game can be won while
 * the roster grows. The balance bot fights stand-ins for the missing bosses and sets `allBosses`.
 */
export const CONQUEST_NEED = { allBosses: false };
export function prefecturesNeeded(): number {
  return CONQUEST_NEED.allBosses ? V.prefectures : Math.min(V.prefectures, Object.keys(BOSS_BY_PREF).length);
}
/** Prefectures in Japan (the "of 47" of the HUD). */
export const PREFECTURES = 47;

export interface VictoryProgress {
  era: number;
  /** Prefectures conquered, and how many the founding asks for. */
  conquered: number;
  need: number;
  /** The goal technology that will name the ending: the first one researched. */
  goal: string | null;
  capitol: boolean;
  /** Each requirement on its own. */
  met: { era: boolean; conquered: boolean; goal: boolean; capitol: boolean };
  /** Everything but the capitol itself. */
  ready: boolean;
  /** The capitol can be placed. */
  canBuild: boolean;
}

export function victoryProgress(state: GameState, _grid: StaticGrid | null): VictoryProgress {
  const goal = state.research.done.find((id) => GOAL_TECHS.includes(id)) ?? null;
  const p = {
    era: state.research.era,
    conquered: conqueredCount(state),
    need: prefecturesNeeded(),
    goal,
    capitol: state.build.structures.some((s) => s.def === 'capitol' && isBuilt(s)),
  };
  const met = {
    era: p.era >= V.era,
    conquered: p.conquered >= prefecturesNeeded(),
    goal: goal !== null,
    capitol: p.capitol,
  };
  const ready = met.era && met.conquered && met.goal;
  return { ...p, met, ready, canBuild: isUnlocked('capitol', state) };
}

export interface EndingStats {
  /** Days since the game began, and since the outbreak. */
  days: number;
  day: number;
  kills: number;
  headshotRate: number;
  shots: number;
  survivors: number;
  lost: number;
  outposts: number;
  techs: number;
  /** B1: prefectures conquered. */
  conquered: number;
}

/** The figures shown on the ending and the defeat screen. */
export function endingStats(state: GameState): EndingStats {
  const s = state.player.stats;
  return {
    days: state.time.day - BALANCE.time.startDay,
    day: state.time.day,
    kills: s.kills,
    headshotRate: s.kills > 0 ? s.headshots / s.kills : 0,
    shots: s.shots,
    survivors: state.colony.survivors.length,
    lost: Number(state.flags.lostTotal ?? state.colony.memorial.length),
    outposts: state.world.outposts.length,
    techs: state.research.done.length,
    conquered: conqueredCount(state),
  };
}

/** Called every game hour: declare the nation the moment everything is in place. */
export function checkVictory(state: GameState, ctx: Pick<SimContext, 'grid' | 'emit'>): boolean {
  if (state.research.victory || state.flags.defeat) return false;
  const p = victoryProgress(state, ctx.grid);
  if (!p.ready || !p.capitol || p.goal === null) return false;
  state.research.victory = { day: state.time.day, minute: state.time.minute, tech: p.goal };
  logEntry(ctxNow(state, ctx.grid, ctx.emit), 'research', 'log.victory', { tech: p.goal });
  ctx.emit({ type: 'victory', tech: p.goal });
  return true;
}

/**
 * Debug / tests: put the colony where the declaration only needs its last hour — the era, a goal
 * technology, enough prefectures conquered (those with a boss first; their cells emptied) and
 * (unless `capitol` is false) the capitol itself. Bypasses every rule on purpose.
 */
export function debugFulfilVictory(state: GameState, grid: StaticGrid, goal: 'F9' | 'S9' | 'C9' = 'F9', capitol = true): void {
  grantTech(state, [goal]);
  // The goal node alone does not open the eras on the way to it.
  state.research.era = 3;
  const b = bossesOf(state);
  const order = [...Object.keys(BOSS_BY_PREF).map(Number), ...Array.from({ length: PREFECTURES }, (_, i) => i + 1)];
  for (const pref of order) {
    if (conqueredCount(state) >= prefecturesNeeded()) break;
    const key = String(pref);
    if (b.conquered[key] !== undefined) continue;
    b.beaten[key] ??= state.time.day;
    b.conquered[key] = state.time.day;
    for (const id of prefCells(grid, pref)) state.world.cells.Z[id] = 0;
  }
  if (capitol && !state.build.structures.some((s) => s.def === 'capitol')) buildNow(state, 'capitol', BUILD.start.hq[0] - 6, BUILD.start.hq[1] + 6, 0);
}
