// B2: the way into a boss's fight for unit tests (B1 wrote it in tests/bosses.test.ts; B2–B7 share it).
// `fight(id)` builds the boss's capital from the real area data, the player arriving outside the
// territory; `stand` holds the player at a point, unhurt, with no zombie about.

import { emptyInputFrame, type BossBody, type GameState } from '../src/core/types.ts';
import { BALANCE } from '../src/data/balance.ts';
import { BOSS_LAIRS, BOSSES } from '../src/data/bosses/index.ts';
import { createSim, type Sim } from '../src/sim/index.ts';
import { areaOf, mapOf } from '../src/sim/tactical/area.ts';
import { debugHurtBoss, denOf } from '../src/sim/tactical/boss.ts';
import { supportAt } from '../src/sim/tactical/collision.ts';
import { beginAt } from '../src/sim/world/start.ts';
import type { GameEvent } from '../src/core/events.ts';
import { gameState, loadGrid, loadRealIndexes, provideAround } from '../tools/real/lib/game.ts';

export const DT = BALANCE.time.fixedStep;
export const grid = loadGrid();
loadRealIndexes(grid);
/** Where the games below begin (Kagoshima: far from every boss of B1–B6). */
export const HOME = 25912;
/** B7: where they begin for Kagoshima's own boss (the next cell west: its capital must not be the home base). */
export const HOME_NEXT_DOOR = 25911;

export interface Fight {
  state: GameState;
  sim: Sim;
  events: GameEvent[];
  den: [number, number];
  R: number;
  bodies(): BossBody[];
  /** Stand at (x, z) (on the ground there), unhurt, with no zombie about, for `seconds`. */
  stand(x: number, z: number, seconds: number, each?: () => void): void;
  /** A point `d` m from the den towards the player's arrival. */
  at(d: number): [number, number];
  hurt(share: number): void;
}

export function fight(boss: string, setup?: (state: GameState, sim: Sim) => void): Fight {
  const def = BOSSES[boss]!;
  const lair = BOSS_LAIRS[def.pref]!;
  const state = gameState(grid, 12, null);
  beginAt(state, grid, lair.cell === HOME ? HOME_NEXT_DOOR : HOME);
  const sim = createSim({ grid });
  const events: GameEvent[] = [];
  sim.events.tap((e) => events.push(e));
  setup?.(state, sim);
  sim.tick(state, DT, emptyInputFrame());
  provideAround(grid, lair.cell);
  state.player.cell = lair.cell;
  state.tactical = null;
  sim.tick(state, DT, emptyInputFrame());
  const map = mapOf(state)!;
  const den = denOf(map, def);
  const p0 = [state.player.pos[0], state.player.pos[2]] as const;
  const away = Math.hypot(p0[0] - den[0], p0[1] - den[1]);
  const f: Fight = {
    state, sim, events, den, R: def.radius,
    bodies: () => state.tactical!.bosses!,
    stand(x, z, seconds, each) {
      const n = Math.round(seconds / DT);
      for (let i = 0; i < n; i++) {
        const p = state.player;
        p.pos = [x, supportAt(map, x, z, Infinity), z];
        p.vel = [0, 0, 0];
        p.hp = BALANCE.player.hp;
        state.tactical!.zombies.length = 0;
        sim.tick(state, DT, emptyInputFrame());
        each?.();
      }
    },
    at(d) {
      return [den[0] + ((p0[0] - den[0]) / away) * d, den[1] + ((p0[1] - den[1]) / away) * d];
    },
    hurt(share) {
      const area = areaOf(state)!;
      debugHurtBoss(state, area, { dt: 0, input: emptyInputFrame(), emit: (e) => sim.events.emit(e), prevEvents: [], grid, warn: () => {} }, share);
      sim.tick(state, DT, emptyInputFrame());
    },
  };
  return f;
}


export const distTo = (b: BossBody, x: number, z: number): number => Math.hypot(b.pos[0] - x, b.pos[2] - z);
