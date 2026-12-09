// N1: sleeping through the night (docs/02_systems_spec.md §6.5).
//
// Beds: the headquarters' own (the bed in its bedroom), the beds the player builds (data/buildings.ts
// `bed`), and the visitors' cot of an outpost (sim/world/outposts.ts outpostBed). E at a bed lies down:
// from 19:00 to 4:30, once the night's attack is over or will not come. Alone the night passes at
// once; in a multiplayer game everyone present has to lie down (`MpState.beds`) — a player who walks
// away from the bed, drops out or dies has got up again.
//
// The night is not skipped but run faster: while `state.sleep` is set, every fixed step of the sim
// runs REST.bed.minutesPerStep game minutes through the minute / hour / day hooks of all systems
// (sim/index.ts, the same loop as the three days after a death, except that a raid is fought for real:
// `flags.skipping` is not set). Before each minute `wakeReason` looks for what ends the night: the
// morning (5:00), an attack on the base (the raid has begun, a horde was seen), an attack held back at
// the outpost one sleeps at (G1), or the player no longer being there.

import { bossAwake } from '../tactical/boss.ts';
import { revivalAt } from '../world/conquest.ts';
import { toAbsMinutes } from '../../core/time.ts';
import type { EntityId, GameState, PlayerState } from '../../core/types.ts';
import { BALANCE } from '../../data/balance.ts';
import { BUILD } from '../../data/buildings.ts';
import { REST } from '../../data/rest.ts';
import { getMod } from '../research/modifiers.ts';
import { blueprintOf, toWorld } from '../../gen/buildings/index.ts';
import type { TacticalMap } from '../../gen/index.ts';
import { basePlacement, centreOf, defOf, isBuilt } from '../build/structures.ts';
import type { SimContext } from '../system.ts';
import { mapOf } from '../tactical/area.ts';
import { heightAt } from '../tactical/collision.ts';
import { memberName, party, playerById, presentIds } from '../tactical/party.ts';
import { outpostAt } from '../world/garrison.ts';
import { outpostBed } from '../world/outposts.ts';
import { ctxNow, logEntry } from './stock.ts';

const B = REST.bed;
const DAY = BALANCE.time.minutesPerDay;
type Ctx = Pick<SimContext, 'emit' | 'grid'>;

/** A bed on the current map: where its sleeper stands, and the place it belongs to. */
export interface BedSpot {
  pos: [number, number, number];
  at: 'home' | EntityId;
  /** The structure it belongs to (the headquarters, a built bed); null for an outpost's cot. */
  structure: EntityId | null;
}

/** B1: where the cot of a revival base stands, from the middle of its camp (m). */
const REVIVAL_BED: readonly [number, number] = [4, 2.5];

const cache = new WeakMap<TacticalMap, { key: string; spots: BedSpot[] }>();

/** The beds of the area the player is in (none on the road, on the firing range, or where nobody lives). */
export function bedSpots(state: GameState): BedSpot[] {
  const map = mapOf(state);
  const t = state.tactical;
  if (!map || !t || state.flags.range || state.world.travel) return [];
  const home = map.params.isHome && t.cell === state.world.homeCell;
  const o = home ? undefined : outpostAt(state, t.cell);
  // B1: a revival base has a cot beside its tent.
  const base = home || o ? undefined : revivalAt(state, t.cell);
  if (!home && !o && !base) return [];
  const key = home ? `h:${state.build.gridRev}:${state.build.structures.length}:${map.placements.length}` : o ? `o:${o.id}` : `r:${base!.id}`;
  const known = cache.get(map);
  if (known && known.key === key) return known.spots;
  const spots: BedSpot[] = [];
  if (home) {
    for (const st of state.build.structures) {
      if (!isBuilt(st) || !defOf(st).sleep) continue;
      // An enterable building (the headquarters): the bed in its bedroom.
      // (A guest's map does not take the base's buildings in: the same placement, worked out here.)
      const p = map.placements.find((q) => q.structure === st.id) ?? basePlacement(map, st);
      const bed = p ? blueprintOf(p).search.find((s) => s.kind === 'bed') : undefined;
      if (p && bed) {
        const [x, z] = toWorld(p, bed.pos[0], bed.pos[2]);
        spots.push({ pos: [x, p.base + bed.pos[1], z], at: 'home', structure: st.id });
        continue;
      }
      // A cot of its own: stand beside it.
      const [cx, cz] = centreOf(st);
      spots.push({ pos: [cx, heightAt(map, cx, cz), cz], at: 'home', structure: st.id });
    }
  } else if (o) {
    const pos = outpostBed(map);
    if (pos) spots.push({ pos, at: o.id, structure: null });
  } else if (base) {
    const x = base.pos[0] + REVIVAL_BED[0];
    const z = base.pos[1] + REVIVAL_BED[1];
    spots.push({ pos: [x, heightAt(map, x, z), z], at: base.id, structure: null });
  }
  cache.set(map, { key, spots });
  return spots;
}

