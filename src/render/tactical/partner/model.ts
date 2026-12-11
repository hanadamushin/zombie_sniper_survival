// N2: the partner's body. About six heads tall, a slightly stylised young woman: a worn mods coat with
// the hood down, a jumper under it, a thick knitted scarf in her one accent colour, slim trousers,
// short boots, a canvas bag on a strap across her chest; her hair (ponytail, bob or a braid over the
// shoulder) in the look the player chose. The clothes tidy up a little with the eras (patches ->
// a clean coat with a belt -> an armband).
//
// Like the bosses (bosses/rig.ts) the parts are simple solids fixed to bones and merged into ONE
// SkinnedMesh, here with three material groups:
//   0  the body near the camera (vertex colours)
//   1  the face: a patch over the front of the head with the canvas atlas of src/partner/face.ts
//   2  the body far away (a simpler shape, no face): drawn instead of 0 and 1 beyond PARTNER.farDist
// Front is -z, y up, metres, feet at the origin. Rigid skinning (one bone per vertex).

import * as THREE from 'three';
import { PARTNER, type PartnerEraDef, type PartnerLookDef } from '../../../data/partner.ts';
import { FACE_PATCH } from '../../../partner/face.ts';

export type V3 = readonly [number, number, number];
type Group = 0 | 1 | 2;

interface Prim {
  geo: THREE.BufferGeometry;
  bone: number;
  colour: number;
  group: Group;
}

interface BoneDef {
  name: BoneName;
  parent: BoneName | null;
  pivot: V3;
}

export type BoneName =
  | 'root' | 'hips' | 'spine' | 'chest' | 'neck' | 'head' | 'hair' | 'hair2'
  | 'scarf' | 'scarf2' | 'scarfB' | 'aim'
  | 'armUL' | 'armLL' | 'handL' | 'armUR' | 'armLR' | 'handR'
  | 'gun' | 'pistol' | 'bow' | 'club'
  | 'legUL' | 'legLL' | 'footL' | 'legUR' | 'legLR' | 'footR'
  | 'bag' | 'hem';

/** Head: centre and radii (the face patch lies on it). */
export const HEAD = { c: [0, 1.468, 0.004] as V3, r: [0.098, 0.122, 0.108] as V3, egg: 0.3 };
/** Shoulders, elbows, wrists of her right side (+x: she faces -z, so her right is +x, the viewer's left; L = mirrored). */
export const ARM = { shoulder: [0.165, 1.245, 0] as V3, elbow: [0.19, 1.0, 0.012] as V3, wrist: [0.195, 0.79, 0] as V3 };
export const LEG = { hip: [0.085, 0.8, 0] as V3, knee: [0.088, 0.44, 0] as V3, ankle: [0.088, 0.085, 0] as V3 };

function hairPivots(look: PartnerLookDef): { hair: V3; hair2: V3 } {
  switch (look.hair) {
    case 'pony': return { hair: [0, 1.548, 0.108], hair2: [0, 1.42, 0.178] };
    case 'bob': return { hair: [0, 1.5, 0.0], hair2: [0, 1.44, 0.04] };
    case 'braid': return { hair: [0.078, 1.405, 0.07], hair2: [0.135, 1.225, -0.1] };
  }
}

