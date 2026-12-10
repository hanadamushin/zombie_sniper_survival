// B2: 宮城 — 三日月の大鎧武者: a great suit of armour in black lacquer laced with dark blue cord, gold
// at the edges — a rounded helmet with a flared neck guard and, on its front, a wide golden crescent;
// under it a black iron mask with only a slit (no face). Broad shoulder plates, skirt plates, thigh
// and shin guards; a quiver on its back, a sword in its scabbard at the left hip, a tall bow held low
// along its left side. When it draws (pose 1 — data/bosses/mikazuki.ts MIKAZUKI_DRAW_L / _R) both
// arms come up, the bow stands upright before it, and under the right arm a red-laced gap shows (the
// weak point, glowing). The drawn blade appears only for the cut. Bones: hips (and chest), head, the
// two arms, the blade (in the right hand), two legs.

import { MIKAZUKI_DRAW_L, MIKAZUKI_DRAW_R } from '../../../data/bosses/mikazuki.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const LACQUER = 0x17171b;
const LACQUER2 = 0x24242a;
const CORD = 0x27324e;
const GOLD = 0xc9a64a;
const IRON = 0x2c2c30;
const SLIT = 0x050505;
const CLOTH = 0x2b2f3b;
const WOOD = 0x3d2a1c;
const RATTAN = 0x6a1f1a;
const STEEL = 0xc8ced4;
const FEATHER = 0xd8d2c4;
const GAP = 0xd8402a;

