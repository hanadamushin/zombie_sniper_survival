// V2: cars, trucks and buses left standing in an area, and the traffic signals of its main crossings
// (scenery: nobody drives them; data/vehicles.ts VEHICLES / SIGNALS, docs/02_systems_spec.md §3.13).
//
// Placed after everything else of a layout (the door steps included), before finishMap() builds the
// nav grid and the collision hash:
//   signals   poles at the corners of the crossings of the main roads (the real national, prefectural
//             and wide roads; the town's wide streets in the core; a random area's avenues), the arm
//             over the road; a zebra crossing on each arm (drawn in the ground texture)
//   jam       on a motorway: stretches of one carriageway full of cars, bumper to bumper
//   car parks bays in rows, a share of them taken
//   shops     a car or two in front of a filling station, a drive-in store, a family restaurant
//   houses    a car in the yard beside a house (a light truck at a farmhouse)
//   kerb      parked by the kerb along the roads, one side of a stretch only, some askew (an accident)
// How many and which kinds come from the district of the point (data/placement.ts districts: the town
// grade of the real data and the municipality's grade, or the random area's land) and the cell's land.
//
// Nothing is put where it would block a way: never on another road's carriageway, a kerb car always
// leaves VEHICLES.roadLeft of its road open, and every vehicle keeps VEHICLES.clear.enterable from an
// enterable building's envelope (the doors and the 2 m the doors check walks in from), clear of the
// door steps, the other solids, trees and rocks, water, bridge decks, the home base and the map edge.
// A vehicle collides as 'scenery' solids: axis-aligned pieces along its turned body (bullets, people
// and zombies stop at it; zombies count it as cover). The nav grid does not know it (they walk round).

import { chance, rand, randInt, randRange, type RngState } from '../core/rng.ts';
import type { Land } from '../core/types.ts';
import { SIGNALS, VEHICLES, type VehicleKind } from '../data/vehicles.ts';
import type { District } from '../data/placement.ts';
import { hAt, inHomeZone, rngOf, SIZE, TILE, TILES, N, type Builder } from './builder.ts';
import { districtOf } from './placement.ts';
import { luAt, townGrade } from './real/layout.ts';
import { LU, LINE } from './real/format.ts';
import { GROUND, trunkRadius, type Crossing, type Road, type Signal, type Solid, type Vehicle } from './types.ts';

const V = VEHICLES;
const S = SIGNALS;
const CELL = 16;
const GN = SIZE / CELL;
const cellOf = (v: number): number => Math.min(GN - 1, Math.max(0, Math.floor(v / CELL)));

interface Seg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  hw: number;
  road: number;
}

/** Spatial buckets (16 m) of everything a vehicle must keep clear of. */
interface Index {
  solids: number[][];
  segs: Seg[];
  segCells: number[][];
  trees: number[][];
  rocks: number[][];
  brush: number[][];
}

function bucket(cells: number[][], x0: number, z0: number, x1: number, z1: number, i: number): void {
  for (let cz = cellOf(z0); cz <= cellOf(z1); cz++) for (let cx = cellOf(x0); cx <= cellOf(x1); cx++) cells[cz * GN + cx]!.push(i);
}

function indexOf(b: Builder): Index {
  const empty = (): number[][] => Array.from({ length: GN * GN }, () => []);
  const ix: Index = { solids: empty(), segs: [], segCells: empty(), trees: empty(), rocks: empty(), brush: empty() };
  b.solids.forEach((s, i) => bucket(ix.solids, s.x0, s.z0, s.x1, s.z1, i));
  b.roads.forEach((r, ri) => {
    for (let k = 0; k + 1 < r.pts.length; k++) {
      const [ax, az] = r.pts[k]!;
      const [bx, bz] = r.pts[k + 1]!;
      const hw = r.width / 2;
      bucket(ix.segCells, Math.min(ax, bx) - hw, Math.min(az, bz) - hw, Math.max(ax, bx) + hw, Math.max(az, bz) + hw, ix.segs.length);
      ix.segs.push({ ax, az, bx, bz, hw, road: ri });
    }
  });
  for (let i = 0; i < b.trees.length / 5; i++) ix.trees[cellOf(b.trees[i * 5 + 1]!) * GN + cellOf(b.trees[i * 5]!)]!.push(i);
  b.rocks.forEach((r, i) => ix.rocks[cellOf(r.z) * GN + cellOf(r.x)]!.push(i));
  b.brush.forEach((br, i) => bucket(ix.brush, Math.min(br.ax, br.bx) - br.r, Math.min(br.az, br.bz) - br.r, Math.max(br.ax, br.bx) + br.r, Math.max(br.az, br.bz) + br.r, i));
  return ix;
}

/** Distance from (x, z) to the segment a -> b. */
function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

/** Points on the outline (every ~0.6 m) and along the middle of a turned rectangle. */
function outline(cx: number, cz: number, yaw: number, l: number, w: number): [number, number][] {
  const ux = Math.cos(yaw);
  const uz = Math.sin(yaw);
  const nx = -uz;
  const nz = ux;
  const pts: [number, number][] = [];
  const nl = Math.max(2, Math.ceil(l / 0.6));
  const nw = Math.max(1, Math.ceil(w / 0.6));
  const at = (a: number, c: number): void => {
    pts.push([cx + ux * a + nx * c, cz + uz * a + nz * c]);
  };
  for (let i = 0; i <= nl; i++) {
    const a = -l / 2 + (l * i) / nl;
    at(a, -w / 2);
    at(a, w / 2);
    at(a, 0);
  }
  for (let j = 1; j < nw; j++) {
    const c = -w / 2 + (w * j) / nw;
    at(-l / 2, c);
    at(l / 2, c);
  }
  return pts;
}

