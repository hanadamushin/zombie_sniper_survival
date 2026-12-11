// B6: 徳島 — 阿波の大踊り: a dancer nine metres tall in an indigo yukata patterned with white waves, a
// red obi, a pink underskirt at the hem, wooden clogs; grey-pale hands held up before her in the
// dance; her face under the half-moon straw hat (編笠) pulled low, her red lips glowing (the weak
// point). Round her feet six dancers of a man's height in the same step, half of them under small
// straw hats, half in headbands. Pose 1 (data/bosses/odori.ts ODORI_TILT / ODORI_ARM_*): both hands
// high and her head thrown back — the hat lifts off her face. Bones: hips, head, two arms, a bone
// for each small dancer.

import { ODORI_ARM_L, ODORI_ARM_R, ODORI_REN, ODORI_TILT } from '../../../data/bosses/odori.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const INDIGO = 0x283a68;
const INDIGO2 = 0x1e2c52;
const WAVE = 0xd8dce4;
const PINK = 0xd47a8a;
const OBI = 0xb03a2a;
const SKIN = 0xb4aa9c;
const HAIR = 0x14120f;
const STRAW = 0xc4a468;
const STRAW2 = 0x9c7e48;
const LIPS = 0xff5a6a;
const GETA = 0x7a5a36;
const BAND = 0xe6e2d8;
const PALE = 0x8aa0c8;

