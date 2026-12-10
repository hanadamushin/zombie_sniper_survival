// B2: 岩手 — 南部鉄甲の大亀: a snapping turtle under the lid of a giant Nanbu iron kettle. The shell is
// a dome of black cast iron studded with rows of small knobs (霰), a knob on top like the lid's, the
// kettle's arched handle over the back and its spout at the rear, rust in streaks. The head is a
// snapper's — a hooked beak, ridged brows, small amber eyes; the legs thick and scaled with claws.
// Where the neck leaves the shell the flesh is raw and glows (the weak point), hidden behind the
// head until the neck shoots up and out (data/bosses/tekki.ts TEKKI_NECK). Bones: the shell (it
// spins in its attack), the neck (shifted at pose 1), a stalk of neck that stretches after it, the
// four legs.

import { TEKKI_NECK } from '../../../data/bosses/tekki.ts';
import { aim, bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder, type V3 } from './rig.ts';
import type { BossShape } from './index.ts';

const IRON = 0x232223;
const IRON2 = 0x2e2c2b;
const KNOB = 0x3b3836;
const RUST = 0x6b3b22;
const SKIN = 0x4c4a3a;
const SKIN2 = 0x3a3a2e;
const BEAK = 0x2a2620;
const EYE = 0x8a6418;
const RAW = 0xe0502e;
const CLAW = 0xb8ae98;

/** Where the stalk of the neck starts (in the opening of the shell) and the head's rest place. */
const STALK: V3 = [0, 2.85, -2.5];
const HEAD: V3 = [0, 2.3, -3.6];

