// B7: 佐賀 — 有明の大ムツゴロウ: a mudskipper fourteen metres long — a blunt grey-brown head with a wide
// mouth, a body spotted with pale blue, a tall spotted dorsal fin, a second fin behind it, strong
// pectoral fins it props itself on, a long tail with a fan of a fin. Its two eyes sit in sockets on
// top of its head: pulled down (small bumps) as it walks, raised on stalks and glowing (the weak
// points) when it sinks into the mud with only the eyes and the end of the snout above. Pose 1 (data/
// bosses/mutsugoro.ts MUTSUGORO_SINK / _EYES / _SNOUT): sunk. Bones: body, eyes, snout, tail, the two
// pectoral fins.

import { MUTSUGORO_EYES, MUTSUGORO_SINK, MUTSUGORO_SNOUT } from '../../../data/bosses/mutsugoro.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const BACK = 0x5e584a;
const SIDE = 0x7a7262;
const BELLY = 0xb8b0a0;
const SPOT = 0x7aa8c8;
const DARK = 0x2a2620;
const FIN = 0x6a6454;
const EYE = 0xd8f070;

function build(r: RigBuilder): void {
  r.bone('body', null, [0, 1.5, 0]);
  r.bone('eyes', 'body', [0, 2.85, -3.55]);
  r.bone('snout', 'body', [0, 1.25, -4.55]);
  r.bone('tail', 'body', [0, 1.2, 3.4]);
  r.bone('finL', 'body', [-1.3, 1.0, -1.9]);
  r.bone('finR', 'body', [1.3, 1.0, -1.9]);
  // Body and head: grey-brown above, pale below, pale blue spots.
  r.ball('body', [0, 1.5, 0.8], [1.45, 1.4, 2.9], SIDE, { seg: 12 });
  r.ball('body', [0, 1.9, 0.6], [1.2, 1.05, 2.6], BACK, { seg: 10 });
  r.ball('body', [0, 0.85, 0.4], [1.2, 0.6, 2.5], BELLY, { seg: 9 });
  r.ball('body', [0, 1.65, -3.1], [1.4, 1.3, 1.45], SIDE, { seg: 12 });
  r.ball('body', [0, 2.15, -3.2], [1.15, 0.85, 1.25], BACK, { seg: 9 });
  for (const [x, y, z] of [[-1.1, 1.9, -0.6], [1.1, 1.8, -0.2], [-1.2, 1.5, 1.2], [1.2, 1.6, 1.6], [-0.9, 2.2, 2.4], [0.9, 2.1, 2.8], [-1.3, 1.9, -3.0], [1.3, 1.9, -2.8], [-0.6, 2.7, -2.6], [0.6, 2.6, -2.2]] as const) {
    r.ball('body', [x, y, z], [0.18, 0.18, 0.18], SPOT, { seg: 4 });
  }
  // The eye sockets (bumps on top of the head).
  for (const sx of [-1, 1]) r.ball('body', [sx * 0.45, 2.75, -3.5], [0.38, 0.22, 0.38], BACK, { seg: 6 });
  // Dorsal fins: the tall spotted one, then a low one.
  for (let i = 0; i < 6; i++) {
    const z = -0.7 + i * 0.6;
    const h = 1.9 - Math.abs(i - 1.5) * 0.22;
    r.box('body', [0, 2.6 + h / 2, z], [0.1, h, 0.62], FIN);
    if (i % 2 === 0) r.ball('body', [0, 2.7 + h * 0.6, z], [0.12, 0.14, 0.14], SPOT, { seg: 4 });
  }
  r.box('body', [0, 2.75, 3.2], [0.1, 0.7, 1.6], FIN);
  // Pectoral fins: thick arms with a fan at the end.
  for (const [bone, sx] of [['finL', -1], ['finR', 1]] as const) {
    r.limb(bone, [sx * 1.3, 1.0, -1.9], [sx * 1.7, 0.4, -2.2], 0.32, 0.26, SIDE, { seg: 5 });
    r.ball(bone, [sx * 1.8, 0.25, -2.3], [0.55, 0.14, 0.5], FIN, { seg: 6 });
  }
  // Tail and its fin.
  r.limb('tail', [0, 1.3, 3.4], [0, 1.0, 7.0], 0.95, 0.35, SIDE, { seg: 8 });
  r.limb('tail', [0, 1.75, 3.4], [0, 1.25, 6.8], 0.5, 0.15, BACK, { seg: 6 });
  r.ball('tail', [0, 1.05, 7.6], [0.12, 0.85, 0.75], FIN, { seg: 6 });
  // The snout and the wide mouth.
  r.ball('snout', [0, 1.3, -4.3], [1.0, 0.75, 0.6], SIDE, { seg: 9 });
  r.box('snout', [0, 1.0, -4.72], [1.4, 0.07, 0.2], DARK);
  // The eyes, on stalks (hidden while they are pulled down).
  for (const sx of [-1, 1]) {
    r.limb('eyes', [sx * 0.45, 2.3, -3.55], [sx * 0.45, 2.75, -3.55], 0.2, 0.22, BACK, { seg: 5 });
    r.ball('eyes', [sx * 0.45, 2.88, -3.55], [0.32, 0.32, 0.32], EYE, { glow: true, seg: 7 });
    r.ball('eyes', [sx * 0.45, 2.9, -3.85], [0.1, 0.14, 0.06], DARK, { seg: 4 });
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  // Up out of the mud when it falls (the dead body lies on the surface).
  const sunk = p.phase === 'down' ? b.pose * Math.max(0, 1 - b.t / 1.2) : b.pose;
  rig.bones.eyes!.scale.setScalar(Math.min(1, Math.max(0.001, (sunk - 0.25) * 2)));
  const ph = gaitPhase(b, 3.5);
  const g = Math.min(1.5, gaitAmount(b, 2.4)) * (1 - sunk);
  let hop = Math.abs(Math.sin(ph)) * 0.35 * g;
  let pitch = 0;
  let tail = Math.sin(ph) * 0.25 * g + Math.sin(p.time * 1.1) * 0.06;
  let wobble = 0;
  if (p.anim === 'flop') {
    if (p.phase === 'windup') {
      pitch = 0.25 * p.k;
      tail = -0.5 * p.k;
    } else if (p.phase === 'active') {
      hop = 3.2 * bump(Math.min(1, p.k * 1.2));
      pitch = 0.25 * (1 - p.k);
    }
  } else if (p.anim === 'bite' && p.phase === 'active') pitch = -0.2 * bump(p.k);
  else if (p.anim === 'slap') tail = p.phase === 'windup' ? 0.6 * p.k : p.phase === 'active' ? 0.6 - 1.4 * p.k : -0.8 * (1 - p.k);
  else if (p.anim === 'glide' && p.phase === 'active') wobble = Math.sin(p.time * 6) * 0.12;
  shift(rig, 'body', MUTSUGORO_SINK[0] * sunk, MUTSUGORO_SINK[1] * sunk + hop, MUTSUGORO_SINK[2] * sunk);
  turn(rig, 'body', pitch, wobble, 0);
  shift(rig, 'eyes', 0, (MUTSUGORO_EYES[1] - MUTSUGORO_SINK[1]) * sunk, 0);
  shift(rig, 'snout', 0, (MUTSUGORO_SNOUT[1] - MUTSUGORO_SINK[1]) * sunk, 0);
  turn(rig, 'tail', tail * 0.3, tail, 0);
  const crutch = Math.sin(ph) * 0.5 * g;
  turn(rig, 'finL', crutch, 0, -0.1);
  turn(rig, 'finR', crutch, 0, 0.1);
}

export const MUTSUGORO_SHAPE: BossShape = { build, pose, glow: EYE, shot: 0x5a4a38 };
