// MP2: several players in one sim (the host's side of a multiplayer game): the other players'
// bodies, zombies going for the nearest / the one they see, other players' shots (and their
// rewind), the multiplayer death (the pack stays, the wait, the return) and taking a fallen
// player's pack. Single-player is covered by every other test file (nothing here is on there).

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../src/core/events.ts';
import { seedRng, stream } from '../src/core/rng.ts';
import { toAbsMinutes } from '../src/core/time.ts';
import { createInitialState, emptyInputFrame, type GameState, type InputFrame, type PeerFrame, type PlayerState, type StaticGrid } from '../src/core/types.ts';
import { BALANCE } from '../src/data/balance.ts';
import { ZOMBIES } from '../src/data/zombies.ts';
import { createSim, type Sim } from '../src/sim/index.ts';
import { generateSurvivor } from '../src/sim/colony/survivors.ts';
import { areaOf } from '../src/sim/tactical/area.ts';
import { heightAt, isWalkable, raycastWorld, supportAt } from '../src/sim/tactical/collision.ts';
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

interface Party {
  state: GameState;
  sim: Sim;
  events: GameEvent[];
  peer(id: number): PlayerState;
  /** Steps with these reports from the other players (pose / input per id). */
  run(seconds: number, frames?: Record<string, PeerFrame>, host?: InputFrame): void;
  /** Put a player at (x, z) on the ground, through its report (what a guest's browser does). */
  move(id: number, x: number, z: number, yaw?: number): void;
  clearZombies(): void;
}

function partyGame(seed = 12, players = 4): Party {
  const state = createInitialState(seed, 1);
  initWorld(state, grid, scenario);
  const start = findStartCandidates(state.world.cells, grid, seedRng(seed))[0]!;
  beginAt(state, grid, start.cell);
  const sim = createSim({ grid });
  const events: GameEvent[] = [];
  sim.events.tap((e) => events.push(e));
  sim.dispatch({ type: 'mpSetup', self: 1, name: 'A' });
  for (let id = 2; id <= players; id++) sim.dispatch({ type: 'mpPeer', peer: id, name: String.fromCharCode(64 + id), online: true });
  sim.tick(state, DT, input());
  sim.tick(state, DT, input()); // the others are put beside the host
  const g: Party = {
    state, sim, events,
    peer: (id) => (id === 1 ? state.player : state.players![String(id)]!),
    run(seconds, frames = {}, host = input()) {
      const n = Math.max(1, Math.round(seconds / DT));
      for (let i = 0; i < n; i++) sim.tick(state, DT, host, frames);
    },
    move(id, x, z, yaw = 0) {
      if (id === 1) {
        const map = areaOf(state)!.map;
        state.player.pos = [x, supportAt(map, x, z, Infinity), z];
        state.player.yaw = yaw;
        return;
      }
      const p = g.peer(id);
      const map = areaOf(state)!.map;
      sim.tick(state, DT, input(), { [String(id)]: { input: input(), warp: p.warp, pose: { pos: [x, supportAt(map, x, z, Infinity), z], yaw, pitch: 0, stance: 'stand', scoped: false } } });
    },
    clearZombies() {
      const area = areaOf(state)!;
      for (const z of state.tactical!.zombies) area.dynamic.remove(z.id);
      state.tactical!.zombies.length = 0;
      state.tactical!.reserve = 0;
      state.tactical!.spawnT = 1e9;
    },
  };
  return g;
}

/** A spot from which the ground 30..45 m to the north (and 3 m either side) can be seen at head height. */
function openLane(state: GameState): [number, number] {
  const map = areaOf(state)!.map;
  // P2: the base's level clearing first (a walker crosses it at its full pace), then anywhere.
  const spots: [number, number][] = [[map.size / 2 - 20, map.size / 2 + 25]];
  for (let z = 200; z < map.size - 100; z += 23) for (let x = 100; x < map.size - 100; x += 29) spots.push([x, z]);
  {
    for (const [x, z] of spots) {
      if (!isWalkable(map, Math.floor(x / map.tile), Math.floor(z / map.tile))) continue;
      const eye: [number, number, number] = [x, heightAt(map, x, z) + 1.7, z];
      let ok = true;
      for (const dx of [-3, 0, 3]) {
        for (const d of [30, 40, 45]) {
          const tx = x + dx;
          const tz = z - d;
          const ty = heightAt(map, tx, tz) + 1.6;
          const dir: [number, number, number] = [tx - eye[0], ty - eye[1], tz - eye[2]];
          const len = Math.hypot(...dir);
          if (raycastWorld(map, eye, [dir[0] / len, dir[1] / len, dir[2] / len], len) || Math.abs(ty - eye[1]) > 4) ok = false;
        }
      }
      if (ok) return [x, z];
    }
  }
  throw new Error('no open lane');
}

