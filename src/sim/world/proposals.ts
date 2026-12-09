// Journeys of the party: the `travel` command's checks and start, and (MP3) the proposals of a
// multiplayer game. Over the strategic map (the sea routes included, O1's Okinawa) and by boat to
// Hashima and back, the party only moves together: a player's choice becomes a proposal
// (`state.mp.proposal`) that every player present is asked about; once all of them have agreed the
// party sets out (the host's body leads, the others are brought beside it on arrival as before:
// tactical/peers.ts syncPeers). One refusal ends it; the proposer's refusal withdraws it.
//
// Proposals are made and voted by commands (`travel`, `mpVote`, E at a landing). They are settled
// unswapped — with `state.player` the host's own body — because the journey is the host's body's
// (sim/index.ts PARTY_COMMANDS run without the swap; a boat proposed by a guest's E is settled by
// the next world step).

import type { CellId, GameState, PartyProposal, StaticGrid } from '../../core/types.ts';
import { ctxNow, logEntry, withActor } from '../colony/stock.ts';
import type { SimContext } from '../system.ts';
import { party, presentIds, memberName } from '../tactical/party.ts';
import { isStation } from './outposts.ts';
import { boatMinutes, boatWay, takeBoat } from './stash.ts';
import { boardJeep, cannotDrive, tripFuel } from './jeep.ts';
import { findRoute, travelFactor, type Route, type TravelHow } from './travel.ts';

type Ctx = Pick<SimContext, 'emit' | 'grid'>;

export function worldReady(state: GameState, grid: StaticGrid | null): grid is StaticGrid {
  return grid !== null && state.world.gridW === grid.gridW && state.world.cells.Z.length === grid.gridW * grid.gridH;
}

/**
 * Can the party set out for `to` from where it is? The route, or why not (a `commandRejected` reason).
 * `how`: on foot, fast travel between stations (06), or by jeep (V1: it must stand in this cell, seat
 * every player and companion, and have the fuel).
 */
export function travelPlan(state: GameState, grid: StaticGrid | null, to: CellId, how: TravelHow): Route | string {
  if (!worldReady(state, grid)) return 'noMap';
  if (state.world.travel) return 'alreadyTravelling';
  // Fast travel (06): only between the base and outposts.
  if (how === true && !(isStation(state, state.player.cell) && isStation(state, to))) return 'notStation';
  const route = findRoute(grid, state.player.cell, to, how);
  if (!route || route.path.length < 2) return 'noRoute';
  if (how === 'jeep') {
    const why = cannotDrive(state, grid, route.path);
    if (why) return why;
  }
  return route;
}

/** Set out (the `travel` command; MP3: once the whole party agreed). Null, or why not. */
export function startTravel(state: GameState, ctx: Ctx, to: CellId, how: TravelHow): string | null {
  const route = travelPlan(state, ctx.grid, to, how);
  if (typeof route === 'string') return route;
  const from = state.player.cell;
  // V1: into the jeep — the fuel is spent now, the rescued without a seat stay here.
  if (how === 'jeep') boardJeep(ctxNow(state, ctx.grid, ctx.emit), ctx.grid!, route.path);
  state.world.travel = { from, to, path: route.path, progress: 0 };
  if (how === true) state.world.travel.fast = true;
  if (how === 'jeep') state.world.travel.jeep = true;
  ctx.emit({ type: 'travelStarted', from, to, minutes: route.minutes * travelFactor(state, how) });
  return null;
}

