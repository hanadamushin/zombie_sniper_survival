// B4: 静岡 — 浜名湖の大鰻: an eel sixteen metres long and as thick as a car, dark olive above and
// yellowish below, a low fin running down its back to the tail, small pectoral fins, a blunt head
// with small eyes and tube nostrils, a wide mouth. It lies in long curves and slithers in waves.
// Raised (pose 1 — data/bosses/unagi.ts UNAGI_RAISE) the front of it stands up like a cobra and the
// gill openings behind the head flare, glowing red (the weak points). Bones: neck (raises, with the
// head), jaw, the two gills (scaled up as the head rises), four body segments.

import { UNAGI_RAISE } from '../../../data/bosses/unagi.ts';
import { bump, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const OLIVE = 0x33351f;
const OLIVE2 = 0x272918;
const BELLY = 0xa89a52;
const FIN = 0x3e3c26;
const EYE = 0x0e0e08;
const RING = 0xa08a3a;
const MOUTH = 0x181410;
const GILL = 0xff6a4a;

/** The body behind the neck: [bone, parent, z0, z1, y0, y1, r0, r1]. */
const SEGS = [
  ['s1', null, 0.1, 3.2, 0.8, 0.8, 0.82, 0.84],
  ['s2', 's1', 3.2, 6.2, 0.8, 0.72, 0.84, 0.74],
  ['s3', 's2', 6.2, 9.0, 0.72, 0.62, 0.74, 0.55],
  ['s4', 's3', 9.0, 11.9, 0.62, 0.42, 0.55, 0.18],
] as const;

function build(r: RigBuilder): void {
  r.bone('neck', null, UNAGI_RAISE.pivot);
  r.bone('jaw', 'neck', [0, 0.7, -3.9]);
  r.bone('gillL', 'neck', [-0.92, 0.95, -3.6]);
  r.bone('gillR', 'neck', [0.92, 0.95, -3.6]);
  for (const [name, parent, z0, , y0] of SEGS) r.bone(name, parent, [0, y0, z0]);
  // The neck and the head: olive above, yellow below.
  r.limb('neck', [0, 0.85, -3.7], [0, 0.8, 0.2], 0.72, 0.82, OLIVE, { seg: 10 });
  r.limb('neck', [0, 0.45, -3.6], [0, 0.4, 0.2], 0.5, 0.58, BELLY, { seg: 8 });
  r.box('neck', [0, 1.62, -1.2], [0.08, 0.3, 2.6], FIN);
  r.ball('neck', [0, 1.0, -4.45], [0.74, 0.62, 1.05], OLIVE, { seg: 10 });
  for (const sx of [-1, 1]) {
    r.ball('neck', [sx * 0.45, 1.3, -5.0], [0.13, 0.13, 0.12], RING, { seg: 6 });
    r.ball('neck', [sx * 0.47, 1.31, -5.05], [0.08, 0.08, 0.08], EYE, { seg: 5 });
    r.cone('neck', [sx * 0.22, 1.15, -5.4], [sx * 0.25, 1.2, -5.65], 0.06, OLIVE2, { seg: 4 });
    // The gill openings (the weak points): glowing slits behind the head.
    r.ball(sx < 0 ? 'gillL' : 'gillR', [sx * 0.92, 0.95, -3.6], [0.14, 0.32, 0.3], GILL, { glow: true, seg: 6 });
    // Small pectoral fins.
    r.ball('neck', [sx * 0.95, 0.7, -3.2], [0.35, 0.06, 0.25], FIN, { seg: 6, rz: sx * 0.4 });
  }
  r.box('neck', [0, 0.82, -5.25], [0.95, 0.06, 0.5], MOUTH);
  r.ball('jaw', [0, 0.55, -4.55], [0.62, 0.32, 0.95], BELLY, { seg: 8 });
  // The body in segments, the back fin running down to the tail.
  for (const [name, , z0, z1, y0, y1, r0, r1] of SEGS) {
    r.limb(name, [0, y0, z0], [0, y1, z1], r0, r1, OLIVE, { seg: 8 });
    r.limb(name, [0, y0 - r0 * 0.45, z0], [0, y1 - r1 * 0.45, z1], r0 * 0.65, r1 * 0.65, BELLY, { seg: 6 });
    r.box(name, [0, (y0 + y1) / 2 + (r0 + r1) / 2 + 0.12, (z0 + z1) / 2], [0.07, 0.3, z1 - z0], FIN);
    r.ball(name, [0, (y0 + y1) / 2, z1], [r1, r1, r1 * 0.6], OLIVE2, { seg: 6 });
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 6);
  const go = Math.min(1.4, b.speed / 2.6);
  // Waves run down the body, quicker as it goes; at rest it lies in a slow curve.
  let wave = 0.25 + 0.3 * go;
  let speed = ph;
  let curl = 0;
  let jaw = Math.sin(p.time * 0.8) * 0.03;
  let lunge = 0;
  if (p.anim === 'slither' && p.phase === 'active') {
    wave = 0.6;
    speed = p.time * 9;
  } else if (p.anim === 'coil') {
    // It throws its body round: the segments curl in hard.
    curl = p.phase === 'windup' ? 0.3 * p.k : p.phase === 'active' ? 0.3 + 0.6 * p.k : p.phase === 'recover' ? 0.9 * (1 - p.k) : 0;
    jaw = -0.3 * (p.phase === 'active' ? 1 : 0);
  } else if (p.anim === 'bite') {
    jaw = p.phase === 'windup' ? -0.6 * p.k : p.phase === 'active' ? -0.6 * (1 - p.k) : 0;
    lunge = p.phase === 'active' ? -1.0 * bump(p.k) : 0;
  } else if (p.anim === 'thrash') {
    wave = p.phase === 'active' ? 1.0 : 0.3;
    speed = p.time * (p.phase === 'active' ? 16 : 4);
  }
  const yaw = (i: number): number => Math.sin(speed + p.time * 0.4 * (1 - go) - i * 1.1) * wave * (i === 0 ? 0.5 : 1) + curl * (i === 0 ? 0 : 1);
  turn(rig, 'neck', UNAGI_RAISE.angle * b.pose, -yaw(0) * (1 - b.pose * 0.7));
  shift(rig, 'neck', 0, 0, lunge);
  turn(rig, 'jaw', jaw);
  // The gills flare only while they can be hit (the data's `exposed`: pose 0.5 and over); shut flat otherwise.
  const flare = Math.min(1, Math.max(0.001, (b.pose - 0.25) * 2));
  rig.bones.gillL!.scale.setScalar(flare);
  rig.bones.gillR!.scale.setScalar(flare);
  SEGS.forEach(([name], i) => turn(rig, name, 0, yaw(i + 1) * (i === 0 ? 0.5 : 1)));
}

export const UNAGI_SHAPE: BossShape = { build, pose, glow: GILL };
