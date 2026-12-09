// B1: 熊本の月輪大熊 — a black bear the size of a lorry. Coarse black fur in a few shades, a brown
// muzzle, small dark eyes, round ears, claws. The pale crescent lies under its chest: hidden on all
// fours, facing you when it rears (the weak point; it glows faintly). No cheeks, no smile: an
// animal, not a mascot. Bones: hips (the torso rears about them), head, the four legs.

import { bump, gaitAmount, gaitPhase, restPose, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const FUR = 0x15151a;
const FUR2 = 0x1f1e24;
const FUR3 = 0x0c0c10;
const MUZZLE = 0x5b4636;
const NOSE = 0x070707;
const CLAW = 0xbdb6a6;
const EYE = 0x2a0d08;
const MOON = 0xf2ead2;

/** The torso rears this far about the hips at pose 1 (data/bosses/kuma.ts uses the same). */
const REAR = 1.15;

function build(r: RigBuilder): void {
  r.bone('hips', null, [0, 2.3, 1.9]);
  r.bone('head', 'hips', [0, 2.8, -2.4]);
  r.bone('armL', 'hips', [-1.1, 2.4, -1.8]);
  r.bone('armR', 'hips', [1.1, 2.4, -1.8]);
  r.bone('legL', null, [-1.0, 2.2, 1.9]);
  r.bone('legR', null, [1.0, 2.2, 1.9]);
  // Torso: a long body, the hump over the shoulders, the rump.
  r.ball('hips', [0, 2.5, 0.1], [1.6, 1.5, 2.6], FUR, { seg: 14 });
  r.ball('hips', [0, 3.15, -1.0], [1.35, 1.05, 1.4], FUR2, { seg: 12 });
  r.ball('hips', [0, 2.6, 1.8], [1.35, 1.25, 1.2], FUR3, { seg: 12 });
  // Shaggy tufts along the back and the flanks.
  for (let i = 0; i < 6; i++) {
    const z = -1.8 + i * 0.75;
    r.box('hips', [0, 3.75 - Math.abs(z + 0.6) * 0.18, z], [0.5, 0.35, 0.6], FUR3, { rx: 0.4 });
    for (const sx of [-1, 1]) r.box('hips', [sx * 1.45, 2.4, z], [0.3, 0.8, 0.55], i % 2 ? FUR3 : FUR2, { rz: sx * 0.25 });
  }
  r.ball('hips', [0, 2.2, 3.1], [0.35, 0.3, 0.3], FUR3); // tail
  // The crescent under the chest (weak point): a flat bright band, glowing.
  for (let i = 0; i < 7; i++) {
    const a = -1.2 + i * 0.4;
    r.box('hips', [Math.sin(a) * 0.62, 1.26, -1.6 - Math.cos(a) * 0.32 + 0.25], [0.36, 0.08, 0.2], MOON, { ry: a, glow: true });
  }
  // Head: skull, muzzle, nose, ears, eyes (small and dark), the jaw line.
  r.ball('head', [0, 2.95, -3.2], [0.85, 0.8, 0.95], FUR, { seg: 12 });
  r.ball('head', [0, 2.65, -4.0], [0.45, 0.4, 0.55], MUZZLE);
  r.ball('head', [0, 2.75, -4.5], [0.18, 0.14, 0.12], NOSE);
  r.box('head', [0, 2.3, -3.7], [0.6, 0.2, 0.7], FUR3);
  for (const sx of [-1, 1]) {
    r.ball('head', [sx * 0.6, 3.65, -2.95], [0.28, 0.3, 0.14], FUR3);
    r.ball('head', [sx * 0.38, 3.12, -3.95], [0.07, 0.06, 0.05], EYE);
  }
  // Legs: thick, with claws.
  for (const [bone, x, z] of [['armL', -1.1, -1.8], ['armR', 1.1, -1.8], ['legL', -1.0, 1.9], ['legR', 1.0, 1.9]] as const) {
    const top = bone.startsWith('arm') ? 2.4 : 2.2;
    r.limb(bone, [x, top, z], [x, 0.35, z], 0.62, 0.45, bone.startsWith('arm') ? FUR2 : FUR);
    r.ball(bone, [x, 0.25, z - 0.2], [0.5, 0.25, 0.62], FUR3);
    for (let c = -1; c <= 1; c++) r.cone(bone, [x + c * 0.2, 0.15, z - 0.7], [x + c * 0.22, 0.05, z - 1.05], 0.07, CLAW, { seg: 5 });
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 5.5);
  const g = Math.min(1, gaitAmount(b, 3));
  const swing = Math.sin(ph) * 0.55 * g;
  // Reared by the pose (the sim's), the front legs lifted with it.
  const rear = REAR * b.pose;
  turn(rig, 'hips', rear + Math.sin(ph * 2) * 0.03 * g);
  turn(rig, 'legL', -rear * 0.15 + swing * (1 - b.pose));
  turn(rig, 'legR', -rear * 0.15 - swing * (1 - b.pose));
  let armL = -swing * (1 - b.pose);
  let armR = swing * (1 - b.pose);
  let head = Math.sin(p.time * 1.3) * 0.04;
  if (p.anim === 'swipe') {
    // A paw from the right, swung across.
    const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
    armR = 1.2 * k;
    turn(rig, 'armR', armR, 0, -0.6 * k);
    turn(rig, 'armL', armL);
  } else if (p.anim === 'slam' || p.anim === 'roar') {
    // Standing: paws up during the windup, brought down on the blow.
    const up = p.phase === 'windup' ? Math.min(1, p.k * 1.4) : p.phase === 'active' ? 1 - p.k : 0;
    // (In the reared torso's frame "overhead" is about +2 rad from hanging.)
    armL = 1.9 * up;
    armR = 1.9 * up;
    if (p.anim === 'roar') head = 0.5 * bump(p.phase === 'active' ? p.k : p.phase === 'windup' ? p.k : 0);
    turn(rig, 'armL', armL * b.pose, 0, 0.3 * b.pose);
    turn(rig, 'armR', armR * b.pose, 0, -0.3 * b.pose);
  } else {
    turn(rig, 'armL', armL);
    turn(rig, 'armR', armR);
  }
  if (p.anim === 'charge' && p.phase === 'windup') head = -0.25 * p.k; // head down before the rush
  // Reared, the head bends forward a little to look ahead.
  turn(rig, 'head', head - rear * 0.3);
}

export const KUMA_SHAPE: BossShape = { build, pose, glow: MOON };
