// B7: 長崎 — 龍踊りの大龍: the festival's dragon, thirty metres long — a head with a long snout, a red
// mane, two antlered horns, long whiskers and a golden jewel in its jaws; a long body of green and gold
// scales over a pale belly, swung from side to side and rising towards a tail of red and gold fins;
// under each bend a pole it walks on, ending in the hands of no one. Along its back, on the outside of
// each bend, a lamp in a red housing: one burns at a time (the weak point), the tail's first, then
// one after another towards the head as it is hurt, and last the jewel (data/bosses/jaodori.ts
// JAODORI_LAMPS / JAODORI_JEWEL — the same shares). Pose 1 (JAODORI_REAR): the head reared up.
// Bones: body, neck (the head), the four poles, the four lamps and the jewel's glow.

import { JAODORI_BENDS, JAODORI_JEWEL, JAODORI_LAMPS, JAODORI_REAR } from '../../../data/bosses/jaodori.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const SCALE = 0x2e6a3c;
const SCALE2 = 0x245630;
const GOLD = 0xc8a040;
const BELLY = 0xd8cfb0;
const MANE = 0xa82a22;
const HORN = 0xd8ccb0;
const POLE = 0x6a5038;
const HOUSING = 0x7a1a16;
const DARK = 0x1a1412;
const LIGHT = 0xffd070;

