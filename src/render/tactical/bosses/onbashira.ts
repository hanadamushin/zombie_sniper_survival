// B4: 長野 — 信濃の御柱巨人: a hunched mountain giant ten metres tall, weathered brown skin, a shaggy
// head and a grey-black beard, rough hemp clothes, a straw cape over the shoulders, a thick straw rope
// for a belt — holding across its body, in both fists, a great fir log stripped pale of its bark,
// bound round with straw ropes, the root end still clotted with earth. It lifts the log overhead
// (pose 1 — data/bosses/onbashira.ts ONBASHIRA_LIFT) and throws its head back (ONBASHIRA_HEAD): the
// throat under the beard shows, flushed and glowing (the weak point). Bones: hips, head, arms (the
// two arms and the log together), two legs.

import { ONBASHIRA_HEAD, ONBASHIRA_LIFT } from '../../../data/bosses/onbashira.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const SKIN = 0x7e5e44;
const SKIN2 = 0x6a4c36;
const HEMP = 0x7c7462;
const HEMP2 = 0x6a6252;
const STRAW = 0xa08a58;
const ROPE = 0xc2a868;
const HAIR = 0x2a2622;
const WOOD = 0xd6c6a2;
const KNOT = 0x8a7454;
const EARTH = 0x4a3a2a;
const THROAT = 0xe06a48;

