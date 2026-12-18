// P2: survivors stood buried in raised floors. Someone who only has a place on the map (a survivor at
// home, the partner, a person in hiding) was put on whatever supportAt found from 0.6 m over the ground
// (step-up 0.5 m: 1.1 m at most), and people in hiding at the ground itself — but a building's ground
// level is the highest ground under it, so on a slope its floor is metres over the ground on the low
// side, and every floor has a plinth. feetAt (sim/tactical/collision.ts) asks the building for its floor.
import { describe, expect, it } from 'vitest';
import type { TacticalState } from '../src/core/types.ts';
import { TACTICAL } from '../src/data/tactical.ts';
import { addEnterable, createFlatBuilder } from '../src/gen/builder.ts';
import { BUILDING_DEFS, detailOf, type BuildingDef, type BuildingDetail, type Rot } from '../src/gen/buildings/index.ts';
import { addDoorSteps } from '../src/gen/doorsteps.ts';
import { finishMap, type TacticalMap } from '../src/gen/index.ts';
import { routeTo } from '../src/sim/colony/ai.ts';
import { hideoutFeet } from '../src/sim/colony/encounters.ts';
import { feetAt, heightAt, supportAt } from '../src/sim/tactical/collision.ts';
import { whereIs } from '../src/sim/tactical/indoor.ts';
import { mapFor } from '../tools/real/check.ts';
import { loadGrid, loadRealIndexes } from '../tools/real/lib/game.ts';

const def = (id: string): BuildingDef => BUILDING_DEFS.find((d) => d.id === id)!;
/** What the feet were put on before P2. */
const before = (map: TacticalMap, x: number, z: number): number => supportAt(map, x, z, heightAt(map, x, z) + 0.6);
/** Furniture someone may stand on is at most this far over the floor (the probe and the step-up). */
const OVER = TACTICAL.interior.feet.floorProbe + TACTICAL.player.stepUp + 1e-6;

function house(id: string, base?: number): { map: TacticalMap; det: BuildingDetail } {
  const d = def(id);
  const b = createFlatBuilder(0);
  addEnterable(b, id, 100, 100, d.size.w[0], d.size.d[0], 1 as Rot, base);
  addDoorSteps(b);
  const map = finishMap(b);
  return { map, det: detailOf(map.placements[0]!) };
}

/** Middles of the ground-storey rooms that are the lowest room there. */
function groundRooms(det: BuildingDetail): { x: number; z: number; floor: number }[] {
  return det.rooms.filter((r) => r.level === 0).map((r) => ({ x: (r.wx0 + r.wx1) / 2, z: (r.wz0 + r.wz1) / 2, floor: r.wy }))
    .filter((p) => !det.rooms.some((q) => q.level === 0 && q.wy < p.floor - 1e-6 && p.x >= q.wx0 && p.x <= q.wx1 && p.z >= q.wz0 && p.z <= q.wz1));
}

/** The state of an area as far as the people in hiding need it: its search points. */
function tactical(det: BuildingDetail): TacticalState {
  const lootSpots = det.search.map((s, id) => ({ id, pos: [s.wpos[0], s.wpos[2]] as [number, number], taken: false, y: s.wpos[1] }));
  return { lootSpots, hideouts: [] } as unknown as TacticalState;
}