/** Is (x, z) inside the turned rectangle (grown by `grow`)? */
function insideRect(x: number, z: number, cx: number, cz: number, yaw: number, l: number, w: number, grow: number): boolean {
  const dx = x - cx;
  const dz = z - cz;
  const a = dx * Math.cos(yaw) + dz * Math.sin(yaw);
  const c = -dx * Math.sin(yaw) + dz * Math.cos(yaw);
  return Math.abs(a) <= l / 2 + grow && Math.abs(c) <= w / 2 + grow;
}

interface Ctx {
  b: Builder;
  ix: Index;
  water: Float32Array | undefined;
  rng: RngState;
  vehicles: Vehicle[];
  signals: Signal[];
  crossings: Crossing[];
  land: Land;
  muni: number;
  /** Visit marks of fits() (solids, road segments): a slot holds the number of the call that saw it last. */
  mark: { n: number; solids: Int32Array; segs: Int32Array };
}

interface FitOpts {
  /** Road whose carriageway the vehicle may stand on (a kerb car, a jam). */
  own?: number;
  /** Also count these roads as its own (the other pieces of a motorway). */
  alsoOwn?: (road: number) => boolean;
  /** How far (m) the body may reach into another road's carriageway from its edge (cars in front of a shop). */
  intrude?: number;
}

/** Width of a road segment's carriageway the points leave open (from the far edge to the nearest point on it). */
function openWidth(g: Seg, pts: readonly [number, number][]): number {
  const len = Math.hypot(g.bx - g.ax, g.bz - g.az);
  if (len < 1e-6) return Infinity;
  const ux = (g.bx - g.ax) / len;
  const uz = (g.bz - g.az) / len;
  let sum = 0;
  let lo = Infinity;
  let hi = -Infinity;
  for (const [x, z] of pts) {
    const t = (x - g.ax) * ux + (z - g.az) * uz;
    const d = (z - g.az) * ux - (x - g.ax) * uz;
    if (t < 0 || t > len || Math.abs(d) >= g.hw) continue;
    sum += d;
    lo = Math.min(lo, d);
    hi = Math.max(hi, d);
  }
  if (lo === Infinity) return Infinity;
  return sum >= 0 ? g.hw + lo : g.hw - hi;
}

