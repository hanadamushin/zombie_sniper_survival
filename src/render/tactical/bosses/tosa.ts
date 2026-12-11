// B6: 高知 — 土佐の大闘犬: a Tosa fighting dog four and a half metres at the shoulder, a fawn-red coat,
// a deep chest, a black muzzle with heavy jowls, a dewlap, small dark folded ears, a thick tail; round
// its neck the thick white twisted rope of a champion, and a fringed apron of deep red and gold
// hanging over its chest between the forelegs. Rearing on its hind legs (pose 1 — data/bosses/tosa.ts
// TOSA_REAR) it bares the throat under the dewlap, which glows (the weak point). Bones: body (it rears
// about the hips), head, throat, two forelegs on the body, two hind legs, tail.

import { TOSA_REAR } from '../../../data/bosses/tosa.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const COAT = 0xa8582e;
const COAT2 = 0x8e4826;
const LIGHT = 0xc07a4a;
const MUZZLE = 0x1a1612;
const EAR = 0x3a2418;
const ROPE = 0xeeeae0;
const APRON = 0x6a1a3a;
const GOLD = 0xc8a040;
const THROAT = 0xff7050;
const CLAW = 0x2a2420;

function build(r: RigBuilder): void {
  r.bone('body', null, TOSA_REAR.pivot);
  r.bone('head', 'body', [0, 4.3, -2.4]);
  r.bone('throat', 'body', [0, 3.2, -2.75]);
  r.bone('tail', 'body', [0, 3.8, 2.9]);
  r.bone('legFL', 'body', [-0.8, 2.7, -1.4]);
  r.bone('legFR', 'body', [0.8, 2.7, -1.4]);
  r.bone('legBL', null, [-0.8, 2.7, 2.2]);
  r.bone('legBR', null, [0.8, 2.7, 2.2]);
  // The body: deep chest, powerful hindquarters.
  r.ball('body', [0, 3.35, 0.6], [1.35, 1.4, 2.5], COAT, { seg: 12 });
  r.ball('body', [0, 3.2, -1.4], [1.3, 1.55, 1.25], COAT2, { seg: 10 });
  r.limb('body', [0, 3.9, -1.7], [0, 4.4, -2.7], 1.05, 0.85, COAT, { seg: 8 });
  // The champion's rope round the neck and the fringed apron over the chest.
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    r.ball('body', [Math.cos(a) * 1.08, 4.05 + Math.sin(a) * 1.0, -2.15 + Math.sin(a) * 0.25], [0.3, 0.3, 0.3], ROPE, { seg: 5 });
  }
  r.box('body', [0, 2.35, -2.15], [1.25, 1.5, 0.12], APRON, { rx: 0.2 });
  r.box('body', [0, 1.62, -2.0], [1.3, 0.12, 0.14], GOLD, { rx: 0.2 });
  for (const x of [-0.45, 0, 0.45]) r.box('body', [x, 2.4, -2.24], [0.12, 1.1, 0.04], GOLD, { rx: 0.2 });
  // The dewlap and, under it, the throat (the weak point, shown as it rears).
  r.ball('body', [0, 3.55, -2.95], [0.62, 0.55, 0.45], LIGHT, { seg: 7 });
  r.ball('throat', [0, 3.2, -2.85], [0.5, 0.42, 0.25], THROAT, { glow: true, seg: 6 });
  // The head: broad skull, small folded ears, the black muzzle and heavy jowls.
  r.ball('head', [0, 4.55, -3.3], [0.85, 0.78, 0.95], COAT, { seg: 10 });
  r.ball('head', [0, 4.2, -4.1], [0.6, 0.5, 0.55], MUZZLE, { seg: 8 });
  r.ball('head', [0, 4.45, -4.6], [0.22, 0.15, 0.1], MUZZLE, { seg: 5 });
  for (const sx of [-1, 1]) {
    r.ball('head', [sx * 0.45, 3.9, -3.95], [0.32, 0.42, 0.42], COAT2, { seg: 6 });
    r.ball('head', [sx * 0.68, 5.05, -3.05], [0.28, 0.32, 0.12], EAR, { seg: 5, rz: sx * 0.6 });
    r.ball('head', [sx * 0.36, 4.85, -4.05], [0.09, 0.07, 0.05], MUZZLE, { seg: 4 });
  }
  r.box('head', [0, 5.05, -3.85], [0.7, 0.12, 0.3], COAT2);
  // Legs: thick, the paws broad, dark claws.
  for (const [bone, x, z] of [['legFL', -0.8, -1.4], ['legFR', 0.8, -1.4]] as const) {
    r.limb(bone, [x, 2.9, z], [x, 1.2, z - 0.1], 0.5, 0.38, COAT2, { seg: 7 });
    r.limb(bone, [x, 1.2, z - 0.1], [x, 0.3, z], 0.36, 0.32, COAT, { seg: 6 });
    r.ball(bone, [x, 0.22, z - 0.2], [0.45, 0.25, 0.55], COAT, { seg: 6 });
    for (const dx of [-0.22, 0, 0.22]) r.cone(bone, [x + dx, 0.15, z - 0.65], [x + dx, 0.05, z - 0.9], 0.07, CLAW, { seg: 3 });
  }
  for (const [bone, x] of [['legBL', -0.8], ['legBR', 0.8]] as const) {
    r.limb(bone, [x, 3.2, 2.2], [x, 1.6, 2.7], 0.62, 0.4, COAT2, { seg: 7 });
    r.limb(bone, [x, 1.6, 2.7], [x, 0.3, 2.4], 0.36, 0.3, COAT, { seg: 6 });
    r.ball(bone, [x, 0.22, 2.2], [0.42, 0.24, 0.5], COAT, { seg: 6 });
  }
  r.limb('tail', [0, 3.9, 2.9], [0, 2.5, 3.8], 0.28, 0.1, COAT, { seg: 5 });
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  rig.bones.throat!.scale.setScalar(Math.min(1, Math.max(0.001, (b.pose - 0.25) * 2)));
  const ph = gaitPhase(b, 5.5);
  const g = Math.min(1.8, gaitAmount(b, 2.8));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  let rear = TOSA_REAR.angle * b.pose;
  let head = 0;
  let shake = 0;
  let crouch = 0;
  let stampRoll = 0;
  let paws = 0;
  if (p.anim === 'pin' && p.phase === 'active') rear = TOSA_REAR.angle * (1 - p.k) - 0.12 * bump(p.k);
  else if (p.anim === 'bite' && p.phase === 'active') head = -0.35 * bump(p.k);
  else if (p.anim === 'shake' && p.phase === 'active') shake = Math.sin(p.k * Math.PI * 8) * 0.45;
  else if ((p.anim === 'lunge' || p.anim === 'amok') && p.phase === 'windup') crouch = 0.5 * p.k;
  else if (p.anim === 'shiko') {
    // A champion's stamp: up on the hind legs, a forepaw held high, then brought down hard.
    stampRoll = p.phase === 'windup' ? 0.2 * p.k : p.phase === 'active' ? 0.2 * (1 - p.k) : 0;
    paws = 0.6 * k;
  }
  if (b.pose > 0.3 && p.anim !== 'pin') paws = Math.max(paws, 0.4 * b.pose * (p.phase === 'idle' ? 0 : 1));
  shift(rig, 'body', 0, -crouch + Math.abs(Math.sin(ph)) * 0.12 * g, 0);
  turn(rig, 'body', rear - crouch * 0.1, Math.sin(ph) * 0.04 * g, stampRoll);
  turn(rig, 'head', head + Math.sin(p.time * 0.7) * 0.04 * (1 - b.pose), shake);
  turn(rig, 'tail', 0.4 + Math.sin(p.time * 2) * 0.1, Math.sin(ph) * 0.2 * g);
  const swing = Math.sin(ph) * 0.55 * g;
  turn(rig, 'legFL', swing - paws);
  turn(rig, 'legFR', -swing - paws * 0.4);
  turn(rig, 'legBL', -swing * (1 - b.pose));
  turn(rig, 'legBR', swing * (1 - b.pose));
}

export const TOSA_SHAPE: BossShape = { build, pose, glow: THROAT, shot: 0x6a5a48 };