describe('P2 feet on raised floors', () => {
  it('a floor 0.5 m over the ground (house.kominka): everybody inside stands on it', () => {
    const { map, det } = house('house.kominka');
    expect(def('house.kominka').plinth).toBe(0.5);
    const rooms = groundRooms(det);
    const raised = rooms.filter((p) => Math.abs(p.floor - 0.5) < 1e-6);
    expect(raised.length).toBeGreaterThan(2);
    let onFloor = 0;
    for (const p of rooms) {
      const y = feetAt(map, p.x, p.z);
      expect(y).toBeGreaterThanOrEqual(p.floor - 1e-6);
      expect(y).toBeLessThanOrEqual(p.floor + OVER);
      if (Math.abs(y - p.floor) < 1e-6) onFloor++;
    }
    expect(onFloor).toBeGreaterThan(rooms.length / 2);
    // People in hiding at its shelves: on the floor there, not on the ground under it (they were drawn at heightAt).
    const t = tactical(det);
    const ground = t.lootSpots.filter((s) => s.y! < 1);
    expect(ground.length).toBeGreaterThan(0);
    for (const s of ground) {
      expect(heightAt(map, s.pos[0], s.pos[1])).toBe(0);
      expect(s.y!).toBeGreaterThan(0.1);
      expect(hideoutFeet(t, map, { spot: s.id, pos: s.pos, met: false })).toBe(s.y);
      // The same without the search point (an old save's, a camp's place): from the map alone.
      expect(Math.abs(feetAt(map, s.pos[0], s.pos[1]) - s.y!)).toBeLessThan(1e-6);
    }
  });

  it('a lot 1 m over the ground (house.hiraya on a slope): on the floor, where the old probe found the ground', () => {
    const { map, det } = house('house.hiraya', 1);
    const floor = 1 + def('house.hiraya').plinth;
    const rooms = groundRooms(det);
    expect(rooms.length).toBeGreaterThan(2);
    for (const p of rooms) {
      expect(Math.abs(p.floor - floor)).toBeLessThan(1e-6);
      expect(heightAt(map, p.x, p.z)).toBe(0);
      // Before: 0.6 + 0.5 m over the ground does not reach a floor 1.45 m up.
      expect(before(map, p.x, p.z)).toBe(0);
      const y = feetAt(map, p.x, p.z);
      expect(y).toBeGreaterThanOrEqual(floor - 1e-6);
      expect(y).toBeLessThanOrEqual(floor + OVER);
      // ... and so they are found in their room (the way through the building starts from it).
      expect(whereIs(map, p.x, y, p.z)?.room ?? -1).toBeGreaterThanOrEqual(0);
    }
    // In a doorway between two rooms (in neither): still on the floor.
    const inner = det.links.find((l) => l.a >= 0 && l.b >= 0 && l.kind !== 'stairs' && l.kind !== 'ladder');
    if (inner) {
      const m = inner.wpts[Math.floor(inner.wpts.length / 2)]!;
      expect(Math.abs(feetAt(map, m[0], m[2]) - m[1])).toBeLessThan(0.05);
    }
    // The steps up to the door were added: along them the feet follow the flight, from the ground to the floor.
    const p = map.placements[0]!;
    expect(p.steps?.length ?? 0).toBeGreaterThan(0);
    for (const st of p.steps!) {
      const l = det.links[st.link]!;
      const way = l.a === -1 ? l.wpts : [...l.wpts].reverse();
      expect(Math.abs(feetAt(map, way[0]![0], way[0]![2]))).toBeLessThan(0.05);
      let prev = 0;
      for (const q of way) {
        const y = feetAt(map, q[0], q[2]);
        expect(Math.abs(y - q[1]), `${q}`).toBeLessThanOrEqual(def('house.hiraya').plinth + 0.05);
        expect(y).toBeGreaterThanOrEqual(prev - 1e-6);
        prev = y;
      }
      expect(Math.abs(prev - floor)).toBeLessThan(1e-6);
    }
    // A survivor's way from outside to a room goes in through the door (it was a straight line through the wall:
    // at ground height the goal was in no room).
    const door = det.links[p.steps![0]!.link]!;
    const foot = (door.a === -1 ? door.wpts : [...door.wpts].reverse())[0]!;
    const goal = rooms.find((r) => whereIs(map, r.x, feetAt(map, r.x, r.z), r.z)!.room !== (door.a === -1 ? door.b : door.a)) ?? rooms[0]!;
    const from: [number, number] = [foot[0] + (foot[0] < 100 ? -3 : foot[0] > p.x1 ? 3 : 0), foot[2] + (foot[2] < 100 ? -3 : foot[2] > p.z1 ? 3 : 0)];
    const path = routeTo(map, null, from, [goal.x, goal.z]);
    expect(path.length).toBeGreaterThan(2);
    expect(path.some((q) => Math.hypot(q[0] - foot[0], q[1] - foot[2]) < 0.05)).toBe(true);
  });

  it('nobody on an upper floor is dropped to the ground floor (house.wood2)', () => {
    const { map, det } = house('house.wood2', 1);
    const t = tactical(det);
    const upper = t.lootSpots.filter((s) => s.y! - 1 > 2);
    expect(upper.length).toBeGreaterThan(0);
    for (const s of upper) {
      // A person hiding at an upstairs shelf, an elite with a height of their own.
      expect(hideoutFeet(t, map, { spot: s.id, pos: s.pos, met: false })).toBe(s.y);
      expect(hideoutFeet(t, map, { spot: -1, pos: s.pos, met: false, y: s.y! })).toBe(s.y);
      // Those with a height (companions, the player's peers) are supported from it: still upstairs.
      expect(Math.abs(supportAt(map, s.pos[0], s.pos[1], s.y! + 0.6) - s.y!)).toBeLessThanOrEqual(0.6 + TACTICAL.player.stepUp);
      expect(supportAt(map, s.pos[0], s.pos[1], s.y! + 0.6)).toBeGreaterThanOrEqual(s.y!);
      // Someone with only a place on the map is on the ground storey there (survivors at home have no height).
      expect(feetAt(map, s.pos[0], s.pos[1])).toBeLessThan(s.y! - 2);
      expect(feetAt(map, s.pos[0], s.pos[1])).toBeGreaterThanOrEqual(1 + def('house.wood2').plinth - 1e-6);
    }
  });

  it('outside the buildings nothing changes: the ground, or something low on it', () => {
    const { map } = house('house.hiraya', 1);
    for (const [x, z] of [[40, 40], [90, 90], [300, 200]] as const) expect(feetAt(map, x, z)).toBe(before(map, x, z));
  });

  it('the first start (a farming village on a slope): every search point and ground room is stood on', () => {
    const grid = loadGrid();
    loadRealIndexes(grid);
    const map = mapFor(grid, 22758, true);
    const inside = map.lootSpots.filter((s) => s.y !== undefined);
    expect(inside.length).toBeGreaterThan(5);
    const t = { lootSpots: inside.map((s) => ({ id: s.id, pos: s.pos, taken: false, y: s.y })), hideouts: [] } as unknown as TacticalState;
    let buried = 0;
    for (const s of inside) {
      const y = hideoutFeet(t, map, { spot: s.id, pos: [s.pos[0], s.pos[1]], met: false });
      expect(y).toBe(s.y);
      expect(Math.abs(supportAt(map, s.pos[0], s.pos[1], y + 0.1) - y)).toBeLessThan(0.02);
      // Where they were drawn before: the ground.
      if (y - heightAt(map, s.pos[0], s.pos[1]) > 0.1) buried++;
    }
    expect(buried).toBe(inside.length);
    let rooms = 0;
    let low = 0;
    for (const p of map.placements) {
      if (def(p.def).exteriorOnly) continue;
      for (const r of groundRooms(detailOf(p))) {
        rooms++;
        if (before(map, r.x, r.z) < r.floor - 0.02) low++;
        const y = feetAt(map, r.x, r.z);
        expect(y, `${p.def} (${r.x.toFixed(1)}, ${r.z.toFixed(1)})`).toBeGreaterThanOrEqual(r.floor - 0.02);
        expect(y, `${p.def} (${r.x.toFixed(1)}, ${r.z.toFixed(1)})`).toBeLessThanOrEqual(r.floor + OVER);
      }
    }
    expect(rooms).toBeGreaterThan(100);
    // Before: a good part of the rooms of the village's houses were over the probe.
    expect(low / rooms).toBeGreaterThan(0.2);
  });
});
