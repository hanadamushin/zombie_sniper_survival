// B6: 山口 — 毒霧の大河豚: a tiger puffer swimming through the air three metres above the street, five
// metres long: an olive-brown back with dark spots, a white belly, the black, white-ringed blot behind
// each pectoral fin, small yellow-green eyes, a beak of white fused teeth, a fan of a tail. In pose 1
// (data/bosses/fugu.ts FUGU_PUFF) it swells to a ball nearly six metres across, its spines stand out,
// and the white belly stretched taut under the front of it glows (the weak point). Bones: body (it
// bobs in the air), puff (scaled), spines, belly, tail, two fins.

import { FUGU_C, FUGU_PUFF } from '../../../data/bosses/fugu.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const BACK = 0x6a5a3a;
const SPOT = 0x2a2418;
const WHITE = 0xe8e4d8;
const BLOT = 0x141210;
const FIN = 0xa89a5a;
const EYE = 0xb8b040;
const BEAK = 0xf0ece0;
const SPINE = 0xcfc6a8;
const TAUT = 0xfff2dc;

function build(r: RigBuilder): void {
  const [cx, cy, cz] = FUGU_C;
  r.bone('body', null, [cx, cy, cz]);
  r.bone('puff', 'body', [cx, cy, cz]);
  r.bone('spines', 'puff', [cx, cy, cz]);
  r.bone('belly', 'puff', [0, 2.85, -1.45]);
  r.bone('tail', 'puff', [0, 3.7, 2.6]);
  r.bone('finL', 'puff', [-1.35, 3.5, -0.5]);
  r.bone('finR', 'puff', [1.35, 3.5, -0.5]);
  // The fish: olive back with dark spots over a white belly; the blots behind the fins; eyes; beak.
  r.ball('puff', [0, 3.75, 0], [1.55, 1.35, 2.4], BACK, { seg: 12 });
  r.ball('puff', [0, 3.15, -0.1], [1.42, 0.95, 2.2], WHITE, { seg: 10 });
  for (const [x, y, z] of [[-0.8, 4.8, -0.4], [0.7, 4.85, 0.3], [0, 5.05, -0.9], [-0.5, 4.9, 1.1], [0.9, 4.5, -1.0], [-1.1, 4.4, 0.6], [1.1, 4.4, 1.0], [0, 4.8, 1.6]] as const) {
    r.ball('puff', [x, y, z], [0.22, 0.08, 0.22], SPOT, { seg: 5 });
  }
  for (const sx of [-1, 1]) {
    r.ball('puff', [sx * 1.47, 3.55, 0.25], [0.12, 0.55, 0.62], WHITE, { seg: 6 });
    r.ball('puff', [sx * 1.52, 3.55, 0.25], [0.1, 0.42, 0.48], BLOT, { seg: 6 });
    r.ball('puff', [sx * 0.85, 4.15, -1.55], [0.24, 0.24, 0.2], EYE, { seg: 6 });
    r.ball('puff', [sx * 0.9, 4.15, -1.72], [0.1, 0.12, 0.05], SPOT, { seg: 4 });
  }
  r.box('puff', [0, 3.45, -2.4], [0.6, 0.38, 0.3], BEAK);
  r.box('puff', [0, 3.45, -2.42], [0.62, 0.04, 0.31], SPOT);
  // Fins and the tail fan.
  for (const [bone, sx] of [['finL', -1], ['finR', 1]] as const) r.ball(bone, [sx * 1.7, 3.5, -0.35], [0.5, 0.5, 0.12], FIN, { seg: 6, ry: sx * 0.9 });
  r.limb('tail', [0, 3.7, 2.4], [0, 3.8, 3.4], 0.55, 0.3, BACK, { seg: 7 });
  r.ball('tail', [0, 3.8, 4.0], [0.1, 0.85, 0.65], FIN, { seg: 6 });
  r.ball('puff', [0, 5.0, 1.6], [0.08, 0.45, 0.35], FIN, { seg: 5 });
  // The spines: lying flat until it puffs up.
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 * 3.1;
    const t = (i + 0.5) / 22;
    const y = 1 - 2 * t;
    const rr = Math.sqrt(1 - y * y);
    const d: [number, number, number] = [Math.cos(a) * rr, y * 0.9, Math.sin(a) * rr];
    const base: [number, number, number] = [d[0] * 1.45, cy + d[1] * 1.35, d[2] * 2.0];
    r.cone('spines', base, [base[0] + d[0] * 0.55, base[1] + d[1] * 0.55, base[2] + d[2] * 0.4], 0.1, SPINE, { seg: 3 });
  }
  // The taut belly (the weak point): only once it puffs up.
  r.ball('belly', [0, 2.85, -1.45], [1.05, 0.95, 1.0], TAUT, { glow: true, seg: 9 });
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 4);
  const g = Math.min(1.6, gaitAmount(b, 2.4));
  // Fallen, it goes flat as it sinks (the belly's glow goes out with the puff).
  const u = p.phase === 'down' ? b.pose * Math.max(0, 1 - b.t / 1.2) : b.pose;
  rig.bones.puff!.scale.set(1 + (FUGU_PUFF[0] - 1) * u, 1 + (FUGU_PUFF[1] - 1) * u, 1 + (FUGU_PUFF[2] - 1) * u);
  rig.bones.spines!.scale.setScalar(0.55 + 0.45 * u);
  rig.bones.belly!.scale.setScalar(Math.min(1, Math.max(0.001, (u - 0.25) * 2)));
  let tilt = 0;
  let lift = Math.sin(p.time * 1.2) * 0.25;
  if (p.anim === 'dart' && p.phase === 'active') tilt = -0.15;
  else if (p.anim === 'bite' && p.phase === 'active') tilt = -0.25 * bump(p.k);
  else if (p.anim === 'fog' && p.phase === 'active') lift += 0.6 * bump(p.k);
  if (p.phase === 'down') lift = -2.6 * Math.min(1, b.t / 1.2);
  shift(rig, 'body', 0, lift, 0);
  turn(rig, 'body', tilt, Math.sin(ph) * 0.06 * g);
  const fin = Math.sin(p.time * 6 + (g > 0.2 ? p.time * 3 : 0)) * 0.35;
  turn(rig, 'finL', 0, fin);
  turn(rig, 'finR', 0, -fin);
  turn(rig, 'tail', 0, Math.sin(p.time * 2.5 + ph) * (0.25 + 0.2 * g) * (1 - u));
}

export const FUGU_SHAPE: BossShape = { build, pose, glow: TAUT, shot: 0x9aa05a };
