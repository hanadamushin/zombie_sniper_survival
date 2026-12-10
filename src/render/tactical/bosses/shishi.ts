// B3: 神奈川 — 中華街の大獅子: the lion of the New Year dance in the Chinatown streets grown into a beast.
// A great head of red lacquer and gold with a single horn, a round mirror on the brow (the weak
// point, a pale glint), big eyes under fringed lids that blink, a red nose, a hinged lower jaw with a
// white beard, ears and a ring of white fur round the face. The body is a long cloth of red with rows
// of gold scales and a fringe of white and gold fur along both sides; four shaggy gold legs, white
// paws, a tufted tail. A folk costume grown wild, not a mascot. Pose 1 (data/bosses/shishi.ts
// SHISHI_HEAD) rears the head. Bones: body, head, jaw, lids, four legs, tail.

import { SHISHI_HEAD } from '../../../data/bosses/shishi.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const RED = 0xae2a22;
const RED2 = 0x861e18;
const GOLD = 0xc8a040;
const GOLD2 = 0xa88430;
const FUR = 0xe6e0d0;
const GREEN = 0x2e6248;
const BLACK = 0x1a1614;
const MIRROR = 0xdcecff;

const LEGS = [['legFL', -0.9, -1.5], ['legFR', 0.9, -1.5], ['legBL', -0.9, 2.6], ['legBR', 0.9, 2.6]] as const;

