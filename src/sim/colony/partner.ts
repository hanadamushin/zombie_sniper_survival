// N1: the protagonist's partner (docs/02_systems_spec.md §3.8). She is at the base from the first
// minute of a new game (never added to a game under way): no signing fee, the lowest wage, a little
// above average, and the trait `partner` (her morale falls half as fast, everyone at the base gets a
// little more each day while she lives there). She can die like anyone; her death weighs on everyone.
// Until the player has talked to her and named her she waits in front of the headquarters.

import type { GameState, Survivor } from '../../core/types.ts';
import { COLONY } from '../../data/colony.ts';
import { REST } from '../../data/rest.ts';
import { PARTNER_LOOKS } from '../../data/partner.ts';
import { ctxNow, logEntry, type ColonyCtx } from './stock.ts';
import { generateSurvivor, isHome } from './survivors.ts';
import { stream } from '../../core/rng.ts';
import type { SimContext } from '../system.ts';

const P = REST.partner;

/** The partner, alive (null: none in this game, or she has died). */
export function partnerOf(state: GameState): Survivor | null {
  return state.colony.survivors.find((s) => s.partner === true) ?? null;
}

/** The name she has until the player names her (one of the offered names, by the game's seed). */
export function defaultPartnerName(seed: number): string {
  return P.names[(seed >>> 0) % P.names.length]!;
}

/**
 * A new game (after beginAt): the partner joins the colony at the headquarters. Single-player and the
 * host of a multiplayer game (the guests' colony is the host's).
 */
export function addPartner(state: GameState): Survivor {
  const known = partnerOf(state);
  if (known) return known;
  const s = generateSurvivor(state, 'suburb', stream(state, 'colony.partner'));
  s.name = defaultPartnerName(state.seed);
  s.ath = P.stats.ath;
  s.kno = P.stats.kno;
  s.spd = P.stats.spd;
  s.sta = P.stats.sta;
  s.trait = 'partner';
  s.wage = COLONY.survivor.wageMin;
  s.job = P.job;
  s.morale = P.morale;
  s.partner = true;
  state.colony.survivors.push(s);
  return s;
}

/** The partner within reach of state.player, waiting to be named (the host's own player only). */
export function partnerInReach(state: GameState): { s: Survivor; dist: number } | null {
  if (state.flags.partnerNamed === true || state.flags.range) return null;
  // MP: she is the host's; a guest has nothing to say to her name.
  if (state.mp && state.player.id !== undefined && state.player.id !== state.mp.host) return null;
  const t = state.tactical;
  if (!t || t.cell !== state.world.homeCell || state.world.travel) return null;
  const s = partnerOf(state);
  if (!s || !isHome(s)) return null;
  const p = state.player.pos;
  const dist = Math.hypot(s.pos[0] - p[0], s.pos[1] - p[2]);
  return dist <= P.reach ? { s, dist } : null;
}

/** A name the player typed: trimmed, without control characters, at most REST.partner.nameMax characters. */
export function cleanName(name: string): string {
  // eslint-disable-next-line no-control-regex
  return [...name.replace(/[\u0000-\u001f\u007f]/g, '').trim()].slice(0, P.nameMax).join('');
}

/** The `renameSurvivor` command. Null, or why not. */
export function renameSurvivor(state: GameState, ctx: Pick<SimContext, 'emit' | 'grid'>, id: number, name: string): string | null {
  const s = state.colony.survivors.find((x) => x.id === id);
  if (!s) return 'unknownSurvivor';
  const next = cleanName(name);
  if (next.length === 0) return 'badName';
  const c: ColonyCtx = ctxNow(state, ctx.grid, ctx.emit);
  const first = s.partner === true && state.flags.partnerNamed !== true;
  const old = s.name;
  s.name = next;
  if (s.partner) state.flags.partnerNamed = true;
  if (first) logEntry(c, 'people', 'log.partnerNamed', { name: next });
  else if (old !== next) logEntry(c, 'people', 'log.renamed', { old, name: next });
  return null;
}

/** N2: which of the looks (data/partner.ts) a survivor has: the chosen one, or the first (old saves, anyone else). */
export function partnerLook(s: Pick<Survivor, 'look'> | null | undefined): number {
  const n = s?.look;
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < PARTNER_LOOKS ? n : 0;
}

/** N2: the `setPartnerLook` command. Null, or why not. */
export function setPartnerLook(state: GameState, id: number, look: number): string | null {
  const s = state.colony.survivors.find((x) => x.id === id);
  if (!s) return 'unknownSurvivor';
  if (!s.partner) return 'notPartner';
  if (!Number.isInteger(look) || look < 0 || look >= PARTNER_LOOKS) return 'badLook';
  s.look = look;
  return null;
}
