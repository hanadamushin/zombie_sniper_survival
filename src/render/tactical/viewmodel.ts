// W1: the weapon in the player's hands, bottom right of the first-person view.
//
// Drawn in a pass of its own after the scene (Renderer.afterDraw): its own small scene and camera,
// depth cleared first, so the gun never sinks into a wall and does not change with the field of view
// setting (the camera's FOV is fixed here). Every weapon is one merged mesh with vertex colours
// (stock, metal, hands and sleeves) plus one moving part (bolt handle, pump, slide, arrow): two draw
// calls, and a third for the muzzle flash on the frames that have one. A few hundred triangles each.
//
// Motion, all read from GameState: walking / running bob, stance (prone rests the gun low and
// central on its bipod), the sim's sway and recoil offsets (aim.off), a kick on each shot that settles
// at the weapon's recoilReturn, the bolt / pump cycle (weapon.boltT), the reload (reloadT), the switch
// (loadout.switchT: the old weapon drops out, the new one comes up), and raising to the sight as
// scopeT grows — hidden once the scope picture takes over.

import * as THREE from 'three';
import type { GameState } from '../../core/types.ts';
import { RENDER } from '../../data/render.ts';
import { LOADOUT, WEAPON_IDS, WEAPONS, type WeaponDef } from '../../data/weapons.ts';
import { weaponOf } from '../../sim/tactical/weapon.ts';
import { skyColors, type SkyColors } from '../sky.ts';
import type { FrameInfo, RenderContext, SubRenderer } from '../index.ts';

const V = RENDER.viewmodel;

// --- geometry builder: boxes, cylinders and segments with a vertex colour, merged into one geometry ---

type P3 = readonly [number, number, number];
class Builder {
  private readonly parts: THREE.BufferGeometry[] = [];
  private add(g: THREE.BufferGeometry, color: number, m: THREE.Matrix4): this {
    const geo = g.index ? g.toNonIndexed() : g;
    geo.applyMatrix4(m);
    const n = geo.getAttribute('position').count;
    const c = new THREE.Color(color);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.deleteAttribute('uv');
    this.parts.push(geo);
    if (geo !== g) g.dispose();
    return this;
  }
  /** Box of size w (x) × h (y) × l (z) centred at p, optionally rotated about x (pitch) and z (roll). */
  box(w: number, h: number, l: number, p: P3, color: number, rx = 0, rz = 0): this {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)).setPosition(p[0], p[1], p[2]);
    return this.add(new THREE.BoxGeometry(w, h, l), color, m);
  }
  /** Cylinder along z (the bore axis), radius r, length l, centred at p. */
  cyl(r: number, l: number, p: P3, color: number, sides = 8, r2 = r): this {
    const m = new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(p[0], p[1], p[2]);
    return this.add(new THREE.CylinderGeometry(r2, r, l, sides, 1), color, m);
  }
  /** A square bar of width w from a to b (arms, limbs, strings). */
  seg(a: P3, b: P3, w: number, color: number, h = w): this {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const len = va.distanceTo(vb);
    const mid = va.clone().add(vb).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), vb.clone().sub(va).normalize());
    const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
    return this.add(new THREE.BoxGeometry(w, h, len), color, m);
  }
  build(): THREE.BufferGeometry {
    const total = this.parts.reduce((n, g) => n + g.getAttribute('position').count, 0);
    const pos = new Float32Array(total * 3);
    const nor = new Float32Array(total * 3);
    const col = new Float32Array(total * 3);
    let o = 0;
    for (const g of this.parts) {
      pos.set(g.getAttribute('position').array as Float32Array, o * 3);
      nor.set(g.getAttribute('normal').array as Float32Array, o * 3);
      col.set(g.getAttribute('color').array as Float32Array, o * 3);
      o += g.getAttribute('position').count;
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  }
}

const C = V.colors;

