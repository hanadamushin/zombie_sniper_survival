// 09b: steps up to the doors of buildings on sloping ground (src/gen/doorsteps.ts). A building's ground
// level is the highest ground under it, so on a slope its low side stood up to a few metres above the
// street and nobody could walk in. The count over all 4,108 areas is tools/real/doors.ts (minutes); here
// the centre of Sapporo, where the problem was found, and the flat yard.
import { describe, expect, it } from 'vitest';
import { DOORSTEPS } from '../src/data/architecture.ts';
import { TACTICAL } from '../src/data/tactical.ts';
import { detailOf } from '../src/gen/buildings/index.ts';
import { setDoorSteps } from '../src/gen/doorsteps.ts';
import { heightAt } from '../src/sim/tactical/collision.ts';
import { indoorPath, indoorStep } from '../src/sim/tactical/indoor.ts';
import { mapFor } from '../tools/real/check.ts';
import { doorsOf, walkIn } from '../tools/real/doors.ts';
import { ZOMBIES } from '../src/data/zombies.ts';
import { loadGrid, loadRealIndexes } from '../tools/real/lib/game.ts';

const grid = loadGrid();
loadRealIndexes(grid);
const SAPPORO = 4800;
const STEP = TACTICAL.player.stepUp;

describe('09b door steps', () => {
  const map = mapFor(grid, SAPPORO);
  const doors = doorsOf(map);

  it('every outside door of central Sapporo can be walked into; without the steps a third could not', () => {
    expect(doors.length).toBeGreaterThan(500);
    const bad = doors.filter((d) => !d.ok || d.climb > STEP + 1e-6);
    expect(bad.map((d) => `${d.def} (${d.x.toFixed(0)}, ${d.z.toFixed(0)}) ${d.climb}`)).toEqual([]);
    setDoorSteps(false);
    try {
      const before = doorsOf(mapFor(grid, SAPPORO));
      const stuck = before.filter((d) => !d.ok || d.climb > STEP + 1e-6);
      expect(stuck.length / before.length).toBeGreaterThan(0.25);
    } finally {
      setDoorSteps(true);
    }
  });

  it('the flights rise by no more than a step at a time, down to the ground', () => {
    const stepped = map.placements.filter((p) => p.steps);
    expect(stepped.length).toBeGreaterThan(300);
    let flights = 0;
    for (const p of stepped) {
      const det = detailOf(p);
      for (const st of p.steps!) {
        const l = det.links[st.link];
        if (!l) continue; // behind a key door
        const pts = l.a === -1 ? l.wpts : [...l.wpts].reverse();
        // The way in starts on the ground at the foot.
        expect(Math.abs(pts[0]![1] - heightAt(map, pts[0]![0], pts[0]![2]))).toBeLessThan(0.05);
        const w = walkIn(map, pts, pts[pts.length - 1]![1]);
        expect(w.climb, `${p.def} at (${p.x0.toFixed(0)}, ${p.z0.toFixed(0)})`).toBeLessThanOrEqual(DOORSTEPS.last + 0.02);
        flights++;
      }
    }
    expect(flights).toBeGreaterThan(400);
    // The boxes are plain stair solids of their building; they do not close the nav tiles.
    const boxes = map.solids.filter((s) => s.kind === 'stair' && map.buildings[s.ref]?.enter !== undefined);
    expect(boxes.length).toBeGreaterThan(flights);
    for (const s of boxes.slice(0, 200)) expect(s.y1 - s.y0).toBeGreaterThanOrEqual(DOORSTEPS.thick - 1e-6);
  });

  it('zombies are led to the foot of the steps, then up them and in', () => {
    // The building with the highest sill that has a flight (and one way in, so that the route is that door).
    const oneDoor = (enter: number): boolean => detailOf(map.placements[enter]!).links.filter((l) => l.a === -1 || l.b === -1).length === 1;
    const best = doors.filter((d) => map.placements[d.enter]!.steps?.some((s) => s.link === d.link) && oneDoor(d.enter)).sort((a, b) => b.sill - a.sill)[0]!;
    expect(best.sill).toBeGreaterThan(1.5);
    const p = map.placements[best.enter]!;
    const det = detailOf(p);
    const l = det.links[best.link]!;
    const pts = l.a === -1 ? l.wpts : [...l.wpts].reverse();
    const foot = pts[0]!;
    const inside = pts[pts.length - 1]!;
    // From a few metres beyond the foot, a walker heading for the room is sent to the foot first (2 m: clear of what stands beyond the foot).
    const out = pts[1]!;
    const d = Math.hypot(foot[0] - out[0], foot[2] - out[2]) || 1;
    const from: [number, number, number] = [foot[0] + ((foot[0] - out[0]) / d) * 2, heightAt(map, foot[0] + ((foot[0] - out[0]) / d) * 2, foot[2] + ((foot[2] - out[2]) / d) * 2), foot[2] + ((foot[2] - out[2]) / d) * 2];
    const next = indoorStep(map, { pos: from }, 0.32, inside);
    expect(next).not.toBeNull();
    expect(Math.hypot(next![0] - foot[0], next![2] - foot[2])).toBeLessThan(0.01);
    // The whole path walks.
    const path = indoorPath(map, from, inside, 0.32)!;
    const w = walkIn(map, [from, ...path], inside[1]);
    expect(w.climb).toBeLessThanOrEqual(STEP);
    expect(Math.abs(w.y - inside[1])).toBeLessThan(0.3);
  });
});

