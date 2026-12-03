// MP2: several players in one sim. The single-player code reads `state.player` everywhere; the host
// of a multiplayer game runs the parts that concern one player (bites, ears, searches, commands,
// kills of their rounds) once per player with `state.player` set to that player for the call
// (`asPlayer`). Events emitted meanwhile carry the player's room id (`pid`), so that the host's own
// screen and sound leave them alone and the network layer can route them (core/events.ts).
//
// Single-player: `state.players` is absent, `party()` is just the player and nothing here changes
// what the game does.

import { emptyInputFrame, type GameState, type InputFrame, type PlayerState } from '../../core/types.ts';
import type { SimContext } from '../system.ts';

const NO_INPUT: InputFrame = Object.freeze(emptyInputFrame());

/** Is this a multiplayer game (the host's state)? */
export function isMulti(state: GameState): boolean {
  return state.players !== undefined;
}

/** The other players (room id order). Empty in single-player. */
export function others(state: GameState): PlayerState[] {
  const ps = state.players;
  if (!ps) return [];
  const out: PlayerState[] = [];
  for (const k in ps) out.push(ps[k]!);
  return out;
}

/** Everyone in the game, the local player first. */
export function party(state: GameState): PlayerState[] {
  return state.players ? [state.player, ...others(state)] : [state.player];
}

/** Everyone who is in the field now: present (connected) and alive. */
export function activeParty(state: GameState): PlayerState[] {
  return party(state).filter((p) => !p.away && p.aim.deadT <= 0);
}

export function playerById(state: GameState, id: number): PlayerState | null {
  if (state.player.id === id) return state.player;
  return state.players?.[String(id)] ?? null;
}

/** Room id of a player for events (undefined: the local player). */
export function pidOf(state: GameState, p: PlayerState): number | undefined {
  return p === state.player ? undefined : p.id;
}

const ctxCache = new WeakMap<SimContext, Map<PlayerState, SimContext>>();

/** The context of a step as another player sees it: their controls, events tagged with their id. */
export function ctxFor(state: GameState, ctx: SimContext, p: PlayerState): SimContext {
  if (p === state.player) return ctx;
  let byPlayer = ctxCache.get(ctx);
  if (!byPlayer) ctxCache.set(ctx, (byPlayer = new Map()));
  let c = byPlayer.get(p);
  if (!c) {
    const pid = p.id;
    const input = (pid !== undefined ? ctx.peers?.[String(pid)]?.input : undefined) ?? NO_INPUT;
    c = { ...ctx, input, emit: (e) => ctx.emit(e.pid === undefined ? { ...e, pid } : e) };
    byPlayer.set(p, c);
  }
  return c;
}

/**
 * Run `fn` as player `p`: `state.player` is `p` for the call, the context carries their controls
 * and tags their events. The local player runs straight through.
 */
export function asPlayer<T>(state: GameState, p: PlayerState, ctx: SimContext, fn: (ctx: SimContext) => T): T {
  const self = state.player;
  if (p === self) return fn(ctx);
  const c = ctxFor(state, ctx, p);
  state.player = p;
  try {
    return fn(c);
  } finally {
    state.player = self;
  }
}

/** Plain swap without a context (for code that takes no ctx). */
export function withPlayer<T>(state: GameState, p: PlayerState, fn: () => T): T {
  const self = state.player;
  if (p === self) return fn();
  state.player = p;
  try {
    return fn();
  } finally {
    state.player = self;
  }
}

/** Horizontal distance from (x, z) to the nearest player in the field (Infinity when nobody is). */
export function nearestPlayerDist(state: GameState, x: number, z: number): number {
  if (!state.players) return Math.hypot(x - state.player.pos[0], z - state.player.pos[2]);
  let best = Infinity;
  for (const p of party(state)) {
    if (p.away) continue;
    const d = Math.hypot(x - p.pos[0], z - p.pos[2]);
    if (d < best) best = d;
  }
  return best;
}
