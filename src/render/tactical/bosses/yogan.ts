// B7: 鹿児島 — 桜島の溶岩巨人: a giant twelve metres tall of black and grey lava crust, the cracks over
// its red-hot rock dull red, boulders for shoulders with grey ash lying on them, arms ending in fists
// of rock, legs like pillars; its head a cone of a volcano with a crater at the top that smokes. When
// it bends its head forward (pose 1 — data/bosses/yogan.ts YOGAN_BOW) the crater opens towards its prey
// and glows (the weak point); ash and cinders, or a volcanic bomb, come from it. Bones: hips, torso,
// head, crater (the glow), smoke, two arms, two legs.

import { YOGAN_BOW } from '../../../data/bosses/yogan.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const CRUST = 0x2a2624;
const CRUST2 = 0x3e3a36;
const ASH = 0x8a8884;
const CRACK = 0xa03a1c;
const MAGMA = 0xff7a28;
const SMOKE = 0x6a6866;

function build(r: RigBuilder): void {
  r.bone('hips', null, [0, 3.6, 0]);
  r.bone('torso', 'hips', [0, 4.2, 0]);
  r.bone('head', 'torso', YOGAN_BOW.pivot);
  r.bone('crater', 'head', [0, 10.85, 0.1]);
  r.bone('smoke', 'head', [0, 11.0, 0.1]);
  r.bone('armL', 'torso', [-2.4, 7.6, 0]);
  r.bone('armR', 'torso', [2.4, 7.6, 0]);
  r.bone('legL', null, [-1.1, 3.6, 0]);
  r.bone('legR', null, [1.1, 3.6, 0]);
  // The trunk: lumps of crust, dull red cracks between them, ash on the shoulders.
  r.ball('torso', [0, 6.2, 0], [2.0, 2.4, 1.6], CRUST, { seg: 10 });
  r.ball('torso', [0, 4.2, 0.1], [1.7, 1.1, 1.4], CRUST2, { seg: 8 });
  for (const [x, y, z, s] of [[-1.0, 7.0, -1.1, 0.9], [1.1, 6.6, -1.2, 0.8], [0, 5.4, -1.3, 0.85], [-0.8, 4.9, 1.2, 0.8], [0.9, 6.8, 1.2, 0.9]] as const) {
    r.ball('torso', [x, y, z], [s, s * 0.8, s * 0.6], CRUST2, { seg: 6 });
  }
  for (const [x0, y0, x1, y1] of [[-1.6, 7.6, -0.4, 6.2], [-0.4, 6.2, 0.3, 4.6], [0.3, 6.0, 1.5, 7.2], [-1.2, 5.2, 0.2, 5.6], [0.8, 4.4, 1.4, 5.6]] as const) {
    r.stroke('torso', x0, y0, x1, y1, -1.45, 0.16, CRACK, { d: 0.2 });
  }
  for (const sx of [-1, 1]) {
    r.ball('torso', [sx * 2.1, 7.9, 0], [1.2, 1.0, 1.1], CRUST, { seg: 8 });
    r.ball('torso', [sx * 2.0, 8.7, 0], [0.95, 0.35, 0.9], ASH, { seg: 6 });
  }
  // The head: a cone of a volcano, its crater rim, the glow of the crater (only when it opens), smoke.
  r.limb('torso', [0, 7.9, 0.1], [0, 8.8, 0.1], 1.1, 1.2, CRUST2, { seg: 8 });
  r.limb('head', [0, 8.6, 0.1], [0, 10.6, 0.1], 1.55, 0.85, CRUST, { seg: 10 });
  r.limb('head', [0, 10.5, 0.1], [0, 10.95, 0.1], 0.82, 0.95, CRUST2, { seg: 10 });
  for (const sx of [-1, 1]) r.box('head', [sx * 0.45, 9.55, -1.15], [0.42, 0.12, 0.12], CRACK);
  r.ball('head', [0, 10.4, 0.1], [1.1, 0.25, 1.1], ASH, { seg: 8 });
  r.ball('crater', [0, 10.92, 0.1], [0.7, 0.18, 0.7], MAGMA, { glow: true, seg: 8 });
  for (const [x, y, z, s] of [[0, 11.6, 0.2, 0.55], [0.3, 12.3, 0.4, 0.7], [-0.2, 13.1, 0.6, 0.85]] as const) {
    r.ball('smoke', [x, y, z], [s, s * 0.8, s], SMOKE, { seg: 6 });
  }
  // Arms of rock, fists of boulders.
  for (const [bone, sx] of [['armL', -1], ['armR', 1]] as const) {
    r.limb(bone, [sx * 2.4, 7.6, 0], [sx * 2.7, 5.3, -0.3], 0.85, 0.75, CRUST, { seg: 7 });
    r.limb(bone, [sx * 2.7, 5.3, -0.3], [sx * 2.8, 3.5, -0.6], 0.75, 0.7, CRUST2, { seg: 7 });
    r.stroke(bone, sx * 2.5, 6.8, sx * 2.75, 4.8, -0.95, 0.12, CRACK, { d: 0.2 });
    r.ball(bone, [sx * 2.85, 2.9, -0.7], [1.0, 0.95, 1.0], CRUST, { seg: 8 });
  }
  // Legs like pillars.
  for (const [bone, sx] of [['legL', -1], ['legR', 1]] as const) {
    r.limb(bone, [sx * 1.1, 3.8, 0], [sx * 1.15, 1.8, 0], 0.95, 0.85, CRUST2, { seg: 8 });
    r.limb(bone, [sx * 1.15, 1.8, 0], [sx * 1.2, 0.4, 0], 0.85, 0.95, CRUST, { seg: 8 });
    r.box(bone, [sx * 1.2, 0.25, -0.3], [1.6, 0.5, 2.0], CRUST);
    r.stroke(bone, sx * 1.0, 3.2, sx * 1.25, 1.4, -0.92, 0.12, CRACK, { d: 0.2 });
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  rig.bones.crater!.scale.setScalar(Math.min(1, Math.max(0.001, (b.pose - 0.25) * 2)));
  const ph = gaitPhase(b, 4.2);
  const g = Math.min(1.4, gaitAmount(b, 1.8));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  const bow = YOGAN_BOW.angle * b.pose;
  let hunch = 0;
  let fists = 0;
  let throwArm = 0;
  let spin = 0;
  let puff = 1 + Math.sin(p.time * 1.3) * 0.1;
  if (p.anim === 'fists') {
    fists = p.phase === 'windup' ? -2.4 * p.k : p.phase === 'active' ? -2.4 + 2.9 * p.k : 0.5 * (1 - p.k);
    hunch = p.phase === 'active' ? 0.35 * bump(p.k) : 0;
  } else if (p.anim === 'flow') hunch = 0.2 * k;
  else if (p.anim === 'surge') {
    spin = p.phase === 'active' ? 0.3 * Math.sin(p.k * Math.PI * 2) : 0;
    puff = 1 + 1.2 * k;
  } else if (p.anim === 'ash' || p.anim === 'bomb') puff = 1 + 0.8 * k;
  if (p.anim === 'bomb' && p.phase === 'active') throwArm = -0.6 * bump(p.k);
  rig.bones.smoke!.scale.setScalar(puff);
  shift(rig, 'hips', 0, Math.abs(Math.sin(ph)) * 0.12 * g - hunch * 0.5, 0);
  turn(rig, 'torso', -hunch, spin, Math.sin(ph) * 0.04 * g);
  turn(rig, 'head', bow, 0, 0);
  const swing = Math.sin(ph) * 0.3 * g;
  turn(rig, 'armL', -swing + fists + throwArm * 0.3, 0, -0.08);
  turn(rig, 'armR', swing + fists + throwArm, 0, 0.08);
  const legs = Math.sin(ph) * 0.35 * g;
  turn(rig, 'legL', legs);
  turn(rig, 'legR', -legs);
}

export const YOGAN_SHAPE: BossShape = { build, pose, glow: MAGMA, shot: 0x5a5450 };