function build(r: RigBuilder): void {
  r.bone('hips', null, [0, 3.4, 0]);
  r.bone('head', 'hips', [0, 6.1, 0]);
  r.bone('armL', 'hips', MIKAZUKI_DRAW_L.pivot);
  r.bone('armR', 'hips', MIKAZUKI_DRAW_R.pivot);
  r.bone('blade', 'armR', [1.4, 3.0, -0.3]);
  r.bone('legL', null, [-0.6, 3.3, 0]);
  r.bone('legR', null, [0.6, 3.3, 0]);
  // The cuirass: lacquered plates in rows, laced with dark cord, gold at the top edge.
  r.box('hips', [0, 4.65, 0], [2.3, 2.2, 1.7], LACQUER);
  for (let i = 0; i < 5; i++) r.box('hips', [0, 3.75 + i * 0.42, -0.86], [2.25, 0.07, 0.04], CORD);
  r.box('hips', [0, 5.8, -0.1], [2.1, 0.18, 1.6], GOLD);
  r.box('hips', [0, 5.95, 0], [1.2, 0.35, 1.2], LACQUER2);
  // The laced gap under the right arm (weak point).
  r.box('hips', [1.17, 4.85, -0.15], [0.12, 0.95, 0.75], GAP, { glow: true });
  // Skirt plates round the hips.
  for (const [x, z, ry] of [[0, -0.95, 0], [0, 0.95, 0], [-1.2, 0, Math.PI / 2], [1.2, 0, Math.PI / 2]] as const) {
    r.box('hips', [x, 3.05, z], [1.2, 1.3, 0.14], LACQUER2, { ry, rx: (z < 0 ? -0.12 : z > 0 ? 0.12 : 0) });
    for (let i = 0; i < 3; i++) r.box('hips', [x * 1.03, 2.65 + i * 0.4, z * 1.03], [1.22, 0.05, 0.15], CORD, { ry });
  }
  // The quiver on its back, arrows standing out of it; the scabbard at the left hip.
  r.box('hips', [0.45, 4.9, 0.95], [0.6, 1.8, 0.35], WOOD, { rz: -0.25 });
  for (let i = -2; i <= 2; i++) {
    r.limb('hips', [0.75 + i * 0.1, 5.7, 0.95], [0.95 + i * 0.12, 6.6, 0.95], 0.03, 0.03, WOOD, { seg: 4 });
    r.cone('hips', [0.95 + i * 0.12, 6.5, 0.95], [0.98 + i * 0.12, 6.9, 0.95], 0.1, FEATHER, { seg: 4 });
  }
  r.limb('hips', [-1.05, 3.55, -1.0], [-1.35, 2.9, 1.8], 0.13, 0.12, LACQUER2, { seg: 6 });
  r.limb('hips', [-1.05, 3.55, -1.0], [-0.95, 3.75, -1.6], 0.1, 0.1, RATTAN, { seg: 6 });
  // Helmet: the bowl with its ridges, the flared neck guard, the mask with its slit, the crescent.
  r.ball('head', [0, 6.75, 0], [0.68, 0.52, 0.7], LACQUER, { seg: 12 });
  for (let i = -2; i <= 2; i++) r.box('head', [i * 0.22, 6.95, 0], [0.05, 0.3, 1.3], LACQUER2);
  for (let i = 0; i < 3; i++) r.box('head', [0, 6.45 - i * 0.2, 0.25 + i * 0.12], [1.5 + i * 0.35, 0.16, 1.2 + i * 0.15], i === 2 ? GOLD : LACQUER2, { rx: 0.35 });
  r.box('head', [0, 6.3, -0.55], [0.72, 0.62, 0.3], IRON);
  r.box('head', [0, 6.38, -0.71], [0.5, 0.06, 0.03], SLIT);
  r.box('head', [0, 6.95, -0.66], [0.3, 0.2, 0.12], GOLD);
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a0 = Math.PI * (0.12 + (0.76 * i) / n);
    const a1 = Math.PI * (0.12 + (0.76 * (i + 1)) / n);
    const p0 = [-Math.cos(a0) * 1.75, 7.75 - Math.sin(a0) * 0.75] as const;
    const p1 = [-Math.cos(a1) * 1.75, 7.75 - Math.sin(a1) * 0.75] as const;
    const th = 0.06 + 0.16 * Math.sin((a0 + a1) / 2) ** 2;
    r.box('head', [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, -0.75], [Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + 0.04, th, 0.06], GOLD, { rz: Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) });
  }
  // Arms: brocade sleeves, the big square shoulder plates, armoured forearms.
  for (const [bone, sx] of [['armL', -1], ['armR', 1]] as const) {
    r.limb(bone, [sx * 1.3, 5.6, 0], [sx * 1.4, 3.0, -0.3], 0.42, 0.34, CLOTH, { seg: 8 });
    r.limb(bone, [sx * 1.38, 4.0, -0.2], [sx * 1.4, 3.15, -0.3], 0.4, 0.37, LACQUER2, { seg: 8 });
    r.ball(bone, [sx * 1.42, 2.85, -0.32], [0.32, 0.3, 0.32], LACQUER);
    r.box(bone, [sx * 1.6, 5.05, 0], [0.18, 1.5, 1.2], LACQUER, { rz: sx * 0.12 });
    for (let i = 0; i < 4; i++) r.box(bone, [sx * 1.7, 4.45 + i * 0.35, 0], [0.04, 0.05, 1.21], CORD, { rz: sx * 0.12 });
  }
  // The bow, held low along the left side: horizontal, the belly down, the string above (upright once raised).
  const bx = -1.45;
  const bow = (u: number): readonly [number, number, number] => [bx, 2.7 - 0.45 * Math.sin(Math.PI * (u + 0.36) / 1.0), -0.5 - u * 5.4];
  for (let i = 0; i < 8; i++) {
    const u0 = -0.36 + (i / 8) * 1.0;
    const u1 = -0.36 + ((i + 1) / 8) * 1.0;
    r.limb('armL', bow(u0), bow(u1), 0.09, 0.09, i === 2 ? RATTAN : WOOD, { seg: 5 });
  }
  r.limb('armL', bow(-0.36), bow(0.64), 0.015, 0.015, FEATHER, { seg: 3 });
  // The blade, drawn only for the cut.
  r.limb('blade', [1.4, 3.0, -0.45], [1.45, 2.4, -4.0], 0.09, 0.05, STEEL, { seg: 4 });
  // Legs: thigh guards, shin guards, feet.
  for (const [bone, x] of [['legL', -0.6], ['legR', 0.6]] as const) {
    r.limb(bone, [x, 3.3, 0], [x, 0.4, 0], 0.48, 0.38, CLOTH, { seg: 8 });
    r.box(bone, [x * 1.1, 2.6, -0.35], [0.95, 1.1, 0.12], LACQUER2, { rx: -0.1 });
    r.box(bone, [x, 1.2, -0.38], [0.7, 1.4, 0.14], LACQUER);
    r.box(bone, [x, 0.2, -0.25], [0.7, 0.4, 1.2], LACQUER2);
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 5);
  const g = Math.min(1.4, gaitAmount(b, 2.8));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  // The draw follows the pose (the sim's): both arms up, the right hand in at the string.
  let armL = MIKAZUKI_DRAW_L.angle * b.pose - Math.sin(ph) * 0.3 * g * (1 - b.pose);
  let armR = MIKAZUKI_DRAW_R.angle * b.pose + Math.sin(ph) * 0.3 * g * (1 - b.pose);
  let armRy = 0;
  let armRz = (MIKAZUKI_DRAW_R.roll ?? 0) * b.pose;
  let lean = 0;
  let drop = 0;
  let blade = 0.001;
  if (p.anim === 'bow' && p.phase === 'active') armRz -= 0.25 * bump(p.k);
  else if (p.anim === 'iai') {
    // A crouch, the hand to the hilt at the left hip; the cut swept out to the right.
    drop = -0.35 * k;
    blade = p.phase === 'windup' && p.k < 0.6 ? 0.001 : 1;
    if (p.phase === 'windup') {
      armR = 0.7 * p.k;
      armRz = -0.9 * p.k;
    } else if (p.phase === 'active') {
      armR = 0.7 + 0.5 * p.k;
      armRz = -0.9 + 2.3 * p.k;
      armRy = -0.6 * p.k;
    } else {
      armR = 1.2 * (1 - p.k);
      armRz = 1.4 * (1 - p.k);
    }
  } else if (p.anim === 'dash') {
    lean = -0.22 * k;
    armL = -0.4 * k;
    armR = -0.4 * k;
  }
  shift(rig, 'hips', 0, drop + Math.abs(Math.sin(ph)) * 0.08 * g, 0);
  turn(rig, 'hips', lean);
  turn(rig, 'head', Math.sin(p.time * 0.5) * 0.04 - lean * 0.5, Math.sin(p.time * 0.3) * 0.12 * (1 - b.pose));
  turn(rig, 'armL', armL);
  turn(rig, 'armR', armR, armRy, armRz);
  rig.bones.blade?.scale.setScalar(blade);
  const legs = Math.sin(ph) * 0.45 * g;
  turn(rig, 'legL', legs - drop * 0.6);
  turn(rig, 'legR', -legs - drop * 0.6);
}

export const MIKAZUKI_SHAPE: BossShape = { build, pose, glow: GAP, shot: 0x2a2420 };
