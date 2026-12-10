// B2: 青森 — ねぶたの大武者, the paper warrior of a festival float on its wooden cart: washi over a
// frame of bamboo and wire, painted in red, indigo, green and white with heavy black outlines, lit
// from within (the panels glow). A fierce painted face under a red headband and a black topknot,
// shoulder plates, a great sword raised in the right hand, the left hand spread. In its belly, in a
// black ring of frame, the lamp that lights it burns white-hot (the weak point). Bones: the cart
// (it rolls), the body (leans forward at pose 1 — data/bosses/nebuta.ts NEBUTA_LEAN), the head,
// the two arms.

import { NEBUTA_LEAN } from '../../../data/bosses/nebuta.ts';
import { bump, gaitAmount, gaitPhase, restPose, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const WOOD = 0x4a3526;
const WOOD2 = 0x6a4a30;
const WHEEL = 0x1d1a18;
const INK = 0x141110;
const RED = 0xc8402e;
const INDIGO = 0x3a62a8;
const GREEN = 0x3f8a52;
const WHITE = 0xece3cc;
const SKIN = 0xf0c896;
const GOLD = 0xe0b84a;
const BLADE = 0xd9e0e6;
const LAMP = 0xfff3b8;

function build(r: RigBuilder): void {
  r.bone('cart', null, [0, 0.6, 0]);
  r.bone('body', 'cart', NEBUTA_LEAN.pivot);
  r.bone('head', 'body', [0, 6.2, -0.3]);
  r.bone('armR', 'body', [2.0, 5.6, -0.2]);
  r.bone('armL', 'body', [-2.0, 5.6, -0.2]);
  // The cart: a deck of timbers on four black wheels, a red fringe round it.
  r.box('cart', [0, 0.95, 0.3], [4.4, 0.7, 5.0], WOOD);
  r.box('cart', [0, 1.35, 0.3], [4.6, 0.12, 5.2], WOOD2);
  for (const [x, z] of [[-2.3, -1.6], [2.3, -1.6], [-2.3, 2.1], [2.3, 2.1]] as const) r.limb('cart', [x - 0.2, 0.55, z], [x + 0.2, 0.55, z], 0.55, 0.55, WHEEL, { seg: 10 });
  for (let i = 0; i < 6; i++) r.box('cart', [-2.0 + i * 0.8, 0.62, -2.0], [0.55, 0.35, 0.05], RED, { glow: true });
  // Lower body: the hakama, indigo with white patterning, flaring over the deck.
  r.ball('body', [0, 2.75, 0.3], [2.2, 1.15, 1.8], INDIGO, { glow: true, seg: 12 });
  for (const sx of [-1, 1]) r.box('body', [sx * 1.3, 2.7, -1.25], [0.7, 0.9, 0.08], WHITE, { glow: true, rz: sx * 0.3 });
  // Torso: red armour panels over the chest, a green belt, black frame lines between the panels.
  r.ball('body', [0, 4.45, 0.0], [2.05, 1.7, 1.45], RED, { glow: true, seg: 12 });
  r.box('body', [0, 3.35, 0.0], [3.6, 0.35, 2.7], GREEN, { glow: true });
  for (const sx of [-1, 1]) {
    r.box('body', [sx * 0.95, 4.9, -1.25], [1.3, 1.1, 0.1], WHITE, { glow: true, rz: sx * -0.12 });
    r.box('body', [sx * 0.95, 4.9, -1.31], [1.36, 0.08, 0.06], INK, { rz: sx * -0.12 });
    r.box('body', [sx * 0.33, 4.9, -1.31], [0.08, 1.1, 0.06], INK);
    // Shoulder plates: green, white edging.
    r.box('body', [sx * 2.25, 5.25, -0.05], [0.9, 1.5, 1.7], GREEN, { glow: true, rz: sx * 0.25 });
    r.box('body', [sx * 2.45, 4.45, -0.05], [0.95, 0.14, 1.75], WHITE, { glow: true, rz: sx * 0.25 });
  }
  // The lamp in the belly (weak point): a white-hot flame in a black ring of frame.
  r.ball('body', [0, 3.9, -1.5], [0.5, 0.5, 0.3], LAMP, { glow: true, seg: 10 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    r.box('body', [Math.cos(a) * 0.62, 3.9 + Math.sin(a) * 0.62, -1.47], [0.42, 0.1, 0.1], INK, { rz: a + Math.PI / 2 });
  }
  // Head: a painted face (fierce brows, narrowed eyes, open mouth with teeth, a black beard), a red
  // headband, the black topknot.
  r.ball('head', [0, 6.9, -0.5], [1.15, 1.25, 1.05], SKIN, { glow: true, seg: 12 });
  r.box('head', [0, 7.55, -0.5], [2.3, 0.3, 2.1], RED, { glow: true });
  r.ball('head', [0, 7.95, 0.35], [0.7, 0.55, 0.6], INK);
  r.cone('head', [0, 8.3, 0.4], [0, 9.0, 0.9], 0.25, INK, { seg: 6 });
  for (const sx of [-1, 1]) {
    r.box('head', [sx * 0.45, 7.25, -1.42], [0.75, 0.16, 0.12], INK, { rz: sx * 0.35 });
    r.box('head', [sx * 0.42, 7.0, -1.45], [0.42, 0.18, 0.08], WHITE, { glow: true, rz: sx * 0.15 });
    r.box('head', [sx * 0.42, 7.0, -1.5], [0.12, 0.14, 0.04], INK);
    r.box('head', [sx * 0.75, 6.35, -1.2], [0.25, 0.7, 0.15], INK, { rz: sx * 0.4 });
  }
  r.box('head', [0, 6.45, -1.45], [0.75, 0.35, 0.12], INK);
  r.box('head', [0, 6.58, -1.5], [0.6, 0.08, 0.06], WHITE, { glow: true });
  r.cone('head', [0, 6.0, -1.25], [0, 5.4, -1.35], 0.35, INK, { seg: 6 });
  // Right arm: a red sleeve, a fist round the hilt of the great sword raised up and forward.
  r.limb('armR', [2.0, 5.6, -0.2], [2.6, 4.0, -1.8], 0.55, 0.45, RED, { glow: true });
  r.ball('armR', [2.6, 3.95, -1.9], [0.45, 0.45, 0.45], SKIN, { glow: true });
  r.limb('armR', [2.6, 3.4, -1.7], [2.6, 4.6, -2.1], 0.14, 0.14, INK);
  r.box('armR', [2.6, 4.7, -2.15], [0.8, 0.12, 0.5], GOLD, { glow: true });
  r.limb('armR', [2.6, 4.8, -2.2], [2.6, 10.2, -3.9], 0.18, 0.06, BLADE, { glow: true, seg: 4 });
  // Left arm: an indigo sleeve, the hand spread, fingers out.
  r.limb('armL', [-2.0, 5.6, -0.2], [-2.8, 5.0, -1.8], 0.55, 0.45, INDIGO, { glow: true });
  r.ball('armL', [-2.85, 5.0, -1.95], [0.42, 0.5, 0.25], SKIN, { glow: true });
  for (let f = -2; f <= 2; f++) r.cone('armL', [-2.85 + f * 0.15, 5.3, -2.0], [-2.85 + f * 0.3, 5.95, -2.1], 0.08, SKIN, { glow: true, seg: 4 });
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 6);
  const g = Math.min(1.2, gaitAmount(b, 2.6));
  // The cart rolls with a sway; the body leans by the pose (the sim's).
  let roll = Math.sin(ph) * 0.03 * g;
  turn(rig, 'cart', 0, 0, roll);
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  let armR = 0;
  let armRy = 0;
  let armL = Math.sin(p.time * 0.9) * 0.05;
  let head = Math.sin(p.time * 0.6) * 0.05;
  let headY = Math.sin(p.time * 0.35) * 0.2;
  if (p.anim === 'slash') {
    // The sword drawn back over the right shoulder, then swung across the front.
    armRy = p.phase === 'windup' ? 0.9 * p.k : p.phase === 'active' ? 0.9 - 2.4 * p.k : p.phase === 'recover' ? -1.5 * (1 - p.k) : 0;
    armR = 0.5 * k;
  } else if (p.anim === 'thrust') {
    // The point brought down level and driven forward.
    armR = -0.9 * k;
    head = -0.2 * k;
  } else if (p.anim === 'dance') {
    // The float sways as the dancers do; the arms up.
    roll = Math.sin(p.time * 6) * 0.08 * k;
    turn(rig, 'cart', 0, 0, roll);
    armL = 1.2 * bump(k);
    armR = 0.4 * bump(k);
  } else if (p.anim === 'sparks') {
    // A shudder through the frame.
    roll = Math.sin(p.time * 25) * 0.05 * k;
    turn(rig, 'cart', 0, 0, roll);
    headY = Math.sin(p.time * 12) * 0.3 * k;
  }
  turn(rig, 'body', NEBUTA_LEAN.angle * b.pose);
  turn(rig, 'head', head - NEBUTA_LEAN.angle * b.pose * 0.4, headY);
  turn(rig, 'armR', armR, armRy);
  turn(rig, 'armL', armL, 0, -0.3 * (p.anim === 'dance' ? bump(k) : 0));
}

export const NEBUTA_SHAPE: BossShape = { build, pose, glow: LAMP, shot: 0xffa040 };
