// B6: 島根 — 八岐の大蛇: a coiled body like a low hill of dark green-black scales, moss and young cedars
// on its back, eight tails splayed behind; eight necks out of the front of it, each with a long snake's
// head and eyes as red as ground cherries, the heads lying low before it like a fence. Behind them,
// where the necks join, the red belly glows (the weak point). In pose 1 (data/bosses/orochi.ts
// OROCHI_REAR) all the necks rear up. Each neck is gone when the body's health falls below its share
// (OROCHI_CUT, the data's `hpAbove`): only a raw stump is left. Bones: body, the necks together, one
// bone per neck (with its head), the tails.

import { OROCHI_CUT, OROCHI_NECKS, OROCHI_REAR, orochiBase, orochiHead } from '../../../data/bosses/orochi.ts';
import { bump, gaitAmount, gaitPhase, restPose, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const SCALE = 0x2c3324;
const SCALE2 = 0x3a4230;
const MOSS = 0x4a5a2a;
const CEDAR = 0x1f3a22;
const BARK = 0x4a3a2a;
const RED = 0x7a2a1c;
const BELLY = 0xe0502a;
const EYE = 0xc0281a;
const JAW = 0x5a5a40;
const RAW = 0x6a1a12;

function build(r: RigBuilder): void {
  r.bone('body', null, [0, 2.2, 1.5]);
  r.bone('necks', 'body', OROCHI_REAR.pivot);
  OROCHI_NECKS.forEach((_, i) => r.bone(`n${i + 1}`, 'necks', orochiBase(i)));
  r.bone('tails', 'body', [0, 1.5, 4.5]);
  // The coils: a low hill of scales, moss and young cedars on its back, the red of its underside at the front.
  r.ball('body', [0, 2.1, 1.8], [2.7, 2.0, 3.2], SCALE, { seg: 14 });
  r.ball('body', [-1.6, 1.2, 3.8], [1.5, 1.1, 2.0], SCALE2, { seg: 8 });
  r.ball('body', [1.6, 1.1, 0.4], [1.4, 1.0, 1.8], SCALE2, { seg: 8 });
  r.ball('body', [0, 1.3, -0.6], [2.0, 0.9, 1.4], RED, { seg: 8 });
  for (const [x, z] of [[-1.0, 1.0], [0.9, 2.4], [-0.4, 3.4], [1.3, 0.6]] as const) r.ball('body', [x, 3.85, z], [0.9, 0.3, 0.8], MOSS, { seg: 6 });
  for (const [x, z, h] of [[-0.9, 1.6, 2.2], [0.7, 2.8, 1.8], [-0.2, 3.6, 1.6], [1.1, 0.9, 1.4]] as const) {
    r.limb('body', [x, 3.7, z], [x, 4.2, z], 0.1, 0.08, BARK, { seg: 4 });
    r.cone('body', [x, 4.1, z], [x, 4.1 + h, z], 0.45, CEDAR, { seg: 5 });
  }
  // Where the necks join: the red belly (the weak point).
  r.ball('body', [0, 1.7, -2.1], [1.1, 0.95, 0.95], BELLY, { glow: true, seg: 10 });
  // Stumps (what is left of a neck once it is gone).
  for (let i = 0; i < OROCHI_NECKS.length; i++) {
    const base = orochiBase(i);
    r.limb('body', base, [base[0] * 1.08, 2.6, -2.75], 0.5, 0.46, SCALE2, { seg: 6 });
    r.ball('body', [base[0] * 1.08, 2.6, -2.78], [0.42, 0.42, 0.12], RAW, { seg: 5, rx: 0.5 });
  }
  // The necks and heads.
  for (let i = 0; i < OROCHI_NECKS.length; i++) {
    const bone = `n${i + 1}`;
    const base = orochiBase(i);
    const head = orochiHead(i);
    r.limb(bone, base, [head[0], head[1] + 0.2, head[2] + 0.6], 0.5, 0.42, i % 2 ? SCALE : SCALE2, { seg: 6 });
    r.ball(bone, [head[0], head[1] + 0.1, head[2] - 0.1], [0.55, 0.45, 0.9], SCALE2, { seg: 8 });
    r.ball(bone, [head[0], head[1] - 0.22, head[2] - 0.25], [0.45, 0.2, 0.75], JAW, { seg: 6 });
    for (const sx of [-1, 1]) r.ball(bone, [head[0] + sx * 0.33, head[1] + 0.32, head[2] - 0.55], [0.12, 0.1, 0.12], EYE, { seg: 5 });
  }
  // Eight tails splayed behind.
  for (let i = 0; i < 8; i++) {
    const a = ((i - 3.5) / 3.5) * 0.9;
    r.cone('tails', [Math.sin(a) * 1.6, 1.1, 4.4 + Math.cos(a) * 0.6], [Math.sin(a) * 5.0, 0.3, 4.6 + Math.cos(a) * 4.6], 0.45, i % 2 ? SCALE : SCALE2, { seg: 5 });
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const share = b.maxHp > 0 ? b.hp / b.maxHp : 1;
  const ph = gaitPhase(b, 6);
  const g = Math.min(1.4, gaitAmount(b, 2.0));
  let rear = OROCHI_REAR.angle * b.pose;
  let tails = Math.sin(p.time * 0.7) * 0.08;
  if (p.anim === 'bites' && p.phase === 'active') rear -= 1.7 * bump(p.k);
  else if (p.anim === 'venom' && p.phase === 'active') rear += 0.15 * bump(p.k);
  else if (p.anim === 'tails' && p.phase === 'active') tails = Math.sin(p.k * Math.PI * 3) * 0.9;
  else if (p.anim === 'rush' && p.phase === 'active') rear -= 0.1;
  turn(rig, 'body', 0, Math.sin(ph) * 0.05 * g);
  turn(rig, 'necks', rear);
  turn(rig, 'tails', 0, tails);
  // Each neck sways on its own at rest, and is gone below its share of the health.
  for (let i = 0; i < OROCHI_NECKS.length; i++) {
    const bone = `n${i + 1}`;
    if (share <= OROCHI_CUT[i]!) rig.bones[bone]!.scale.setScalar(0.001);
    turn(rig, bone, Math.sin(p.time * 1.1 + i * 1.7) * 0.05 * (1 - b.pose), Math.sin(p.time * 0.9 + i * 1.3) * 0.12 * (1 - b.pose));
  }
}

export const OROCHI_SHAPE: BossShape = { build, pose, glow: BELLY, shot: 0x2a2a1e };