function build(r: RigBuilder): void {
  r.bone('hips', null, [0, 4.2, 0]);
  r.bone('head', 'hips', ODORI_TILT.pivot);
  r.bone('armL', 'hips', ODORI_ARM_L.pivot);
  r.bone('armR', 'hips', ODORI_ARM_R.pivot);
  ODORI_REN.forEach(([x, z], i) => r.bone(`ren${i + 1}`, null, [x, 1.0, z]));
  // Clogs, the pink hem, the indigo yukata with white waves, the red obi and its bow.
  for (const sx of [-1, 1]) r.box('hips', [sx * 0.42, 0.18, -0.25], [0.45, 0.36, 0.95], GETA);
  r.limb('hips', [0, 0.35, 0], [0, 1.1, 0], 1.02, 0.96, PINK, { seg: 10 });
  r.limb('hips', [0, 1.0, 0], [0, 4.4, 0], 0.98, 0.82, INDIGO, { seg: 10 });
  // White waves across the front and back of the skirt (each stroke runs through it).
  for (const y of [1.6, 2.5, 3.3]) r.stroke('hips', -0.45, y, 0.45, y + 0.25, 0, 0.09, WAVE, { d: 1.95 - y * 0.08 });
  r.limb('hips', [0, 4.3, 0], [0, 5.1, 0], 0.95, 0.92, OBI, { seg: 10 });
  r.box('hips', [0, 4.8, 1.0], [1.4, 0.6, 0.3], OBI);
  r.limb('hips', [0, 5.05, 0], [0, 6.8, -0.05], 0.85, 0.72, INDIGO, { seg: 10 });
  for (const sx of [-1, 1]) r.stroke('hips', sx * 0.1, 6.75, sx * 0.55, 5.6, -0.72, 0.12, WAVE, { d: 0.06 });
  r.limb('hips', [0, 6.75, -0.08], [0, 7.3, -0.2], 0.3, 0.28, SKIN, { seg: 6 });
  // The head: a pale face (the red lips glow), black hair; the half-moon straw hat pulled low over it.
  r.ball('head', [0, 7.7, -0.48], [0.4, 0.48, 0.38], SKIN, { seg: 8 });
  r.ball('head', [0, 7.48, -0.85], [0.14, 0.06, 0.05], LIPS, { glow: true, seg: 5 });
  r.ball('head', [0, 7.95, -0.15], [0.45, 0.45, 0.42], HAIR, { seg: 7 });
  r.ball('head', [0, 7.85, -1.1], [0.95, 0.62, 0.16], STRAW, { seg: 10, rx: -0.45 });
  r.ball('head', [0, 8.05, 0.2], [0.95, 0.6, 0.16], STRAW2, { seg: 10, rx: 0.45 });
  r.limb('head', [-0.95, 8.45, -0.42], [0.95, 8.45, -0.42], 0.12, 0.12, STRAW2, { seg: 5 });
  r.limb('head', [0, 7.35, -0.5], [0, 7.3, 0.1], 0.04, 0.04, HAIR, { seg: 3 });
  // Arms in wide sleeves, the pale hands up before her.
  for (const [bone, sx] of [['armL', -1], ['armR', 1]] as const) {
    r.limb(bone, [sx * 0.9, 6.7, -0.1], [sx * 1.9, 4.9, -0.9], 0.36, 0.3, INDIGO, { seg: 6 });
    r.ball(bone, [sx * 1.55, 5.2, -0.4], [0.35, 0.75, 0.55], INDIGO2, { seg: 6 });
    r.ball(bone, [sx * 2.0, 4.75, -1.0], [0.22, 0.3, 0.16], SKIN, { seg: 6, rz: sx * 0.5 });
  }
  // The troupe round her feet.
  ODORI_REN.forEach(([x, z], i) => {
    const bone = `ren${i + 1}`;
    const coat = i % 2 ? INDIGO : PALE;
    r.limb(bone, [x, 0.15, z], [x, 1.65, z], 0.34, 0.28, coat, { seg: 6 });
    r.ball(bone, [x, 2.0, z], [0.24, 0.27, 0.24], SKIN, { seg: 6 });
    if (i % 2) r.ball(bone, [x, 2.12, z - 0.12], [0.36, 0.24, 0.08], STRAW, { seg: 6, rx: -0.4 });
    else r.limb(bone, [x, 2.12, z], [x, 2.2, z], 0.26, 0.26, BAND, { seg: 6 });
    for (const sx of [-1, 1]) r.limb(bone, [x + sx * 0.28, 1.55, z], [x + sx * 0.55, 2.35, z - 0.2], 0.09, 0.07, coat, { seg: 4 });
  });
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 3);
  const g = Math.min(1.6, gaitAmount(b, 2.2));
  const u = b.pose;
  const beat = p.time * 3.2;
  // The dance: the hands rise and fall in turn (only below the pose; at pose 1 both are high).
  const danceL = (1 - u) * (-0.55 + Math.sin(beat) * 0.35);
  const danceR = (1 - u) * (0.55 + Math.sin(beat + Math.PI) * 0.35);
  let sway = Math.sin(beat * 0.5) * 0.06;
  let drop = 0;
  let bounce = 0;
  if (p.anim === 'hands' && p.phase === 'active') sway = -0.9 + 1.8 * p.k;
  else if (p.anim === 'stamp' && p.phase === 'active') drop = -0.35 * bump(p.k);
  else if (p.anim === 'odorikomi' && p.phase === 'active') bounce = Math.abs(Math.sin(p.k * Math.PI * 8)) * 0.3;
  shift(rig, 'hips', 0, drop + bounce + Math.abs(Math.sin(ph)) * 0.08 * g, 0);
  turn(rig, 'hips', 0, sway);
  turn(rig, 'head', ODORI_TILT.angle * u);
  turn(rig, 'armL', 0, 0, ODORI_ARM_L.roll! * u + danceL);
  turn(rig, 'armR', 0, 0, ODORI_ARM_R.roll! * u + danceR);
  // The small dancers: the same beat, each a little behind the one before.
  for (let i = 0; i < ODORI_REN.length; i++) {
    const s = Math.sin(beat - i * 0.6);
    shift(rig, `ren${i + 1}`, 0, Math.abs(s) * 0.15 + drop, 0);
    turn(rig, `ren${i + 1}`, 0, s * 0.35 + (p.anim === 'hands' && p.phase === 'active' ? sway * 0.5 : 0), s * 0.08);
  }
}

export const ODORI_SHAPE: BossShape = { build, pose, glow: LIPS, shot: 0xff8a3a };
