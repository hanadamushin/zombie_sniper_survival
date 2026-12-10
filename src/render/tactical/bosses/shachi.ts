// B4: 愛知 — 名古屋の金鯱: the golden ornament of the castle roof as a living thing eight metres long —
// a fierce head like a tiger's with a heavy brow, deep-set eyes, fangs and flame-like fins, a body
// plated in gold scales with a row of spines down the back, and the tail curled up behind with its
// fin fanned. Standing on its head (pose 1 — data/bosses/shachi.ts SHACHI_STAND) the body and tail
// swing up over it, and the bare patch on its back where scales were stripped faces the front,
// glowing red (the weak point). Kept light (880 triangles): Nagoya's area is the busiest.
// Bones: head, body (swings up), tail, two pectoral fins.

import { SHACHI_STAND } from '../../../data/bosses/shachi.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const GOLD = 0xc8a038;
const GOLD2 = 0xa48226;
const GOLD3 = 0xe0bc58;
const DARK = 0x1a1410;
const FANG = 0xe6dcc0;
const MOUTH = 0x4e1a12;
const BARE = 0xff5a3a;

function build(r: RigBuilder): void {
  r.bone('head', null, [0, 2.0, -2.4]);
  r.bone('body', null, SHACHI_STAND.pivot);
  r.bone('tail', 'body', [0, 2.6, 2.2]);
  r.bone('finL', 'body', [-1.0, 1.4, -1.2]);
  r.bone('finR', 'body', [1.0, 1.4, -1.2]);
  // The head: a tiger's brow and fangs, flame-like fins sweeping back.
  r.ball('head', [0, 2.1, -2.75], [1.2, 1.15, 1.25], GOLD, { seg: 12 });
  r.box('head', [0, 2.85, -3.65], [1.7, 0.3, 0.5], GOLD3, { rx: 0.35 });
  for (const sx of [-1, 1]) {
    r.ball('head', [sx * 0.52, 2.55, -3.75], [0.24, 0.2, 0.16], DARK, { seg: 6 });
    r.cone('head', [sx * 0.45, 1.55, -3.85], [sx * 0.42, 1.0, -3.95], 0.13, FANG, { seg: 4 });
    r.cone('head', [sx * 0.75, 3.0, -2.4], [sx * 1.3, 4.1, -1.4], 0.32, GOLD3, { seg: 4 });
    r.limb('head', [sx * 0.85, 1.7, -3.7], [sx * 2.1, 1.3, -3.4], 0.06, 0.03, GOLD2, { seg: 3 });
  }
  r.box('head', [0, 1.62, -3.78], [1.3, 0.42, 0.6], MOUTH);
  r.box('head', [0, 1.3, -3.6], [1.25, 0.25, 0.9], GOLD2);
  // The body plated in scales, a spine of fins down the back, the bare patch (the weak point).
  r.limb('body', [0, 2.0, -1.5], [0, 2.3, 2.3], 1.25, 1.0, GOLD, { seg: 10 });
  r.limb('body', [0, 1.45, -1.4], [0, 1.75, 2.2], 0.9, 0.7, GOLD3, { seg: 8 });
  for (const sx of [-1, 0, 1]) {
    for (let i = 0; i < 5; i++) {
      const z = -1.0 + i * 0.7;
      const rr = 1.22 - i * 0.04;
      r.box('body', [sx * rr * 0.75, 2.1 + rr * (sx === 0 ? 0.95 : 0.6) + i * 0.05, z], [0.5, 0.1, 0.5], GOLD2, { rz: -sx * 0.75, ry: 0.78 });
    }
  }
  r.ball('body', [0, 3.27, 0.6], [0.5, 0.14, 0.55], BARE, { glow: true, seg: 8 });
  for (let i = 0; i < 4; i++) r.cone('body', [0, 3.3, -0.6 + i * 0.75], [0, 4.0, -0.3 + i * 0.75], 0.2, GOLD3, { seg: 4 });
  // The tail curled up behind, its fin fanned.
  r.limb('tail', [0, 2.4, 2.2], [0, 4.0, 2.8], 0.8, 0.55, GOLD, { seg: 8 });
  r.limb('tail', [0, 4.0, 2.8], [0, 5.2, 3.4], 0.55, 0.38, GOLD, { seg: 8 });
  r.box('tail', [-0.5, 5.75, 3.3], [0.9, 1.3, 0.1], GOLD3, { rz: 0.5 });
  r.box('tail', [0.5, 5.75, 3.3], [0.9, 1.3, 0.1], GOLD3, { rz: -0.5 });
  // Pectoral fins it walks on.
  for (const [bone, sx] of [['finL', -1], ['finR', 1]] as const) r.ball(bone, [sx * 1.7, 0.6, -1.4], [0.85, 0.08, 0.55], GOLD3, { seg: 6, rz: sx * 0.5 });
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 4);
  const g = Math.min(1.4, gaitAmount(b, 2.4));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  let stand = SHACHI_STAND.angle * b.pose;
  let sway = Math.sin(ph) * 0.06 * g;
  let tail = Math.sin(p.time * 0.9) * 0.08;
  let shake = 0;
  let low = 0;
  let head = Math.sin(p.time * 0.6) * 0.03;
  if (p.anim === 'handstand' && p.phase === 'active') {
    // The tail comes over and down in front of it.
    stand -= 1.0 * bump(p.k);
  } else if (p.anim === 'scales' && p.phase === 'active') {
    shake = Math.sin(p.time * 30) * 0.12;
  } else if (p.anim === 'slide') {
    low = -0.5 * k;
    tail = 0.4 * k;
    sway = Math.sin(p.time * 6) * 0.08 * k;
  } else if (p.anim === 'spout') {
    head = 0.18 * k;
  }
  shift(rig, 'body', 0, low, 0);
  shift(rig, 'head', 0, low, 0);
  turn(rig, 'body', stand, sway, shake);
  turn(rig, 'head', head, -sway);
  turn(rig, 'tail', tail);
  const paddle = Math.sin(ph) * 0.45 * g;
  turn(rig, 'finL', 0, paddle);
  turn(rig, 'finR', 0, -paddle);
}

export const SHACHI_SHAPE: BossShape = { build, pose, glow: BARE, shot: 0xb8d8e8 };
