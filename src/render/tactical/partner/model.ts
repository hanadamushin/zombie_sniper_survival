// N3: the partner's body, remade. N2 fixed simple solids (balls, cylinders, boxes) to the bones; this
// one is modelled the way a sculpted character is:
//   - the head is one surface with a face in it (cheeks, a jaw that narrows to a small chin, the
//     bridge and tip of a nose, shallow eye sockets): `skull()`; the face texture lies on that surface;
//   - the hair is a cap over the skull plus separate locks: a fringe, a lock in front of each ear,
//     and the back in her look (a high ponytail, a bob of hanging locks, a braid over the shoulder);
//   - the coat, the sleeves and the legs are lofted skins (rings of vertices along the limb) with
//     smooth normals, bound to TWO bones across each joint, so elbows, knees and the waist bend as
//     one surface; the coat's skirt follows the thighs.
// She is about 1.67 m tall with the hair (the common figure of survivors.ts is 1.72 m).
//
// Still ONE SkinnedMesh with three material groups:
//   0  the body near the camera (vertex colours)
//   1  the head: the canvas atlas of src/partner/face.ts (the face in front, plain skin elsewhere)
//   2  the body far away (a simpler shape, no face): drawn instead of 0 and 1 beyond PARTNER.farDist
// Front is -z, y up, metres, feet at the origin.

import * as THREE from 'three';
import { PARTNER, type PartnerEraDef, type PartnerLookDef } from '../../../data/partner.ts';
import { FACE_PATCH, fringeLock, headJaw, headRy, headSt, lockHalf } from '../../../partner/face.ts';

export type V3 = readonly [number, number, number];
type Group = 0 | 1 | 2;

export type BoneName =
  | 'root' | 'hips' | 'spine' | 'chest' | 'neck' | 'head' | 'hair' | 'hair2' | 'sideL' | 'sideR'
  | 'scarf' | 'scarf2' | 'scarfB' | 'aim'
  | 'armUL' | 'armLL' | 'handL' | 'armUR' | 'armLR' | 'handR'
  | 'gun' | 'pistol' | 'bow' | 'club'
  | 'legUL' | 'legLL' | 'footL' | 'legUR' | 'legLR' | 'footR'
  | 'bag' | 'hem';

/** A vertex's bones: one, or two with the share `k` of the second. */
type Wt = BoneName | { a: BoneName; b: BoneName; k: number };

interface BoneDef {
  name: BoneName;
  parent: BoneName | null;
  pivot: V3;
}

const DEG = Math.PI / 180;
const B = PARTNER.body;

/** Head: centre and radii (x, y, z in front, z behind). */
export const HEAD = { c: [0, B.headY, 0] as V3, r: [PARTNER.head.rx, PARTNER.head.ry, PARTNER.head.rzFront, PARTNER.head.rzBack] as const };
/** Shoulders, elbows, wrists of her right side (+x: she faces -z, so her right is +x, the viewer's left; L = mirrored). */
export const ARM = { shoulder: [0.168, B.shoulderY, 0.002] as V3, elbow: [0.196, B.shoulderY - 0.258, 0.012] as V3, wrist: [0.202, B.shoulderY - 0.476, 0] as V3 };
export const LEG = { hip: [0.088, B.hipY, 0] as V3, knee: [0.09, 0.475, 0] as V3, ankle: [0.09, 0.09, 0.005] as V3 };
/**
 * N3: the gestures of pose.ts were written for N2's shorter body. Its heights map onto this one by
 * adding `UP` (a point by the chest or the shoulders) or `HEAD_UP` (by the head).
 */
export const UP = B.shoulderY - 1.245;
export const HEAD_UP = B.headY - 1.468;

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const clamp01 = (k: number): number => Math.min(1, Math.max(0, k));
const smooth = (k: number): number => {
  const c = clamp01(k);
  return c * c * (3 - 2 * c);
};
const gauss = (d: number, s: number): number => Math.exp(-(d * d) / (s * s));
const wrapDeg = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180;
const mirror = (p: V3): V3 => [-p[0], p[1], p[2]];
const add = (p: V3, q: V3): V3 => [p[0] + q[0], p[1] + q[1], p[2] + q[2]];
const mixV = (p: V3, q: V3, k: number): V3 => [lerp(p[0], q[0], k), lerp(p[1], q[1], k), lerp(p[2], q[2], k)];

/** `a` towards `b` by `k` (0xRRGGBB). */
function mixHex(a: number, b: number, k: number): number {
  const f = (s: number): number => Math.round(lerp((a >> s) & 255, (b >> s) & 255, clamp01(k)));
  return (f(16) << 16) | (f(8) << 8) | f(0);
}
/** Darker by `k` (k < 0: lighter). */
const shade = (c: number, k: number): number => (k >= 0 ? mixHex(c, 0x000000, k) : mixHex(c, 0xffffff, -k));

/** Piecewise-linear y(x) through `pts` (sorted by x). */
function curve(pts: readonly (readonly [number, number])[], x: number): number {
  if (x <= pts[0]![0]) return pts[0]![1];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1]!, q = pts[i]!;
    if (x <= q[0]) return lerp(p[1], q[1], (x - p[0]) / Math.max(1e-9, q[0] - p[0]));
  }
  return pts[pts.length - 1]![1];
}

/** Where the nose and the mouth sit on the head (the cosine of the angle down from the crown). */
const NOSE_SY = Math.cos(PARTNER.head.nose * DEG);
const MOUTH_SY = Math.cos(PARTNER.head.mouth * DEG);

/**
 * A point of the head's surface: `az` degrees round from her front (+ towards her left, -x), `th`
 * degrees down from the crown, `lift` m out from the skin (hair). The shape of her face is here:
 * the cranium deeper behind than in front, the jaw narrowing to the chin, the nose, the cheeks.
 */
export function skull(az: number, th: number, lift = 0): V3 {
  const a = az * DEG, t = th * DEG;
  const sy = Math.cos(t);
  // A ball above the middle; squarer below it (cheeks, a jaw), narrowing to the chin.
  const st = headSt(sy);
  const ca = Math.cos(a), sa = Math.sin(a);
  const front = smooth((ca + 1) / 2);
  const rz = lerp(HEAD.r[3], HEAD.r[2], front);
  const sx = headJaw(sy);
  const aa = Math.abs(wrapDeg(az));
  // Relief along the outward direction (m).
  let h = lift;
  h += 0.012 * gauss(aa, 7) * gauss(sy - NOSE_SY, 0.08); // the tip of the nose
  h += 0.004 * gauss(aa, 5.5) * gauss(sy + 0.12, 0.16); // its bridge
  h += 0.0015 * gauss(aa - 24, 16) * gauss(sy - 0.12, 0.07); // brows
  h -= 0.003 * gauss(aa - 25, 13) * gauss(sy + 0.05, 0.1); // eye sockets
  h += 0.004 * gauss(aa - 38, 20) * gauss(sy + 0.32, 0.2); // cheeks
  h += 0.0012 * gauss(aa, 17) * gauss(sy - MOUTH_SY, 0.1); // the mouth's mound
  h += 0.004 * gauss(aa - 35, 22) * gauss(sy + 0.62, 0.18); // the jaw's line
  // The chin comes forward (not down).
  const chin = 0.005 * gauss(aa, 28) * gauss(sy + 0.84, 0.2);
  return [
    HEAD.c[0] - sa * st * (HEAD.r[0] * sx + h),
    HEAD.c[1] + sy * (headRy(sy) + h),
    HEAD.c[2] - ca * lerp(st, headSt(sy, true), ca * ca) * (rz + h) - chin,
  ];
}

/** The outward direction of the head at (az, th). */
function skullOut(az: number, th: number): V3 {
  const a = az * DEG, t = th * DEG;
  return [-Math.sin(a) * Math.sin(t), Math.cos(t), -Math.cos(a) * Math.sin(t)];
}

function hairPivots(look: PartnerLookDef): { hair: V3; hair2: V3 } {
  switch (look.hair) {
    case 'pony': return { hair: skull(180, 44, 0.02), hair2: [-0.032, HEAD.c[1] - 0.03, 0.2] };
    case 'bob': return { hair: [0, HEAD.c[1] + 0.04, 0], hair2: [0, HEAD.c[1] - 0.03, 0.02] };
    case 'braid': return { hair: [0.07, HEAD.c[1] - 0.082, 0.072], hair2: [0.132, B.shoulderY - 0.045, -0.105] };
  }
}

