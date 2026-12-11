// B5: 和歌山 — 紀州の三足烏: a crow six metres tall, ragged and black with a heavy grey-black bill,
// shaggy throat feathers and a long wedge of a tail, standing on three legs. In the air (pose 1 —
// data/bosses/karasu.ts KARASU_LIFT, KARASU_WING_L / _R) it is five metres up, wings spread and
// beating, and the breast that holds the sun glows (the weak point). No ball, no emblem. When it
// falls out of the air it comes down to the ground. Bones: root (the lift), body, head, breast,
// two wings, the legs and the stones they carry.

import { KARASU_LIFT, KARASU_WING_L, KARASU_WING_R } from '../../../data/bosses/karasu.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const BLACK = 0x131317;
const BLACK2 = 0x1e1e26;
const BILL = 0x2c2c30;
const LEG = 0x26262a;
const EYE = 0x3a2e1a;
const STONE = 0x6a665e;
const SUN = 0xffc040;

function build(r: RigBuilder): void {
  r.bone('root', null, [0, 0, 0]);
  r.bone('body', 'root', [0, 3.0, 0]);
  r.bone('head', 'body', [0, 4.4, -0.9]);
  r.bone('breast', 'body', [0, 3.5, -1.55]);
  r.bone('wingL', 'body', KARASU_WING_L.pivot);
  r.bone('wingR', 'body', KARASU_WING_R.pivot);
  r.bone('legs', 'root', [0, 2.0, 0]);
  r.bone('stones', 'legs', [0, 0.4, -0.3]);
  // The body: leaning forward, the breast feathers, the long wedge of the tail.
  r.ball('body', [0, 3.2, 0.1], [1.25, 1.4, 1.8], BLACK, { seg: 12, rx: -0.5 });
  r.ball('body', [0, 3.4, -0.95], [1.0, 1.05, 0.75], BLACK2, { seg: 8 });
  for (let i = -2; i <= 2; i++) r.box('body', [i * 0.28, 2.0, 2.6], [0.32, 0.1, 2.2], i % 2 ? BLACK2 : BLACK, { rx: 0.5, ry: i * 0.12 });
  // The breast that holds the sun (the weak point).
  r.ball('breast', [0, 3.5, -1.62], [0.58, 0.58, 0.22], SUN, { glow: true, seg: 8 });
  // The head: shaggy throat, a heavy bill, a dark eye.
  r.ball('head', [0, 5.0, -1.4], [0.62, 0.6, 0.72], BLACK, { seg: 10 });
  for (const sx of [-1, 0, 1]) r.cone('head', [sx * 0.25, 4.6, -1.55], [sx * 0.35, 4.0, -1.7], 0.2, BLACK2, { seg: 4 });
  r.limb('head', [0, 5.0, -1.95], [0, 4.8, -3.1], 0.3, 0.06, BILL, { seg: 6 });
  r.cone('head', [0, 4.82, -3.05], [0, 4.6, -3.25], 0.07, BILL, { seg: 4 });
  for (const sx of [-1, 1]) r.ball('head', [sx * 0.42, 5.15, -1.75], [0.08, 0.08, 0.08], EYE, { seg: 4 });
  // The wings, folded down along its sides and back (swung out at pose 1), long primaries.
  for (const [bone, sx] of [['wingL', -1], ['wingR', 1]] as const) {
    r.ball(bone, [sx * 1.25, 2.6, 1.0], [0.32, 1.6, 1.9], BLACK2, { seg: 8, rx: -0.45 });
    for (let i = 0; i < 5; i++) r.box(bone, [sx * 1.35, 1.6 - i * 0.12, 1.4 + i * 0.45], [0.08, 2.4, 0.42], BLACK, { rx: -0.5 });
  }
  // Three legs, three toes forward on each; the stones they carry.
  for (const [x, z] of [[-0.5, 0.1], [0.5, 0.1], [0, -0.45]] as const) {
    r.limb('legs', [x, 2.0, z + 0.2], [x, 0.3, z], 0.17, 0.12, LEG, { seg: 5 });
    for (const t of [-0.35, 0, 0.35]) r.cone('legs', [x, 0.12, z], [x + t, 0.06, z - 0.7], 0.07, LEG, { seg: 3 });
  }
  for (const [x, z] of [[-0.5, 0.0], [0.5, 0.0], [0, -0.55]] as const) r.ball('stones', [x, 0.35, z - 0.2], [0.32, 0.28, 0.3], STONE, { seg: 5 });
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  // Out of the air when it falls: down to the ground over a second.
  const up = p.phase === 'down' ? b.pose * Math.max(0, 1 - b.t / 1.0) : b.pose;
  rig.bones.breast!.scale.setScalar(Math.min(1, Math.max(0.001, (up - 0.25) * 2)));
  const ph = gaitPhase(b, 2.5);
  const g = Math.min(1.6, gaitAmount(b, 2.2));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  // Wingbeats while it is up (none at rest, so the pose-1 shape is the data's).
  const flap = p.phase === 'windup' || p.phase === 'active' ? Math.sin(p.time * 9) * 0.35 * up : 0;
  let head = Math.sin(p.time * 0.9) * 0.05;
  let lean = 0;
  let legs = 0;
  let thrust = 0;
  if (p.anim === 'peck') {
    head = p.phase === 'windup' ? 0.4 * p.k : p.phase === 'active' ? 0.4 - 1.2 * bump(p.k) : p.phase === 'recover' ? 0.4 * (1 - p.k) : 0;
    thrust = p.phase === 'active' ? -0.8 * bump(p.k) : 0;
  } else if (p.anim === 'swoop' && p.phase === 'active') {
    lean = -0.35;
    legs = -0.9;
  } else if (p.anim === 'caw') {
    head = 0.5 * k + (p.phase === 'active' ? Math.sin(p.time * 18) * 0.06 : 0);
  } else if (p.anim === 'feathers' && p.phase === 'active') {
    lean = Math.sin(p.time * 30) * 0.06;
  }
  rig.bones.stones!.scale.setScalar(p.anim === 'stones' && (p.phase === 'windup' || (p.phase === 'active' && p.k < 0.3)) ? 1 : 0.001);
  shift(rig, 'root', 0, KARASU_LIFT * up + (p.phase === 'move' && up < 0.1 ? Math.abs(Math.sin(ph)) * 0.25 * g : 0), 0);
  turn(rig, 'body', lean);
  shift(rig, 'body', 0, 0, thrust * 0.4);
  turn(rig, 'head', head);
  shift(rig, 'head', 0, 0, thrust);
  // In flight the long primaries open out (only while it acts: at rest the pose-1 wing is the data's).
  const open = p.phase === 'windup' || p.phase === 'active' ? 1 + 0.7 * up : 1;
  rig.bones.wingL!.scale.set(1, open, 1);
  rig.bones.wingR!.scale.set(1, open, 1);
  turn(rig, 'wingL', 0, 0, KARASU_WING_L.roll! * up - flap);
  turn(rig, 'wingR', 0, 0, KARASU_WING_R.roll! * up + flap);
  turn(rig, 'legs', legs + (up < 0.1 ? Math.sin(ph) * 0.25 * g : 0));
}

export const KARASU_SHAPE: BossShape = { build, pose, glow: SUN, shot: 0x5a5650 };