/** Ground and clearance test of a turned box; null when it does not fit, else [lowest, highest] ground under it. */
function fits(c: Ctx, cx: number, cz: number, yaw: number, l: number, w: number, o: FitOpts = {}): [number, number] | null {
  const { b, ix } = c;
  const C = V.clear;
  const ex = (Math.abs(Math.cos(yaw)) * l + Math.abs(Math.sin(yaw)) * w) / 2;
  const ez = (Math.abs(Math.sin(yaw)) * l + Math.abs(Math.cos(yaw)) * w) / 2;
  const x0 = cx - ex;
  const z0 = cz - ez;
  const x1 = cx + ex;
  const z1 = cz + ez;
  if (x0 < C.edge || z0 < C.edge || x1 > SIZE - C.edge || z1 > SIZE - C.edge) return null;
  if (inHomeZone(b, x0, z0, x1, z1, C.home)) return null;
  const pts = outline(cx, cz, yaw, l, w);
  let lo = Infinity;
  let hi = -Infinity;
  for (const [x, z] of pts) {
    const tx = Math.min(TILES - 1, Math.floor(x / TILE));
    const tz = Math.min(TILES - 1, Math.floor(z / TILE));
    const t = tz * TILES + tx;
    if (b.ground[t] === GROUND.water || b.decks?.[t] || b.deckWalk?.[t]) return null;
    if (c.water) {
      const v = Math.round(z / TILE) * N + Math.round(x / TILE);
      if (Number.isFinite(c.water[v]!)) return null;
    }
    const h = hAt(b, x, z);
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
  }
  if (hi - lo > V.slope) return null;
  const reach = C.enterable;
  const m = c.mark;
  const call = ++m.n;
  if (m.solids.length < b.solids.length) {
    const grown = new Int32Array(b.solids.length * 2);
    grown.set(m.solids);
    m.solids = grown;
  }
  for (let cz0 = cellOf(z0 - reach); cz0 <= cellOf(z1 + reach); cz0++) {
    for (let cx0 = cellOf(x0 - reach); cx0 <= cellOf(x1 + reach); cx0++) {
      const cell = cz0 * GN + cx0;
      for (const si of ix.solids[cell]!) {
        if (m.solids[si] === call) continue;
        m.solids[si] = call;
        const s = b.solids[si]!;
        const span = s.enter !== undefined && b.placements[s.enter]?.span;
        const gap = span ? C.solid : s.enter !== undefined ? C.enterable : s.kind === 'building' ? C.building : s.kind === 'stair' ? C.stair : C.solid;
        if (s.x1 < x0 - gap || s.x0 > x1 + gap || s.z1 < z0 - gap || s.z0 > z1 + gap) continue;
        if (insideRect((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, cx, cz, yaw, l, w, gap)) return null;
        for (const [x, z] of pts) {
          const dx = Math.max(s.x0 - x, 0, x - s.x1);
          const dz = Math.max(s.z0 - z, 0, z - s.z1);
          if (dx * dx + dz * dz < gap * gap) return null;
        }
      }
    }
  }
  for (let cz0 = cellOf(z0); cz0 <= cellOf(z1); cz0++) {
    for (let cx0 = cellOf(x0); cx0 <= cellOf(x1); cx0++) {
      const cell = cz0 * GN + cx0;
      for (const ti of ix.trees[cell]!) {
        const tx = b.trees[ti * 5]!;
        const tz = b.trees[ti * 5 + 1]!;
        if (insideRect(tx, tz, cx, cz, yaw, l, w, trunkRadius(b.trees[ti * 5 + 2]!) + C.tree)) return null;
      }
      for (const ri of ix.rocks[cell]!) {
        const r = b.rocks[ri]!;
        if (insideRect(r.x, r.z, cx, cz, yaw, l, w, r.r * 0.72 + C.tree)) return null;
      }
      for (const bi of ix.brush[cell]!) {
        const br = b.brush[bi]!;
        for (const [x, z] of pts) if (segDist(x, z, br.ax, br.az, br.bx, br.bz) < br.r) return null;
      }
      for (const gi of ix.segCells[cell]!) {
        if (m.segs[gi] === call) continue;
        m.segs[gi] = call;
        const g = ix.segs[gi]!;
        if (g.road === o.own || o.alsoOwn?.(g.road)) {
          // Its own road: at a bend the body must still leave roadLeft open on every piece of the road.
          if (openWidth(g, pts) < V.roadLeft) return null;
          continue;
        }
        // A random area's farm track through a yard (a real area's tracks are its railways: kept clear).
        if (b.roads[g.road]!.kind === 'track' && b.roads[g.road]!.cls === undefined && o.own === undefined && o.intrude === undefined) continue;
        // Reaching into a road's edge is allowed only where roadLeft of it stays open.
        const intrude = o.intrude !== undefined && b.roads[g.road]!.kind !== 'track' && g.hw * 2 - o.intrude >= V.roadLeft ? o.intrude : 0;
        const keep = g.hw - intrude + 0.2;
        if (keep <= 0) continue;
        for (const [x, z] of pts) if (segDist(x, z, g.ax, g.az, g.bx, g.bz) < keep) return null;
      }
    }
  }
  return [lo, hi];
}

/** Add a vehicle that fits: its pose on the ground and its collision pieces. */
function put(c: Ctx, kind: VehicleKind, cx: number, cz: number, yaw: number, ground: [number, number], doorChance: number = V.doorOpen): void {
  const { b, ix, rng } = c;
  const { l, w, h } = V.size[kind];
  const ux = Math.cos(yaw);
  const uz = Math.sin(yaw);
  // Wheels: front / back, left / right (left of the driver is -n: n = (-uz, ux) is to the right).
  const g = (a: number, s: number): number => hAt(b, cx + ux * a - uz * s, cz + uz * a + ux * s);
  const fa = l * 0.34;
  const sa = w * 0.42;
  const fl = g(fa, -sa);
  const fr = g(fa, sa);
  const bl = g(-fa, -sa);
  const br = g(-fa, sa);
  const y = (fl + fr + bl + br) / 4;
  const pitch = Math.atan2((fl + fr - bl - br) / 2, fa * 2);
  const roll = Math.atan2((fl + bl - fr - br) / 2, sa * 2);
  const paints = V.paint[kind];
  const paint = paints[randInt(rng, 0, paints.length - 1)]!;
  const door = chance(rng, doorChance) ? (chance(rng, 0.6) ? 1 : 2) : 0;
  c.vehicles.push({ kind, x: cx, z: cz, y, yaw, pitch, roll, paint, grime: randRange(rng, V.grime[0], V.grime[1]), door });
  // Collision: pieces along the body, each the axis-aligned box of its part of the turned rectangle.
  const dev = Math.min(Math.abs(ux), Math.abs(uz));
  const k = dev < 0.03 ? 1 : Math.max(2, Math.ceil((l * dev) / 0.6));
  const pl = l / k;
  const hx = (Math.abs(ux) * pl + Math.abs(uz) * w) / 2;
  const hz = (Math.abs(uz) * pl + Math.abs(ux) * w) / 2;
  for (let i = 0; i < k; i++) {
    const a = -l / 2 + pl * (i + 0.5);
    const px = cx + ux * a;
    const pz = cz + uz * a;
    const s: Solid = { x0: px - hx, z0: pz - hz, x1: px + hx, z1: pz + hz, y0: ground[0] - 0.5, y1: ground[1] + h, kind: 'scenery', ref: -1 };
    bucket(ix.solids, s.x0, s.z0, s.x1, s.z1, b.solids.length);
    b.solids.push(s);
  }
}

function pickKind(rng: RngState, mix: Record<VehicleKind, number>, except?: (k: VehicleKind) => boolean): VehicleKind {
  let total = 0;
  for (const [k, wt] of Object.entries(mix) as [VehicleKind, number][]) if (!except?.(k)) total += wt;
  let r = rand(rng) * total;
  let last: VehicleKind = 'sedan';
  for (const [k, wt] of Object.entries(mix) as [VehicleKind, number][]) {
    if (except?.(k)) continue;
    last = k;
    r -= wt;
    if (r < 0) return k;
  }
  return last;
}

function shuffle<T>(rng: RngState, list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randInt(rng, 0, i);
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list;
}

/** District of a point: the real data's town grade (and industrial land), or the random area's land. */
function districtAt(c: Ctx, x: number, z: number): District {
  const real = c.b.params.real;
  if (real) {
    const g = townGrade(real, x, z);
    if (g <= 2 && luAt(real, x, z) === LU.other) return 'industry';
    return districtOf(g, c.muni, c.land);
  }
  if (c.land === 'urban') return Math.hypot(x - SIZE / 2, z - SIZE / 2) < 300 ? 'core' : 'mid';
  return c.land === 'suburb' ? 'suburb' : 'rural';
}

// ---------------------------------------------------------------------------------------------
// Signals
// ---------------------------------------------------------------------------------------------

/** How a road counts for the signals: 2 a main road, 1 a wide town street, 0 none. */
function rank(b: Builder, r: Road): number {
  if (r.kind === 'track' || r.kind === 'lane') return 0;
  if (r.cls !== undefined) return (S.majorLines as readonly number[]).includes(r.cls) ? 2 : 0; // motorways: no signals
  if (b.params.real) return r.width >= 9 ? 1 : 0;
  return r.kind === 'avenue' ? 2 : 1;
}

/** Unit direction of a road at its nearest segment to (x, z), and whether it goes on past the point either way. */
function roadAt(r: Road, x: number, z: number): { ux: number; uz: number; d: number; before: boolean; after: boolean } {
  let best = { ux: 1, uz: 0, d: Infinity, t: 0, k: 0 };
  for (let k = 0; k + 1 < r.pts.length; k++) {
    const [ax, az] = r.pts[k]!;
    const [bx, bz] = r.pts[k + 1]!;
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    if (l2 < 1e-6) continue;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2));
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best.d) {
      const l = Math.sqrt(l2);
      best = { ux: dx / l, uz: dz / l, d, t, k };
    }
  }
  // Length of the road on each side of the point.
  let before = 0;
  let after = 0;
  for (let k = 0; k + 1 < r.pts.length; k++) {
    const l = Math.hypot(r.pts[k + 1]![0] - r.pts[k]![0], r.pts[k + 1]![1] - r.pts[k]![1]);
    if (k < best.k) before += l;
    else if (k > best.k) after += l;
    else {
      before += l * best.t;
      after += l * (1 - best.t);
    }
  }
  return { ux: best.ux, uz: best.uz, d: best.d, before: before > 6, after: after > 6 };
}