function build(r: RigBuilder): void {
  r.bone('body', null, [0, 2.6, 0.5]);
  r.bone('head', 'body', SHISHI_HEAD.pivot);
  r.bone('jaw', 'head', [0, 3.25, -4.2]);
  r.bone('lids', 'head', [0, 4.4, -5.0]);
  r.bone('tail', 'body', [0, 2.8, 3.9]);
  for (const [name, x, z] of LEGS) r.bone(name, 'body', [x, 2.2, z]);
  // The body: a long red cloth, rows of gold scales on the back, a fringe of fur down each side.
  r.ball('body', [0, 2.75, 0.8], [1.5, 1.25, 3.3], RED, { seg: 14 });
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 7; i++) {
      const z = -1.6 + i * 0.8 + (row % 2) * 0.4;
      const x = (row - 1) * 0.65;
      r.ball('body', [x, 3.95 - Math.abs(x) * 0.25, z], [0.3, 0.06, 0.3], i % 2 ? GOLD : GOLD2, { seg: 6, rz: -x * 0.5 });
    }
  }
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 11; i++) {
      const z = -1.9 + i * 0.55;
      r.box('body', [sx * 1.42, 1.55, z], [0.1, 0.8, 0.5], i % 2 ? FUR : GOLD, { rz: sx * 0.12 });
    }
    r.box('body', [sx * 1.5, 2.0, 0.8], [0.06, 0.16, 6.2], GREEN);
  }
  // The head: red and gold, a single horn, the mirror on the brow, a ring of white fur.
  r.ball('head', [0, 3.9, -3.9], [1.55, 1.35, 1.4], RED, { seg: 14 });
  r.ball('head', [0, 4.65, -4.6], [1.1, 0.6, 0.62], GOLD2, { seg: 10 });
  r.cone('head', [0, 5.05, -4.4], [0, 5.95, -4.95], 0.28, GOLD, { seg: 6 });
  r.limb('head', [0, 4.6, -5.18], [0, 4.6, -5.28], 0.52, 0.52, GOLD, { seg: 14 });
  r.ball('head', [0, 4.6, -5.3], [0.42, 0.42, 0.07], MIRROR, { glow: true, seg: 12 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    r.ball('head', [Math.cos(a) * 1.55, 3.9 + Math.sin(a) * 1.4, -3.3], [0.42, 0.42, 0.3], FUR, { seg: 6 });
  }
  for (const sx of [-1, 1]) {
    // Eyes: white with a black pupil, a green rim; ears gold with fur.
    r.ball('head', [sx * 0.75, 4.15, -4.95], [0.4, 0.36, 0.25], GREEN, { seg: 8 });
    r.ball('head', [sx * 0.75, 4.15, -5.02], [0.34, 0.3, 0.22], FUR, { seg: 8 });
    r.ball('head', [sx * 0.75, 4.12, -5.2], [0.15, 0.15, 0.06], BLACK, { seg: 6 });
    r.ball('head', [sx * 1.25, 4.85, -3.55], [0.42, 0.25, 0.32], GOLD, { seg: 8 });
    r.ball('head', [sx * 1.38, 4.95, -3.5], [0.25, 0.18, 0.2], FUR, { seg: 6 });
    // The lids: red with a fringe, raised (they drop to blink).
    r.ball('lids', [sx * 0.75, 4.55, -5.0], [0.44, 0.2, 0.3], RED2, { seg: 8 });
    for (const dx of [-0.25, -0.08, 0.08, 0.25]) r.box('lids', [sx * 0.75 + dx, 4.4, -5.22], [0.06, 0.22, 0.04], FUR);
  }
  r.ball('head', [0, 3.65, -5.22], [0.45, 0.3, 0.26], RED2, { seg: 8 });
  for (const sx of [-1, 1]) r.ball('head', [sx * 0.18, 3.6, -5.45], [0.08, 0.06, 0.04], BLACK, { seg: 5 });
  // Upper lip and teeth.
  r.box('head', [0, 3.3, -5.1], [1.7, 0.2, 0.3], GOLD);
  for (let i = -3; i <= 3; i++) r.box('head', [i * 0.22, 3.15, -5.15], [0.14, 0.18, 0.1], FUR);
  // The hinged lower jaw, its teeth and the white beard.
  r.box('jaw', [0, 2.95, -4.85], [1.6, 0.35, 1.0], RED);
  for (let i = -3; i <= 3; i++) r.box('jaw', [i * 0.22, 3.17, -5.25], [0.14, 0.14, 0.1], FUR);
  for (let i = -4; i <= 4; i++) r.box('jaw', [i * 0.17, 2.4, -5.3 + Math.abs(i) * 0.05], [0.13, 0.9 - Math.abs(i) * 0.06, 0.08], FUR, { rx: 0.15 });
  // Legs: shaggy gold fur, white paws.
  for (const [bone, x, z] of LEGS) {
    r.limb(bone, [x, 2.2, z], [x, 0.45, z], 0.5, 0.42, GOLD, { seg: 8 });
    for (const dy of [1.7, 1.1]) r.limb(bone, [x, dy + 0.15, z], [x, dy - 0.2, z], 0.6, 0.56, GOLD2, { seg: 8 });
    r.ball(bone, [x, 0.25, z - 0.2], [0.5, 0.28, 0.62], FUR, { seg: 8 });
    r.ball(bone, [x, 0.28, z - 0.72], [0.4, 0.12, 0.1], BLACK, { seg: 5 });
  }
  // A tufted tail.
  r.limb('tail', [0, 2.8, 3.9], [0, 3.4, 4.9], 0.3, 0.22, RED, { seg: 6 });
  r.ball('tail', [0, 3.5, 5.1], [0.45, 0.5, 0.45], FUR, { seg: 8 });
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 5);
  const g = Math.min(1.6, gaitAmount(b, 3.4));
  let swing = Math.sin(ph) * 0.55 * g;
  // The dance: the head bobs and sways, the lids blink now and then.
  let nod = Math.sin(p.time * 2.4) * 0.05 + Math.sin(ph * 2) * 0.08 * g;
  let side = Math.sin(p.time * 1.2) * 0.12;
  let jaw = -0.05 - Math.max(0, Math.sin(p.time * 1.7)) * 0.08;
  let hop = 0;
  let rear = 0;
  let stretch = 0;
  const blink = (p.time % 3.7) < 0.15 ? 1 : 0;
  if (p.anim === 'leap') {
    if (p.phase === 'windup') hop = -0.4 * p.k;
    else if (p.phase === 'active') {
      hop = 2.6 * bump(p.k);
      stretch = 1;
      swing = 0;
    }
  } else if (p.anim === 'snap') {
    jaw = p.phase === 'windup' ? -0.6 * p.k : p.phase === 'active' ? -0.6 * (1 - p.k) : 0;
    nod -= p.phase === 'active' ? 0.2 : 0;
  } else if (p.anim === 'crackers') {
    jaw = p.phase === 'windup' ? -0.5 * p.k : p.phase === 'active' ? -0.5 + Math.sin(p.time * 30) * 0.12 : p.phase === 'recover' ? -0.5 * (1 - p.k) : 0;
    side = Math.sin(p.time * 7) * 0.2 * (p.phase === 'active' ? 1 : 0);
  } else if (p.anim === 'stamp') {
    rear = p.phase === 'windup' ? 0.6 * p.k : p.phase === 'active' ? 0.6 - 0.75 * p.k : p.phase === 'recover' ? -0.15 * (1 - p.k) : 0;
  }
  shift(rig, 'body', 0, hop, 0);
  turn(rig, 'body', rear + Math.sin(ph * 2) * 0.03 * g);
  turn(rig, 'head', SHISHI_HEAD.angle * b.pose + nod * (1 - b.pose * 0.6), side);
  turn(rig, 'jaw', jaw);
  shift(rig, 'lids', 0, -0.28 * blink, 0);
  const fore = stretch ? 1.0 : 0;
  const hind = stretch ? -0.9 : 0;
  turn(rig, 'legFL', swing + fore - rear);
  turn(rig, 'legFR', -swing + fore - rear);
  turn(rig, 'legBL', -swing + hind - rear * 0.5);
  turn(rig, 'legBR', swing + hind - rear * 0.5);
  turn(rig, 'tail', 0.3 + Math.sin(p.time * 3.1) * 0.2, Math.sin(p.time * 2.3) * 0.35);
}

export const SHISHI_SHAPE: BossShape = { build, pose, glow: MIRROR, shot: 0xff4a2a };
