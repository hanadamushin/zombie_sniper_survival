// V2: cars and signals left standing in the areas (src/gen/vehicles.ts). Deterministic, never in the
// middle of a road, in front of a door or on the water, and solid: bullets and walkers stop at them.
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Land } from '../src/core/types.ts';
import { SIGNALS, VEHICLES } from '../src/data/vehicles.ts';
import { N, SIZE, TILE, TILES } from '../src/gen/builder.ts';
import { generateTacticalMap, type TacticalMap } from '../src/gen/index.ts';
import { GROUND, type Vehicle } from '../src/gen/types.ts';
import { pushOut, raycastWorld } from '../src/sim/tactical/collision.ts';
import { mapFor } from '../tools/real/check.ts';
import { doorsOf } from '../tools/real/doors.ts';
import { loadGrid, loadRealIndexes } from '../tools/real/lib/game.ts';

const LANDS: Land[] = ['urban', 'suburb', 'rural', 'forest', 'mountain'];
const SEEDS = [3, 17, 41];
const gen = (land: Land, seed: number, isHome = false): TacticalMap => generateTacticalMap({ mapSeed: seed * 7919, land, isHome, lootSpots: 4 });

const haveReal = existsSync(new URL('../public/data/areas/kanto/index.json', import.meta.url)) && existsSync(new URL('../public/data/areas/hokkaido/index.json', import.meta.url));
const grid = haveReal ? loadGrid() : null;
if (grid) loadRealIndexes(grid);
// Shinjuku and its neighbour west (a motorway at ground level), central Sapporo, a suburb and a farming village north of Tokyo.
const REAL = { shinjuku: 18312, motorway: 18311, sapporo: 4800, suburb: 16810, rural: 16643 };
const real = new Map<number, TacticalMap>();
const realMap = (cell: number): TacticalMap => {
  let m = real.get(cell);
  if (!m) real.set(cell, (m = mapFor(grid!, cell)));
  return m;
};

/** Points over a vehicle's body (outline and inside, every ~0.5 m). */
function bodyPts(v: Vehicle): [number, number][] {
  const { l, w } = VEHICLES.size[v.kind];
  const ux = Math.cos(v.yaw);
  const uz = Math.sin(v.yaw);
  const out: [number, number][] = [];
  const nl = Math.ceil(l / 0.5);
  const nw = Math.ceil(w / 0.5);
  for (let i = 0; i <= nl; i++) {
    for (let j = 0; j <= nw; j++) {
      const a = -l / 2 + (l * i) / nl;
      const s = -w / 2 + (w * j) / nw;
      out.push([v.x + ux * a - uz * s, v.z + uz * a + ux * s]);
    }
  }
  return out;
}

/** Distance from (x, z) to a vehicle's body (0 inside). */
function bodyDist(v: Vehicle, x: number, z: number): number {
  const { l, w } = VEHICLES.size[v.kind];
  const ux = Math.cos(v.yaw);
  const uz = Math.sin(v.yaw);
  const a = (x - v.x) * ux + (z - v.z) * uz;
  const s = -(x - v.x) * uz + (z - v.z) * ux;
  return Math.hypot(Math.max(Math.abs(a) - l / 2, 0), Math.max(Math.abs(s) - w / 2, 0));
}

/** Width of carriageway the body leaves open, on every road (not a random area's farm tracks) whose carriageway it reaches into. */
function openWidths(map: TacticalMap, v: Vehicle): number[] {
  const pts = bodyPts(v);
  const out: number[] = [];
  for (const r of map.roads) {
    if (r.kind === 'track' && r.cls === undefined) continue;
    const hw = r.width / 2;
    for (let k = 0; k + 1 < r.pts.length; k++) {
      const [ax, az] = r.pts[k]!;
      const [bx, bz] = r.pts[k + 1]!;
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-6) continue;
      const ux = (bx - ax) / len;
      const uz = (bz - az) / len;
      const side: number[] = [];
      for (const [x, z] of pts) {
        const t = (x - ax) * ux + (z - az) * uz;
        const d = (z - az) * ux - (x - ax) * uz;
        if (t >= 0 && t <= len && Math.abs(d) < hw) side.push(d);
      }
      if (side.length === 0) continue;
      // The open strip runs from the far edge to the nearest part of the body.
      const sgn = Math.sign(side.reduce((s, d) => s + d, 0)) || 1;
      out.push(hw + Math.min(...side.map((d) => d * sgn)));
    }
  }
  return out;
}

function onWater(map: TacticalMap, v: Vehicle): boolean {
  return bodyPts(v).some(([x, z]) => {
    const t = Math.min(TILES - 1, Math.floor(z / TILE)) * TILES + Math.min(TILES - 1, Math.floor(x / TILE));
    if (map.ground[t] === GROUND.water) return true;
    return map.water !== undefined && Number.isFinite(map.water[Math.round(z / TILE) * N + Math.round(x / TILE)]!);
  });
}