/** The bed within reach of player `p` (default: state.player), or null. */
export function bedInReach(state: GameState, p: PlayerState = state.player): (BedSpot & { dist: number }) | null {
  let best: (BedSpot & { dist: number }) | null = null;
  for (const b of bedSpots(state)) {
    if (Math.abs(b.pos[1] - p.pos[1]) > B.floorReach) continue;
    const dist = Math.hypot(b.pos[0] - p.pos[0], b.pos[2] - p.pos[2]);
    if (dist <= B.reach && (!best || dist < best.dist)) best = { ...b, dist };
  }
  return best;
}

/** Is player `p` still near a bed (the multiplayer vote lapses beyond REST.bed.leaveDist)? */
function nearBed(state: GameState, p: PlayerState): boolean {
  return bedSpots(state).some((b) => Math.abs(b.pos[1] - p.pos[1]) <= B.floorReach + 1 && Math.hypot(b.pos[0] - p.pos[0], b.pos[2] - p.pos[2]) <= B.leaveDist);
}

/** Within the hours a bed can be used (19:00 .. 4:30). */
export function bedHours(minute: number): boolean {
  return minute >= B.fromMinute || minute <= B.toMinute;
}

/**
 * Why nobody can sleep at `at` now (a `reject.<reason>` key), or null. At the base: no attack under
 * way, no horde reported, and tonight's approach (22:00) either over or not coming (nobody left in
 * the cell to come). At an outpost: no attack held back (G1).
 */
export function sleepBlocked(state: GameState, at: 'home' | EntityId): string | null {
  if (state.sleep) return 'bedAsleep';
  // B1: not with a prefecture boss awake in the area.
  if (bossAwake(state.tactical)) return 'bedBoss';
  const minute = state.time.minute;
  if (!bedHours(minute)) return 'bedNotNight';
  if (at === 'home') {
    if (state.build.raid) return 'bedRaid';
    if (state.world.pendingHorde?.warned) return 'bedHorde';
    const home = state.world.homeCell;
    const z = home === null ? 0 : (state.world.cells.Z[home] ?? 0);
    if (minute >= B.fromMinute && minute < BUILD.raid.nightHour * 60 && z > 0) return 'bedRaidComing';
    return null;
  }
  if (state.bosses?.bases.some((b) => b.id === at)) return null; // B1: a revival base: nobody comes for it
  const o = state.world.outposts.find((x) => x.id === at);
  if (!o) return 'bedNone';
  if (o.held) return 'bedOutpostAttack';
  return null;
}

/** The absolute minute of the next morning's REST.bed.wakeMinute. */
function nextMorning(state: GameState): number {
  const now = toAbsMinutes(state.time);
  const day = state.time.minute < B.wakeMinute ? state.time.day : state.time.day + 1;
  return Math.max(now + 1, day * DAY + B.wakeMinute);
}

function startSleep(state: GameState, ctx: Ctx, at: 'home' | EntityId): void {
  const from = toAbsMinutes(state.time);
  const until = nextMorning(state);
  state.sleep = { from, until, at, cell: state.player.cell };
  ctx.emit({ type: 'sleepStarted', until, at });
  logEntry(ctxNow(state, ctx.grid, ctx.emit), 'people', 'log.sleepStart', { hours: Math.round(((until - from) / 60) * 10) / 10 });
}

/** Health a night's sleep gives back an hour (T1: research `sleep.heal`, rest medicine S11). */
export function sleepHealPerHour(state: GameState): number {
  return getMod(state, 'sleep.heal', B.healPerHour);
}

function endSleep(state: GameState, ctx: Ctx, reason: 'morning' | 'raid' | 'horde' | 'outpost' | 'moved' | 'boss'): void {
  const sleep = state.sleep;
  if (!sleep) return;
  delete state.sleep;
  if (state.mp) state.mp.beds = [];
  const hours = Math.max(0, (toAbsMinutes(state.time) - sleep.from) / 60);
  // A night's sleep: some health back (MP: for everyone who slept).
  const heal = hours * sleepHealPerHour(state);
  for (const p of party(state)) if (!p.away && p.aim.deadT <= 0) p.hp = Math.min(BALANCE.player.hp, p.hp + heal);
  const c = ctxNow(state, ctx.grid, ctx.emit);
  ctx.emit({ type: 'sleepEnded', reason, day: state.time.day, minute: state.time.minute, hours: Math.round(hours * 10) / 10 });
  logEntry(c, reason === 'morning' ? 'people' : 'defense', reason === 'morning' ? 'log.sleepMorning' : 'log.sleepWoken', { reason, hours: Math.round(hours * 10) / 10 });
}

