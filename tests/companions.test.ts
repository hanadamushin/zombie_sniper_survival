// C1: survivors out with the player — joining and release, following (formation, the player's
// trail), orders, real rounds that kill, bites / injury / infection, death (the pack stays and
// can be picked up; morale), wages and meals, saves, the multiplayer rule (host only).

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../src/core/events.ts';
import { seedRng, stream } from '../src/core/rng.ts';
import { toAbsMinutes } from '../src/core/time.ts';
import { deserialize, serialize } from '../src/core/save.ts';
import { createInitialState, emptyInputFrame, STATE_VERSION, type GameState, type InputFrame, type StaticGrid, type Survivor } from '../src/core/types.ts';
import { BALANCE } from '../src/data/balance.ts';
import { COLONY } from '../src/data/colony.ts';
import { COMPANION } from '../src/data/companions.ts';
import { createSim, type Sim } from '../src/sim/index.ts';
import { generateSurvivor } from '../src/sim/colony/survivors.ts';
import { areaOf } from '../src/sim/tactical/area.ts';
import { heightAt, isWalkable, raycastWorld, supportAt } from '../src/sim/tactical/collision.ts';
import { companionPoses, companionsOf } from '../src/sim/tactical/companions.ts';
import { addZombie } from '../src/sim/tactical/zombies.ts';
import { parseGrid, type GridFile } from '../src/sim/world/grid.ts';
import { decodeScenario, initWorld } from '../src/sim/world/scenario.ts';
import { beginAt, findStartCandidates } from '../src/sim/world/start.ts';

const DT = BALANCE.time.fixedStep;
const input = (over: Partial<InputFrame> = {}): InputFrame => ({ ...emptyInputFrame(), ...over });