function placeSignals(c: Ctx): void {
  const { b, ix } = c;
  const rng = rngOf(b, 'vehicles.signals');
  const ranks = b.roads.map((r) => rank(b, r));
  // Crossings of two ranked roads (a T-junction too: the ends are let past by a couple of metres).
  const hits: { x: number; z: number; a: number; c: number }[] = [];
  const G = 32;
  const gn = SIZE / G;
  const gc = (v: number): number => Math.min(gn - 1, Math.max(0, Math.floor(v / G)));
  const cells: number[][] = Array.from({ length: gn * gn }, () => []);
  ix.segs.forEach((g, i) => {
    if (!ranks[g.road]) return;
    for (let cz = gc(Math.min(g.az, g.bz) - 3); cz <= gc(Math.max(g.az, g.bz) + 3); cz++) for (let cx = gc(Math.min(g.ax, g.bx) - 3); cx <= gc(Math.max(g.ax, g.bx) + 3); cx++) cells[cz * gn + cx]!.push(i);
  });
  const minSin = Math.sin(S.minAngle);
  cells.forEach((list, cell) => {
    for (let p = 0; p < list.length; p++) {
      for (let q = p + 1; q < list.length; q++) {
        const g = ix.segs[list[p]!]!;
        const h = ix.segs[list[q]!]!;
        if (g.road === h.road) continue;
        const dx = g.bx - g.ax;
        const dz = g.bz - g.az;
        const ex = h.bx - h.ax;
        const ez = h.bz - h.az;
        const den = dx * ez - dz * ex;
        const lg = Math.hypot(dx, dz);
        const lh = Math.hypot(ex, ez);
        if (lg < 1e-6 || lh < 1e-6 || Math.abs(den) / (lg * lh) < minSin) continue;
        const t = ((h.ax - g.ax) * ez - (h.az - g.az) * ex) / den;
        const u = ((h.ax - g.ax) * dz - (h.az - g.az) * dx) / den;
        const tg = 2.5 / lg;
        const th = 2.5 / lh;
        if (t < -tg || t > 1 + tg || u < -th || u > 1 + th) continue;
        const x = g.ax + dx * t;
        const z = g.az + dz * t;
        // A pair shares several cells: count its crossing in the cell it lies in only.
        if (gc(z) * gn + gc(x) !== cell) continue;
        hits.push({ x, z, a: g.road, c: h.road });
      }
    }
  });
  // One crossing per place (the first of those within S.merge), then its chance.
  const kept: typeof hits = [];
  const M = S.merge;
  const mn = Math.ceil(SIZE / M);
  const mc = (v: number): number => Math.min(mn - 1, Math.max(0, Math.floor(v / M)));
  const near: number[][] = Array.from({ length: mn * mn }, () => []);
  for (const hit of hits) {
    const hx = mc(hit.x);
    const hz = mc(hit.z);
    let free = true;
    for (let cz = Math.max(0, hz - 1); cz <= Math.min(mn - 1, hz + 1) && free; cz++) {
      for (let cx = Math.max(0, hx - 1); cx <= Math.min(mn - 1, hx + 1) && free; cx++) {
        for (const k of near[cz * mn + cx]!) {
          if (Math.hypot(kept[k]!.x - hit.x, kept[k]!.z - hit.z) < M) {
            free = false;
            break;
          }
        }
      }
    }
    if (!free) continue;
    near[hz * mn + hx]!.push(kept.length);
    kept.push(hit);
  }
  shuffle(rng, kept);
  let made = 0;
  for (const j of kept) {
    if (made >= S.max) break;
    const ra = ranks[j.a]!;
    const rc = ranks[j.c]!;
    let p: number;
    if (!b.params.real) p = ra === 2 && rc === 2 ? S.chance.random : ra + rc === 3 ? S.chance.majorStreet : 0;
    else if (ra === 2 && rc === 2) p = S.chance.major;
    else if (ra + rc === 3) p = S.chance.majorStreet;
    else {
      const gr = townGrade(b.params.real, j.x, j.z);
      p = gr >= 4 ? S.chance.core : gr === 3 ? S.chance.mid : 0;
    }
    if (b.params.real && districtAt(c, j.x, j.z) === 'rural') p *= S.ruralFactor;
    if (!chance(rng, p)) continue;
    if (signalCrossing(c, rng, j.x, j.z, b.roads[j.a]!, b.roads[j.c]!)) made++;
  }
}

