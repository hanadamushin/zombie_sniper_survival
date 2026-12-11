// N2: the partner's face from moment to moment — which expression, whether she blinks, whether she is
// talking. Read by her 3D body (render/tactical/partner/) and by the screens (hint line, people
// list, bubble), so that every face of hers shows the same thing.
//
// What shows (first that applies):
//   1. a reaction to something that just happened (events, real seconds; PARTNER.mood):
//      talked to -> smile; named -> smile; the player back after falling -> surprise, then smile;
//      hurt -> a start (surprise); a horde announced -> a start; the raid repelled / the morning -> smile;
//      the player walking up to her (the wave) -> smile
//   2. what is going on (the state): she is hurt or ill, the player beside her is badly hurt, a boss
//      is awake here, a raid is under way, a horde is coming -> worried; waiting for her name -> smile
//   3. otherwise her ordinary face.
// Nothing here changes the game; the clock is the wall clock (this is presentation, not simulation).

import type { EventBus } from '../core/events.ts';
import type { GameState, Survivor } from '../core/types.ts';
import { PARTNER } from '../data/partner.ts';
import { partnerOf } from '../sim/colony/partner.ts';
import { bossAwake } from '../sim/tactical/boss.ts';
import type { Expr, FaceState } from './face.ts';

export type MoodWhy =
  | 'idle' | 'talk' | 'named' | 'revived' | 'back' | 'hurt' | 'horde' | 'cheer' | 'morning' | 'greet'
  | 'injured' | 'playerHurt' | 'boss' | 'raid' | 'hordeComing' | 'call' | 'stage';

export interface Mood {
  expr: Expr;
  why: MoodWhy;
}

interface Reaction extends Mood {
  from: number;
  until: number;
}

const MD = PARTNER.mood;

/** What the events said lately (module state: one partner, one screen). */
const m = {
  reactions: [] as Reaction[],
  talkUntil: 0,
  blinkUntil: 0,
  nextBlink: 0,
  partner: -1,
  /** e2e / screenshots: a face held regardless of what happens (null: none). */
  stage: null as Partial<FaceState> | null,
};

/** Seconds on the wall clock (the moods and the blinks run on it). */
export function moodClock(): number {
  return performance.now() / 1000;
}

/** Show `expr` from `delay` s from now for `seconds` s. */
export function moodReact(expr: Expr, seconds: number, why: MoodWhy, delay = 0, now = moodClock()): void {
  m.reactions.push({ expr, why, from: now + delay, until: now + delay + seconds });
  if (m.reactions.length > 8) m.reactions.splice(0, m.reactions.length - 8);
}

/** She talks for `seconds` s (the mouth moves). */
export function moodTalk(seconds: number, now = moodClock()): void {
  m.talkUntil = Math.max(m.talkUntil, now + seconds);
}

/** A new line in her bubble: she says it (longer lines take longer). */
export function partnerSaid(line: string, now = moodClock()): void {
  moodTalk(Math.min(MD.talkMax, Math.max(MD.talkMin, [...line].length * MD.talkPerChar)), now);
}

/** Hooked to the event bus once (main.ts). */
export function watchPartnerMood(events: EventBus): void {
  events.on('partnerTalk', () => {
    moodReact('smile', MD.talk, 'talk');
    moodTalk(2.6);
  });
  events.on('colonyLog', (e) => {
    if (e.text === 'log.partnerNamed') {
      moodReact('smile', MD.named, 'named');
      moodTalk(2);
    }
  });
  events.on('playerRevived', () => {
    moodReact('surprise', MD.revivedSurprise, 'revived');
    moodReact('smile', MD.revivedSmile, 'back', MD.revivedSurprise);
  });
  events.on('survivorHurt', (e) => {
    if (e.id === m.partner) moodReact('surprise', MD.hurt, 'hurt');
  });
  events.on('companionHurt', (e) => {
    if (e.survivor === m.partner) moodReact('surprise', MD.hurt, 'hurt');
  });
  events.on('hordeWarning', () => moodReact('surprise', MD.horde, 'horde'));
  events.on('raidEnded', (e) => {
    if (e.repelled && !e.away) moodReact('smile', MD.cheer, 'cheer');
  });
  events.on('sleepEnded', (e) => {
    if (e.reason === 'morning') moodReact('smile', MD.morning, 'morning');
  });
}

/** A new or loaded game: nothing from the last one shows. */
export function resetPartnerMood(): void {
  m.reactions.length = 0;
  m.talkUntil = 0;
  m.partner = -1;
}

/** e2e / screenshots: hold a face (null lets her face follow what happens again). */
export function stagePartnerFace(face: Partial<FaceState> | null): void {
  m.stage = face;
}

/** Is she where the player is (the base while the player is there, or out with them)? */
function besidePlayer(state: GameState, s: Survivor): boolean {
  const t = state.tactical;
  if (!t || state.world.travel) return false;
  if (s.location.kind === 'party') return s.party?.cell === t.cell;
  return s.location.kind === 'home' && t.cell === state.world.homeCell;
}

/** Her expression now, and why (null: no partner, or she has died). */
export function partnerMood(state: GameState | null, now = moodClock()): Mood | null {
  const s = state ? partnerOf(state) : null;
  if (!state || !s || s.status === 'dead') return null;
  m.partner = s.id;
  if (m.stage?.expr) return { expr: m.stage.expr, why: 'stage' };
  // 1. The latest reaction under way.
  let best: Reaction | null = null;
  for (const r of m.reactions) if (r.from <= now && now < r.until && (!best || r.from >= best.from)) best = r;
  if (best) return { expr: best.expr, why: best.why };
  // 2. What is going on.
  if (s.status === 'injured' || s.status === 'infected' || s.hp < MD.hurtBelow) return { expr: 'worry', why: 'injured' };
  const here = besidePlayer(state, s);
  if (here && state.player.hp < MD.hurtBelow) return { expr: 'worry', why: 'playerHurt' };
  if (here && bossAwake(state.tactical)) return { expr: 'worry', why: 'boss' };
  if (state.build.raid) return { expr: 'worry', why: 'raid' };
  if (state.world.pendingHorde) return { expr: 'worry', why: 'hordeComing' };
  if (state.flags.partnerNamed !== true && s.location.kind === 'home') return { expr: 'smile', why: 'call' };
  return { expr: 'normal', why: 'idle' };
}

/** Is she talking now (her mouth moves)? */
export function partnerTalking(now = moodClock()): boolean {
  return now < m.talkUntil;
}

/**
 * Her face this moment: the mood, a blink now and then (`asleep`: eyes shut), the mouth opening and
 * shutting while she talks.
 */
export function partnerFace(state: GameState | null, asleep = false, now = moodClock()): FaceState {
  const mood = partnerMood(state, now);
  const expr = mood?.expr ?? 'normal';
  if (now >= m.nextBlink) {
    m.blinkUntil = now + PARTNER.blinkShut;
    m.nextBlink = now + PARTNER.blinkEvery + Math.random() * PARTNER.blinkJitter;
  }
  const talking = !asleep && now < m.talkUntil;
  const flap = Math.sin(now * Math.PI * 2 * PARTNER.talkHz) + 0.45 * Math.sin(now * Math.PI * 2 * 2.3 + 1);
  const face: FaceState = { expr: asleep ? 'normal' : expr, shut: asleep || now < m.blinkUntil, open: talking && flap > 0 };
  if (m.stage) return { ...face, ...m.stage };
  return face;
}