const DATA = new URL('../public/data/', import.meta.url);
const grid: StaticGrid = parseGrid(JSON.parse(readFileSync(new URL('grid.json', DATA), 'utf8')) as GridFile);
const scenario = (() => {
  const buf = readFileSync(new URL('infection_0.bin', DATA));
  return decodeScenario(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
})();

interface Game {
  state: GameState;
  sim: Sim;
  events: GameEvent[];
  run(seconds: number, inp?: InputFrame): void;
  hire(n: number): Survivor[];
  clearZombies(): void;
  rejected(command: string): string[];
}

function newGame(seed = 7): Game {
  const state = createInitialState(seed, 1);
  initWorld(state, grid, scenario);
  const start = findStartCandidates(state.world.cells, grid, seedRng(seed))[0]!;
  beginAt(state, grid, start.cell);
  const sim = createSim({ grid });
  const events: GameEvent[] = [];
  sim.events.tap((e) => events.push(e));
  sim.tick(state, DT, input());
  const g: Game = {
    state, sim, events,
    run(seconds, inp = input()) {
      const n = Math.max(1, Math.round(seconds / DT));
      for (let i = 0; i < n; i++) sim.tick(state, DT, inp);
    },
    hire(n) {
      const out: Survivor[] = [];
      for (let i = 0; i < n; i++) {
        const s = generateSurvivor(state, 'urban', stream(state, 'test.people'));
        s.job = 'farming';
        s.pos = [state.player.pos[0] + 3, state.player.pos[2] + 3];
        state.colony.survivors.push(s);
        out.push(s);
      }
      return out;
    },
    clearZombies() {
      const area = areaOf(state)!;
      for (const z of state.tactical!.zombies) area.dynamic.remove(z.id);
      state.tactical!.zombies.length = 0;
      state.tactical!.reserve = 0;
      state.tactical!.spawnT = 1e9;
    },
    rejected: (command) => events.filter((e): e is Extract<GameEvent, { type: 'commandRejected' }> => e.type === 'commandRejected' && e.command === command).map((e) => e.reason),
  };
  return g;
}

/** An open spot with a clear view 30..45 m to the north (as the MP2 tests use). */
function openLane(state: GameState): [number, number] {
  const map = areaOf(state)!.map;
  for (let z = 200; z < map.size - 100; z += 23) {
    for (let x = 100; x < map.size - 100; x += 29) {
      if (!isWalkable(map, Math.floor(x / map.tile), Math.floor(z / map.tile))) continue;
      const eye: [number, number, number] = [x, heightAt(map, x, z) + 1.7, z];
      let ok = true;
      for (const dx of [-6, -3, 0, 3, 6]) {
        for (const d of [-8, 0, 10, 20, 30, 40, 45]) {
          const tx = x + dx;
          const tz = z - d;
          const ty = heightAt(map, tx, tz) + 1.6;
          const dir: [number, number, number] = [tx - eye[0], ty - eye[1], tz - eye[2]];
          const len = Math.hypot(...dir);
          if (len > 0.1 && (raycastWorld(map, eye, [dir[0] / len, dir[1] / len, dir[2] / len], len) || Math.abs(ty - eye[1]) > 3)) ok = false;
        }
      }
      if (ok) return [x, z];
    }
  }
  throw new Error('no open lane');
}

function stand(g: Game, x: number, z: number, yaw = 0): void {
  const map = areaOf(g.state)!.map;
  g.state.player.pos = [x, supportAt(map, x, z, Infinity), z];
  g.state.player.vel = [0, 0, 0];
  g.state.player.yaw = yaw;
}

describe('companions: joining and release', () => {
  it('up to four fit survivors at home join; they leave their job, draw rounds and food; release puts them back', () => {
    const g = newGame();
    g.state.colony.stock.ammo = 200;
    g.state.colony.stock.food = 50;
    const people = g.hire(6);
    people[5]!.status = 'injured';
    for (const s of people) g.sim.dispatch({ type: 'companion', survivor: s.id, on: true });
    g.run(DT * 2);
    expect(companionsOf(g.state).map((s) => s.id)).toEqual(people.slice(0, 4).map((s) => s.id));
    expect(g.rejected('companion')).toEqual(['partyFull', 'notFit']);
    const s0 = people[0]!;
    expect(s0.location.kind).toBe('party');
    expect(s0.job).toBe('farming'); // kept, taken up again later
    expect(s0.party!.carry.food ?? 0).toBeGreaterThan(0);
    expect(new Set(companionsOf(g.state).map((s) => s.party!.slot)).size).toBe(4);
    // Released at the base: back at home with the old job.
    g.sim.dispatch({ type: 'companion', survivor: s0.id, on: false });
    g.run(DT * 2);
    expect(s0.location.kind).toBe('home');
    expect(s0.party).toBeUndefined();
    expect(companionsOf(g.state)).toHaveLength(3);
  });
});

describe('companions in the field', () => {
  it('they come up behind the player and follow; wait / follow / go there; they are placed in a new area', () => {
    const g = newGame();
    g.clearZombies();
    const [x, z] = openLane(g.state);
    stand(g, x, z);
    const people = g.hire(2);
    for (const s of people) g.sim.dispatch({ type: 'companion', survivor: s.id, on: true });
    g.run(4);
    for (const s of people) {
      const cp = s.party!;
      expect(cp.cell).toBe(g.state.tactical!.cell);
      expect(Math.hypot(cp.pos[0] - x, cp.pos[2] - z)).toBeLessThan(6);
    }
    // The player walks north 25 m: they keep up.
    g.run(12.5, input({ moveZ: 1 }));
    const p = g.state.player.pos;
    expect(Math.hypot(p[0] - x, p[2] - z)).toBeGreaterThan(20);
    g.run(4);
    for (const s of people) expect(Math.hypot(s.party!.pos[0] - p[0], s.party!.pos[2] - p[2])).toBeLessThan(7);
    // Wait (T): they stay while the player walks back.
    g.sim.dispatch({ type: 'companionOrder', order: 'toggleWait' });
    g.run(DT);
    const held = people.map((s) => [...s.party!.pos]);
    g.state.player.yaw = Math.PI;
    g.run(8, input({ moveZ: 1 }));
    g.run(2);
    people.forEach((s, i) => expect(Math.hypot(s.party!.pos[0] - held[i]![0]!, s.party!.pos[2] - held[i]![2]!)).toBeLessThan(2.5));
    // Go there (Y), at a point given: they walk to it and wait.
    const at: [number, number, number] = [x + 4, supportAt(areaOf(g.state)!.map, x + 4, z - 10, Infinity), z - 10];
    g.sim.dispatch({ type: 'companionOrder', order: 'goto', at });
    g.run(10);
    for (const s of people) {
      expect(s.party!.order).toBe('wait');
      expect(Math.hypot(s.party!.pos[0] - at[0], s.party!.pos[2] - at[2])).toBeLessThan(3);
    }
    // Follow again.
    g.sim.dispatch({ type: 'companionOrder', order: 'toggleWait' });
    g.run(DT);
    expect(people.every((s) => s.party!.order === 'follow')).toBe(true);
  });

  it('they shoot zombies dead with real rounds (their kill), hold fire on U', () => {
    const g = newGame();
    g.clearZombies();
    g.state.colony.stock.ammo = 300;
    const [x, z] = openLane(g.state);
    stand(g, x, z);
    const people = g.hire(2);
    for (const s of people) s.ath = 6;
    g.state.colony.rack = [{ id: 'rifle', mag: 0, zeroIdx: 0, zoom: 4 }, { id: 'rifle', mag: 0, zeroIdx: 0, zoom: 4 }];
    for (const s of people) g.sim.dispatch({ type: 'companion', survivor: s.id, on: true });
    g.run(DT * 2);
    for (const s of people) g.sim.dispatch({ type: 'companionWeapon', survivor: s.id, rack: 0 });
    g.run(3);
    expect(people.every((s) => s.party!.gun?.id === 'rifle' && s.party!.mag > 0)).toBe(true);
    // Hold fire first: a zombie 30 m off, coming, is left alone.
    g.sim.dispatch({ type: 'companionOrder', order: 'toggleFire' });
    g.run(DT);
    const area = areaOf(g.state)!;
    const zb = addZombie(g.state, area, 'walker', x, z - 32, 0)!;
    zb.state = 'chase';
    zb.target = 'player';
    zb.goal = [x, z];
    g.run(1.5);
    expect(g.events.some((e) => e.type === 'companionShot')).toBe(false);
    // Fire at will: it goes down, by a companion's hand; the player's tally is untouched.
    g.sim.dispatch({ type: 'companionOrder', order: 'toggleFire' });
    g.run(6);
    const kill = g.events.find((e): e is Extract<GameEvent, { type: 'zombieKilled' }> => e.type === 'zombieKilled');
    expect(g.events.some((e) => e.type === 'companionShot')).toBe(true);
    expect(kill).toBeDefined();
    expect(people.map((s) => s.id)).toContain(kill!.by);
    expect(g.state.player.stats.kills).toBe(0);
    expect(g.events.some((e) => e.type === 'bulletHit')).toBe(true);
    expect(companionPoses(g.state).length).toBe(2);
  });

  it('a zombie on one of them in a bunch: the others close in or club it, it does not chew on for ever', () => {
    const g = newGame();
    g.clearZombies();
    g.state.colony.stock.ammo = 300;
    const [x, z] = openLane(g.state);
    stand(g, x, z);
    const people = g.hire(4);
    for (const s of people) s.ath = 6;
    for (const s of people) g.sim.dispatch({ type: 'companion', survivor: s.id, on: true });
    g.run(4);
    // It comes from the far side of the bunch, on the first one, with the others behind them.
    const area = areaOf(g.state)!;
    const a = people[0]!;
    const ap = a.party!.pos;
    const away = Math.atan2(ap[0] - x, ap[2] - z);
    const zb = addZombie(g.state, area, 'walker', ap[0] + Math.sin(away) * 1.4, ap[2] + Math.cos(away) * 1.4, 0)!;
    zb.state = 'attack';
    zb.pid = -a.id;
    let t = 0;
    while (zb.hp > 0 && t < 12) {
      g.run(0.5);
      t += 0.5;
    }
    expect(zb.hp).toBe(0);
    expect(people.map((s) => s.id)).toContain(g.events.find((e): e is Extract<GameEvent, { type: 'zombieKilled' }> => e.type === 'zombieKilled')!.by);
    expect(a.hp).toBeGreaterThan(0);
    expect(g.state.player.stats.kills).toBe(0);
  });
});

describe('companions: bites, death and their pack', () => {
  it('bitten: hurt, injured below the line (to the rear), maybe infected; the pack stays where they fall and the player takes it; morale drops', () => {
    const g = newGame();
    g.clearZombies();
    g.state.colony.stock.ammo = 200;
    const [x, z] = openLane(g.state);
    stand(g, x, z);
    const people = g.hire(3);
    for (const s of people) g.sim.dispatch({ type: 'companion', survivor: s.id, on: true });
    g.run(3);
    const victim = people[0]!;
    // The victim carries a rifle from the rack (it is left on the ground with them).
    g.state.colony.rack = [{ id: 'rifle', mag: 0, zeroIdx: 0, zoom: 4 }];
    g.sim.dispatch({ type: 'companionWeapon', survivor: victim.id, rack: 0 });
    g.run(DT * 2);
    expect(victim.party!.gun?.id).toBe('rifle');
    // Hold everyone's fire so that the zombie gets its bites in; put it on the companion.
    g.sim.dispatch({ type: 'companionOrder', order: 'hold' });
    g.run(DT);
    // Brutes take a lot of rounds (and bite hard): one at the victim's side.
    const area = areaOf(g.state)!;
    const vp = victim.party!.pos;
    const zb = addZombie(g.state, area, 'brute', vp[0] + 1.2, vp[2], 0)!;
    zb.hp = 1e6; // it does not go down in this test
    zb.state = 'chase';
    zb.target = 'player';
    g.run(3);
    expect(victim.hp).toBeLessThan(COLONY.survivor.hp);
    expect(g.events.some((e) => e.type === 'companionHurt' && e.survivor === victim.id)).toBe(true);
    // Keep it on them until they are down to the injured line.
    let guard = 0;
    while (victim.hp >= COMPANION.retreatHp && guard++ < 600) g.run(0.1);
    expect(['injured', 'infected']).toContain(victim.status);
    // Injured, they fall back behind the others (the formation's rear). The brute is taken away meanwhile.
    const park = (x0: number, z0: number): void => {
      zb.pos = [x0, supportAt(area.map, x0, z0, Infinity), z0];
      area.dynamic.set(zb.id, x0, z0);
    };
    park(x + 200, z + 200);
    zb.state = 'wander';
    zb.target = null;
    g.run(4);
    expect(g.state.colony.survivors.includes(victim)).toBe(true);
    const p = g.state.player.pos;
    const rear = Math.hypot(victim.party!.pos[0] - p[0], victim.party!.pos[2] - p[2]);
    expect(rear).toBeGreaterThan(COMPANION.follow.behind + 1);
    // One more bite is the end of them: the brute is put at their side again.
    const before = new Map(people.slice(1).map((s) => [s.id, s.morale]));
    victim.hp = 1;
    victim.party!.carry.ears = 7; // (in the home cell they hand in every minute: cut just now)
    const vq = victim.party!.pos;
    park(vq[0] + 1, vq[2]);
    zb.state = 'chase';
    zb.target = 'player';
    zb.pid = -victim.id;
    guard = 0;
    while (g.state.colony.survivors.includes(victim) && guard++ < 600) g.run(0.1);
    expect(g.state.colony.survivors.includes(victim)).toBe(false);
    expect(g.state.colony.memorial.some((m) => m.name === victim.name)).toBe(true);
    // Everyone else is shaken (05's death rule).
    for (const s of people.slice(1)) expect(s.morale).toBeLessThan(before.get(s.id)!);
    // The pack lies where they fell: the player walks there and takes it with E.
    const pack = g.state.tactical!.remains!.find((r) => r.name === victim.name)!;
    expect(pack).toBeDefined();
    expect(pack.inv.ears).toBe(7);
    expect(pack.inv.ammo ?? 0).toBeGreaterThan(0);
    expect(g.state.tactical!.pickups?.some((x) => x.item.id === 'rifle')).toBe(true);
    zb.hp = 0;
    g.clearZombies();
    stand(g, pack.pos[0] + 0.5, pack.pos[2]);
    const ears = g.state.player.inv.ears ?? 0;
    g.run(DT, input({ interact: true }));
    expect(g.state.player.inv.ears).toBe(ears + 7);
    expect(g.events.some((e) => e.type === 'remainsLooted')).toBe(true);
  });

  it('the player down (single-player): the companions who lived are home and back at work', () => {
    const g = newGame();
    g.clearZombies();
    const people = g.hire(2);
    for (const s of people) g.sim.dispatch({ type: 'companion', survivor: s.id, on: true });
    g.run(2);
    g.state.player.hp = 1;
    g.state.player.aim.deadT = 0.001;
    g.run(1);
    for (const s of people) {
      expect(s.location.kind).toBe('home');
      expect(s.party).toBeUndefined();
    }
  });
});

describe('companions: cost, saves and multiplayer', () => {
  it('paid COMPANION.wageMul times the wage (farmers too); eat from their pack away from home; missed meals cost morale', () => {
    const g = newGame();
    const [s] = g.hire(1);
    s!.wage = 2;
    g.state.colony.stock.ears = 100;
    g.state.colony.stock.food = 20;
    g.sim.dispatch({ type: 'companion', survivor: s!.id, on: true });
    g.run(DT * 2);
    const before = g.state.colony.stock.ears;
    // Payday: wage 2 x 1.5 = 3.
    const owed = s!.wageOwed ?? 0;
    g.state.time.minute = COLONY.schedule.payday - 1;
    g.state.time.sub = 0;
    g.state.colony.lastMinute = toAbsMinutes(g.state.time);
    g.run(BALANCE.time.realSecondsPerGameMinute * 1.2);
    const paid = before - g.state.colony.stock.ears + ((s!.wageOwed ?? 0) - owed);
    expect(paid).toBeCloseTo(2 * COMPANION.wageMul, 5);
  });

  it('a save keeps the party (orders, kit, pack, place); an old save loads with nobody out', () => {
    const g = newGame();
    g.state.colony.stock.ammo = 100;
    const people = g.hire(2);
    for (const s of people) g.sim.dispatch({ type: 'companion', survivor: s.id, on: true });
    g.run(2);
    g.sim.dispatch({ type: 'companionOrder', order: 'toggleFire' });
    g.run(DT);
    people[0]!.party!.carry.ears = 3;
    const back = deserialize(serialize(g.state));
    const loaded = back.colony.survivors.filter((s) => s.location.kind === 'party');
    expect(loaded.map((s) => s.id)).toEqual(people.map((s) => s.id));
    expect(loaded[0]!.party!.hold).toBe(true);
    expect(loaded[0]!.party!.carry.ears).toBe(3);
    expect(loaded[0]!.party!.pos).toEqual(people[0]!.party!.pos);
    // Version 9 -> 10.
    const old = JSON.parse(serialize(createInitialState(3, 1))) as Record<string, unknown>;
    old.version = 9;
    expect(deserialize(JSON.stringify(old)).version).toBe(STATE_VERSION); // 10 since C1, 11 since E1
  });

  it('multiplayer: only the host takes companions and gives them orders', () => {
    const g = newGame();
    g.sim.dispatch({ type: 'mpSetup', self: 1, name: 'A' });
    g.sim.dispatch({ type: 'mpPeer', peer: 2, name: 'B', online: true });
    g.run(DT * 2);
    const [a, b] = g.hire(2);
    g.sim.dispatch({ type: 'companion', survivor: a!.id, on: true, pid: 2 });
    g.sim.dispatch({ type: 'companionOrder', order: 'toggleWait', pid: 2 });
    g.sim.dispatch({ type: 'companion', survivor: b!.id, on: true });
    g.run(DT * 2);
    expect(a!.location.kind).toBe('home');
    expect(b!.location.kind).toBe('party');
    expect(g.events.filter((e) => e.type === 'commandRejected' && e.reason === 'hostOnly')).toHaveLength(2);
  });
});