function boneDefs(look: PartnerLookDef): BoneDef[] {
  const hp = hairPivots(look);
  const L = (p: V3): V3 => [-p[0], p[1], p[2]];
  return [
    { name: 'root', parent: null, pivot: [0, 0, 0] },
    { name: 'hips', parent: 'root', pivot: [0, 0.84, 0] },
    { name: 'spine', parent: 'hips', pivot: [0, 0.93, 0] },
    { name: 'chest', parent: 'spine', pivot: [0, 1.1, 0] },
    { name: 'neck', parent: 'chest', pivot: [0, 1.28, 0] },
    { name: 'head', parent: 'neck', pivot: [0, 1.345, 0] },
    { name: 'hair', parent: 'head', pivot: hp.hair },
    { name: 'hair2', parent: 'hair', pivot: hp.hair2 },
    { name: 'scarf', parent: 'chest', pivot: [-0.052, 1.235, -0.112] },
    { name: 'scarf2', parent: 'scarf', pivot: [-0.056, 1.1, -0.128] },
    { name: 'scarfB', parent: 'chest', pivot: [0.06, 1.25, 0.105] },
    { name: 'aim', parent: 'chest', pivot: [0, 1.235, 0] },
    { name: 'armUL', parent: 'aim', pivot: L(ARM.shoulder) },
    { name: 'armLL', parent: 'armUL', pivot: L(ARM.elbow) },
    { name: 'handL', parent: 'armLL', pivot: L(ARM.wrist) },
    { name: 'armUR', parent: 'aim', pivot: ARM.shoulder },
    { name: 'armLR', parent: 'armUR', pivot: ARM.elbow },
    { name: 'handR', parent: 'armLR', pivot: ARM.wrist },
    { name: 'gun', parent: 'aim', pivot: [0.08, 1.215, -0.03] },
    { name: 'pistol', parent: 'aim', pivot: [0.02, 1.215, -0.42] },
    { name: 'bow', parent: 'handL', pivot: L(ARM.wrist) },
    { name: 'club', parent: 'handR', pivot: ARM.wrist },
    { name: 'legUL', parent: 'hips', pivot: L(LEG.hip) },
    { name: 'legLL', parent: 'legUL', pivot: L(LEG.knee) },
    { name: 'footL', parent: 'legLL', pivot: L(LEG.ankle) },
    { name: 'legUR', parent: 'hips', pivot: LEG.hip },
    { name: 'legLR', parent: 'legUR', pivot: LEG.knee },
    { name: 'footR', parent: 'legLR', pivot: LEG.ankle },
    { name: 'bag', parent: 'hips', pivot: [-0.205, 0.95, 0.0] },
    { name: 'hem', parent: 'hips', pivot: [0, 0.96, 0] },
  ];
}

interface SolidOpts {
  group?: Group;
  rx?: number;
  ry?: number;
  rz?: number;
}

/** The parts of her body, bone by bone, in three groups; build() merges them. */
class Builder {
  readonly defs: BoneDef[];
  private prims: Prim[] = [];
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

  geo(bone: BoneName, g: THREE.BufferGeometry, colour: number, group: Group = 0): this {
    this.prims.push({ geo: g, bone: this.index(bone), colour, group });
    return this;
  }

  private turned(g: THREE.BufferGeometry, o: SolidOpts): THREE.BufferGeometry {
    if (o.rz) g.rotateZ(o.rz);
    if (o.rx) g.rotateX(o.rx);
    if (o.ry) g.rotateY(o.ry);
    return g;
  }

  box(bone: BoneName, c: V3, s: V3, colour: number, o: SolidOpts = {}): this {
    const g = this.turned(new THREE.BoxGeometry(s[0], s[1], s[2]), o);
    g.translate(c[0], c[1], c[2]);
    return this.geo(bone, g, colour, o.group);
  }

  ball(bone: BoneName, c: V3, r: V3, colour: number, o: SolidOpts & { seg?: number; hseg?: number } = {}): this {
    const seg = o.seg ?? 8;
    const g = new THREE.SphereGeometry(1, seg, o.hseg ?? Math.max(3, Math.round(seg * 0.65)));
    g.scale(r[0], r[1], r[2]);
    this.turned(g, o);
    g.translate(c[0], c[1], c[2]);
    return this.geo(bone, g, colour, o.group);
  }

