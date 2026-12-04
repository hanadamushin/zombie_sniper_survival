// MP3: a multiplayer game moves and runs together — the speed everyone agreed on, proposals to move
// the party (strategic map, by boat), walking over an area's edge together, the raids with the party
// at home, hiring at twice the price, and the log saying who did what. The host's side (one sim, the
// guests' commands carry `pid`); single-player is covered by every other test file.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../src/core/events.ts';
import { createInitialState, emptyInputFrame, type GameState, type PeerFrame, type StaticGrid } from '../src/core/types.ts';
import type { Command } from '../src/core/commands.ts';
import { BALANCE } from '../src/data/balance.ts';
import { TACTICAL } from '../src/data/tactical.ts';
import { createSim, type Sim } from '../src/sim/index.ts';
import { generateSurvivor, signingFee, askedWage } from '../src/sim/colony/survivors.ts';
import { stream } from '../src/core/rng.ts';
import { BUILD } from '../src/data/buildings.ts';
import { wageDue } from '../src/sim/colony/economy.ts';
import { playerPresent, population } from '../src/sim/build/raids.ts';
import { areaOf, mapOf } from '../src/sim/tactical/area.ts';
import { supportAt } from '../src/sim/tactical/collision.ts';
import { partySize } from '../src/sim/tactical/party.ts';
import { agreedSpeed } from '../src/sim/time.ts';
import { parseGrid, type GridFile } from '../src/sim/world/grid.ts';
import { decodeScenario, initWorld } from '../src/sim/world/scenario.ts';
import { beginAt } from '../src/sim/world/start.ts';
import { TECH_LIST } from '../src/data/techs.ts';
import { startError } from '../src/sim/research/index.ts';

const DT = BALANCE.time.fixedStep;
const idle = emptyInputFrame();

