// B5: 京都 — 京の九尾狐: a fox four metres at the shoulder, pale gold with a darker back, a white
// throat and cheeks, dark stockings, narrow eyes, and nine long tails tipped white; three blue-white
// fox-fires drift round it. Casting (pose 1 — data/bosses/kitsune.ts KITSUNE_FAN, KITSUNE_HEAD) it
// lowers its head and swings the nine tails up into a fan over its back; at the heart of the fan
// the fire gathers (the weak point). No shrine gate, no jewel, no mask. Bones: body, head, jaw,
// tails (the fan) and core, the fires, four legs.

import { KITSUNE_FAN, KITSUNE_HEAD } from '../../../data/bosses/kitsune.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const GOLD = 0xc49a5a;
const BACK = 0x8a6234;
const WHITE = 0xe6dcc6;
const DARK = 0x2e2218;
const EYE = 0x1a1208;
const FIRE = 0xa8e0ff;

function build(r: RigBuilder): void {
  r.bone('body', null, [0, 2.9, 0]);
  r.bone('head', 'body', KITSUNE_HEAD.pivot);
  r.bone('jaw', 'head', [0, 3.95, -4.3]);
  r.bone('tails', 'body', KITSUNE_FAN.pivot);
  r.bone('core', 'tails', [0, 3.6, 5.2]);
  r.bone('fires', null, [0, 0, 0]);
  r.bone('legFL', null, [-0.55, 2.5, -1.6]);
  r.bone('legFR', null, [0.55, 2.5, -1.6]);
  r.bone('legBL', null, [-0.55, 2.5, 1.9]);
  r.bone('legBR', null, [0.55, 2.5, 1.9]);
  // The body: a long lean barrel, the darker back, the white chest.
  r.ball('body', [0, 2.9, 0.2], [0.95, 1.0, 2.4], GOLD, { seg: 12 });
  r.ball('body', [0, 3.45, 0.2], [0.65, 0.45, 2.1], BACK, { seg: 8 });
  r.ball('body', [0, 3.05, -1.9], [0.85, 1.05, 0.9], WHITE, { seg: 10 });
  // Neck and head: a long snout, white cheeks, pointed ears with dark backs, narrow eyes.
  r.limb('head', [0, 3.2, -2.2], [0, 3.95, -3.3], 0.62, 0.48, GOLD, { seg: 8 });
  r.ball('head', [0, 4.2, -3.9], [0.6, 0.55, 0.7], GOLD, { seg: 10 });
  r.ball('head', [0, 3.95, -4.0], [0.62, 0.35, 0.55], WHITE, { seg: 8 });
  r.cone('head', [0, 4.1, -4.35], [0, 3.95, -5.35], 0.3, GOLD, { seg: 6 });
  r.ball('head', [0, 3.98, -5.3], [0.1, 0.09, 0.09], EYE, { seg: 4 });
  for (const sx of [-1, 1]) {
    r.cone('head', [sx * 0.33, 4.55, -3.75], [sx * 0.48, 5.45, -3.6], 0.26, GOLD, { seg: 4 });
    r.cone('head', [sx * 0.36, 4.62, -3.66], [sx * 0.48, 5.4, -3.55], 0.17, DARK, { seg: 4 });
    r.box('head', [sx * 0.3, 4.32, -4.5], [0.26, 0.06, 0.08], EYE, { rz: sx * 0.35 });
  }
  r.box('jaw', [0, 3.8, -4.75], [0.32, 0.12, 0.9], WHITE);
  // Legs: gold above, dark stockings below.
  for (const [bone, x, z] of [['legFL', -0.55, -1.6], ['legFR', 0.55, -1.6], ['legBL', -0.55, 1.9], ['legBR', 0.55, 1.9]] as const) {
    r.limb(bone, [x, 2.6, z], [x, 1.2, z + 0.1], 0.32, 0.22, GOLD, { seg: 6 });
    r.limb(bone, [x, 1.2, z + 0.1], [x, 0.2, z - 0.05], 0.2, 0.15, DARK, { seg: 6 });
    r.ball(bone, [x, 0.15, z - 0.25], [0.2, 0.13, 0.3], DARK, { seg: 5 });
  }
  // Nine tails trailing back in a spread (swung up into a fan at pose 1), white tipped.
  for (let i = 0; i < 9; i++) {
    // Radiating from the root: a fan when swung up.
    const t = (i - 4) * 0.19;
    const at = (d: number, y: number): [number, number, number] => [Math.sin(t) * d, y, 2.7 + Math.cos(t) * d];
    const sag = Math.abs(i - 4) * 0.1;
    r.limb('tails', at(0.1, 3.0), at(2.4, 3.2 - sag), 0.3, 0.62, GOLD, { seg: 6 });
    r.limb('tails', at(2.4, 3.2 - sag), at(4.6, 2.8 - sag), 0.62, 0.42, i % 2 ? GOLD : BACK, { seg: 6 });
    r.cone('tails', at(4.6, 2.8 - sag), at(5.7, 2.65 - sag), 0.42, WHITE, { seg: 6 });
  }
  // The heart of the fan where the fire gathers (the weak point).
  r.ball('core', [0, 3.6, 5.2], [0.55, 0.55, 0.55], FIRE, { glow: true, seg: 8 });
  // Three fox-fires drifting round it.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    r.ball('fires', [Math.cos(a) * 3.2, 4.5 + i * 0.4, Math.sin(a) * 3.2], [0.22, 0.32, 0.22], FIRE, { glow: true, seg: 5 });
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  rig.bones.core!.scale.setScalar(Math.min(1, Math.max(0.001, (b.pose - 0.25) * 2)));
  const ph = gaitPhase(b, 4.5);
  const g = Math.min(1.6, gaitAmount(b, 3));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  let lean = 0;
  let jaw = 0;
  let lunge = 0;
  let sway = Math.sin(p.time * 1.3) * 0.05 * (1 - b.pose);
  if (p.anim === 'bite') {
    jaw = p.phase === 'windup' ? 0.5 * p.k : p.phase === 'active' ? 0.5 * (1 - p.k) : 0;
    lunge = p.phase === 'active' ? -0.8 * bump(p.k) : 0;
  } else if (p.anim === 'pounce') {
    lean = p.phase === 'windup' ? -0.15 * p.k : p.phase === 'active' ? 0.25 * bump(p.k) : 0;
  } else if ((p.anim === 'foxfire' || p.anim === 'ninefold') && p.phase === 'active') {
    sway = Math.sin(p.time * 9) * 0.08;
  }
  const bob = Math.abs(Math.sin(ph)) * 0.12 * g + (p.anim === 'pounce' && p.phase === 'active' ? 1.2 * bump(p.k) : 0);
  shift(rig, 'body', 0, bob, lunge);
  turn(rig, 'body', lean);
  turn(rig, 'head', KITSUNE_HEAD.angle * b.pose + Math.sin(p.time * 0.9) * 0.03 * (1 - b.pose));
  turn(rig, 'jaw', jaw);
  turn(rig, 'tails', KITSUNE_FAN.angle * b.pose + Math.sin(p.time * 1.1) * 0.06 * (1 - b.pose), 0, sway);
  turn(rig, 'fires', 0, p.time * 0.8);
  shift(rig, 'fires', 0, Math.sin(p.time * 1.7) * 0.3 + bob, 0);
  const swing = Math.sin(ph) * 0.55 * g;
  turn(rig, 'legFL', swing + (p.anim === 'pounce' ? -0.7 * k : 0));
  turn(rig, 'legBR', swing);
  turn(rig, 'legFR', -swing + (p.anim === 'pounce' ? -0.7 * k : 0));
  turn(rig, 'legBL', -swing);
}

export const KITSUNE_SHAPE: BossShape = { build, pose, glow: FIRE, shot: FIRE };
