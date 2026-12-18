// P2: what the base does to the ground of its own area — trees felled for wood and for room, and
// building sites levelled.
//
// Neither is saved as ground: the area is regenerated from its seed, `build.felled` lists the
// felled trees and every levelled structure carries its height (`Structure.pad`). syncGround()
// applies both to a generated home map (heights, the trees' collision buckets) and takes them
// back when the state changes — like syncMap() does for the collision boxes. Cheap when nothing changed.

import type { GameState, Structure } from '../../core/types.ts';
import { BUILD, BUILDINGS, footprint, type BuildingDef } from '../../data/buildings.ts';
import { TACTICAL } from '../../data/tactical.ts';
import { sampleHeight, type TacticalMap } from '../../gen/index.ts';

const TILE = TACTICAL.tile;

interface Rec {
  owner: GameState['build'] | null;
  gridRev: number;
  felledN: number;
  sig: string;
  /** The generated heights and tree buckets. */
  height0: Float32Array;
  trees0: number[][];
  felled: Set<number>;
  stumps: number[];
  stumpSig: string;
  rev: number;
}
const recs = new WeakMap<TacticalMap, Rec>();

/** Buildings and fields get their ground levelled; walls, moats, wire, gates and towers follow it. */
export const isLevelled = (def: BuildingDef): boolean => def.kind === 'building' || def.kind === 'field';

function padsOf(build: GameState['build']): { st: Structure; w: number; d: number }[] {
  const out: { st: Structure; w: number; d: number }[] = [];
  for (const st of build.structures) {
    if (st.pad === undefined) continue;
    const def = BUILDINGS[st.def];
    if (!def) continue;
    const [w, d] = footprint(def, st.rot);
    out.push({ st, w, d });
  }
  return out;
}

/**
 * Bring a home map's ground in line with the state: felled trees leave the collision buckets
 * (movement, bullets, sight, placement), levelled sites are flat. Does nothing for other maps.
 */
export function syncGround(state: GameState, map: TacticalMap): void {
  if (!map.params.isHome) return;
  const build = state.build;
  const felled = build.felled ?? [];
  let rec = recs.get(map);
  if (rec && rec.owner === build && rec.gridRev === build.gridRev && rec.felledN === felled.length) return;
  const pads = padsOf(build);
  const sig = `${felled.join(',')}|${pads.map((p) => `${p.st.tx},${p.st.ty},${p.w},${p.d},${p.st.pad}`).join(';')}`;
  if (!rec) {
    if (sig === '|') return; // untouched ground: nothing to keep
    rec = { owner: null, gridRev: -1, felledN: -1, sig: '|', height0: map.height.slice(), trees0: map.hash.trees.map((l) => l.slice()), felled: new Set(), stumps: [], stumpSig: '', rev: 0 };
    recs.set(map, rec);
  }
  rec.owner = build;
  rec.gridRev = build.gridRev;
  rec.felledN = felled.length;
  // Stumps under a structure are not drawn (they depend on the footprints, not only on the pads).
  const covered = (x: number, z: number): boolean => build.structures.some((st) => {
    const def = BUILDINGS[st.def];
    if (!def) return false;
    const [w, d] = footprint(def, st.rot);
    return x >= st.tx * TILE && x <= (st.tx + w) * TILE && z >= st.ty * TILE && z <= (st.ty + d) * TILE;
  });
  const stumps = felled.filter((ti) => ti >= 0 && ti < map.trees.n && !covered(map.trees.x[ti]!, map.trees.z[ti]!));
  const same = rec.sig === sig;
  const stumpSig = stumps.join(',');
  if (same && stumpSig === rec.stumpSig) return;
  rec.stumps = stumps;
  rec.stumpSig = stumpSig;
  rec.rev++;
  if (same) return;
  rec.sig = sig;
  map.height.set(rec.height0);
  for (const { st, w, d } of pads) {
    for (let y = st.ty; y <= st.ty + d; y++) for (let x = st.tx; x <= st.tx + w; x++) if (x >= 0 && y >= 0 && x < map.n && y < map.n) map.height[y * map.n + x] = st.pad!;
  }
  rec.felled = new Set(felled);
  const gone = rec.felled;
  for (let i = 0; i < rec.trees0.length; i++) {
    const list = rec.trees0[i]!;
    map.hash.trees[i] = gone.size > 0 && list.some((ti) => gone.has(ti)) ? list.filter((ti) => !gone.has(ti)) : list;
  }
}

/** Bumped whenever syncGround() changed a map's ground (the renderer re-reads heights, trees and stumps). */
export const groundRev = (map: TacticalMap): number => recs.get(map)?.rev ?? 0;
const NONE: ReadonlySet<number> = new Set();
/** The trees of a map that are felled, as last applied. */
export const felledOn = (map: TacticalMap): ReadonlySet<number> => recs.get(map)?.felled ?? NONE;
/** Felled trees whose stump shows (not under a structure). */
export const stumpsOn = (map: TacticalMap): readonly number[] => recs.get(map)?.stumps ?? [];

// ---------------------------------------------------------------------------------------------
// Levelling
// ---------------------------------------------------------------------------------------------

