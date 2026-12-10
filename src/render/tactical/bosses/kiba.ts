// B4: 山梨 — 甲斐の騎馬武者: a dark bay warhorse as tall as a house with a black mane and tail, an iron
// face plate, a red saddle cloth and red-laced barding; on it a rider in dark lacquered armour laced
// with red, a helmet with a flared neck guard and a black iron mask with a slit (no face, no crest),
// a long spear held level in the right hand, and on the back a tall indigo banner with the four
// gold characters 風林火山 written top to bottom on both faces. Rearing (pose 1 — data/bosses/kiba.ts
// KIBA_REAR) the horse stands on its hind legs and the pale belly under the girth faces the front
// (the weak point, a soft glow). Bones: horse (rears; the rider rides it), neck, four legs, tail,
// rider, spear arm, banner.

import { KIBA_REAR } from '../../../data/bosses/kiba.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const BAY = 0x4a2c1c;
const BAY2 = 0x3a2216;
const MANE = 0x141010;
const HOOF = 0x1a1412;
const CLOTH = 0x6e1a14;
const LACQUER = 0x1e1a18;
const CORD = 0x8a2218;
const IRON = 0x2e2c2a;
const SLIT = 0x050505;
const WOOD = 0x4a3420;
const STEEL = 0xc0c6cc;
const INDIGO = 0x1c2442;
const GOLD = 0xc8a046;
const BELLY = 0xf2cc96;

/** 風林火山: the strokes of each character, as read (u to the right, v up, in a 0.8 x 0.7 cell). */
const CHARS: readonly (readonly (readonly [number, number, number, number])[])[] = [
  // 風
  [[-0.3, 0.32, -0.33, -0.32], [-0.3, 0.32, 0.25, 0.32], [0.25, 0.32, 0.3, -0.24], [0.3, -0.24, 0.37, -0.32], [-0.16, 0.2, 0.12, 0.2], [-0.13, 0.07, 0.1, 0.07], [-0.13, -0.12, 0.1, -0.12], [-0.13, 0.07, -0.13, -0.12], [0.1, 0.07, 0.1, -0.12], [-0.01, 0.12, -0.01, -0.25], [-0.16, -0.25, 0.12, -0.25]],
  // 林
  [[-0.36, 0.14, -0.04, 0.14], [-0.2, 0.33, -0.2, -0.33], [-0.2, 0.08, -0.36, -0.2], [-0.2, 0.08, -0.08, -0.06], [0.04, 0.14, 0.38, 0.14], [0.2, 0.33, 0.2, -0.33], [0.2, 0.1, 0.02, -0.22], [0.2, 0.1, 0.38, -0.22]],
  // 火
  [[-0.28, 0.16, -0.17, 0.02], [0.28, 0.16, 0.17, 0.02], [0, 0.33, 0, 0.0], [0, 0.0, -0.3, -0.32], [0, 0.0, 0.32, -0.32]],
  // 山
  [[0, 0.33, 0, -0.3], [-0.3, 0.12, -0.3, -0.3], [0.3, 0.12, 0.3, -0.3], [-0.3, -0.3, 0.3, -0.3]],
];