  /** A tapered cylinder from a (radius ra) to b (rb); `sz` flattens it front to back (a torso). */
  limb(bone: BoneName, a: V3, b: V3, ra: number, rb: number, colour: number, o: { group?: Group; seg?: number; sz?: number; open?: boolean; theta?: [number, number] } = {}): this {
    const va = new THREE.Vector3(a[0], a[1], a[2]);
    const vb = new THREE.Vector3(b[0], b[1], b[2]);
    const len = Math.max(1e-3, va.distanceTo(vb));
    const dir = vb.clone().sub(va).normalize();
    // A vertical part is not turned at all (its front, and the opening of an open one, stay at -z): a
    // downward one just puts a's radius on top.
    const upright = Math.abs(dir.y) > 0.999;
    const down = upright && dir.y < 0;
    const g = new THREE.CylinderGeometry(down ? ra : rb, down ? rb : ra, len, o.seg ?? 8, 1, o.open ?? false, o.theta?.[0] ?? 0, o.theta?.[1] ?? Math.PI * 2);
    if (o.sz) g.scale(1, 1, o.sz);
    if (!upright) g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    const mid = va.add(vb).multiplyScalar(0.5);
    g.translate(mid.x, mid.y, mid.z);
    return this.geo(bone, g, colour, o.group);
  }

  /** A flat strip from a to b, `w` wide and `d` thick (straps, scarf tails). */
  bar(bone: BoneName, a: V3, b: V3, w: number, d: number, colour: number, o: SolidOpts = {}): this {
    const va = new THREE.Vector3(a[0], a[1], a[2]);
    const vb = new THREE.Vector3(b[0], b[1], b[2]);
    const g = new THREE.BoxGeometry(w, Math.max(1e-3, va.distanceTo(vb)), d);
    if (o.ry) g.rotateY(o.ry);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize()));
    const mid = va.add(vb).multiplyScalar(0.5);
    g.translate(mid.x, mid.y, mid.z);
    return this.geo(bone, g, colour, o.group);
  }

  /** A ring (torus), lying flat unless turned. */
  ring(bone: BoneName, c: V3, R: number, r: number, colour: number, o: SolidOpts & { seg?: number; tube?: number; sz?: number } = {}): this {
    const g = new THREE.TorusGeometry(R, r, o.tube ?? 6, o.seg ?? 12);
    g.rotateX(Math.PI / 2);
    if (o.sz) g.scale(1, 1, o.sz);
    this.turned(g, o);
    g.translate(c[0], c[1], c[2]);
    return this.geo(bone, g, colour, o.group);
  }

  /**
   * Part of an ellipsoid: azimuth `phi` (degrees from her front, each side: 180 = all round; `back`
   * leaves out the front instead) and `theta` (degrees down from the top). `egg` narrows the lower
   * half (the chin), `flare` widens it (a bob's ends).
   */
  shell(bone: BoneName, c: V3, r: V3, colour: number, o: { group?: Group; seg?: number; hseg?: number; phi?: number; back?: boolean; theta: [number, number]; egg?: number; flare?: number }): this {
    const rad = Math.PI / 180;
    const half = (o.phi ?? 180) * rad;
    const start = o.back ? Math.PI * 1.5 + half : Math.PI * 1.5 - half;
    const length = o.back ? Math.PI * 2 - half * 2 : half * 2;
    const g = new THREE.SphereGeometry(1, o.seg ?? 12, o.hseg ?? 8, start, Math.min(Math.PI * 2, length), o.theta[0] * rad, (o.theta[1] - o.theta[0]) * rad);
    shapeHead(g, o.egg ?? 0, o.flare ?? 0);
    g.scale(r[0], r[1], r[2]);
    g.translate(c[0], c[1], c[2]);
    return this.geo(bone, g, colour, o.group);
  }

  /** Merge into one skinned mesh with the three groups (materials in that order). */
  build(materials: [THREE.Material, THREE.Material, THREE.Material]): PartnerRig {
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const uv: number[] = [];
    const skinI: number[] = [];
    const skinW: number[] = [];
    const colour = new THREE.Color();
    const counts = [0, 0, 0];
    for (const group of [0, 1, 2] as const) {
      for (const p of this.prims) {
        if (p.group !== group) continue;
        const flat = p.geo.index ? p.geo.toNonIndexed() : p.geo;
        const pa = flat.getAttribute('position');
        const na = flat.getAttribute('normal');
        const ua = flat.getAttribute('uv');
        colour.setHex(p.colour);
        for (let i = 0; i < pa.count; i++) {
          pos.push(pa.getX(i), pa.getY(i), pa.getZ(i));
          nor.push(na.getX(i), na.getY(i), na.getZ(i));
          col.push(colour.r, colour.g, colour.b);
          if (group === 1 && ua) uv.push(ua.getX(i), ua.getY(i));
          else uv.push(0.5, 0.5);
          skinI.push(p.bone, 0, 0, 0);
          skinW.push(1, 0, 0, 0);
        }
        counts[group]! += pa.count;
        if (flat !== p.geo) flat.dispose();
        p.geo.dispose();
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinI, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinW, 4));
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

/** Narrow the lower half of a unit sphere (a chin) and / or widen it (a bob's ends). */
function shapeHead(g: THREE.BufferGeometry, egg: number, flare: number): void {
  if (!egg && !flare) return;
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y >= 0) continue;
    const k = Math.pow(-y, 1.6);
    const sx = (1 - egg * k) * (1 + flare * -y);
    const sz = (1 - egg * 0.45 * k) * (1 + flare * -y);
    p.setX(i, p.getX(i) * sx);
    p.setZ(i, p.getZ(i) * sz);
  }
  g.computeVertexNormals();
}

