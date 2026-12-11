// B7: 福岡 — 博多の大山笠: a festival float on four long poles — a black-lacquered platform with red and
// gold trim, over it a tiered decoration of painted waves and rocks, pines, a faceless figure in
// gilded armour at the front and red and gold banners at the top — carried by a single fused mass of
// bearers in indigo coats, white headbands and loincloths: a front rank, two flanks and two knots at
// the back, between which, under the back of the platform, glows the knot where they grow into the
// poles (the weak point). Pose 1 (data/bosses/yamakasa.ts YAMAKASA_HEAVE): the float heaved up, its
// front lifted. Bones: float (platform, poles, decoration), the front rank, the flanks, the back.

import { YAMAKASA_HEAVE } from '../../../data/bosses/yamakasa.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const LACQUER = 0x1a1412;
const RED = 0x8e1c1a;
const GOLD = 0xc8a04a;
const WOOD = 0x8a6a42;
const WAVE = 0x2c4a86;
const FOAM = 0xe6e6e0;
const ROCK = 0x5a5650;
const PINE = 0x2c5a30;
const COAT = 0x243656;
const SKIN = 0x9a8270;
const WHITE = 0xe8e4da;
const FLESH = 0x6e5a4e;
const KNOT = 0xffb060;

/** A bearer: a body in a coat, bare legs, a head with a white band (about 60 triangles). */
function bearer(r: RigBuilder, bone: string, x: number, z: number, lean: number): void {
  r.limb(bone, [x, 0.9, z], [x, 2.0, z + lean], 0.36, 0.42, COAT, { seg: 4 });
  r.limb(bone, [x, 0.05, z], [x, 0.95, z], 0.2, 0.26, SKIN, { seg: 4 });
  r.ball(bone, [x, 2.35, z + lean * 1.2], [0.27, 0.3, 0.27], SKIN, { seg: 4 });
  r.box(bone, [x, 2.45, z + lean * 1.2], [0.56, 0.1, 0.56], WHITE);
}