function boneDefs(look: PartnerLookDef): BoneDef[] {
  const hp = hairPivots(look);
  const L = mirror;
  const sy = B.shoulderY;
  return [
    { name: 'root', parent: null, pivot: [0, 0, 0] },
    { name: 'hips', parent: 'root', pivot: [0, B.hipY + 0.04, 0] },
    { name: 'spine', parent: 'hips', pivot: [0, B.hipY + 0.135, 0] },
    { name: 'chest', parent: 'spine', pivot: [0, sy - 0.153, 0] },
    { name: 'neck', parent: 'chest', pivot: [0, sy + 0.034, 0.004] },
    { name: 'head', parent: 'neck', pivot: [0, sy + 0.097, 0.004] },
    { name: 'hair', parent: 'head', pivot: hp.hair },
    { name: 'hair2', parent: 'hair', pivot: hp.hair2 },
    { name: 'sideL', parent: 'head', pivot: skull(66, 62, 0.012) },
    { name: 'sideR', parent: 'head', pivot: skull(-66, 62, 0.012) },
    { name: 'scarf', parent: 'chest', pivot: [-0.052, sy + 0.02, -0.118] },
    { name: 'scarf2', parent: 'scarf', pivot: [-0.057, sy - 0.13, -0.134] },
    { name: 'scarfB', parent: 'chest', pivot: [0.06, sy + 0.015, 0.108] },
    { name: 'aim', parent: 'chest', pivot: [0, sy - 0.01, 0] },
    { name: 'armUL', parent: 'aim', pivot: L(ARM.shoulder) },
    { name: 'armLL', parent: 'armUL', pivot: L(ARM.elbow) },
    { name: 'handL', parent: 'armLL', pivot: L(ARM.wrist) },
    { name: 'armUR', parent: 'aim', pivot: ARM.shoulder },
    { name: 'armLR', parent: 'armUR', pivot: ARM.elbow },
    { name: 'handR', parent: 'armLR', pivot: ARM.wrist },
    { name: 'gun', parent: 'aim', pivot: [0.08, sy - 0.03, -0.03] },
    { name: 'pistol', parent: 'aim', pivot: [0.02, sy - 0.03, -0.42] },
    { name: 'bow', parent: 'handL', pivot: L(ARM.wrist) },
    { name: 'club', parent: 'handR', pivot: ARM.wrist },
    { name: 'legUL', parent: 'hips', pivot: L(LEG.hip) },
    { name: 'legLL', parent: 'legUL', pivot: L(LEG.knee) },
    { name: 'footL', parent: 'legLL', pivot: L(LEG.ankle) },
    { name: 'legUR', parent: 'hips', pivot: LEG.hip },
    { name: 'legLR', parent: 'legUR', pivot: LEG.knee },
    { name: 'footR', parent: 'legLR', pivot: LEG.ankle },
    { name: 'bag', parent: 'hips', pivot: [-0.215, B.hipY + 0.15, 0.0] },
    { name: 'hem', parent: 'hips', pivot: [0, B.hipY + 0.13, 0] },
  ];
}

/** A ring of a loft: an ellipse round `c` in the horizontal plane, by azimuth (0 = her front, + towards -x). */
interface Ring {
  c: V3;
  rx: number;
  rz: number;
  w: Wt | ((az: number) => Wt);
  col: number | ((az: number) => number);
  /** Radius multiplier by azimuth. */
  f?: (az: number) => number;
  /** Lift (y) by azimuth. */
  dy?: (az: number) => number;
}

interface LoftOpts {
  group?: Group;
  /** Segments round (a closed ring), or an open sweep from `from` to `to` degrees. */
  seg?: number;
  from?: number;
  to?: number;
  /** Close the first / last ring with a fan to its centre. */
  capA?: boolean;
  capB?: boolean;
}

interface SweepOpts {
  group?: Group;
  seg?: number;
  /** Half-width and half-thickness at t (0..1 along the path). */
  half: (t: number) => [number, number];
  /** The outward side at point i (the cross-section's thickness is along it). */
  out: V3 | ((i: number, t: number) => V3);
  /** The inner side's thickness as a share of the outer (a lock lies flat on what is under it). */
  inner?: number;
  w: Wt | ((t: number) => Wt);
  /** Colour at t along and k round (-1 inner .. 1 the outer ridge). */
  col: number | ((t: number, k: number) => number);
  /** The last point is one vertex (a pointed tip); otherwise the end is closed flat. */
  tip?: boolean;
  capA?: boolean;
}

/** Her built body: the mesh, its bones (rest positions, model-space pivots) and triangles per group. */
export interface PartnerRig {
  mesh: THREE.SkinnedMesh;
  bones: Record<BoneName, THREE.Bone>;
  rest: Record<BoneName, THREE.Vector3>;
  pivots: Record<BoneName, V3>;
  tris: { near: number; face: number; far: number };
}

/** The vertices and triangles of one material group. */
class Soup {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  si: number[] = [];
  sw: number[] = [];
  idx: number[] = [];
  get count(): number {
    return this.pos.length / 3;
  }
}

const tmpColour = new THREE.Color();

/** The parts of her body in three groups; build() merges them. */
class Builder {
  readonly defs: BoneDef[];
  private soups: [Soup, Soup, Soup] = [new Soup(), new Soup(), new Soup()];
  private cur: Soup = this.soups[0];
  private v0 = 0;
  private i0 = 0;
  constructor(defs: BoneDef[]) {
    this.defs = defs;
  }

  index(name: BoneName): number {
    const i = this.defs.findIndex((d) => d.name === name);
    if (i < 0) throw new Error(`partner: no bone ${name}`);
    return i;
  }

  pivot(name: BoneName): V3 {
    return this.defs[this.index(name)]!.pivot;
  }

  // --- a part: vertices and triangles, then smooth normals over it ---

  private begin(group: Group): void {
    this.cur = this.soups[group];
    this.v0 = this.cur.count;
    this.i0 = this.cur.idx.length;
  }

  private vert(p: V3, colour: number, w: Wt, u = 0.5, v = 0.5): number {
    const s = this.cur;
    s.pos.push(p[0], p[1], p[2]);
    s.nor.push(0, 0, 0);
    tmpColour.setHex(colour);
    s.col.push(tmpColour.r, tmpColour.g, tmpColour.b);
    s.uv.push(u, v);
    if (typeof w === 'string') {
      s.si.push(this.index(w), 0, 0, 0);
      s.sw.push(1, 0, 0, 0);
    } else {
      s.si.push(this.index(w.a), this.index(w.b), 0, 0);
      s.sw.push(1 - w.k, w.k, 0, 0);
    }
    return s.count - 1;
  }

  private tri(a: number, b: number, c: number): void {
    this.cur.idx.push(a, b, c);
  }

  private quad(a: number, b: number, c: number, d: number): void {
    this.cur.idx.push(a, b, c, a, c, d);
  }

  /**
   * Smooth normals over the part begun last: area-weighted, shared by vertices at the same place
   * (seams); the triangles are turned to face away from the part's middle (`centre`).
   */
  private end(centre?: V3): void {
    const s = this.cur;
    const n = s.count - this.v0;
    if (n === 0) return;
    const P = s.pos, N = s.nor, I = s.idx;
    let cx = 0, cy = 0, cz = 0;
    if (centre) [cx, cy, cz] = centre;
    else {
      for (let i = this.v0; i < s.count; i++) {
        cx += P[i * 3]!;
        cy += P[i * 3 + 1]!;
        cz += P[i * 3 + 2]!;
      }
      cx /= n;
      cy /= n;
      cz /= n;
    }
    // Which way do the triangles face, on the whole?
    let outward = 0;
    const fn: number[] = [];
    for (let i = this.i0; i < I.length; i += 3) {
      const a = I[i]! * 3, b = I[i + 1]! * 3, c = I[i + 2]! * 3;
      const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!;
      const vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      fn.push(nx, ny, nz);
      outward += nx * ((P[a]! + P[b]! + P[c]!) / 3 - cx) + ny * ((P[a + 1]! + P[b + 1]! + P[c + 1]!) / 3 - cy) + nz * ((P[a + 2]! + P[b + 2]! + P[c + 2]!) / 3 - cz);
    }
    const flip = outward < 0 ? -1 : 1;
    for (let i = this.i0, f = 0; i < I.length; i += 3, f += 3) {
      if (flip < 0) {
        const t = I[i + 1]!;
        I[i + 1] = I[i + 2]!;
        I[i + 2] = t;
      }
      for (const k of [I[i]!, I[i + 1]!, I[i + 2]!]) {
        N[k * 3] = N[k * 3]! + fn[f]! * flip;
        N[k * 3 + 1] = N[k * 3 + 1]! + fn[f + 1]! * flip;
        N[k * 3 + 2] = N[k * 3 + 2]! + fn[f + 2]! * flip;
      }
    }
    // Vertices at one place share their normal (a ring's seam, a pole).
    const at = new Map<string, number[]>();
    for (let i = this.v0; i < s.count; i++) {
      const key = `${Math.round(P[i * 3]! * 2e4)},${Math.round(P[i * 3 + 1]! * 2e4)},${Math.round(P[i * 3 + 2]! * 2e4)}`;
      const list = at.get(key);
      if (list) list.push(i);
      else at.set(key, [i]);
    }
    for (const list of at.values()) {
      if (list.length < 2) continue;
      let x = 0, y = 0, z = 0;
      for (const i of list) {
        x += N[i * 3]!;
        y += N[i * 3 + 1]!;
        z += N[i * 3 + 2]!;
      }
      for (const i of list) {
        N[i * 3] = x;
        N[i * 3 + 1] = y;
        N[i * 3 + 2] = z;
      }
    }
    for (let i = this.v0; i < s.count; i++) {
      const l = Math.hypot(N[i * 3]!, N[i * 3 + 1]!, N[i * 3 + 2]!) || 1;
      N[i * 3] = N[i * 3]! / l;
      N[i * 3 + 1] = N[i * 3 + 1]! / l;
      N[i * 3 + 2] = N[i * 3 + 2]! / l;
    }
  }

  // --- the shapes ---

