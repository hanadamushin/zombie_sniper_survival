// B1: 福井 — 越前の暴竜, a great theropod: a deep body held level over two pillar legs, a heavy
// head with rows of teeth, small arms, a long tail for balance. Olive with dark stripes, a pale
// belly, yellow eyes. Its mouth opens wide to roar and to bite, and the red inside is the weak
// point (glowing). Bones: hips, neck, head, jaw, tail (two), arms, two legs.

import { bump, gaitAmount, gaitPhase, restPose, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const HIDE = 0x46522f;
const STRIPE = 0x2c331f;
const BELLY = 0x8a8661;
const TOOTH = 0xe8e0c8;
const EYE = 0xe0b020;
const MOUTH = 0xc8241a;
const CLAW = 0x2a2622;

/** The jaw drops this far at pose 1 (data/bosses/dino.ts jaw a1 / b1). */
const JAW = 0.7;

function build(r: RigBuilder): void {
  r.bone('hips', null, [0, 3.3, 0.6]);
  r.bone('neck', 'hips', [0, 3.9, -1.5]);
  r.bone('head', 'neck', [0, 4.6, -2.6]);
  r.bone('jaw', 'head', [0, 4.2, -2.8]);
  r.bone('tail', 'hips', [0, 3.3, 2.0]);
  r.bone('tail2', 'tail', [0, 2.9, 4.6]);
  r.bone('legL', null, [-0.95, 3.1, 0.6]);
  r.bone('legR', null, [0.95, 3.1, 0.6]);
  // Body: deep chest, the back ridge, stripes, the belly.
  r.ball('hips', [0, 3.45, 0], [1.3, 1.45, 2.3], HIDE, { seg: 14 });
  r.ball('hips', [0, 2.85, -0.3], [1.05, 0.85, 1.8], BELLY, { seg: 10 });
  for (let i = 0; i < 6; i++) {
    const z = -1.5 + i * 0.6;
    r.box('hips', [0, 4.85 - Math.abs(z) * 0.12, z], [0.2, 0.35, 0.35], STRIPE, { rx: 0.4 });
    for (const sx of [-1, 1]) r.box('hips', [sx * 1.15, 3.7, z], [0.15, 0.9, 0.22], STRIPE, { rz: sx * 0.35 });
  }
  // Little arms.
  for (const sx of [-1, 1]) {
    r.limb('hips', [sx * 0.8, 3.1, -1.4], [sx * 0.9, 2.5, -1.9], 0.18, 0.12, HIDE, { seg: 6 });
    r.cone('hips', [sx * 0.9, 2.5, -1.9], [sx * 0.9, 2.3, -2.2], 0.08, CLAW, { seg: 4 });
  }
  // Neck and head: the skull, brow ridges, eyes, nostrils, the upper teeth; the red mouth inside.
  r.limb('neck', [0, 3.8, -1.4], [0, 4.6, -2.6], 0.85, 0.6, HIDE, { seg: 10 });
  r.ball('head', [0, 4.75, -3.7], [0.6, 0.55, 1.3], HIDE, { seg: 12 });
  r.box('head', [0, 4.55, -4.2], [0.95, 0.3, 1.6], HIDE);
  for (const sx of [-1, 1]) {
    r.box('head', [sx * 0.42, 5.12, -3.1], [0.25, 0.15, 0.6], STRIPE);
    r.ball('head', [sx * 0.5, 4.95, -3.25], [0.12, 0.12, 0.1], EYE);
    for (let i = 0; i < 6; i++) r.cone('head', [sx * 0.4, 4.42, -3.2 - i * 0.3], [sx * 0.4, 4.15, -3.25 - i * 0.3], 0.07, TOOTH, { seg: 4 });
  }
  r.ball('head', [0, 4.25, -3.8], [0.42, 0.22, 0.95], MOUTH, { glow: true });
  // The lower jaw and its teeth.
  r.box('jaw', [0, 3.98, -3.85], [0.85, 0.28, 2.0], HIDE);
  r.box('jaw', [0, 3.86, -3.75], [0.7, 0.1, 1.8], BELLY);
  for (const sx of [-1, 1]) for (let i = 0; i < 5; i++) r.cone('jaw', [sx * 0.35, 4.1, -3.3 - i * 0.3], [sx * 0.35, 4.35, -3.35 - i * 0.3], 0.07, TOOTH, { seg: 4 });
  // Tail in two parts.
  r.limb('tail', [0, 3.5, 1.8], [0, 2.9, 4.6], 0.95, 0.5, HIDE, { seg: 10 });
  for (let i = 0; i < 3; i++) r.box('tail', [0, 3.8 - i * 0.25, 2.4 + i * 0.8], [0.15, 0.3, 0.3], STRIPE);
  r.limb('tail2', [0, 2.9, 4.6], [0, 2.4, 7.6], 0.5, 0.08, HIDE, { seg: 8 });
  // Legs: big thighs, shins, three-toed feet with claws.
  for (const [bone, x] of [['legL', -0.95], ['legR', 0.95]] as const) {
    r.ball(bone, [x, 2.6, 0.5], [0.6, 1.1, 0.9], HIDE, { seg: 10 });
    r.limb(bone, [x, 1.9, 0.6], [x, 0.4, 1.0], 0.42, 0.28, HIDE);
    r.box(bone, [x, 0.18, 0.4], [0.7, 0.36, 1.4], STRIPE);
    for (let c = -1; c <= 1; c++) r.cone(bone, [x + c * 0.22, 0.18, -0.3], [x + c * 0.28, 0.05, -0.75], 0.09, CLAW, { seg: 4 });
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 7);
  const g = Math.min(1.4, gaitAmount(b, 3.5));
  turn(rig, 'legL', Math.sin(ph) * 0.5 * g);
  turn(rig, 'legR', -Math.sin(ph) * 0.5 * g);
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  let neck = Math.sin(p.time * 1.1) * 0.04 + Math.sin(ph * 2) * 0.04 * g;
  let lean = 0;
  let tailY = Math.sin(p.time * 0.8 + ph * 0.5) * 0.15;
  if (p.anim === 'roar') neck += 0.35 * bump(k);
  else if (p.anim === 'bite') neck -= 0.35 * k;
  else if (p.anim === 'charge') lean = p.phase === 'windup' ? -0.12 * p.k : p.phase === 'active' ? -0.12 : 0;
  else if (p.anim === 'tail') tailY = p.phase === 'windup' ? -0.6 * p.k : p.phase === 'active' ? -0.6 + 2.0 * p.k : 1.4 * (1 - p.k);
  turn(rig, 'hips', lean);
  turn(rig, 'neck', neck);
  turn(rig, 'head', -neck * 0.5);
  turn(rig, 'jaw', -JAW * b.pose);
  turn(rig, 'tail', -lean * 0.5 + 0.05, tailY);
  turn(rig, 'tail2', 0.05, tailY * 0.8);
}

export const DINO_SHAPE: BossShape = { build, pose, glow: MOUTH };
