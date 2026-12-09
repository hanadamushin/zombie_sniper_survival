// N1: sleeping through the night (beds, the conditions, the fast night, waking up, everyone in a
// room) and the protagonist's partner (there from the start, her name, her trait, her death).

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../src/core/events.ts';
import { deserialize, serialize } from '../src/core/save.ts';
import { toAbsMinutes } from '../src/core/time.ts';
import { createInitialState, emptyInputFrame, STATE_VERSION, type GameState, type InputFrame, type PeerFrame, type StaticGrid } from '../src/core/types.ts';
import { BALANCE } from '../src/data/balance.ts';
import { COLONY } from '../src/data/colony.ts';
import { REST } from '../src/data/rest.ts';
import { buildNow } from '../src/sim/build/blueprints.ts';
import { interactionAt } from '../src/sim/colony/encounters.ts';
import { changeMorale, dailyMorale, killSurvivor } from '../src/sim/colony/morale.ts';
import { addPartner, cleanName, defaultPartnerName, partnerOf } from '../src/sim/colony/partner.ts';
import { bedInReach, bedSpots, sleepBlocked, wakeReason } from '../src/sim/colony/rest.ts';
import { ctxNow } from '../src/sim/colony/stock.ts';
import { generateSurvivor } from '../src/sim/colony/survivors.ts';
import { createSim, type Sim } from '../src/sim/index.ts';
import { areaOf } from '../src/sim/tactical/area.ts';
import { parseGrid, type GridFile } from '../src/sim/world/grid.ts';
import { decodeScenario, initWorld } from '../src/sim/world/scenario.ts';
import { beginAt } from '../src/sim/world/start.ts';
import { stream } from '../src/core/rng.ts';