/** Her built body: the mesh, its bones (rest positions, model-space pivots) and triangles per group. */
export interface PartnerRig {
  mesh: THREE.SkinnedMesh;
  bones: Record<BoneName, THREE.Bone>;
  rest: Record<BoneName, THREE.Vector3>;
  pivots: Record<BoneName, V3>;
  tris: { near: number; face: number; far: number };
}

/** A point on the head (model space) at azimuth `az` (degrees from her front, + towards -x, her left) and `th` down from the crown, `k` times its radius. */
function onHead(az: number, th: number, k: number): V3 {
  const a = (az * Math.PI) / 180;
  const t = (th * Math.PI) / 180;
  const y = Math.cos(t);
  // The same narrowing of the chin as the head's own shape.
  const s = y < 0 ? 1 - HEAD.egg * Math.pow(-y, 1.6) : 1;
  return [
    HEAD.c[0] - Math.sin(a) * Math.sin(t) * HEAD.r[0] * k * s,
    HEAD.c[1] + y * HEAD.r[1] * k,
    HEAD.c[2] - Math.cos(a) * Math.sin(t) * HEAD.r[2] * k * (y < 0 ? 1 - HEAD.egg * 0.45 * Math.pow(-y, 1.6) : 1),
  ];
}

const mirror = (p: V3): V3 => [-p[0], p[1], p[2]];

