// B4: 新潟 — 越後の大錦鯉: a fancy carp eleven metres long, white with patches of deep red (緋) on the
// back and the head and small black (墨) spots, a round pink sucking mouth with two pairs of barbels,
// a pale dorsal fin, broad pectoral fins it heaves itself along on, a forked tail. Reared to leap
// (pose 1 — data/bosses/koi.ts KOI_REAR) its pale belly under the chin faces the front (the weak
// point, a soft glow). Bones: body (rears), head, lips, two pectoral fins, tail (stays on the
// ground), the tail fin.

import { KOI_REAR } from '../../../data/bosses/koi.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const WHITE = 0xe6e2d8;
const WHITE2 = 0xd4cec2;
const HI = 0xb4321c;
const HI2 = 0x962818;
const SUMI = 0x1e1c1a;
const FIN = 0xd8d0c2;
const LIP = 0xd89a8a;
const EYE = 0x161412;
const BELLY = 0xffe8d2;

function build(r: RigBuilder): void {
  r.bone('body', null, KOI_REAR.pivot);
  r.bone('head', 'body', [0, 1.7, -2.6]);
  r.bone('lips', 'head', [0, 1.5, -4.9]);
  r.bone('pecL', 'body', [-1.15, 0.9, -2.0]);
  r.bone('pecR', 'body', [1.15, 0.9, -2.0]);
  r.bone('tail', null, [0, 1.5, 2.6]);
  r.bone('fin', 'tail', [0, 1.55, 5.0]);
  // The body: white, a long red patch down the back, black spots.
  r.ball('body', [0, 1.65, 0.1], [1.35, 1.3, 3.1], WHITE, { seg: 14 });
  r.ball('body', [0, 1.05, 0.0], [1.15, 0.7, 2.8], WHITE2, { seg: 10 });
  r.ball('body', [0, 2.62, -0.6], [0.85, 0.36, 1.5], HI, { seg: 10 });
  r.ball('body', [0.25, 2.5, 1.5], [0.75, 0.32, 0.9], HI2, { seg: 8, rz: -0.3 });
  r.ball('body', [-0.85, 2.3, 0.6], [0.38, 0.22, 0.5], SUMI, { seg: 6, rz: 0.6 });
  r.ball('body', [0.8, 2.0, 2.1], [0.3, 0.2, 0.35], SUMI, { seg: 6, rz: -0.8 });
  r.ball('body', [-0.4, 2.65, 1.9], [0.25, 0.12, 0.3], SUMI, { seg: 6 });
  // A row of scales along each flank (a few raised edges to catch the light).
  for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) r.ball('body', [sx * 1.28, 1.75, -1.8 + i * 0.75], [0.1, 0.32, 0.36], WHITE2, { seg: 5 });
  r.box('body', [0, 3.05, 0.6], [0.1, 0.75, 2.4], FIN, { rx: -0.15 });
  // The pale belly under the chin (the weak point).
  r.ball('body', [0, 0.72, -3.0], [0.7, 0.38, 0.75], BELLY, { glow: true, seg: 10 });
  // The head: a red cap, small eyes, the barbels.
  r.ball('head', [0, 1.75, -3.55], [1.2, 1.12, 1.4], WHITE, { seg: 12 });
  r.ball('head', [0, 2.6, -3.5], [0.75, 0.32, 0.8], HI, { seg: 8 });
  for (const sx of [-1, 1]) {
    r.ball('head', [sx * 0.95, 1.95, -4.3], [0.16, 0.16, 0.14], EYE, { seg: 6 });
    r.limb('head', [sx * 0.35, 1.25, -4.85], [sx * 0.9, 0.7, -5.4], 0.07, 0.04, WHITE2, { seg: 4 });
    r.limb('head', [sx * 0.25, 1.15, -4.8], [sx * 0.45, 0.6, -5.15], 0.05, 0.03, WHITE2, { seg: 4 });
  }
  // The round mouth that sucks.
  r.limb('lips', [0, 1.5, -4.85], [0, 1.5, -5.3], 0.45, 0.42, LIP, { seg: 10 });
  r.limb('lips', [0, 1.5, -5.28], [0, 1.5, -5.32], 0.26, 0.26, EYE, { seg: 8 });
  // Pectoral fins: broad, pale, it heaves along on them.
  for (const [bone, sx] of [['pecL', -1], ['pecR', 1]] as const) r.ball(bone, [sx * 1.85, 0.45, -1.8], [0.95, 0.08, 0.6], FIN, { seg: 8, rz: sx * 0.3 });
  // The tail and its forked fin.
  r.ball('tail', [0, 1.5, 3.9], [0.95, 0.95, 1.6], WHITE, { seg: 10 });
  r.ball('tail', [0, 2.15, 3.7], [0.6, 0.3, 0.7], HI, { seg: 8 });
  r.box('fin', [0, 2.2, 5.6], [0.08, 1.6, 1.3], FIN, { rx: -0.55 });
  r.box('fin', [0, 0.95, 5.6], [0.08, 1.6, 1.3], FIN, { rx: 0.55 });
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 4.5);
  const g = Math.min(1.4, gaitAmount(b, 2));
  // It heaves along: the fins paddle, the body sways, the tail sweeps.
  const sway = Math.sin(ph) * 0.06 * g + Math.sin(p.time * 0.9) * 0.02;
  let tail = Math.sin(ph - 1) * 0.35 * g + Math.sin(p.time * 1.3) * 0.12;
  let roll = 0;
  let hop = 0;
  let lips = 0;
  if (p.anim === 'leap' && p.phase === 'active') {
    // Up in a long arc and down onto its prey, the tail beating.
    hop = 4.5 * bump(p.k);
    tail = Math.sin(p.time * 16) * 0.4;
  } else if (p.anim === 'slap') {
    const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 - p.k : 0;
    roll = 0.5 * k;
    tail = p.phase === 'windup' ? 0.9 * p.k : p.phase === 'active' ? 0.9 - 2.2 * p.k : p.phase === 'recover' ? -1.3 * (1 - p.k) : 0;
  } else if (p.anim === 'suck' || p.anim === 'gravel') {
    lips = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  }
  turn(rig, 'body', KOI_REAR.angle * b.pose, sway, roll);
  shift(rig, 'body', 0, hop, 0);
  shift(rig, 'tail', 0, hop, 0);
  turn(rig, 'head', Math.sin(p.time * 0.7) * 0.03, -sway * 1.2);
  shift(rig, 'lips', 0, 0, -0.35 * lips);
  rig.bones.lips?.scale.setScalar(1 + 0.35 * lips);
  const paddle = Math.sin(ph) * 0.4 * g;
  turn(rig, 'pecL', 0, paddle, 0.2 * b.pose);
  turn(rig, 'pecR', 0, -paddle, -0.2 * b.pose);
  turn(rig, 'tail', 0, tail, roll);
  turn(rig, 'fin', 0, tail * 1.3);
}

export const KOI_SHAPE: BossShape = { build, pose, glow: BELLY, shot: 0x8a8274 };
