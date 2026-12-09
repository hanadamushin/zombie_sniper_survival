// V1: the jeep and the people rescued far from the base — driving times and fuel, the jeep's place
// in the area, seats, rescue (protection -> candidates only by jeep), walking home, being left
// behind, saves and the migration from version 13.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../src/core/events.ts';
import { deserialize, serialize } from '../src/core/save.ts';
import { createInitialState, emptyInputFrame, STATE_VERSION, type CellId, type GameState, type InputFrame, type StaticGrid, type Survivor } from '../src/core/types.ts';
import { BALANCE } from '../src/data/balance.ts';
import { BUILD } from '../src/data/buildings.ts';
import { COMPANION } from '../src/data/companions.ts';
import { JEEP } from '../src/data/jeep.ts';
import { partnerWaitSpot } from '../src/sim/colony/ai.ts';
import { interactionAt } from '../src/sim/colony/encounters.ts';
import { bedSpots } from '../src/sim/colony/rest.ts';
import { followers, rescuedOf, waitingCells } from '../src/sim/colony/rescue.ts';
import { generateSurvivor } from '../src/sim/colony/survivors.ts';
import { stream } from '../src/core/rng.ts';
import { createSim, type Sim } from '../src/sim/index.ts';
import { invalidateMods } from '../src/sim/research/modifiers.ts';
import { areaOf } from '../src/sim/tactical/area.ts';
import { supportAt } from '../src/sim/tactical/collision.ts';
import { companionPoses, companionsOf } from '../src/sim/tactical/companions.ts';
import { parseGrid, type GridFile } from '../src/sim/world/grid.ts';
import { fuelAfter, fuelToPump, fuelOnHand, JEEP_REF, jeepInArea, seatsOf, tripFuel } from '../src/sim/world/jeep.ts';
import { decodeScenario, initWorld } from '../src/sim/world/scenario.ts';
import { beginAt } from '../src/sim/world/start.ts';
import { findRoute, legMinutes, travelFactor } from '../src/sim/world/travel.ts';

const DT = BALANCE.time.fixedStep;
const T = BALANCE.world.travel;
const input = (over: Partial<InputFrame> = {}): InputFrame => ({ ...emptyInputFrame(), ...over });

