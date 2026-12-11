// B6: 鳥取 — 因幡の大蟹: a snow crab five metres across the carapace — orange-brown and knobbed above,
// cream below, two short horns at the front, eight long legs banded pale at the joints and two heavy
// claws. Its eyes stand on short stalks at the front, black with an amber glint (the weak point); in
// pose 1 (data/bosses/kani.ts KANI_FOLD) they fold down and back into the carapace and are gone, and
// the claws rise to strike (KANI_CLAW_L / KANI_CLAW_R). Froth gathers at its mouth before it spits.
// Bones: body, the two eyes, the two claws, a bone for the froth, the eight legs.

import { KANI_CLAW_L, KANI_CLAW_R, KANI_FOLD, KANI_LEGS } from '../../../data/bosses/kani.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const CARA = 0xa4512c;
const CARA2 = 0x8a3e22;
const UNDER = 0xd9c7a3;
const UNDER2 = 0xb8a482;
const LEG = 0x9c4826;
const JOINT = 0xd8c09a;
const EYE = 0x161010;
const GLINT = 0xffc864;
const FOAM = 0xeef2ee;

/** Knee and tip of leg i (the same lines as the data's hit capsules). */
function legPts(i: number): { root: [number, number, number]; knee: [number, number, number]; tip: [number, number, number] } {
  const [x, z] = KANI_LEGS[i]!;
  const adj = i % 4 === 0 ? -0.6 : 0;
  return { root: [x, 3.2, z], knee: [x * 2.4, 4.0, z * 2.2 + adj], tip: [x * 3.6, 0.15, z * 3.0 + adj * 1.5] };
}

