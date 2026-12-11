// B6: 岡山 — 吉備の大鬼: an ogre nine metres tall, dark red hide, a wild black mane, two short horns and
// two tusks, a loincloth of striped hide; an iron club studded with knobs in its right hand, and on
// its left arm a shield of one great peach stone — ochre-brown, ridged and furrowed, the seam down
// the middle and a point at the top. Through a crack in its chest its heart glows (the weak point):
// the stone covers it from the front. Pose 1 (data/bosses/oni.ts ONI_RAISE / ONI_SWING): the club
// raised over its head and the stone swung out to its left side. Bones: hips, head, the club arm, the
// shield arm, two legs.

import { ONI_RAISE, ONI_SWING } from '../../../data/bosses/oni.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const SKIN = 0x8a2e22;
const SKIN2 = 0x6e2219;
const HAIR = 0x1a1614;
const HORN = 0xd8ccb0;
const HIDE = 0xb08a3a;
const STRIPE = 0x2a2018;
const IRON = 0x2c2c30;
const STUD = 0x4a4a50;
const STONE = 0x9a6a42;
const FURROW = 0x6a4428;
const HEART = 0xff6a3a;
const EYE = 0xe8c040;

function build(r: RigBuilder): void {
  r.bone('hips', null, [0, 3.6, 0]);
  r.bone('head', 'hips', [0, 7.2, -0.2]);
  r.bone('armR', 'hips', ONI_RAISE.pivot);
  r.bone('armL', 'hips', ONI_SWING.pivot);
  r.bone('legL', null, [-0.9, 3.6, 0]);
  r.bone('legR', null, [0.9, 3.6, 0]);
  // Trunk: broad chest, the glowing crack over the heart, the striped hide round its loins.
  r.limb('hips', [0, 4.0, 0], [0, 6.9, 0], 1.35, 1.6, SKIN, { seg: 10 });
  for (const sx of [-1, 1]) r.ball('hips', [sx * 0.7, 6.1, -0.95], [0.75, 0.6, 0.5], SKIN2, { seg: 7 });
  r.ball('hips', [-0.2, 6.0, -1.32], [0.4, 0.5, 0.14], HEART, { glow: true, seg: 6 });
  r.ball('hips', [0, 3.6, 0], [1.5, 0.75, 1.2], HIDE, { seg: 10 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    r.box('hips', [Math.cos(a) * 1.45, 3.6, Math.sin(a) * 1.15], [0.16, 1.2, 0.5], STRIPE, { ry: -a });
  }
  // The head: a heavy brow, yellow eyes, tusks, two short horns, the black mane.
  r.limb('hips', [0, 6.9, -0.1], [0, 7.5, -0.2], 0.6, 0.55, SKIN2, { seg: 7 });
  r.ball('head', [0, 7.95, -0.3], [0.8, 0.85, 0.8], SKIN, { seg: 10 });
  r.box('head', [0, 8.2, -1.0], [1.1, 0.2, 0.3], SKIN2);
  for (const sx of [-1, 1]) {
    r.ball('head', [sx * 0.3, 8.0, -1.0], [0.13, 0.1, 0.06], EYE, { seg: 5 });
    r.cone('head', [sx * 0.3, 7.4, -0.95], [sx * 0.35, 7.85, -1.1], 0.09, HORN, { seg: 4 });
    r.cone('head', [sx * 0.35, 8.6, -0.4], [sx * 0.5, 9.35, -0.55], 0.17, HORN, { seg: 5 });
  }
  r.ball('head', [0, 7.45, -0.85], [0.55, 0.28, 0.35], SKIN2, { seg: 6 });
  r.ball('head', [0, 8.35, 0.15], [1.05, 0.95, 0.85], HAIR, { seg: 8 });
  for (const [x, y, z] of [[-0.9, 8.6, 0.5], [0.9, 8.6, 0.5], [0, 9.1, 0.6], [-0.6, 7.8, 0.8], [0.6, 7.8, 0.8]] as const) {
    r.cone('head', [x * 0.7, y, z * 0.6], [x * 1.4, y + 0.3, z + 0.7], 0.3, HAIR, { seg: 4 });
  }
  // The club arm and the iron club, knobbed.
  r.limb('armR', [1.7, 6.8, -0.1], [1.85, 5.0, -0.4], 0.55, 0.48, SKIN, { seg: 7 });
  r.limb('armR', [1.85, 5.0, -0.4], [1.9, 3.75, -0.75], 0.48, 0.42, SKIN, { seg: 7 });
  r.ball('armR', [1.9, 3.6, -0.8], [0.5, 0.5, 0.5], SKIN2, { seg: 7 });
  r.limb('armR', [1.9, 3.6, -0.8], [2.0, 0.9, -2.7], 0.28, 0.45, IRON, { seg: 8 });
  for (const t of [0.35, 0.55, 0.75, 0.92]) {
    const c: [number, number, number] = [1.9 + 0.1 * t, 3.6 - 2.7 * t, -0.8 - 1.9 * t];
    for (const [dx, dz] of [[0.42, 0], [-0.42, 0], [0, 0.42], [0, -0.42]] as const) r.cone('armR', c, [c[0] + dx * 1.4, c[1], c[2] + dz * 1.4], 0.1, STUD, { seg: 4 });
  }
  // The shield arm and the peach stone: an oval, a seam down the middle, deep furrows, a point at the top.
  r.limb('armL', [-1.7, 6.7, -0.3], [-1.5, 5.4, -1.2], 0.52, 0.46, SKIN, { seg: 7 });
  r.limb('armL', [-1.5, 5.4, -1.2], [-0.7, 5.4, -2.0], 0.46, 0.4, SKIN, { seg: 7 });
  r.ball('armL', [-0.3, 5.75, -2.45], [1.25, 1.75, 0.42], STONE, { seg: 12 });
  r.limb('armL', [-0.3, 4.05, -2.85], [-0.3, 7.45, -2.85], 0.12, 0.12, FURROW, { seg: 5 });
  r.cone('armL', [-0.3, 7.3, -2.5], [-0.3, 7.95, -2.55], 0.35, STONE, { seg: 6 });
  for (const [x0, y0, x1, y1] of [[-1.1, 4.6, -0.7, 5.3], [-1.2, 5.9, -0.75, 6.6], [0.5, 4.6, 0.1, 5.3], [0.6, 5.9, 0.15, 6.6], [-0.9, 6.9, -0.55, 7.2], [0.3, 6.9, -0.05, 7.2], [-1.0, 5.25, -0.6, 5.7], [0.4, 5.25, 0.0, 5.7]] as const) {
    r.stroke('armL', x0, y0, x1, y1, -2.82, 0.14, FURROW, { d: 0.12 });
  }
  // Legs: thick, bare, clawed feet.
  for (const [bone, x] of [['legL', -0.9], ['legR', 0.9]] as const) {
    r.limb(bone, [x, 3.6, 0], [x, 1.8, -0.1], 0.68, 0.55, SKIN, { seg: 8 });
    r.limb(bone, [x, 1.8, -0.1], [x, 0.45, 0], 0.55, 0.45, SKIN2, { seg: 8 });
    r.box(bone, [x, 0.22, -0.35], [0.9, 0.44, 1.5], SKIN2);
    for (const dx of [-0.3, 0, 0.3]) r.cone(bone, [x + dx, 0.15, -1.05], [x + dx, 0.1, -1.4], 0.1, HORN, { seg: 4 });
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 5);
  const g = Math.min(1.4, gaitAmount(b, 2.2));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  let raise = ONI_RAISE.angle * b.pose;
  const swing = ONI_SWING.roll! * b.pose;
  let clubYaw = 0;
  let clubRoll = 0;
  let hunch = 0;
  let twist = 0;
  if (p.anim === 'smash' && p.phase === 'active') {
    raise = ONI_RAISE.angle * (1 - p.k) - 0.2 * p.k;
    hunch = 0.3 * p.k;
  } else if (p.anim === 'boulder' && p.phase === 'active') {
    raise = ONI_RAISE.angle * (1 - p.k) + 1.2 * p.k;
    clubYaw = -0.8 * p.k;
    twist = -0.4 * bump(p.k);
  } else if (p.anim === 'bash') {
    hunch = 0.3 * k;
  } else if (p.anim === 'whirl') {
    clubRoll = 1.4 * k;
    raise = 0.3 * k;
    if (p.phase === 'active') twist = p.k * Math.PI * 2;
  }
  shift(rig, 'hips', 0, Math.abs(Math.sin(ph)) * 0.12 * g - hunch * 0.4, 0);
  turn(rig, 'hips', hunch, twist);
  turn(rig, 'head', -hunch * 0.5 + Math.sin(p.time * 0.5) * 0.03 * (1 - b.pose));
  turn(rig, 'armR', raise - Math.sin(ph) * 0.25 * g * (1 - b.pose), clubYaw, clubRoll);
  turn(rig, 'armL', 0, 0, swing);
  const legs = Math.sin(ph) * 0.45 * g;
  turn(rig, 'legL', legs);
  turn(rig, 'legR', -legs);
}

export const ONI_SHAPE: BossShape = { build, pose, glow: HEART, shot: 0x6a6258 };