/** The ground under a footprint: height difference, steepest tile (rise / run) and mean height of its corners. */
export function siteGrade(map: TacticalMap, tx: number, ty: number, w: number, d: number): { span: number; slope: number; level: number } {
  let lo = Infinity, hi = -Infinity, sum = 0, slope = 0;
  const h = (x: number, y: number): number => map.height[y * map.n + x]!;
  for (let y = ty; y <= ty + d; y++) {
    for (let x = tx; x <= tx + w; x++) {
      const v = h(x, y);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
      sum += v;
      if (x < tx + w && y < ty + d) {
        const gx = (h(x + 1, y) + h(x + 1, y + 1) - v - h(x, y + 1)) / (2 * TILE);
        const gz = (h(x, y + 1) + h(x + 1, y + 1) - v - h(x + 1, y)) / (2 * TILE);
        slope = Math.max(slope, Math.hypot(gx, gz));
      }
    }
  }
  return { span: hi - lo, slope, level: sum / ((w + 1) * (d + 1)) };
}

/** Why the ground under a footprint cannot be built on ('steep'), or null. */
export function gradeError(map: TacticalMap, def: BuildingDef, tx: number, ty: number, w: number, d: number): string | null {
  const g = siteGrade(map, tx, ty, w, d);
  if (g.slope > BUILD.grade.maxSlope) return 'steep';
  if (isLevelled(def) && g.span > BUILD.grade.maxSpan) return 'steep';
  return null;
}

/** Level the ground for a structure just placed (where that is called for): sets `pad` and `padWork`. */
export function levelSite(map: TacticalMap, st: Structure, def: BuildingDef): void {
  if (!isLevelled(def)) return;
  const [w, d] = footprint(def, st.rot);
  const g = siteGrade(map, st.tx, st.ty, w, d);
  if (g.span <= BUILD.grade.free) return;
  st.pad = Math.round(g.level * 100) / 100;
  st.padWork = Math.round(g.span * w * d * BUILD.grade.work * 10) / 10;
}

// ---------------------------------------------------------------------------------------------
// Felling
// ---------------------------------------------------------------------------------------------

/** 0 (the smallest tree) .. 1 (the tallest). */
const sizeOf = (map: TacticalMap, ti: number): number => Math.min(1, Math.max(0, (map.trees.h[ti]! - BUILD.fell.size[0]!) / (BUILD.fell.size[1]! - BUILD.fell.size[0]!)));
const lerp = (r: readonly number[], t: number): number => r[0]! + (r[1]! - r[0]!) * t;
/** Seconds of holding E a tree takes, and the wood it gives. */
export const fellSeconds = (map: TacticalMap, ti: number): number => lerp(BUILD.fell.seconds, sizeOf(map, ti));
export const fellWood = (map: TacticalMap, ti: number): number => Math.round(lerp(BUILD.fell.wood, sizeOf(map, ti)));

/** May trees be felled here? Only at the base (not on the firing range). */
export function canFell(state: GameState, map: TacticalMap): boolean {
  return map.params.isHome && !state.flags.range && state.world.homeCell !== null && state.player.cell === state.world.homeCell && !state.world.travel;
}

/** The standing tree nearest to (x, z) within reach of someone whose feet are at `y`, or -1. */
export function treeInReach(map: TacticalMap, x: number, y: number, z: number, reach: number = BUILD.fell.reach): number {
  const hash = map.hash;
  const clamp = (v: number): number => Math.min(hash.n - 1, Math.max(0, Math.floor(v / hash.cell)));
  let best = -1;
  let bestD = reach;
  for (let cz = clamp(z - reach); cz <= clamp(z + reach); cz++) {
    for (let cx = clamp(x - reach); cx <= clamp(x + reach); cx++) {
      for (const ti of hash.trees[cz * hash.n + cx]!) {
        if (Math.abs(map.trees.y[ti]! - y) > 2.5) continue;
        const dist = Math.hypot(map.trees.x[ti]! - x, map.trees.z[ti]! - z);
        if (dist < bestD || (dist === bestD && best >= 0 && ti < best)) {
          bestD = dist;
          best = ti;
        }
      }
    }
  }
  return best;
}

/** Standing trees whose trunk is within `margin` m of a rectangle (a footprint to be cleared). */
export function treesIn(map: TacticalMap, x0: number, z0: number, x1: number, z1: number, margin = 0.8): number[] {
  const hash = map.hash;
  const clamp = (v: number): number => Math.min(hash.n - 1, Math.max(0, Math.floor(v / hash.cell)));
  const out: number[] = [];
  for (let cz = clamp(z0 - margin); cz <= clamp(z1 + margin); cz++) {
    for (let cx = clamp(x0 - margin); cx <= clamp(x1 + margin); cx++) {
      for (const ti of hash.trees[cz * hash.n + cx]!) {
        const x = map.trees.x[ti]!, z = map.trees.z[ti]!;
        if (x > x0 - margin && x < x1 + margin && z > z0 - margin && z < z1 + margin) out.push(ti);
      }
    }
  }
  return out.sort((a, b) => a - b);
}

/** Fell a tree of the home map: it is recorded and gone from the map at once. Returns the wood it gives (0: already felled). */
export function fellTree(state: GameState, map: TacticalMap, ti: number): number {
  if (!Number.isInteger(ti) || ti < 0 || ti >= map.trees.n) return 0;
  const list = (state.build.felled ??= []);
  if (list.includes(ti)) return 0;
  list.push(ti);
  syncGround(state, map);
  return fellWood(map, ti);
}

/** Height of the ground at a felled tree (its stump), on the ground as it is now. */
export const stumpY = (map: TacticalMap, ti: number): number => sampleHeight(map.height, map.n, map.tile, map.trees.x[ti]!, map.trees.z[ti]!);
