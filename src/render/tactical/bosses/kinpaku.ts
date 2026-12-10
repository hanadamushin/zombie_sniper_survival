// B4: 石川 — 加賀の金箔巨人: a giant eight metres tall in armour beaten over with gold leaf — a round
// helmet and a flat gold mask with dark eye slits (no face, no crest), broad shoulder plates, a
// breastplate of two doors laced with red cord, skirt plates, greaves, all in leaf of two golds with
// black lacquer at the seams — and an iron club studded and leafed in gold. The doors open outward
// (pose 1: the `doorL` / `doorR` bones swing on their hinges); their insides are polished like
// mirrors and glow, and behind them sits the heart, red-gold (the weak point, data/bosses/kinpaku.ts
// `heart`). Bones: hips, head, two doors, two arms, the club (in the right hand), two legs.

import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const GOLD = 0xc9a23a;
const GOLD2 = 0xa8822a;
const GOLD3 = 0xe2c062;
const LACQUER = 0x1c1814;
const CORD = 0x7a1e16;
const IRON = 0x34302c;
const SLIT = 0x050403;
const MIRROR = 0xfff4d0;
const HEART = 0xff7a2c;

/** How far the doors swing open at pose 1 (radians). */
const OPEN = 1.7;

function build(r: RigBuilder): void {
  r.bone('hips', null, [0, 3.8, 0.3]);
  r.bone('head', 'hips', [0, 6.8, 0.2]);
  r.bone('doorL', 'hips', [-0.95, 5.5, -0.72]);
  r.bone('doorR', 'hips', [0.95, 5.5, -0.72]);
  r.bone('armL', 'hips', [-1.4, 6.2, 0.2]);
  r.bone('armR', 'hips', [1.4, 6.2, 0.2]);
  r.bone('club', 'armR', [1.6, 3.6, -0.3]);
  r.bone('legL', null, [-0.7, 3.7, 0.3]);
  r.bone('legR', null, [0.7, 3.7, 0.3]);
  // The torso: lacquer under gold, the hollow behind the doors, the heart in it.
  r.box('hips', [0, 5.25, 0.45], [2.1, 2.5, 1.5], GOLD2);
  r.box('hips', [0, 6.45, 0.35], [2.3, 0.22, 1.7], GOLD3);
  r.box('hips', [0, 5.5, -0.32], [1.7, 1.7, 0.1], LACQUER);
  // Flattened to sit in the hollow between the back plate (z -0.37) and the shut doors (-0.7): it
  // must not show through them (the hit sphere in the data stays at -0.85, only bare at pose 1).
  r.ball('hips', [0, 5.5, -0.53], [0.5, 0.5, 0.16], HEART, { glow: true, seg: 10 });
  for (let i = 0; i < 4; i++) r.box('hips', [0, 4.25 + i * 0.12, -0.33], [2.05, 0.05, 0.05], CORD);
  // Skirt plates in rows.
  for (const [x, z, ry] of [[0, -0.5, 0], [0, 1.25, 0], [-1.1, 0.4, Math.PI / 2], [1.1, 0.4, Math.PI / 2]] as const) {
    r.box('hips', [x, 3.45, z], [1.3, 1.2, 0.14], GOLD, { ry, rx: z < 0 ? -0.15 : z > 1 ? 0.15 : 0 });
    r.box('hips', [x * 1.02, 3.3, z + (z < 0 ? -0.02 : z > 1 ? 0.02 : 0)], [1.32, 0.06, 0.15], CORD, { ry });
  }
  // The two doors of the breastplate: gold without, mirror within.
  for (const [bone, sx] of [['doorL', -1], ['doorR', 1]] as const) {
    r.box(bone, [sx * 0.48, 5.5, -0.8], [0.94, 1.8, 0.12], GOLD3);
    r.box(bone, [sx * 0.48, 5.5, -0.72], [0.86, 1.7, 0.04], MIRROR, { glow: true });
    for (let i = 0; i < 3; i++) r.box(bone, [sx * 0.48, 4.9 + i * 0.6, -0.87], [0.9, 0.05, 0.03], CORD);
    r.box(bone, [sx * 0.08, 5.5, -0.88], [0.08, 0.5, 0.06], LACQUER);
  }
  // Helmet and mask.
  r.ball('head', [0, 7.35, 0.15], [0.62, 0.52, 0.64], GOLD, { seg: 12 });
  for (let i = -1; i <= 1; i++) r.box('head', [i * 0.24, 7.55, 0.15], [0.05, 0.3, 1.15], GOLD3);
  r.box('head', [0, 6.95, 0.45], [1.5, 0.14, 1.0], GOLD2, { rx: 0.3 });
  r.box('head', [0, 7.15, -0.38], [0.72, 0.68, 0.16], GOLD3);
  for (const sx of [-1, 1]) r.box('head', [sx * 0.18, 7.28, -0.47], [0.2, 0.05, 0.03], SLIT);
  r.box('head', [0, 6.98, -0.47], [0.3, 0.04, 0.03], SLIT);
  // Arms: shoulder plates, leafed sleeves, gauntlets.
  for (const [bone, sx] of [['armL', -1], ['armR', 1]] as const) {
    r.limb(bone, [sx * 1.4, 6.2, 0.2], [sx * 1.6, 3.6, -0.2], 0.45, 0.36, GOLD2, { seg: 8 });
    r.box(bone, [sx * 1.65, 5.75, 0.2], [0.2, 1.3, 1.3], GOLD, { rz: sx * 0.15 });
    r.box(bone, [sx * 1.7, 5.2, 0.2], [0.21, 0.06, 1.31], CORD, { rz: sx * 0.15 });
    r.ball(bone, [sx * 1.62, 3.45, -0.25], [0.34, 0.32, 0.34], LACQUER, { seg: 8 });
  }
  // The club: iron, studded, gold leaf on the head of it.
  r.limb('club', [1.6, 3.6, -0.1], [1.7, 3.0, -4.4], 0.18, 0.42, GOLD, { seg: 8 });
  for (let i = 0; i < 6; i++) {
    const z = -2.0 - i * 0.45;
    r.box('club', [1.68 + (i % 2 ? 0.34 : -0.34), 3.25 - (z + 2) * 0.13, z], [0.14, 0.14, 0.14], IRON);
    r.box('club', [1.68, 3.25 - (z + 2) * 0.13 + (i % 2 ? 0.34 : -0.34), z - 0.2], [0.14, 0.14, 0.14], IRON);
  }
  // Legs: leafed greaves, lacquered feet.
  for (const [bone, x] of [['legL', -0.7], ['legR', 0.7]] as const) {
    r.limb(bone, [x, 3.7, 0.3], [x, 0.5, 0.3], 0.55, 0.45, LACQUER, { seg: 8 });
    r.box(bone, [x, 1.5, -0.12], [0.8, 1.7, 0.14], GOLD);
    r.box(bone, [x * 1.05, 2.9, -0.15], [0.9, 0.9, 0.12], GOLD2, { rx: -0.1 });
    r.box(bone, [x, 0.22, 0.05], [0.8, 0.44, 1.4], GOLD2);
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 5);
  const g = Math.min(1.4, gaitAmount(b, 2.6));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  let armL = -Math.sin(ph) * 0.3 * g;
  let armR = Math.sin(ph) * 0.3 * g;
  let armLz = 0;
  let armRz = 0;
  let lean = 0;
  let drop = 0;
  if (p.anim === 'glare') {
    // Arms spread wide, chest to the sun.
    armLz = -0.9 * k;
    armRz = 0.9 * k;
    lean = 0.06 * k;
  } else if (p.anim === 'club') {
    armR = p.phase === 'windup' ? 1.6 * p.k : p.phase === 'active' ? 1.6 - 2.1 * p.k : p.phase === 'recover' ? -0.5 * (1 - p.k) : 0;
  } else if (p.anim === 'leaf') {
    armRz = p.phase === 'windup' ? 1.2 * p.k : p.phase === 'active' ? 1.2 - 1.6 * p.k : p.phase === 'recover' ? -0.4 * (1 - p.k) : 0;
    armR = 0.6 * k;
  } else if (p.anim === 'smash') {
    const up = p.phase === 'windup' ? 2.6 * p.k : p.phase === 'active' ? 2.6 - 3.2 * p.k : p.phase === 'recover' ? -0.6 * (1 - p.k) : 0;
    armL = up;
    armR = up;
    armLz = 0.35 * k;
    armRz = -0.35 * k;
    drop = p.phase === 'active' ? -0.4 * bump(p.k) : 0;
  }
  shift(rig, 'hips', 0, drop + Math.abs(Math.sin(ph)) * 0.08 * g, 0);
  turn(rig, 'hips', lean);
  turn(rig, 'head', Math.sin(p.time * 0.4) * 0.04 + lean, Math.sin(p.time * 0.25) * 0.1);
  turn(rig, 'doorL', 0, OPEN * b.pose);
  turn(rig, 'doorR', 0, -OPEN * b.pose);
  turn(rig, 'armL', armL, 0, armLz);
  turn(rig, 'armR', armR, 0, armRz);
  const legs = Math.sin(ph) * 0.4 * g;
  turn(rig, 'legL', legs - drop * 0.5);
  turn(rig, 'legR', -legs - drop * 0.5);
}

export const KINPAKU_SHAPE: BossShape = { build, pose, glow: HEART, shot: 0xe8c460, glare: 'glare' };