function build(r: RigBuilder): void {
  r.bone('body', null, [0, 3.3, 0]);
  r.bone('eyeL', 'body', [-0.45, 4.35, -1.75]);
  r.bone('eyeR', 'body', [0.45, 4.35, -1.75]);
  r.bone('clawL', 'body', KANI_CLAW_L.pivot);
  r.bone('clawR', 'body', KANI_CLAW_R.pivot);
  r.bone('foam', 'body', [0, 2.75, -1.75]);
  for (let i = 0; i < 8; i++) r.bone(`leg${i + 1}`, null, legPts(i).root);
  // The carapace: broad, a little heart-shaped, knobbed; two short horns at the front; the cream underside.
  r.ball('body', [0, 3.45, -0.1], [2.3, 0.75, 2.0], CARA, { seg: 12 });
  r.ball('body', [0, 3.75, 0.3], [1.5, 0.5, 1.4], CARA2, { seg: 8 });
  for (const [x, z] of [[-1.2, -0.6], [1.2, -0.6], [-0.6, 0.9], [0.6, 0.9], [0, -0.9], [-1.7, 0.4], [1.7, 0.4]] as const) {
    r.ball('body', [x, 4.05 - Math.abs(x) * 0.25, z], [0.22, 0.16, 0.22], CARA2, { seg: 5 });
  }
  for (const sx of [-1, 1]) r.cone('body', [sx * 0.22, 3.75, -1.95], [sx * 0.32, 3.85, -2.5], 0.14, CARA2, { seg: 4 });
  r.ball('body', [0, 2.75, 0.1], [2.0, 0.55, 1.7], UNDER, { seg: 10 });
  r.box('body', [0, 2.8, -1.6], [0.9, 0.6, 0.3], UNDER2);
  r.ball('foam', [0, 2.75, -1.85], [0.45, 0.35, 0.3], FOAM, { seg: 6 });
  r.ball('foam', [-0.35, 2.95, -1.9], [0.28, 0.25, 0.22], FOAM, { seg: 5 });
  r.ball('foam', [0.32, 2.6, -1.9], [0.26, 0.22, 0.2], FOAM, { seg: 5 });
  // The eyes on their stalks (the weak point): black with an amber glint.
  for (const [bone, x] of [['eyeL', -0.45], ['eyeR', 0.45]] as const) {
    r.limb(bone, [x, 3.8, -1.62], [x, 4.25, -1.72], 0.13, 0.11, CARA2, { seg: 5 });
    r.ball(bone, [x, 4.37, -1.76], [0.25, 0.25, 0.25], EYE, { seg: 6 });
    r.ball(bone, [x, 4.42, -1.98], [0.13, 0.12, 0.06], GLINT, { glow: true, seg: 5 });
  }
  // The claws: arm, forearm, the heavy hand and its two fingers.
  for (const [bone, sx] of [['clawL', -1], ['clawR', 1]] as const) {
    r.limb(bone, [sx * 1.6, 2.7, -1.3], [sx * 1.85, 2.35, -2.0], 0.36, 0.3, LEG, { seg: 6 });
    r.limb(bone, [sx * 1.85, 2.35, -2.0], [sx * 2.0, 2.0, -3.0], 0.32, 0.36, LEG, { seg: 6 });
    r.ball(bone, [sx * 2.05, 1.85, -3.45], [0.48, 0.55, 0.8], CARA, { seg: 8 });
    r.cone(bone, [sx * 2.0, 1.65, -3.95], [sx * 2.05, 1.5, -4.6], 0.22, JOINT, { seg: 5 });
    r.cone(bone, [sx * 2.1, 2.05, -3.95], [sx * 2.15, 2.0, -4.5], 0.18, JOINT, { seg: 5 });
  }
  // The legs: up from the carapace to a high knee, then a long shank down to a pale pointed tip.
  for (let i = 0; i < 8; i++) {
    const bone = `leg${i + 1}`;
    const { root, knee, tip } = legPts(i);
    r.limb(bone, root, knee, 0.3, 0.24, LEG, { seg: 5 });
    r.ball(bone, knee, [0.27, 0.27, 0.27], JOINT, { seg: 5 });
    r.limb(bone, knee, [tip[0] * 0.92 + knee[0] * 0.08, 0.7, tip[2] * 0.92 + knee[2] * 0.08], 0.22, 0.14, LEG, { seg: 5 });
    r.cone(bone, [tip[0] * 0.92 + knee[0] * 0.08, 0.7, tip[2] * 0.92 + knee[2] * 0.08], tip, 0.13, JOINT, { seg: 4 });
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 3.2);
  const g = Math.min(1.6, gaitAmount(b, 2.4));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  // The eyes fold down into the carapace as it raises its claws (and are gone by pose 0.6).
  const fold = b.pose;
  for (const eye of ['eyeL', 'eyeR']) {
    shift(rig, eye, KANI_FOLD[0] * fold, KANI_FOLD[1] * fold, KANI_FOLD[2] * fold);
    rig.bones[eye]!.scale.setScalar(Math.max(0.001, 1 - fold * 1.7));
  }
  let clawL = KANI_CLAW_L.angle * b.pose;
  let clawR = KANI_CLAW_R.angle * b.pose;
  let yawL = 0;
  let yawR = 0;
  let bob = Math.sin(p.time * 1.1) * 0.05;
  if (p.anim === 'snap' && p.phase === 'active') {
    clawR -= 1.0 * bump(p.k);
    yawR = -0.3 * bump(p.k);
  } else if (p.anim === 'sweep' && p.phase === 'active') {
    yawL = -1.1 + 2.2 * p.k;
    yawR = 1.1 - 2.2 * p.k;
  } else if (p.anim === 'hammer' && p.phase === 'active') {
    clawL -= 1.5 * bump(p.k);
    clawR -= 1.5 * bump(p.k);
    bob -= 0.4 * bump(p.k);
  }
  // Froth gathers at the mouth while it gets ready to spit.
  const foam = p.anim === 'froth' ? (p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 - p.k : 0) : 0;
  rig.bones.foam!.scale.setScalar(Math.max(0.001, foam * 1.4));
  const scuttle = p.anim === 'scuttle' && p.phase === 'active' ? 1 : 0;
  shift(rig, 'body', 0, bob + Math.abs(Math.sin(ph * 2)) * 0.12 * g - 0.3 * k * (p.anim === 'scuttle' ? 1 : 0), 0);
  turn(rig, 'body', 0, 0, Math.sin(ph) * 0.03 * g);
  turn(rig, 'clawL', clawL, yawL);
  turn(rig, 'clawR', clawR, yawR);
  // Legs: in two alternating sets, swinging and lifting (faster in a scuttle).
  const amp = 0.18 + scuttle * 0.12;
  for (let i = 0; i < 8; i++) {
    const side = i < 4 ? -1 : 1;
    const s = Math.sin(ph * (1 + scuttle) + (i % 2) * Math.PI + (i >= 4 ? Math.PI : 0));
    turn(rig, `leg${i + 1}`, 0, s * amp * Math.min(1, g + scuttle), side * Math.max(0, s) * 0.1 * Math.min(1, g + scuttle));
  }
}

export const KANI_SHAPE: BossShape = { build, pose, glow: GLINT, shot: FOAM };