  /** A skin through `rings` (horizontal ellipses, any order along the limb). */
  loft(rings: Ring[], o: LoftOpts = {}): this {
    const seg = o.seg ?? 10;
    const open = o.from !== undefined && o.to !== undefined;
    const n = open ? seg + 1 : seg;
    this.begin(o.group ?? 0);
    const rows: number[][] = [];
    for (const r of rings) {
      const row: number[] = [];
      for (let k = 0; k < n; k++) {
        const az = open ? lerp(o.from!, o.to!, k / seg) : -180 + (360 * k) / seg;
        const f = r.f ? r.f(az) : 1;
        const a = az * DEG;
        const p: V3 = [r.c[0] - Math.sin(a) * r.rx * f, r.c[1] + (r.dy ? r.dy(az) : 0), r.c[2] - Math.cos(a) * r.rz * f];
        row.push(this.vert(p, typeof r.col === 'number' ? r.col : r.col(az), typeof r.w === 'function' ? r.w(az) : r.w));
      }
      rows.push(row);
    }
    const m = open ? seg : seg;
    for (let i = 0; i + 1 < rows.length; i++) {
      const lo = rows[i]!, hi = rows[i + 1]!;
      for (let k = 0; k < m; k++) {
        const k1 = open ? k + 1 : (k + 1) % seg;
        this.quad(lo[k]!, lo[k1]!, hi[k1]!, hi[k]!);
      }
    }
    const cap = (ring: Ring, row: number[], flipFan: boolean): void => {
      const c = this.vert([ring.c[0], ring.c[1], ring.c[2]], typeof ring.col === 'number' ? ring.col : ring.col(0), typeof ring.w === 'function' ? ring.w(0) : ring.w);
      for (let k = 0; k < m; k++) {
        const k1 = open ? k + 1 : (k + 1) % seg;
        if (flipFan) this.tri(c, row[k1]!, row[k]!);
        else this.tri(c, row[k]!, row[k1]!);
      }
    };
    if (o.capA) cap(rings[0]!, rows[0]!, true);
    if (o.capB) cap(rings[rings.length - 1]!, rows[rows.length - 1]!, false);
    this.end();
    return this;
  }

  /** A lock, a tail, a strap: a flattened tube along `path`. */
  sweep(path: readonly V3[], o: SweepOpts): this {
    const seg = o.seg ?? 6;
    const n = path.length;
    this.begin(o.group ?? 0);
    const T = new THREE.Vector3(), Nv = new THREE.Vector3(), Bv = new THREE.Vector3();
    const rows: number[][] = [];
    let tipIndex = -1;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const p = path[i]!;
      const w = typeof o.w === 'function' ? o.w(t) : o.w;
      const colour = (k: number): number => (typeof o.col === 'number' ? o.col : o.col(t, k));
      if (o.tip && i === n - 1) {
        tipIndex = this.vert(p, colour(0), w);
        break;
      }
      const a = path[Math.max(0, i - 1)]!, c = path[Math.min(n - 1, i + 1)]!;
      T.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]).normalize();
      const out = typeof o.out === 'function' ? o.out(i, t) : o.out;
      Nv.set(out[0], out[1], out[2]);
      Nv.addScaledVector(T, -Nv.dot(T));
      if (Nv.lengthSq() < 1e-10) Nv.set(0, 0, -1).addScaledVector(T, T.z);
      Nv.normalize();
      Bv.crossVectors(T, Nv);
      const [hw, ht] = o.half(t);
      const row: number[] = [];
      for (let k = 0; k < seg; k++) {
        const phi = (k / seg) * Math.PI * 2;
        const s = Math.sin(phi), co = Math.cos(phi);
        const th = s >= 0 ? ht : ht * (o.inner ?? 1);
        row.push(this.vert([p[0] + Bv.x * co * hw + Nv.x * s * th, p[1] + Bv.y * co * hw + Nv.y * s * th, p[2] + Bv.z * co * hw + Nv.z * s * th], colour(s), w));
      }
      rows.push(row);
    }
    for (let i = 0; i + 1 < rows.length; i++) {
      const lo = rows[i]!, hi = rows[i + 1]!;
      for (let k = 0; k < seg; k++) this.quad(lo[k]!, lo[(k + 1) % seg]!, hi[(k + 1) % seg]!, hi[k]!);
    }
    const last = rows[rows.length - 1]!;
    if (tipIndex >= 0) for (let k = 0; k < seg; k++) this.tri(tipIndex, last[k]!, last[(k + 1) % seg]!);
    else {
      const p = path[n - 1]!;
      const c = this.vert(p, typeof o.col === 'number' ? o.col : o.col(1, 0), typeof o.w === 'function' ? o.w(1) : o.w);
      for (let k = 0; k < seg; k++) this.tri(c, last[k]!, last[(k + 1) % seg]!);
    }
    if (o.capA) {
      const p = path[0]!;
      const c = this.vert(p, typeof o.col === 'number' ? o.col : o.col(0, 0), typeof o.w === 'function' ? o.w(0) : o.w);
      for (let k = 0; k < seg; k++) this.tri(c, rows[0]![(k + 1) % seg]!, rows[0]![k]!);
    }
    // A tube faces away from its own axis: the middle of the path is a good enough centre.
    this.end();
    return this;
  }

  /** A grid over the head: point, colour and uv by (az, th). */
  headGrid(azs: readonly number[], ths: readonly number[], at: (az: number, th: number) => { p: V3; col?: number; u?: number; v?: number }, w: Wt, group: Group, centre: V3, soften?: (az: number, th: number, n: V3) => V3): this {
    this.begin(group);
    const rows = ths.map((th) => azs.map((az) => {
      const q = at(az, th);
      return this.vert(q.p, q.col ?? 0xffffff, w, q.u, q.v);
    }));
    for (let i = 0; i + 1 < rows.length; i++) {
      for (let k = 0; k + 1 < azs.length; k++) this.quad(rows[i]![k]!, rows[i]![k + 1]!, rows[i + 1]![k + 1]!, rows[i + 1]![k]!);
    }
    this.end(centre);
    if (soften) {
      const N = this.cur.nor;
      rows.forEach((row, i) => row.forEach((v, k) => {
        const n = soften(azs[k]!, ths[i]!, [N[v * 3]!, N[v * 3 + 1]!, N[v * 3 + 2]!]);
        const l = Math.hypot(n[0], n[1], n[2]) || 1;
        N[v * 3] = n[0] / l;
        N[v * 3 + 1] = n[1] / l;
        N[v * 3 + 2] = n[2] / l;
      }));
    }
    return this;
  }

  /** A solid of three.js (its own normals), fixed to one bone, in one colour (or one per vertex). */
  geo(w: Wt, g: THREE.BufferGeometry, colour: number | ((p: V3) => number), group: Group = 0): this {
    const s = this.soups[group];
    const base = s.count;
    const pa = g.getAttribute('position');
    const na = g.getAttribute('normal');
    this.cur = s;
    for (let i = 0; i < pa.count; i++) {
      const p: V3 = [pa.getX(i), pa.getY(i), pa.getZ(i)];
      const k = this.vert(p, typeof colour === 'number' ? colour : colour(p), w);
      s.nor[k * 3] = na.getX(i);
      s.nor[k * 3 + 1] = na.getY(i);
      s.nor[k * 3 + 2] = na.getZ(i);
    }
    const ix = g.index;
    if (ix) for (let i = 0; i < ix.count; i++) s.idx.push(base + ix.getX(i));
    else for (let i = 0; i < pa.count; i++) s.idx.push(base + i);
    g.dispose();
    return this;
  }

  box(w: Wt, c: V3, size: V3, colour: number, o: { group?: Group; rx?: number; ry?: number; rz?: number } = {}): this {
    const g = new THREE.BoxGeometry(size[0], size[1], size[2]);
    if (o.rz) g.rotateZ(o.rz);
    if (o.rx) g.rotateX(o.rx);
    if (o.ry) g.rotateY(o.ry);
    g.translate(c[0], c[1], c[2]);
    return this.geo(w, g, colour, o.group);
  }

  ball(w: Wt, c: V3, r: V3, colour: number | ((p: V3) => number), o: { group?: Group; seg?: number; hseg?: number; rx?: number; ry?: number; rz?: number } = {}): this {
    const seg = o.seg ?? 8;
    const g = new THREE.SphereGeometry(1, seg, o.hseg ?? Math.max(3, Math.round(seg * 0.65)));
    g.scale(r[0], r[1], r[2]);
    if (o.rz) g.rotateZ(o.rz);
    if (o.rx) g.rotateX(o.rx);
    if (o.ry) g.rotateY(o.ry);
    g.translate(c[0], c[1], c[2]);
    return this.geo(w, g, colour, o.group);
  }

  /** A straight tapered rod from a (radius ra) to b (rb). */
  rod(w: Wt, a: V3, b: V3, ra: number, rb: number, colour: number, o: { group?: Group; seg?: number } = {}): this {
    const va = new THREE.Vector3(a[0], a[1], a[2]);
    const vb = new THREE.Vector3(b[0], b[1], b[2]);
    const g = new THREE.CylinderGeometry(rb, ra, Math.max(1e-3, va.distanceTo(vb)), o.seg ?? 6, 1);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize()));
    const mid = va.add(vb).multiplyScalar(0.5);
    g.translate(mid.x, mid.y, mid.z);
    return this.geo(w, g, colour, o.group);
  }

  /** A ring (torus) lying flat unless turned; `sz` stretches it front to back. */
  ring(w: Wt, c: V3, R: number, r: number, colour: number | ((p: V3) => number), o: { group?: Group; seg?: number; tube?: number; sz?: number; rx?: number; rz?: number } = {}): this {
    const g = new THREE.TorusGeometry(R, r, o.tube ?? 6, o.seg ?? 12);
    g.rotateX(Math.PI / 2);
    if (o.sz) g.scale(1, 1, o.sz);
    if (o.rz) g.rotateZ(o.rz);
    if (o.rx) g.rotateX(o.rx);
    g.translate(c[0], c[1], c[2]);
    return this.geo(w, g, typeof colour === 'number' ? colour : (p) => colour([p[0] - c[0], p[1] - c[1], p[2] - c[2]]), o.group);
  }

  /** Merge into one skinned mesh with the three groups (materials in that order). */
  build(materials: [THREE.Material, THREE.Material, THREE.Material]): PartnerRig {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], uv: number[] = [], si: number[] = [], sw: number[] = [], idx: number[] = [];
    const counts = [0, 0, 0];
    let base = 0;
    this.soups.forEach((s, group) => {
      for (const v of s.pos) pos.push(v);
      for (const v of s.nor) nor.push(v);
      for (const v of s.col) col.push(v);
      for (const v of s.uv) uv.push(v);
      for (const v of s.si) si.push(v);
      for (const v of s.sw) sw.push(v);
      for (const v of s.idx) idx.push(base + v);
      counts[group] = s.idx.length;
      base += s.count;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    g.setIndex(idx);
    g.addGroup(0, counts[0]!, 0);
    g.addGroup(counts[0]!, counts[1]!, 1);
    g.addGroup(counts[0]! + counts[1]!, counts[2]!, 2);
    g.computeBoundingSphere();
    const bones: Partial<Record<BoneName, THREE.Bone>> = {};
    const rest: Partial<Record<BoneName, THREE.Vector3>> = {};
    const list = this.defs.map((d) => {
      const b = new THREE.Bone();
      b.name = d.name;
      bones[d.name] = b;
      return b;
    });
    this.defs.forEach((d, i) => {
      const b = list[i]!;
      const pv = d.pivot;
      if (d.parent === null) b.position.set(pv[0], pv[1], pv[2]);
      else {
        const pp = this.pivot(d.parent);
        b.position.set(pv[0] - pp[0], pv[1] - pp[1], pv[2] - pp[2]);
        bones[d.parent]!.add(b);
      }
      rest[d.name] = b.position.clone();
    });
    const mesh = new THREE.SkinnedMesh(g, materials);
    mesh.add(list[0]!);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(list));
    mesh.frustumCulled = false;
    return {
      mesh,
      bones: bones as Record<BoneName, THREE.Bone>,
      rest: rest as Record<BoneName, THREE.Vector3>,
      pivots: Object.fromEntries(this.defs.map((d) => [d.name, d.pivot])) as Record<BoneName, V3>,
      tris: { near: counts[0]! / 3, face: counts[1]! / 3, far: counts[2]! / 3 },
    };
  }
}

