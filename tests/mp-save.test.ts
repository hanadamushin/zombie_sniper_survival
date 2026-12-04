// MP4: a multiplayer game is saved in the host's browser with everyone's body, continued in a new room
// (the room ids are new: the players are matched by their mark, or by name), and joined while it is
// under way (a newcomer comes from the base). The host's side: one sim, the guests' commands carry `pid`.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../src/core/events.ts';
import { deserialize, MemorySaveStore, loadGame, MP_SLOT, saveGame, serialize, SaveError } from '../src/core/save.ts';
import { createInitialState, emptyInputFrame, type GameState, type StaticGrid } from '../src/core/types.ts';
import { BALANCE } from '../src/data/balance.ts';
import { createSim, type Sim } from '../src/sim/index.ts';
import { areaOf, mapOf } from '../src/sim/tactical/area.ts';
import { byPlayers, presentIds } from '../src/sim/tactical/party.ts';
import { cellTactical } from '../src/sim/world/derive.ts';
import { restForResume } from '../src/sim/tactical/peers.ts';
import { parseGrid, type GridFile } from '../src/sim/world/grid.ts';
import { decodeScenario, initWorld } from '../src/sim/world/scenario.ts';
import { beginAt } from '../src/sim/world/start.ts';

const DT = BALANCE.time.fixedStep;
const idle = emptyInputFrame();

