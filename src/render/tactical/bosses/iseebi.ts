// B5: 三重 — 伊勢の大海老: a spiny lobster twelve metres long, deep red-brown with lighter bands and
// rows of spines on the carapace, two forward horns over its stalked eyes, two great antennae
// banded and spined, ten walking legs, a segmented tail ending in a fan. Reared up (pose 1 — data/
// bosses/iseebi.ts ISEEBI_REAR) the front of the body lifts off the ground and the soft mouthparts
// under the head show, glowing pink (the weak point). Bones: front (carapace, head, antennae),
// antL / antR, mouth, tail, and the legs in two alternating sets a side.

import { ISEEBI_REAR } from '../../../data/bosses/iseebi.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const SHELL = 0x5e1e16;
const BAND = 0x7e3220;
const SPINE = 0x9a4c2c;
const DARK = 0x2a0e0a;
const UNDER = 0xb89478;
const EYE = 0x101010;
const MOUTH = 0xff8a6a;

function build(r: RigBuilder): void {
  r.bone('front', null, ISEEBI_REAR.pivot);
  r.bone('antL', 'front', [-0.6, 2.4, -4.8]);
  r.bone('antR', 'front', [0.6, 2.4, -4.8]);
  r.bone('mouth', 'front', [0, 1.0, -4.6]);
  r.bone('tail', null, [0, 1.7, 1.4]);
  for (const s of ['L', 'R']) for (const g of ['a', 'b']) r.bone(`legs${s}${g}`, null, [s === 'L' ? -1.2 : 1.2, 1.1, -0.8]);
  // The carapace: banded, a ridge of spines down the back, two horns over the eyes.
  r.ball('front', [0, 2.0, -1.4], [1.35, 1.2, 2.5], SHELL, { seg: 12 });
  r.ball('front', [0, 1.75, -1.2], [1.25, 0.85, 2.3], UNDER, { seg: 8 });
  for (let i = 0; i < 3; i++) r.limb('front', [0, 1.95, -2.6 + i * 1.2], [0, 1.95, -2.4 + i * 1.2], 1.36 - i * 0.02, 1.36 - i * 0.02, BAND, { seg: 10 });
  for (let i = 0; i < 5; i++) {
    const z = -3.0 + i * 0.85;
    for (const sx of [-1, 0, 1]) r.cone('front', [sx * 0.65, 2.95 - Math.abs(sx) * 0.2, z], [sx * 0.85, 3.45 - Math.abs(sx) * 0.2, z - 0.25], 0.14, SPINE, { seg: 4 });
  }
  r.ball('front', [0, 2.5, -4.0], [0.8, 0.7, 0.7], SHELL, { seg: 10 });
  for (const sx of [-1, 1]) {
    r.cone('front', [sx * 0.45, 2.8, -3.8], [sx * 0.75, 3.7, -4.9], 0.22, SPINE, { seg: 5 });
    r.limb('front', [sx * 0.3, 2.85, -4.4], [sx * 0.45, 3.05, -4.7], 0.08, 0.08, DARK, { seg: 4 });
    r.ball('front', [sx * 0.47, 3.08, -4.75], [0.16, 0.16, 0.16], EYE, { seg: 5 });
    // The small antennules between the great ones.
    r.limb('front', [sx * 0.2, 2.2, -4.7], [sx * 0.4, 2.0, -7.2], 0.07, 0.03, BAND, { seg: 3 });
  }
  // The great antennae: thick spined bases, banded whips.
  for (const [bone, sx] of [['antL', -1], ['antR', 1]] as const) {
    r.limb(bone, [sx * 0.6, 2.4, -4.8], [sx * 1.4, 2.0, -8.6], 0.42, 0.3, SHELL, { seg: 6 });
    for (let i = 0; i < 4; i++) {
      const t = 0.2 + i * 0.22;
      const x = sx * (0.6 + 0.8 * t);
      const y = 2.4 - 0.4 * t + 0.3;
      const z = -4.8 - 3.8 * t;
      r.cone(bone, [x, y, z], [x + sx * 0.25, y + 0.35, z - 0.3], 0.1, SPINE, { seg: 3 });
    }
    r.limb(bone, [sx * 1.4, 2.0, -8.6], [sx * 2.0, 1.55, -11.5], 0.28, 0.18, BAND, { seg: 5 });
    r.limb(bone, [sx * 2.0, 1.55, -11.5], [sx * 2.4, 1.2, -14], 0.18, 0.08, SHELL, { seg: 5 });
  }
  // The mouthparts (the weak point): soft, pale, glowing.
  r.ball('mouth', [0, 1.0, -4.6], [0.55, 0.42, 0.45], MOUTH, { glow: true, seg: 8 });
  // The tail: five banded segments and the fan.
  for (let i = 0; i < 5; i++) {
    const z0 = 1.2 + i * 0.95;
    const rr = 1.05 - i * 0.12;
    r.limb('tail', [0, 1.7 - i * 0.1, z0], [0, 1.65 - i * 0.1, z0 + 0.95], rr, rr - 0.1, i % 2 ? BAND : SHELL, { seg: 8 });
    r.cone('tail', [0, 1.7 - i * 0.1 + rr * 0.85, z0 + 0.4], [0, 1.7 - i * 0.1 + rr + 0.35, z0 + 0.7], 0.12, SPINE, { seg: 3 });
  }
  for (let i = -2; i <= 2; i++) r.box('tail', [i * 0.45, 1.1, 6.6], [0.55, 0.1, 1.5], i === 0 ? SHELL : BAND, { ry: i * 0.3 });
  // Ten walking legs, two joints each, in alternating sets.
  for (const [s, sx] of [['L', -1], ['R', 1]] as const) {
    for (let i = 0; i < 5; i++) {
      const z = -2.4 + i * 0.85;
      const bone = `legs${s}${i % 2 ? 'b' : 'a'}`;
      r.limb(bone, [sx * 1.1, 1.3, z], [sx * 2.1, 1.35, z + 0.1], 0.16, 0.13, i % 2 ? SHELL : BAND, { seg: 4 });
      r.limb(bone, [sx * 2.1, 1.35, z + 0.1], [sx * 2.45, 0.05, z + 0.3], 0.13, 0.05, SHELL, { seg: 4 });
    }
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  rig.bones.mouth!.scale.setScalar(Math.min(1, Math.max(0.001, (b.pose - 0.25) * 2)));
  const ph = gaitPhase(b, 2.6);
  const g = Math.min(1.6, gaitAmount(b, 2.2));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  let antYaw = Math.sin(p.time * 0.7) * 0.05;
  let antLift = 0;
  let antPush = 0;
  let shiver = 0;
  let tail = Math.sin(p.time * 0.9) * 0.03;
  if (p.anim === 'sweep') {
    // Swung out to one side, then across.
    antYaw = p.phase === 'windup' ? 0.7 * p.k : p.phase === 'active' ? 0.7 - 1.4 * p.k : p.phase === 'recover' ? -0.7 * (1 - p.k) : 0;
  } else if (p.anim === 'thrust') {
    antLift = -0.25 * k;
    antPush = p.phase === 'active' ? -2.5 * bump(p.k) : 0;
  } else if (p.anim === 'gravel') {
    tail = -1.5 * k - (p.phase === 'active' ? 0.4 * bump(p.k) : 0);
  } else if (p.anim === 'rasp') {
    shiver = p.phase === 'windup' || p.phase === 'active' ? Math.sin(p.time * 45) * 0.06 : 0;
    antLift = 0.3 * k;
  } else if (p.anim === 'scuttle') {
    tail = 0.15 * k;
  }
  turn(rig, 'front', ISEEBI_REAR.angle * b.pose, 0, Math.sin(ph) * 0.03 * g);
  turn(rig, 'antL', antLift + shiver, antYaw);
  turn(rig, 'antR', antLift - shiver, antYaw);
  shift(rig, 'antL', 0, 0, antPush);
  shift(rig, 'antR', 0, 0, antPush);
  turn(rig, 'tail', tail);
  const a = Math.sin(ph) * 0.18 * g;
  turn(rig, 'legsLa', a, 0, a * 0.5);
  turn(rig, 'legsLb', -a, 0, -a * 0.5);
  turn(rig, 'legsRa', -a, 0, a * 0.5);
  turn(rig, 'legsRb', a, 0, -a * 0.5);
}

export const ISEEBI_SHAPE: BossShape = { build, pose, glow: MOUTH, shot: 0x8a7f6a };