function build(r: RigBuilder): void {
  r.bone('body', null, [0, 0, 0]);
  r.bone('neck', 'body', JAODORI_REAR.pivot);
  JAODORI_BENDS.slice(1, 5).forEach((p, i) => r.bone(`pole${i + 1}`, 'body', [p[0], p[1] - 0.9, p[2]]));
  JAODORI_LAMPS.forEach((l, i) => r.bone(`lamp${4 - i}`, 'body', l.at));
  r.bone('jewel', 'neck', [0, 5.0, -5.55]);
  // The long body: scaled tubes between the bends, a pale belly under them, gold fins along the top.
  for (let i = 0; i < JAODORI_BENDS.length - 1; i++) {
    const a = JAODORI_BENDS[i]!;
    const b = JAODORI_BENDS[i + 1]!;
    const ra = i === 4 ? 0.85 : 1.0;
    const rb = i === 4 ? 0.35 : 1.0;
    r.limb('body', a, b, ra, rb, i % 2 ? SCALE2 : SCALE, { seg: 8 });
    r.limb('body', [a[0], a[1] - 0.35, a[2]], [b[0], b[1] - 0.35, b[2]], ra * 0.8, rb * 0.8, BELLY, { seg: 6 });
    for (const t of [0.25, 0.5, 0.75]) {
      const c: [number, number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      const rr = ra + (rb - ra) * t;
      r.cone('body', [c[0], c[1] + rr * 0.8, c[2]], [c[0], c[1] + rr + 0.65, c[2] + 0.35], 0.28, GOLD, { seg: 3 });
    }
    if (i > 0) r.ball('body', a, [1.05, 1.05, 1.05], i % 2 ? SCALE : SCALE2, { seg: 8 });
  }
  // The tail's fins.
  const tip = JAODORI_BENDS[JAODORI_BENDS.length - 1]!;
  for (const [dx, dy, c] of [[0.9, 0.5, MANE], [-0.9, 0.5, GOLD], [0, 1.1, MANE]] as const) {
    r.cone('body', [tip[0], tip[1], tip[2] - 0.3], [tip[0] + dx, tip[1] + dy, tip[2] + 1.6], 0.35, c, { seg: 3 });
  }
  // The poles it goes on, under each bend.
  JAODORI_BENDS.slice(1, 5).forEach((p, i) => {
    r.limb(`pole${i + 1}`, [p[0], 0.2, p[2]], [p[0], p[1] - 0.9, p[2]], 0.18, 0.15, POLE, { seg: 5 });
    r.ball(`pole${i + 1}`, [p[0], 0.25, p[2]], [0.3, 0.25, 0.3], DARK, { seg: 5 });
  });
  // The lamps: a red housing on the body, and the light (shown only while it burns).
  JAODORI_LAMPS.forEach((l, i) => {
    const out = Math.sign(l.at[0]);
    r.limb('body', [l.at[0] - out * 0.7, l.at[1] - 0.9, l.at[2]], [l.at[0], l.at[1] - 0.2, l.at[2]], 0.15, 0.15, HOUSING, { seg: 4 });
    r.ball('body', [l.at[0], l.at[1] - 0.15, l.at[2]], [0.62, 0.35, 0.62], HOUSING, { seg: 6 });
    r.ball(`lamp${4 - i}`, l.at, [0.55, 0.6, 0.55], LIGHT, { glow: true, seg: 7 });
  });
  // The head: neck, long snout, jaw, mane, horns, whiskers, eyes; the jewel in its jaws.
  r.limb('neck', [0, 5.6, 0], [0, 5.6, -2.8], 1.0, 0.95, SCALE, { seg: 8 });
  r.limb('neck', [0, 5.25, 0], [0, 5.2, -2.8], 0.8, 0.75, BELLY, { seg: 6 });
  r.ball('neck', [0, 5.8, -3.9], [1.15, 1.0, 1.35], SCALE, { seg: 9 });
  r.limb('neck', [0, 5.9, -4.6], [0, 5.7, -6.3], 0.75, 0.5, SCALE2, { seg: 7 });
  r.limb('neck', [0, 4.75, -4.4], [0, 4.6, -6.0], 0.55, 0.35, BELLY, { seg: 6 });
  r.box('neck', [0, 6.2, -5.4], [1.3, 0.2, 1.6], GOLD);
  for (const sx of [-1, 1]) {
    r.ball('neck', [sx * 0.75, 6.3, -4.7], [0.2, 0.16, 0.12], LIGHT, { seg: 5 });
    r.cone('neck', [sx * 0.5, 6.6, -3.6], [sx * 1.0, 8.0, -2.6], 0.18, HORN, { seg: 4 });
    r.cone('neck', [sx * 0.8, 7.4, -3.0], [sx * 1.5, 7.9, -2.9], 0.08, HORN, { seg: 3 });
    r.limb('neck', [sx * 0.45, 5.4, -6.2], [sx * 2.0, 5.0, -7.4], 0.07, 0.03, GOLD, { seg: 3 });
    r.limb('neck', [sx * 2.0, 5.0, -7.4], [sx * 2.9, 5.4, -6.8], 0.03, 0.02, GOLD, { seg: 3 });
  }
  for (const [x, y, z] of [[-0.9, 6.6, -2.6], [0.9, 6.6, -2.6], [0, 6.9, -2.2], [-1.1, 5.7, -2.4], [1.1, 5.7, -2.4], [0, 6.5, -1.2]] as const) {
    r.cone('neck', [x * 0.6, y - 0.2, z], [x * 1.5, y + 0.6, z + 1.6], 0.35, MANE, { seg: 3 });
  }
  r.ball('jewel', [0, 5.0, -5.55], [0.5, 0.5, 0.5], LIGHT, { glow: true, seg: 8 });
  r.ball('neck', [0, 5.0, -5.55], [0.42, 0.42, 0.42], GOLD, { seg: 6 });
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  // Which light burns: the same bands as the data (a body in a unit test has no health: the first).
  const share = b.maxHp > 0 ? b.hp / b.maxHp : 1;
  JAODORI_LAMPS.forEach((l, i) => rig.bones[`lamp${4 - i}`]!.scale.setScalar(share > l.above && share <= l.below ? 1 : 0.001));
  rig.bones.jewel!.scale.setScalar(share <= JAODORI_JEWEL ? 1 : 0.001);
  const ph = gaitPhase(b, 4.5);
  const g = Math.min(1.5, gaitAmount(b, 2.6));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  let rear = JAODORI_REAR.angle * b.pose;
  let sway = Math.sin(p.time * 0.9) * 0.04;
  let lift = 0;
  if (p.anim === 'snap' && p.phase === 'active') rear = JAODORI_REAR.angle * (1 - p.k) - 0.3 * bump(p.k);
  else if (p.anim === 'sweep') sway = p.phase === 'windup' ? -0.25 * p.k : p.phase === 'active' ? -0.25 + 0.6 * p.k : 0.35 * (1 - p.k);
  else if (p.anim === 'shake') sway = Math.sin(p.time * 16) * 0.06 * k;
  else if (p.anim === 'chase' && p.phase === 'active') sway = Math.sin(p.time * 5) * 0.08;
  if (p.anim === 'shake') lift = 0.4 * k;
  shift(rig, 'body', 0, lift + Math.abs(Math.sin(ph)) * 0.25 * g, 0);
  turn(rig, 'body', 0, sway, 0);
  turn(rig, 'neck', rear, Math.sin(p.time * 0.7) * 0.06 * (1 - b.pose), 0);
  for (let i = 1; i <= 4; i++) turn(rig, `pole${i}`, Math.sin(ph + i * 1.6) * 0.3 * g, 0, 0);
}

export const JAODORI_SHAPE: BossShape = { build, pose, glow: LIGHT, shot: 0xffa040 };