const DATA = new URL('../public/data/', import.meta.url);
const grid: StaticGrid = parseGrid(JSON.parse(readFileSync(new URL('grid.json', DATA), 'utf8')) as GridFile);
const scenario = (() => {
  const buf = readFileSync(new URL('infection_0.bin', DATA));
  return decodeScenario(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
})();

const W = grid.gridW;
const flat = (id: CellId): boolean => ['rural', 'forest', 'suburb'].includes(grid.cells[id]?.land ?? '');
/** A base cell with flat land east and south-east of it (no mountain surcharge on those legs). */
const HOME = grid.landIds.find((id) => flat(id) && flat(id + 1) && flat(id - 1) && flat(id + W) && flat(id + 1 + W) && flat(id + 2))!;
const EAST = HOME + 1;

interface Game {
  state: GameState;
  sim: Sim;
  events: GameEvent[];
  /** Game minutes (a second each at x1). */
  minutes(n: number, inp?: InputFrame): void;
  steps(n: number, inp?: InputFrame): void;
  rejected(command: string): string[];
  quiet(): void;
  /** Put the player beside the jeep (within reach of E). */
  atJeep(): void;
  /** Someone hides three steps from the player (`n` people come out). */
  hideout(n?: number): void;
  hire(n: number): Survivor[];
}

function newGame(seed = 5): Game {
  const state = createInitialState(seed, 1);
  initWorld(state, grid, scenario);
  beginAt(state, grid, HOME);
  const sim = createSim({ grid });
  const events: GameEvent[] = [];
  sim.events.tap((e) => events.push(e));
  sim.tick(state, DT, input());
  const g: Game = {
    state, sim, events,
    minutes(n, inp = input()) {
      for (let i = 0; i < n; i++) sim.tick(state, 1, inp);
    },
    steps(n, inp = input()) {
      for (let i = 0; i < n; i++) sim.tick(state, DT, inp);
    },
    rejected: (command) => events.flatMap((e) => (e.type === 'commandRejected' && e.command === command ? [e.reason] : [])),
    quiet() {
      const area = areaOf(state);
      if (!area || !state.tactical) return;
      for (const z of state.tactical.zombies) area.dynamic.remove(z.id);
      state.tactical.zombies.length = 0;
      state.tactical.reserve = 0;
      state.tactical.spawnT = 1e9;
    },
    atJeep() {
      const map = areaOf(state)!.map;
      const at = jeepInArea(state, map)!;
      const x = at.x + (at.rot % 2 === 0 ? JEEP.size.w : JEEP.size.l) / 2 + 1.2;
      state.player.pos = [x, supportAt(map, x, at.z, Infinity), at.z];
      state.player.vel = [0, 0, 0];
    },
    hideout(n = 1) {
      const t = state.tactical!;
      const p = state.player.pos;
      state.world.cells.H[t.cell] = Math.max(state.world.cells.H[t.cell] ?? 0, n + 5);
      // One person per hideout (the pair roll is the game's own): n hideouts on the spot.
      t.hideouts = Array.from({ length: n }, () => ({ spot: -1, pos: [p[0] + 1, p[2] + 1] as [number, number], met: false }));
    },
    hire(n) {
      const out: Survivor[] = [];
      for (let i = 0; i < n; i++) {
        const s = generateSurvivor(state, 'rural', stream(state, 'test.people'));
        s.pos = [state.player.pos[0] + 3, state.player.pos[2] + 3];
        state.colony.survivors.push(s);
        out.push(s);
      }
      return out;
    },
  };
  g.quiet();
  return g;
}

/** Talk to everyone hiding at the player's feet (E once per hideout). */
function talk(g: Game): void {
  for (let i = 0; i < 12 && (g.state.tactical?.hideouts ?? []).some((h) => !h.met); i++) {
    g.steps(1, input({ interact: true }));
    g.steps(1);
  }
}

/** Drive to `to` and let the journey finish; returns the game minutes it took. */
function drive(g: Game, to: CellId): number {
  const t0 = g.state.time.day * 1440 + g.state.time.minute;
  g.sim.dispatch({ type: 'travel', to, jeep: true });
  g.steps(1);
  for (let i = 0; i < 2000 && g.state.world.travel; i++) g.minutes(1);
  const took = g.state.time.day * 1440 + g.state.time.minute - t0;
  g.steps(2); // the area of the destination, the jeep parked
  g.quiet();
  return took;
}
function walk(g: Game, to: CellId): void {
  g.sim.dispatch({ type: 'travel', to });
  g.steps(1);
  for (let i = 0; i < 4000 && g.state.world.travel; i++) g.minutes(1);
  g.steps(2);
  g.quiet();
}

describe('jeep: time and fuel', () => {
  it('a land cell takes JEEP.minutesPerCell by car (diagonals and mountains more), a sea crossing what fast travel takes', () => {
    expect(legMinutes(grid, HOME, EAST, 'jeep')).toBe(JEEP.minutesPerCell);
    expect(legMinutes(grid, HOME, HOME + 1 + W, 'jeep')).toBeCloseTo(JEEP.minutesPerCell * T.diagonalFactor);
    const mountain = grid.landIds.find((id) => grid.cells[id]!.land === 'mountain' && grid.cells[id - 1]?.land === 'forest')!;
    expect(legMinutes(grid, mountain - 1, mountain, 'jeep')).toBeCloseTo(JEEP.minutesPerCell * T.mountainFactor);
    const link = grid.seaLinks![0]!;
    expect(legMinutes(grid, link.a, link.b, 'jeep')).toBeCloseTo((link.minutes * T.fastMinutesPerCell) / T.minutesPerCell);
    // Faster than walking and than fast travel, cell for cell.
    const far = HOME + 2;
    expect(findRoute(grid, HOME, far, 'jeep')!.minutes).toBeLessThan(findRoute(grid, HOME, far, true)!.minutes);
    expect(findRoute(grid, HOME, far, true)!.minutes).toBeLessThan(findRoute(grid, HOME, far)!.minutes);
  });

  it('fuel: one a land cell times the same factors, none at sea; vehicle maintenance (S7b) saves time and fuel of the car only', () => {
    const g = newGame();
    const { state } = g;
    expect(tripFuel(state, grid, [HOME, EAST])).toBe(JEEP.fuelPerCell);
    expect(tripFuel(state, grid, [HOME, EAST, EAST + 1])).toBe(2 * JEEP.fuelPerCell);
    expect(tripFuel(state, grid, [HOME, HOME + 1 + W])).toBeCloseTo(Math.round(JEEP.fuelPerCell * T.diagonalFactor * 10) / 10);
    const link = grid.seaLinks![0]!;
    expect(tripFuel(state, grid, [link.a, link.b])).toBe(0);
    expect(travelFactor(state, 'jeep')).toBe(1);
    state.research.done.push('S7b');
    invalidateMods(state);
    expect(travelFactor(state, 'jeep')).toBeCloseTo(0.7);
    expect(travelFactor(state)).toBeCloseTo(0.4); // walking keeps its own factor
    expect(tripFuel(state, grid, [HOME, EAST, EAST + 1])).toBeCloseTo(1.4);
  });
});

describe('jeep: in the area', () => {
  it('a new game has it beside the headquarters, with collision; E there asks for the strategic map', () => {
    const g = newGame();
    const { state } = g;
    const jeep = state.world.jeep!;
    expect(jeep.cell).toBe(HOME);
    expect(jeep.fuel).toBe(JEEP.startFuel);
    expect(jeep.pos).not.toBeNull();
    const map = areaOf(state)!.map;
    // West of the headquarters' wall, level with it; never inside it.
    const hqX0 = BUILD.start.hq[0] * map.tile;
    const hqZ = (BUILD.start.hq[1] + 1.5) * map.tile;
    expect(jeep.pos![0]).toBeLessThan(hqX0 - JEEP.size.w / 2);
    expect(Math.hypot(jeep.pos![0] - hqX0, jeep.pos![1] - hqZ)).toBeLessThan(20);
    // N1: clear of where the partner waits (outside the door) and of the headquarters' bed.
    const wait = partnerWaitSpot(state, [(BUILD.start.hq[0] + 1.5) * map.tile, hqZ]);
    expect(Math.hypot(jeep.pos![0] - wait[0], jeep.pos![1] - wait[1])).toBeGreaterThan(JEEP.reach + 6);
    for (const bed of bedSpots(state)) expect(Math.hypot(jeep.pos![0] - bed.pos[0], jeep.pos![1] - bed.pos[2])).toBeGreaterThan(JEEP.reach + 3);
    g.steps(2);
    const boxes = map.solids.filter((s) => s.ref === JEEP_REF);
    expect(boxes).toHaveLength(2);
    expect(boxes[0]!.y1 - boxes[0]!.y0).toBeCloseTo(JEEP.size.hood + 2);
    // Far from it: nothing to do with it. Beside it: E.
    expect(interactionAt(state)?.kind).not.toBe('jeep');
    g.atJeep();
    expect(interactionAt(state)?.kind).toBe('jeep');
    g.steps(1, input({ interact: true }));
    g.steps(1);
    expect(g.events.some((e) => e.type === 'jeepUsed')).toBe(true);
    // Walking into it is stopped by its body.
    const at = jeepInArea(state, map)!;
    state.player.pos = [at.x + JEEP.size.w / 2 + 1.5, state.player.pos[1], at.z];
    state.player.yaw = Math.PI / 2; // facing west, towards it
    g.steps(240, input({ moveZ: 1 }));
    expect(state.player.pos[0]).toBeGreaterThan(at.x + JEEP.size.w / 2 - 0.05);
  });

  it('something built where it stands makes it move aside', () => {
    const g = newGame();
    const { state } = g;
    const map = areaOf(state)!.map;
    const before = [...state.world.jeep!.pos!];
    const tx = Math.floor(before[0]! / map.tile);
    const ty = Math.floor(before[1]! / map.tile);
    state.build.structures.push({ id: state.nextId++, def: 'storage', tx, ty, rot: 0, hp: 1, progress: 0, delivered: {}, priority: 1 } as unknown as GameState['build']['structures'][number]);
    state.build.gridRev++;
    g.steps(2);
    const after = state.world.jeep!.pos!;
    expect(Math.hypot(after[0] - before[0]!, after[1] - before[1]!)).toBeGreaterThan(1);
  });
});

describe('jeep: travel', () => {
  it('drives to the next cell in car time, burns the fuel, and is there on arrival; walking leaves it behind', () => {
    const g = newGame();
    const { state } = g;
    state.colony.stock.fuel = 0;
    const took = drive(g, EAST);
    expect(state.player.cell).toBe(EAST);
    expect(took).toBe(JEEP.minutesPerCell);
    expect(state.world.jeep!.cell).toBe(EAST);
    expect(state.world.jeep!.fuel).toBe(JEEP.startFuel - JEEP.fuelPerCell);
    // Parked beside where the party gets out.
    const map = areaOf(state)!.map;
    const at = jeepInArea(state, map)!;
    expect(Math.hypot(at.x - map.spawn.edge[0], at.z - map.spawn.edge[1])).toBeLessThan(40);
    expect(map.solids.filter((s) => s.ref === JEEP_REF)).toHaveLength(2);
    // On foot back to the base: the jeep stays, and cannot be used from there.
    walk(g, HOME);
    expect(state.player.cell).toBe(HOME);
    expect(state.world.jeep!.cell).toBe(EAST);
    g.sim.dispatch({ type: 'travel', to: EAST, jeep: true });
    g.steps(1);
    expect(g.rejected('travel')).toEqual(['noJeep']);
    expect(areaOf(state)!.map.solids.some((s) => s.ref === JEEP_REF)).toBe(false);
  });

  it('no fuel, no drive; the packs and (at the base) the stores fill the tank', () => {
    const g = newGame();
    const { state } = g;
    state.world.jeep!.fuel = 0;
    state.colony.stock.fuel = 0;
    g.sim.dispatch({ type: 'travel', to: EAST, jeep: true });
    g.steps(1);
    expect(g.rejected('travel')).toEqual(['noFuel']);
    expect(state.world.travel).toBeNull();
    // At the base the stores fill it up (to the tank's size) before it leaves.
    state.colony.stock.fuel = 30;
    expect(fuelOnHand(state)).toBe(JEEP.tank);
    drive(g, EAST);
    expect(state.world.jeep!.fuel).toBe(JEEP.tank - JEEP.fuelPerCell);
    expect(state.colony.stock.fuel).toBe(30 - JEEP.tank);
    // Away from the base only the tank and the packs count.
    state.world.jeep!.fuel = 0;
    expect(fuelOnHand(state)).toBe(0);
    state.player.inv.fuel = 3;
    expect(fuelOnHand(state)).toBe(3);
    drive(g, HOME);
    expect(state.player.cell).toBe(HOME);
    expect(state.world.jeep!.fuel).toBe(0);
    expect(state.player.inv.fuel ?? 0).toBe(2);
  });

  it('an outpost has a pump too (the colony\'s stores); the tank is the most a drive can use', () => {
    const g = newGame();
    const { state } = g;
    state.colony.stock.fuel = 50;
    drive(g, EAST);
    state.world.jeep!.fuel = 0;
    expect(fuelOnHand(state)).toBe(0);
    expect(fuelToPump(state, grid, EAST)).toBe(JEEP.fuelPerCell);
    state.world.outposts.push({ id: state.nextId++, cell: EAST, tier: 1, ammo: 0, garrison: [], defense: 0 });
    expect(fuelOnHand(state)).toBe(JEEP.tank);
    expect(fuelToPump(state, grid, EAST)).toBe(0);
    const before = state.colony.stock.fuel;
    drive(g, HOME);
    expect(state.world.jeep!.fuel).toBe(JEEP.tank - JEEP.fuelPerCell);
    expect(state.colony.stock.fuel).toBe(before - JEEP.tank);
    // A drive longer than the tank holds cannot be made, whatever the stores hold.
    const far = grid.landIds.map((id) => findRoute(grid, HOME, id, 'jeep')).find((r) => r !== null && tripFuel(state, grid, r.path) > JEEP.tank + 2 && tripFuel(state, grid, r.path) < 50)!;
    g.events.length = 0;
    g.sim.dispatch({ type: 'travel', to: far.path[far.path.length - 1]!, jeep: true });
    g.steps(1);
    expect(g.rejected('travel')).toEqual(['noFuel']);
  });
});

describe('jeep: left dry', () => {
  it('the fuel a drive leaves and the way home takes; a can of fuel is walked out from the base and poured in at the jeep', () => {
    const g = newGame();
    const { state } = g;
    state.colony.stock.fuel = 0;
    const there = findRoute(grid, HOME, EAST, 'jeep')!;
    expect(fuelAfter(state, grid, there.path)).toBe(JEEP.startFuel - JEEP.fuelPerCell);
    expect(fuelToPump(state, grid, EAST)).toBe(JEEP.fuelPerCell);
    expect(fuelToPump(state, grid, HOME)).toBe(0);
    // With the stores it is filled up first.
    state.colony.stock.fuel = 100;
    expect(fuelAfter(state, grid, there.path)).toBe(JEEP.tank - JEEP.fuelPerCell);
    state.colony.stock.fuel = 0;
    drive(g, EAST);
    state.world.jeep!.fuel = 0;
    walk(g, HOME);
    // At the base, with the jeep elsewhere, the pack keeps a can; what is found beyond it goes to the stores.
    g.minutes(2);
    expect(state.player.inv.fuel ?? 0).toBe(0);
    state.colony.stock.fuel = 25;
    g.minutes(2);
    expect(state.player.inv.fuel).toBe(JEEP.can);
    expect(state.colony.stock.fuel).toBe(25 - JEEP.can);
    state.player.inv.fuel = JEEP.can + 4;
    g.minutes(2);
    expect(state.player.inv.fuel).toBe(JEEP.can);
    expect(state.colony.stock.fuel).toBe(25 - JEEP.can + 4);
    // Walked out to the jeep: E pours it in (and opens the map).
    walk(g, EAST);
    expect(state.player.inv.fuel).toBe(JEEP.can);
    g.atJeep();
    g.events.length = 0;
    g.steps(1, input({ interact: true }));
    g.steps(1);
    expect(state.world.jeep!.fuel).toBe(JEEP.can);
    expect(state.player.inv.fuel ?? 0).toBe(0);
    expect(g.events.some((e) => e.type === 'jeepUsed')).toBe(true);
    drive(g, HOME);
    expect(state.world.jeep!.cell).toBe(HOME);
    expect(state.world.jeep!.fuel).toBe(JEEP.can - JEEP.fuelPerCell);
    // The jeep is home: no can any more.
    state.player.inv.fuel = 3;
    g.minutes(2);
    expect(state.player.inv.fuel ?? 0).toBe(0);
  });
});

describe('rescue', () => {
  it('someone met far from the base is under protection, follows, and becomes a candidate when the jeep brings them home', () => {
    const g = newGame();
    const { state } = g;
    drive(g, EAST);
    g.hideout(1);
    talk(g);
    const saved = rescuedOf(state);
    expect(saved.length).toBeGreaterThanOrEqual(1);
    expect(state.colony.candidates).toHaveLength(0);
    expect(g.events.some((e) => e.type === 'rescued')).toBe(true);
    // They stand up beside the player and walk along (unarmed: no gun, hold fire).
    g.steps(120);
    const poses = companionPoses(state);
    expect(poses.filter((p) => p.civil)).toHaveLength(saved.length);
    const p = state.player.pos;
    for (const s of saved) expect(Math.hypot(s.party!.pos[0] - p[0], s.party!.pos[2] - p[2])).toBeLessThan(25);
    expect(companionsOf(state)).toHaveLength(0); // not companions
    const ids = saved.map((s) => s.id);
    drive(g, HOME);
    expect(rescuedOf(state)).toHaveLength(0);
    expect(state.colony.candidates.map((s) => s.id)).toEqual(ids);
    expect(state.colony.candidates.every((s) => s.fromCell === HOME && s.rescued === undefined && s.party === undefined)).toBe(true);
  });

  it('people met in the base cell are candidates at once, as before', () => {
    const g = newGame();
    const { state } = g;
    g.hideout(1);
    talk(g);
    expect(rescuedOf(state)).toHaveLength(0);
    expect(state.colony.candidates.length).toBeGreaterThanOrEqual(1);
  });

  it('walking home with them does not make them candidates, not even with E at the jeep at the base', () => {
    const g = newGame();
    const { state } = g;
    // The jeep stays at the base: out on foot, back on foot.
    walk(g, EAST);
    g.hideout(1);
    talk(g);
    const n = rescuedOf(state).length;
    expect(n).toBeGreaterThanOrEqual(1);
    walk(g, HOME);
    expect(state.colony.candidates).toHaveLength(0);
    expect(followers(state)).toHaveLength(n);
    expect(g.events.some((e) => e.type === 'rescuedWalked')).toBe(true);
    // E at the jeep beside the headquarters does not count as a drive (the owner's rule).
    g.atJeep();
    g.steps(1, input({ interact: true }));
    g.steps(1);
    expect(followers(state)).toHaveLength(n);
    expect(state.colony.candidates).toHaveLength(0);
  });

  it('seats: four companions and one rescued fill the jeep; the next one stays, waits, can be fetched, and leaves after some days', () => {
    const g = newGame();
    const { state } = g;
    state.colony.stock.ammo = 400;
    state.colony.stock.food = 80;
    state.colony.stock.fuel = 40;
    for (const s of g.hire(COMPANION.max)) g.sim.dispatch({ type: 'companion', survivor: s.id, on: true });
    g.steps(2);
    expect(companionsOf(state)).toHaveLength(COMPANION.max);
    expect(seatsOf(state)).toMatchObject({ crew: 5, rescued: 0, riding: 0, free: 1, over: 0 });
    drive(g, EAST);
    expect(state.player.cell).toBe(EAST);
    g.hideout(2);
    talk(g);
    // Exactly two under protection for the count below (a hideout may hold a pair).
    state.colony.rescued = rescuedOf(state).slice(0, 2);
    expect(rescuedOf(state)).toHaveLength(2);
    g.steps(60);
    expect(seatsOf(state)).toMatchObject({ crew: 5, rescued: 2, riding: 1, free: 0, over: 0 });
    const [first, second] = rescuedOf(state) as [Survivor, Survivor];
    const h0 = state.world.cells.H[EAST]!;
    drive(g, HOME);
    // The first rode along and is a candidate; the second waits where the jeep left.
    expect(state.colony.candidates.map((s) => s.id)).toEqual([first.id]);
    expect(rescuedOf(state).map((s) => s.id)).toEqual([second.id]);
    expect(second.party!.order).toBe('wait');
    expect(second.party!.cell).toBe(EAST);
    expect(g.events.some((e) => e.type === 'rescuedLeft' && e.n === 1 && e.cell === EAST)).toBe(true);
    expect(waitingCells(state)).toEqual([{ cell: EAST, n: 1, days: JEEP.waitDays }]);
    // Fetched: back there, they join again when the player comes near.
    drive(g, EAST);
    g.steps(2);
    const map = areaOf(state)!.map;
    state.player.pos = [second.party!.pos[0] + 2, supportAt(map, second.party!.pos[0] + 2, second.party!.pos[2], Infinity), second.party!.pos[2]];
    g.steps(3);
    expect(second.party!.order).toBe('follow');
    expect(second.rescued!.left).toBeUndefined();
    // Left again (the seat is taken by nobody now, but say they are left): after JEEP.waitDays they hide again.
    second.party!.order = 'wait';
    second.rescued!.left = state.time.day;
    drive(g, HOME);
    expect(rescuedOf(state)).toHaveLength(1);
    g.minutes(JEEP.waitDays * 1440 + 10);
    expect(rescuedOf(state)).toHaveLength(0);
    expect(state.world.cells.H[EAST]!).toBeGreaterThanOrEqual(h0 + 1 - 1e-9);
    expect(g.events.some((e) => e.type === 'rescuedLost' && e.reason === 'left')).toBe(true);
  });

  it('a party that does not fit cannot take the jeep (multiplayer: four players and three companions)', () => {
    const g = newGame();
    const { state } = g;
    state.colony.stock.fuel = 40;
    for (const s of g.hire(3)) g.sim.dispatch({ type: 'companion', survivor: s.id, on: true });
    g.steps(2);
    expect(seatsOf(state).over).toBe(0);
    // Four players present: 4 + 3 = 7 > 6.
    state.mp = { host: 1, members: { '1': { name: 'A' }, '2': { name: 'B' }, '3': { name: 'C' }, '4': { name: 'D' } }, speeds: {}, proposal: null, nextProposal: 1 };
    expect(seatsOf(state)).toMatchObject({ crew: 7, over: 1 });
    g.sim.dispatch({ type: 'travel', to: EAST, jeep: true });
    g.steps(1);
    expect(g.rejected('travel')).toEqual(['jeepSeats']);
    expect(state.mp.proposal).toBeNull();
  });

  it('the fallen player wakes at the base with the jeep; the rescued stay where it happened', () => {
    const g = newGame();
    const { state } = g;
    g.hire(1); // someone to carry the player home
    drive(g, EAST);
    g.hideout(1);
    talk(g);
    const n = rescuedOf(state).length;
    expect(n).toBeGreaterThanOrEqual(1);
    state.player.hp = 0;
    state.player.aim.deadT = 0.05;
    g.steps(20);
    expect(state.player.cell).toBe(HOME);
    expect(state.world.jeep!.cell).toBe(HOME);
    // Three days have passed: they are still waiting there for one more.
    expect(rescuedOf(state)).toHaveLength(n);
    expect(rescuedOf(state).every((s) => s.party!.order === 'wait' && s.party!.cell === EAST)).toBe(true);
    expect(state.colony.candidates).toHaveLength(0);
  });
});

describe('jeep: saves', () => {
  it('the jeep (cell, place, fuel) and the people under protection survive a save and load', () => {
    const g = newGame();
    const { state } = g;
    drive(g, EAST);
    g.hideout(1);
    talk(g);
    g.steps(30);
    const loaded = deserialize(serialize(state));
    expect(loaded.version).toBe(STATE_VERSION);
    expect(STATE_VERSION).toBeGreaterThanOrEqual(14); // B1 raised it to 15
    expect(loaded.world.jeep).toEqual(state.world.jeep);
    expect(loaded.world.jeep!.cell).toBe(EAST);
    expect(loaded.colony.rescued).toEqual(state.colony.rescued);
    expect(loaded.colony.rescued!.length).toBeGreaterThanOrEqual(1);
    // The loaded game goes on: they still follow, the jeep still stands and still drives.
    const sim = createSim({ grid });
    sim.tick(loaded, DT, input());
    sim.tick(loaded, DT, input());
    expect(companionPoses(loaded).filter((p) => p.civil)).toHaveLength(loaded.colony.rescued!.length);
    expect(areaOf(loaded)!.map.solids.filter((s) => s.ref === JEEP_REF)).toHaveLength(2);
  });

  it('a save from before the jeep (version 13) gets one beside its headquarters', () => {
    const g = newGame();
    const old = JSON.parse(serialize(g.state)) as { version: number; world: { jeep?: unknown; homeCell: number } };
    old.version = 13;
    delete old.world.jeep;
    const up = deserialize(JSON.stringify(old));
    expect(up.version).toBe(STATE_VERSION);
    expect(up.world.jeep).toEqual({ cell: old.world.homeCell, pos: null, fuel: JEEP.startFuel });
    expect(up.colony.rescued ?? []).toHaveLength(0);
    const sim = createSim({ grid });
    sim.tick(up, DT, input());
    expect(up.world.jeep!.pos).not.toBeNull();
  });
});