/** Right hand on the grip and the right forearm running out of the bottom right of the picture. */
function rightArm(b: Builder, grip: P3): void {
  b.box(0.05, 0.085, 0.08, [grip[0], grip[1] - 0.02, grip[2] + 0.01], C.skin, 0.25);
  b.seg([grip[0] + 0.005, grip[1] - 0.05, grip[2] + 0.05], [grip[0] + 0.2, grip[1] - 0.34, grip[2] + 0.6], 0.08, C.sleeve);
}
/** Left hand under the forend and the left forearm coming in from the bottom left. */
function leftArm(b: Builder, at: P3, from: P3 = [-0.22, -0.4, 0.45]): void {
  b.box(0.06, 0.05, 0.1, [at[0], at[1] - 0.035, at[2]], C.skin);
  b.seg([at[0] - 0.01, at[1] - 0.05, at[2] + 0.03], [at[0] + from[0], at[1] + from[1], at[2] + from[2] + 0.25], 0.08, C.sleeve);
}
/** A telescopic sight along the bore, `y` above it. */
function scope(b: Builder, y: number, z: number, len: number, r: number, color: number): void {
  b.cyl(r, len, [0, y, z], color, 10);
  b.cyl(r * 1.45, 0.07, [0, y, z - len / 2 - 0.02], color, 10, r);
  b.cyl(r * 1.25, 0.06, [0, y, z + len / 2 + 0.01], color, 10, r);
  b.box(r * 1.1, r * 1.1, r * 1.1, [0, y + r, z - 0.02], color); // turret
  b.box(0.02, y - 0.02, 0.025, [0, y / 2, z - len / 4], C.metal);
  b.box(0.02, y - 0.02, 0.025, [0, y / 2, z + len / 4], C.metal);
}

interface Model {
  body: THREE.BufferGeometry;
  /** The moving part, built around its own origin, and where that origin sits on the gun. */
  action: THREE.BufferGeometry;
  actionAt: P3;
  /** What the action does on boltT: 'bolt' turns up and slides back, 'pump' slides back, 'slide' snaps back on each shot, 'arrow' is drawn on the string. */
  motion: 'bolt' | 'pump' | 'slide' | 'arrow';
  muzzle: P3;
  /** Rest position of the grip in the view camera, and the extra roll. */
  pose: P3;
  roll: number;
}

