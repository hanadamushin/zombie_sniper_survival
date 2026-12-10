// B3: 栃木 — 日光の眠り大猫: a cat carved in wood and painted, grown huge: pale paint gone grey and
// cracked, dark patches on the back, peonies carved in relief on the flanks (red flowers, green
// leaves, a touch of gold), a long tail. Its eyes are shut — painted lids with a thin dark line —
// until it crouches to strike (pose 1 — data/bosses/nemuri.ts NEMURI_CROUCH): the lids slide back and
// the eyes glow yellow-green (the weak point). A wild cat, not a mascot: small head, no smile, no
// blush. Bones: body (crouches), head, lids, four legs, tail.

import { NEMURI_CROUCH } from '../../../data/bosses/nemuri.ts';
import { gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const PALE = 0xd2cbba;
const PALE2 = 0xbdb5a2;
const GREY = 0x8a8376;
const DARK = 0x3a3530;
const WOOD = 0x6e5a44;
const PEONY = 0xa83c44;
const PEONY2 = 0xc8606a;
const LEAF = 0x56663a;
const GOLD = 0xb8943c;
const NOSE = 0x7a4c46;
const EYE = 0xd8e070;

const LEGS = [['legFL', -0.8, -1.6], ['legFR', 0.8, -1.6], ['legBL', -0.8, 2.2], ['legBR', 0.8, 2.2]] as const;

function build(r: RigBuilder): void {
  r.bone('body', null, [0, 2.5, 0.2]);
  r.bone('head', 'body', [0, 3.0, -2.5]);
  r.bone('lids', 'head', [0, 3.32, -3.86]);
  r.bone('tail', 'body', [0, 2.9, 2.9]);
  for (const [name, x, z] of LEGS) r.bone(name, null, [x, 2.0, z]);
  // The body: a long barrel, the chest and the haunches, the paint worn to the wood here and there.
  r.ball('body', [0, 2.5, 0.3], [1.3, 1.25, 2.6], PALE, { seg: 14 });
  r.ball('body', [0, 2.55, -1.6], [1.15, 1.25, 1.0], PALE, { seg: 10 });
  for (const sx of [-1, 1]) r.ball('body', [sx * 0.7, 2.45, 2.0], [0.75, 1.15, 1.1], PALE2, { seg: 10 });
  r.ball('body', [0, 1.75, 0.3], [1.05, 0.55, 2.2], PALE2, { seg: 10 });
  // Dark patches on the back and a worn streak.
  for (const [x, y, z, rx, ry, rz] of [[0.3, 3.7, -0.5, 0.75, 0.12, 0.9], [-0.5, 3.6, 1.2, 0.7, 0.14, 0.8], [0.8, 3.35, 2.0, 0.5, 0.14, 0.6]] as const) {
    r.ball('body', [x, y, z], [rx, ry, rz], DARK, { seg: 8, rz: -x * 0.5 });
  }
  r.box('body', [1.28, 2.0, -0.6], [0.06, 0.08, 1.1], WOOD);
  r.box('body', [-1.25, 2.9, 1.4], [0.06, 0.07, 0.8], WOOD);
  // Peonies carved on the flanks.
  for (const sx of [-1, 1]) {
    for (const [y, z, s] of [[2.5, 0.2, 1], [2.0, 1.1, 0.75]] as const) {
      const x = sx * (1.3 - (y < 2.2 ? 0.08 : 0));
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        r.ball('body', [x, y + Math.sin(a) * 0.22 * s, z + Math.cos(a) * 0.22 * s], [0.06, 0.2 * s, 0.2 * s], i % 2 ? PEONY : PEONY2, { seg: 6 });
      }
      r.ball('body', [x + sx * 0.04, y, z], [0.05, 0.1 * s, 0.1 * s], GOLD, { seg: 5 });
      r.ball('body', [x - sx * 0.02, y - 0.35 * s, z - 0.4 * s], [0.05, 0.12 * s, 0.3 * s], LEAF, { seg: 5, rx: 0.6 });
      r.ball('body', [x - sx * 0.02, y - 0.3 * s, z + 0.45 * s], [0.05, 0.12 * s, 0.3 * s], LEAF, { seg: 5, rx: -0.6 });
    }
  }
  // The head: round, small for the body, a short muzzle, upright ears, whiskers.
  r.ball('head', [0, 3.15, -3.1], [0.95, 0.85, 0.85], PALE, { seg: 12 });
  r.ball('head', [0, 2.85, -3.82], [0.46, 0.32, 0.3], PALE2, { seg: 8 });
  r.ball('head', [0, 3.0, -4.08], [0.11, 0.08, 0.06], NOSE, { seg: 6 });
  r.box('head', [0, 2.78, -4.08], [0.03, 0.16, 0.03], DARK);
  r.box('head', [0, 2.7, -4.04], [0.3, 0.03, 0.03], DARK);
  for (const sx of [-1, 1]) {
    r.cone('head', [sx * 0.5, 3.8, -3.05], [sx * 0.72, 4.6, -3.12], 0.32, PALE, { seg: 4 });
    r.cone('head', [sx * 0.5, 3.82, -3.18], [sx * 0.68, 4.42, -3.22], 0.17, GREY, { seg: 4 });
    for (const dy of [-0.06, 0.06]) r.box('head', [sx * 0.85, 2.86 + dy, -3.85], [0.9, 0.025, 0.025], DARK, { rz: sx * dy * 2, ry: sx * 0.2 });
    // The eyes behind their lids (they glow when the lids slide back).
    r.ball('head', [sx * 0.42, 3.32, -3.78], [0.22, 0.12, 0.08], EYE, { glow: true, seg: 8 });
    r.ball('lids', [sx * 0.42, 3.33, -3.86], [0.27, 0.16, 0.06], PALE, { seg: 8 });
    r.box('lids', [sx * 0.42, 3.27, -3.92], [0.44, 0.04, 0.03], DARK, { rz: sx * 0.12 });
  }
  r.ball('head', [0, 3.85, -3.15], [0.5, 0.12, 0.5], DARK, { seg: 8 });
  // Legs and paws.
  for (const [bone, x, z] of LEGS) {
    r.limb(bone, [x, 2.0, z], [x, 0.35, z], 0.44, 0.34, z < 0 ? PALE : PALE2, { seg: 8 });
    r.ball(bone, [x, 0.25, z - 0.12], [0.42, 0.25, 0.52], PALE, { seg: 8 });
    for (const dx of [-0.18, 0, 0.18]) r.box(bone, [x + dx, 0.2, z - 0.6], [0.04, 0.12, 0.08], GREY);
  }
  // A long tail.
  r.limb('tail', [0, 2.9, 2.9], [0, 3.3, 4.3], 0.3, 0.24, PALE2, { seg: 6 });
  r.limb('tail', [0, 3.3, 4.3], [0, 4.4, 4.9], 0.24, 0.16, DARK, { seg: 6 });
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 3.6);
  const g = Math.min(1.6, gaitAmount(b, 3));
  let swing = Math.sin(ph) * 0.6 * g;
  let head = Math.sin(p.time * 0.5) * 0.04;
  let lie = 0;
  let pawR = 0;
  let pawL = 0;
  let tail = Math.sin(p.time * 1.7) * 0.25;
  let tailUp = 0;
  if (p.anim === 'doze') {
    // Down in the street, head on the paws, breathing slowly.
    lie = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
    head = -0.35 * lie + Math.sin(p.time * 1.2) * 0.03 * lie;
    tail = 0.5 * lie;
    swing = 0;
  } else if (p.anim === 'paw') {
    pawR = p.phase === 'windup' ? 0.6 * p.k : p.phase === 'active' ? 0.6 + 1.0 * p.k : p.phase === 'recover' ? 1.6 * (1 - p.k) : 0;
  } else if (p.anim === 'frenzy') {
    const on = p.phase === 'active' ? 1 : p.phase === 'windup' ? p.k : p.phase === 'recover' ? 1 - p.k : 0;
    pawR = (0.8 + Math.sin(p.time * 18) * 0.7) * on;
    pawL = (0.8 - Math.sin(p.time * 18) * 0.7) * on;
  } else if (p.anim === 'pounce') {
    tailUp = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : 0;
    if (p.phase === 'active') {
      // Stretched out in the spring: front legs reaching, hind legs thrown back.
      pawL = pawR = 1.0;
      swing = 0;
    }
  }
  // Crouched to strike with the pose (the eyes open), lower still lying down.
  shift(rig, 'body', 0, NEMURI_CROUCH[1] * b.pose - 1.1 * lie, 0);
  shift(rig, 'lids', 0, 0, 0.32 * b.pose);
  turn(rig, 'body', Math.sin(ph * 2) * 0.03 * g);
  turn(rig, 'head', head, Math.sin(p.time * 0.37) * 0.12 * (1 - lie));
  // Lying down, the legs fold flat along the ground: the fore paws out in front, the hind ones back.
  const back = p.anim === 'pounce' && p.phase === 'active' ? 0.9 : 0;
  for (const leg of ['legFL', 'legFR', 'legBL', 'legBR']) shift(rig, leg, 0, -1.55 * lie, 0);
  turn(rig, 'legFL', swing + pawL + lie * 1.45);
  turn(rig, 'legFR', -swing + pawR + lie * 1.45);
  turn(rig, 'legBL', -swing - back - lie * 1.45);
  turn(rig, 'legBR', swing - back - lie * 1.45);
  turn(rig, 'tail', -0.3 + tailUp * 0.9 - lie * 0.4, tail);
}

export const NEMURI_SHAPE: BossShape = { build, pose, glow: EYE };