const DATA = new URL('../public/data/', import.meta.url);
const grid: StaticGrid = parseGrid(JSON.parse(readFileSync(new URL('grid.json', DATA), 'utf8')) as GridFile);
const scenario = (() => {
  const buf = readFileSync(new URL('infection_0.bin', DATA));
  return decodeScenario(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
})();
const W = grid.gridW;
const INLAND = grid.landIds.find((id) => ['rural', 'forest'].includes(grid.cells[id]!.land) && grid.cells[id + 1] && grid.cells[id - 1] && grid.cells[id + W] && grid.cells[id - W])!;

interface Host {
  state: GameState;
  sim: Sim;
  events: GameEvent[];
  run(steps?: number): void;
}

function quiet(state: GameState): void {
  state.tactical!.zombies.length = 0;
  areaOf(state)!.dynamic.clear();
  state.tactical!.spawnT = 1e9;
}

function host(state: GameState): Host {
  const sim = createSim({ grid });
  const events: GameEvent[] = [];
  sim.events.tap((e) => events.push(e));
  return {
    state, sim, events,
    run(steps = 2) {
      for (let i = 0; i < steps; i++) sim.tick(state, DT, idle);
    },
  };
}

/** A new game at INLAND (its base) with the host "A" (mark mA) and guests B (mB) and C (mC). */
function threeInRoom(): Host {
  const state = createInitialState(21, 1);
  initWorld(state, grid, scenario);
  beginAt(state, grid, INLAND);
  const h = host(state);
  h.sim.dispatch({ type: 'mpSetup', self: 1, name: 'A', mark: 'mA' });
  h.sim.dispatch({ type: 'mpPeer', peer: 2, name: 'B', online: true, mark: 'mB' });
  h.sim.dispatch({ type: 'mpPeer', peer: 3, name: 'C', online: true, mark: 'mC' });
  h.run();
  quiet(state);
  return h;
}

describe('MP4: the multiplayer save', () => {
  it('keeps everyone: a continued game gives each returning player their own body (by mark, else by name), a newcomer the kit of a new game', async () => {
    const a = threeInRoom();
    const s = a.state;
    const B = s.players!['2']!;
    const C = s.players!['3']!;
    B.inv.ears = 17;
    B.hp = 61;
    B.stats.kills = 9;
    C.inv.ears = 4;
    C.inv.medicine = 2;
    C.loadout.arrows = 13;
    s.mp!.speeds['2'] = 3;
    s.mp!.proposal = { id: 1, kind: 'travel', by: 2, to: INLAND + 1, minutes: 60, yes: [2] };
    a.run(1);
    const bPos = [...B.pos];

    // The host's browser writes it to its own store (a slot of its own); the summary carries the names.
    const store = new MemorySaveStore();
    const meta = await saveGame(store, MP_SLOT, s, 1);
    expect(meta.names).toEqual(['A', 'B', 'C']);
    const loaded = (await loadGame(store, MP_SLOT))!;
    expect(Object.keys(loaded.players!)).toEqual(['2', '3']);

    // A new room: the host is 1 again, but C comes in first (id 2) and B second (id 3).
    restForResume(loaded);
    expect(loaded.players).toBeUndefined();
    expect(loaded.mp!.members).toEqual({});
    expect(loaded.mp!.proposal).toBeNull();
    expect(loaded.mp!.resting!.map((p) => p.name)).toEqual(['B', 'C']);
    const b = host(loaded);
    b.sim.dispatch({ type: 'mpSetup', self: 1, name: 'A', mark: 'mA' });
    b.sim.dispatch({ type: 'mpPeer', peer: 2, name: 'Cさん', online: true, mark: 'mC' }); // a new name, the same mark
    b.sim.dispatch({ type: 'mpPeer', peer: 3, name: 'B', online: true, mark: 'other-browser' }); // another browser, the same name
    b.run();
    const c2 = loaded.players!['2']!;
    const b3 = loaded.players!['3']!;
    expect([c2.inv.ears, c2.inv.medicine, c2.loadout.arrows, c2.id, c2.name]).toEqual([4, 2, 13, 2, 'Cさん']);
    expect([b3.inv.ears, b3.hp, b3.stats.kills, b3.id, b3.mark]).toEqual([17, 61, 9, 3, 'other-browser']);
    // Still in the area they were saved in: where they stood.
    expect(Math.hypot(b3.pos[0] - bPos[0]!, b3.pos[2] - bPos[2]!)).toBeLessThan(0.01);
    expect(loaded.mp!.resting).toBeUndefined();
    expect(presentIds(loaded)).toEqual([1, 2, 3]);
    expect(loaded.mp!.speeds).toEqual({ '1': 1 });
    expect(loaded.colony.log.filter((e) => e.text === 'log.mpReturned').map((e) => e.params?.name)).toEqual(['Cさん', 'B']);

    // A fourth player joins the game under way: the kit of a new game, put down at the base.
    b.sim.dispatch({ type: 'mpPeer', peer: 4, name: 'D', online: true, mark: 'mD', late: true });
    b.run();
    const d = loaded.players!['4']!;
    const map = mapOf(loaded)!;
    expect(map.params.isHome).toBe(true);
    expect(d.inv.ears ?? 0).toBe(0);
    expect(d.inv.ammo).toBe(createInitialState(0, 1).player.inv.ammo);
    expect(d.cell).toBe(loaded.tactical!.cell);
    expect(Math.hypot(d.pos[0] - map.spawn.home[0], d.pos[2] - map.spawn.home[1])).toBeLessThan(BALANCE.multiplayer.joinOffset + 0.5);
    expect(d.fromBase).toBeUndefined();
    expect(d.warp).toBeGreaterThan(0);
    expect(b.events.some((e) => e.type === 'mateJoined' && e.name === 'D' && !e.back)).toBe(true);
    expect(loaded.colony.log.some((e) => e.text === 'log.mpJoined' && e.params?.name === 'D')).toBe(true);
  });

  it('a player who leaves the room keeps their body for their return (same room or a continued one)', () => {
    const a = threeInRoom();
    const s = a.state;
    s.players!['3']!.inv.ears = 23;
    a.sim.dispatch({ type: 'mpPeer', peer: 3, name: 'C', online: false, gone: true });
    a.run(1);
    expect(s.players!['3']).toBeUndefined();
    expect(s.mp!.resting!.map((p) => [p.name, p.inv.ears])).toEqual([['C', 23]]);
    expect(presentIds(s)).toEqual([1, 2]);
    // Back in the same room under a new seat: their body again (beside the host).
    a.sim.dispatch({ type: 'mpPeer', peer: 4, name: 'C', online: true, mark: 'mC', late: true });
    a.run();
    const c = s.players!['4']!;
    expect([c.inv.ears, c.cell]).toEqual([23, s.tactical!.cell]);
    expect(Math.hypot(c.pos[0] - s.player.pos[0], c.pos[2] - s.player.pos[2])).toBeLessThan(BALANCE.multiplayer.joinOffset + 0.5);
    expect(s.mp!.resting).toBeUndefined();
  });

  it('refuses a damaged body in a multiplayer save; a single-player save has no names', async () => {
    const a = threeInRoom();
    const json = JSON.parse(serialize(a.state)) as Record<string, unknown>;
    (json.players as Record<string, { pos: unknown }>)['2']!.pos = [0, 'x', 0];
    expect(() => deserialize(JSON.stringify(json))).toThrow(SaveError);
    const solo = createInitialState(5, 1);
    const meta = await saveGame(new MemorySaveStore(), 'slot1', solo, 1);
    expect(meta.names).toBeUndefined();
  });
});

describe('MP4: the knobs by the number of players', () => {
  it('scale the zombies about by the players present; a single-player game never reads them', () => {
    const table = BALANCE.multiplayer.byPlayers.active as unknown as number[];
    const was = [...table];
    const a = threeInRoom();
    const solo = createInitialState(21, 1);
    initWorld(solo, grid, scenario);
    beginAt(solo, grid, INLAND);
    // Somewhere with zombies enough that the cap does not hide the factor.
    const cell = grid.landIds.find((id) => {
      const act = cellTactical(a.state, grid, id)?.active ?? 0;
      return act >= 20 && act <= 300;
    })!;
    expect(cell).toBeDefined();
    expect(byPlayers(a.state, 'active')).toBe(1);
    const base = cellTactical(a.state, grid, cell)!.active;
    expect(cellTactical(solo, grid, cell)!.active).toBe(base);
    try {
      table[3] = 1.5;
      expect(byPlayers(a.state, 'active')).toBe(1.5);
      expect(Math.abs(cellTactical(a.state, grid, cell)!.active - Math.min(BALANCE.world.activeMax, base * 1.5))).toBeLessThanOrEqual(1);
      expect(byPlayers(solo, 'active')).toBe(1);
      expect(cellTactical(solo, grid, cell)!.active).toBe(base);
      // One of the three leaves: the table's entry for two.
      a.sim.dispatch({ type: 'mpPeer', peer: 3, name: 'C', online: false, gone: true });
      a.run(1);
      expect(byPlayers(a.state, 'active')).toBe(table[2]);
    } finally {
      table.splice(0, table.length, ...was);
    }
  });
});

