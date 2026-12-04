// Time system: advances the clock, reports minute/hour/day boundaries, and owns the
// setSpeed / setMode commands.

import { hourOf } from '../core/time.ts';
import type { GameState, Speed } from '../core/types.ts';
import { BALANCE } from '../data/balance.ts';
import type { CommandHandlers, SimContext } from './system.ts';
import { presentIds } from './tactical/party.ts';

const T = BALANCE.time;

export interface TimeBoundaries {
  minute: boolean;
  hour: boolean;
  day: boolean;
}

/**
 * Advance game time by one fixed step. With the 60 Hz step at most one minute boundary can be
 * crossed per call; the loop is kept so larger dt values (headless bots) stay correct —
 * in that case the flags report "at least one".
 */
export function advanceTime(state: GameState, ctx: SimContext): TimeBoundaries {
  const time = state.time;
  const out: TimeBoundaries = { minute: false, hour: false, day: false };
  time.sub += ctx.dt / T.realSecondsPerGameMinute;
  while (time.sub >= 1) {
    time.sub -= 1;
    time.minute += 1;
    out.minute = true;
    if (time.minute >= T.minutesPerDay) {
      time.minute = 0;
      time.day += 1;
      out.day = true;
      ctx.emit({ type: 'dayStarted', day: time.day });
    }
    if (time.minute % 60 === 0) {
      out.hour = true;
      ctx.emit({ type: 'hourStarted', day: time.day, hour: hourOf(time.minute) });
    }
  }
  return out;
}

/** Keys of `markSeen` (08): short identifiers only, so that a save cannot grow without bound. */
const SEEN_KEY = /^[a-zA-Z0-9_.-]{1,32}$/;

export const timeCommands: CommandHandlers = {
  // Tutorial bookkeeping (08). Owned here because it belongs to no game domain.
  markSeen(state, cmd, ctx) {
    if (!SEEN_KEY.test(cmd.key)) {
      ctx.emit({ type: 'commandRejected', command: cmd.type, reason: 'badKey' });
      return;
    }
    state.flags[`seen.${cmd.key}`] = true;
  },

  setSpeed(state, cmd, ctx) {
    if (!T.speeds.includes(cmd.speed)) {
      ctx.emit({ type: 'commandRejected', command: cmd.type, reason: 'invalidSpeed' });
      return;
    }
    // x10 is reserved for the command / world layers. (MP3: a guest's view is its own; its page
    // asks for at most x3 while it is in the field.)
    const speed = state.mode === 'tactical' && cmd.pid === undefined && cmd.speed > T.maxTacticalSpeed ? T.maxTacticalSpeed : cmd.speed;
    if (state.mp) {
      // MP3: a vote; the clock follows only when everyone asks for the same speed.
      voteSpeed(state, ctx, state.player.id ?? state.mp.host, speed);
      return;
    }
    if (speed === state.time.speed) return;
    state.time.speed = speed;
    ctx.emit({ type: 'speedChanged', speed });
  },

  setMode(state, cmd, ctx) {
    if (cmd.mode === state.mode) return;
    // On the road there is no tactical map to return to (02): stay on the strategic layers.
    if (cmd.mode === 'tactical' && state.world.travel) {
      ctx.emit({ type: 'commandRejected', command: cmd.type, reason: 'travelling' });
      return;
    }
    const prev = state.mode;
    state.mode = cmd.mode;
    ctx.emit({ type: 'modeChanged', mode: cmd.mode, prev });
    if (state.mp) {
      // MP3: the host's own vote comes down to x3 in the field (the clock follows the votes).
      const own = String(state.player.id ?? state.mp.host);
      if (cmd.mode === 'tactical' && (state.mp.speeds[own] ?? 1) > T.maxTacticalSpeed) voteSpeed(state, ctx, Number(own), T.maxTacticalSpeed);
      return;
    }
    if (cmd.mode === 'tactical' && state.time.speed > T.maxTacticalSpeed) {
      state.time.speed = T.maxTacticalSpeed;
      ctx.emit({ type: 'speedChanged', speed: state.time.speed });
    }
  },
};

// ---------------------------------------------------------------------------------------------
// MP3: speed by agreement
// ---------------------------------------------------------------------------------------------

/** The speed this player asked for (multiplayer), or the clock's speed (single-player). */
export function chosenSpeed(state: GameState): Speed {
  const mp = state.mp;
  if (!mp) return state.time.speed;
  return mp.speeds[String(state.player.id ?? mp.host)] ?? 1;
}

/**
 * The speed the room runs at: what everyone present asked for when they all asked the same
 * (pausing included), otherwise x1.
 */
export function agreedSpeed(state: GameState): Speed {
  const mp = state.mp;
  if (!mp) return state.time.speed;
  const ids = presentIds(state);
  if (ids.length === 0) return 1;
  const first = mp.speeds[String(ids[0])] ?? 1;
  for (const id of ids) if ((mp.speeds[String(id)] ?? 1) !== first) return 1;
  return first;
}

/** Set the clock to the agreed speed (after a vote, or when someone joins or leaves). */
export function applyAgreedSpeed(state: GameState, ctx: Pick<SimContext, 'emit'>): void {
  if (!state.mp) return;
  const speed = agreedSpeed(state);
  if (speed === state.time.speed) return;
  state.time.speed = speed;
  ctx.emit({ type: 'speedChanged', speed });
}

/** Record player `id`'s choice and follow the agreement. */
export function voteSpeed(state: GameState, ctx: Pick<SimContext, 'emit'>, id: number, speed: Speed): void {
  const mp = state.mp;
  if (!mp) return;
  mp.speeds[String(id)] = speed;
  applyAgreedSpeed(state, ctx);
}
