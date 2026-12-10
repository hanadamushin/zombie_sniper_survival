// B2: 福島 — 会津の大赤べこ: an ox of red-lacquered papier-mâché, weathered — the paint cracked, paper
// peeling at the edges — patterned on its back and flanks with round spots of black, white and gold,
// a gold-and-white collar, a short black tail. The head hangs loose on its hook before the body: a
// black-painted face with thin white lines for brows and small eyes, short black horns, ears out
// sideways. It nods as it goes. Thrown up (pose 1 — data/bosses/akabeko.ts AKABEKO_HEAD), the head
// leaves the hollow of the neck open, red-lit inside (the weak point). A folk toy grown huge, not
// a mascot: no smile, no cheeks. Bones: body, head (on its hook), four legs, tail.

import { AKABEKO_HEAD } from '../../../data/bosses/akabeko.ts';
import { gaitAmount, gaitPhase, restPose, turn, type PoseInput, type Rig, type RigBuilder } from './rig.ts';
import type { BossShape } from './index.ts';

const RED = 0xa82a20;
const RED2 = 0x8a2018;
const RED3 = 0x6e1a14;
const BLACK = 0x161414;
const WHITE = 0xe8e0cc;
const GOLD = 0xc9a040;
const PAPER = 0xcab894;
const HOLLOW = 0xd8502a;

function build(r: RigBuilder): void {
  r.bone('body', null, [0, 2.6, 0.3]);
  r.bone('head', 'body', AKABEKO_HEAD.pivot);
  r.bone('tail', 'body', [0, 3.0, 3.2]);
  for (const [name, x, z] of [['legFL', -0.9, -1.4], ['legFR', 0.9, -1.4], ['legBL', -0.9, 2.0], ['legBR', 0.9, 2.0]] as const) r.bone(name, null, [x, 1.7, z]);
  // The body: a round barrel of red lacquer, darker underneath, cracks and peeled paper.
  r.ball('body', [0, 2.65, 0.35], [1.55, 1.4, 2.75], RED, { seg: 14 });
  r.ball('body', [0, 2.15, 0.35], [1.35, 0.9, 2.4], RED2, { seg: 10 });
  for (const [x, y, z, a] of [[1.4, 2.9, -0.8, 0.4], [-1.45, 2.4, 1.2, -0.3], [0.6, 3.95, 1.8, 0.1]] as const) r.box('body', [x, y, z], [0.08, 0.5, 0.06], RED3, { rz: a, ry: a });
  r.box('body', [-1.5, 2.0, -0.2], [0.06, 0.55, 0.7], PAPER, { ry: 0.1 });
  // Spots on the back and the flanks: black rimmed with gold, white, gold.
  const spots: readonly (readonly [number, number, number])[] = [[0, 1.0, 0], [0.9, 0.95, 1], [-0.9, 0.95, 2], [0.4, 0.5, 2], [-0.4, 0.45, 0], [0, 0.1, 1], [0.75, -0.25, 0], [-0.75, -0.3, 1]];
  for (const [ax, el, kind] of spots) {
    // A disc on the body's surface (azimuth ax round the long axis, el along it).
    const x = Math.sin(ax) * 1.5;
    const y = 2.65 + Math.cos(ax) * 1.36;
    const z = 0.35 + el * 2.2;
    const c = kind === 0 ? BLACK : kind === 1 ? WHITE : GOLD;
    r.ball('body', [x, y, z], [0.36, 0.06, 0.36], kind === 0 ? GOLD : RED3, { seg: 8, rz: -ax });
    r.ball('body', [x * 1.02, 2.65 + (y - 2.65) * 1.02, z], [0.3, 0.07, 0.3], c, { seg: 8, rz: -ax });
  }
  // The collar at the neck, the hollow of the neck (weak point) inside it.
  r.limb('body', [0, 3.05, -2.05], [0, 3.05, -2.3], 0.95, 0.85, GOLD, { seg: 12 });
  r.limb('body', [0, 3.05, -2.28], [0, 3.05, -2.36], 0.86, 0.86, WHITE, { seg: 12 });
  r.ball('body', [0, 3.0, -2.4], [0.6, 0.55, 0.25], HOLLOW, { glow: true, seg: 10 });
  // The head on its hook: black face, red crown, small eyes in white lines, horns, ears, muzzle.
  r.ball('head', [0, 3.0, -3.3], [0.85, 0.8, 1.05], RED, { seg: 12 });
  r.ball('head', [0, 2.75, -4.1], [0.62, 0.55, 0.5], BLACK, { seg: 10 });
  r.box('head', [0, 2.55, -4.5], [0.7, 0.3, 0.2], RED3);
  for (const sx of [-1, 1]) {
    r.box('head', [sx * 0.42, 3.4, -4.0], [0.4, 0.05, 0.05], WHITE, { rz: sx * -0.3 });
    r.ball('head', [sx * 0.42, 3.22, -4.0], [0.1, 0.06, 0.05], WHITE);
    r.ball('head', [sx * 0.42, 3.22, -4.04], [0.05, 0.04, 0.03], BLACK);
    r.cone('head', [sx * 0.45, 3.65, -3.2], [sx * 0.85, 4.15, -3.35], 0.15, BLACK, { seg: 5 });
    r.ball('head', [sx * 0.95, 3.35, -2.95], [0.38, 0.14, 0.22], RED2, { seg: 8 });
    r.ball('head', [sx * 0.25, 2.6, -4.55], [0.08, 0.06, 0.03], RED3);
  }
  r.box('head', [0, 3.75, -3.35], [0.9, 0.06, 0.7], GOLD);
  // Legs: short, stubby, black hooves.
  for (const [bone, x, z] of [['legFL', -0.9, -1.4], ['legFR', 0.9, -1.4], ['legBL', -0.9, 2.0], ['legBR', 0.9, 2.0]] as const) {
    r.limb(bone, [x, 1.9, z], [x, 0.45, z], 0.48, 0.42, RED2, { seg: 8 });
    r.limb(bone, [x, 0.45, z], [x, 0.0, z], 0.44, 0.46, BLACK, { seg: 8 });
  }
  r.limb('tail', [0, 3.0, 3.1], [0, 1.9, 3.5], 0.12, 0.08, BLACK, { seg: 5 });
  r.ball('tail', [0, 1.8, 3.55], [0.18, 0.28, 0.18], BLACK, { seg: 6 });
}

