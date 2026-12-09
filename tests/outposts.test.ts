// G1: outposts that run themselves — moving people along the road, orders that need the player
// there, hunger and withdrawal, the fall, facilities gated by the base's research, the food supply
// line, the attack that waits for the player, the save.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../src/core/events.ts';
import { stream } from '../src/core/rng.ts';
import { deserialize, serialize } from '../src/core/save.ts';
import { toAbsMinutes } from '../src/core/time.ts';
import { createInitialState, emptyInputFrame, STATE_VERSION, type GameState, type JobId, type Outpost, type StaticGrid, type Survivor } from '../src/core/types.ts';
import { BALANCE } from '../src/data/balance.ts';
import { BUILD } from '../src/data/buildings.ts';
import { OUTPOST } from '../src/data/outposts.ts';
import { centreOf, hqOf } from '../src/sim/build/structures.ts';
import { ctxNow } from '../src/sim/colony/stock.ts';
import { generateSurvivor, homePopulation, populationCap } from '../src/sim/colony/survivors.ts';
import { createSim, type Sim } from '../src/sim/index.ts';
import { invalidateMods } from '../src/sim/research/modifiers.ts';
import { areaOf } from '../src/sim/tactical/area.ts';
import { assignRoles, facilityError, outpostFoodNeed, outpostsDay } from '../src/sim/world/autonomy.ts';
import { inbound, outpostAt, outpostCap, outpostDefense } from '../src/sim/world/garrison.ts';
import { cellDistance, parseGrid, type GridFile } from '../src/sim/world/grid.ts';
import { decodeScenario, initWorld } from '../src/sim/world/scenario.ts';
import { beginAt, findStartCandidates } from '../src/sim/world/start.ts';
import { findRoute } from '../src/sim/world/travel.ts';

