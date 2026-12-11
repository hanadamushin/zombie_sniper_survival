// B7: 大分 — 湯けむりの大猿: a macaque as big as a house — a heavy grey-brown coat, wet and dark along
// the flanks, a mantle of long paler fur over the shoulders, long arms, short legs, a short tail, small
// ears, a heavy brow over a bare face. On all fours its face is down under the brow; sitting up on its
// haunches (pose 1 — data/bosses/saru.ts SARU_SIT) the red face shows and glows (the weak point).
// Steam rises off its back, and billows up when it shakes the hot water from its coat. Bones: body
// (it sits up about the hips), head, face, the steam, two arms on the body, two legs, tail.

import { SARU_ARMS, SARU_HEAD, SARU_SIT } from '../../../data/bosses/saru.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const COAT = 0x7a6a58;
const WET = 0x5a4e42;
const MANTLE = 0x9a8a72;
const SKIN = 0x7a3a34;
const FACE = 0xff6a60;
const DARK = 0x1a1412;
const STEAM = 0xe4e8ea;

function build(r: RigBuilder): void {
  r.bone('body', null, SARU_SIT.pivot);
  r.bone('head', 'body', SARU_HEAD.pivot);
  r.bone('face', 'head', [0, 3.05, -3.4]);
  r.bone('steam', 'body', [0, 4.0, 0.2]);
  r.bone('armL', 'body', [-1.0, 2.8, -1.45]);
  r.bone('armR', 'body', [1.0, 2.8, -1.45]);
  r.bone('legL', null, [-1.0, 2.2, 1.8]);
  r.bone('legR', null, [1.0, 2.2, 1.8]);
  r.bone('tail', 'body', [0, 2.8, 2.9]);
  // The body: a heavy coat, wet and darker along the flanks and belly, the long-furred mantle.
  r.ball('body', [0, 2.8, 0.4], [1.45, 1.35, 2.1], COAT, { seg: 11 });
  r.ball('body', [0, 2.25, 0.5], [1.3, 0.9, 1.8], WET, { seg: 9 });
  r.ball('body', [0, 3.3, -0.8], [1.65, 1.25, 1.35], MANTLE, { seg: 10 });
  for (const [x, y, z] of [[-1.4, 2.7, -0.9], [1.4, 2.7, -0.9], [-1.1, 2.6, 0.2], [1.1, 2.6, 0.2], [0, 2.4, -1.5], [-0.7, 3.7, 0.5], [0.7, 3.7, 0.5]] as const) {
    r.cone('body', [x * 0.85, y + 0.3, z], [x * 1.12, y - 0.6, z + 0.4], 0.35, MANTLE, { seg: 4 });
  }
  r.ball('body', [0, 2.2, 2.3], [1.15, 1.0, 0.9], COAT, { seg: 8 });
  // The head: round, small ears, a heavy brow over the bare face and muzzle.
  r.limb('body', [0, 3.3, -1.7], [0, 3.4, -2.3], 0.75, 0.7, MANTLE, { seg: 7 });
  r.ball('head', [0, 3.55, -2.75], [0.95, 0.9, 0.9], COAT, { seg: 10 });
  r.box('head', [0, 3.75, -3.4], [1.2, 0.28, 0.4], WET);
  for (const sx of [-1, 1]) r.ball('head', [sx * 0.95, 3.55, -2.6], [0.12, 0.28, 0.24], SKIN, { seg: 5 });
  r.ball('head', [0, 3.15, -3.35], [0.6, 0.55, 0.28], SKIN, { seg: 8 });
  r.ball('head', [0, 2.85, -3.5], [0.38, 0.28, 0.28], SKIN, { seg: 6 });
  for (const sx of [-1, 1]) r.ball('head', [sx * 0.22, 3.4, -3.58], [0.09, 0.07, 0.05], DARK, { seg: 4 });
  // The bare red face, glowing when it sits up (shown only then).
  r.ball('face', [0, 3.15, -3.47], [0.52, 0.5, 0.2], FACE, { glow: true, seg: 8 });
  r.ball('face', [0, 2.85, -3.62], [0.3, 0.2, 0.15], FACE, { glow: true, seg: 6 });
  // Long arms with big hands.
  for (const [bone, sx] of [['armL', -1], ['armR', 1]] as const) {
    r.limb(bone, [sx * 1.0, 2.8, -1.45], [sx * 1.05, 1.5, -1.65], 0.5, 0.42, MANTLE, { seg: 6 });
    r.limb(bone, [sx * 1.05, 1.5, -1.65], [sx * 1.0, 0.35, -1.75], 0.42, 0.34, COAT, { seg: 6 });
    r.ball(bone, [sx * 1.0, 0.22, -1.9], [0.45, 0.22, 0.6], SKIN, { seg: 6 });
  }
  // Short hind legs.
  for (const [bone, sx] of [['legL', -1], ['legR', 1]] as const) {
    r.ball(bone, [sx * 1.0, 2.0, 1.8], [0.65, 0.8, 0.75], COAT, { seg: 7 });
    r.limb(bone, [sx * 1.0, 1.6, 1.9], [sx * 1.0, 0.35, 1.7], 0.45, 0.35, WET, { seg: 6 });
    r.ball(bone, [sx * 1.0, 0.2, 1.45], [0.4, 0.2, 0.7], SKIN, { seg: 6 });
  }
  r.limb('tail', [0, 2.8, 2.9], [0, 3.2, 3.8], 0.3, 0.15, COAT, { seg: 5 });
  // Steam off its back (always a wisp; it billows when it shakes the water off).
  for (const [x, y, z, s] of [[0, 4.6, 0.2, 0.9], [-0.9, 5.2, -0.3, 0.7], [0.8, 5.4, 0.8, 0.8], [0.1, 6.1, 0.4, 1.0], [-0.5, 6.9, -0.1, 0.8], [0.6, 7.4, 0.5, 0.7]] as const) {
    r.ball('steam', [x, y, z], [s, s * 0.8, s], STEAM, { seg: 6 });
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  rig.bones.face!.scale.setScalar(Math.min(1, Math.max(0.001, (b.pose - 0.25) * 2)));
  const ph = gaitPhase(b, 5);
  const g = Math.min(1.8, gaitAmount(b, 2.8));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  let sit = SARU_SIT.angle * b.pose;
  let crouch = 0;
  let throwArm = 0;
  let swipe = 0;
  let shake = 0;
  let puff = 0.35 + Math.sin(p.time * 0.8) * 0.05;
  let lift = 0;
  if (p.anim === 'steam') {
    puff = 0.35 + 1.4 * k;
    if (p.phase === 'active') shake = Math.sin(p.time * 22) * 0.12;
  } else if (p.anim === 'stones') throwArm = p.phase === 'windup' ? -2.2 * p.k : p.phase === 'active' ? -2.2 + 3.0 * p.k : 0.8 * (1 - p.k);
  else if (p.anim === 'swipe' && p.phase === 'active') swipe = 1.1 * bump(p.k);
  else if (p.anim === 'leap') {
    if (p.phase === 'windup') crouch = 0.6 * p.k;
    else if (p.phase === 'active') lift = 2.2 * bump(p.k);
  } else if (p.anim === 'troop' && p.phase === 'active') shake = Math.sin(p.time * 9) * 0.1;
  if (p.anim === 'swipe') sit = 0;
  rig.bones.steam!.scale.setScalar(Math.max(0.001, puff));
  shift(rig, 'steam', 0, (puff - 0.35) * 0.8, 0);
  shift(rig, 'body', 0, lift - crouch + Math.abs(Math.sin(ph)) * 0.15 * g, 0);
  turn(rig, 'body', sit - crouch * 0.1, Math.sin(ph) * 0.05 * g + shake, shake * 0.5);
  turn(rig, 'head', SARU_HEAD.angle * (sit / SARU_SIT.angle) + Math.sin(p.time * 0.6) * 0.04 * (1 - b.pose), shake, 0);
  const swing = Math.sin(ph) * 0.5 * g;
  turn(rig, 'armL', swing * (1 - b.pose) + SARU_ARMS * (sit / SARU_SIT.angle), 0, -swipe * 0.2);
  turn(rig, 'armR', -swing * (1 - b.pose) + SARU_ARMS * (sit / SARU_SIT.angle) + throwArm, 0, swipe);
  turn(rig, 'legL', -swing * (1 - b.pose));
  turn(rig, 'legR', swing * (1 - b.pose));
  turn(rig, 'tail', 0.3 + Math.sin(p.time * 1.5) * 0.1);
}

export const SARU_SHAPE: BossShape = { build, pose, glow: FACE, shot: 0x6a6256, glare: 'steam' };