/** Poles at the corners of the crossing of roads A and B at (x, z); false when none could stand. */
function signalCrossing(c: Ctx, rng: RngState, x: number, z: number, A: Road, B: Road): boolean {
  const { b, ix } = c;
  if (x < 30 || z < 30 || x > SIZE - 30 || z > SIZE - 30 || inHomeZone(b, x - 20, z - 20, x + 20, z + 20, 10)) return false;
  const a = roadAt(A, x, z);
  const bb = roadAt(B, x, z);
  const sin = Math.abs(a.ux * bb.uz - a.uz * bb.ux);
  if (sin < Math.sin(S.minAngle)) return false;
  const ha = A.width / 2;
  const hb = B.width / 2;
  const poles: Signal[] = [];
  const corners: [number, number, boolean][] = [[1, 1, true], [-1, -1, true], [1, -1, false], [-1, 1, false]];
  const extra = chance(rng, S.allCorners);
  for (const [s1, s2, diag] of corners) {
    if (!diag && !extra) continue;
    // A corner of the crossing: outside the edges of both roads (lines through the centre at a, b).
    const ka = (s1 * (hb + S.corner)) / sin;
    const kb = (s2 * (ha + S.corner)) / sin;
    const px = x + a.ux * ka + bb.ux * kb;
    const pz = z + a.uz * ka + bb.uz * kb;
    // The diagonal pair hangs over road A, the other pair over road B.
    const over = diag ? a : bb;
    const along = (px - x) * over.ux + (pz - z) * over.uz;
    let ax = x + over.ux * along - px;
    let az = z + over.uz * along - pz;
    const dist = Math.hypot(ax, az) || 1;
    ax /= dist;
    az /= dist;
    const half = diag ? ha : hb;
    const arm = Math.min(S.arm, S.corner + half * 0.55);
    const fx = Math.sign(along) * over.ux;
    const fz = Math.sign(along) * over.uz;
    if (!poleFree(c, px, pz)) continue;
    poles.push({ x: px, z: pz, y: hAt(b, px, pz), ax, az, arm, fx, fz });
  }
  if (poles.length === 0) return false;
  for (const p of poles) {
    const r = S.pole / 2 + 0.03;
    const s: Solid = { x0: p.x - r, z0: p.z - r, x1: p.x + r, z1: p.z + r, y0: p.y - 0.5, y1: p.y + S.height, kind: 'scenery', ref: -1 };
    bucket(ix.solids, s.x0, s.z0, s.x1, s.z1, b.solids.length);
    b.solids.push(s);
    c.signals.push(p);
  }
  // Zebra crossings on each arm of both roads that goes on past the crossing.
  for (const [r, oh] of [[a, hb], [bb, ha]] as const) {
    const hw = (r === a ? A : B).width / 2;
    if (hw < 2) continue;
    const from = (oh + S.zebra.from) / sin;
    for (const sgn of [1, -1]) {
      if (sgn > 0 ? !r.after : !r.before) continue;
      c.crossings.push({ x, z, ux: r.ux * sgn, uz: r.uz * sgn, hw, from, to: from + S.zebra.depth });
    }
  }
  return true;
}