function buildModel(id: string): Model {
  const b = new Builder();
  const a = new Builder();
  switch (id) {
    case 'sniper': {
      // Bolt-action sniper rifle: olive synthetic stock, heavy barrel, large scope, folded bipod.
      b.box(0.05, 0.11, 0.32, [0, -0.035, 0.2], C.olive).box(0.04, 0.05, 0.06, [0, 0.02, 0.33], C.olive);
      b.box(0.03, 0.08, 0.05, [0, -0.06, 0.02], C.olive, 0.35);
      b.box(0.046, 0.05, 0.26, [0, 0.02, -0.08], C.black);
      b.box(0.055, 0.055, 0.4, [0, 0.0, -0.4], C.olive);
      b.cyl(0.014, 0.55, [0, 0.025, -0.82], C.metal).cyl(0.019, 0.06, [0, 0.025, -1.1], C.black);
      b.box(0.012, 0.012, 0.18, [0.02, -0.04, -0.5], C.black).box(0.012, 0.012, 0.18, [-0.02, -0.04, -0.5], C.black);
      scope(b, 0.1, -0.1, 0.4, 0.024, C.black);
      a.seg([0, 0, 0], [0.055, -0.03, 0], 0.012, C.metal).box(0.022, 0.022, 0.022, [0.06, -0.035, 0], C.black);
      rightArm(b, [0, -0.05, 0.03]);
      leftArm(b, [0, 0.0, -0.42]);
      return { body: b.build(), action: a.build(), actionAt: [0.025, 0.03, 0.02], motion: 'bolt', muzzle: [0, 0.025, -1.13], pose: [0.17, -0.2, -0.52], roll: 0 };
    }
    case 'marksman': {
      // Semi-automatic marksman rifle: black, pistol grip, box magazine, railed handguard.
      b.box(0.045, 0.07, 0.26, [0, 0.0, 0.25], C.black).box(0.04, 0.1, 0.05, [0, -0.01, 0.38], C.black);
      b.box(0.03, 0.09, 0.045, [0, -0.07, 0.03], C.black, 0.3);
      b.box(0.05, 0.065, 0.24, [0, 0.02, -0.06], C.dark);
      b.box(0.035, 0.13, 0.08, [0, -0.08, -0.08], C.black, -0.15);
      b.box(0.055, 0.06, 0.32, [0, 0.025, -0.36], C.dark);
      b.cyl(0.011, 0.3, [0, 0.025, -0.66], C.metal).cyl(0.016, 0.06, [0, 0.025, -0.83], C.black);
      scope(b, 0.095, -0.08, 0.28, 0.02, C.black);
      a.box(0.03, 0.012, 0.03, [0, 0, 0], C.metal);
      rightArm(b, [0, -0.06, 0.03]);
      leftArm(b, [0, 0.0, -0.36]);
      return { body: b.build(), action: a.build(), actionAt: [0, 0.06, 0.08], motion: 'slide', muzzle: [0, 0.025, -0.87], pose: [0.17, -0.19, -0.48], roll: 0 };
    }
    case 'antimat': {
      // Anti-materiel rifle: long heavy barrel with a muzzle brake, big scope, deployed bipod.
      b.box(0.055, 0.12, 0.3, [0, -0.03, 0.26], C.dark).box(0.05, 0.05, 0.08, [0, 0.03, 0.38], C.black);
      b.box(0.035, 0.1, 0.05, [0, -0.07, 0.03], C.black, 0.3);
      b.box(0.07, 0.08, 0.42, [0, 0.02, -0.12], C.dark);
      b.box(0.045, 0.16, 0.09, [0, -0.09, -0.12], C.black);
      b.cyl(0.022, 0.8, [0, 0.03, -0.72], C.metal).box(0.07, 0.05, 0.1, [0, 0.03, -1.15], C.black);
      b.seg([0.0, 0.0, -0.55], [0.09, -0.24, -0.62], 0.018, C.black).seg([0.0, 0.0, -0.55], [-0.09, -0.24, -0.62], 0.018, C.black);
      scope(b, 0.13, -0.12, 0.42, 0.03, C.black);
      a.box(0.03, 0.03, 0.08, [0, 0, 0], C.metal);
      rightArm(b, [0, -0.06, 0.03]);
      leftArm(b, [0, -0.02, 0.3], [-0.3, -0.35, 0.1]); // the left hand holds the stock (the bipod carries the front)
      return { body: b.build(), action: a.build(), actionAt: [0.05, 0.04, -0.05], motion: 'slide', muzzle: [0, 0.03, -1.2], pose: [0.18, -0.21, -0.55], roll: 0 };
    }
    case 'carbine': {
      // Suppressed carbine: short, black, red-dot sight, curved magazine, long suppressor.
      b.box(0.04, 0.06, 0.2, [0, 0.0, 0.22], C.black).box(0.036, 0.09, 0.04, [0, -0.01, 0.32], C.black);
      b.box(0.03, 0.09, 0.045, [0, -0.07, 0.03], C.black, 0.3);
      b.box(0.048, 0.06, 0.22, [0, 0.02, -0.06], C.dark);
      b.box(0.032, 0.12, 0.06, [0, -0.08, -0.08], C.black, -0.3);
      b.box(0.05, 0.055, 0.22, [0, 0.025, -0.3], C.dark);
      b.cyl(0.022, 0.22, [0, 0.025, -0.52], C.black, 10);
      b.box(0.035, 0.04, 0.06, [0, 0.075, -0.06], C.black).cyl(0.016, 0.035, [0, 0.085, -0.06], C.black, 10);
      a.box(0.02, 0.012, 0.03, [0, 0, 0], C.metal);
      rightArm(b, [0, -0.06, 0.03]);
      leftArm(b, [0, 0.0, -0.3]);
      return { body: b.build(), action: a.build(), actionAt: [0, 0.055, 0.08], motion: 'slide', muzzle: [0, 0.025, -0.64], pose: [0.16, -0.18, -0.42], roll: 0 };
    }
    case 'shotgun': {
      // Pump shotgun: wooden stock and pump, barrel over the magazine tube, brass bead.
      b.box(0.045, 0.1, 0.32, [0, -0.04, 0.22], C.wood);
      b.box(0.045, 0.06, 0.22, [0, 0.01, -0.06], C.metal);
      b.cyl(0.014, 0.55, [0, 0.03, -0.45], C.metal).cyl(0.012, 0.42, [0, -0.0, -0.38], C.dark);
      b.box(0.012, 0.012, 0.012, [0, 0.048, -0.71], C.brass);
      a.cyl(0.022, 0.18, [0, 0, 0], C.wood, 8);
      rightArm(b, [0, -0.05, 0.04]);
      // The left hand rides the pump: part of the action.
      a.box(0.06, 0.05, 0.1, [0, -0.04, 0], C.skin).seg([-0.01, -0.06, 0.03], [-0.24, -0.45, 0.6], 0.08, C.sleeve);
      return { body: b.build(), action: a.build(), actionAt: [0, -0.002, -0.38], motion: 'pump', muzzle: [0, 0.03, -0.73], pose: [0.16, -0.19, -0.46], roll: 0 };
    }
    case 'pistol': {
      // Pistol in both hands: frame and grip, the slide moves.
      b.box(0.03, 0.03, 0.17, [0, 0.0, -0.06], C.dark);
      b.box(0.03, 0.11, 0.05, [0, -0.06, 0.0], C.black, 0.25);
      b.box(0.012, 0.02, 0.035, [0, -0.025, -0.03], C.black);
      a.box(0.032, 0.035, 0.19, [0, 0, 0], C.metal).box(0.006, 0.01, 0.006, [0, 0.022, -0.09], C.black);
      b.box(0.055, 0.08, 0.07, [0, -0.07, 0.03], C.skin, 0.25);
      b.box(0.05, 0.07, 0.06, [-0.025, -0.08, 0.0], C.skin, 0.25);
      b.seg([0.02, -0.11, 0.06], [0.14, -0.34, 0.5], 0.075, C.sleeve).seg([-0.03, -0.11, 0.05], [-0.2, -0.35, 0.5], 0.075, C.sleeve);
      return { body: b.build(), action: a.build(), actionAt: [0, 0.03, -0.07], motion: 'slide', muzzle: [0, 0.03, -0.17], pose: [0.11, -0.11, -0.42], roll: 0 };
    }
    case 'bow': {
      // Recurve bow held upright in the left hand; the arrow sits on the rest and is drawn back.
      b.box(0.03, 0.2, 0.04, [0, 0, 0], C.wood);
      b.seg([0, 0.1, 0], [0, 0.32, 0.04], 0.022, C.wood, 0.012).seg([0, 0.32, 0.04], [0, 0.45, -0.02], 0.018, C.wood, 0.01);
      b.seg([0, -0.1, 0], [0, -0.32, 0.04], 0.022, C.wood, 0.012).seg([0, -0.32, 0.04], [0, -0.45, -0.02], 0.018, C.wood, 0.01);
      b.seg([0, 0.45, -0.02], [0, 0.0, 0.08], 0.003, C.string).seg([0, -0.45, -0.02], [0, 0.0, 0.08], 0.003, C.string);
      b.box(0.05, 0.08, 0.06, [-0.005, -0.03, 0.01], C.skin);
      b.seg([-0.01, -0.06, 0.03], [-0.2, -0.5, 0.7], 0.08, C.sleeve);
      a.box(0.006, 0.006, 0.62, [0, 0, 0], C.wood).box(0.012, 0.012, 0.04, [0, 0, -0.32], C.metal).box(0.002, 0.02, 0.05, [0, 0.008, 0.27], C.fletch);
      return { body: b.build(), action: a.build(), actionAt: [0.02, 0.0, -0.22], motion: 'arrow', muzzle: [0.02, 0, -0.55], pose: [-0.22, -0.1, -0.95], roll: -0.3 };
    }
    default: {
      // Hunting bolt rifle: wooden stock, blued barrel and scope.
      b.box(0.045, 0.1, 0.33, [0, -0.035, 0.2], C.wood).box(0.04, 0.05, 0.06, [0, 0.015, 0.33], C.wood);
      b.box(0.03, 0.075, 0.05, [0, -0.06, 0.02], C.wood, 0.35);
      b.box(0.042, 0.045, 0.24, [0, 0.02, -0.08], C.metal);
      b.box(0.05, 0.05, 0.36, [0, -0.002, -0.38], C.wood);
      b.cyl(0.011, 0.45, [0, 0.025, -0.72], C.metal);
      scope(b, 0.09, -0.1, 0.32, 0.019, C.dark);
      a.seg([0, 0, 0], [0.05, -0.03, 0], 0.011, C.metal).box(0.02, 0.02, 0.02, [0.055, -0.035, 0], C.metal);
      rightArm(b, [0, -0.05, 0.03]);
      leftArm(b, [0, -0.005, -0.38]);
      return { body: b.build(), action: a.build(), actionAt: [0.022, 0.03, 0.02], motion: 'bolt', muzzle: [0, 0.025, -0.95], pose: [0.16, -0.19, -0.48], roll: 0 };
    }
  }
}