function build(r: RigBuilder): void {
  r.bone('horse', null, KIBA_REAR.pivot);
  r.bone('neck', 'horse', [0, 4.0, -2.2]);
  r.bone('legFL', 'horse', [-0.6, 2.6, -1.8]);
  r.bone('legFR', 'horse', [0.6, 2.6, -1.8]);
  r.bone('legBL', null, [-0.6, 2.6, 1.8]);
  r.bone('legBR', null, [0.6, 2.6, 1.8]);
  r.bone('tail', 'horse', [0, 3.7, 2.5]);
  r.bone('rider', 'horse', [0, 4.4, 0.4]);
  r.bone('spear', 'rider', [0.75, 6.1, 0.4]);
  r.bone('banner', 'rider', [0, 6.0, 1.05]);
  // The horse: barrel, chest and rump; the red saddle cloth and laced barding; the pale belly.
  r.ball('horse', [0, 3.2, 0], [1.05, 1.1, 2.2], BAY, { seg: 12 });
  r.ball('horse', [0, 3.3, -1.8], [0.98, 1.08, 0.9], BAY, { seg: 10 });
  r.ball('horse', [0, 3.35, 1.8], [1.05, 1.1, 0.95], BAY, { seg: 10 });
  r.box('horse', [0, 4.28, 0.3], [1.5, 0.18, 1.9], CLOTH);
  for (const sx of [-1, 1]) {
    r.box('horse', [sx * 1.08, 3.65, 0.3], [0.08, 1.0, 1.8], CLOTH, { rz: sx * 0.12 });
    for (let i = 0; i < 4; i++) r.box('horse', [sx * 1.1, 3.25 + i * 0.25, 0.3], [0.09, 0.05, 1.81], CORD, { rz: sx * 0.12 });
  }
  r.ball('horse', [0, 2.15, -0.8], [0.6, 0.3, 0.7], BELLY, { glow: true, seg: 10 });
  // Neck, mane, head with its iron face plate.
  r.limb('neck', [0, 3.9, -2.1], [0, 5.4, -3.4], 0.62, 0.45, BAY, { seg: 10 });
  for (let i = 0; i < 6; i++) r.box('neck', [0, 4.6 + i * 0.2, -2.0 - i * 0.24], [0.16, 0.5, 0.3], MANE, { rx: 0.7 });
  r.ball('neck', [0, 5.5, -3.7], [0.42, 0.45, 0.55], BAY, { seg: 10 });
  r.limb('neck', [0, 5.45, -3.8], [0, 4.85, -4.7], 0.38, 0.28, BAY2, { seg: 8 });
  r.box('neck', [0, 5.35, -4.1], [0.5, 0.4, 0.9], IRON, { rx: 0.75 });
  for (const sx of [-1, 1]) {
    r.cone('neck', [sx * 0.2, 5.85, -3.55], [sx * 0.25, 6.3, -3.45], 0.1, BAY2, { seg: 4 });
    r.ball('neck', [sx * 0.37, 5.45, -3.95], [0.08, 0.09, 0.09], SLIT, { seg: 5 });
  }
  // Legs: dark below the knee, black hooves.
  for (const [bone, x, z] of [['legFL', -0.6, -1.8], ['legFR', 0.6, -1.8], ['legBL', -0.6, 1.8], ['legBR', 0.6, 1.8]] as const) {
    r.limb(bone, [x, 2.8, z], [x, 1.5, z - 0.05], 0.38, 0.26, BAY, { seg: 8 });
    r.limb(bone, [x, 1.5, z - 0.05], [x, 0.3, z - 0.1], 0.2, 0.2, BAY2, { seg: 6 });
    r.box(bone, [x, 0.15, z - 0.15], [0.42, 0.3, 0.5], HOOF);
  }
  r.limb('tail', [0, 3.7, 2.6], [0, 1.6, 3.4], 0.2, 0.38, MANE, { seg: 6 });
  // The rider: legs astride, a lacquered cuirass laced red, shoulder plates, the left hand at the reins.
  for (const sx of [-1, 1]) r.limb('rider', [sx * 0.55, 4.6, 0.4], [sx * 1.15, 3.5, -0.2], 0.32, 0.26, LACQUER, { seg: 6 });
  r.box('rider', [0, 5.45, 0.4], [1.3, 1.6, 0.95], LACQUER);
  for (let i = 0; i < 4; i++) r.box('rider', [0, 4.85 + i * 0.36, -0.09], [1.28, 0.06, 0.04], CORD);
  for (const sx of [-1, 1]) r.box('rider', [sx * 0.85, 5.9, 0.4], [0.16, 0.9, 0.95], LACQUER, { rz: sx * 0.15 });
  r.limb('rider', [-0.7, 6.0, 0.4], [-0.45, 4.9, -0.6], 0.25, 0.2, LACQUER, { seg: 6 });
  r.limb('rider', [-0.45, 4.9, -0.6], [0, 4.6, -2.3], 0.03, 0.03, MANE, { seg: 3 });
  // Helmet with its flared neck guard; the iron mask with a slit.
  r.ball('rider', [0, 7.05, 0.35], [0.45, 0.4, 0.48], LACQUER, { seg: 10 });
  r.box('rider', [0, 6.8, 0.55], [1.1, 0.12, 0.8], LACQUER, { rx: 0.35 });
  r.box('rider', [0, 6.75, -0.06], [0.5, 0.45, 0.2], IRON);
  r.box('rider', [0, 6.82, -0.17], [0.34, 0.05, 0.03], SLIT);
  // The spear arm and the long spear held level.
  r.limb('spear', [0.75, 6.1, 0.4], [0.85, 5.0, -0.3], 0.26, 0.2, LACQUER, { seg: 6 });
  r.limb('spear', [0.85, 5.15, 2.4], [0.85, 4.75, -5.6], 0.07, 0.07, WOOD, { seg: 5 });
  r.cone('spear', [0.85, 4.73, -5.6], [0.85, 4.65, -6.6], 0.13, STEEL, { seg: 4 });
  // The banner on the back: a pole, a top bar, the indigo cloth, 風林火山 in gold on both faces.
  r.limb('banner', [-0.55, 5.6, 1.05], [-0.55, 9.6, 1.05], 0.06, 0.05, WOOD, { seg: 5 });
  r.limb('banner', [-0.55, 9.45, 1.05], [0.55, 9.45, 1.05], 0.04, 0.04, WOOD, { seg: 4 });
  r.box('banner', [0, 8.0, 1.05], [1.0, 2.9, 0.04], INDIGO);
  CHARS.forEach((strokes, i) => {
    const cy = 9.05 - i * 0.7;
    for (const [u0, v0, u1, v1] of strokes) {
      // Seen from in front (-z) the reader's right is -x; from behind it is +x.
      r.stroke('banner', -u0 * 0.9, cy + v0 * 0.85, -u1 * 0.9, cy + v1 * 0.85, 1.02, 0.075, GOLD, { d: 0.02 });
      r.stroke('banner', u0 * 0.9, cy + v0 * 0.85, u1 * 0.9, cy + v1 * 0.85, 1.08, 0.075, GOLD, { d: 0.02 });
    }
  });
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 6);
  const g = Math.min(1.6, gaitAmount(b, 3));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  const run = p.anim === 'gallop' && p.phase === 'active';
  // A walk, a gallop: the legs swing in pairs, the body pitches a little.
  const swing = Math.sin(ph) * (run ? 0.8 : 0.45) * Math.min(1, g);
  let pitch = Math.sin(ph * 2) * 0.03 * g;
  let neck = Math.sin(p.time * 0.9) * 0.05 - (run ? 0.25 : 0);
  let thrust = 0;
  let spear = run ? 0.08 : 0;
  let banner = 0;
  let paw = 0;
  if (p.anim === 'yari') {
    thrust = p.phase === 'windup' ? 0.9 * p.k : p.phase === 'active' ? 0.9 - 3.4 * bump(p.k) : p.phase === 'recover' ? 0.9 * (1 - p.k) : 0;
  } else if (p.anim === 'rear' || p.anim === 'muster') {
    // The front hooves paw the air while it is up.
    paw = Math.sin(p.time * 9) * 0.35 * b.pose;
    if (p.anim === 'muster') banner = 0.9 * k;
    else spear = -0.3 * k;
  } else if (p.anim === 'gallop' && p.phase === 'windup') {
    pitch = -0.08 * p.k;
    neck = -0.2 * p.k;
  }
  turn(rig, 'horse', KIBA_REAR.angle * b.pose + pitch);
  turn(rig, 'neck', neck);
  const tuck = p.anim === 'rear' || p.anim === 'muster' ? 0.9 * b.pose : 0;
  turn(rig, 'legFL', swing + paw + tuck);
  turn(rig, 'legFR', -swing - paw + tuck);
  turn(rig, 'legBL', -swing * 0.8);
  turn(rig, 'legBR', swing * 0.8);
  turn(rig, 'tail', 0.2 + (run ? 0.5 : 0) + Math.sin(p.time * 1.7) * 0.1, Math.sin(p.time * 1.3) * 0.2);
  turn(rig, 'rider', run ? -0.1 : 0);
  turn(rig, 'spear', spear);
  shift(rig, 'spear', 0, 0, thrust);
  shift(rig, 'banner', 0, banner, 0);
  turn(rig, 'banner', Math.sin(p.time * 1.1 + ph) * 0.03, 0, Math.sin(p.time * 0.7) * 0.03);
}

export const KIBA_SHAPE: BossShape = { build, pose, glow: BELLY };