// --- the coat's cross-sections (half-width, half-depth by height): the body under everything ---

const SY = B.shoulderY;
/** The coat from the waist seam up to the collar: [y, rx, rz]. */
const TORSO: readonly (readonly [number, number, number])[] = [
  [B.hipY + 0.07, 0.166, 0.127],
  [B.hipY + 0.135, 0.151, 0.115],
  [SY - 0.24, 0.15, 0.116],
  [SY - 0.155, 0.158, 0.125],
  [SY - 0.08, 0.167, 0.132],
  [SY - 0.02, 0.169, 0.12],
  [SY + 0.025, 0.122, 0.096],
  [SY + 0.055, 0.064, 0.062],
];
/** The coat's skirt from the waist seam down to the hem. */
const SKIRT: readonly (readonly [number, number, number])[] = [
  [B.hipY + 0.14, 0.153, 0.118],
  [B.hipY + 0.07, 0.17, 0.132],
  [B.hipY - 0.02, 0.186, 0.149],
  [B.hipY - 0.1, 0.197, 0.16],
  [B.hemY + 0.022, 0.203, 0.165],
  [B.hemY, 0.205, 0.167],
];
const torsoR = (y: number): [number, number] => [curve(TORSO.map((r) => [r[0], r[1]] as const), y), curve(TORSO.map((r) => [r[0], r[2]] as const), y)];
const skirtR = (y: number): [number, number] => [curve([...SKIRT].reverse().map((r) => [r[0], r[1]] as const), y), curve([...SKIRT].reverse().map((r) => [r[0], r[2]] as const), y)];
/** The chest is a little fuller in front, the back a little flatter. */
const torsoF = (y: number) => (az: number): number => {
  const bust = 0.07 * gauss(y - (SY - 0.095), 0.07) * gauss(Math.abs(wrapDeg(az)) - 24, 30);
  const back = -0.05 * gauss(Math.abs(wrapDeg(az)) - 180, 50);
  return 1 + bust + back;
};
/** The opening of the skirt in front (degrees each side of the middle). */
const SKIRT_GAP = 17;
function onSkirt(y: number, az: number, lift = 0): V3 {
  const [rx, rz] = skirtR(y);
  const a = az * DEG;
  return [-Math.sin(a) * (rx + lift), y, -Math.cos(a) * (rz + lift) + 0.006];
}
/**
 * The skirt hangs from the hips but goes with the thighs: more so in front and lower down, so that a
 * step, a knee on the ground or sitting lifts the cloth instead of the leg coming through it.
 */
function skirtW(y: number, az: number): Wt {
  const down = clamp01((B.hipY + 0.1 - y) / (B.hipY + 0.1 - B.hemY));
  const a = wrapDeg(az);
  const frontness = smooth((Math.cos(a * DEG) + 0.55) / 1.4);
  const k = down * (0.25 + 0.6 * frontness);
  // The very back stays with the hips (both legs pull on it equally).
  const side = smooth(Math.abs(Math.sin(a * DEG)) * 3);
  return { a: 'hem', b: a >= 0 ? 'legUL' : 'legUR', k: k * lerp(0.5, 1, side) * (Math.abs(a) > 150 ? 0.4 : 1) };
}

/** Everything she is made of near the camera. */
function shapeNear(b: Builder, look: PartnerLookDef, era: PartnerEraDef): void {
  const P = PARTNER;
  head(b, 1, false);
  hair(b, look, false);
  body(b, look, era, false);
  if (look.hair !== 'bob') {
    // Ears (a bob covers them).
    for (const side of [-1, 1]) {
      const c = skull(side * 93, 98, 0.001);
      const ear = mixHex(P.skin, P.skinShade, 0.45);
      b.ball('head', c, [0.006, 0.022, 0.013], ear, { seg: 6, hseg: 4, ry: side * 0.5, rz: side * -0.1 });
      b.ball('head', [c[0] - side * 0.004, c[1] - 0.002, c[2] - 0.003], [0.003, 0.012, 0.006], shade(P.skinShade, 0.18), { seg: 5, hseg: 3, ry: side * 0.5 });
    }
  }
}

/** The head: skin all over, the face texture in front (group 1), or a plain small one far away (group 2). */
function head(b: Builder, group: 1 | 2, far: boolean): void {
  const F = FACE_PATCH;
  let azs: number[];
  let ths: number[];
  if (far) {
    azs = [-180, -130, -85, -45, 0, 45, 85, 130, 180];
    ths = [30, 60, 90, 120, 150, 180];
  } else {
    // Close together in front (the nose, the mouth), wide apart behind (under the hair).
    azs = [];
    const n = 13;
    for (let i = -n; i <= n; i++) azs.push(Math.sign(i) * 118 * Math.pow(Math.abs(i) / n, 1.32));
    azs = [-180, -150, ...azs, 150, 180];
    ths = [32, 44, 53, 61, 68, 74, 80, 86, 91, 96, 101, 105, 109, 113, 117, 121, 125, 130, 136, 143, 151, 160, 170, 180];
  }
  const eps = 0.5 / 256;
  b.headGrid(azs, ths, (az, th) => ({
    p: skull(az, th),
    col: PARTNER.skin,
    u: Math.min(1 - eps, Math.max(eps, 0.5 + az / (2 * F.az))),
    v: 1 - Math.min(1 - eps, Math.max(eps, (th - F.t0) / (F.t1 - F.t0))),
  }), 'head', group, HEAD.c, (az, th, n) => {
    // A face is lit softly: the light sees a rounder head than the one sculpted (the nose and the
    // jaw keep their outline), and the lower half does not take the colour of the ground.
    const o = skullOut(az, th);
    const k = 0.42;
    const low = Math.max(0, -o[1]);
    return [lerp(o[0], n[0], k), lerp(o[1], n[1], k) + 0.5 * low, lerp(o[2], n[2], k) - 0.15 * low * Math.max(0, -o[2])];
  });
}

/** The lower edge of the hair by azimuth (degrees down from the crown). */
function hairline(look: PartnerLookDef, az: number): number {
  const a = Math.abs(wrapDeg(az));
  if (look.hair === 'bob') return curve([[0, 40], [40, 46], [65, 68], [85, 96], [110, 108], [180, 114]], a);
  return curve([[0, 40], [40, 46], [65, 62], [83, 82], [97, 100], [110, 126], [126, 141], [180, 144]], a);
}