/** Can a pole stand at (x, z): dry, level enough, clear of buildings, their doors and other things, off every carriageway? */
function poleFree(c: Ctx, x: number, z: number): boolean {
  const { b, ix } = c;
  if (x < 8 || z < 8 || x > SIZE - 8 || z > SIZE - 8) return false;
  const t = Math.min(TILES - 1, Math.floor(z / TILE)) * TILES + Math.min(TILES - 1, Math.floor(x / TILE));
  if (b.ground[t] === GROUND.water || b.decks?.[t] || b.deckWalk?.[t]) return false;
  if (c.water && Number.isFinite(c.water[Math.round(z / TILE) * N + Math.round(x / TILE)]!)) return false;
  const C = S.clear;
  for (let cz = cellOf(z - C.enterable); cz <= cellOf(z + C.enterable); cz++) {
    for (let cx = cellOf(x - C.enterable); cx <= cellOf(x + C.enterable); cx++) {
      for (const si of ix.solids[cz * GN + cx]!) {
        const s = b.solids[si]!;
        const gap = s.enter !== undefined ? (b.placements[s.enter]?.span ? C.solid : C.enterable) : s.kind === 'building' ? C.building : s.kind === 'stair' ? C.stair : C.solid;
        const dx = Math.max(s.x0 - x, 0, x - s.x1);
        const dz = Math.max(s.z0 - z, 0, z - s.z1);
        if (dx * dx + dz * dz < gap * gap) return false;
      }
      for (const gi of ix.segCells[cz * GN + cx]!) {
        const g = ix.segs[gi]!;
        if (segDist(x, z, g.ax, g.az, g.bx, g.bz) < g.hw + C.road) return false;
      }
      for (const ti of ix.trees[cz * GN + cx]!) {
        if (Math.hypot(b.trees[ti * 5]! - x, b.trees[ti * 5 + 1]! - z) < trunkRadius(b.trees[ti * 5 + 2]!) + C.tree) return false;
      }
    }
  }
  return true;
}

// ---------------------------------------------------------------------------------------------
// Vehicles
// ---------------------------------------------------------------------------------------------

/** Points along a road every `step` metres: position, unit direction, arc length. */
function along(r: Road, step: number, fn: (x: number, z: number, ux: number, uz: number, s: number) => void): void {
  let s0 = 0;
  for (let k = 0; k + 1 < r.pts.length; k++) {
    const [ax, az] = r.pts[k]!;
    const [bx, bz] = r.pts[k + 1]!;
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 1e-6) continue;
    const ux = (bx - ax) / l;
    const uz = (bz - az) / l;
    const first = Math.ceil(s0 / step) * step - s0;
    for (let t = first; t < l; t += step) fn(ax + ux * t, az + uz * t, ux, uz, s0 + t);
    s0 += l;
  }
}

function roadLength(r: Road): number {
  let l = 0;
  for (let k = 0; k + 1 < r.pts.length; k++) l += Math.hypot(r.pts[k + 1]![0] - r.pts[k]![0], r.pts[k + 1]![1] - r.pts[k]![1]);
  return l;
}

/** Motorway (real data): stretches of a traffic jam on one carriageway. */
function jam(c: Ctx, budget: number): number {
  const { b, rng } = c;
  const J = V.jam;
  const motorway = (i: number): boolean => b.roads[i]!.cls === LINE.motorway;
  const ways = b.roads.map((r, i) => ({ r, i, len: roadLength(r) })).filter(({ r, len }) => r.cls === LINE.motorway && r.width / 2 >= J.lanes * J.laneW + 0.5 && len >= J.minPiece);
  if (ways.length === 0 || budget <= 0) return 0;
  const total = ways.reduce((s, w) => s + w.len, 0);
  let made = 0;
  const stretches = randInt(rng, J.stretches[0], J.stretches[1]);
  for (let n = 0; n < stretches && made < budget; n++) {
    // A piece of the motorway, the longer the likelier (the data cuts a motorway into many pieces).
    let u = rand(rng) * total;
    const way = ways.find((w) => (u -= w.len) <= 0) ?? ways[ways.length - 1]!;
    const { r, i, len } = way;
    const length = randRange(rng, J.length[0], J.length[1]);
    const start = randRange(rng, 0, Math.max(0, len - length));
    const side = chance(rng, 0.5) ? 1 : -1;
    // Left-hand traffic: the carriageway on the right of the line's direction runs against it.
    const back = side > 0;
    for (let lane = 0; lane < J.lanes; lane++) {
      const lat = side * (0.6 + J.laneW * (lane + 0.5));
      let s = start + randRange(rng, 0, 4);
      while (s < start + length && made < budget) {
        const kind = pickKind(rng, V.mix.motorway);
        const { l, w } = V.size[kind];
        const at = pointAt(r, s + l / 2);
        if (!at) break;
        s += l + randRange(rng, J.gap[0], J.gap[1]);
        if (chance(rng, J.skip)) continue;
        const nx = -at.uz;
        const nz = at.ux;
        const off = lat + randRange(rng, -0.3, 0.3);
        const cx = at.x + nx * off;
        const cz = at.z + nz * off;
        const yaw = Math.atan2(at.uz, at.ux) + (back ? Math.PI : 0) + randRange(rng, -0.07, 0.07);
        const g = fits(c, cx, cz, yaw, l, w, { own: i, alsoOwn: motorway });
        if (!g) continue;
        put(c, kind, cx, cz, yaw, g, V.doorOpen * 1.5);
        made++;
      }
    }
  }
  return made;
}

/** Position and direction at arc length s along a road (null past its end). */
function pointAt(r: Road, s: number): { x: number; z: number; ux: number; uz: number } | null {
  let s0 = 0;
  for (let k = 0; k + 1 < r.pts.length; k++) {
    const [ax, az] = r.pts[k]!;
    const [bx, bz] = r.pts[k + 1]!;
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 1e-6) continue;
    if (s <= s0 + l) {
      const t = Math.max(0, s - s0);
      return { x: ax + ((bx - ax) * t) / l, z: az + ((bz - az) * t) / l, ux: (bx - ax) / l, uz: (bz - az) / l };
    }
    s0 += l;
  }
  return null;
}

