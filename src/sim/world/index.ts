// World layer: infection, travel, (later) supply, outposts, expeditions. Owner: 02, later 05/06.
//   step():   kills reported by the tactical layer reduce the cell's Z
//   minute(): journey progress
//   day():    one infection step; zombie inflow into the home cell accumulates in hordeMeter
// Pure helpers for other systems live next to this file: derive.ts (cell -> tactical parameters),
// travel.ts (routes), start.ts (start candidates), scenario.ts (bundled data), grid.ts (static map).
import { rand, stream } from '../../core/rng.ts';
import type { GameState } from '../../core/types.ts';
import { BALANCE } from '../../data/balance.ts';
import { BUILD } from '../../data/buildings.ts';
import type { System } from '../system.ts';
import { dangerOf, removeZombies } from './derive.ts';
import { stepInfection, type InfectionExtras } from './infection.ts';
import { ctxNow } from '../colony/stock.ts';
import { foundOutpost, upgradeOutpost } from './outposts.ts';
import { assignGarrison, hireAtOutpost, outpostsDay, setPriority, setRoles } from './autonomy.ts';
import { getMod } from '../research/modifiers.ts';
import { advanceTravel } from './travel.ts';
import { partyArrived } from './jeep.ts';
import { rescueDay } from '../colony/rescue.ts';
import { partySize } from '../tactical/party.ts';
import { proposeTravel, settleProposal, startTravel, voteProposal, worldReady } from './proposals.ts';
import { closedCells, conquestDay } from './conquest.ts';

/** Prey weight added by the player's settlements (spec §2.2: population x 2 counts as H). */
export function settlementAttraction(state: GameState): InfectionExtras {
  const P = BALANCE.infection;
  const perColonist = P.colonistAsH * P.wH;
  const attraction: { cell: number; weight: number }[] = [];
  const home = state.world.homeCell;
  if (home !== null) {
    const atHome = state.colony.survivors.filter((s) => s.status !== 'dead' && s.location.kind === 'home').length;
    attraction.push({ cell: home, weight: (atHome + partySize(state)) * perColonist }); // + the player (MP3: the players)
  }
  for (const outpost of state.world.outposts) attraction.push({ cell: outpost.cell, weight: outpost.garrison.length * perColonist });
  // Watched cells: the home base first, then every outpost in order (their inflow is the day's attack on them).
  return { attraction, watch: home !== null ? [home, ...state.world.outposts.map((o) => o.cell)] : [] };
}