/** One lock of hair along points of the head (az, th, lift) and on down through `tail` (model space). */
function lock(b: Builder, look: PartnerLookDef, on: readonly (readonly [number, number, number])[], tail: readonly V3[], halfW: number, o: { w: Wt | ((t: number) => Wt); blunt?: boolean; seg?: number; group?: Group; thick?: number; tone?: number; out?: V3 }): void {
  const path: V3[] = [...on.map((q) => skull(q[0], q[1], q[2])), ...tail];
  const outs: V3[] = [...on.map((q) => skullOut(q[0], q[1])), ...tail.map(() => o.out ?? skullOut(on[on.length - 1]![0], 90))];
  const hairC = shade(look.hairColour, o.tone ?? 0);
  const dark = shade(look.hairColour, 0.28);
  const thick = o.thick ?? 0.42;
  b.sweep(path, {
    group: o.group,
    seg: o.seg ?? 6,
    half: (t) => {
      const w = lockHalf(t, halfW, o.blunt);
      return [w, Math.max(0.0035, w * thick)];
    },
    out: (i) => outs[i]!,
    inner: 0.35,
    w: o.w,
    tip: !o.blunt,
    col: (t, k) => {
      // Dark at the root and underneath, a band of light across the ridge a third of the way down.
      const base = mixHex(dark, hairC, smooth(t * 2.4 + 0.25));
      const light = gauss(t - 0.36, 0.17) * clamp01(k * 1.4);
      return mixHex(k < -0.2 ? mixHex(base, dark, 0.45) : base, look.hairShine, 0.75 * light);
    },
  });
}

/** Her hair: the cap, the fringe, the locks by the face, and the back in her look. */
function hair(b: Builder, look: PartnerLookDef, far: boolean): void {
  const G: Group = far ? 2 : 0;
  const hc = look.hairColour;
  const dark = shade(hc, 0.28);
  const bob = look.hair === 'bob';

  // --- the cap over the skull: fuller at the crown and behind; a ring of light round the crown ---
  const capSeg = far ? 10 : 24;
  const capRows = far ? 4 : 7;
  const azs: number[] = [];
  for (let i = 0; i <= capSeg; i++) azs.push(-180 + (360 * i) / capSeg);
  const rows: number[] = [];
  for (let j = 0; j < capRows; j++) rows.push(j / (capRows - 1));
  // Far away there are no locks: the cap comes down over the forehead as the fringe.
  const line = (az: number): number => hairline(look, az) + (far ? curve([[0, 26], [55, 22], [80, 6], [180, 0]], Math.abs(wrapDeg(az))) : 0);
  b.headGrid(azs, rows, (az, k) => {
    const th = Math.max(0.5, k * line(az));
    const backness = smooth((1 - Math.cos(az * DEG)) / 2);
    const lift = 0.012 + 0.007 * backness + 0.004 * gauss(th - 30, 30) + (bob ? 0.004 : 0);
    const streak = Math.round((az + 180) / 15) % 2 === 0 ? 0 : 1;
    const ringLight = 0.7 * gauss(th - 34, 10) * (0.6 + 0.4 * Math.cos((az - 25) * DEG));
    const base = streak ? mixHex(hc, look.hairShine, 0.22) : mixHex(hc, dark, 0.25);
    return { p: skull(az, th, lift), col: mixHex(k > 0.92 ? dark : base, look.hairShine, ringLight) };
  }, 'head', G, HEAD.c);
  if (far) {
    farHair(b, look);
    return;
  }

  // --- the fringe: locks from the crown down over the forehead, parted a little to her right ---
  const fringe = PARTNER.fringe[bob ? 'bob' : 'parted'];
  for (let i = 0; i + 1 < fringe.length; i++) {
    const p = fringe[i]!, q = fringe[i + 1]!;
    const under = fringeLock([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, Math.min(p[2], q[2]) - 3, 0]).map((v): [number, number, number] => [v[0], v[1], v[2] - 0.005]);
    lock(b, look, under.slice(1), [], 0.021, { w: 'head', tone: 0.14, seg: 4 });
  }
  fringe.forEach((f, i) => lock(b, look, fringeLock(f), [], f[3], { w: 'head', tone: i % 2 ? 0 : -0.035 }));

  // --- a lock in front of each ear, hanging free below the cheekbone; it sways ---
  for (const side of [-1, 1]) {
    const bone: BoneName = side > 0 ? 'sideL' : 'sideR';
    const top = skull(side * 70, 84, 0.012);
    const len = bob ? 0.062 : 0.085;
    lock(b, look, [[side * 58, 24, 0.017], [side * 68, 46, 0.019], [side * 71, 66, 0.016], [side * 70, 84, 0.012]],
      [[top[0] + side * 0.002, top[1] - len * 0.5, top[2] - 0.003], [top[0] - side * 0.006, top[1] - len, top[2] - 0.008]],
      bob ? 0.021 : 0.016, { w: (t) => (t < 0.45 ? 'head' : { a: 'head', b: bone, k: smooth((t - 0.45) / 0.3) }), out: [-side, 0, -0.25] });
  }

  const hp = b.pivot('hair');
  const hp2 = b.pivot('hair2');
  if (look.hair === 'pony') {
    // Locks drawn back over the cap to the tie, high on the back of the head.
    for (const az of [-150, -110, -72, 72, 110, 150]) {
      lock(b, look, [[az * 0.5, 22, 0.018], [az * 0.8, 40, 0.021], [lerp(az, 180 * Math.sign(az), 0.45), 44, 0.022], [lerp(az, 180 * Math.sign(az), 0.85), 38, 0.021]], [hp], 0.02, { w: 'head', seg: 5 });
    }
    b.ring('hair', hp, 0.03, 0.013, look.accent, { rx: -0.95, seg: 10, tube: 5 });
    // The tail: up and back out of the tie, over, and down to the shoulders, falling towards her left.
    const tail: V3[] = [
      hp,
      [hp[0], hp[1] + 0.022, hp[2] + 0.03],
      [hp[0] - 0.004, hp[1] + 0.028, hp[2] + 0.062],
      [hp[0] - 0.012, hp[1] + 0.008, hp[2] + 0.09],
      [-0.022, HEAD.c[1] + 0.045, hp[2] + 0.105],
      hp2,
      [-0.044, HEAD.c[1] - 0.1, 0.192],
      [-0.058, HEAD.c[1] - 0.165, 0.178],
      [-0.07, HEAD.c[1] - 0.22, 0.166],
      [-0.078, HEAD.c[1] - 0.262, 0.172],
    ];
    const outs: V3[] = [[0, 0.6, 0.8], [0, 0.9, 0.3], [0, 1, 0.1], [0, 0.6, 0.8], [0, 0.25, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]];
    const tw = (t: number): Wt => (t < 0.4 ? 'hair' : { a: 'hair', b: 'hair2', k: smooth((t - 0.4) / 0.25) });
    b.sweep(tail, {
      seg: 8,
      half: (t) => {
        const w = curve([[0, 0.028], [0.12, 0.044], [0.35, 0.056], [0.7, 0.05], [0.9, 0.034], [1, 0.012]], t);
        return [w, w * 0.84];
      },
      out: (i) => outs[i]!,
      w: tw,
      tip: true,
      col: (t, k) => mixHex(mixHex(hc, dark, k < -0.3 ? 0.5 : (Math.round(k * 3) % 2 ? 0.14 : 0)), look.hairShine, 0.6 * gauss(t - 0.3, 0.14) * clamp01(k)),
    });
    // Two looser strands beside it: the tail's end is not one lump.
    for (const [dx, dz, len] of [[0.03, -0.012, 0.9], [-0.034, -0.006, 0.82]] as const) {
      const path = tail.slice(3).map((p, i, list): V3 => {
        const t = i / (list.length - 1);
        return [p[0] + dx * (0.5 + t), lerp(p[1], lerp(tail[3]![1], p[1], len), t), p[2] + dz * t];
      });
      b.sweep(path, {
        seg: 5,
        half: (t) => {
          const w = 0.024 * (1 - Math.pow(t, 2.2) * 0.9);
          return [w, w * 0.6];
        },
        out: [dx > 0 ? 0.5 : -0.5, 0, 1],
        w: (t) => tw(0.3 + 0.7 * t),
        tip: true,
        col: (t, k) => mixHex(mixHex(dark, hc, smooth(t * 2 + 0.3)), look.hairShine, 0.4 * gauss(t - 0.4, 0.2) * clamp01(k)),
      });
    }
  } else if (look.hair === 'braid') {
    // Drawn back loosely and gathered behind her right ear (+x), then a thick braid over the
    // shoulder and down to her chest.
    for (const az of [-158, -118, 150, 100]) {
      // Round the back of the head, not across the face: the far side's locks go on past 180 degrees.
      const to = (deg: number): number => (az > 0 ? deg + 360 : deg);
      lock(b, look, [[az * 0.5, 22, 0.018], [az * 0.85, 48, 0.021], [lerp(az, to(-150), 0.55), 82, 0.021], [lerp(az, to(-138), 0.85), 112, 0.02]], [hp], 0.022, { w: 'head', seg: 5 });
    }
    const path: V3[] = [hp, [0.108, HEAD.c[1] - 0.128, 0.04], [0.136, HEAD.c[1] - 0.185, -0.035], hp2, [0.132, SY - 0.12, -0.132], [0.127, SY - 0.19, -0.143], [0.123, SY - 0.255, -0.146], [0.12, SY - 0.31, -0.146]];
    const beads = 11;
    const at = (t: number): V3 => {
      const f = t * (path.length - 1);
      const i = Math.min(path.length - 2, Math.floor(f));
      return mixV(path[i]!, path[i + 1]!, f - i);
    };
    for (let i = 0; i < beads; i++) {
      const t = i / (beads - 1);
      const c = at(t);
      const fat = 1 - 0.3 * Math.pow(t, 2.2);
      const sgn = i % 2 ? 1 : -1;
      const w: Wt = t < 0.3 ? 'hair' : t < 0.42 ? { a: 'hair', b: 'hair2', k: (t - 0.3) / 0.12 } : 'hair2';
      b.ball(w, [c[0] + sgn * 0.007 * fat, c[1], c[2]], [0.03 * fat, 0.034 * fat, 0.024 * fat], (p) => mixHex(i % 2 ? hc : mixHex(hc, look.hairShine, 0.3), look.hairShine, 0.45 * clamp01((c[2] - p[2]) / 0.02 - 0.2)), { seg: 7, hseg: 5, rz: sgn * 0.55 });
    }
    const end = path[path.length - 1]!;
    b.ring('hair2', [end[0], end[1] - 0.02, end[2]], 0.017, 0.008, look.accent, { seg: 8, tube: 4 });
    b.sweep([[end[0], end[1] - 0.02, end[2]], [end[0] - 0.002, end[1] - 0.055, end[2] - 0.002], [end[0] - 0.004, end[1] - 0.095, end[2] + 0.002]], {
      seg: 5, half: (t) => [0.02 * (1 - t * 0.85), 0.017 * (1 - t * 0.85)], out: [0, 0, -1], w: 'hair2', tip: true, col: (t) => mixHex(hc, look.hairShine, 0.25 * t),
    });
  } else {
    // A bob: locks from the crown all round the back, hanging to the jaw and turning in at the ends.
    const n = 11;
    for (let i = 0; i < n; i++) {
      const az = lerp(74, 286, i / (n - 1));
      const a = az * DEG;
      const mid = skull(az, 96, 0.03);
      const jaw: V3 = [mid[0] * 1.02, HEAD.c[1] - 0.068, mid[2] * 1.02 + 0.004];
      const end: V3 = [jaw[0] * 0.8, HEAD.c[1] - (0.112 + 0.006 * (i % 2)), jaw[2] * 0.8 + 0.01];
      lock(b, look, [[az, 16, 0.018], [az, 42, 0.024], [az, 70, 0.029], [az, 96, 0.03]], [jaw, end], 0.037, {
        blunt: true, seg: 6, thick: 0.34, tone: i % 2 ? 0 : -0.04,
        w: (t) => (t < 0.35 ? 'head' : t < 0.7 ? { a: 'head', b: 'hair', k: smooth((t - 0.35) / 0.3) } : { a: 'hair', b: 'hair2', k: smooth((t - 0.7) / 0.3) * 0.8 }),
        out: [-Math.sin(a), 0, -Math.cos(a)],
      });
    }
  }
}

