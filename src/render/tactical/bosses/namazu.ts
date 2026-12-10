// B3: 埼玉 — 地底の大ナマズ: a catfish twelve metres long, dark olive and mottled above, pale below, a
// broad flat head with small eyes and a wide mouth, two long barbels from the corners of the mouth and
// four short ones under the chin, a low dorsal fin, a long fin under the tail. Deep in the mouth the
// throat glows (the weak point). Sunk into the ground (pose 1 — data/bosses/namazu.ts NAMAZU_SINK)
// nothing of it is above the street. Bones: body (sinks), head, jaw, tail, the tail's end.

import { NAMAZU_SINK } from '../../../data/bosses/namazu.ts';
import { gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const OLIVE = 0x3c4230;
const OLIVE2 = 0x2c3124;
const BELLY = 0xb4ac96;
const DARK = 0x1c1e16;
const FIN = 0x464832;
const MUD = 0x4e4234;
const THROAT = 0xe06a3a;

function build(r: RigBuilder): void {
  r.bone('body', null, [0, 1.5, 0]);
  r.bone('head', 'body', [0, 1.6, -3.2]);
  r.bone('jaw', 'head', [0, 1.05, -4.4]);
  r.bone('tail', 'body', [0, 1.45, 3.6]);
  r.bone('fin', 'tail', [0, 1.5, 6.0]);
  // The body: dark and mottled above, pale below, mud dried on the flanks.
  r.ball('body', [0, 1.55, 0.4], [1.6, 1.45, 3.7], OLIVE, { seg: 14 });
  r.ball('body', [0, 1.0, 0.3], [1.45, 0.75, 3.4], BELLY, { seg: 12 });
  for (let i = 0; i < 10; i++) {
    const z = -2.4 + i * 0.6;
    const x = (i % 3 - 1) * 0.6;
    r.ball('body', [x, 2.85 - Math.abs(x) * 0.35, z], [0.35, 0.1, 0.45], OLIVE2, { seg: 6, rz: -x * 0.5 });
  }
  for (const sx of [-1, 1]) r.ball('body', [sx * 1.45, 1.1, 1.2], [0.25, 0.4, 1.4], MUD, { seg: 6 });
  r.box('body', [0, 3.05, -0.4], [0.14, 0.7, 1.3], FIN, { rx: -0.25 });
  for (const sx of [-1, 1]) r.ball('body', [sx * 1.7, 0.75, -2.5], [0.95, 0.08, 0.6], FIN, { seg: 8, rz: sx * 0.35 });
  // The head: broad and flat, small eyes far apart, the wide mouth and the glow in the throat.
  r.ball('head', [0, 1.55, -4.0], [1.75, 1.3, 1.9], OLIVE, { seg: 14 });
  r.ball('head', [0, 1.15, -4.1], [1.6, 0.75, 1.75], BELLY, { seg: 12 });
  for (const sx of [-1, 1]) {
    r.ball('head', [sx * 1.2, 2.0, -4.85], [0.2, 0.18, 0.2], BELLY, { seg: 6 });
    r.ball('head', [sx * 1.25, 2.02, -4.95], [0.12, 0.12, 0.12], DARK, { seg: 6 });
    // The long barbels from the corners of the mouth, and the short ones under the chin.
    r.limb('head', [sx * 1.3, 1.25, -5.35], [sx * 3.3, 1.05, -6.1], 0.13, 0.09, DARK, { seg: 5 });
    r.limb('head', [sx * 3.3, 1.05, -6.1], [sx * 4.9, 0.55, -5.4], 0.09, 0.04, DARK, { seg: 5 });
  }
  r.ball('head', [0, 1.2, -5.6], [1.35, 0.32, 0.4], DARK, { seg: 10 });
  r.ball('head', [0, 1.2, -5.86], [0.62, 0.26, 0.13], THROAT, { glow: true, seg: 10 });
  // The lower jaw (it drops to gulp or to spout), with the chin barbels.
  r.ball('jaw', [0, 0.85, -5.1], [1.5, 0.32, 0.95], BELLY, { seg: 10 });
  for (const sx of [-1, 1]) for (const x of [0.45, 0.9]) r.limb('jaw', [sx * x, 0.7, -5.6], [sx * (x + 0.35), 0.15, -6.2], 0.07, 0.03, DARK, { seg: 4 });
  // The tail and the long fin under it, the fin at its end.
  r.ball('tail', [0, 1.45, 5.0], [1.0, 1.1, 2.1], OLIVE, { seg: 10 });
  r.ball('tail', [0, 1.05, 4.9], [0.9, 0.6, 1.8], BELLY, { seg: 8 });
  r.box('tail', [0, 0.35, 4.6], [0.12, 0.6, 3.6], FIN);
  r.box('tail', [0, 2.6, 5.4], [0.1, 0.5, 1.8], FIN);
  r.box('fin', [0, 1.5, 7.0], [0.14, 2.0, 1.8], FIN);
  r.box('fin', [0, 1.5, 7.85], [0.1, 1.6, 0.3], OLIVE2);
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 5);
  const go = Math.min(1, b.speed / 2.2);
  // It slithers: the body sways, the tail sweeps, faster as it goes.
  let sway = Math.sin(ph) * 0.07 * go + Math.sin(p.time * 0.8) * 0.02;
  let tail = Math.sin(ph - 1) * 0.35 * go + Math.sin(p.time * 1.1) * 0.12;
  let jaw = Math.sin(p.time * 0.6) * 0.03;
  let lift = 0;
  let thrash = 0;
  if (p.anim === 'dive') {
    // Under the ground the tail drives it on.
    tail = Math.sin(p.time * 9) * 0.5;
    sway = Math.sin(p.time * 9 - 1) * 0.1;
  } else if (p.anim === 'gulp') {
    jaw = p.phase === 'windup' ? -0.55 * p.k : p.phase === 'active' ? -0.55 * (1 - p.k) : 0;
    lift = p.phase === 'windup' ? 0.12 * p.k : p.phase === 'active' ? -0.1 : 0;
  } else if (p.anim === 'spout') {
    jaw = p.phase === 'windup' ? -0.4 * p.k : p.phase === 'active' ? -0.4 : p.phase === 'recover' ? -0.4 * (1 - p.k) : 0;
    lift = p.phase === 'windup' ? 0.2 * p.k : p.phase === 'active' ? 0.2 : p.phase === 'recover' ? 0.2 * (1 - p.k) : 0;
  } else if (p.anim === 'quake') {
    thrash = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
    tail = Math.sin(p.time * 14) * 0.6 * thrash;
  }
  // Felled while under the ground (the sim keeps the pose it fell in), it heaves back up to lie in the street.
  const sunk = p.phase === 'down' ? b.pose * Math.max(0, 1 - b.t / 1.2) : b.pose;
  shift(rig, 'body', 0, NAMAZU_SINK[1] * sunk, 0);
  turn(rig, 'body', 0, sway, Math.sin(p.time * 13) * 0.18 * thrash);
  turn(rig, 'head', lift, -sway * 1.2);
  turn(rig, 'jaw', jaw);
  turn(rig, 'tail', 0, tail);
  turn(rig, 'fin', 0, tail * 1.2);
}

export const NAMAZU_SHAPE: BossShape = { build, pose, glow: THROAT, shot: 0x9fc4cc };