function pose(rig: Rig, p: PoseInput): void {
  restPose(rig);
  const b = p.body;
  const ph = gaitPhase(b, 4.2);
  const g = Math.min(1.6, gaitAmount(b, 3));
  // The nod: the head bobs on its hook as it goes (and a little standing still).
  let nod = Math.sin(p.time * 2.2) * 0.06 + Math.sin(ph * 2) * 0.18 * g;
  let side = Math.sin(p.time * 1.1) * 0.08;
  if (p.anim === 'charge') {
    // Head up and shaking from side to side.
    side = Math.sin(p.time * 14) * 0.35 * b.pose;
    nod += Math.sin(p.time * 9) * 0.08 * b.pose;
  } else if (p.anim === 'toss') {
    const a = p.phase === 'windup' ? -0.7 * p.k : p.phase === 'active' ? -0.7 + 1.6 * p.k : p.phase === 'recover' ? 0.9 * (1 - p.k) : 0;
    side = a;
    nod = 0.2 * Math.abs(a);
  } else if (p.anim === 'nod') {
    // Up, then down hard on the ground.
    nod = p.phase === 'windup' ? 0.6 * p.k : p.phase === 'active' ? 0.6 - 1.3 * p.k : p.phase === 'recover' ? -0.7 * (1 - p.k) : 0;
  }
  turn(rig, 'head', AKABEKO_HEAD.angle * b.pose + nod * (1 - b.pose * 0.7), side);
  turn(rig, 'body', Math.sin(ph * 2) * 0.03 * g, 0, Math.sin(ph) * 0.04 * g);
  const swing = Math.sin(ph) * 0.55 * g;
  turn(rig, 'legFL', swing);
  turn(rig, 'legBR', swing);
  turn(rig, 'legFR', -swing);
  turn(rig, 'legBL', -swing);
  turn(rig, 'tail', Math.sin(p.time * 3) * 0.2, Math.sin(p.time * 2.3) * 0.3);
}

export const AKABEKO_SHAPE: BossShape = { build, pose, glow: HOLLOW };