// P1: the owner found houses whose entrance steps had an invisible wall. A walker is wider than a step
// is deep (the player 0.35 m in radius, a step 0.3 m), so on the ground in front of the bottom step it
// already touches the second one, which was up to 0.3 + 0.25 m above its feet — over the 0.5 m it may
// step up. The paper walk above went on through pushes of a few centimetres and did not see it.
describe('P1 door steps: the player walks in', () => {
  it('a walker never touches a step more than the step-up above its feet', () => {
    const up = Math.min(TACTICAL.player.stepUp, 0.5);
    const radius = Math.max(TACTICAL.player.radius, ...['walker', 'runner', 'crawler'].map((k) => ZOMBIES[k as 'walker'].radius));
    for (const going of [DOORSTEPS.going, DOORSTEPS.tightGoing, DOORSTEPS.steepGoing]) {
      // Steps within the walker's radius of the edge it is about to step onto (that one and the next ones).
      const touched = Math.ceil(radius / going);
      expect(touched, `going ${going}`).toBeLessThanOrEqual(2);
      expect(DOORSTEPS.last + (touched - 1) * DOORSTEPS.rise).toBeLessThanOrEqual(up - 0.02);
      expect(touched * DOORSTEPS.rise).toBeLessThanOrEqual(up - 0.02);
    }
  });

  for (const [name, cell] of [['central Sapporo', SAPPORO], ['the first start (a farming village on a slope)', 22758]] as const) {
    it(`the player (updatePlayer) and the zombies walk into every house of ${name}`, () => {
      const m = mapFor(grid, cell);
      const houses = doorsOf(m, true, ['house.', 'apartment.']);
      expect(houses.filter((d) => d.steps).length).toBeGreaterThan(cell === SAPPORO ? 50 : 10);
      // From the foot, and from 2 m out (where nothing to be seen stands in the way).
      const bad = houses.filter((d) => d.player![0] === false || d.player![1] === false || !d.zombies![0] || !d.zombies![1]);
      expect(bad.map((d) => `${d.def} (${d.x.toFixed(1)}, ${d.z.toFixed(1)}) sill ${d.sill.toFixed(2)} player ${d.player!.join('/')} zombies ${d.zombies!.join('/')} stuck ${d.stuck?.map((v) => v.toFixed(2)).join(',')}`)).toEqual([]);
    });
  }

  it('a 0.44 m threshold with the ground falling away behind it gets steps (more than the step-up within a walker\'s radius)', () => {
    const m = mapFor(grid, 14817);
    const d = doorsOf(m, true, ['house.tenpo']).find((q) => Math.hypot(q.x - 537.9, q.z - 558.9) < 1)!;
    expect(d.sill).toBeGreaterThan(STEP);
    expect(d.steps).toBe(true);
    expect(d.player![0]).toBe(true);
  });

  it('no step stands in deep water (a flight beside a pond was a wall half way up)', () => {
    const m = mapFor(grid, 9478);
    const water = m.water!;
    let steps = 0;
    for (const s of m.solids) {
      if (s.kind !== 'stair' || m.buildings[s.ref]?.enter === undefined) continue;
      steps++;
      for (const [x, z] of [[s.x0, s.z0], [s.x1, s.z1], [(s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2]] as const) {
        const level = water[Math.round(z / m.tile) * m.n + Math.round(x / m.tile)]!;
        if (Number.isFinite(level)) expect(level - s.y1).toBeLessThanOrEqual(TACTICAL.player.wadeMax);
      }
    }
    expect(steps).toBeGreaterThan(100);
    const d = doorsOf(m, true, ['house.nisetai']).find((q) => Math.hypot(q.x - 286.8, q.z - 280.1) < 1)!;
    expect(d.player![0]).toBe(true);
  });
});