/** Car parks: rows of bays, a share taken. */
function parking(c: Ctx, budget: number): number {
  const { b, rng } = c;
  const B = V.bay;
  let made = 0;
  const lots = shuffle(rng, b.areas.filter((a) => a.kind === 'parking'));
  for (const a of lots) {
    if (made >= budget) break;
    const W = a.x1 - a.x0;
    const D = a.z1 - a.z0;
    if (Math.min(W, D) < B.d + B.inset * 2) continue;
    const alongX = W >= D;
    const L = alongX ? W : D;
    const across = alongX ? D : W;
    const district = districtAt(c, (a.x0 + a.x1) / 2, (a.z0 + a.z1) / 2);
    // Bays in the lot (rows back to back between the aisles), so that the cap spreads over all of them.
    let bays = 0;
    for (let row = 0, q = B.inset; q + B.d <= across - B.inset; row++) {
      bays += Math.floor((L - B.inset * 2) / B.w);
      q += B.d + (row % 2 === 0 ? B.aisle : 0);
    }
    const fill = Math.min(V.bayFill[district], V.lotMax / Math.max(1, bays));
    let inLot = 0;
    let pos = B.inset;
    for (let row = 0; pos + B.d <= across - B.inset; row++) {
      const facing = row % 2 === 0 ? 1 : -1;
      const mid = pos + B.d / 2;
      for (let u = B.inset + B.w / 2; u + B.w / 2 <= L - B.inset && inLot < V.lotMax && made < budget; u += B.w) {
        if (!chance(rng, fill)) continue;
        const kind = pickKind(rng, V.mix.parking);
        const { l, w } = V.size[kind];
        const ju = randRange(rng, -0.2, 0.2);
        const jc = randRange(rng, -0.25, 0.25) + (facing > 0 ? 1 : -1) * (B.d - l) * 0.3;
        const cx = alongX ? a.x0 + u + ju : a.x0 + mid + jc;
        const cz = alongX ? a.z0 + mid + jc : a.z0 + u + ju;
        // Nose across the row (into the bay or backed in).
        const base = alongX ? Math.PI / 2 : 0;
        const yaw = base + (chance(rng, 0.5) ? 0 : Math.PI) + randRange(rng, -0.08, 0.08);
        const g = fits(c, cx, cz, yaw, l, w);
        if (!g) continue;
        put(c, kind, cx, cz, yaw, g);
        made++;
        inLot++;
      }
      pos += B.d + (row % 2 === 0 ? B.aisle : 0);
    }
  }
  return made;
}

/** World frame of a placement's front: the outward normal of the side its front is on, and that side's ends. */
function sideOf(x0: number, z0: number, x1: number, z1: number, side: number): { nx: number; nz: number; ax: number; az: number; bx: number; bz: number } {
  if (side === 0) return { nx: 0, nz: 1, ax: x0, az: z1, bx: x1, bz: z1 };
  if (side === 2) return { nx: 0, nz: -1, ax: x0, az: z0, bx: x1, bz: z0 };
  if (side === 1) return { nx: 1, nz: 0, ax: x1, az: z0, bx: x1, bz: z1 };
  return { nx: -1, nz: 0, ax: x0, az: z0, bx: x0, bz: z1 };
}

/** One car beside a side of a box (`gap` m out from it), parallel or nose-in; true when it fits. */
function besideBox(c: Ctx, kind: VehicleKind, x0: number, z0: number, x1: number, z1: number, side: number, gap: number, noseIn: boolean, opts: FitOpts): boolean {
  const { rng } = c;
  const f = sideOf(x0, z0, x1, z1, side);
  const { l, w } = V.size[kind];
  const t = randRange(rng, 0.15, 0.85);
  const out = gap + (noseIn ? l : w) / 2 + randRange(rng, 0, 0.6);
  const cx = f.ax + (f.bx - f.ax) * t + f.nx * out;
  const cz = f.az + (f.bz - f.az) * t + f.nz * out;
  const yaw = (noseIn ? Math.atan2(-f.nz, -f.nx) + (chance(rng, 0.4) ? Math.PI : 0) : Math.atan2(f.bz - f.az, f.bx - f.ax) + (chance(rng, 0.5) ? Math.PI : 0)) + randRange(rng, -0.1, 0.1);
  const g = fits(c, cx, cz, yaw, l, w, opts);
  if (!g) return false;
  put(c, kind, cx, cz, yaw, g);
  return true;
}