function build(r: RigBuilder): void {
  r.bone('hips', null, [0, 4.0, 0.3]);
  r.bone('head', 'hips', ONBASHIRA_HEAD.pivot);
  r.bone('arms', 'hips', ONBASHIRA_LIFT.pivot);
  r.bone('legL', null, [-0.8, 4.0, 0.3]);
  r.bone('legR', null, [0.8, 4.0, 0.3]);
  // The body, hunched: hemp clothes, a straw cape over the shoulders, the rope belt.
  r.limb('hips', [0, 3.8, 0.35], [0, 7.3, 0.25], 1.3, 1.45, HEMP, { seg: 10 });
  r.ball('hips', [0, 7.4, 0.3], [1.55, 0.75, 1.25], STRAW, { seg: 10 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    r.box('hips', [Math.cos(a) * 1.45, 6.6, 0.3 + Math.sin(a) * 1.2], [0.42, 1.2, 0.1], STRAW, { ry: -a + Math.PI / 2, rx: 0.12 });
  }
  r.limb('hips', [0, 4.35, 0.35], [0, 4.7, 0.35], 1.42, 1.42, ROPE, { seg: 10 });
  r.box('hips', [0, 3.7, 0.35], [2.4, 1.0, 1.9], HEMP2);
  // The throat under the beard (the weak point) and the neck.
  r.limb('hips', [0, 7.6, 0.1], [0, 8.6, 0.1], 0.55, 0.5, SKIN2, { seg: 8 });
  r.ball('hips', [0, 8.3, -0.72], [0.4, 0.35, 0.3], THROAT, { glow: true, seg: 8 });
  // The head: shaggy hair, a heavy brow, small deep eyes, the beard hanging over the throat.
  r.ball('head', [0, 9.1, -0.25], [0.72, 0.78, 0.72], SKIN, { seg: 10 });
  r.ball('head', [0, 9.45, 0.05], [0.85, 0.7, 0.85], HAIR, { seg: 10 });
  r.box('head', [0, 9.3, -0.88], [0.95, 0.18, 0.2], SKIN2);
  for (const sx of [-1, 1]) r.ball('head', [sx * 0.27, 9.15, -0.88], [0.09, 0.07, 0.05], HAIR, { seg: 5 });
  r.ball('head', [0, 8.88, -0.86], [0.18, 0.22, 0.2], SKIN2, { seg: 6 });
  r.cone('head', [0, 8.65, -0.7], [0, 7.75, -0.95], 0.62, HAIR, { seg: 8 });
  // The arms and the log they hold across.
  for (const sx of [-1, 1]) {
    r.limb('arms', [sx * 1.5, 7.6, 0.2], [sx * 1.4, 6.0, -0.6], 0.55, 0.45, SKIN, { seg: 8 });
    r.limb('arms', [sx * 1.4, 6.0, -0.6], [sx * 1.3, 4.7, -1.5], 0.45, 0.4, SKIN, { seg: 8 });
    r.ball('arms', [sx * 1.3, 4.55, -1.6], [0.5, 0.5, 0.5], SKIN2, { seg: 8 });
  }
  r.limb('arms', [-7, 4.5, -1.7], [6.4, 4.5, -1.7], 0.5, 0.65, WOOD, { seg: 10 });
  for (const x of [-5.5, -3.2, -0.2, 2.6, 4.9]) r.limb('arms', [x, 4.5, -1.7], [x + 0.35, 4.5, -1.7], 0.6 + x * 0.006, 0.6 + x * 0.006, ROPE, { seg: 10 });
  for (const [x, y, z] of [[-4.2, 4.95, -1.6], [-1.5, 4.1, -1.9], [1.6, 4.95, -1.45], [3.8, 4.05, -1.9]] as const) r.ball('arms', [x, y, z], [0.18, 0.18, 0.18], KNOT, { seg: 5 });
  // The root end: lumps of earth, root stubs.
  r.ball('arms', [6.6, 4.5, -1.7], [0.7, 0.95, 0.95], EARTH, { seg: 8 });
  for (const [dy, dz] of [[0.7, 0.4], [-0.6, -0.5], [0.1, -0.9], [-0.4, 0.7]] as const) r.cone('arms', [6.8, 4.5 + dy * 0.6, -1.7 + dz * 0.6], [7.6, 4.5 + dy * 1.6, -1.7 + dz * 1.6], 0.18, KNOT, { seg: 4 });
  // A trailing end of straw rope.
  r.limb('arms', [-0.2, 4.0, -1.8], [-0.8, 0.1, -0.4], 0.07, 0.07, ROPE, { seg: 4 });
  // Legs: wrapped shins, bare feet.
  for (const [bone, x] of [['legL', -0.8], ['legR', 0.8]] as const) {
    r.limb(bone, [x, 4.0, 0.3], [x, 0.5, 0.3], 0.62, 0.5, HEMP2, { seg: 8 });
    for (let i = 0; i < 4; i++) r.limb(bone, [x, 0.8 + i * 0.4, 0.3], [x, 1.0 + i * 0.4, 0.3], 0.56, 0.56, STRAW, { seg: 8 });
    r.box(bone, [x, 0.22, -0.05], [0.85, 0.44, 1.5], SKIN2);
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 5);
  const g = Math.min(1.4, gaitAmount(b, 2.2));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  let lift = ONBASHIRA_LIFT.angle * b.pose;
  let yaw = 0;
  let hunch = Math.sin(p.time * 0.6) * 0.02;
  let twist = 0;
  let drop = 0;
  if (p.anim === 'swing') {
    // The log back over one shoulder, then flat across the street.
    yaw = p.phase === 'windup' ? 1.1 * p.k : p.phase === 'active' ? 1.1 - 2.4 * p.k : p.phase === 'recover' ? -1.3 * (1 - p.k) : 0;
    twist = yaw * 0.4;
    lift = 0.25 * k;
  } else if (p.anim === 'drop' && p.phase === 'active') {
    lift = ONBASHIRA_LIFT.angle * (1 - p.k) + 0.4 * p.k;
    hunch = 0.25 * p.k;
    drop = -0.3 * bump(p.k);
  } else if (p.anim === 'ram') {
    // Levelled like a ram: the log turned to point ahead.
    yaw = 1.45 * k;
    lift = 0.35 * k;
    hunch = 0.3 * k;
  } else if (p.anim === 'clods' && p.phase === 'active') {
    yaw = p.time * 9;
  }
  shift(rig, 'hips', 0, drop + Math.abs(Math.sin(ph)) * 0.1 * g, 0);
  turn(rig, 'hips', hunch, twist);
  turn(rig, 'head', ONBASHIRA_HEAD.angle * b.pose - hunch * 0.6 + Math.sin(p.time * 0.5) * 0.03 * (1 - b.pose));
  turn(rig, 'arms', lift, yaw);
  const legs = Math.sin(ph) * 0.4 * g;
  turn(rig, 'legL', legs - drop);
  turn(rig, 'legR', -legs - drop);
}

export const ONBASHIRA_SHAPE: BossShape = { build, pose, glow: THROAT, shot: 0x4a3a2a };