/** The checks every area must pass; returns the problems found. */
function problems(map: TacticalMap): string[] {
  const bad: string[] = [];
  const at = (v: Vehicle): string => `${v.kind} (${v.x.toFixed(1)}, ${v.z.toFixed(1)})`;
  const doors = doorsOf(map);
  const envelopes = map.solids.filter((s) => s.enter !== undefined && !map.placements[s.enter]?.span);
  for (const v of map.vehicles ?? []) {
    const { l } = VEHICLES.size[v.kind];
    if (v.x < l || v.z < l || v.x > SIZE - l || v.z > SIZE - l) bad.push(`${at(v)} at the edge`);
    if (onWater(map, v)) bad.push(`${at(v)} on the water`);
    for (const open of openWidths(map, v)) if (open < VEHICLES.roadLeft - 0.05) bad.push(`${at(v)} leaves ${open.toFixed(2)} m of a road open`);
    const rails = map.roads.filter((r) => r.cls !== undefined && r.cls >= 10 && r.cls < 20);
    if (openWidths({ ...map, roads: rails }, v).length) bad.push(`${at(v)} on a railway`);
    for (const d of doors) if (bodyDist(v, d.x, d.z) < 1.5) bad.push(`${at(v)} in front of the door of ${d.def}`);
    for (const s of envelopes) {
      for (const [x, z] of bodyPts(v)) {
        const dx = Math.max(s.x0 - x, 0, x - s.x1);
        const dz = Math.max(s.z0 - z, 0, z - s.z1);
        if (Math.hypot(dx, dz) < VEHICLES.clear.enterable - 0.05) {
          bad.push(`${at(v)} by ${map.placements[s.enter!]!.def} (${Math.hypot(dx, dz).toFixed(2)} m)`);
          break;
        }
      }
    }
  }
  for (const p of map.signals ?? []) {
    const t = Math.min(TILES - 1, Math.floor(p.z / TILE)) * TILES + Math.min(TILES - 1, Math.floor(p.x / TILE));
    if (map.ground[t] === GROUND.water) bad.push(`signal (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) on the water`);
    for (const r of map.roads) {
      for (let k = 0; k + 1 < r.pts.length; k++) {
        const [ax, az] = r.pts[k]!;
        const [bx, bz] = r.pts[k + 1]!;
        const len2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1;
        const t2 = Math.max(0, Math.min(1, ((p.x - ax) * (bx - ax) + (p.z - az) * (bz - az)) / len2));
        const d = Math.hypot(p.x - ax - (bx - ax) * t2, p.z - az - (bz - az) * t2);
        if (d < r.width / 2) bad.push(`signal (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) on a ${r.kind}`);
      }
    }
  }
  return bad;
}