/** Her hair far away: the mass of her look in a few triangles. */
function farHair(b: Builder, look: PartnerLookDef): void {
  const hc = look.hairColour;
  const hp = b.pivot('hair');
  const hp2 = b.pivot('hair2');
  if (look.hair === 'pony') {
    b.sweep([hp, [hp[0] - 0.004, hp[1] + 0.028, hp[2] + 0.062], [-0.022, HEAD.c[1] + 0.045, hp[2] + 0.105], hp2, [-0.058, HEAD.c[1] - 0.165, 0.178], [-0.078, HEAD.c[1] - 0.262, 0.172]], {
      group: 2, seg: 5, half: (t) => [curve([[0, 0.03], [0.4, 0.056], [0.8, 0.04], [1, 0.012]], t), curve([[0, 0.026], [0.4, 0.044], [0.8, 0.03], [1, 0.01]], t)],
      out: (i) => (i < 2 ? [0, 1, 0.3] : [0, 0, 1]), w: (t) => (t < 0.5 ? 'hair' : 'hair2'), tip: true, col: hc,
    });
  } else if (look.hair === 'braid') {
    const path: V3[] = [hp, [0.136, HEAD.c[1] - 0.185, -0.035], hp2, [0.127, SY - 0.19, -0.143], [0.12, SY - 0.33, -0.146]];
    b.sweep(path, { group: 2, seg: 5, half: (t) => [0.034 * (1 - 0.5 * t * t), 0.028 * (1 - 0.5 * t * t)], out: [0.4, 0, -1], w: (t) => (t < 0.4 ? 'hair' : 'hair2'), tip: true, col: (t) => (Math.round(t * 8) % 2 ? hc : mixHex(hc, look.hairShine, 0.5)) });
  } else {
    b.loft([
      { c: [0, HEAD.c[1] + 0.03, 0.006], rx: 0.112, rz: 0.122, w: 'head', col: hc },
      { c: [0, HEAD.c[1] - 0.05, 0.008], rx: 0.122, rz: 0.13, w: 'hair', col: hc },
      { c: [0, HEAD.c[1] - 0.115, 0.01], rx: 0.106, rz: 0.116, w: 'hair', col: shade(hc, 0.2) },
    ], { group: 2, seg: 8, from: 62, to: 298 });
  }
}

