// MP2: several players in one sim. The single-player code reads `state.player` everywhere; the host
// of a multiplayer game runs the parts that concern one player (bites, ears, searches, commands,
// kills of their rounds) once per player with `state.player` set to that player for the call
// (`asPlayer`). Events emitted meanwhile carry the player's room id (`pid`), so that the host's own
// screen and sound leave them alone and the network layer can route them (core/events.ts).
//
// Single-player: `state.players` is absent, `party()` is just the player and nothing here changes
// what the game does.

import { emptyInputFrame, type GameState, type InputFrame, type PlayerState, type TacticalState } from '../../core/types.ts';
import { BALANCE } from '../../data/balance.ts';
import type { SimContext } from '../system.ts';

const NO_INPUT: InputFrame = Object.freeze(emptyInputFrame());

/** Is this a multiplayer game (the host's state)? */
export function isMulti(state: GameState): boolean {
  return state.players !== undefined;
}

/** MP3: a multiplayer game, on the host or in a guest's mirror (both carry `state.mp`). */
export function inRoom(state: GameState): boolean {
  return state.mp !== undefined;
}

/** MP3: room ids of everyone seated and connected (the host first). Single-player: none. */
export function presentIds(state: GameState): number[] {
  const mp = state.mp;
  if (!mp) return [];
  const out: number[] = [];
  for (const k in mp.members) if (!mp.members[k]!.away) out.push(Number(k));
  out.sort((a, b) => (a === mp.host ? -1 : b === mp.host ? 1 : a - b));
  return out;
}

/** MP3: how many players are in the game now (1 in single-player). */
export function partySize(state: GameState): number {
  return state.mp ? Math.max(1, presentIds(state).length) : 1;
}

/** MP4: a knob of BALANCE.multiplayer.byPlayers for the players present now (1 in single-player). */
export function byPlayers(state: GameState, knob: keyof typeof BALANCE.multiplayer.byPlayers): number {
  if (!state.mp) return 1;
  const table = BALANCE.multiplayer.byPlayers[knob];
  return table[Math.min(table.length - 1, partySize(state))] ?? 1;
}

/** MP3: a seated player's name (empty when unknown). */
export function memberName(state: GameState, id: number): string {
  return state.mp?.members[String(id)]?.name ?? playerById(state, id)?.name ?? '';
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

// --- MP4: the other players as the HUD shows them (compass, party list, strategic map) ------------

/** Another player of the room: where (in this area; null elsewhere or unknown), health, down or away. */
export interface MateView {
  id: number;
  name: string;
  pos: [number, number, number] | null;
  hp: number;
  dead: boolean;
  /** Absolute game minute of their return when they are down (when known). */
  reviveAt?: number;
  away: boolean;
}

const mateMirror = new WeakMap<GameState, MateView[]>();

/** A guest's page: the others as its mirror shows them (net/guest.ts, every frame). */
export function setMateMirror(state: GameState, list: MateView[]): void {
  mateMirror.set(state, list);
}

/**
 * MP4: the other players, room id order (the host first). The host's sim has their bodies; a guest's
 * mirror has what the snapshots and the slow state say. Empty in single-player.
 */
export function mateViews(state: GameState): MateView[] {
  if (!state.players) return mateMirror.get(state) ?? [];
  const t = state.tactical;
  const out: MateView[] = [];
  for (const p of others(state)) {
    const v: MateView = { id: p.id ?? 0, name: p.name ?? '', pos: t && p.cell === t.cell ? p.pos : null, hp: p.hp, dead: p.aim.deadT > 0 || p.hp <= 0, away: p.away === true };
    if (p.reviveAt !== undefined) v.reviveAt = p.reviveAt;
    out.push(v);
  }
  return out;
}

/** MP4: the colour index of a player (lobby dot, figure, compass mark, map dot): by room id. */
export function mateColour(id: number): number {
  return (Math.max(1, id) - 1) % 4;
}

// --- C1: companions' bodies --------------------------------------------------------------------
// tactical/companions.ts walks a PlayerState-shaped body for each companion (negative id: -survivor
// id). The zombies go for those bodies as for a player (zombies.ts adds them to the field), bite
// them through hurtPlayer, and chase them along the flow field of the player they keep with.

const bodiesOf = new WeakMap<TacticalState, PlayerState[]>();
const leads = new WeakMap<PlayerState, PlayerState>();
/** A companion this close to their player shares the player's chase field (no extra Dijkstra). */
const SHARE_FIELD = 30;

/** Set by tactical/companions.ts every step: the companions' bodies that are up and in this area. */
export function setCompanionBodies(t: TacticalState, bodies: PlayerState[], lead: PlayerState): void {
  bodiesOf.set(t, bodies);
  for (const b of bodies) leads.set(b, lead);
}

/** The companions' bodies in the field (empty without companions). */
export function companionBodies(state: GameState): readonly PlayerState[] {
  const t = state.tactical;
  const list = t ? bodiesOf.get(t) : undefined;
  return list ?? NONE;
}
const NONE: readonly PlayerState[] = Object.freeze([]);

/** Whose chase field a body uses: a companion near their player uses the player's. */
export function fieldBodyOf(p: PlayerState): PlayerState {
  const lead = leads.get(p);
  return lead && Math.hypot(lead.pos[0] - p.pos[0], lead.pos[2] - p.pos[2]) < SHARE_FIELD ? lead : p;
}

/** Is this one of the companions' bodies (not a player)? */
export function isCompanionBody(p: PlayerState): boolean {
  return (p.id ?? 0) < 0;
}
