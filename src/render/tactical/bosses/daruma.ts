// B3: 群馬 — 高崎の大だるま: a papier-mâché daruma as tall as a house, red lacquer faded and flaking to
// the paper, gold swirls on the belly and the sides, a pale face framed in gold with brows like
// cranes and a beard like a turtle's shell brushed in black — one eye painted in, one still blank.
// Its round bottom is black lacquer with the weight inside glowing like embers through the cracks:
// rocked far back (pose 1 — data/bosses/daruma.ts DARUMA_ROCK) the bottom turns to the front (the
// weak point). No limbs: it wobbles, rocks and rolls. Bones: rock (about the back of its bottom,
// for the pose), body (about its middle, for rolling and falling on its face).

import { DARUMA_ROCK } from '../../../data/bosses/daruma.ts';
import type { BossBody } from '../../../core/types.ts';
import { bump, restPose, shift, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const RED = 0xa52a20;
const RED2 = 0x8a2219;
const RED3 = 0x5e1712;
const PAPER = 0xc9b48e;
const GOLD = 0xc49a3c;
const FACE = 0xe4d9c0;
const BLACK = 0x171310;
const GREY = 0x4a4440;
const WHITE = 0xece5d4;
const EMBER = 0xff6a28;

const C: readonly [number, number, number] = [0, 3.4, 0.1];
const R: readonly [number, number, number] = [3.0, 3.45, 2.95];
/** The front surface of the body at (x, y), pushed out by `out`. */
const front = (x: number, y: number, out = 0.02): [number, number, number] => {
  const q = 1 - (x / R[0]) ** 2 - ((y - C[1]) / R[1]) ** 2;
  return [x, y, C[2] - R[2] * Math.sqrt(Math.max(0, q)) - out];
};

function build(r: RigBuilder): void {
  r.bone('rock', null, DARUMA_ROCK.pivot);
  r.bone('body', 'rock', C);
  // The body: an egg of red lacquer, darker below, flaking to the paper here and there.
  r.ball('body', C, R, RED, { seg: 22 });
  r.ball('body', [0, 1.3, 0.1], [2.55, 1.2, 2.5], RED2, { seg: 16 });
  for (const [x, y, w, h] of [[2.2, 2.6, 0.5, 0.35], [-1.6, 1.6, 0.6, 0.3], [1.0, 5.9, 0.4, 0.25]] as const) {
    const f = front(x, y, 0.03);
    r.box('body', f, [w, h, 0.05], PAPER, { ry: -x * 0.3, rx: (y - C[1]) * 0.25 });
  }
  // The black bottom with the weight glowing through it (the weak point when it rocks back).
  r.ball('body', [0, 0.25, 0.1], [2.2, 0.3, 2.15], BLACK, { seg: 14 });
  r.ball('body', [0, 0.02, -0.1], [1.25, 0.14, 1.25], EMBER, { glow: true, seg: 12 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    r.box('body', [Math.cos(a) * 1.55, 0.06, 0.1 + Math.sin(a) * 1.5], [0.9, 0.04, 0.07], EMBER, { ry: -a, glow: true });
  }
  // The face in its gold frame.
  r.ball('body', [0, 4.4, -2.15], [1.75, 1.55, 0.72], GOLD, { seg: 14 });
  r.ball('body', [0, 4.4, -2.22], [1.55, 1.35, 0.75], FACE, { seg: 14 });
  // Eyes: the left one painted in, the right still blank (front: the daruma's left is -x).
  for (const sx of [-1, 1]) {
    r.ball('body', [sx * 0.55, 4.6, -2.9], [0.38, 0.38, 0.1], WHITE, { seg: 10 });
    r.ball('body', [sx * 0.55, 4.6, -2.86], [0.44, 0.44, 0.08], BLACK, { seg: 10 });
  }
  r.ball('body', [-0.55, 4.6, -3.0], [0.2, 0.2, 0.05], BLACK, { seg: 8 });
  // Brows like cranes in flight: two sweeping strokes each, thick at the middle.
  for (const sx of [-1, 1]) {
    r.stroke('body', sx * 0.15, 5.05, sx * 0.75, 5.35, -2.95, 0.16, BLACK, { d: 0.06 });
    r.stroke('body', sx * 0.75, 5.35, sx * 1.25, 5.15, -2.85, 0.1, BLACK, { d: 0.06 });
  }
  // Nose, mouth, and the beard like a turtle's shell: brushed scales round the chin.
  r.box('body', [0, 4.15, -2.98], [0.14, 0.3, 0.05], GREY);
  r.stroke('body', -0.3, 3.82, 0.3, 3.82, -2.96, 0.06, RED3, { d: 0.05 });
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * (0.15 + (i / 8) * 0.7);
    const x = Math.cos(a) * 1.05;
    const y = 3.95 - Math.sin(a) * 0.62;
    r.stroke('body', x - 0.16, y + 0.04, x + 0.16, y - 0.06, front(x, y, 0.03)[2], 0.09, BLACK, { d: 0.05 });
  }
  for (const sx of [-1, 1]) r.stroke('body', sx * 1.25, 4.7, sx * 1.3, 3.7, -2.55, 0.08, BLACK, { d: 0.06 });
  // Gold swirls on the belly and the sides.
  for (const [x0, y0, x1, y1] of [[-1.4, 2.6, -0.6, 2.2], [-0.6, 2.2, 0.2, 2.5], [0.2, 2.5, 1.2, 2.1], [-1.0, 1.8, 0.0, 1.6], [0.0, 1.6, 1.0, 1.75]] as const) {
    const m = front((x0 + x1) / 2, (y0 + y1) / 2, 0.04);
    r.stroke('body', x0, y0, x1, y1, m[2], 0.13, GOLD, { d: 0.06 });
  }
  for (const sx of [-1, 1]) {
    r.ball('body', [sx * 2.75, 3.6, -0.6], [0.12, 0.9, 0.7], GOLD, { seg: 8, ry: sx * 0.35 });
    r.ball('body', [sx * 2.8, 3.6, -0.6], [0.1, 0.6, 0.45], RED, { seg: 8, ry: sx * 0.35 });
  }
  // A ring of gold round the top.
  r.limb('body', [0, 6.15, 0.1], [0, 6.3, 0.1], 1.85, 1.75, GOLD, { seg: 16 });
}

/** The angle it has rolled through, per body (the shape keeps it so that a roll starts and ends upright). */
const rolls = new WeakMap<BossBody, { g0: number; last: number }>();

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  // Rocked back with the pose; a wobble from side to side as it goes, a slow sway standing.
  let rock = DARUMA_ROCK.angle * b.pose + Math.sin(p.time * 0.9) * 0.03;
  let pitch = 0;
  let roll = Math.sin(b.gait * 1.4) * 0.14 * Math.min(1, b.speed / 1.8) + Math.sin(p.time * 1.3) * 0.02;
  let drop = 0;
  if (p.anim === 'roll') {
    let st = rolls.get(b);
    if (!st) rolls.set(b, (st = { g0: b.gait, last: 0 }));
    if (p.phase === 'windup') {
      st.g0 = b.gait;
      pitch = -0.5 * p.k;
      st.last = pitch;
    } else if (p.phase === 'active') {
      pitch = -0.5 - (b.gait - st.g0) / 3.1;
      st.last = pitch;
    } else if (p.phase === 'recover') {
      // Back upright from wherever the roll left it (the nearest whole turn).
      const turns = Math.round(st.last / (Math.PI * 2)) * Math.PI * 2;
      pitch = turns + (st.last - turns) * (1 - p.k);
    }
    roll = 0;
  } else if (p.anim === 'bump') {
    roll = p.phase === 'windup' ? -0.35 * p.k : p.phase === 'active' ? -0.35 + 0.8 * p.k : p.phase === 'recover' ? 0.45 * (1 - p.k) : 0;
  } else if (p.anim === 'topple' || p.anim === 'okiagari') {
    // Rocked back in the windup (the pose), then thrown forward onto its face, and back up.
    const flat = p.anim === 'okiagari' ? 1.45 : 1.05;
    if (p.phase === 'active') {
      rock = DARUMA_ROCK.angle * (1 - p.k);
      pitch = -flat * p.k;
      drop = -0.6 * p.k;
    } else if (p.phase === 'recover') {
      rock = 0;
      const lie = p.anim === 'okiagari' ? Math.min(1, (1 - p.k) * 2) : 1 - p.k;
      pitch = -flat * lie;
      drop = -0.6 * lie + (p.anim === 'okiagari' ? 0.9 * bump(Math.max(0, p.k * 2 - 1)) : 0);
    }
  }
  turn(rig, 'rock', rock);
  turn(rig, 'body', pitch, 0, roll);
  shift(rig, 'body', 0, drop, 0);
}

export const DARUMA_SHAPE: BossShape = { build, pose, glow: EMBER };
