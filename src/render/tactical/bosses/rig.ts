// B1: what every boss shape is built from (docs/bosses_guide.md). A shape is a few dozen simple
// solids (boxes, spheres, tapered cylinders) in the body's model space — front -z, y up, metres,
// the same frame as its hit parts in data/bosses — each fixed to one bone. They are merged into ONE
// SkinnedMesh with vertex colours and two material groups (lit, and glowing for weak points and
// fire): two draw calls per body whatever its shape. Rigid skinning (one bone per vertex, weight 1)
// keeps the parts solid as the bones turn.
//
// The common moves (gait, a turn of a bone about its pivot, the flinch, the fall) are here; a shape
// says which bones do what in its `pose` function.

import * as THREE from 'three';
import type { BossBody } from '../../../core/types.ts';

export type V3 = readonly [number, number, number];

interface Prim {
  geo: THREE.BufferGeometry;
  bone: number;
  colour: number;
  glow: boolean;
}

/** One body's mesh and its bones by name, as a shape builds it. */
export interface Rig {
  mesh: THREE.SkinnedMesh;
  bones: Record<string, THREE.Bone>;
  /** Rest rotation / position of every bone (pose functions start from these each frame). */
  rest: Record<string, { pos: THREE.Vector3; quat: THREE.Quaternion }>;
}

export class RigBuilder {
  private names: string[] = [];
  private pivots: THREE.Vector3[] = [];
  private parents: number[] = [];
  private axes: (THREE.Vector3 | null)[] = [];
  private prims: Prim[] = [];

  /**
   * A bone turning about `pivot` (model space), under `parent` (null: the root). `axis`: the bone's
   * own -y points this way at rest (a limb that `aim` points and stretches; its parent must have no
   * rest turn of its own).
   */
  bone(name: string, parent: string | null, pivot: V3, axis?: V3): this {
    this.names.push(name);
    this.pivots.push(new THREE.Vector3(pivot[0], pivot[1], pivot[2]));
    this.parents.push(parent === null ? -1 : this.index(parent));
    this.axes.push(axis ? new THREE.Vector3(axis[0], axis[1], axis[2]).normalize() : null);
    return this;
  }

  private index(name: string): number {
    const i = this.names.indexOf(name);
    if (i < 0) throw new Error(`rig: no bone "${name}"`);
    return i;
  }

  private add(bone: string, geo: THREE.BufferGeometry, colour: number, glow: boolean): this {
    this.prims.push({ geo, bone: this.index(bone), colour, glow });
    return this;
  }

  /** A box centred on c with sizes s, turned `rx` about x (radians) and `ry` about y. */
  box(bone: string, c: V3, s: V3, colour: number, opts: { rx?: number; ry?: number; rz?: number; glow?: boolean } = {}): this {
    const g = new THREE.BoxGeometry(s[0], s[1], s[2]);
    if (opts.rx) g.rotateX(opts.rx);
    if (opts.rz) g.rotateZ(opts.rz);
    if (opts.ry) g.rotateY(opts.ry);
    g.translate(c[0], c[1], c[2]);
    return this.add(bone, g, colour, !!opts.glow);
  }

  /** An ellipsoid centred on c with radii r (turned `rz`, then `rx`, then `ry`). */
  ball(bone: string, c: V3, r: V3, colour: number, opts: { glow?: boolean; seg?: number; rx?: number; ry?: number; rz?: number } = {}): this {
    const seg = opts.seg ?? 10;
    const g = new THREE.SphereGeometry(1, seg, Math.max(4, Math.round(seg * 0.6)));
    g.scale(r[0], r[1], r[2]);
    if (opts.rz) g.rotateZ(opts.rz);
    if (opts.rx) g.rotateX(opts.rx);
    if (opts.ry) g.rotateY(opts.ry);
    g.translate(c[0], c[1], c[2]);
    return this.add(bone, g, colour, !!opts.glow);
  }

  /** A tapered cylinder from a (radius ra) to b (radius rb). */
  limb(bone: string, a: V3, b: V3, ra: number, rb: number, colour: number, opts: { glow?: boolean; seg?: number } = {}): this {
    const va = new THREE.Vector3(a[0], a[1], a[2]);
    const vb = new THREE.Vector3(b[0], b[1], b[2]);
    const len = va.distanceTo(vb);
    const g = new THREE.CylinderGeometry(rb, ra, Math.max(1e-3, len), opts.seg ?? 8, 1);
    // The cylinder stands along +y from -len/2 to len/2: turn it onto a -> b.
    const dir = vb.clone().sub(va).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    g.applyQuaternion(q);
    const mid = va.add(vb).multiplyScalar(0.5);
    g.translate(mid.x, mid.y, mid.z);
    return this.add(bone, g, colour, !!opts.glow);
  }

  /** A cone from its base centre a (radius r) to its tip b. */
  cone(bone: string, a: V3, b: V3, r: number, colour: number, opts: { glow?: boolean; seg?: number } = {}): this {
    return this.limb(bone, a, b, r, 0.001, colour, opts);
  }