const DATA = new URL('../public/data/', import.meta.url);
const grid: StaticGrid = parseGrid(JSON.parse(readFileSync(new URL('grid.json', DATA), 'utf8')) as GridFile);
const buf = readFileSync(new URL('infection_0.bin', DATA));
const scenario = decodeScenario(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
const DT = BALANCE.time.fixedStep;
const idle = emptyInputFrame();
const O_FALL = BUILD.outpost.fallFactor;

interface Rig {
  state: GameState;
  sim: Sim;
  events: GameEvent[];
  rejected: string[];
  run(seconds: number, until?: () => boolean): void;
  /** Let game minutes pass at once (the clock and the minute / hour / day hooks). */
  skip(minutes: number): void;
  add(job: JobId, over?: Partial<Survivor>): Survivor;
  /** Found an outpost two cells from the base (its first guard is added for it). */
  found(): Outpost;
  /** Put someone straight into an outpost (no road). */
  post(o: Outpost, s: Survivor): Survivor;
}

function rig(unlockAll = true, seed = 7): Rig {
  const state = createInitialState(seed, 1);
  if (unlockAll) state.flags.unlockAll = true;
  initWorld(state, grid, scenario);
  const start = findStartCandidates(state.world.cells, grid, stream(state, 'world.start'))[0]!;
  beginAt(state, grid, start.cell);
  state.mode = 'command';
  const sim = createSim({ grid });
  const events: GameEvent[] = [];
  const rejected: string[] = [];
  sim.events.onAny((e) => {
    events.push(e);
    if (e.type === 'commandRejected') rejected.push(`${e.command}:${e.reason}`);
  });
  sim.tick(state, DT, idle);
  state.world.cells.Z[start.cell] = 0;
  state.tactical!.zombies.length = 0;
  areaOf(state)!.dynamic.clear();
  state.player.hp = 1e9;
  const r: Rig = {
    state, sim, events, rejected,
    run(seconds, until) {
      for (let i = 0; i < Math.round(seconds / DT); i++) {
        sim.tick(state, DT, idle);
        if (until?.()) return;
      }
    },
    skip(minutes) {
      state.flags.skipMinutes = minutes;
      sim.tick(state, DT, idle);
    },
    add(job, over = {}) {
      const s: Survivor = { ...generateSurvivor(state, 'rural', stream(state, 'test.people')), ath: 5, kno: 5, spd: 5, sta: 5, trait: 'none', wage: 4, job, ...over };
      const [x, z] = centreOf(hqOf(state)!);
      s.pos = [x, z + 9];
      state.colony.survivors.push(s);
      return s;
    },
    found() {
      const home = state.world.homeCell!;
      const cell = grid.landIds.find((id) => cellDistance(grid, id, home) === 2 && findRoute(grid, home, id) !== null && !outpostAt(state, id))!;
      state.world.cells.Z[cell] = 5;
      state.world.cells.intel[cell] = 2;
      state.colony.stock.ears = Math.max(state.colony.stock.ears, 100);
      state.colony.stock.wood = Math.max(state.colony.stock.wood, 30);
      state.colony.stock.food = Math.max(state.colony.stock.food, 30);
      r.add('defense');
      sim.dispatch({ type: 'foundOutpost', cell });
      r.run(DT);
      return outpostAt(state, cell)!;
    },
    post(o, s) {
      s.location = { kind: 'outpost', id: o.id };
      s.task = null;
      o.garrison.push(s.id);
      return s;
    },
  };
  return r;
}

const ctxOf = (r: Rig) => ctxNow(r.state, grid, (e) => r.events.push(e));

describe('G1: outposts that run themselves', () => {
  it('people walk to an outpost along the road and back; the base counts only its own', () => {
    const r = rig();
    const { state, sim } = r;
    const o = r.found();
    expect(o.garrison).toHaveLength(1);
    expect(o.stock?.food).toBeGreaterThan(0); // the first guard took food along
    const people = [r.add('farming'), r.add('idle'), r.add('construction')];
    const before = homePopulation(state);
    for (const s of people) sim.dispatch({ type: 'assignGarrison', survivor: s.id, outpost: o.id });
    r.run(DT);
    expect(r.rejected).toEqual([]);
    for (const s of people) expect(s.location).toMatchObject({ kind: 'transit', to: o.id, cell: o.cell });
    // On the road: counted nowhere — not at the base, not at the outpost (but their place there is kept).
    expect(homePopulation(state)).toBe(before - 3);
    expect(o.garrison).toHaveLength(1);
    expect(inbound(state, o)).toBe(3);
    const minutes = (people[0]!.location as { arrive: number }).arrive - toAbsMinutes(state.time);
    const route = findRoute(grid, state.world.homeCell!, o.cell)!;
    expect(minutes).toBeGreaterThanOrEqual(route.minutes - 2);
    expect(minutes).toBeGreaterThan(120);
    r.skip(minutes - 5);
    expect(people[0]!.location.kind).toBe('transit');
    r.skip(10);
    for (const s of people) expect(s.location).toEqual({ kind: 'outpost', id: o.id });
    expect(o.garrison).toHaveLength(4);
    expect(people.every((s) => s.role !== undefined)).toBe(true);
    // The base's limit leaves the residents out: with the base full, posting people frees places.
    const cap = populationCap(state);
    while (homePopulation(state) < cap) r.add('idle');
    expect(state.colony.survivors.length).toBe(cap + 4);
    state.colony.candidates.push({ ...generateSurvivor(state, 'rural', stream(state, 'test.people')), fromCell: state.world.homeCell!, waitsUntilDay: state.time.day + 3 });
    const cand = state.colony.candidates.at(-1)!;
    sim.dispatch({ type: 'hire', candidate: cand.id });
    r.run(DT);
    expect(r.rejected).toEqual(['hire:popCap']);
    // Calling one of them back takes a place at the base at once (on the road home they count there).
    sim.dispatch({ type: 'assignGarrison', survivor: people[0]!.id, outpost: null });
    r.run(DT);
    expect(r.rejected).toEqual(['hire:popCap', 'assignGarrison:popCap']);
    o.facilities = { bunk: 1 }; // room for two more there
    const someone = state.colony.survivors.find((s) => s.location.kind === 'home' && s.status === 'ok')!;
    sim.dispatch({ type: 'assignGarrison', survivor: someone.id, outpost: o.id });
    r.run(DT);
    sim.dispatch({ type: 'hire', candidate: cand.id });
    r.run(DT);
    expect(r.rejected).toEqual(['hire:popCap', 'assignGarrison:popCap']);
    expect(state.colony.survivors.some((s) => s.id === cand.id)).toBe(true);
  });

  it('only a player standing in the cell gives an outpost orders; moving people works from anywhere', () => {
    const r = rig();
    const { state, sim } = r;
    const o = r.found();
    const s = r.add('idle');
    state.colony.candidates.push({ ...generateSurvivor(state, 'rural', stream(state, 'test.people')), fromCell: o.cell, waitsUntilDay: state.time.day + 3 });
    const cand = state.colony.candidates.at(-1)!;
    sim.dispatch({ type: 'outpostRoles', id: o.id, roles: { defense: 10, food: 10, scavenge: 10, build: 70 } });
    sim.dispatch({ type: 'outpostPriority', id: o.id, order: ['wall'] });
    sim.dispatch({ type: 'upgradeOutpost', id: o.id });
    sim.dispatch({ type: 'outpostHire', id: o.id, candidate: cand.id });
    sim.dispatch({ type: 'assignGarrison', survivor: s.id, outpost: o.id });
    r.run(DT);
    expect(r.rejected).toEqual(['outpostRoles:notPresent', 'outpostPriority:notPresent', 'upgradeOutpost:notPresent', 'outpostHire:notPresent']);
    expect(s.location.kind).toBe('transit');
    expect(o.roles).toEqual(OUTPOST.defaultRoles);
    // There (fast travel between stations): the same orders go through.
    sim.dispatch({ type: 'travel', to: o.cell, fast: true });
    r.run(600, () => state.world.travel === null && state.player.cell === o.cell);
    expect(state.player.cell).toBe(o.cell);
    r.rejected.length = 0;
    sim.dispatch({ type: 'outpostRoles', id: o.id, roles: { defense: 10, food: 10, scavenge: 10, build: 70 } });
    sim.dispatch({ type: 'outpostPriority', id: o.id, order: ['wall'] });
    sim.dispatch({ type: 'outpostHire', id: o.id, candidate: cand.id });
    r.run(DT);
    expect(r.rejected).toEqual([]);
    expect(o.roles!.build).toBe(70);
    expect(cand.location).toEqual({ kind: 'outpost', id: o.id });
    expect(o.garrison).toContain(cand.id);
  });

  it('hunger costs morale; after two hungry days some walk off (home first, else away for good)', () => {
    const r = rig();
    const { state } = r;
    const o = r.found();
    o.stock = {};
    state.colony.stock.food = 0; // nothing for the convoy to bring
    // Weak hands: hunting and gathering will not feed them.
    const weak = { ath: 1, kno: 1, spd: 1, sta: 1 };
    for (let i = 0; i < 3; i++) r.post(o, r.add('idle', weak));
    for (const id of o.garrison) Object.assign(state.colony.survivors.find((x) => x.id === id)!, weak, { morale: 60 });
    assignRoles(state, o);
    const people = o.garrison.map((id) => state.colony.survivors.find((x) => x.id === id)!);
    outpostsDay(ctxOf(r), [0]);
    expect(o.hungryDays).toBe(1);
    // Short of food (the little they gathered was not enough): morale falls like at the base.
    for (const s of people) expect(s.morale).toBeLessThanOrEqual(60 - 9);
    expect(r.events.some((e) => e.type === 'colonyLog' && e.text === 'log.outpostHungry')).toBe(true);
    outpostsDay(ctxOf(r), [0]);
    const left = people.filter((s) => s.location.kind === 'transit');
    expect(left).toHaveLength(2); // half of four
    for (const s of left) expect(s.location).toMatchObject({ kind: 'transit', to: null });
    expect(o.garrison).toHaveLength(2);
    expect(r.events.some((e) => e.type === 'outpostWithdrew' && e.n === 2)).toBe(true);
    // The base full and no other outpost: they leave for good (back into hiding there).
    const cap = populationCap(state);
    while (homePopulation(state) < cap) r.add('idle');
    o.hungryDays = OUTPOST.withdrawDays - 1;
    const H = state.world.cells.H[o.cell]!;
    const n = state.colony.survivors.length;
    outpostsDay(ctxOf(r), [0]);
    expect(state.colony.survivors.length).toBe(n - 1);
    expect(state.world.cells.H[o.cell]).toBe(H + 1);
    expect(r.events.some((e) => e.type === 'survivorLeft' && e.reason === 'outpost')).toBe(true);
  });

  it('a fall wrecks some facilities: residents die or flee, the stores are lost, the ruin stays', () => {
    const r = rig();
    const { state } = r;
    const o = r.found();
    o.tier = 3;
    o.facilities = { bunk: 3, wall: 3, field: 4, store: 2 };
    o.stock = { food: 50, wood: 40 };
    o.ammo = 200;
    for (let i = 0; i < 9; i++) r.post(o, r.add('idle'));
    assignRoles(state, o);
    const people = o.garrison.slice();
    const before = 12;
    const dead0 = state.colony.memorial.length;
    outpostsDay(ctxOf(r), [10000]);
    expect(outpostAt(state, o.cell)).toBe(o);
    const kept = Object.values(o.facilities!).reduce((a, b) => a + (b ?? 0), 0);
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThan(before);
    expect(o.garrison).toEqual([]);
    expect(o.stock).toEqual({});
    expect(o.ammo).toBe(0);
    expect(o.fallenDay).toBe(state.time.day);
    const dead = state.colony.memorial.length - dead0;
    const fled = state.colony.survivors.filter((s) => people.includes(s.id));
    expect(dead + fled.length).toBe(people.length);
    expect(dead).toBeGreaterThan(0);
    expect(fled.length).toBeGreaterThan(0);
    for (const s of fled) expect(s.location.kind).toBe('transit');
    expect(r.events.some((e) => e.type === 'outpostLost' && e.ruin === true)).toBe(true);
    // Empty, it falls again until nothing is left standing.
    for (let i = 0; i < 40 && outpostAt(state, o.cell); i++) outpostsDay(ctxOf(r), [10000]);
    expect(outpostAt(state, o.cell)).toBeUndefined();
  });

  it('only facilities the base has researched can be built', () => {
    const r = rig(false);
    const { state } = r;
    const o = r.found();
    o.stock = { wood: 60, metal: 10, food: 30 };
    for (let i = 0; i < 3; i++) r.post(o, r.add('idle'));
    expect(facilityError(state, o, 'field')).toBe('locked');
    expect(facilityError(state, o, 'bunk')).toBe('locked');
    expect(facilityError(state, o, 'watchtower')).toBe('locked');
    expect(facilityError(state, o, 'wall')).toBeNull();
    o.roles = { defense: 0, food: 0, scavenge: 0, build: 100 };
    assignRoles(state, o);
    for (let d = 0; d < 3; d++) outpostsDay(ctxOf(r), [0]);
    expect(o.facilities?.wall).toBe(1);
    expect(o.facilities?.field ?? 0).toBe(0);
    expect(o.facilities?.bunk ?? 0).toBe(0);
    // Farming researched at the base: the outpost may put up a field.
    state.research.done.push('A1');
    invalidateMods(state);
    expect(facilityError(state, o, 'field')).toBeNull();
    // An order to build what is still locked is refused (the player there).
    state.player.cell = o.cell;
    r.sim.dispatch({ type: 'outpostPriority', id: o.id, order: ['bunk'] });
    r.run(DT);
    expect(r.rejected).toContain('outpostPriority:locked');
  });

  it('residents feed themselves, build a field and a bunk, and the outpost holds more people', () => {
    const r = rig();
    const { state } = r;
    const o = r.found();
    for (let i = 0; i < 3; i++) r.post(o, r.add('idle'));
    o.stock = { ...o.stock, wood: 40 };
    o.priority = ['field', 'bunk'];
    o.roles = { defense: 25, food: 25, scavenge: 25, build: 25 };
    assignRoles(state, o);
    expect(outpostCap(o, state)).toBe(OUTPOST.popCap[0]);
    let made = 0;
    for (let d = 0; d < 6; d++) {
      outpostsDay(ctxOf(r), [0]);
      made += o.report!.food;
    }
    expect(made).toBeGreaterThan(0);
    expect(o.facilities?.field).toBe(1);
    expect(o.facilities?.bunk).toBe(1);
    expect(outpostCap(o, state)).toBe(OUTPOST.popCap[0] + 2);
    expect(o.hungryDays).toBe(0);
    expect(o.garrison).toHaveLength(4);
    // The defence counts the walls and every resident (the defenders in full).
    expect(outpostDefense(state, o)).toBeGreaterThan(12);
  });

  it('the supply line brings food before it runs out, no more than the carts take, and it rides on a convoy on the road', () => {
    const r = rig();
    const { state } = r;
    const o = r.found();
    o.tier = 3;
    for (let i = 0; i < 11; i++) r.post(o, r.add('idle'));
    const people = o.garrison.map((id) => state.colony.survivors.find((x) => x.id === id)!);
    // Everyone on guard: nobody makes food, so all of it comes down the road.
    const guard = (): void => people.forEach((s) => (s.role = 'defense'));
    const need = outpostFoodNeed(state, o);
    const carts = OUTPOST.supplyFoodBase + OUTPOST.supplyFoodPerTier * o.tier;
    expect(need).toBeGreaterThan(carts); // a big outpost eats more than the base sends
    o.stock = { food: 0 };
    state.colony.stock.food = 500;
    guard();
    outpostsDay(ctxOf(r), [0]); // two cells from the base: no delay, the food arrives today
    expect(state.colony.stock.food).toBeCloseTo(500 - carts, 5);
    expect(o.report!.eaten).toBeCloseTo(carts, 5);
    expect(o.hungryDays).toBe(1);
    // A convoy (ammunition) on the road: the food goes with it, and what is on it counts.
    o.hungryDays = 0;
    o.convoy = { day: state.time.day + 2, ammo: 5 };
    guard();
    outpostsDay(ctxOf(r), [0]);
    expect(o.convoy?.food).toBeCloseTo(carts, 5);
    o.hungryDays = 0;
    guard();
    outpostsDay(ctxOf(r), [0]);
    expect(o.convoy?.food).toBeCloseTo(carts, 5); // the carts are full
    // Enough at the outpost (more than a day): nothing goes.
    o.convoy = null;
    o.stock = { food: need * 3 };
    const food = state.colony.stock.food;
    guard();
    outpostsDay(ctxOf(r), [0]);
    expect(state.colony.stock.food).toBe(food);
    expect(o.hungryDays).toBe(0);
  });

  it('an attack waits a day while the player stands in the cell, and comes smaller for the zombies they shot', () => {
    const r = rig();
    const { state, sim } = r;
    const o = r.found();
    for (let i = 0; i < 3; i++) r.post(o, r.add('idle'));
    assignRoles(state, o);
    sim.dispatch({ type: 'travel', to: o.cell, fast: true });
    r.run(600, () => state.world.travel === null && state.player.cell === o.cell);
    expect(state.player.cell).toBe(o.cell);
    const defense = outpostDefense(state, o);
    const big = Math.ceil(defense * O_FALL * 1.6); // enough to take it
    state.world.cells.Z[o.cell] = 200;
    outpostsDay(ctxOf(r), [big]);
    expect(outpostAt(state, o.cell)).toBe(o);
    expect(o.garrison).toHaveLength(4);
    expect(o.held).toEqual({ n: big, z: 200 });
    expect(o.report!.held).toBe(true);
    expect(r.events.some((e) => e.type === 'colonyLog' && e.text === 'log.outpostAttackHeld')).toBe(true);
    // The player shot half the cell and left: the attack comes the next day, half as big — it holds.
    state.world.cells.Z[o.cell] = 100;
    state.player.cell = state.world.homeCell!;
    outpostsDay(ctxOf(r), [0]);
    expect(o.held).toBeNull();
    expect(o.report!.attack).toBeCloseTo(big / 2, 5);
    expect(big / 2).toBeLessThan(outpostDefense(state, o) * O_FALL);
    expect(o.garrison).toHaveLength(4);
    expect(o.fallenDay ?? null).toBeNull();
  });

  it('keeps an outpost\'s stores, facilities and roles in the save; a version-11 save gets none of them', () => {
    const r = rig();
    const { state } = r;
    const o = r.found();
    r.post(o, r.add('idle'));
    o.stock = { food: 12.5, wood: 33, metal: 4 };
    o.facilities = { wall: 1, field: 1 };
    o.building = { id: 'bunk', work: 7 };
    o.priority = ['store'];
    o.roles = { defense: 40, food: 30, scavenge: 20, build: 10 };
    assignRoles(state, o);
    const moving = r.add('idle');
    r.sim.dispatch({ type: 'assignGarrison', survivor: moving.id, outpost: o.id });
    r.run(DT);
    const back = deserialize(serialize(state));
    expect(back.version).toBe(STATE_VERSION);
    expect(STATE_VERSION).toBeGreaterThanOrEqual(12); // N1 raised it to 13
    expect(back.world.outposts[0]).toEqual(JSON.parse(JSON.stringify(o)));
    expect(back.colony.survivors.find((s) => s.id === moving.id)!.location).toEqual(moving.location);
    expect(back.colony.survivors.find((s) => s.id === o.garrison[1])!.role).toBe(state.colony.survivors.find((s) => s.id === o.garrison[1])!.role);
    // Version 11: outposts had only their ammunition.
    const old = JSON.parse(serialize(state)) as { version: number; world: { outposts: Record<string, unknown>[] } };
    old.version = 11;
    for (const x of old.world.outposts) for (const k of ['stock', 'roles', 'facilities', 'building', 'priority', 'hungryDays', 'threat', 'held', 'report']) delete x[k];
    const up = deserialize(JSON.stringify(old));
    expect(up.version).toBe(STATE_VERSION);
    expect(up.world.outposts[0]).toMatchObject({ ammo: o.ammo, stock: {}, facilities: {}, building: null, priority: [], roles: OUTPOST.defaultRoles });
  });
});
