// B5: 大阪 — 浪速の大蛸: an octopus the size of a lorry, dark red-brown and mottled, a great bulb of a
// mantle leaning back, eyes with amber slit pupils that glow (the weak point, always there), eight
// arms along the street with pale suckers beneath, an iron griddle plate of a takoyaki stall held
// up in its front-right arm. From half health four arms (data/bosses/tako.ts TAKO_LOST) are shot
// off: only stumps are left. Bones: body (mantle, head, eyes), a hub the arms turn round (the
// whirl), an arm bone each, the griddle.

import { TAKO_ARMS, TAKO_LOST } from '../../../data/bosses/tako.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const SKIN = 0x6e2a20;
const SKIN2 = 0x8a3a2a;
const MOTTLE = 0x4a1a14;
const SUCKER = 0xd8b8a0;
const EYEW = 0xcab898;
const PUPIL = 0xffb040;
const IRON = 0x2e2c2a;

function build(r: RigBuilder): void {
  r.bone('body', null, [0, 2.4, 0]);
  r.bone('hub', null, [0, 0, 0]);
  TAKO_ARMS.forEach(([x, z], i) => {
    const l = Math.hypot(x, z);
    r.bone(`arm${i + 1}`, 'hub', [(x / l) * 1.6, 1.3, (z / l) * 1.6]);
  });
  r.bone('griddle', 'arm2', [3.2 * 0.6, 0.9, -7.4 * 0.6]);
  // The mantle leaning back, mottled; the head with its eyes.
  r.ball('body', [0, 5.0, 1.9], [1.9, 2.0, 2.5], SKIN, { seg: 12, rx: -0.45 });
  r.ball('body', [0.7, 5.8, 1.3], [0.6, 0.5, 0.7], MOTTLE, { seg: 6 });
  r.ball('body', [-0.8, 4.6, 2.9], [0.55, 0.6, 0.6], MOTTLE, { seg: 6 });
  r.ball('body', [0.3, 6.4, 2.8], [0.5, 0.4, 0.5], SKIN2, { seg: 6 });
  r.ball('body', [0, 2.9, -0.4], [1.5, 1.3, 1.45], SKIN2, { seg: 12 });
  for (const sx of [-1, 1]) {
    r.ball('body', [sx * 0.95, 3.5, -1.4], [0.48, 0.44, 0.38], EYEW, { seg: 8 });
    r.box('body', [sx * 0.95, 3.5, -1.76], [0.42, 0.12, 0.06], PUPIL, { glow: true });
    r.ball('body', [sx * 0.95, 3.95, -1.3], [0.5, 0.15, 0.3], SKIN, { seg: 5 });
  }
  r.limb('body', [1.3, 2.6, -0.2], [1.9, 2.1, 0.2], 0.3, 0.22, SKIN2, { seg: 5 });
  // The arms: three tapering segments each, curling up at the tip, suckers beneath.
  TAKO_ARMS.forEach(([x, z], i) => {
    const bone = `arm${i + 1}`;
    const l = Math.hypot(x, z);
    const ux = x / l;
    const uz = z / l;
    const pt = (t: number, y: number): [number, number, number] => [ux * (1.6 + (l - 1.6) * t), y, uz * (1.6 + (l - 1.6) * t)];
    r.limb(bone, pt(0, 1.3), pt(0.4, 0.55), 0.5, 0.36, SKIN, { seg: 6 });
    r.limb(bone, pt(0.4, 0.55), pt(0.8, 0.35), 0.36, 0.2, SKIN2, { seg: 6 });
    r.limb(bone, pt(0.8, 0.35), pt(1.0, 0.9), 0.2, 0.05, SKIN, { seg: 5 });
    for (const t of [0.25, 0.5, 0.7]) r.ball(bone, pt(t, 0.25 + (1 - t) * 0.4), [0.16, 0.08, 0.16], SUCKER, { seg: 4 });
  });
  // The iron griddle of a takoyaki stall, its rows of cups.
  r.box('griddle', [3.2 * 0.6, 1.0, -7.4 * 0.6], [1.6, 0.14, 1.1], IRON, { rz: 0.4 });
  // The stumps of the arms it loses stay at its sides.
  for (const i of TAKO_LOST) {
    const [x, z] = TAKO_ARMS[i]!;
    const l = Math.hypot(x, z);
    r.ball('hub', [(x / l) * 2.0, 1.1, (z / l) * 2.0], [0.48, 0.42, 0.48], SKIN2, { seg: 6 });
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  // Four arms shot off from half health.
  if (b.phase >= 1) for (const i of TAKO_LOST) rig.bones[`arm${i + 1}`]!.scale.setScalar(0.001);
  const ph = gaitPhase(b, 3);
  const g = Math.min(1.6, gaitAmount(b, 2));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  let spin = 0;
  let rear = 0;
  let lift = 0;
  let frontUp = 0;
  let griddle = 0;
  if (p.anim === 'lash') {
    frontUp = p.phase === 'windup' ? 0.7 * p.k : p.phase === 'active' ? 0.7 - 1.0 * p.k : p.phase === 'recover' ? -0.3 * (1 - p.k) : 0;
  } else if (p.anim === 'wrap') {
    rear = p.phase === 'windup' ? 0.3 * p.k : 0;
    lift = p.phase === 'active' ? 2.2 * bump(p.k) : 0;
    frontUp = 0.5 * k;
  } else if (p.anim === 'griddle') {
    griddle = p.phase === 'windup' ? 1.6 * p.k : p.phase === 'active' ? 1.6 - 2.2 * p.k : p.phase === 'recover' ? -0.6 * (1 - p.k) : 0;
    if (p.phase === 'active' || (p.phase === 'recover' && p.k < 0.7)) rig.bones.griddle!.scale.setScalar(0.001);
  } else if (p.anim === 'whirl' && (p.phase === 'active' || p.phase === 'windup')) {
    spin = p.phase === 'active' ? p.k * Math.PI * 2 : -0.3 * p.k;
  }
  shift(rig, 'body', 0, Math.sin(p.time * 1.2) * 0.08 + lift, 0);
  turn(rig, 'body', -rear + Math.sin(ph) * 0.04 * g);
  shift(rig, 'hub', 0, lift, 0);
  turn(rig, 'hub', 0, spin);
  TAKO_ARMS.forEach(([x, z], i) => {
    const l = Math.hypot(x, z);
    // Writhing: each arm lifts and settles on its own rhythm; the front ones rise to lash.
    const w = Math.sin(p.time * 1.6 + i * 1.3 + ph) * (0.06 + 0.06 * g);
    let up = w;
    if ((i < 2 && frontUp !== 0) || (i < 4 && p.anim === 'wrap')) up += frontUp;
    if (i === 1 && griddle !== 0) up = griddle;
    // Tip it up about the axis across the arm.
    turn(rig, `arm${i + 1}`, (up * -z) / l, 0, (up * x) / l);
  });
}

export const TAKO_SHAPE: BossShape = { build, pose, glow: PUPIL, shot: 0x2e2c2a };