/** Muzzle flash: two crossed quads and a ring of spikes, additive. */
function flashGeometry(): THREE.BufferGeometry {
  const v: number[] = [];
  const quad = (ax: P3, bx: P3): void => {
    const [a0, a1, a2] = ax;
    const [b0, b1, b2] = bx;
    v.push(-a0 - b0, -a1 - b1, -a2 - b2, a0 - b0, a1 - b1, a2 - b2, a0 + b0, a1 + b1, a2 + b2);
    v.push(-a0 - b0, -a1 - b1, -a2 - b2, a0 + b0, a1 + b1, a2 + b2, -a0 + b0, -a1 + b1, -a2 + b2);
  };
  quad([0.04, 0, 0], [0, 0, 0.09]);
  quad([0, 0.04, 0], [0, 0, 0.09]);
  for (let i = 0; i < 6; i++) {
    const t = (i / 6) * Math.PI * 2;
    const c = Math.cos(t), s = Math.sin(t);
    v.push(0, 0, 0, c * 0.07 - s * 0.01, s * 0.07 + c * 0.01, -0.01, c * 0.07 + s * 0.01, s * 0.07 - c * 0.01, -0.01);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  return g;
}

const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Action travel for a cycle fraction f (0..1): [lift (rad), back (m)]. */
function cycle(motion: Model['motion'], f: number): [number, number] {
  if (motion === 'bolt') {
    if (f < 0.2) return [smooth(f / 0.2) * 1.2, 0];
    if (f < 0.5) return [1.2, smooth((f - 0.2) / 0.3) * 0.08];
    if (f < 0.8) return [1.2, (1 - smooth((f - 0.5) / 0.3)) * 0.08];
    return [(1 - smooth((f - 0.8) / 0.2)) * 1.2, 0];
  }
  if (motion === 'pump') return [0, Math.sin(Math.PI * Math.min(1, f * 1.1)) * 0.1];
  return [0, 0];
}

export interface ViewmodelRenderer extends SubRenderer {
  /** Draws the gun over the finished scene (Renderer.draw calls it after the main pass). */
  afterDraw(renderer: THREE.WebGLRenderer): void;
}

export function createViewmodelRenderer(): ViewmodelRenderer {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(V.fov, 1, 0.01, 5);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x404040, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.position.set(0.4, 1, 0.3);
  scene.add(hemi, sun);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const flashMat = new THREE.MeshBasicMaterial({ color: V.flash, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const rig = new THREE.Group(); // pose, bob, kick
  scene.add(rig);
  const models = new Map<string, { model: Model; group: THREE.Group; action: THREE.Mesh; flash: THREE.Mesh }>();
  for (const id of WEAPON_IDS) {
    const model = buildModel(id);
    const group = new THREE.Group();
    const body = new THREE.Mesh(model.body, material);
    const action = new THREE.Mesh(model.action, material);
    action.position.set(...model.actionAt);
    const flash = new THREE.Mesh(flashGeometry(), flashMat);
    flash.position.set(...model.muzzle);
    flash.visible = false;
    group.add(body, action, flash);
    group.visible = false;
    for (const m of [body, action, flash]) m.frustumCulled = false;
    rig.add(group);
    models.set(id, { model, group, action, flash });
  }
  const colors: SkyColors = { sky: new THREE.Color(), fog: new THREE.Color(), ground: new THREE.Color(), sun: new THREE.Color(), light: 1 };
  let visible = false;
  let shown: string | null = null;
  let phase = 0;
  let kick = 0;
  let kickV = 0;
  let flashT = 0;
  let slide = 0;
  let lastYaw = 0;
  let lastPitch = 0;
  const lag = new THREE.Vector2();
  let gunNoise = 0;

  return {
    id: 'viewmodel',
    init(ctx: RenderContext) {
      ctx.events.on('shotFired', (e) => {
        const def = WEAPONS[e.weapon];
        if (!def) return;
        // Bigger guns kick harder; prone on a bipod soaks up most of it (data/weapons.ts recoilStance).
        kickV += V.kick * (def.recoilMil / 12);
        flashT = def.noise >= V.flashNoise ? V.flashSeconds : 0;
        slide = 1;
        gunNoise = def.noise;
      });
    },
    resize(width, height) {
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
    },
    update(state: GameState, frame: FrameInfo) {
      const p = state.player;
      const dt = Math.min(0.1, Math.max(0, frame.realDt));
      const scopeT = p.aim.scopeT;
      visible = state.mode === 'tactical' && !state.world.travel && p.aim.deadT <= 0 && scopeT < V.hideAt;
      const id = p.weapon.id;
      if (shown !== id) {
        for (const [k, m] of models) m.group.visible = k === id;
        shown = id;
      }
      if (!visible) return;
      const entry = models.get(id) ?? models.get('rifle')!;
      const { model, action, flash } = entry;
      const def: WeaponDef = weaponOf(state);

      // light: follow the time of day (never pitch black: the hands stay readable at night)
      skyColors(state.time.minute / 60, colors);
      hemi.color.copy(colors.sky).lerp(new THREE.Color(0xffffff), 0.5);
      hemi.groundColor.copy(colors.ground);
      hemi.intensity = V.ambientNight + (V.ambientDay - V.ambientNight) * colors.light;
      sun.color.copy(colors.sun);
      sun.intensity = V.sunNight + (V.sunDay - V.sunNight) * colors.light;

      // walking / running bob
      const speed = Math.hypot(p.vel[0], p.vel[2]);
      const prone = p.stance === 'prone';
      phase += dt * speed * (prone ? V.bobFreqProne : V.bobFreq);
      const amp = Math.min(1.6, speed / 3.5) * (prone ? 0.4 : 1) * (1 - scopeT);
      const bobX = Math.sin(phase) * V.bobAmp * amp;
      const bobY = -Math.abs(Math.cos(phase)) * V.bobAmp * amp;

      // shot kick: a damped spring, stiffer for guns that return quickly
      // (in small steps: a slow frame's dt would make the stiff spring blow up and throw the gun off screen)
      const k = V.kickStiff * def.recoilReturn * def.recoilReturn;
      const c = V.kickDamp * Math.sqrt(k);
      kickV = Math.max(-V.kick * 3, Math.min(V.kick * 3, kickV));
      for (let left = dt; left > 1e-6; left -= V.kickStep) {
        const h = Math.min(V.kickStep, left);
        kickV += (-k * kick - c * kickV) * h;
        kick += kickV * h;
      }
      if (!Number.isFinite(kick) || !Number.isFinite(kickV)) kick = kickV = 0;
      const kickNow = kick * (def.recoilStance[p.stance] ?? 1);
      flashT = Math.max(0, flashT - dt);
      slide = Math.max(0, slide - dt * 9);

      // view turning: the gun lags a little behind the eye
      let dyaw = p.yaw - lastYaw;
      dyaw -= Math.round(dyaw / (Math.PI * 2)) * Math.PI * 2;
      const dpitch = p.pitch - lastPitch;
      lastYaw = p.yaw;
      lastPitch = p.pitch;
      const r = Math.min(1, dt * 10);
      lag.x += (Math.max(-V.lagMax, Math.min(V.lagMax, dyaw * V.lag)) - lag.x) * r;
      lag.y += (Math.max(-V.lagMax, Math.min(V.lagMax, dpitch * V.lag)) - lag.y) * r;

      // switching: the old weapon drops out of the picture, the new one rises
      const L = p.loadout;
      let drop = 0;
      if (L.switchT > 0) {
        if (L.next !== null) drop = 1 - smooth((L.switchT - (WEAPONS[L.slots[L.next]?.id ?? id]?.drawTime ?? 1)) / LOADOUT.holster);
        else drop = smooth(L.switchT / Math.max(0.1, def.drawTime));
      }
      // reload: tilt and dip; bolt / pump cycle; knife: the gun swings aside
      const reload = p.weapon.reloadT > 0 ? Math.sin(Math.PI * Math.min(1, 1 - p.weapon.reloadT / Math.max(0.1, def.reloadTime))) : 0;
      const boltF = p.weapon.boltT > 0 ? 1 - p.weapon.boltT / Math.max(0.05, def.boltTime) : 0;
      const knife = p.aim.knifeT > 0 ? Math.sin(Math.PI * Math.min(1, p.aim.knifeT / V.knifeSeconds)) : 0;

      // stance and raise to the sight
      const ads = smooth(scopeT / V.hideAt);
      const [px, py, pz] = model.pose;
      const st = prone ? V.prone : p.stance === 'crouch' ? V.crouch : [0, 0, 0];
      rig.position.set(
        (px + st[0]) * (1 - ads) + bobX + lag.x * 0.4 - knife * 0.12,
        (py + st[1]) * (1 - ads) + ads * V.adsY + bobY - drop * 0.35 - reload * 0.06 - lag.y * 0.3,
        pz + st[2] + kickNow * V.kickBack - ads * 0.04,
      );
      rig.rotation.set(
        kickNow * V.kickRise - drop * 0.9 - reload * 0.25 + p.aim.off[1] * V.swayGain - lag.y,
        lag.x + p.aim.off[0] * V.swayGain * 0.5 + knife * 0.6,
        model.roll * (1 - ads) + reload * 0.5 - lag.x * 0.5,
        'YXZ',
      );

      // the moving part
      action.position.set(...model.actionAt);
      action.rotation.set(0, 0, 0);
      if (model.motion === 'bolt' || model.motion === 'pump') {
        const [lift, back] = cycle(model.motion, boltF);
        action.rotation.z = lift;
        action.position.z += back;
      } else if (model.motion === 'slide') {
        action.position.z += slide * (def.cls === 'pistol' ? 0.035 : 0.05);
      } else {
        // bow: no arrow while nocking (reload); drawn back as the bow comes up
        action.visible = p.weapon.mag > 0;
        action.position.z += ads * 0.12;
      }
      flash.visible = flashT > 0 && gunNoise >= V.flashNoise;
      flash.rotation.z = phase * 7;
    },
    afterDraw(renderer: THREE.WebGLRenderer) {
      if (!visible) return;
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(scene, camera);
      renderer.autoClear = auto;
    },
    dispose() {
      for (const m of models.values()) {
        m.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      }
      material.dispose();
      flashMat.dispose();
    },
  };
}