describe('multiplayer: the players in the sim', () => {
  it('a new player stands beside the host; reports move the body, stale ones (before a forced move) do not', () => {
    const g = partyGame();
    const host = g.state.player;
    expect(host.id).toBe(1);
    expect(Object.keys(g.state.players!)).toEqual(['2', '3', '4']);
    for (const id of [2, 3, 4]) {
      const p = g.peer(id);
      expect(p.cell).toBe(g.state.tactical!.cell);
      expect(Math.hypot(p.pos[0] - host.pos[0], p.pos[2] - host.pos[2])).toBeCloseTo(BALANCE.multiplayer.joinOffset, 0);
      expect(p.warp).toBeGreaterThan(0);
    }
    const p2 = g.peer(2);
    g.move(2, host.pos[0] + 30, host.pos[2]);
    expect(p2.pos[0]).toBeCloseTo(host.pos[0] + 30, 3);
    // A report made before the last forced move is ignored.
    g.run(DT, { '2': { input: input(), warp: (p2.warp ?? 0) - 1, pose: { pos: [1, 0, 1], yaw: 0, pitch: 0, stance: 'stand', scoped: false } } });
    expect(p2.pos[0]).toBeCloseTo(host.pos[0] + 30, 3);
  });

  it('zombies go for the nearest player, and for the one they see', () => {
    const g = partyGame();
    g.clearZombies();
    const { state } = g;
    const area = areaOf(state)!;
    const [hx, , hz] = state.player.pos;
    // Player 3 is 150 m away from the others; a zombie 15 m from it, facing it, wandering.
    const fx = Math.min(1000, hx + 150);
    g.move(3, fx, hz, Math.PI / 2);
    const z = addZombie(state, area, 'walker', fx - 15, hz, -Math.PI / 2)!;
    z.yaw = Math.atan2(-15, -0); // faces +x (towards player 3)
    g.run(3, { '3': { input: input(), warp: g.peer(3).warp } });
    expect(z.state === 'chase' || z.state === 'attack').toBe(true);
    expect(z.pid).toBe(3);
    expect(Math.hypot(z.pos[0] - fx, z.pos[2] - hz)).toBeLessThan(14);
  });

  it("another player's shot kills: their kill, their events; the rewind tests what they saw", () => {
    const g = partyGame();
    g.clearZombies();
    const { state, sim } = g;
    const area = areaOf(state)!;
    const p2 = g.peer(2);
    // An open lane of 45 m to the north (no building, no hill in the way).
    const lane = openLane(state);
    g.move(2, lane[0], lane[1]);
    const [x, , z0] = p2.pos;
    const head = (zz: { pos: number[] }): [number, number, number] => [zz.pos[0]!, zz.pos[1]! + ZOMBIES.walker.height * 0.92, zz.pos[2]!];
    const zb = addZombie(state, area, 'walker', x, z0 - 40, 0)!;
    zb.state = 'alert';
    zb.t = 30; // stands looking about
    const origin: [number, number, number] = [x, p2.pos[1] + p2.eye, z0];
    const h = head(zb);
    sim.dispatch({ type: 'peerShot', pid: 2, weapon: 'rifle', origin, dirs: [[h[0] - origin[0], h[1] - origin[1], h[2] - origin[2]]], rewind: 0 });
    g.events.length = 0;
    g.run(0.5);
    expect(zb.state).toBe('down');
    expect(p2.stats.kills).toBe(1);
    expect(p2.stats.shots).toBe(1);
    expect(state.player.stats.kills).toBe(0);
    const killed = g.events.find((e) => e.type === 'zombieKilled');
    expect(killed?.pid).toBe(2);
    expect(g.events.some((e) => e.type === 'peerShot' && e.pid === 2)).toBe(true);

    // Rewind: a zombie that has walked on (sideways) since the shooter saw it.
    const walker = (dx: number): { z: ReturnType<typeof addZombie> & object; seen: [number, number, number] } => {
      const zz = addZombie(state, area, 'walker', x + dx, z0 - 30, Math.PI / 2)!;
      zz.state = 'alert';
      zz.t = 30;
      zz.goal = [x + dx + 40, z0 - 30];
      g.run(DT);
      return { z: zz, seen: head(zz) };
    };
    const shootAt = (seen: [number, number, number], rewind: number): void => {
      sim.dispatch({ type: 'peerShot', pid: 2, weapon: 'rifle', origin, dirs: [[seen[0] - origin[0], seen[1] - origin[1], seen[2] - origin[2]]], rewind });
    };
    const n = 24; // (P2: 18 steps were 0.26 m for a slow walker on level ground; the rewind keeps 32)
    const a = walker(-2);
    g.run(DT * n);
    expect(Math.hypot(a.z.pos[0] - a.seen[0], a.z.pos[2] - a.seen[2])).toBeGreaterThan(0.3);
    shootAt(a.seen, n);
    g.run(0.3);
    expect(a.z.state).toBe('down'); // tested where the shooter saw it
    const b = walker(-2);
    g.run(DT * n);
    const hp0 = b.z.hp;
    shootAt(b.seen, 0);
    g.run(0.3);
    expect(b.z.hp).toBe(hp0); // without the rewind: nothing there any more
    expect(b.z.state).not.toBe('down');
  });

  it('a fallen player leaves the pack, waits, comes back; a team-mate takes the pack', () => {
    const g = partyGame();
    g.clearZombies();
    const { state, sim } = g;
    const p2 = g.peer(2);
    const p3 = g.peer(3);
    p2.inv.ears = 7;
    p2.inv.metal = 3;
    const ammo2 = p2.inv.ammo ?? 0;
    expect(ammo2).toBeGreaterThan(0);
    sim.dispatch({ type: 'peerFall', pid: 2, amount: 500 });
    g.run(DT);
    expect(p2.hp).toBe(0);
    expect(p2.aim.deadT).toBeGreaterThan(0);
    expect(g.events.some((e) => e.type === 'playerDied' && e.pid === 2)).toBe(true);
    g.run(BALANCE.player.reviveSeconds + 0.5);
    // No three-day skip: the clock runs on, the pack lies where the body fell.
    expect(state.flags.skipMinutes).toBeUndefined();
    const now = toAbsMinutes(state.time);
    expect(p2.reviveAt).toBeGreaterThan(now);
    expect(p2.reviveAt! - now).toBeLessThanOrEqual(BALANCE.multiplayer.reviveMinutes);
    const pack = state.tactical!.remains!.find((r) => r.pid === 2)!;
    expect(pack.inv).toEqual({ ears: 7, metal: 3, ammo: ammo2 });
    expect(p2.inv.ears ?? 0).toBe(0);
    expect(g.events.some((e) => e.type === 'mateDown' && e.pid === 2)).toBe(true);
    // Player 3 walks to it and presses E.
    g.move(3, pack.pos[0] + 0.5, pack.pos[2]);
    const ammo3 = p3.inv.ammo ?? 0;
    g.run(DT, { '3': { input: input({ interact: true }), warp: p3.warp } });
    expect(p3.inv.ears).toBe(7);
    expect(p3.inv.metal).toBe(3);
    expect(p3.inv.ammo).toBe(Math.min(BALANCE.player.maxAmmo, ammo3 + ammo2));
    expect(g.events.some((e) => e.type === 'remainsLooted' && e.pid === 3)).toBe(true);
    // The others play on meanwhile; at the time it is back on its feet (where the road comes in, or at home).
    const warp = p2.warp ?? 0;
    g.run((p2.reviveAt! - toAbsMinutes(state.time)) * BALANCE.time.realSecondsPerGameMinute + 1);
    expect(p2.aim.deadT).toBe(0);
    expect(p2.hp).toBe(BALANCE.player.hp);
    expect(p2.reviveAt).toBeUndefined();
    expect(p2.warp).toBeGreaterThan(warp);
    expect(p2.inv.ammo ?? 0).toBeGreaterThan(0);
    expect(state.flags.defeat).toBeUndefined();
    expect(state.tactical!.remains!.some((r) => r.pid === 2 && Object.keys(r.inv).length === 0)).toBe(false);
  });

  it('everyone down: without a colony the game is lost; with one, everyone wakes at the base', () => {
    for (const colony of [false, true]) {
      const g = partyGame(colony ? 13 : 12, 3);
      g.clearZombies();
      const { state, sim } = g;
      if (colony) {
        const s = generateSurvivor(state, 'rural', stream(state, 'test.people'));
        state.colony.survivors.push(s);
      }
      for (const pid of [2, 3]) sim.dispatch({ type: 'peerFall', pid, amount: 500 });
      state.player.hp = 1;
      g.run(DT);
      // The host falls too (a fall of its own).
      state.player.aim.airPeak = state.player.pos[1] + 50;
      g.run(DT * 2);
      expect(state.player.aim.deadT).toBeGreaterThan(0);
      g.run(BALANCE.player.reviveSeconds + 0.5);
      if (!colony) {
        expect(state.flags.defeat).toBe(true);
        expect(g.events.some((e) => e.type === 'defeat')).toBe(true);
        continue;
      }
      expect(state.flags.defeat).toBeUndefined();
      g.run(1);
      for (const p of [state.player, g.peer(2), g.peer(3)]) {
        expect(p.aim.deadT).toBe(0);
        expect(p.hp).toBe(BALANCE.player.hp);
      }
      expect(state.player.cell).toBe(state.world.homeCell);
      g.run(DT * 3);
      for (const id of [2, 3]) expect(g.peer(id).cell).toBe(state.tactical!.cell);
    }
  });

  it('commands of another player run as that player (their pocket)', () => {
    const g = partyGame();
    const { state, sim } = g;
    const p2 = g.peer(2);
    p2.inv.ammo = 10;
    state.colony.stock.ammo = 500;
    // At the base: B fills their pack, not the host's.
    expect(state.player.cell).toBe(state.world.homeCell);
    const host0 = state.player.inv.ammo;
    sim.dispatch({ type: 'resupply', pid: 2 });
    g.run(DT);
    expect(p2.inv.ammo).toBe(BALANCE.player.maxAmmo);
    expect(state.player.inv.ammo).toBe(host0);
    expect(g.events.some((e) => e.type === 'resupplied' && e.pid === 2)).toBe(true);
  });
});