/** The neck, scarf, coat, arms, legs, boots, bag and what she holds. */
function body(b: Builder, look: PartnerLookDef, era: PartnerEraDef, far: boolean): void {
  const G: Group = far ? 2 : 0;
  const s = (n: number): number => (far ? Math.max(4, Math.round(n * 0.5)) : n);
  const P = PARTNER;
  const skin = P.skin;
  const coat = era.coat;
  const dark = era.coatDark;
  const acc = look.accent;
  const accD = look.accentDark;

  // --- neck ---
  b.loft([
    { c: [0, SY + 0.03, 0.006], rx: 0.04, rz: 0.04, w: 'chest', col: P.skinShade },
    { c: [0, SY + 0.085, 0.008], rx: 0.036, rz: 0.037, w: 'neck', col: P.skinShade },
    { c: [0, SY + 0.135, 0.008], rx: 0.036, rz: 0.038, w: 'head', col: mixHex(P.skinShade, skin, 0.4) },
  ], { group: G, seg: s(8) });

  // --- the coat above the waist: open in front over the jumper ---
  const open = 15;
  const ringsT: Ring[] = TORSO.map(([y, rx, rz], i) => ({
    c: [0, y, 0.004] as V3, rx, rz, f: torsoF(y),
    w: i === 0 ? 'hips' : i === 1 ? { a: 'hips', b: 'spine', k: 0.6 } : i === 2 ? 'spine' : i === 3 ? { a: 'spine', b: 'chest', k: 0.6 } : 'chest',
    // A little darker in the folds of the waist and under the scarf.
    col: mixHex(coat, dark, i === 1 ? 0.3 : i >= 6 ? 0.45 : 0),
  }));
  if (far) b.loft(ringsT, { group: 2, seg: 8 });
  else {
    b.loft(ringsT, { seg: 18, from: open, to: 360 - open });
    // The jumper in the opening (set back a little), and the coat's two edges.
    b.loft(TORSO.slice(0, 7).map(([y, rx, rz], i) => ({ c: [0, y, 0.014] as V3, rx, rz, f: torsoF(y), w: ringsT[i]!.w, col: mixHex(P.inner, shade(P.inner, 0.25), i % 2 ? 0.25 : 0) })), { seg: 4, from: -open - 3, to: open + 3 });
    for (const side of [-1, 1]) {
      b.loft(TORSO.slice(0, 7).map(([y, rx, rz], i) => ({ c: [0, y, 0.002] as V3, rx: rx + 0.004, rz: rz + 0.004, f: torsoF(y), w: ringsT[i]!.w, col: dark })), { seg: 1, from: side * open, to: side * (open + 7) });
    }
  }

  // --- the hood, down on her shoulders behind the scarf ---
  {
    const path: V3[] = [];
    const steps = far ? 4 : 8;
    for (let i = 0; i <= steps; i++) {
      const az = lerp(78, 282, i / steps);
      const back = gauss(az - 180, 60);
      const a = az * DEG;
      path.push([-Math.sin(a) * 0.118, SY + 0.03 - 0.045 * back, -Math.cos(a) * (0.1 + 0.03 * back) + 0.004]);
    }
    b.sweep(path, {
      group: G, seg: far ? 4 : 6,
      half: (t) => {
        const back = gauss(t - 0.5, 0.3);
        return [0.03 + 0.045 * back, 0.022 + 0.02 * back];
      },
      out: (_i, t) => {
        const a = lerp(78, 282, t) * DEG;
        return [-Math.sin(a), 0.5, -Math.cos(a)];
      },
      w: 'chest', capA: true,
      col: (t, k) => mixHex(coat, dark, 0.35 + 0.4 * clamp01(-k) + 0.2 * gauss(t - 0.5, 0.2) * clamp01(k)),
    });
  }

  // --- the scarf: two thick loops round the neck, a knot in front, a tail down the front and one down the back ---
  const fat = far ? 1.2 : 1;
  const knit = (p: V3): number => (Math.round((Math.atan2(p[2], p[0]) / Math.PI) * 9) % 2 === 0 ? acc : mixHex(acc, accD, 0.4));
  b.ring('chest', [0, SY + 0.062, 0.0], 0.071, 0.04 * fat, far ? acc : knit, { group: G, seg: s(16), tube: s(7), sz: 1.05 });
  b.ring('chest', [0.004, SY + 0.018, -0.008], 0.087, 0.041 * fat, far ? acc : knit, { group: G, seg: s(16), tube: s(7), rx: 0.14, sz: 1.08 });
  b.ball('chest', [-0.048, SY + 0.012, -0.116], [0.047, 0.042, 0.035], accD, { group: G, seg: s(8) });
  const sp = b.pivot('scarf');
  const sp2 = b.pivot('scarf2');
  const bp = b.pivot('scarfB');
  const stripes = (t: number, k: number): number => (far ? acc : mixHex(Math.round(t * 9) % 2 ? acc : mixHex(acc, accD, 0.38), accD, k < -0.5 ? 0.4 : 0));
  const tailEnd: V3 = [sp2[0] - 0.006, SY - 0.29, sp2[2] - 0.004];
  b.sweep([sp, mixV(sp, sp2, 0.5), sp2, mixV(sp2, tailEnd, 0.5), tailEnd], {
    group: G, seg: 4, half: () => [0.047 * fat, 0.013 * fat], out: [0, 0, -1], capA: true,
    w: (t) => (t < 0.35 ? 'scarf' : t < 0.65 ? { a: 'scarf', b: 'scarf2', k: (t - 0.35) / 0.3 } : 'scarf2'), col: stripes,
  });
  const backEnd: V3 = [bp[0] + 0.012, SY - 0.21, bp[2] + 0.034];
  b.sweep([bp, mixV(bp, backEnd, 0.5), backEnd], { group: G, seg: 4, half: () => [0.042 * fat, 0.012 * fat], out: [0, 0, 1], capA: true, w: 'scarfB', col: stripes });
  if (!far) {
    // The fringe at the ends.
    for (let i = 0; i < 5; i++) b.box('scarf2', [tailEnd[0] - 0.038 + i * 0.019, tailEnd[1] - 0.02, tailEnd[2]], [0.009, 0.042, 0.008], i % 2 ? accD : acc);
    for (let i = 0; i < 4; i++) b.box('scarfB', [backEnd[0] - 0.03 + i * 0.02, backEnd[1] - 0.018, backEnd[2]], [0.009, 0.038, 0.008], i % 2 ? accD : acc);
  }

  // --- the skirt of the coat: open in front, the fishtail of a mods coat behind ---
  {
    const fish = (az: number): number => -0.04 * gauss(Math.abs(wrapDeg(az)) - 180, 24);
    const rings: Ring[] = SKIRT.map(([y, rx, rz], i) => ({
      c: [0, y, 0.006] as V3, rx, rz,
      w: (az: number) => (i === 0 ? { a: 'hips', b: 'spine', k: 0.5 } : skirtW(y, az)),
      col: i === SKIRT.length - 1 ? dark : i === 0 ? mixHex(coat, dark, 0.3) : coat,
      dy: i >= SKIRT.length - 2 ? fish : undefined,
    }));
    if (far) b.loft(rings.filter((_, i) => i !== 1 && i !== 4), { group: 2, seg: 8, from: SKIRT_GAP, to: 360 - SKIRT_GAP });
    else {
      b.loft(rings, { seg: 18, from: SKIRT_GAP, to: 360 - SKIRT_GAP });
      // Pockets with flaps on both front panels.
      for (const side of [-1, 1]) {
        const y = B.hipY - 0.005;
        const c = onSkirt(y, side * 48, 0.006);
        const wt = skirtW(y, side * 48);
        b.box(wt, c, [0.082, 0.07, 0.012], mixHex(coat, dark, 0.35), { ry: side * -0.78, rx: 0 });
        b.box(wt, [c[0], c[1] + 0.03, c[2] - 0.004], [0.088, 0.028, 0.014], dark, { ry: side * -0.78 });
      }
    }
  }
  if (era.belt) {
    const y = B.hipY + 0.135;
    const [rx, rz] = torsoR(y);
    b.loft([
      { c: [0, y - 0.02, 0.004], rx: rx + 0.006, rz: rz + 0.006, w: { a: 'hips', b: 'spine', k: 0.5 }, col: P.belt },
      { c: [0, y + 0.02, 0.004], rx: rx + 0.006, rz: rz + 0.006, w: { a: 'hips', b: 'spine', k: 0.5 }, col: P.belt },
    ], { group: G, seg: s(16) });
    if (!far) b.box({ a: 'hips', b: 'spine', k: 0.5 }, [0, y, -rz - 0.01], [0.04, 0.046, 0.012], 0xb0a070);
  }

  // --- arms: sleeves of the coat (one skin from the shoulder to the cuff), hands ---
  for (const side of [-1, 1]) {
    const m = (p: V3): V3 => (side < 0 ? mirror(p) : p);
    const U: BoneName = side < 0 ? 'armUL' : 'armUR';
    const Lw: BoneName = side < 0 ? 'armLL' : 'armLR';
    const H: BoneName = side < 0 ? 'handL' : 'handR';
    const S = m(ARM.shoulder), E = m(ARM.elbow), W = m(ARM.wrist);
    const up = (t: number): V3 => mixV(S, E, t);
    const lo = (t: number): V3 => mixV(E, W, t);
    const fold = mixHex(coat, dark, 0.3);
    const rings: Ring[] = [
      { c: [S[0] - side * 0.014, S[1] + 0.046, S[2]], rx: 0.014, rz: 0.016, w: U, col: coat },
      { c: [S[0] - side * 0.008, S[1] + 0.034, S[2]], rx: 0.042, rz: 0.046, w: U, col: coat },
      { c: [S[0] - side * 0.002, S[1] + 0.006, S[2]], rx: 0.057, rz: 0.062, w: U, col: coat },
      { c: up(0.14), rx: 0.057, rz: 0.061, w: U, col: coat },
      { c: up(0.5), rx: 0.052, rz: 0.055, w: U, col: coat },
      { c: up(0.86), rx: 0.048, rz: 0.051, w: { a: U, b: Lw, k: 0.2 }, col: coat },
      { c: E, rx: 0.047, rz: 0.05, w: { a: U, b: Lw, k: 0.5 }, col: fold },
      { c: lo(0.14), rx: 0.047, rz: 0.05, w: { a: U, b: Lw, k: 0.8 }, col: coat },
      { c: lo(0.5), rx: 0.046, rz: 0.048, w: Lw, col: coat },
      { c: lo(0.8), rx: 0.046, rz: 0.047, w: Lw, col: coat },
      { c: lo(0.81), rx: 0.05, rz: 0.051, w: Lw, col: dark },
      { c: lo(0.97), rx: 0.05, rz: 0.051, w: Lw, col: dark },
      { c: lo(0.975), rx: 0.03, rz: 0.03, w: Lw, col: shade(dark, 0.4) },
    ];
    b.loft(far ? [rings[1]!, rings[3]!, rings[6]!, rings[9]!, rings[11]!] : rings, { group: G, seg: s(10), capA: far, capB: far });
    // The hand: palm towards the thigh, fingers a little curled, the thumb in front.
    const hx = W[0] - side * 0.004;
    const palm = mixHex(skin, P.skinShade, 0.25);
    b.loft([
      { c: [hx, W[1] + 0.012, W[2]], rx: 0.02, rz: 0.025, w: H, col: palm },
      { c: [hx, W[1] - 0.022, W[2] - 0.002], rx: 0.02, rz: 0.035, w: H, col: skin },
      { c: [hx - side * 0.002, W[1] - 0.052, W[2] - 0.005], rx: 0.02, rz: 0.04, w: H, col: skin },
      { c: [hx - side * 0.005, W[1] - 0.082, W[2] - 0.011], rx: 0.017, rz: 0.036, w: H, col: skin },
      { c: [hx - side * 0.01, W[1] - 0.106, W[2] - 0.019], rx: 0.013, rz: 0.028, w: H, col: palm },
    ], { group: G, seg: s(8), capB: true });
    if (!far) b.sweep([[hx - side * 0.006, W[1] - 0.022, W[2] - 0.03], [hx - side * 0.012, W[1] - 0.05, W[2] - 0.047], [hx - side * 0.016, W[1] - 0.074, W[2] - 0.052]], { seg: 5, half: (t) => [0.011 - 0.003 * t, 0.011 - 0.003 * t], out: [0, 0, -1], w: H, col: skin });
  }
  if (era.armband) {
    const c = mixV(mirror(ARM.shoulder), mirror(ARM.elbow), 0.45);
    b.loft([{ c: [c[0], c[1] - 0.028, c[2]], rx: 0.058, rz: 0.061, w: 'armUL', col: acc }, { c: [c[0], c[1] + 0.028, c[2]], rx: 0.059, rz: 0.062, w: 'armUL', col: acc }], { group: G, seg: s(10) });
  }
  // Patches on a worn coat: her right elbow, the skirt, her left shoulder (and her left knee, below).
  if (!far && era.patches > 0) b.box({ a: 'armUR', b: 'armLR', k: 0.6 }, [ARM.elbow[0] + 0.006, ARM.elbow[1] - 0.012, ARM.elbow[2] + 0.047], [0.052, 0.08, 0.012], era.patch[0]!);
  if (!far && era.patches > 1) {
    const y = B.hipY - 0.105;
    b.box(skirtW(y, 46), onSkirt(y, 46, 0.006), [0.072, 0.062, 0.012], era.patch[1]!, { ry: -0.75 });
  }
  if (!far && era.patches > 2) b.box('armUL', [-(ARM.shoulder[0] + 0.05), ARM.shoulder[1] - 0.05, -0.012], [0.012, 0.062, 0.062], era.patch[2]!, { rz: -0.1 });

  // --- hips and legs: slim trousers (one skin from the hip to the boot), short boots ---
  b.loft([
    { c: [0, B.hipY + 0.13, 0.004], rx: 0.143, rz: 0.106, w: 'hips', col: era.trousers },
    { c: [0, B.hipY + 0.04, 0.006], rx: 0.158, rz: 0.118, w: 'hips', col: era.trousers },
    { c: [0, B.hipY - 0.04, 0.006], rx: 0.14, rz: 0.108, w: 'hips', col: era.trousers },
    { c: [0, B.hipY - 0.075, 0.006], rx: 0.06, rz: 0.07, w: 'hips', col: shade(era.trousers, 0.2) },
  ], { group: G, seg: s(12), capB: true });
  for (const side of [-1, 1]) {
    const m = (p: V3): V3 => (side < 0 ? mirror(p) : p);
    const U: BoneName = side < 0 ? 'legUL' : 'legUR';
    const Lw: BoneName = side < 0 ? 'legLL' : 'legLR';
    const F: BoneName = side < 0 ? 'footL' : 'footR';
    const Hp = m(LEG.hip), K = m(LEG.knee), A = m(LEG.ankle);
    const tr = era.trousers;
    const crease = shade(tr, 0.18);
    const thigh = (t: number): V3 => mixV(Hp, K, t);
    const shin = (t: number): V3 => mixV(K, A, t);
    const rings: Ring[] = [
      { c: [Hp[0] - side * 0.004, Hp[1] + 0.03, Hp[2] + 0.004], rx: 0.084, rz: 0.092, w: U, col: tr },
      { c: thigh(0.22), rx: 0.08, rz: 0.087, w: U, col: tr },
      { c: thigh(0.6), rx: 0.068, rz: 0.073, w: U, col: tr },
      { c: thigh(0.9), rx: 0.059, rz: 0.063, w: { a: U, b: Lw, k: 0.2 }, col: tr },
      { c: [K[0], K[1], K[2] - 0.004], rx: 0.057, rz: 0.061, w: { a: U, b: Lw, k: 0.5 }, col: crease },
      { c: shin(0.1), rx: 0.054, rz: 0.057, w: { a: U, b: Lw, k: 0.8 }, col: tr },
      { c: add(shin(0.34), [0, 0, 0.007]), rx: 0.054, rz: 0.06, w: Lw, col: tr },
      { c: shin(0.62), rx: 0.046, rz: 0.049, w: Lw, col: tr },
    ];
    b.loft(far ? [rings[0]!, rings[2]!, rings[4]!, rings[6]!, rings[7]!] : rings, { group: G, seg: s(10) });
    // Short boots: the shaft to above the ankle (the trouser leg tucked in), the foot, a darker sole.
    const boot = era.boots;
    const bootD = shade(boot, 0.3);
    b.loft([
      { c: shin(0.56), rx: 0.054, rz: 0.057, w: Lw, col: bootD },
      { c: shin(0.6), rx: 0.056, rz: 0.059, w: Lw, col: boot },
      { c: shin(0.8), rx: 0.05, rz: 0.054, w: Lw, col: boot },
      { c: [A[0], A[1] + 0.01, A[2] + 0.004], rx: 0.049, rz: 0.056, w: { a: Lw, b: F, k: 0.5 }, col: boot },
      { c: [A[0], 0.05, A[2] + 0.006], rx: 0.049, rz: 0.058, w: F, col: boot },
      { c: [A[0], 0.022, A[2] + 0.008], rx: 0.05, rz: 0.06, w: F, col: bootD },
    ], { group: G, seg: s(10) });
    // The foot: a rounded toe box in front of the shaft.
    const foot: V3[] = [[A[0], 0.05, A[2] + 0.02], [A[0], 0.047, A[2] - 0.065], [A[0], 0.04, A[2] - 0.135], [A[0], 0.034, A[2] - 0.178]];
    b.sweep(foot, { group: G, seg: s(8), half: (t) => [0.048 * (1 - 0.35 * t * t * t), 0.046 - 0.02 * t], out: [0, 1, 0], inner: 0.75, w: F, col: (t, k) => (k < -0.55 ? bootD : mixHex(boot, shade(boot, -0.12), gauss(t - 0.75, 0.2) * clamp01(k))), capA: true });
    if (!far) {
      b.box(F, [A[0], 0.009, A[2] - 0.062], [0.098, 0.018, 0.255], P.sole);
      b.box(F, [A[0], 0.018, A[2] + 0.03], [0.09, 0.036, 0.066], P.sole);
      // Laces.
      for (let i = 0; i < 3; i++) b.box({ a: Lw, b: F, k: i / 3 }, [A[0], A[1] + 0.085 - i * 0.034, A[2] - 0.052 - i * 0.004], [0.04, 0.008, 0.008], shade(boot, -0.3));
      if (era.mud) b.box({ a: U, b: Lw, k: 0.5 }, [K[0], K[1] - 0.05, K[2] - 0.055], [0.07, 0.11, 0.012], era.mud, { rx: 0.06 });
    }
  }
  if (!far && era.patches > 2) b.box({ a: 'legUL', b: 'legLL', k: 0.5 }, [-LEG.knee[0], LEG.knee[1] + 0.012, -0.06], [0.062, 0.072, 0.012], era.patch[2] ?? era.patch[0]!);

  // --- the bag on her left hip, its strap across the chest from her right shoulder ---
  const bagC: V3 = [-0.238, B.hipY + 0.005, 0.0];
  b.box('bag', bagC, [0.075, 0.2, 0.25], era.bag, { group: G });
  if (!far) {
    b.box('bag', [bagC[0] - 0.04, bagC[1] + 0.045, bagC[2]], [0.012, 0.12, 0.256], era.bagDark);
    b.box('bag', [bagC[0], bagC[1] + 0.104, bagC[2]], [0.082, 0.014, 0.256], era.bagDark);
    b.box('bag', [bagC[0] - 0.047, bagC[1] + 0.01, bagC[2]], [0.008, 0.034, 0.034], 0x9a8a60);
    b.box('bag', [bagC[0] - 0.04, bagC[1] - 0.04, bagC[2] + 0.07], [0.01, 0.06, 0.07], shade(era.bag, 0.15));
    // The strap lies on the coat: over her right shoulder, down across the chest and the back.
    for (const face of [-1, 1]) {
      const pts: V3[] = [];
      for (let i = 0; i <= 5; i++) {
        const t = i / 5;
        const y = lerp(SY + 0.012, B.hipY + 0.12, t);
        const x = lerp(0.118, -0.172, t);
        const [rx, rz] = torsoR(y);
        const zs = rz * Math.sqrt(Math.max(0.05, 1 - (x / rx) ** 2)) * (face < 0 ? torsoF(y)(0) : 0.95) + 0.008;
        pts.push([x, y, face * zs + 0.004]);
      }
      b.sweep(pts, { seg: 4, half: () => [0.018, 0.005], out: [0, 0, face], w: (t) => (t < 0.55 ? 'chest' : t < 0.8 ? { a: 'chest', b: 'spine', k: (t - 0.55) / 0.25 } : { a: 'spine', b: 'hips', k: (t - 0.8) / 0.2 }), col: P.strap, capA: true });
    }
  }

  // --- what she holds: shown by the bone's scale (render/tactical/partner/pose.ts) ---
  const gp = b.pivot('gun');
  if (!far) {
    b.box('gun', [gp[0], gp[1] - 0.02, -0.12], [0.04, 0.09, 0.2], P.stock);
    b.box('gun', [gp[0], gp[1] + 0.008, -0.32], [0.045, 0.06, 0.2], P.gun);
    b.rod('gun', [gp[0], gp[1] + 0.02, -0.42], [gp[0], gp[1] + 0.02, -1.0], 0.012, 0.011, P.gun, { seg: 6 });
    b.rod('gun', [gp[0], gp[1] + 0.062, -0.25], [gp[0], gp[1] + 0.062, -0.41], 0.017, 0.017, P.gun, { seg: 6 });
    b.box('gun', [gp[0], gp[1] - 0.045, -0.25], [0.03, 0.07, 0.035], P.gun, { rx: 0.25 });
    b.box('gun', [gp[0], gp[1] - 0.005, -0.52], [0.04, 0.035, 0.18], P.stock);
  } else {
    b.box('gun', [gp[0], gp[1], -0.48], [0.05, 0.07, 0.95], P.gun, { group: 2 });
  }
  const pp = b.pivot('pistol');
  b.box('pistol', [pp[0], pp[1] + 0.03, pp[2] - 0.04], [0.03, 0.036, 0.14], P.gun, { group: G });
  b.box('pistol', [pp[0], pp[1] - 0.012, pp[2] + 0.01], [0.028, 0.07, 0.032], P.gun, { group: G, rx: 0.2 });
  // The bow lies along z at the left hand (vertical once the arm points forward); the string on her side.
  const w = mirror(ARM.wrist);
  const gy = w[1] - 0.05;
  for (const sz of [-1, 1]) {
    b.rod('bow', [w[0], gy, 0], [w[0], gy + 0.035, sz * 0.32], 0.018, 0.014, P.bow, { group: G, seg: s(6) });
    b.rod('bow', [w[0], gy + 0.035, sz * 0.32], [w[0], gy + 0.09, sz * 0.58], 0.014, 0.008, P.bow, { group: G, seg: s(6) });
  }
  if (!far) b.rod('bow', [w[0], gy + 0.09, -0.58], [w[0], gy + 0.09, 0.58], 0.003, 0.003, 0xd8d0b8, { seg: 3 });
  b.rod('club', [ARM.wrist[0], ARM.wrist[1] - 0.04, -0.01], [ARM.wrist[0] + 0.005, 0.2, -0.07], 0.02, 0.03, P.bow, { group: G, seg: s(6) });
}

/** Build her body in a look and an era: one skinned mesh, groups near / face / far. */
export function buildPartner(look: PartnerLookDef, era: PartnerEraDef, materials: [THREE.Material, THREE.Material, THREE.Material]): PartnerRig {
  const b = new Builder(boneDefs(look));
  shapeNear(b, look, era);
  head(b, 2, true);
  hair(b, look, true);
  body(b, look, era, true);
  return b.build(materials);
}
