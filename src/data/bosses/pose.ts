// B2: where a hit point goes at pose 1, from the same turn the shape gives its bone (docs/bosses_guide.md
// §2.3 "データの当たりと形を合わせる"). A data file names the pivot and the angle once, computes its
// `a1` / `b1` with these, and the shape module imports the same constants to turn the bone: the two
// cannot drift apart.

import type { BVec3 } from './types.ts';

/**
 * A turn of a bone round `pivot`: `angle` about x (radians; + lifts the front, -z, upwards), after
 * `roll` about z (+ swings a hanging limb out to +x) — `rig.turn(rig, bone, angle, 0, roll)`.
 */
export interface BoneTurn {
  pivot: BVec3;
  angle: number;
  roll?: number;
}

/** `p` turned as the bone of `t` turns it (three.js's Euler XYZ: the roll about z first, then x). */
export function turnX(p: BVec3, t: BoneTurn): [number, number, number] {
  let dx = p[0] - t.pivot[0];
  let dy = p[1] - t.pivot[1];
  const dz = p[2] - t.pivot[2];
  if (t.roll) {
    const cr = Math.cos(t.roll);
    const sr = Math.sin(t.roll);
    [dx, dy] = [dx * cr - dy * sr, dx * sr + dy * cr];
  }
  const c = Math.cos(t.angle);
  const s = Math.sin(t.angle);
  return [round(t.pivot[0] + dx), round(t.pivot[1] + dy * c - dz * s), round(t.pivot[2] + dy * s + dz * c)];
}

/** `p` moved by `d`. */
export function moved(p: BVec3, d: BVec3): [number, number, number] {
  return [round(p[0] + d[0]), round(p[1] + d[1]), round(p[2] + d[2])];
}

/** The end of a limb from `from`, `len` long, pointing along `dir` (normalised here), as `rig.aim` points an axis bone. */
export function along(from: BVec3, dir: BVec3, len: number): [number, number, number] {
  const l = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  return [round(from[0] + (dir[0] / l) * len), round(from[1] + (dir[1] / l) * len), round(from[2] + (dir[2] / l) * len)];
}

const round = (v: number): number => Math.round(v * 1000) / 1000;

/** B6: `p` scaled about `pivot` by `s` on each axis, as a bone's `scale` carries it (a fish that puffs up). */
export function scaled(p: BVec3, pivot: BVec3, s: BVec3): [number, number, number] {
  return [round(pivot[0] + (p[0] - pivot[0]) * s[0]), round(pivot[1] + (p[1] - pivot[1]) * s[1]), round(pivot[2] + (p[2] - pivot[2]) * s[2])];
}
