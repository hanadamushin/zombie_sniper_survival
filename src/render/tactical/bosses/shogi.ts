// B2: 山形 — 天童の王将と飛車: two shogi pieces of pale boxwood, pentagonal, with their names in black
// lacquer down the face — 王将 and 飛車 — grain in the wood, the edges darker. The king's 王 is
// gilded and glows (its weak point); the rook's point is split, light glowing in the crack (its
// weak point), and its back carries the red of its promoted side. They hop (the whole piece bounces
// as it goes) and fall forward onto their faces (pose 1 — data/bosses/shogi.ts SHOGI_FALL). Bones:
// `hop` (the bounce) and `piece` (the fall), one per body.

import { SHOGI_FALL, SHOGI_HALF, SHOGI_OUTLINE } from '../../../data/bosses/shogi.ts';
import { bump, gaitAmount, gaitPhase, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const WOOD = 0xb8935a;
const FACE = 0xdcbc80;
const GRAIN = 0xc9a76a;
const INK = 0x16110c;
const GILT = 0xf0c860;
const RED = 0x9e2a1c;
const CRACK = 0xffd890;

type Stroke = readonly [number, number, number, number];
/**
 * The characters, as strokes (x0, y0, x1, y1) as read: x to the reader's right. The upper character
 * round y 4.1, the lower round y 1.9. The face looks to −z, so its reader's right is −x (mirrored
 * below); the back's reader's right is +x.
 */
const OU: Stroke[] = [[-0.75, 4.85, 0.75, 4.85], [-0.6, 4.15, 0.6, 4.15], [-0.9, 3.4, 0.9, 3.4], [0, 3.4, 0, 4.85]];
const SHOU: Stroke[] = [
  [-0.6, 0.85, -0.6, 2.9], [-0.95, 2.35, -0.8, 2.1], [-0.95, 1.45, -0.68, 1.75],
  [-0.15, 2.85, 0.6, 2.97], [0.05, 2.55, 0.75, 2.65], [0.68, 2.95, 0.1, 2.2],
  [-0.25, 1.85, 0.95, 1.85], [0.55, 2.15, 0.55, 0.85], [0.55, 0.85, 0.32, 1.02], [0.12, 1.5, 0.25, 1.32],
];
const HI: Stroke[] = [
  [-0.7, 4.9, 0.5, 4.9], [0.5, 4.9, 0.6, 3.3], [0.6, 3.3, 0.88, 3.52], [0.7, 4.6, 0.95, 4.4], [0.7, 4.0, 0.95, 3.85],
  [-0.3, 4.5, -0.3, 3.3], [-0.75, 4.1, 0.1, 4.1], [-0.65, 3.6, 0.05, 3.6], [-0.75, 3.3, -0.35, 3.7],
];
const SHA: Stroke[] = [
  [-0.75, 2.85, 0.75, 2.85], [-0.5, 2.5, -0.5, 1.5], [0.5, 2.5, 0.5, 1.5], [-0.5, 2.5, 0.5, 2.5], [-0.5, 2.0, 0.5, 2.0],
  [-0.5, 1.5, 0.5, 1.5], [-0.9, 1.1, 0.9, 1.1], [0, 3.05, 0, 0.75],
];
/** The rook's promoted side (竜王, sketched) on its back. */
const RYUOU: Stroke[] = [
  [-0.7, 4.9, 0.7, 4.9], [0, 5.1, 0, 3.2], [-0.6, 4.3, 0.6, 4.3], [-0.6, 3.6, 0.65, 3.6], [0.65, 3.6, 0.65, 3.2],
  [-0.75, 2.7, 0.75, 2.7], [-0.6, 2.0, 0.6, 2.0], [-0.9, 1.2, 0.9, 1.2], [0, 1.2, 0, 2.7],
];

function piece(r: RigBuilder, top: Stroke[], bottom: Stroke[], king: boolean): void {
  r.bone('hop', null, [0, 0, 0]);
  r.bone('piece', 'hop', SHOGI_FALL.pivot);
  const h = SHOGI_HALF;
  r.prism('piece', SHOGI_OUTLINE, -h + 0.06, h - 0.06, WOOD);
  r.prism('piece', SHOGI_OUTLINE, -h, -h + 0.06, FACE);
  r.prism('piece', SHOGI_OUTLINE, h - 0.06, h, FACE);
  // Grain across the face and the back.
  for (const y of [0.55, 1.35, 2.45, 3.1, 3.95, 5.2]) {
    const w = y < 4.6 ? 2.3 - (y / 4.6) * 0.35 : 1.95 * (1 - (y - 4.6) / 1.7);
    for (const z of [-h - 0.01, h + 0.01]) r.stroke('piece', -w * 0.85, y, w * 0.85, y + 0.04, z, 0.04, GRAIN, { d: 0.02 });
  }
  for (const [x0, y0, x1, y1] of top) r.stroke('piece', -x0, y0, -x1, y1, -h - 0.03, 0.22, king ? GILT : INK, { glow: king });
  for (const [x0, y0, x1, y1] of bottom) r.stroke('piece', -x0, y0, -x1, y1, -h - 0.03, 0.2, INK);
  if (!king) {
    for (const [x0, y0, x1, y1] of RYUOU) r.stroke('piece', x0, y0, x1, y1, h + 0.03, 0.2, RED);
    // The split point, light in the crack.
    r.stroke('piece', 0, 6.3, 0.12, 5.6, -h - 0.02, 0.12, CRACK, { glow: true });
    r.stroke('piece', 0.12, 5.6, -0.05, 5.15, -h - 0.02, 0.1, CRACK, { glow: true });
    r.stroke('piece', 0, 6.3, 0.12, 5.6, h + 0.02, 0.12, CRACK, { glow: true });
    r.box('piece', [0.05, 5.9, 0], [0.12, 0.7, 2 * h + 0.04], CRACK, { glow: true, rz: -0.17 });
  }
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 3.2);
  const g = Math.min(1, gaitAmount(b, 1.8));
  const k = p.phase === 'windup' ? p.k : p.phase === 'active' ? 1 : p.phase === 'recover' ? 1 - p.k : 0;
  // A hop each stride; a rocking with it.
  let hop = Math.abs(Math.sin(ph / 2)) * 0.6 * g;
  let rock = Math.sin(ph) * 0.06 * g;
  let spin = 0;
  let lean = 0;
  if (p.anim === 'rook') {
    // The run: flat along the ground, leaning into it, no hops.
    hop = p.phase === 'windup' ? 0.4 * bump(p.k) : 0;
    lean = p.phase === 'active' ? -0.12 : -0.12 * k;
    rock = 0;
  } else if (p.anim === 'fling') {
    // Rocked back, then snapped forward as the pieces fly.
    lean = p.phase === 'windup' ? 0.25 * p.k : p.phase === 'active' ? 0.25 - 0.45 * p.k : -0.2 * (1 - p.k);
  } else if (p.anim === 'muster') {
    hop = 0.8 * bump(k);
  } else if (p.anim === 'promote') {
    spin = p.phase === 'active' ? p.k * Math.PI * 2 : 0;
    hop = 0.5 * bump(k);
  }
  shift(rig, 'hop', 0, hop, 0);
  turn(rig, 'hop', 0, spin, rock);
  // The fall follows the pose (the sim's).
  turn(rig, 'piece', SHOGI_FALL.angle * b.pose + lean * (1 - b.pose));
}

export const OUSHO_SHAPE: BossShape = { build: (r) => piece(r, OU, SHOU, true), pose, glow: GILT, shot: 0xd8b878 };
export const HISHA_SHAPE: BossShape = { build: (r) => piece(r, HI, SHA, false), pose, glow: CRACK };
