// B5: 奈良 — 奈良の大角鹿: a sika stag four metres at the shoulder in its dark winter coat with a thick
// mane, faint pale spots along the flanks, a white rump and a short dark-topped tail, a head of
// antlers three metres high (brow tine, a second tine, a forked tip). Bowing (pose 1 — data/bosses/
// shika.ts SHIKA_BOW) it lowers head and antlers and the bases of the antlers, where they grow from
// the skull, face the front glowing (the weak point). Bones: body, neck (with the head and antlers),
// burrs, four legs, tail.

import { SHIKA_BOW } from '../../../data/bosses/shika.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const COAT = 0x4e3828;
const MANE = 0x3a2a1e;
const SPOT = 0x8a7258;
const WHITE = 0xe2dccc;
const ANTLER = 0xb4a486;
const TIP = 0xe0d6c0;
const DARK = 0x1a1410;
const BURR = 0xff6a48;

function build(r: RigBuilder): void {
  r.bone('body', null, [0, 3.4, 0]);
  r.bone('neck', 'body', SHIKA_BOW.pivot);
  r.bone('burrs', 'neck', [0, 6.4, -2.7]);
  r.bone('tail', 'body', [0, 4.0, 2.6]);
  r.bone('legFL', null, [-0.7, 2.7, -1.3]);
  r.bone('legFR', null, [0.7, 2.7, -1.3]);
  r.bone('legBL', null, [-0.7, 2.7, 2.0]);
  r.bone('legBR', null, [0.7, 2.7, 2.0]);
  // The body: a dark winter coat, faint spots, the white rump.
  r.ball('body', [0, 3.5, 0.4], [1.1, 1.2, 2.3], COAT, { seg: 12 });
  r.ball('body', [0, 3.6, -1.3], [1.05, 1.15, 1.0], COAT, { seg: 10 });
  for (const [x, y, z] of [[-1.0, 3.9, 0.2], [1.0, 3.9, 0.4], [-0.95, 3.6, 1.2], [0.95, 3.7, -0.5], [-0.9, 4.1, -0.7], [0.9, 4.1, 1.3]] as const) {
    r.ball('body', [x, y, z], [0.1, 0.13, 0.13], SPOT, { seg: 4 });
  }
  r.ball('body', [0, 3.7, 2.45], [0.82, 0.85, 0.45], WHITE, { seg: 8 });
  r.ball('tail', [0, 4.0, 2.85], [0.22, 0.35, 0.18], DARK, { seg: 5 });
  // The neck with its mane; the head; the antlers.
  r.limb('neck', [0, 4.0, -1.5], [0, 5.6, -2.6], 0.68, 0.45, COAT, { seg: 8 });
  r.ball('neck', [0, 4.6, -1.9], [0.78, 0.95, 0.85], MANE, { seg: 8 });
  r.ball('neck', [0, 5.95, -3.05], [0.45, 0.5, 0.62], COAT, { seg: 10 });
  r.limb('neck', [0, 5.85, -3.4], [0, 5.55, -4.15], 0.32, 0.22, COAT, { seg: 6 });
  r.ball('neck', [0, 5.55, -4.2], [0.18, 0.13, 0.1], DARK, { seg: 5 });
  r.ball('neck', [0, 5.5, -3.95], [0.22, 0.12, 0.2], WHITE, { seg: 5 });
  for (const sx of [-1, 1]) {
    r.ball('neck', [sx * 0.38, 6.05, -3.35], [0.08, 0.09, 0.09], DARK, { seg: 4 });
    r.ball('neck', [sx * 0.75, 6.25, -2.85], [0.4, 0.13, 0.2], COAT, { seg: 5, rz: sx * -0.2 });
    // Main beam out, up and back; the brow tine forward; a second tine; the forked tip.
    r.limb('neck', [sx * 0.45, 6.55, -2.8], [sx * 1.4, 7.9, -2.4], 0.17, 0.13, ANTLER, { seg: 5 });
    r.limb('neck', [sx * 1.4, 7.9, -2.4], [sx * 2.2, 8.9, -2.2], 0.13, 0.08, ANTLER, { seg: 5 });
    r.cone('neck', [sx * 0.6, 6.85, -2.85], [sx * 0.95, 7.4, -3.8], 0.09, TIP, { seg: 4 });
    r.cone('neck', [sx * 1.4, 7.9, -2.4], [sx * 1.55, 8.75, -3.05], 0.08, TIP, { seg: 4 });
    r.cone('neck', [sx * 2.2, 8.9, -2.2], [sx * 2.35, 9.5, -2.7], 0.07, TIP, { seg: 4 });
    r.cone('neck', [sx * 2.2, 8.9, -2.2], [sx * 2.75, 9.3, -1.9], 0.07, TIP, { seg: 4 });
  }
  // The bases of the antlers (the weak point): raw and glowing.
  r.ball('burrs', [0, 6.45, -2.75], [0.62, 0.2, 0.32], BURR, { glow: true, seg: 6 });
  // Long legs, dark hooves.
  for (const [bone, x, z] of [['legFL', -0.7, -1.3], ['legFR', 0.7, -1.3], ['legBL', -0.7, 2.0], ['legBR', 0.7, 2.0]] as const) {
    r.limb(bone, [x, 2.8, z], [x, 1.4, z + 0.12], 0.32, 0.2, COAT, { seg: 6 });
    r.limb(bone, [x, 1.4, z + 0.12], [x, 0.25, z], 0.18, 0.13, COAT, { seg: 5 });
    r.box(bone, [x, 0.13, z - 0.08], [0.26, 0.26, 0.32], DARK);
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  rig.bones.burrs!.scale.setScalar(Math.min(1, Math.max(0.001, (b.pose - 0.25) * 2)));
  const ph = gaitPhase(b, 5);
  const g = Math.min(1.6, gaitAmount(b, 2.6));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  let neck = SHIKA_BOW.angle * b.pose + Math.sin(p.time * 0.8) * 0.03 * (1 - b.pose);
  let lunge = 0;
  let rearUp = 0;
  let hop = 0;
  let tuck = 0;
  if (p.anim === 'bow' && p.phase === 'active') {
    lunge = -1.6 * bump(p.k);
  } else if (p.anim === 'sweep' && p.phase === 'active') {
    lunge = -0.6 * bump(p.k);
  } else if (p.anim === 'bound' && p.phase === 'active') {
    hop = Math.abs(Math.sin(p.k * Math.PI * 3)) * 1.6;
    tuck = 0.6;
  } else if (p.anim === 'stamp') {
    rearUp = p.phase === 'windup' ? 0.55 * p.k : p.phase === 'active' ? 0.55 * (1 - p.k) : 0;
  } else if (p.anim === 'call') {
    neck += 0.5 * k;
  }
  shift(rig, 'body', 0, Math.abs(Math.sin(ph)) * 0.1 * g + hop + rearUp * 1.2, lunge + rearUp * 0.8);
  turn(rig, 'body', rearUp, p.anim === 'sweep' && p.phase === 'active' ? Math.sin(p.k * Math.PI * 2) * 0.5 : 0);
  turn(rig, 'neck', neck);
  turn(rig, 'tail', 0.3 * k + Math.sin(p.time * 3) * 0.05);
  const swing = Math.sin(ph) * 0.5 * g;
  turn(rig, 'legFL', swing - tuck - rearUp * 1.2);
  turn(rig, 'legFR', -swing - tuck - rearUp * 1.2);
  turn(rig, 'legBL', -swing + tuck);
  turn(rig, 'legBR', swing + tuck);
  if (rearUp || hop) {
    shift(rig, 'legFL', 0, hop + rearUp * 1.8, lunge);
    shift(rig, 'legFR', 0, hop + rearUp * 1.8, lunge);
    shift(rig, 'legBL', 0, hop, lunge);
    shift(rig, 'legBR', 0, hop, lunge);
  }
}

export const SHIKA_SHAPE: BossShape = { build, pose, glow: BURR };