/** Cars in front of the road-side shops and a car in the yard of the houses. */
function shopsAndHouses(c: Ctx, budget: number): number {
  const { b, rng } = c;
  let made = 0;
  const order = shuffle(rng, b.placements.map((_, i) => i));
  for (const pi of order) {
    if (made >= budget) break;
    const p = b.placements[pi]!;
    if (p.span || p.building < 0) continue;
    const cx = (p.x0 + p.x1) / 2;
    const cz = (p.z0 + p.z1) / 2;
    const district = districtAt(c, cx, cz);
    if ((V.shops as readonly string[]).includes(p.def)) {
      const n = randInt(rng, V.shopCars[0], V.shopCars[1]);
      let placed = 0;
      for (let k = 0; k < n * 3 && placed < n && made < budget; k++) {
        const kind = pickKind(rng, p.def === 'office.soko' || p.def === 'public.machi_koba' ? V.mix.industry : V.mix.parking);
        // Out in front (the side the building faces), now and then beside it.
        const side = chance(rng, 0.75) ? p.rot : randInt(rng, 0, 3);
        if (besideBox(c, kind, p.x0, p.z0, p.x1, p.z1, side, V.clear.enterable, chance(rng, 0.5), { intrude: V.shopIntrude })) {
          made++;
          placed++;
        }
      }
      continue;
    }
    if (!p.def.startsWith('house.')) continue;
    const farm = p.def === 'house.noka' || p.def === 'house.kominka';
    if (!chance(rng, farm && district === 'rural' ? V.farmCar : V.houseCar[district])) continue;
    const kind = pickKind(rng, farm ? V.mix.farm : district === 'rural' ? V.mix.rural : V.mix.house, (k) => k === 'bus');
    for (const side of shuffle(rng, [0, 1, 2, 3])) {
      if (besideBox(c, kind, p.x0, p.z0, p.x1, p.z1, side, V.clear.enterable, false, {})) {
        made++;
        break;
      }
    }
  }
  // The random areas' plain houses and barns (not enterable).
  for (const bd of shuffle(rng, b.buildings.filter((x) => x.enter === undefined && (x.kind === 'house' || x.kind === 'barn')))) {
    if (made >= budget) break;
    const district = districtAt(c, (bd.x0 + bd.x1) / 2, (bd.z0 + bd.z1) / 2);
    const barn = bd.kind === 'barn';
    if (!chance(rng, barn ? V.farmCar * V.barnCar : V.houseCar[district])) continue;
    const kind = pickKind(rng, barn ? V.mix.farm : V.mix.house, (k) => k === 'bus');
    for (const side of shuffle(rng, [0, 1, 2, 3])) {
      if (besideBox(c, kind, bd.x0, bd.z0, bd.x1, bd.z1, side, V.clear.building + 0.4, barn && chance(rng, 0.5), {})) {
        made++;
        break;
      }
    }
  }
  return made;
}

/** Parked by the kerb along the roads, one side of each stretch, some askew. */
function kerb(c: Ctx, budget: number): number {
  const { b, rng } = c;
  if (budget <= 0) return 0;
  const seed = b.params.mapSeed;
  const cands: { r: number; x: number; z: number; ux: number; uz: number; side: number; d: District }[] = [];
  b.roads.forEach((r, ri) => {
    if (r.kind === 'track' || r.cls === LINE.motorway) return;
    if (r.width < V.size.kei.w + V.roadLeft + 0.3) return;
    along(r, V.kerbStep, (x, z, ux, uz, s) => {
      const d = districtAt(c, x, z);
      if (!chance(rng, (V.kerb[d] * V.kerbStep) / 100)) return;
      const stretch = Math.floor(s / V.sideStretch);
      const side = ((Math.imul(ri + 1, 0x9e3779b1) ^ Math.imul(stretch + 7, 0x85ebca6b) ^ seed) >>> 0) % 2 === 0 ? 1 : -1;
      cands.push({ r: ri, x, z, ux, uz, side, d });
    });
  });
  shuffle(rng, cands);
  let made = 0;
  for (const k of cands) {
    if (made >= budget) break;
    const r = b.roads[k.r]!;
    const kind = pickKind(rng, V.mix[k.d], (v) => v === 'bus' && r.width < 7);
    const { l, w } = V.size[kind];
    const crashed = chance(rng, V.crashed);
    const skew = crashed ? randRange(rng, 0.12, V.askew) * (chance(rng, 0.5) ? 1 : -1) : randRange(rng, -0.03, 0.03);
    const acrossHalf = (Math.abs(Math.sin(skew)) * l + Math.abs(Math.cos(skew)) * w) / 2;
    const gap = randRange(rng, V.kerbGap[0], V.kerbGap[1]);
    if (r.width - 2 * acrossHalf - gap < V.roadLeft) continue;
    const lat = k.side * (r.width / 2 - acrossHalf - gap);
    const cx = k.x - k.uz * lat;
    const cz = k.z + k.ux * lat;
    // Left-hand traffic: a car on the right of the line's direction faces against it (now and then the other way).
    const against = k.side > 0 ? !chance(rng, V.wrongWay) : chance(rng, V.wrongWay);
    const yaw = Math.atan2(k.uz, k.ux) + (against ? Math.PI : 0) + skew;
    const g = fits(c, cx, cz, yaw, l, w, { own: k.r });
    if (!g) continue;
    put(c, kind, cx, cz, yaw, g, crashed ? V.doorOpen * 2 : V.doorOpen);
    made++;
  }
  return made;
}

/**
 * V2: traffic signals and the vehicles of a finished layout (call after the door steps, before
 * finishMap). `water`: the real area's water levels per height vertex.
 */
export function placeVehicles(b: Builder, water?: Float32Array): void {
  const land = b.params.land;
  const ix = indexOf(b);
  const mark = { n: 0, solids: new Int32Array(b.solids.length + 1024), segs: new Int32Array(ix.segs.length) };
  const c: Ctx = { b, ix, water, rng: rngOf(b, 'vehicles'), vehicles: [], signals: [], crossings: [], land, muni: b.params.facts?.town ?? 3, mark };
  placeSignals(c);
  const cap = V.cap[land];
  let left = cap;
  left -= jam(c, Math.round(cap * V.share.jam));
  left -= parking(c, Math.min(left, Math.round(cap * V.share.parking)));
  left -= shopsAndHouses(c, Math.min(left, Math.round(cap * V.share.buildings)));
  kerb(c, left);
  b.vehicles = c.vehicles;
  b.signals = c.signals;
  b.crossings = c.crossings;
}