/** Everything she is made of, near (`far` false: detail, the face) or far (a few simple solids). */
function shape(b: Builder, look: PartnerLookDef, era: PartnerEraDef, far: boolean): void {
  const G: Group = far ? 2 : 0;
  const s = (n: number): number => (far ? Math.max(4, Math.round(n * 0.5)) : n);
  const P = PARTNER;
  const skin = P.skin;

  // --- head, neck, ears, and the face ---
  b.shell('head', HEAD.c, HEAD.r, skin, { group: G, seg: s(16), hseg: s(12), theta: [0, 180], egg: HEAD.egg });
  if (!far) {
    const F = FACE_PATCH;
    b.shell('head', HEAD.c, [HEAD.r[0] * 1.012, HEAD.r[1] * 1.012, HEAD.r[2] * 1.012], 0xffffff, { group: 1, seg: 14, hseg: 12, phi: F.az, theta: [F.t0, F.t1], egg: HEAD.egg });
    if (look.hair !== 'bob') for (const x of [-1, 1]) b.ball('head', [x * 0.093, 1.455, 0.016], [0.012, 0.027, 0.02], P.skinShade, { seg: 6 });
  }
  b.limb('neck', [0, 1.26, 0.005], [0, 1.375, 0.01], 0.042, 0.04, P.skinShade, { group: G, seg: s(8) });

  // --- hair ---
  const hair = look.hairColour;
  const hc = HEAD.c;
  const hr = (k: number): V3 => [HEAD.r[0] * k, HEAD.r[1] * k, HEAD.r[2] * k];
  if (look.hair === 'bob') {
    // A rounded bob: the crown, and a shell that falls to the jaw and turns out a little at the ends.
    b.shell('head', hc, hr(1.1), hair, { group: G, seg: s(16), hseg: s(6), theta: [0, 60] });
    b.shell('hair', [hc[0], hc[1] + 0.004, hc[2] + 0.004], hr(1.16), hair, { group: G, seg: s(16), hseg: s(8), back: true, phi: 50, theta: [40, 128], egg: 0.1, flare: 0.14 });
  } else {
    b.shell('head', hc, hr(1.08), hair, { group: G, seg: s(16), hseg: s(6), theta: [0, 58] });
    b.shell('head', hc, hr(1.07), hair, { group: G, seg: s(14), hseg: s(6), back: true, phi: 62, theta: [52, 114], egg: 0.12 });
  }
  // The fringe: soft locks across the forehead, parted at her right and swept to her left (+az), and
  // two by the face.
  if (!far) {
    const heavy = look.hair === 'bob';
    const locks = heavy ? [-52, -38, -24, -10, 4, 18, 32, 46] : [-50, -36, -22, -8, 6, 20, 34, 48];
    locks.forEach((az, i) => {
      const tip = (heavy ? 72 : 68) + (Math.abs(az) > 40 ? 5 : 0) + (i % 2 ? -4 : 0);
      b.limb('head', onHead(az - 4, 40, 1.07), onHead(az + 8, tip, 1.05), 0.03, 0.007, hair, { seg: 6 });
    });
    for (const x of [-1, 1]) {
      const az = x * (heavy ? 60 : 66);
      b.limb('head', onHead(az, 60, 1.07), onHead(az * 1.04, heavy ? 124 : 118, 1.06), 0.026, 0.009, hair, { seg: 5 });
    }
  }
  const hp = b.pivot('hair');
  const hp2 = b.pivot('hair2');
  if (look.hair === 'pony') {
    if (!far) b.ring('hair', hp, 0.028, 0.012, P.hairTie, { rx: 0.9, seg: 8, tube: 4 });
    b.limb('hair', [hp[0], hp[1] + 0.01, hp[2] - 0.008], hp2, 0.034, 0.05, hair, { group: G, seg: s(8) });
    b.ball('hair', [hp[0], (hp[1] + hp2[1]) / 2, (hp[2] + hp2[2]) / 2 + 0.006], [0.048, 0.07, 0.042], hair, { group: G, seg: s(8), rx: 0.4 });
    b.limb('hair2', hp2, [0, 1.27, 0.172], 0.05, 0.036, hair, { group: G, seg: s(8) });
    b.limb('hair2', [0, 1.27, 0.172], [0, 1.15, 0.152], 0.036, 0.004, hair, { group: G, seg: s(8) });
    if (!far) b.ball('hair2', [0, 1.33, 0.18], [0.044, 0.07, 0.038], look.hairShine, { seg: 7 });
  } else if (look.hair === 'braid') {
    // A thick braid from behind her right ear (+x is her right: she faces -z) over her shoulder to her chest.
    const path: V3[] = [hp, [0.108, 1.34, 0.03], [0.132, 1.29, -0.045], hp2, [0.13, 1.155, -0.122], [0.126, 1.085, -0.13], [0.123, 1.025, -0.132]];
    for (let i = 0; i < path.length - 1; i++) {
      if (far && i % 2) continue;
      const a = path[i]!, c = path[i + 1]!;
      const bone = i < 3 ? 'hair' : 'hair2';
      const mid: V3 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2];
      b.ball(bone, mid, far ? [0.04, 0.07, 0.036] : [0.034, 0.046, 0.03], i % 2 === 0 ? hair : look.hairShine, { group: G, seg: s(8), rz: i % 2 ? 0.45 : -0.45 });
    }
    b.ball('hair', hp, [0.04, 0.04, 0.036], hair, { group: G, seg: s(8) });
    if (!far) b.ring('hair2', [0.123, 0.998, -0.132], 0.02, 0.009, P.hairTie, { seg: 8, tube: 4 });
    b.limb('hair2', [0.123, 0.993, -0.132], [0.121, 0.93, -0.13], 0.024, 0.005, hair, { group: G, seg: s(6) });
  } else {
    // The bob swings as one; its ends are on hair2 (nothing hangs further).
    void hp2;
  }

  // --- the scarf: two thick loops round the neck, a knot in front, a tail down the front and one down the back ---
  const acc = look.accent;
  const accD = look.accentDark;
  const fat = far ? 1.25 : 1;
  b.ring('chest', [0, 1.29, -0.004], 0.072, 0.04 * fat, acc, { group: G, seg: s(14), tube: s(7), sz: 1.06 });
  b.ring('chest', [0.004, 1.245, -0.012], 0.086, 0.04 * fat, acc, { group: G, seg: s(14), tube: s(7), rx: 0.14, sz: 1.08 });
  b.ball('chest', [-0.046, 1.232, -0.112], [0.046, 0.042, 0.034], accD, { group: G, seg: s(8) });
  const sp = b.pivot('scarf');
  const sp2 = b.pivot('scarf2');
  b.bar('scarf', sp, sp2, 0.088 * fat, 0.026 * fat, acc, { group: G });
  b.bar('scarf2', sp2, [sp2[0] - 0.004, 0.97, sp2[2] - 0.006], 0.09 * fat, 0.026 * fat, acc, { group: G });
  const bp = b.pivot('scarfB');
  b.bar('scarfB', bp, [bp[0] + 0.01, 1.04, bp[2] + 0.03], 0.08 * fat, 0.024 * fat, acc, { group: G });
  if (!far) {
    // Knit stripes and the fringe at the ends.
    for (const y of [1.06, 1.18]) b.box(y > 1.1 ? 'scarf' : 'scarf2', [sp[0] - 0.002, y, (y > 1.1 ? sp[2] : sp2[2]) - 0.016], [0.09, 0.016, 0.006], accD);
    for (let i = 0; i < 4; i++) b.box('scarf2', [sp2[0] - 0.034 + i * 0.022, 0.952, sp2[2] - 0.006], [0.01, 0.04, 0.008], accD);
    for (let i = 0; i < 4; i++) b.box('scarfB', [bp[0] - 0.02 + i * 0.018, 1.025, bp[2] + 0.032], [0.009, 0.036, 0.008], accD);
  }

  // --- the coat: the body, shoulders, hood, the jumper in the opening, the skirt to mid-thigh ---
  const coat = era.coat;
  const dark = era.coatDark;
  b.limb('spine', [0, 0.9, 0], [0, 1.1, 0], 0.128, 0.122, coat, { group: G, seg: s(12), sz: 0.74 });
  b.limb('chest', [0, 1.09, 0], [0, 1.255, 0], 0.124, 0.15, coat, { group: G, seg: s(12), sz: 0.74 });
  b.ball('chest', [0, 1.232, 0.098], [0.11, 0.06, 0.05], dark, { group: G, seg: s(10), hseg: s(6) });
  if (!far) {
    b.box('chest', [0, 1.165, -0.108], [0.07, 0.16, 0.012], P.inner, { rx: -0.08 });
    b.box('spine', [0, 1.012, -0.1], [0.066, 0.16, 0.012], P.inner);
    for (const x of [-1, 1]) {
      b.box('chest', [x * 0.04, 1.16, -0.112], [0.012, 0.17, 0.012], dark, { rx: -0.08, rz: x * 0.06 });
      b.box('spine', [x * 0.038, 1.01, -0.104], [0.012, 0.17, 0.012], dark);
    }
  }
  // The skirt: open in front; the fishtail at the back of a mods coat.
  const gap = 0.36;
  b.limb('hem', [0, 0.985, 0.004], [0, 0.655, 0.01], 0.129, 0.178, coat, { group: G, seg: s(16), sz: 0.82, open: true, theta: [Math.PI + gap, Math.PI * 2 - gap * 2] });
  if (!far) {
    b.limb('hem', [0, 0.675, 0.01], [0, 0.648, 0.011], 0.172, 0.181, dark, { seg: 16, sz: 0.82, open: true, theta: [Math.PI + gap, Math.PI * 2 - gap * 2] });
    b.box('hem', [0, 0.625, 0.148], [0.1, 0.07, 0.016], coat, { rx: -0.25 });
    for (const x of [-1, 1]) b.box('hem', [x * 0.125, 0.835, -0.118], [0.075, 0.07, 0.016], dark, { ry: x * 0.5 });
  }
  if (era.belt) b.limb('spine', [0, 0.955, 0], [0, 0.99, 0], 0.131, 0.129, 0x3a2a1c, { group: G, seg: s(12), sz: 0.76, open: true });

  // --- arms: sleeves, cuffs, hands ---
  for (const side of [-1, 1]) {
    const m = (p: V3): V3 => (side < 0 ? mirror(p) : p);
    const U: BoneName = side < 0 ? 'armUL' : 'armUR';
    const Lw: BoneName = side < 0 ? 'armLL' : 'armLR';
    const H: BoneName = side < 0 ? 'handL' : 'handR';
    const S = m(ARM.shoulder), E = m(ARM.elbow), W = m(ARM.wrist);
    b.ball(U, [S[0] - side * 0.012, S[1] - 0.012, S[2]], [0.066, 0.062, 0.07], coat, { group: G, seg: s(10) });
    b.limb(U, S, E, 0.053, 0.046, coat, { group: G, seg: s(8) });
    b.ball(Lw, E, [0.047, 0.047, 0.047], coat, { group: G, seg: s(8) });
    b.limb(Lw, E, W, 0.046, 0.042, coat, { group: G, seg: s(8) });
    b.ball(H, [W[0], W[1] - 0.045, W[2] - 0.004], [0.03, 0.052, 0.023], skin, { group: G, seg: s(8) });
    if (!far) {
      b.limb(Lw, [W[0], W[1] + 0.04, W[2]], [W[0], W[1] - 0.004, W[2]], 0.047, 0.047, dark, { seg: 8 });
      b.ball(H, [W[0] - side * 0.024, W[1] - 0.03, W[2] - 0.016], [0.012, 0.024, 0.012], skin, { seg: 5 });
    }
  }
  if (era.armband) b.limb('armUL', [-0.172, 1.14, 0.004], [-0.176, 1.09, 0.006], 0.056, 0.054, acc, { group: G, seg: s(8), open: !far });
  // Patches on a worn coat: her right elbow, the skirt, her left shoulder and left knee.
  if (!far && era.patches > 0) b.box('armLR', [ARM.elbow[0] + 0.006, ARM.elbow[1] - 0.02, ARM.elbow[2] + 0.04], [0.05, 0.075, 0.012], era.patch[0]!);
  if (!far && era.patches > 1) b.box('hem', [-0.115, 0.73, -0.142], [0.07, 0.06, 0.014], era.patch[1]!, { ry: -0.45 });
  if (!far && era.patches > 2) b.box('armUL', [-0.19, 1.21, -0.02], [0.03, 0.06, 0.06], era.patch[2]!);

  // --- legs: trousers, knees, short boots ---
  b.ball('hips', [0, 0.84, 0.004], [0.128, 0.1, 0.098], era.trousers, { group: G, seg: s(10) });
  for (const side of [-1, 1]) {
    const m = (p: V3): V3 => (side < 0 ? mirror(p) : p);
    const U: BoneName = side < 0 ? 'legUL' : 'legUR';
    const Lw: BoneName = side < 0 ? 'legLL' : 'legLR';
    const F: BoneName = side < 0 ? 'footL' : 'footR';
    const Hp = m(LEG.hip), K = m(LEG.knee), A = m(LEG.ankle);
    b.limb(U, [Hp[0], Hp[1] + 0.02, Hp[2]], K, 0.072, 0.053, era.trousers, { group: G, seg: s(10) });
    b.ball(Lw, K, [0.053, 0.053, 0.053], era.trousers, { group: G, seg: s(8) });
    b.limb(Lw, K, [A[0], 0.2, A[2]], 0.052, 0.042, era.trousers, { group: G, seg: s(8) });
    // Short boots: the shaft to above the ankle, the foot, a darker sole.
    b.limb(Lw, [A[0], 0.215, A[2]], [A[0], 0.06, A[2]], 0.05, 0.052, era.boots, { group: G, seg: s(8) });
    b.box(F, [A[0], 0.045, A[2] - 0.035], [0.085, 0.085, 0.19], era.boots, { group: G });
    if (!far) {
      b.ball(F, [A[0], 0.04, A[2] - 0.12], [0.043, 0.038, 0.05], era.boots, { seg: 7 });
      b.box(F, [A[0], 0.008, A[2] - 0.04], [0.09, 0.016, 0.21], 0x2a2018);
      if (era.mud) b.box(Lw, [K[0], 0.36, K[2] - 0.044], [0.07, 0.11, 0.012], era.mud);
    }
  }
  if (!far && era.patches > 2) b.box('legLL', [-LEG.knee[0], LEG.knee[1] + 0.005, -0.05], [0.06, 0.07, 0.012], era.patch[2] ?? era.patch[0]!);

  // --- the bag on her left hip, its strap across the chest from her right shoulder ---
  b.box('bag', [-0.215, 0.82, 0.0], [0.07, 0.19, 0.24], era.bag, { group: G });
  if (!far) {
    b.box('bag', [-0.253, 0.862, 0.0], [0.01, 0.11, 0.245], era.bagDark);
    b.box('bag', [-0.258, 0.83, 0.0], [0.008, 0.03, 0.03], 0x9a8a60);
    b.bar('chest', [0.12, 1.268, -0.07], [-0.2, 0.96, -0.115], 0.034, 0.01, P.strap);
    b.bar('chest', [0.12, 1.268, 0.07], [-0.2, 0.96, 0.112], 0.034, 0.01, P.strap);
  }

  // --- what she holds: shown by the bone's scale (render/tactical/partner/pose.ts) ---
  const gp = b.pivot('gun');
  if (!far) {
    b.box('gun', [gp[0], gp[1] - 0.02, -0.12], [0.04, 0.09, 0.2], P.stock);
    b.box('gun', [gp[0], gp[1] + 0.008, -0.32], [0.045, 0.06, 0.2], P.gun);
    b.limb('gun', [gp[0], gp[1] + 0.02, -0.42], [gp[0], gp[1] + 0.02, -1.0], 0.012, 0.011, P.gun, { seg: 6 });
    b.limb('gun', [gp[0], gp[1] + 0.062, -0.25], [gp[0], gp[1] + 0.062, -0.41], 0.017, 0.017, P.gun, { seg: 6 });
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
    b.limb('bow', [w[0], gy, 0], [w[0], gy + 0.035, sz * 0.32], 0.018, 0.014, P.bow, { group: G, seg: s(6) });
    b.limb('bow', [w[0], gy + 0.035, sz * 0.32], [w[0], gy + 0.09, sz * 0.58], 0.014, 0.008, P.bow, { group: G, seg: s(6) });
  }
  if (!far) b.limb('bow', [w[0], gy + 0.09, -0.58], [w[0], gy + 0.09, 0.58], 0.003, 0.003, 0xd8d0b8, { seg: 3 });
  b.limb('club', [ARM.wrist[0], ARM.wrist[1] - 0.04, -0.01], [ARM.wrist[0] + 0.005, 0.2, -0.07], 0.02, 0.03, P.bow, { group: G, seg: s(6) });
}

/** Build her body in a look and an era: one skinned mesh, groups near / face / far. */
export function buildPartner(look: PartnerLookDef, era: PartnerEraDef, materials: [THREE.Material, THREE.Material, THREE.Material]): PartnerRig {
  const b = new Builder(boneDefs(look));
  shape(b, look, era, false);
  shape(b, look, era, true);
  return b.build(materials);
}