export const worldSystem: System = {
  id: 'world',
  commands: {
    // MP3: in a multiplayer game a journey is proposed to everyone (sim/world/proposals.ts); it is
    // run unswapped (sim/index.ts PARTY_COMMANDS), from the party's cell, `cmd.pid` proposing.
    travel(state, cmd, ctx) {
      if (state.mp) {
        const reason = proposeTravel(state, ctx, cmd.pid ?? state.mp.host, cmd.to, cmd.jeep ? 'jeep' : cmd.fast === true);
        if (reason) ctx.emit({ type: 'commandRejected', command: 'travel', reason, pid: cmd.pid });
        return;
      }
      const reason = startTravel(state, ctx, cmd.to, cmd.jeep ? 'jeep' : cmd.fast === true);
      if (reason) ctx.emit({ type: 'commandRejected', command: 'travel', reason });
    },
    mpVote(state, cmd, ctx) {
      const reason = voteProposal(state, ctx, cmd.pid ?? state.mp?.host ?? 0, cmd.id, cmd.yes);
      if (reason) ctx.emit({ type: 'commandRejected', command: cmd.type, reason, pid: cmd.pid });
    },
    foundOutpost(state, cmd, ctx) {
      const reason = foundOutpost(ctxNow(state, ctx.grid, ctx.emit), cmd.cell);
      if (reason) ctx.emit({ type: 'commandRejected', command: cmd.type, reason });
    },
    upgradeOutpost(state, cmd, ctx) {
      const reason = upgradeOutpost(ctxNow(state, ctx.grid, ctx.emit), cmd.id);
      if (reason) ctx.emit({ type: 'commandRejected', command: cmd.type, reason });
    },
    assignGarrison(state, cmd, ctx) {
      const reason = assignGarrison(ctxNow(state, ctx.grid, ctx.emit), cmd.survivor, cmd.outpost);
      if (reason) ctx.emit({ type: 'commandRejected', command: cmd.type, reason });
    },
    // G1: given only by a player standing in the outpost's cell ('notPresent' otherwise).
    outpostRoles(state, cmd, ctx) {
      const reason = setRoles(ctxNow(state, ctx.grid, ctx.emit), cmd.id, cmd.roles);
      if (reason) ctx.emit({ type: 'commandRejected', command: cmd.type, reason });
    },
    outpostPriority(state, cmd, ctx) {
      const reason = setPriority(ctxNow(state, ctx.grid, ctx.emit), cmd.id, cmd.order);
      if (reason) ctx.emit({ type: 'commandRejected', command: cmd.type, reason });
    },
    outpostHire(state, cmd, ctx) {
      const reason = hireAtOutpost(ctxNow(state, ctx.grid, ctx.emit), cmd.id, cmd.candidate);
      if (reason) ctx.emit({ type: 'commandRejected', command: cmd.type, reason });
    },
  },

  step(state, ctx) {
    for (const e of ctx.prevEvents) {
      if (e.type === 'zombieKilled') removeZombies(state, state.player.cell, 1);
      // V1: walked over the edge into the base's / an outpost's cell with rescued people.
      else if (e.type === 'cellEntered' && e.walked) partyArrived(ctxNow(state, ctx.grid, ctx.emit), e.cell, false);
    }
    if (state.mp?.proposal) settleProposal(state, ctx); // MP3: someone left, or a guest's boat was agreed while swapped
  },

  minute(state, ctx) {
    if (!state.world.travel || !worldReady(state, ctx.grid)) return;
    let from = state.player.cell;
    const byJeep = state.world.travel.jeep === true;
    const { entered, arrived } = advanceTravel(state, ctx.grid);
    for (const cell of entered) {
      ctx.emit({ type: 'cellEntered', cell, from });
      from = cell;
      // Encounter hook: rolled here so the random stream is already in place; resolution comes later.
      const danger = dangerOf(state.world.cells.Z[cell] ?? 0);
      if (rand(stream(state, 'world.encounter')) < danger * BALANCE.world.travel.encounterScale) ctx.emit({ type: 'travelEncounter', cell, danger });
    }
    if (arrived) {
      ctx.emit({ type: 'travelArrived', cell: state.player.cell });
      // V1: the rescued who rode along are candidates at a station; those who walked are not.
      partyArrived(ctxNow(state, ctx.grid, ctx.emit), state.player.cell, byJeep);
    }
  },

  day(state, ctx) {
    if (!worldReady(state, ctx.grid)) return;
    // B1: nothing flows into a prefecture being cleared or conquered.
    const extras = settlementAttraction(state);
    extras.closed = closedCells(state, ctx.grid);
    const stats = stepInfection(state.world.cells, ctx.grid, state.time.day, extras, stream(state, 'world.infection'));
    const inflow = stats.inflow[0] ?? 0;
    // 09: a new settlement is found slowly — the meter takes a growing share of the inflow over the first days.
    const ramp = Math.min(1, Math.max(0, state.time.day - BALANCE.time.startDay) / BUILD.raid.hordeRampDays) ** BUILD.raid.hordeRampPower;
    state.world.hordeMeter += getMod(state, 'raid.hordeGain', inflow) * ramp; // difficulty, radio broadcasts (C6a)
    ctx.emit({ type: 'infectionStepped', day: state.time.day, homeInflow: inflow });
    outpostsDay(ctxNow(state, ctx.grid, ctx.emit), stats.inflow.slice(1));
    rescueDay(ctxNow(state, ctx.grid, ctx.emit)); // V1: the rescued who waited too long
    conquestDay(state, ctx.grid, ctx.emit); // B1: revival bases restock, prefectures clear
  },
};
