// B7: 宮崎 — 西都原の大埴輪: a clay warrior figure nine metres tall in unglazed reddish-brown terracotta —
// standing on a hollow cylinder with bands and round holes in it instead of legs, a flared skirt of
// armour, a body of plates drawn into the clay, round shoulder guards, plain arms, a sword at its left
// side; a plain round head with a helmet with a ridge and flaps, and in its face three round holes —
// two eyes and a mouth — through which the ember inside its hollow head glows (the weak point: data/
// bosses/haniwa.ts — the clay round the face, and the ember behind the holes). Pose 1 (HANIWA_LEAN):
// it leans back, face up. Bones: base (it hops on it), body, sword arm, the ember's glow.

import { HANIWA_EMBER, HANIWA_LEAN } from '../../../data/bosses/haniwa.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const CLAY = 0xb06a3e;
const CLAY2 = 0x9a5a32;
const LINE = 0x6e3e22;
const HOLE = 0x140806;
const EMBER = 0xffa040;

function build(r: RigBuilder): void {
  r.bone('base', null, [0, 0, 0]);
  r.bone('body', 'base', HANIWA_LEAN.pivot);
  r.bone('armR', 'body', [1.55, 5.9, 0]);
  r.bone('ember', 'body', HANIWA_EMBER);
  // The hollow cylinder: bands and round holes.
  r.limb('base', [0, 0, 0], [0, 3.2, 0], 1.7, 1.5, CLAY, { seg: 12 });
  for (const y of [0.9, 2.1]) r.limb('base', [0, y - 0.08, 0], [0, y + 0.08, 0], 1.62 - y * 0.06, 1.6 - y * 0.06, CLAY2, { seg: 12 });
  for (const a of [0.6, 2.2, 3.8, 5.4]) r.ball('base', [Math.sin(a) * 1.58, 1.5, -Math.cos(a) * 1.58], [0.28, 0.28, 0.28], HOLE, { seg: 5 });
  // The skirt of armour, the body with its plates drawn in the clay, the belt.
  r.limb('body', [0, 3.0, 0], [0, 3.9, 0], 1.85, 1.4, CLAY2, { seg: 12 });
  r.limb('body', [0, 3.8, 0], [0, 6.1, 0], 1.3, 1.2, CLAY, { seg: 12 });
  r.limb('body', [0, 4.0, 0], [0, 4.25, 0], 1.33, 1.33, LINE, { seg: 12 });
  for (const y of [4.8, 5.4]) r.stroke('body', -0.9, y, 0.9, y, -1.24, 0.07, LINE, { d: 0.08 });
  for (const x of [-0.55, 0, 0.55]) r.stroke('body', x, 4.35, x, 5.9, -1.24, 0.06, LINE, { d: 0.08 });
  for (const sx of [-1, 1]) r.ball('body', [sx * 1.35, 5.95, 0], [0.62, 0.42, 0.62], CLAY2, { seg: 8 });
  // The left arm resting on the sword at its side.
  r.limb('body', [-1.55, 5.9, 0], [-1.7, 4.4, -0.3], 0.38, 0.32, CLAY, { seg: 6 });
  r.limb('body', [-1.7, 4.4, -0.3], [-1.3, 3.95, -0.75], 0.32, 0.28, CLAY, { seg: 6 });
  r.limb('body', [-1.2, 4.2, -0.9], [-1.55, 1.9, -0.3], 0.13, 0.11, CLAY2, { seg: 5 });
  r.box('body', [-1.2, 4.25, -0.9], [0.5, 0.12, 0.5], LINE);
  // The right arm (it draws and cuts with it).
  r.limb('armR', [1.55, 5.9, 0], [1.6, 4.6, -0.4], 0.38, 0.32, CLAY, { seg: 6 });
  r.limb('armR', [1.6, 4.6, -0.4], [1.6, 4.0, -0.8], 0.32, 0.28, CLAY, { seg: 6 });
  r.limb('armR', [1.6, 4.0, -0.95], [1.6, 4.2, -3.2], 0.1, 0.06, CLAY2, { seg: 4 });
  // Neck and head: a plain round head; in the face three round holes, the glow of the ember in each.
  r.limb('body', [0, 6.0, 0], [0, 6.8, 0], 0.62, 0.6, CLAY, { seg: 8 });
  r.ball('body', [0, 7.6, 0], [1.0, 1.1, 0.95], CLAY, { seg: 12 });
  for (const [x, y, s] of [[-0.38, 7.85, 0.2], [0.38, 7.85, 0.2], [0, 7.2, 0.24]] as const) {
    r.ball('body', [x, y, -0.86], [s, s * 0.85, 0.12], HOLE, { seg: 7 });
    r.ball('ember', [x, y, -0.95], [s * 0.6, s * 0.5, 0.06], EMBER, { glow: true, seg: 6 });
  }
  r.ball('ember', HANIWA_EMBER, [0.42, 0.42, 0.42], EMBER, { glow: true, seg: 7 });
  // The helmet: a cap with a ridge, flaps over the neck and the cheeks.
  r.ball('body', [0, 8.45, 0.05], [1.02, 0.55, 1.0], CLAY2, { seg: 10 });
  r.box('body', [0, 8.95, 0.05], [0.18, 0.35, 1.9], CLAY2);
  r.limb('body', [0, 8.1, 0.05], [0, 8.25, 0.05], 1.12, 1.12, LINE, { seg: 10 });
  r.box('body', [0, 7.4, 0.85], [1.6, 1.1, 0.16], CLAY2, { rx: 0.15 });
  for (const sx of [-1, 1]) r.box('body', [sx * 0.98, 7.45, -0.1], [0.14, 1.0, 0.9], CLAY2);
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 3.0);
  const g = Math.min(1.5, gaitAmount(b, 2.0));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  // It goes in hops on its cylinder.
  let hop = Math.abs(Math.sin(ph)) * 0.5 * g;
  let lean = HANIWA_LEAN.angle * b.pose;
  let cut = 0;
  let sway = 0;
  if (p.anim === 'hop' && p.phase === 'active') hop = 1.4 * Math.abs(Math.sin(p.k * Math.PI * 3));
  else if (p.anim === 'hop' && p.phase === 'windup') hop = -0.25 * p.k;
  else if (p.anim === 'sword') cut = p.phase === 'windup' ? -1.6 * p.k : p.phase === 'active' ? -1.6 + 2.4 * p.k : 0.8 * (1 - p.k);
  else if (p.anim === 'moan') sway = Math.sin(p.time * 3) * 0.08 * k;
  else if (p.anim === 'sparks' && p.phase === 'active') lean += 0.08 * bump(p.k);
  shift(rig, 'base', 0, hop, 0);
  turn(rig, 'base', 0, sway, sway * 0.5);
  turn(rig, 'body', lean, 0, 0);
  turn(rig, 'armR', cut, cut * 0.4, 0);
}

export const HANIWA_SHAPE: BossShape = { build, pose, glow: EMBER, shot: 0xffa040 };