function build(r: RigBuilder): void {
  r.bone('float', null, YAMAKASA_HEAVE.pivot);
  r.bone('front', null, [0, 1.0, -3.3]);
  r.bone('flankL', null, [-3.1, 1.0, 0]);
  r.bone('flankR', null, [3.1, 1.0, 0]);
  r.bone('back', null, [0, 1.0, 3.3]);
  // The poles (two long ones each side), their ends wrapped in white.
  for (const x of [-2.6, -1.0, 1.0, 2.6]) {
    r.limb('float', [x, 2.45, -5.6], [x, 2.45, 5.4], 0.17, 0.17, WOOD, { seg: 4 });
    r.box('float', [x, 2.45, -5.3], [0.42, 0.42, 0.5], WHITE);
  }
  // The platform: black lacquer, red trim, gold corners.
  r.box('float', [0, 3.0, 0], [5.0, 0.55, 7.4], LACQUER);
  r.box('float', [0, 3.35, 0], [4.6, 0.2, 7.0], RED);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) r.box('float', [sx * 2.4, 3.15, sz * 3.6], [0.35, 0.5, 0.35], GOLD);
  // The decoration: a red box with gold edges, then rocks and waves, pines, the figure, banners.
  r.box('float', [0, 4.1, 0.2], [4.0, 1.1, 5.4], RED);
  r.box('float', [0, 4.7, 0.2], [4.2, 0.12, 5.6], GOLD);
  for (const [x, y, z, s] of [[-1.2, 5.4, 1.2, 1.1], [1.3, 5.5, 0.8, 1.0], [0, 6.6, 1.4, 1.2]] as const) {
    r.ball('float', [x, y, z], [s, s * 0.8, s], ROCK, { seg: 6 });
  }
  for (const [x, y, z] of [[-1.5, 5.1, -1.1], [1.5, 5.1, -0.9], [0, 5.3, -1.3]] as const) {
    r.ball('float', [x, y, z], [0.8, 0.45, 0.6], WAVE, { seg: 6 });
    r.ball('float', [x, y + 0.35, z - 0.25], [0.55, 0.18, 0.3], FOAM, { seg: 5 });
  }
  for (const [x, z, h] of [[-1.7, 1.8, 2.6], [1.5, 2.4, 3.0]] as const) {
    r.limb('float', [x, 5.2, z], [x, 5.2 + h * 0.5, z], 0.1, 0.08, WOOD, { seg: 4 });
    r.cone('float', [x, 5.2 + h * 0.35, z], [x, 5.4 + h, z], 0.75, PINE, { seg: 6 });
  }
  // The figure: a faceless head under a helmet, a gilded breastplate, a raised arm.
  r.limb('float', [0, 5.8, -1.9], [0, 7.4, -1.9], 0.55, 0.65, RED, { seg: 6 });
  r.ball('float', [0, 6.9, -2.3], [0.7, 0.75, 0.3], GOLD, { seg: 6 });
  r.ball('float', [0, 8.0, -1.9], [0.45, 0.5, 0.45], SKIN, { seg: 6 });
  r.ball('float', [0, 8.35, -1.9], [0.62, 0.3, 0.62], LACQUER, { seg: 6 });
  r.cone('float', [0, 8.55, -2.1], [0, 9.3, -2.6], 0.12, GOLD, { seg: 4 });
  r.limb('float', [0.6, 7.2, -1.9], [1.3, 8.6, -2.2], 0.17, 0.14, RED, { seg: 4 });
  r.limb('float', [1.3, 8.6, -2.2], [1.6, 9.8, -2.2], 0.05, 0.05, WOOD, { seg: 4 });
  // Banners at the top: red and gold.
  for (const [x, z, c] of [[-0.8, 0.6, RED], [0.8, 0.8, GOLD], [0, 1.8, RED]] as const) {
    r.limb('float', [x, 7.5, z], [x, 10.3, z], 0.05, 0.05, WOOD, { seg: 4 });
    r.box('float', [x + 0.35, 9.6, z], [0.7, 1.3, 0.06], c);
  }
  // The bearers, fused: a mass of flesh along each rank, bodies standing out of it.
  r.limb('front', [-3.0, 1.2, -3.3], [3.0, 1.2, -3.3], 0.75, 0.75, FLESH, { seg: 6 });
  for (let i = 0; i < 5; i++) bearer(r, 'front', -2.4 + i * 1.2, -3.5 - (i % 2) * 0.35, -0.25);
  for (const [bone, x] of [['flankL', -3.1], ['flankR', 3.1]] as const) {
    r.limb(bone, [x, 1.2, -2.5], [x, 1.2, 2.5], 0.7, 0.7, FLESH, { seg: 6 });
    for (let i = 0; i < 3; i++) bearer(r, bone, x + Math.sign(x) * (i % 2) * 0.3, -1.7 + i * 1.7, -0.2);
  }
  for (const x of [-2.3, 2.3]) {
    r.ball('back', [x, 1.2, 3.3], [0.95, 1.0, 0.9], FLESH, { seg: 6 });
    bearer(r, 'back', x, 3.5, -0.2);
  }
  // The knot under the back of the platform: limbs grown together into the poles, glowing within.
  for (const [x0, x1] of [[-1.9, -0.4], [1.9, 0.4]] as const) {
    r.limb('back', [x0, 1.0, 3.3], [x1, 2.3, 3.55], 0.22, 0.16, FLESH, { seg: 4 });
  }
  r.ball('back', [0, 2.1, 3.65], [0.6, 0.55, 0.5], KNOT, { glow: true, seg: 7 });
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 3.2);
  const g = Math.min(1.5, gaitAmount(b, 2.4));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  let heave = YAMAKASA_HEAVE.angle * b.pose;
  let lift = 0;
  let swing = 0;
  let crouch = 0;
  let rock = 0;
  if (p.anim === 'kakiage' && p.phase === 'active') {
    heave = YAMAKASA_HEAVE.angle * (1 - p.k) - 0.1 * bump(p.k);
    lift = -0.4 * bump(p.k);
  } else if (p.anim === 'kakiage') lift = 0.6 * b.pose;
  else if (p.anim === 'oiyama') crouch = p.phase === 'windup' ? 0.35 * p.k : 0;
  else if (p.anim === 'bobana') swing = p.phase === 'windup' ? -0.35 * p.k : p.phase === 'active' ? -0.35 + 1.1 * p.k : 0.75 * (1 - p.k);
  else if (p.anim === 'mizu') rock = 0.12 * Math.sin(k * Math.PI * 3);
  // The bearers' trot (オイサ): the ranks bob in turn, the float rides on them.
  const bob = (o: number): number => Math.abs(Math.sin(ph + o)) * 0.22 * g;
  shift(rig, 'float', 0, lift - crouch + bob(0) * 0.6 + Math.sin(p.time * 1.3) * 0.03, 0);
  turn(rig, 'float', heave - crouch * 0.15 + rock, swing, Math.sin(ph) * 0.03 * g);
  shift(rig, 'front', 0, bob(0) - crouch, -crouch * 0.6);
  shift(rig, 'flankL', 0, bob(1.6) - crouch, 0);
  shift(rig, 'flankR', 0, bob(3.1) - crouch, 0);
  shift(rig, 'back', 0, bob(0.8) - crouch, 0);
}

export const YAMAKASA_SHAPE: BossShape = { build, pose, glow: KNOT, shot: 0xcfe4ff };
