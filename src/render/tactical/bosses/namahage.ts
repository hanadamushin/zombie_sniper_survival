// B2: 秋田 — 男鹿の大なまはげ: a red demon's mask (heavy black brows, small gilded eyes, a red nose,
// fangs over a shut jaw, two pale horns, a shock of black hair), a cape of straw hanging in layers
// from the shoulders to the knees, straw on the arms and legs, straw boots. A great wooden kitchen
// knife in the right hand, a wooden bucket in the left. It throws its head back to howl (pose 1 —
// data/bosses/namahage.ts NAMAHAGE_HOWL): the jaw drops and the throat glows red (the weak point).
// A folk mask of the Oga peninsula, not any character: no smile, small eyes. Bones: hips (the body
// and the cape), head, jaw, two arms, two legs.

import { NAMAHAGE_HOWL } from '../../../data/bosses/namahage.ts';
import { bump, gaitAmount, gaitPhase, restPose, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const STRAW = 0xa48a52;
const STRAW2 = 0x8a7240;
const STRAW3 = 0x6e5a30;
const MASK = 0x8e2418;
const MASK2 = 0x6e1a12;
const HAIR = 0x1a1816;
const HORN = 0xd6cdb6;
const EYE = 0xc49a38;
const PUPIL = 0x120c08;
const FANG = 0xe6dcc4;
const THROAT = 0xff5a2a;
const HAND = 0x6a2216;
const BLADE = 0x9a958c;
const BLADE2 = 0x5a564f;
const WOOD = 0x6e4a2a;
const HOOP = 0x2a2420;

function build(r: RigBuilder): void {
  r.bone('hips', null, [0, 3.2, 0.2]);
  r.bone('head', 'hips', NAMAHAGE_HOWL.pivot);
  r.bone('jaw', 'head', [0, 6.0, -0.75]);
  r.bone('armR', 'hips', [1.5, 5.4, 0]);
  r.bone('armL', 'hips', [-1.5, 5.4, 0]);
  r.bone('legL', null, [-0.7, 2.9, 0.2]);
  r.bone('legR', null, [0.7, 2.9, 0.2]);
  // The body under the straw, the mantle over the shoulders, the skirt of the cape.
  r.limb('hips', [0, 2.6, 0.2], [0, 5.4, 0.1], 1.15, 1.25, STRAW3, { seg: 10 });
  r.limb('hips', [0, 6.0, 0.1], [0, 4.6, 0.15], 0.55, 1.9, STRAW, { seg: 14 });
  r.limb('hips', [0, 4.0, 0.2], [0, 2.1, 0.25], 1.35, 1.95, STRAW2, { seg: 14 });
  // Hanging layers of straw, ragged.
  for (const [y, rad, len, n] of [[5.0, 1.75, 1.2, 22], [4.0, 1.6, 1.3, 20], [2.9, 1.85, 1.3, 22]] as const) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + y;
      const l = len * (0.8 + 0.4 * (((i * 7) % 5) / 5));
      r.box('hips', [Math.sin(a) * rad, y - l / 2, 0.15 + Math.cos(a) * rad], [0.22, l, 0.07], i % 3 === 0 ? STRAW3 : i % 2 ? STRAW : STRAW2, { ry: a, rx: 0.12 });
    }
  }
  // The mask: face, brows, eyes, nose, the upper lip with its fangs, horns, hair.
  r.ball('head', [0, 6.45, -0.45], [0.85, 0.95, 0.8], MASK, { seg: 12 });
  r.ball('head', [0, 6.1, -0.95], [0.6, 0.35, 0.35], MASK2);
  for (const sx of [-1, 1]) {
    r.box('head', [sx * 0.35, 6.95, -1.15], [0.55, 0.2, 0.2], HAIR, { rz: sx * 0.35 });
    r.ball('head', [sx * 0.33, 6.72, -1.12], [0.14, 0.13, 0.1], EYE);
    r.ball('head', [sx * 0.33, 6.72, -1.21], [0.06, 0.06, 0.03], PUPIL);
    r.cone('head', [sx * 0.42, 7.2, -0.6], [sx * 0.78, 7.95, -0.85], 0.17, HORN, { seg: 6 });
    r.cone('head', [sx * 0.28, 6.08, -1.18], [sx * 0.3, 5.75, -1.22], 0.07, FANG, { seg: 4 });
  }
  r.ball('head', [0, 6.48, -1.25], [0.18, 0.16, 0.14], MASK2);
  for (let i = 0; i < 9; i++) {
    const a = -1.6 + (i / 8) * 3.2;
    r.cone('head', [Math.sin(a) * 0.7, 7.0, -0.2 + Math.cos(a) * 0.45], [Math.sin(a) * 1.25, 6.4 - Math.abs(a) * 0.25, 0.3 + Math.cos(a) * 0.6], 0.3, HAIR, { seg: 5 });
  }
  r.ball('head', [0, 7.15, 0.0], [0.75, 0.4, 0.7], HAIR, { seg: 8 });
  // The throat, glowing (weak point), seen once the jaw drops.
  r.ball('head', [0, 5.88, -0.98], [0.38, 0.28, 0.25], THROAT, { glow: true, seg: 8 });
  // The jaw, shut over it at rest, lower fangs up.
  r.box('jaw', [0, 5.72, -0.98], [0.95, 0.4, 0.6], MASK);
  for (const sx of [-1, 1]) r.cone('jaw', [sx * 0.3, 5.88, -1.22], [sx * 0.3, 6.1, -1.24], 0.06, FANG, { seg: 4 });
  // Arms in straw sleeves, dark red hands; the knife in the right, the bucket in the left.
  for (const [bone, sx] of [['armR', 1], ['armL', -1]] as const) {
    r.limb(bone, [sx * 1.5, 5.4, 0], [sx * 1.7, 3.0, -0.4], 0.5, 0.42, STRAW2, { seg: 8 });
    r.ball(bone, [sx * 1.72, 2.8, -0.45], [0.3, 0.32, 0.3], HAND);
  }
  r.limb('armR', [1.72, 2.55, -0.4], [1.72, 3.05, -0.5], 0.09, 0.09, WOOD, { seg: 5 });
  r.box('armR', [1.72, 2.8, -1.65], [0.1, 0.75, 2.2], BLADE);
  r.box('armR', [1.72, 3.12, -1.65], [0.12, 0.1, 2.2], BLADE2);
  r.limb('armL', [-1.75, 1.6, -0.5], [-1.75, 2.4, -0.5], 0.5, 0.55, WOOD, { seg: 10 });
  for (const y of [1.75, 2.25]) r.limb('armL', [-1.75, y - 0.04, -0.5], [-1.75, y + 0.04, -0.5], 0.56, 0.56, HOOP, { seg: 10 });
  r.box('armL', [-1.75, 2.75, -0.5], [0.08, 0.7, 0.08], WOOD);
  // Legs in straw, straw boots.
  for (const [bone, x] of [['legL', -0.7], ['legR', 0.7]] as const) {
    r.limb(bone, [x, 2.9, 0.2], [x, 0.5, 0.2], 0.5, 0.45, STRAW2, { seg: 8 });
    r.box(bone, [x, 0.25, 0.0], [0.75, 0.5, 1.1], STRAW3);
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 5);
  const g = Math.min(1.5, gaitAmount(b, 3));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  const legL = Math.sin(ph) * 0.5 * g;
  let legR = -Math.sin(ph) * 0.5 * g;
  let armR = -Math.sin(ph) * 0.35 * g;
  let armL = Math.sin(ph) * 0.35 * g;
  let armRz = 0;
  let armLz = 0;
  let lean = 0;
  let spin = 0;
  if (p.anim === 'chop') {
    // The knife up over the head, then brought down.
    armR = p.phase === 'windup' ? 2.7 * p.k : p.phase === 'active' ? 2.7 - 2.2 * p.k : p.phase === 'recover' ? 0.5 * (1 - p.k) : 0;
    lean = p.phase === 'active' ? -0.15 : 0;
  } else if (p.anim === 'stamp') {
    legR = p.phase === 'windup' ? 1.1 * p.k : p.phase === 'active' ? 1.1 * (1 - p.k * 3) : 0;
    armRz = 0.7 * k;
    armLz = -0.7 * k;
  } else if (p.anim === 'rush') {
    lean = -0.3 * k;
    armR = -0.6 * k;
    armL = -0.6 * k;
  } else if (p.anim === 'howl') {
    // Arms flung wide as the head goes back.
    armRz = 1.0 * bump(k * 0.5 + 0.25);
    armLz = -1.0 * bump(k * 0.5 + 0.25);
    armR = 0.4 * k;
    armL = 0.4 * k;
  } else if (p.anim === 'whirl') {
    armRz = 1.4 * k;
    armLz = -1.0 * k;
    spin = p.phase === 'active' ? p.k * Math.PI * 2 : 0;
  }
  turn(rig, 'hips', lean, spin);
  turn(rig, 'head', NAMAHAGE_HOWL.angle * b.pose + Math.sin(p.time * 1.7) * 0.05 * (1 - b.pose), Math.sin(p.time * 0.8) * 0.2 * (1 - b.pose));
  turn(rig, 'jaw', -0.55 * b.pose);
  turn(rig, 'armR', armR, 0, armRz);
  turn(rig, 'armL', armL, 0, armLz);
  turn(rig, 'legL', legL);
  turn(rig, 'legR', legR);
}

export const NAMAHAGE_SHAPE: BossShape = { build, pose, glow: THROAT };