function build(r: RigBuilder): void {
  r.bone('shell', null, [0, 1.6, 0.3]);
  r.bone('stalk', 'shell', STALK, [HEAD[0] - STALK[0], HEAD[1] - STALK[1], HEAD[2] - STALK[2]]);
  r.bone('neck', 'shell', [0, 2.2, -2.6]);
  for (const [name, x, z] of [['legFL', -2.2, -1.6], ['legFR', 2.2, -1.6], ['legBL', -2.2, 2.0], ['legBR', 2.2, 2.0]] as const) r.bone(name, null, [x, 1.3, z]);
  // The dome of the shell and its rim.
  r.ball('shell', [0, 2.6, 0.3], [3.0, 1.9, 3.4], IRON, { seg: 16 });
  r.ball('shell', [0, 1.75, 0.3], [3.2, 0.55, 3.6], IRON2, { seg: 16 });
  // 霰: rows of knobs over the dome.
  for (const [el, n] of [[0.3, 18], [0.62, 15], [0.95, 11], [1.22, 6]] as const) {
    for (let i = 0; i < n; i++) {
      const az = (i / n) * Math.PI * 2 + el;
      const x = Math.cos(el) * Math.sin(az) * 3.0;
      const y = 2.6 + Math.sin(el) * 1.9;
      const z = 0.3 + Math.cos(el) * Math.cos(az) * 3.4;
      r.ball('shell', [x, y, z], [0.2, 0.2, 0.2], KNOB, { seg: 4 });
    }
  }
  // Rust streaks down the sides.
  for (const [x, z, a] of [[-2.6, 0.9, 0.5], [2.4, -0.6, -0.6], [1.2, 2.9, 0.2], [-1.5, -2.4, -0.3]] as const) r.box('shell', [x, 2.3, z], [0.25, 1.1, 0.25], RUST, { ry: a, rz: a * 0.5 });
  // The knob of the lid, the arched handle on its two lugs, the spout at the rear.
  r.ball('shell', [0, 4.55, 0.3], [0.45, 0.3, 0.45], KNOB);
  const arch = 7;
  for (let i = 0; i < arch; i++) {
    const a0 = Math.PI * (i / arch);
    const a1 = Math.PI * ((i + 1) / arch);
    r.limb('shell', [Math.cos(a0) * 2.3, 3.7 + Math.sin(a0) * 2.0, 0.3], [Math.cos(a1) * 2.3, 3.7 + Math.sin(a1) * 2.0, 0.3], 0.16, 0.16, IRON2, { seg: 6 });
  }
  for (const sx of [-1, 1]) r.box('shell', [sx * 2.3, 3.75, 0.3], [0.4, 0.5, 0.6], KNOB);
  r.limb('shell', [1.2, 3.5, 1.7], [1.9, 4.5, 2.6], 0.45, 0.22, IRON2, { seg: 8 });
  // The raw flesh in the opening (weak point): it glows where the neck leaves the shell.
  r.ball('shell', [0, 2.1, -2.85], [0.7, 0.55, 0.45], RAW, { glow: true, seg: 10 });
  // The stalk of the neck, stretching after the head; the head itself.
  r.limb('stalk', STALK, HEAD, 0.55, 0.5, SKIN2, { seg: 8 });
  r.limb('neck', [0, 2.15, -2.9], [0, 2.25, -3.5], 0.55, 0.52, SKIN, { seg: 8 });
  r.ball('neck', [0, 2.3, -4.0], [0.72, 0.62, 0.95], SKIN, { seg: 10 });
  r.box('neck', [0, 2.75, -4.1], [1.1, 0.18, 1.0], SKIN2);
  r.cone('neck', [0, 2.1, -4.65], [0, 1.6, -5.2], 0.32, BEAK, { seg: 6 });
  r.box('neck', [0, 1.95, -4.4], [0.9, 0.22, 0.8], BEAK);
  for (const sx of [-1, 1]) r.ball('neck', [sx * 0.55, 2.55, -4.5], [0.1, 0.09, 0.08], EYE);
  // Legs: thick, scaled, clawed.
  for (const [bone, x, z] of [['legFL', -2.4, -1.8], ['legFR', 2.4, -1.8], ['legBL', -2.4, 2.2], ['legBR', 2.4, 2.2]] as const) {
    r.limb(bone, [x * 0.92, 1.4, z], [x, 0.3, z], 0.62, 0.55, SKIN, { seg: 8 });
    r.ball(bone, [x, 0.22, z - 0.2], [0.65, 0.22, 0.75], SKIN2, { seg: 8 });
    for (let c = -1; c <= 1; c++) r.cone(bone, [x + c * 0.25, 0.15, z - 0.8], [x + c * 0.3, 0.05, z - 1.15], 0.08, CLAW, { seg: 4 });
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 4);
  const g = Math.min(1.2, gaitAmount(b, 2));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  // The neck shoots up and out with the pose (the sim's); the jaws work.
  const nx = TEKKI_NECK[0] * b.pose;
  let ny = TEKKI_NECK[1] * b.pose;
  let nz = TEKKI_NECK[2] * b.pose;
  let legIn = 0;
  let tilt = 0;
  let spin = 0;
  if (p.anim === 'snap' && p.phase === 'active') nz -= 0.6 * bump(p.k);
  else if (p.anim === 'spin') {
    // Head and legs drawn in, then the shell spins.
    legIn = k;
    nz += 0.7 * k;
    spin = p.phase === 'active' ? p.k * Math.PI * 6 : 0;
  } else if (p.anim === 'drop') {
    // The front heaved up, then dropped.
    tilt = p.phase === 'windup' ? 0.22 * p.k : p.phase === 'active' ? 0.22 * (1 - p.k * 3) : 0;
  } else if (p.anim === 'steam') ny += Math.sin(p.time * 30) * 0.05 * k;
  shift(rig, 'neck', nx, ny, nz);
  const head: V3 = [HEAD[0] + nx - STALK[0], HEAD[1] + ny - STALK[1], HEAD[2] + nz - STALK[2]];
  const restLen = Math.hypot(HEAD[0] - STALK[0], HEAD[1] - STALK[1], HEAD[2] - STALK[2]);
  aim(rig, 'stalk', head, Math.hypot(head[0], head[1], head[2]) / restLen);
  turn(rig, 'shell', Math.max(-0.05, tilt) + Math.sin(ph * 2) * 0.015 * g, spin);
  const swing = Math.sin(ph) * 0.4 * g;
  for (const [name, sgn] of [['legFL', 1], ['legFR', -1], ['legBL', -1], ['legBR', 1]] as const) {
    turn(rig, name, swing * sgn * (1 - legIn));
    if (legIn > 0) shift(rig, name, (name.endsWith('L') ? 1 : -1) * 0.9 * legIn, 0.6 * legIn, 0);
  }
}

export const TEKKI_SHAPE: BossShape = { build, pose, glow: RAW, shot: 0xdfe8ee };