/** What ends the night now, or null to sleep on. */
export function wakeReason(state: GameState): 'morning' | 'raid' | 'horde' | 'outpost' | 'moved' | 'boss' | null {
  const sleep = state.sleep;
  if (!sleep) return null;
  if (state.world.travel || state.player.cell !== sleep.cell || state.flags.defeat) return 'moved';
  if (bossAwake(state.tactical)) return 'boss';
  if (sleep.at === 'home') {
    if (state.build.raid) return 'raid';
    if (state.world.pendingHorde?.warned) return 'horde';
  } else if (!state.bosses?.bases.some((b) => b.id === sleep.at)) {
    const o = state.world.outposts.find((x) => x.id === sleep.at);
    if (!o || o.held) return 'outpost';
  }
  if (toAbsMinutes(state.time) >= sleep.until) return 'morning';
  return null;
}

/**
 * One fixed step of a night in bed: up to REST.bed.minutesPerStep game minutes through `runMinute`
 * (sim/index.ts: the clock and every system's minute / hour / day hooks), stopping as soon as
 * something ends the night.
 */
export function sleepStep(state: GameState, ctx: Ctx, runMinute: () => void): void {
  for (let i = 0; i < B.minutesPerStep && state.sleep; i++) {
    const why = wakeReason(state);
    if (why) return endSleep(state, ctx, why);
    runMinute();
  }
  const why = wakeReason(state);
  if (why) endSleep(state, ctx, why);
}

/** Room id of state.player in a multiplayer game. */
const selfId = (state: GameState): number => state.player.id ?? state.mp!.host;

/**
 * E at a bed (state.player is whoever pressed it). Alone: sleep, or why not. In a multiplayer game:
 * lie down (or get up again); the night passes once everyone present lies down.
 */
export function useBed(state: GameState, ctx: Ctx, bed: BedSpot): string | null {
  if (!state.mp) {
    const why = sleepBlocked(state, bed.at);
    if (why) return why;
    startSleep(state, ctx, bed.at);
    return null;
  }
  const beds = (state.mp.beds ??= []);
  const id = selfId(state);
  const of = presentIds(state).length;
  if (beds.includes(id)) {
    state.mp.beds = beds.filter((x) => x !== id);
    ctx.emit({ type: 'sleepVote', by: id, on: false, n: state.mp.beds.length, of });
    return null;
  }
  const why = sleepBlocked(state, bed.at);
  if (why) return why;
  beds.push(id);
  ctx.emit({ type: 'sleepVote', by: id, on: true, n: beds.length, of });
  logEntry(ctxNow(state, ctx.grid, ctx.emit), 'people', 'log.sleepVote', { name: memberName(state, id), n: beds.length, of });
  settleBeds(state, ctx, bed.at);
  return null;
}

/** Everyone present in bed: the night passes. */
function settleBeds(state: GameState, ctx: Ctx, at: 'home' | EntityId): void {
  const mp = state.mp;
  if (!mp?.beds?.length || state.sleep) return;
  const present = presentIds(state);
  if (present.length === 0 || !present.every((id) => mp.beds!.includes(id))) return;
  if (sleepBlocked(state, at)) return;
  startSleep(state, ctx, at);
}

/**
 * Every step (multiplayer): the votes of players who left, fell, walked away from the bed — or of
 * everyone, once the night can no longer be slept through — lapse; when the rest are all in bed
 * (someone awake dropped out), the night passes.
 */
export function bedsStep(state: GameState, ctx: Ctx): void {
  const mp = state.mp;
  if (!mp?.beds?.length || state.sleep) return;
  const present = new Set(presentIds(state));
  const at = bedSpots(state)[0]?.at ?? null;
  const blocked = at === null || sleepBlocked(state, at) !== null;
  const keep = blocked ? [] : mp.beds.filter((id) => {
    const p = playerById(state, id);
    return present.has(id) && p !== null && p.aim.deadT <= 0 && nearBed(state, p);
  });
  if (keep.length !== mp.beds.length) {
    for (const id of mp.beds) if (!keep.includes(id)) ctx.emit({ type: 'sleepVote', by: id, on: false, n: keep.length, of: present.size });
    mp.beds = keep;
  }
  if (at !== null) settleBeds(state, ctx, at);
}