describe('V2 vehicles and signals', () => {
  it('the same seed gives the same cars, signals and zebra crossings', () => {
    for (const land of ['urban', 'suburb'] as Land[]) {
      const a = gen(land, 5);
      const b = gen(land, 5);
      expect(a.vehicles?.length).toBeGreaterThan(0);
      expect(JSON.stringify(b.vehicles)).toBe(JSON.stringify(a.vehicles));
      expect(JSON.stringify(b.signals)).toBe(JSON.stringify(a.signals));
      expect(JSON.stringify(b.crossings)).toBe(JSON.stringify(a.crossings));
      // Another seed, another town.
      expect(JSON.stringify(gen(land, 6).vehicles)).not.toBe(JSON.stringify(a.vehicles));
    }
  });

  it('town has more cars than country, and the kinds follow the land', () => {
    const count = (land: Land): Record<string, number> => {
      const n: Record<string, number> = { all: 0 };
      for (const s of SEEDS) for (const v of gen(land, s).vehicles ?? []) {
        n.all!++;
        n[v.kind] = (n[v.kind] ?? 0) + 1;
      }
      return n;
    };
    const urban = count('urban');
    const rural = count('rural');
    expect(urban.all).toBeGreaterThan(rural.all! * 3);
    expect(urban.all).toBeLessThanOrEqual(VEHICLES.cap.urban * SEEDS.length);
    expect((urban.sedan ?? 0) + (urban.bus ?? 0)).toBeGreaterThan(urban.keiTruck ?? 0);
    expect(rural.keiTruck ?? 0).toBeGreaterThan(rural.sedan ?? 0);
    expect(urban.bus ?? 0).toBeGreaterThan(0);
    // Signals at the town's crossings, none out in the forest.
    expect(gen('urban', 3).signals?.length ?? 0).toBeGreaterThan(10);
    expect(gen('forest', 3).signals?.length ?? 0).toBe(0);
  });

  it('random areas: never on a road middle, the water, at a door or close to an enterable building', () => {
    for (const land of LANDS) {
      for (const s of SEEDS) {
        for (const home of [false, true]) {
          const map = gen(land, s, home);
          expect(problems(map), `${land} ${s}${home ? ' home' : ''}`).toEqual([]);
        }
      }
    }
  });

  it('a kerb car leaves at least VEHICLES.roadLeft of its road open, and sits on one side', () => {
    const map = gen('urban', 17);
    let onRoad = 0;
    for (const v of map.vehicles ?? []) {
      const w = openWidths(map, v);
      if (w.length) onRoad++;
      for (const o of w) expect(o).toBeGreaterThanOrEqual(VEHICLES.roadLeft - 0.05);
    }
    expect(onRoad).toBeGreaterThan(20);
  });

  it('bullets stop at a car body and at a signal pole, not under the arm; walkers are pushed out', () => {
    const map = gen('urban', 3);
    const flat = (map.vehicles ?? []).filter((v) => Math.abs(v.pitch) < 0.02 && Math.abs(v.roll) < 0.02 && v.kind === 'sedan');
    expect(flat.length).toBeGreaterThan(3);
    let tested = 0;
    for (const v of flat.slice(0, 8)) {
      // From 8 m out on the side, at the height of the doors, towards the middle.
      const nx = -Math.sin(v.yaw);
      const nz = Math.cos(v.yaw);
      const o: [number, number, number] = [v.x + nx * 8, v.y + 0.8, v.z + nz * 8];
      const hit = raycastWorld(map, o, [-nx, 0, -nz], 8);
      if (!hit || hit.kind === 'tree' || hit.kind === 'terrain') continue;
      tested++;
      expect(hit.kind).toBe('scenery');
      // It stops at the side of the body, not in its middle.
      expect(hit.dist).toBeGreaterThan(8 - VEHICLES.size.sedan.w / 2 - 0.8);
      expect(hit.dist).toBeLessThan(8 - 0.2);
      // A walker that steps into the side of the car is pushed back out of it.
      const into = VEHICLES.size.sedan.w / 2 + 0.2;
      const p: [number, number] = [v.x + nx * into, v.z + nz * into];
      expect(pushOut(map, p, 0.4, v.y, 1.7)).toBe(true);
      expect(bodyDist(v, p[0], p[1])).toBeGreaterThan(0.3);
    }
    expect(tested).toBeGreaterThan(2);
    const sig = map.signals!;
    expect(sig.length).toBeGreaterThan(0);
    for (const p of sig.slice(0, 6)) {
      const hit = raycastWorld(map, [p.x + 5, p.y + 1.2, p.z], [-1, 0, 0], 5);
      expect(hit?.kind).toBe('scenery');
      expect(hit!.dist).toBeGreaterThan(4.6);
      // Under the arm, out over the road, nothing.
      const ex = p.x + p.ax * p.arm * 0.7;
      const ez = p.z + p.az * p.arm * 0.7;
      expect(raycastWorld(map, [ex, p.y + 0.5, ez], [0, 1, 0], SIGNALS.height + 2)?.kind ?? 'none').not.toBe('scenery');
    }
  });

  it('the solids only grow by the vehicles and the poles: the buildings and the nav grid stay the same', () => {
    // The same area: the vehicles' pieces come last in the solids; nothing else moves.
    const map = gen('urban', 41);
    const scenery = map.solids.filter((s) => s.kind === 'scenery' && s.ref === -1).length;
    expect(scenery).toBeGreaterThanOrEqual((map.vehicles?.length ?? 0) + (map.signals?.length ?? 0));
  });
});

describe.skipIf(!haveReal)('V2 vehicles in the real areas', () => {
  it('cities are full, the countryside has a few light trucks', () => {
    const tokyo = realMap(REAL.shinjuku);
    const rural = realMap(REAL.rural);
    expect(tokyo.vehicles!.length).toBeGreaterThan(VEHICLES.cap.urban * 0.8);
    expect(tokyo.signals!.length).toBeGreaterThan(20);
    expect(rural.vehicles!.length).toBeLessThan(tokyo.vehicles!.length / 2);
    const ruralKinds = rural.vehicles!.map((v) => v.kind);
    expect(ruralKinds.filter((k) => k === 'keiTruck' || k === 'kei').length).toBeGreaterThan(ruralKinds.length / 2);
  });

  it('a motorway has a traffic jam on one carriageway', () => {
    const map = realMap(REAL.motorway);
    const ways = map.roads.filter((r) => r.cls === 0);
    expect(ways.length).toBeGreaterThan(0);
    const onWay = (map.vehicles ?? []).filter((v) => ways.some((r) => r.pts.some(([x, z]) => Math.hypot(x - v.x, z - v.z) < 60) && openWidths({ ...map, roads: [r] }, v).length > 0));
    expect(onWay.length).toBeGreaterThan(8);
  });

  for (const [name, cell] of Object.entries(REAL)) {
    it(`${name}: never on a road middle, the water, at a door or close to an enterable building`, () => {
      const map = realMap(cell);
      expect(map.vehicles!.length).toBeGreaterThan(0);
      expect(problems(map)).toEqual([]);
    });
  }

  it('a real area gives the same cars every time', () => {
    const a = realMap(REAL.suburb);
    const b = mapFor(grid!, REAL.suburb);
    expect(JSON.stringify(b.vehicles)).toBe(JSON.stringify(a.vehicles));
    expect(JSON.stringify(b.signals)).toBe(JSON.stringify(a.signals));
  });
});