const DATA = new URL('../public/data/', import.meta.url);
const grid: StaticGrid = parseGrid(JSON.parse(readFileSync(new URL('grid.json', DATA), 'utf8')) as GridFile);
const scenario = (() => {
  const buf = readFileSync(new URL('infection_0.bin', DATA));
  return decodeScenario(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
})();
const DT = BALANCE.time.fixedStep;
const idle = emptyInputFrame();
const press: InputFrame = { ...idle, interact: true };
const W = grid.gridW;
const INLAND = grid.landIds.find((id) => ['rural', 'forest'].includes(grid.cells[id]!.land) && grid.cells[id + 1] && grid.cells[id - 1] && grid.cells[id + W] && grid.cells[id - W])!;

interface Game {
  state: GameState;
  sim: Sim;
  events: GameEvent[];
  tick(input?: InputFrame, frames?: Record<string, PeerFrame>): void;
  /** Set the clock (hour of the day, fractional) without running anything. */
  clock(hour: number): void;
  /** Stand at the headquarters' bed. */
  toBed(): void;
}

/** A new game at INLAND (single-player, or a room of `players`), its home area built, no zombies about. */
function game(players = 1, seed = 21): Game {
  const state = createInitialState(seed, 1);
  initWorld(state, grid, scenario);
  beginAt(state, grid, INLAND);
  addPartner(state);
  const sim = createSim({ grid });
  const events: GameEvent[] = [];
  sim.events.tap((e) => events.push(e));
  if (players > 1) {
    sim.dispatch({ type: 'mpSetup', self: 1, name: 'A' });
    for (let id = 2; id <= players; id++) sim.dispatch({ type: 'mpPeer', peer: id, name: String.fromCharCode(64 + id), online: true });
  }
  sim.tick(state, DT, idle);
  sim.tick(state, DT, idle);
  state.tactical!.zombies.length = 0;
  areaOf(state)!.dynamic.clear();
  state.tactical!.spawnT = 1e9;
  const g: Game = {
    state, sim, events,
    tick(input = idle, frames) {
      sim.tick(state, DT, input, frames);
    },
    clock(hour) {
      state.time.minute = Math.floor(hour * 60) % 1440;
      state.time.sub = 0;
      state.colony.lastMinute = toAbsMinutes(state.time);
    },
    toBed() {
      const bed = bedSpots(state).find((b) => b.at === 'home')!;
      state.player.pos = [bed.pos[0], bed.pos[1], bed.pos[2]];
      state.player.vel = [0, 0, 0];
    },
  };
  return g;
}

const rejected = (g: Game): string[] => g.events.flatMap((e) => (e.type === 'commandRejected' && e.command === 'interact' ? [e.reason] : []));

describe('N1: beds', () => {
  it('the headquarters has a bed from the start; a built bed is another; E at one offers sleep', () => {
    const g = game();
    const beds = bedSpots(g.state);
    expect(beds).toHaveLength(1);
    expect(beds[0]!.at).toBe('home');
    // Inside the headquarters (its bedroom), on its floor.
    g.toBed();
    expect(bedInReach(g.state)).not.toBeNull();
    expect(interactionAt(g.state)?.kind).toBe('bed');
    buildNow(g.state, 'bed', 120, 130, 0);
    g.tick();
    expect(bedSpots(g.state)).toHaveLength(2);
  });

  it('only at night, and only once the night\'s attack is over or will not come (the reason is given)', () => {
    const g = game();
    const home = g.state.world.homeCell!;
    g.toBed();
    // Daytime.
    g.clock(15);
    expect(sleepBlocked(g.state, 'home')).toBe('bedNotNight');
    g.tick(press);
    expect(rejected(g)).toContain('bedNotNight');
    expect(g.state.sleep).toBeUndefined();
    // 20:00 with zombies in the cell: the approach at 22:00 is still to come.
    g.state.world.cells.Z[home] = 50;
    g.clock(20);
    expect(sleepBlocked(g.state, 'home')).toBe('bedRaidComing');
    // The raid under way.
    g.clock(23);
    g.state.build.raid = { kind: 'night', dir: 0, size: 5, toSpawn: 5, killed: 0, startedAbs: toAbsMinutes(g.state.time), waveT: 0 };
    expect(sleepBlocked(g.state, 'home')).toBe('bedRaid');
    g.state.build.raid = null;
    // A horde has been seen.
    g.state.world.pendingHorde = { arrivesDay: g.state.time.day + 1, arrivesMinute: 120, size: 60, dir: 0, warned: true };
    expect(sleepBlocked(g.state, 'home')).toBe('bedHorde');
    g.state.world.pendingHorde = null;
    // Over: after 22:00 with no attack on, and before it with nobody left in the cell to come.
    expect(sleepBlocked(g.state, 'home')).toBeNull();
    g.state.world.cells.Z[home] = 0;
    g.clock(20);
    expect(sleepBlocked(g.state, 'home')).toBeNull();
    g.clock(4.5);
    expect(sleepBlocked(g.state, 'home')).toBeNull();
    g.clock(4.6);
    expect(sleepBlocked(g.state, 'home')).toBe('bedNotNight');
  });

  it('sleep runs the night fast — the colony carries on — and stops at 5:00 the next morning', () => {
    const g = game();
    const s = g.state;
    s.world.cells.Z[s.world.homeCell!] = 0;
    g.clock(23);
    s.player.hp = 40;
    const day = s.time.day;
    const ledgerBefore = s.colony.ledger.length;
    g.toBed();
    g.tick(press);
    expect(s.sleep).toBeDefined();
    expect(s.sleep!.until).toBe((day + 1) * 1440 + REST.bed.wakeMinute);
    let steps = 0;
    while (s.sleep && steps < 1000) {
      g.tick();
      steps++;
    }
    expect(s.sleep).toBeUndefined();
    expect(s.time.day).toBe(day + 1);
    expect(s.time.minute).toBe(REST.bed.wakeMinute);
    // ~360 minutes at REST.bed.minutesPerStep a step.
    expect(steps).toBeLessThanOrEqual(Math.ceil(360 / REST.bed.minutesPerStep) + 2);
    // The colony's own clock kept up (wages, meals, the new day's ledger).
    expect(s.colony.lastMinute).toBe(toAbsMinutes(s.time));
    expect(s.colony.ledger.length).toBeGreaterThan(ledgerBefore);
    expect(s.colony.ledger[s.colony.ledger.length - 1]!.day).toBe(day + 1);
    // Rested.
    expect(s.player.hp).toBeGreaterThanOrEqual(40 + 6 * REST.bed.healPerHour - 1e-6);
    const end = g.events.find((e) => e.type === 'sleepEnded');
    expect(end).toMatchObject({ type: 'sleepEnded', reason: 'morning', minute: REST.bed.wakeMinute });
  });

  it('a horde seen in the night wakes the sleeper at once (and a raid that begins does too)', () => {
    const g = game();
    const s = g.state;
    s.world.cells.Z[s.world.homeCell!] = 0;
    g.clock(0.5);
    // Due at 3:00; with no manned tower the colony hears of it an hour before.
    s.world.pendingHorde = { arrivesDay: s.time.day, arrivesMinute: 180, size: 40, dir: 1, warned: false };
    g.toBed();
    g.tick(press);
    expect(s.sleep).toBeDefined();
    for (let i = 0; i < 1000 && s.sleep; i++) g.tick();
    expect(s.sleep).toBeUndefined();
    expect(s.time.minute).toBeGreaterThanOrEqual(120);
    expect(s.time.minute).toBeLessThan(180);
    expect(g.events.find((e) => e.type === 'sleepEnded')).toMatchObject({ reason: 'horde' });
    // And cannot lie down again while it is coming.
    g.tick(press);
    expect(s.sleep).toBeUndefined();
    expect(rejected(g)).toContain('bedHorde');
    // A raid starting is the other alarm.
    s.world.pendingHorde = null;
    s.sleep = { from: toAbsMinutes(s.time), until: toAbsMinutes(s.time) + 120, at: 'home', cell: s.player.cell };
    expect(wakeReason(s)).toBeNull();
    s.build.raid = { kind: 'horde', dir: 0, size: 5, toSpawn: 5, killed: 0, startedAbs: toAbsMinutes(s.time), waveT: 0 };
    expect(wakeReason(s)).toBe('raid');
  });

  it('at an outpost: not while its attack is held back, and woken when one is', () => {
    const g = game();
    const s = g.state;
    const o = { id: 999, cell: s.player.cell + 1, tier: 1 as const, ammo: 0, garrison: [], defense: 0, held: null as { n: number; z: number } | null };
    s.world.outposts.push(o);
    g.clock(23);
    expect(sleepBlocked(s, 999)).toBeNull();
    o.held = { n: 12, z: 30 };
    expect(sleepBlocked(s, 999)).toBe('bedOutpostAttack');
    o.held = null;
    s.sleep = { from: toAbsMinutes(s.time), until: toAbsMinutes(s.time) + 300, at: 999, cell: s.player.cell };
    expect(wakeReason(s)).toBeNull();
    o.held = { n: 12, z: 30 };
    expect(wakeReason(s)).toBe('outpost');
    delete s.sleep;
    expect(sleepBlocked(s, 12345)).toBe('bedNone');
  });

  it('a multiplayer night: one in bed waits for the others; when the last lies down it is morning', () => {
    const g = game(2);
    const s = g.state;
    s.world.cells.Z[s.world.homeCell!] = 0;
    g.clock(23);
    g.toBed();
    const guest = s.players!['2']!;
    guest.pos = [...s.player.pos];
    g.tick(press);
    expect(s.sleep).toBeUndefined();
    expect(s.mp!.beds).toEqual([1]);
    expect(g.events.find((e) => e.type === 'sleepVote')).toMatchObject({ by: 1, on: true, n: 1, of: 2 });
    // Waiting: the night does not pass.
    for (let i = 0; i < 30; i++) g.tick();
    expect(s.sleep).toBeUndefined();
    expect(s.time.minute).toBeLessThan(23 * 60 + 5);
    // The guest lies down too (their E reaches the host's sim in their frame).
    g.tick(idle, { '2': { input: press } });
    expect(s.sleep).toBeDefined();
    for (let i = 0; i < 1000 && s.sleep; i++) g.tick();
    expect(s.time.minute).toBe(REST.bed.wakeMinute);
    expect(s.mp!.beds).toEqual([]);
  });

  it('multiplayer: getting up again (E), walking off or dropping out takes the vote back; one who is away is not waited for', () => {
    const g = game(3);
    const s = g.state;
    s.world.cells.Z[s.world.homeCell!] = 0;
    g.clock(23);
    g.toBed();
    for (const id of ['2', '3']) s.players![id]!.pos = [...s.player.pos];
    g.tick(press);
    g.tick(idle, { '2': { input: press } });
    expect(s.mp!.beds).toEqual([1, 2]);
    // The host gets up.
    g.tick(press);
    expect(s.mp!.beds).toEqual([2]);
    // B walks away from the bed.
    s.players!['2']!.pos = [s.player.pos[0] + 30, s.player.pos[1], s.player.pos[2]];
    g.tick();
    expect(s.mp!.beds).toEqual([]);
    s.players!['2']!.pos = [...s.player.pos];
    g.tick(press);
    g.tick(idle, { '2': { input: press } });
    expect(s.mp!.beds).toEqual([1, 2]);
    expect(s.sleep).toBeUndefined();
    // C's connection drops: the two in bed are everyone present.
    g.sim.dispatch({ type: 'mpPeer', peer: 3, name: 'C', online: false });
    g.tick();
    g.tick();
    expect(s.sleep).toBeDefined();
  });
});

describe('N1: the partner', () => {
  it('is at the base in a new game: no fee, the lowest wage, a little above average, the partner trait', () => {
    const g = game();
    const p = partnerOf(g.state)!;
    expect(p).not.toBeNull();
    expect(g.state.colony.survivors.filter((x) => x.partner)).toHaveLength(1);
    expect(p.location.kind).toBe('home');
    expect(p.trait).toBe('partner');
    expect(p.wage).toBe(COLONY.survivor.wageMin);
    expect(p.ath + p.kno + p.spd + p.sta).toBeGreaterThan(4 * 5.5);
    expect(p.name).toBe(defaultPartnerName(g.state.seed));
    expect(REST.partner.names).toContain(p.name);
    // Nobody else, no ears spent.
    expect(g.state.colony.survivors).toHaveLength(1);
    expect(g.state.colony.stock.ears).toBe(COLONY.economy.initialStock.ears ?? 0);
    // Calling addPartner again (a restart of the same game) does not add a second.
    addPartner(g.state);
    expect(g.state.colony.survivors.filter((x) => x.partner)).toHaveLength(1);
  });

  it('waits by the headquarters until spoken to; E asks for her name; the name goes into the log', () => {
    const g = game();
    const s = g.state;
    s.mode = 'tactical';
    for (let i = 0; i < 5; i++) g.tick();
    const p = partnerOf(s)!;
    expect(p.task?.kind).toBe('wave');
    s.player.pos = [p.pos[0] + 1, s.player.pos[1], p.pos[1]];
    expect(interactionAt(s)?.kind).toBe('partner');
    g.tick(press);
    expect(g.events.find((e) => e.type === 'partnerTalk')).toMatchObject({ id: p.id, naming: true });
    g.sim.dispatch({ type: 'renameSurvivor', survivor: p.id, name: '  ユイ  ' });
    g.tick();
    expect(p.name).toBe('ユイ');
    expect(s.flags.partnerNamed).toBe(true);
    expect(s.colony.log.some((l) => l.text === 'log.partnerNamed' && l.params?.name === 'ユイ')).toBe(true);
    // Named: E near her no longer talks; she goes about her day.
    expect(interactionAt(s)?.kind).not.toBe('partner');
    // Renamed later from the list.
    g.sim.dispatch({ type: 'renameSurvivor', survivor: p.id, name: 'アヤ' });
    g.tick();
    expect(p.name).toBe('アヤ');
    expect(s.colony.log.some((l) => l.text === 'log.renamed' && l.params?.old === 'ユイ')).toBe(true);
    // An empty name is refused; a long one is cut.
    g.sim.dispatch({ type: 'renameSurvivor', survivor: p.id, name: '   ' });
    g.tick();
    expect(g.events.some((e) => e.type === 'commandRejected' && e.reason === 'badName')).toBe(true);
    expect([...cleanName('あいうえおかきくけこさしすせそ')]).toHaveLength(REST.partner.nameMax);
  });

  it('her morale falls half as fast; she lifts everyone at home; her death weighs on all', () => {
    const g = game();
    const s = g.state;
    const p = partnerOf(s)!;
    const other = generateSurvivor(s, 'rural', stream(s, 'test'));
    other.trait = 'none';
    s.colony.survivors.push(other);
    p.morale = 50;
    changeMorale(p, -10);
    expect(p.morale).toBe(45);
    // A day at home: the other gets her +1 on top of the same as she does.
    p.morale = 50;
    other.morale = 50;
    p.meals = other.meals = 3;
    p.missed = other.missed = 0;
    const c = ctxNow(s, grid, () => {});
    dailyMorale(c);
    expect(other.morale - p.morale).toBeCloseTo(1, 6);
    // Her death: the usual loss of a comrade and a heavy one on top.
    other.morale = 80;
    killSurvivor(c, p, 'raid');
    expect(other.morale).toBeCloseTo(80 + COLONY.morale.death + REST.partner.deathMorale, 6);
    expect(s.colony.log.some((l) => l.text === 'log.partnerDied')).toBe(true);
    expect(partnerOf(s)).toBeNull();
  });

  it('save version 13: an older game gets no partner; a new one keeps her through save and load', () => {
    const g = game();
    const old = JSON.parse(serialize(g.state)) as Record<string, unknown>;
    // As a version-12 save of a game without her.
    old.version = 12;
    const colony = old.colony as { survivors: { partner?: boolean }[] };
    colony.survivors = colony.survivors.filter((x) => !x.partner);
    const loaded = deserialize(JSON.stringify(old));
    expect(loaded.version).toBe(STATE_VERSION);
    expect(STATE_VERSION).toBeGreaterThanOrEqual(13); // V1 raised it to 14
    expect(loaded.colony.survivors.some((x) => x.partner)).toBe(false);
    const again = deserialize(serialize(g.state));
    expect(partnerOf(again)?.name).toBe(partnerOf(g.state)!.name);
  });
});