const DATA = new URL('../public/data/', import.meta.url);
const grid: StaticGrid = parseGrid(JSON.parse(readFileSync(new URL('grid.json', DATA), 'utf8')) as GridFile);
const scenario = (() => {
  const buf = readFileSync(new URL('infection_0.bin', DATA));
  return decodeScenario(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
})();

const W = grid.gridW;
/** A rural or forest cell with land all round (east, west, north, south and the corners east). */
const INLAND = grid.landIds.find((id) => ['rural', 'forest'].includes(grid.cells[id]!.land) && grid.cells[id + 1] && grid.cells[id - 1] && grid.cells[id + W] && grid.cells[id - W] && grid.cells[id + 1 + W] && grid.cells[id + 1 - W])!;

interface Room {
  state: GameState;
  sim: Sim;
  events: GameEvent[];
  /** A command as player `pid` (1: the host's own) and one step. */
  as(pid: number, cmd: Command): void;
  run(seconds: number, frames?: Record<string, PeerFrame>): void;
  rejected(command: string): string[];
}

/** The host (1, "A") and `players - 1` guests ("B", "C", ...) in the game at INLAND (its base). */
function room(players = 3, seed = 12): Room {
  const state = createInitialState(seed, 1);
  initWorld(state, grid, scenario);
  beginAt(state, grid, INLAND);
  const sim = createSim({ grid });
  const events: GameEvent[] = [];
  sim.events.tap((e) => events.push(e));
  sim.dispatch({ type: 'mpSetup', self: 1, name: 'A' });
  for (let id = 2; id <= players; id++) sim.dispatch({ type: 'mpPeer', peer: id, name: String.fromCharCode(64 + id), online: true });
  sim.tick(state, DT, idle);
  sim.tick(state, DT, idle);
  state.tactical!.zombies.length = 0;
  areaOf(state)!.dynamic.clear();
  state.tactical!.spawnT = 1e9;
  const r: Room = {
    state, sim, events,
    as(pid, cmd) {
      sim.dispatch(pid === 1 ? cmd : { ...cmd, pid });
      sim.tick(state, DT, idle);
    },
    run(seconds, frames = {}) {
      for (let i = 0, n = Math.max(1, Math.round(seconds / DT)); i < n; i++) sim.tick(state, DT, idle, frames);
    },
    rejected: (command) => events.flatMap((e) => (e.type === 'commandRejected' && e.command === command ? [e.reason] : [])),
  };
  return r;
}

const HQX = BUILD.start.hq[0] + 1;
const HQY = BUILD.start.hq[1] + 1;

const peer = (g: Room, id: number) => (id === 1 ? g.state.player : g.state.players![String(id)]!);

describe('MP3: the speed is what everyone chose', () => {
  it('runs at x10 only when all three ask for it; anyone on x1 makes it x1; a pause needs everyone', () => {
    const g = room(3);
    g.state.mode = 'command';
    expect(g.state.mp!.speeds).toEqual({ '1': 1 });
    expect(g.state.time.speed).toBe(1);
    g.as(1, { type: 'setSpeed', speed: 10 });
    g.as(2, { type: 'setSpeed', speed: 10 });
    expect(g.state.time.speed).toBe(1); // C has not chosen (counts as x1)
    g.as(3, { type: 'setSpeed', speed: 10 });
    expect(g.state.mp!.speeds).toEqual({ '1': 10, '2': 10, '3': 10 });
    expect(g.state.time.speed).toBe(10);
    expect(g.events.some((e) => e.type === 'speedChanged' && e.speed === 10)).toBe(true);
    g.as(2, { type: 'setSpeed', speed: 1 });
    expect(g.state.time.speed).toBe(1);
    // x3 against x10: no agreement, x1.
    g.as(2, { type: 'setSpeed', speed: 3 });
    expect(agreedSpeed(g.state)).toBe(1);
    // Pause: only when all three pause.
    for (const id of [1, 2]) g.as(id, { type: 'setSpeed', speed: 0 });
    expect(g.state.time.speed).toBe(1);
    g.as(3, { type: 'setSpeed', speed: 0 });
    expect(g.state.time.speed).toBe(0);
    g.as(3, { type: 'setSpeed', speed: 3 });
    expect(g.state.time.speed).toBe(1);
  });

  it('a player who is away does not hold the room back; one who leaves takes the choice along', () => {
    const g = room(3);
    g.state.mode = 'command';
    g.as(1, { type: 'setSpeed', speed: 3 });
    g.as(2, { type: 'setSpeed', speed: 3 });
    expect(g.state.time.speed).toBe(1);
    g.sim.dispatch({ type: 'mpPeer', peer: 3, name: 'C', online: false });
    g.run(DT);
    expect(g.state.time.speed).toBe(3);
    g.sim.dispatch({ type: 'mpPeer', peer: 3, name: 'C', online: true });
    g.run(DT);
    expect(g.state.time.speed).toBe(1); // C is back, still on x1
    g.sim.dispatch({ type: 'mpPeer', peer: 3, name: 'C', online: false, gone: true });
    g.run(DT);
    expect(g.state.mp!.speeds['3']).toBeUndefined();
    expect(g.state.time.speed).toBe(3);
  });

  it('the host in the field asks for x3 at most (x10 is for the command and map layers)', () => {
    const g = room(2);
    g.state.mode = 'tactical';
    g.as(1, { type: 'setSpeed', speed: 10 });
    expect(g.state.mp!.speeds['1']).toBe(BALANCE.time.maxTacticalSpeed);
    // Into the field with x10 chosen: the choice drops to x3.
    g.state.mode = 'command';
    g.as(1, { type: 'setSpeed', speed: 10 });
    g.as(2, { type: 'setSpeed', speed: 10 });
    expect(g.state.time.speed).toBe(10);
    g.as(1, { type: 'setMode', mode: 'tactical' });
    expect(g.state.mp!.speeds['1']).toBe(3);
    expect(g.state.time.speed).toBe(1);
  });

  it('single-player is as before (no room, the speed set directly)', () => {
    const state = createInitialState(3, 1);
    initWorld(state, grid, scenario);
    beginAt(state, grid, INLAND);
    const sim = createSim({ grid });
    sim.tick(state, DT, idle);
    state.mode = 'command';
    sim.dispatch({ type: 'setSpeed', speed: 10 });
    sim.tick(state, DT, idle);
    expect(state.mp).toBeUndefined();
    expect(state.time.speed).toBe(10);
  });
});

describe('MP3: the party moves together on the strategic map', () => {
  const TO = INLAND + 1;

  it('a proposal waits for everyone; then all set out on the same route and arrive in the same area', () => {
    const g = room(3);
    g.as(2, { type: 'travel', to: TO });
    const p = g.state.mp!.proposal!;
    expect(p).toMatchObject({ kind: 'travel', by: 2, to: TO, yes: [2] });
    expect(p.minutes).toBeGreaterThan(0);
    expect(g.state.world.travel).toBeNull();
    expect(g.events.some((e) => e.type === 'proposalMade' && e.by === 2 && e.to === TO)).toBe(true);
    expect(g.state.colony.log.at(-1)).toMatchObject({ text: 'log.mpProposeTravel', params: { name: 'B', cell: TO } });
    g.as(1, { type: 'mpVote', id: p.id, yes: true });
    expect(g.state.world.travel).toBeNull();
    expect(g.state.mp!.proposal!.yes).toEqual([2, 1]);
    g.as(3, { type: 'mpVote', id: p.id, yes: true });
    expect(g.state.mp!.proposal).toBeNull();
    expect(g.state.world.travel).toMatchObject({ from: INLAND, to: TO });
    expect(g.events.some((e) => e.type === 'proposalEnded' && e.id === p.id && e.outcome === 'agreed')).toBe(true);
    expect(g.state.colony.log.some((e) => e.text === 'log.mpAgreedTravel')).toBe(true);
    for (let i = 0; i < 60 * 60 * 6 && g.state.world.travel; i++) g.sim.tick(g.state, DT, idle);
    g.run(3 * DT);
    expect(g.state.player.cell).toBe(TO);
    expect(g.state.tactical!.cell).toBe(TO);
    for (const id of [2, 3]) {
      const q = peer(g, id);
      expect(q.cell).toBe(TO);
      expect(Math.hypot(q.pos[0] - g.state.player.pos[0], q.pos[2] - g.state.player.pos[2])).toBeLessThan(BALANCE.multiplayer.joinOffset + 0.5);
    }
  });

  it('one refusal and nobody leaves; the proposer can withdraw; one proposal at a time', () => {
    const g = room(3);
    g.as(1, { type: 'travel', to: TO });
    const p = g.state.mp!.proposal!;
    g.as(2, { type: 'mpVote', id: p.id, yes: true });
    g.as(3, { type: 'travel', to: INLAND - 1 }); // another while one is open
    expect(g.rejected('travel')).toEqual(['proposalOpen']);
    expect(g.state.mp!.proposal!.id).toBe(p.id);
    g.as(3, { type: 'mpVote', id: p.id, yes: false });
    expect(g.state.mp!.proposal).toBeNull();
    expect(g.state.world.travel).toBeNull();
    expect(g.events.some((e) => e.type === 'proposalEnded' && e.outcome === 'refused' && e.by === 3)).toBe(true);
    expect(g.state.colony.log.at(-1)).toMatchObject({ text: 'log.mpRefused', params: { name: 'C' } });
    g.run(1);
    expect(g.state.world.travel).toBeNull();
    expect(g.state.player.cell).toBe(INLAND);
    // A vote on a finished proposal.
    g.as(2, { type: 'mpVote', id: p.id, yes: true });
    expect(g.rejected('mpVote')).toEqual(['noProposal']);
    // The proposer takes it back (and may replace it with another).
    g.as(2, { type: 'travel', to: TO });
    const q = g.state.mp!.proposal!;
    g.as(2, { type: 'travel', to: INLAND - 1 });
    expect(g.state.mp!.proposal!.to).toBe(INLAND - 1);
    expect(g.state.mp!.proposal!.id).toBeGreaterThan(q.id);
    g.as(2, { type: 'mpVote', id: g.state.mp!.proposal!.id, yes: false });
    expect(g.events.some((e) => e.type === 'proposalEnded' && e.outcome === 'withdrawn')).toBe(true);
    expect(g.state.world.travel).toBeNull();
  });

  it('a proposal ends when its proposer leaves; a member who is away is not waited for', () => {
    const g = room(3);
    g.as(3, { type: 'travel', to: TO });
    g.sim.dispatch({ type: 'mpPeer', peer: 3, name: 'C', online: false });
    g.run(DT);
    expect(g.state.mp!.proposal).toBeNull();
    expect(g.events.some((e) => e.type === 'proposalEnded' && e.outcome === 'void')).toBe(true);
    // C is away: A and B are the party.
    g.as(1, { type: 'travel', to: TO });
    g.as(2, { type: 'mpVote', id: g.state.mp!.proposal!.id, yes: true });
    expect(g.state.world.travel).not.toBeNull();
  });

  it('a route that cannot be taken is refused before anyone is asked', () => {
    const g = room(2);
    g.as(2, { type: 'travel', to: INLAND + 1, fast: true });
    expect(g.rejected('travel')).toEqual(['notStation']);
    expect(g.state.mp!.proposal).toBeNull();
  });
});

describe('MP3: over an area\'s edge together', () => {
  it('a guest who walks over the east edge takes everyone into the east neighbour', { timeout: 60_000 }, () => {
    const g = room(3);
    const S = TACTICAL.size;
    const map = mapOf(g.state)!;
    let z0 = 500;
    while (z0 < 900 && !map.walk[Math.floor(z0 / map.tile) * (S / map.tile) + S / map.tile - 2]) z0 += 4;
    const b = peer(g, 2);
    const x = S + 0.3;
    g.run(DT, { '2': { input: idle, warp: b.warp, pose: { pos: [x, supportAt(map, S - 1, z0, Infinity), z0], yaw: -Math.PI / 2, pitch: 0, stance: 'stand', scoped: false } } });
    expect(g.state.tactical!.cell).toBe(INLAND + 1);
    expect(g.state.player.cell).toBe(INLAND + 1);
    for (const id of [1, 2, 3]) expect(peer(g, id).cell).toBe(INLAND + 1);
    expect(b.pos[0]).toBeLessThan(1);
    for (const id of [1, 3]) {
      const q = peer(g, id);
      expect(q.pos[0]).toBeGreaterThanOrEqual(2);
      expect(Math.hypot(q.pos[0] - b.pos[0], q.pos[2] - b.pos[2])).toBeLessThan(BALANCE.multiplayer.joinOffset + 2.5);
    }
    expect(g.state.colony.log.at(-1)).toMatchObject({ text: 'log.mpCrossed', params: { name: 'B', cell: INLAND + 1 } });
    // Stale reports from B's page (before it took the new place) do not throw anyone back.
    g.run(DT, { '2': { input: idle, warp: (b.warp ?? 0) - 1, pose: { pos: [x, 0, z0], yaw: 0, pitch: 0, stance: 'stand', scoped: false } } });
    expect(g.state.tactical!.cell).toBe(INLAND + 1);
  });

  it('the host walking over brings the guests along', { timeout: 60_000 }, () => {
    const g = room(2);
    const S = TACTICAL.size;
    const map = mapOf(g.state)!;
    const z0 = S / 2;
    g.state.player.pos = [S + 0.2, supportAt(map, S - 1, z0, Infinity), z0];
    g.run(DT);
    expect(g.state.tactical!.cell).toBe(INLAND + 1);
    expect(peer(g, 2).cell).toBe(INLAND + 1);
    expect(Math.hypot(peer(g, 2).pos[0] - g.state.player.pos[0], peer(g, 2).pos[2] - g.state.player.pos[2])).toBeLessThan(BALANCE.multiplayer.joinOffset + 2.5);
    expect(g.state.colony.log.at(-1)).toMatchObject({ text: 'log.mpCrossed', params: { name: 'A' } });
  });
});

describe('MP3: the raids with the party at home', () => {
  it('the base is defended while any player at home stands; the party counts towards the size of the base', () => {
    const g = room(3);
    expect(partySize(g.state)).toBe(3);
    const home = g.state.colony.survivors.filter((s) => s.location.kind === 'home').length;
    expect(population(g.state)).toBe(3 + home);
    expect(playerPresent(g.state)).toBe(true);
    g.state.player.aim.deadT = 100; // the host is down; B and C fight on
    expect(playerPresent(g.state)).toBe(true);
    peer(g, 2).aim.deadT = 100;
    peer(g, 3).away = true;
    expect(playerPresent(g.state)).toBe(false);
  });
});

describe('MP3: the shared colony', () => {
  it('hiring costs more in a room (fee and wages, by player count), and the candidate shows it', () => {
    const g = room(2);
    const solo = createInitialState(12, 1);
    const s = generateSurvivor(solo, 'rural', stream(solo, 'test.people'));
    const mul = BALANCE.multiplayer.byPlayers.hire[2]!;
    expect(signingFee(s, g.state)).toBe(Math.max(1, Math.round(signingFee(s, solo) * mul)));
    expect(askedWage(g.state, s)).toBeCloseTo(s.wage * mul, 6);
    expect(askedWage(solo, s)).toBe(s.wage);
    expect(wageDue(g.state, s)).toBeCloseTo(wageDue(solo, s) * mul, 6);
    // B hires: the fee comes off the shared ears, the log says who.
    g.state.colony.candidates.push(s);
    g.state.colony.stock.ears = 1000;
    const before = g.state.colony.stock.ears;
    g.as(2, { type: 'hire', candidate: s.id });
    expect(g.state.colony.survivors.some((x) => x.id === s.id)).toBe(true);
    expect(before - g.state.colony.stock.ears).toBe(signingFee(s, g.state));
    const line = g.state.colony.log.find((e) => e.text === 'log.hired')!;
    expect(line.who).toBe('B');
    expect(line.params!.wage).toBeCloseTo(s.wage * mul, 6);
    expect(g.events.some((e) => e.type === 'colonyLog' && e.text === 'log.hired' && e.who === 'B')).toBe(true);
  });

  it('two players hiring the same candidate: the first command wins, the second is told', () => {
    const g = room(3);
    const s = generateSurvivor(g.state, 'rural', stream(g.state, 'test.people'));
    g.state.colony.candidates.push(s);
    g.state.colony.stock.ears = 1000;
    g.sim.dispatch({ type: 'hire', candidate: s.id, pid: 3 });
    g.sim.dispatch({ type: 'hire', candidate: s.id, pid: 2 });
    g.run(DT);
    expect(g.state.colony.survivors.filter((x) => x.id === s.id)).toHaveLength(1);
    expect(g.state.colony.log.find((e) => e.text === 'log.hired')!.who).toBe('C');
    expect(g.rejected('hire')).toHaveLength(1);
    expect(g.events.find((e) => e.type === 'commandRejected' && e.command === 'hire')!.pid).toBe(2);
  });

  it('jobs, blueprints and research by different players: one colony, and the log names each', () => {
    const g = room(3);
    const hired = generateSurvivor(g.state, 'rural', stream(g.state, 'test.people'));
    g.state.colony.candidates.push(hired);
    g.state.colony.stock.ears = 1000;
    g.as(1, { type: 'hire', candidate: hired.id });
    const worker = g.state.colony.survivors.find((x) => x.id === hired.id)!;
    g.as(3, { type: 'assignJob', survivor: worker.id, job: worker.job === 'farming' ? 'defense' : 'farming' });
    expect(g.state.colony.log.at(-1)).toMatchObject({ text: 'log.assigned', who: 'C', params: { job: worker.job } });
    // Research: the first node that can start.
    const tech = TECH_LIST.find((x) => startError(g.state, x.id) === null)!;
    g.as(2, { type: 'startResearch', id: tech.id });
    expect(g.state.research.active[tech.cat]?.id).toBe(tech.id);
    expect(g.state.colony.log.at(-1)).toMatchObject({ text: 'log.mpResearch', who: 'B', params: { tech: tech.id } });
    // The same again changes nothing and says nothing.
    const n = g.state.colony.log.length;
    g.as(2, { type: 'startResearch', id: tech.id });
    expect(g.state.colony.log.length).toBe(n);
    // A blueprint (the host's): a wall drawn tile by tile is one line.
    let placed = 0;
    for (let i = 0; i < 3; i++) {
      const before = g.state.build.structures.length;
      g.sim.dispatch({ type: 'placeBlueprint', def: 'palisade', tx: HQX - 6 + i, ty: HQY + 8, rot: 0 });
      g.run(DT);
      if (g.state.build.structures.length > before) placed++;
    }
    expect(placed).toBe(3);
    const line = [...g.state.colony.log].reverse().find((e) => e.text === 'log.mpPlaced')!;
    expect(line).toMatchObject({ who: 'A', params: { def: 'palisade', n: placed } });
  });

  it('single-player writes no names and no blueprint lines', () => {
    const state = createInitialState(12, 1);
    initWorld(state, grid, scenario);
    beginAt(state, grid, INLAND);
    const sim = createSim({ grid });
    sim.tick(state, DT, idle);
    const s = generateSurvivor(state, 'rural', stream(state, 'test.people'));
    state.colony.candidates.push(s);
    state.colony.stock.ears = 1000;
    sim.dispatch({ type: 'hire', candidate: s.id });
    sim.dispatch({ type: 'placeBlueprint', def: 'palisade', tx: HQX - 6, ty: HQY + 8, rot: 0 });
    sim.tick(state, DT, idle);
    expect(state.colony.log.every((e) => e.who === undefined)).toBe(true);
    expect(state.colony.log.some((e) => e.text === 'log.mpPlaced')).toBe(false);
    expect(state.colony.log.find((e) => e.text === 'log.hired')!.params!.wage).toBe(s.wage);
  });
});