/** Does the route cross the sea anywhere (two cells in a row that are not neighbours)? */
function crossesSea(grid: StaticGrid, path: readonly CellId[]): boolean {
  const w = grid.gridW;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    if (Math.abs((a % w) - (b % w)) > 1 || Math.abs(Math.floor(a / w) - Math.floor(b / w)) > 1) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------------------------
// MP3: proposals
// ---------------------------------------------------------------------------------------------

/** A log line about the proposal itself (it names the players; no "who did it" prefix). */
function note(state: GameState, ctx: Ctx, text: string, params: Record<string, string | number>): void {
  withActor(undefined, () => logEntry(ctxNow(state, ctx.grid, ctx.emit), 'travel', text, params));
}

function open(state: GameState, ctx: Ctx, p: Omit<PartyProposal, 'id' | 'yes'>): string | null {
  const mp = state.mp!;
  const cur = mp.proposal;
  // One proposal at a time; its proposer may replace it with another.
  if (cur && cur.by !== p.by) return 'proposalOpen';
  const proposal: PartyProposal = { ...p, id: mp.nextProposal++, yes: [p.by] };
  mp.proposal = proposal;
  const name = memberName(state, p.by);
  if (p.kind === 'travel') note(state, ctx, p.jeep ? 'log.mpProposeJeep' : p.sea ? 'log.mpProposeSea' : 'log.mpProposeTravel', { name, cell: p.to, hours: Math.max(0.1, Math.round((p.minutes / 60) * 10) / 10), fuel: p.fuel ?? 0 });
  else note(state, ctx, p.boat === 'over' ? 'log.mpProposeBoatOver' : 'log.mpProposeBoatBack', { name });
  ctx.emit({ type: 'proposalMade', id: proposal.id, kind: p.kind, by: p.by, to: p.to });
  settleProposal(state, ctx);
  return null;
}

/** `travel` in a multiplayer game: ask everyone (`by` proposes and agrees). Null, or why not. */
export function proposeTravel(state: GameState, ctx: Ctx, by: number, to: CellId, how: TravelHow): string | null {
  if (!state.mp) return 'notInRoom';
  const route = travelPlan(state, ctx.grid, to, how);
  if (typeof route === 'string') return route;
  const minutes = Math.round(route.minutes * travelFactor(state, how));
  const p: Omit<PartyProposal, 'id' | 'yes'> = { kind: 'travel', by, to, minutes };
  if (how === true) p.fast = true;
  if (how === 'jeep') {
    // V1: 「ジープで」 — the fuel the drive burns is part of what is agreed to.
    p.jeep = true;
    p.fuel = tripFuel(state, ctx.grid!, route.path);
  }
  if (crossesSea(ctx.grid!, route.path)) p.sea = true;
  return open(state, ctx, p);
}

/** E at a landing in a multiplayer game: ask everyone to take the boat (run as the player who pressed E). */
export function proposeBoat(state: GameState, ctx: Ctx): string | null {
  const way = boatWay(state);
  if (!state.mp || !way) return 'noBoat';
  if (state.mp.proposal?.kind === 'boat' && state.mp.proposal.boat === way) return null; // asked already (E held at the landing)
  return open(state, ctx, { kind: 'boat', by: state.player.id ?? state.mp.host, to: state.tactical?.cell ?? state.player.cell, boat: way, minutes: boatMinutes() });
}

function end(state: GameState, ctx: Ctx, outcome: 'agreed' | 'refused' | 'withdrawn' | 'void', by: number | null): void {
  const p = state.mp?.proposal;
  if (!p) return;
  state.mp!.proposal = null;
  ctx.emit({ type: 'proposalEnded', id: p.id, outcome, by });
}

/** `mpVote`: player `by` agrees to / refuses proposal `id`. Null, or why not. */
export function voteProposal(state: GameState, ctx: Ctx, by: number, id: number, yes: boolean): string | null {
  const p = state.mp?.proposal;
  if (!p || p.id !== id) return 'noProposal';
  if (!yes) {
    const withdrawn = by === p.by;
    note(state, ctx, withdrawn ? 'log.mpWithdrawn' : 'log.mpRefused', { name: memberName(state, by) });
    end(state, ctx, withdrawn ? 'withdrawn' : 'refused', by);
    return null;
  }
  if (!p.yes.includes(by)) p.yes.push(by);
  settleProposal(state, ctx);
  return null;
}

/**
 * Has everyone present agreed? Then the party sets out. A proposal whose proposer has gone, or that
 * no longer applies (the party walked into another area), ends. Only with the host's own body in
 * `state.player` (otherwise the next world step settles it).
 */
export function settleProposal(state: GameState, ctx: Ctx): void {
  const mp = state.mp;
  const p = mp?.proposal;
  if (!mp || !p) return;
  if (state.player.id !== undefined && state.player.id !== mp.host) return; // run as a guest: later
  const ids = presentIds(state);
  if (!ids.includes(p.by)) {
    end(state, ctx, 'void', null);
    return;
  }
  if (p.kind === 'boat' && (state.tactical?.cell ?? -1) !== p.to) {
    end(state, ctx, 'void', null);
    return;
  }
  if (!ids.every((id) => p.yes.includes(id))) return;
  // Everyone agreed.
  withActor(undefined, () => {
    let why: string | null;
    if (p.kind === 'travel') why = startTravel(state, ctx, p.to, p.jeep ? 'jeep' : p.fast === true);
    else why = takeBoat(ctxNow(state, ctx.grid, ctx.emit), p.boat, party(state));
    if (why) {
      note(state, ctx, 'log.mpVoid', { why });
      end(state, ctx, 'void', null);
      return;
    }
    if (p.kind === 'travel') note(state, ctx, 'log.mpAgreedTravel', { cell: p.to });
    end(state, ctx, 'agreed', null);
  });
}
