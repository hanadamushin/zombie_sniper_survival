// B5: 滋賀 — 信楽の大狸: a Shigaraki-ware raccoon dog eight metres tall — rough orange-brown clay with
// runs of ash-green glaze, a straw hat, a dark mask round small stern eyes (no smile, no big eyes),
// a sake flask hanging from its right hand, an account book in its left, a round belly, a thick
// banded tail. Leaning back to drum (pose 1 — data/bosses/tanuki.ts TANUKI_DRUM) the crack across
// its belly opens on the glow of the kiln inside (the weak point). From half health the hat is
// gone in shards and the crack has split wide, glowing for good. Bones: feet, body, head, hat,
// armL, armR, flask, leaf, crack, tail.

import { TANUKI_DRUM } from '../../../data/bosses/tanuki.ts';
import { bump, gaitAmount, gaitPhase, restPose, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const CLAY = 0x7e4a26;
const BELLY = 0xb27c46;
const CLAY2 = 0x7a4420;
const GLAZE = 0x6a7046;
const PALE = 0xc49a68;
const MASK = 0x3a2616;
const STRAW = 0xa48a4e;
const FLASK = 0x6a4628;
const BOOK = 0x8a7a58;
const LEAF = 0x3e6a2a;
const KILN = 0xff7a2a;

function build(r: RigBuilder): void {
  r.bone('feet', null, [0, 0.6, 0.2]);
  r.bone('body', null, TANUKI_DRUM.pivot);
  r.bone('head', 'body', [0, 5.4, -0.1]);
  r.bone('hat', 'head', [0, 7.3, -0.1]);
  r.bone('leaf', 'head', [0, 7.4, -0.1]);
  r.bone('armL', 'body', [-1.9, 4.8, -0.2]);
  r.bone('armR', 'body', [1.9, 4.8, -0.2]);
  r.bone('flask', 'armR', [2.5, 2.6, -1.5]);
  r.bone('crack', 'body', [0.3, 3.2, -2.3]);
  r.bone('tail', 'body', [0, 1.8, 1.6]);
  // Short legs and broad feet.
  for (const sx of [-1, 1]) {
    r.limb('feet', [sx * 0.8, 1.5, 0.2], [sx * 0.9, 0.35, 0], 0.7, 0.6, CLAY, { seg: 8 });
    r.ball('feet', [sx * 0.9, 0.25, -0.4], [0.62, 0.3, 0.85], CLAY2, { seg: 8 });
  }
  // The belly and the body, runs of glaze over the clay.
  r.ball('body', [0, 4.6, 0.3], [1.8, 1.6, 1.6], CLAY, { seg: 10 });
  r.ball('body', [0, 3.0, -0.4], [2.0, 2.0, 2.0], BELLY, { seg: 14 });
  r.ball('body', [-1.3, 5.3, 0.2], [0.55, 0.9, 0.55], GLAZE, { seg: 6 });
  r.ball('body', [1.35, 5.1, 0.5], [0.5, 1.0, 0.5], GLAZE, { seg: 6 });
  r.ball('body', [0, 5.9, 0.9], [0.9, 0.5, 0.7], GLAZE, { seg: 6 });
  // The tail, banded.
  r.limb('tail', [0, 1.8, 1.6], [0, 0.6, 3.0], 0.7, 0.55, CLAY, { seg: 8 });
  r.limb('tail', [0, 0.6, 3.0], [0, 0.3, 3.8], 0.55, 0.3, MASK, { seg: 8 });
  // The head: a pale muzzle, a dark mask round small eyes, small ears.
  r.ball('head', [0, 6.3, -0.2], [1.25, 1.15, 1.15], CLAY, { seg: 12 });
  r.cone('head', [0, 6.0, -0.9], [0, 5.9, -1.95], 0.5, PALE, { seg: 8 });
  r.ball('head', [0, 5.92, -1.92], [0.18, 0.14, 0.12], MASK, { seg: 5 });
  for (const sx of [-1, 1]) {
    r.ball('head', [sx * 0.5, 6.45, -1.0], [0.36, 0.24, 0.12], MASK, { seg: 6, rz: sx * 0.3 });
    r.ball('head', [sx * 0.48, 6.47, -1.1], [0.09, 0.06, 0.05], 0x0a0806, { seg: 4 });
    r.cone('head', [sx * 0.75, 7.0, -0.3], [sx * 0.9, 7.5, -0.3], 0.28, CLAY2, { seg: 4 });
  }
  // The straw hat (gone at half health).
  r.limb('hat', [0, 7.15, 0.1], [0, 7.95, -0.05], 2.2, 0.15, STRAW, { seg: 14 });
  r.limb('hat', [0, 7.08, 0.1], [0, 7.18, 0.1], 2.22, 2.22, CLAY2, { seg: 14 });
  // The leaf it puts on its head to call the dead.
  r.ball('leaf', [0, 7.55, -0.2], [0.55, 0.06, 0.32], LEAF, { seg: 5 });
  // Arms: the account book in the left hand, the flask hanging from the right.
  for (const [bone, sx] of [['armL', -1], ['armR', 1]] as const) {
    r.limb(bone, [sx * 1.9, 4.8, -0.2], [sx * 2.4, 2.9, -1.3], 0.6, 0.48, CLAY, { seg: 8 });
    r.ball(bone, [sx * 2.45, 2.75, -1.45], [0.5, 0.45, 0.5], CLAY2, { seg: 7 });
  }
  r.box('armL', [-2.65, 2.5, -1.75], [0.25, 1.15, 0.8], BOOK, { rx: 0.2 });
  r.box('armL', [-2.79, 2.55, -1.75], [0.02, 0.7, 0.25], MASK, { rx: 0.2 });
  r.ball('flask', [2.5, 1.85, -1.55], [0.48, 0.62, 0.48], FLASK, { seg: 8 });
  r.limb('flask', [2.5, 2.4, -1.55], [2.5, 2.85, -1.55], 0.2, 0.15, FLASK, { seg: 6 });
  r.box('flask', [2.5, 1.85, -2.02], [0.4, 0.5, 0.04], PALE);
  // The crack across the belly, the kiln glowing inside (the weak point).
  r.stroke('crack', -0.3, 3.9, 0.2, 3.3, -2.28, 0.14, KILN, { glow: true, d: 0.12 });
  r.stroke('crack', 0.2, 3.3, 0.6, 3.1, -2.3, 0.14, KILN, { glow: true, d: 0.12 });
  r.stroke('crack', 0.6, 3.1, 0.5, 2.5, -2.3, 0.14, KILN, { glow: true, d: 0.12 });
  r.stroke('crack', 0.6, 3.1, 1.0, 2.8, -2.2, 0.1, KILN, { glow: true, d: 0.12 });
  r.ball('crack', [0.3, 3.2, -2.05], [0.45, 0.55, 0.3], KILN, { glow: true, seg: 6 });
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const broken = b.phase >= 1;
  // The crack glows only while it can be hit: leaning back to drum, or split wide from half health.
  rig.bones.crack!.scale.setScalar(broken ? 1.25 : Math.min(1, Math.max(0.001, (b.pose - 0.25) * 2)));
  if (broken) rig.bones.hat!.scale.setScalar(0.001);
  const ph = gaitPhase(b, 2.4);
  const g = Math.min(1.4, gaitAmount(b, 1.8));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  let armL = 0;
  let armR = 0;
  let rollL = 0;
  let rollR = 0;
  let nod = Math.sin(p.time * 0.8) * 0.03;
  rig.bones.leaf!.scale.setScalar(p.anim === 'leaf' && p.phase !== 'recover' && k > 0.2 ? 1 : 0.001);
  if (p.anim === 'drum' && (p.phase === 'windup' || p.phase === 'active')) {
    // Both hands beat the belly.
    const beat = p.phase === 'active' ? Math.abs(Math.sin(p.time * 22)) : p.k;
    rollL = -0.45 * beat;
    rollR = 0.45 * beat;
    armL = -0.5 * k;
    armR = -0.5 * k;
  } else if (p.anim === 'throw') {
    // The right arm back over the shoulder, then over and forward.
    armR = p.phase === 'windup' ? 2.4 * p.k : p.phase === 'active' ? 2.4 - 3.2 * p.k : p.phase === 'recover' ? -0.8 * (1 - p.k) : 0;
    if (p.phase === 'active' || (p.phase === 'recover' && p.k < 0.6)) rig.bones.flask!.scale.setScalar(0.001);
  } else if (p.anim === 'leaf') {
    armL = 2.6 * k;
    rollL = 0.3 * k;
    nod = -0.15 * k;
  } else if (p.anim === 'shards') {
    rollL = -0.4 * k;
    rollR = 0.4 * k;
  }
  const waddle = Math.sin(ph) * 0.06 * g;
  turn(rig, 'body', TANUKI_DRUM.angle * b.pose + (p.phase === 'active' && p.anim === 'drum' ? Math.sin(p.time * 22) * 0.02 : 0), 0, waddle);
  turn(rig, 'head', nod);
  turn(rig, 'armL', armL, 0, rollL);
  turn(rig, 'armR', armR, 0, rollR);
  turn(rig, 'tail', Math.sin(p.time * 1.1) * 0.08 + bump(k) * 0.1);
  turn(rig, 'feet', 0, 0, -waddle * 0.5);
}

export const TANUKI_SHAPE: BossShape = { build, pose, glow: KILN, shot: 0x6a4628 };