  /**
   * B2: a flat solid: the polygon `pts` (x, y; counter-clockwise) extruded from z0 to z1 — a shogi
   * piece, a plank, a shield.
   */
  prism(bone: string, pts: readonly (readonly [number, number])[], z0: number, z1: number, colour: number, opts: { glow?: boolean } = {}): this {
    const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false, curveSegments: 1 });
    g.translate(0, 0, z0);
    return this.add(bone, g, colour, !!opts.glow);
  }

  /** B2: a flat stroke from (x0, y0) to (x1, y1) (`w` wide, `d` deep) at depth z — a painted line, a character. */
  stroke(bone: string, x0: number, y0: number, x1: number, y1: number, z: number, w: number, colour: number, opts: { glow?: boolean; d?: number } = {}): this {
    const len = Math.hypot(x1 - x0, y1 - y0) + w * 0.6;
    return this.box(bone, [(x0 + x1) / 2, (y0 + y1) / 2, z], [len, w, opts.d ?? 0.05], colour, { rz: Math.atan2(y1 - y0, x1 - x0), glow: opts.glow });
  }

  /** Build the mesh: lit parts first (group 0), glowing parts after (group 1). */
  build(lit: THREE.Material, glow: THREE.Material): Rig {
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const skinI: number[] = [];
    const skinW: number[] = [];
    const colour = new THREE.Color();
    let litCount = 0;
    for (const pass of [false, true]) {
      for (const p of this.prims) {
        if (p.glow !== pass) continue;
        const flat = p.geo.index ? p.geo.toNonIndexed() : p.geo;
        const pa = flat.getAttribute('position');
        const na = flat.getAttribute('normal');
        colour.setHex(p.colour);
        for (let i = 0; i < pa.count; i++) {
          pos.push(pa.getX(i), pa.getY(i), pa.getZ(i));
          nor.push(na.getX(i), na.getY(i), na.getZ(i));
          col.push(colour.r, colour.g, colour.b);
          skinI.push(p.bone, 0, 0, 0);
          skinW.push(1, 0, 0, 0);
        }
        if (!pass) litCount += pa.count;
        if (flat !== p.geo) flat.dispose();
        p.geo.dispose();
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinI, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));
    g.addGroup(0, litCount, 0);
    g.addGroup(litCount, pos.length / 3 - litCount, 1);
    g.computeBoundingSphere();
    // The bones (positions relative to the parent's pivot), bound in this rest pose.
    const bones = this.names.map(() => new THREE.Bone());
    const byName: Record<string, THREE.Bone> = {};
    const rest: Rig['rest'] = {};
    const root = new THREE.Bone();
    this.names.forEach((name, i) => {
      const b = bones[i]!;
      b.name = name;
      const parent = this.parents[i]!;
      const pivot = this.pivots[i]!;
      if (parent < 0) {
        b.position.copy(pivot);
        root.add(b);
      } else {
        b.position.copy(pivot).sub(this.pivots[parent]!);
        bones[parent]!.add(b);
      }
      const axis = this.axes[i];
      if (axis) b.quaternion.setFromUnitVectors(DOWN, axis);
      byName[name] = b;
      rest[name] = { pos: b.position.clone(), quat: b.quaternion.clone() };
    });
    // Vertices are tied to bone index i; the root (index n) moves nothing on its own.
    const mesh = new THREE.SkinnedMesh(g, [lit, glow]);
    mesh.add(root);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton([...bones, root]));
    // The bones swing parts well outside the rest pose: keep it from being culled while on screen.
    mesh.frustumCulled = false;
    return { mesh, bones: byName, rest };
  }
}

/** Put every bone back to its rest pose (pose functions add to it). */
export function restPose(rig: Rig): void {
  for (const name in rig.bones) {
    const b = rig.bones[name]!;
    const r = rig.rest[name]!;
    b.position.copy(r.pos);
    b.quaternion.copy(r.quat);
    b.scale.set(1, 1, 1);
  }
}

/** Turn a bone (with no rest turn) by (x, y, z) radians. */
export function turn(rig: Rig, name: string, x: number, y = 0, z = 0): void {
  const b = rig.bones[name];
  if (!b) return;
  b.rotation.set(x, y, z);
}

const DOWN = new THREE.Vector3(0, -1, 0);
const aimV = new THREE.Vector3();
/** Point an `axis` bone along `dir` (its parent's frame) and stretch it `stretch` times its length. */
export function aim(rig: Rig, name: string, dir: V3, stretch = 1): void {
  const b = rig.bones[name];
  if (!b) return;
  aimV.set(dir[0], dir[1], dir[2]).normalize();
  b.quaternion.setFromUnitVectors(DOWN, aimV);
  b.scale.set(1, stretch, 1);
}

/** Move a bone by (x, y, z) metres from its rest place. */
export function shift(rig: Rig, name: string, x: number, y: number, z: number): void {
  const b = rig.bones[name];
  if (!b) return;
  const r = rig.rest[name]!.pos;
  b.position.set(r.x + x, r.y + y, r.z + z);
}

/** What a pose function gets each frame: the body as the sim has it, and the clock. */
export interface PoseInput {
  body: BossBody;
  /** Seconds since start (breathing, fire flicker). */
  time: number;
  /** The attack under way, as the data names its animation ('' none), and how far into it (0..1 of the state). */
  anim: string;
  phase: 'idle' | 'move' | 'windup' | 'active' | 'recover' | 'sleep' | 'wake' | 'down';
  /** 0..1 progress through the current state (windup / active / recover); 0 otherwise. */
  k: number;
}

/** The gait: a phase in radians from the distance walked (`stride` m per cycle). */
export function gaitPhase(body: BossBody, stride: number): number {
  return (body.gait / stride) * Math.PI * 2;
}

/** How far the body moves this frame relative to a walk (0 standing .. 1+ running), for the swing of the legs. */
export function gaitAmount(body: BossBody, walk: number): number {
  return Math.min(1.6, body.speed / Math.max(0.1, walk));
}

/** A smooth 0 -> 1 -> 0 over k in 0..1 (a blow that comes and goes). */
export function bump(k: number): number {
  return Math.sin(Math.min(1, Math.max(0, k)) * Math.PI);
}
