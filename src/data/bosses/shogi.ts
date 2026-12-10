// B2: 山形 — 天童の王将と飛車, two shogi pieces of Tendō, carved from wood as tall as a house, that
// hop through the city with the dead marching before them like pawns. The king (王将) keeps back:
// it flings small pieces across the board, calls its pawns, and falls flat on whoever comes close.
// The rook (飛車) runs at you in long straight lines, as a rook moves, and topples onto you; wounded
// it promotes, spinning round to show the red of its other side. Rounds bite into the wood; the
// king's gilded 王 is its weak point (on its face, always), the rook's is the cracked tip of its
// point. Two bars; when one falls the other rages.
// Den: moved 320 m north-west of the government office (whose lot is under its own buildings; north
// of it the wooded hill rises 20 m), onto the flat blocks of the town, where a piece can hop and the
// streets give long views.

import { turnX, type BoneTurn } from './pose.ts';
import type { BossBodyDef, BossDef, BossPartDef } from './types.ts';

/** Pose 1: the piece falls forward onto its face, about its front bottom edge (render/tactical/bosses/shogi.ts turns `piece` the same). */
export const SHOGI_FALL: BoneTurn = { pivot: [0, 0, -0.7], angle: -1.45 };
/** The piece's outline (front view; x, y in metres before `scale`) and its thickness. */
export const SHOGI_OUTLINE: readonly (readonly [number, number])[] = [[-2.3, 0], [2.3, 0], [1.95, 4.6], [0, 6.3], [-1.95, 4.6]];
export const SHOGI_HALF = 0.7;

/** The wood of a piece, as hit shapes: two bars across and the top; `fall` with every point. */
function wood(top: number): BossPartDef[] {
  const part = (id: string, a: [number, number, number], r: number, b?: [number, number, number]): BossPartDef =>
    b ? { id, a, b, r, a1: turnX(a, SHOGI_FALL), b1: turnX(b, SHOGI_FALL), mul: 1 } : { id, a, r, a1: turnX(a, SHOGI_FALL), mul: 1 };
  return [part('lower', [-1.6, 1.0, 0], 0.95, [1.6, 1.0, 0]), part('upper', [-1.3, 3.2, 0], 1.0, [1.3, 3.2, 0]), part('top', [0, 5.0, 0], top)];
}

const OUSHO: BossBodyDef = {
  shape: 'ousho',
  name: 'ousho',
  hp: 1900,
  scale: 1,
  radius: 2.4,
  height: 6.4,
  walk: 1.8,
  run: 3.5,
  turn: 1.2,
  keep: 28,
  offset: [-6, 0],
  parts: [
    ...wood(0.9),
    // The gilded 王 on its face.
    { id: 'mark', a: [0, 4.15, -0.75], r: 0.75, a1: turnX([0, 4.15, -0.75], SHOGI_FALL), mul: 5, weak: true },
  ],
  attacks: [
    // Small pieces flung across the board: they burst where they land.
    { id: 'fling', kind: 'shot', range: [12, 180], windup: 1.3, active: 0.4, recover: 1.3, cooldown: 4.5, weight: 4, damage: 22, speed: 45, count: 3, arc: 0.1, radius: 3.5, from: 'top', anim: 'fling' },
    // It falls flat on its face onto whoever stands close.
    { id: 'fall', kind: 'slam', range: [0, 9], windup: 1.4, active: 0.3, recover: 2.0, cooldown: 6, weight: 3, damage: 55, radius: 5, ahead: 4.5, pose: 1, anim: 'fall' },
    // Its pawns march.
    { id: 'muster', kind: 'summon', range: [0, 400], windup: 1.5, active: 0.5, recover: 0.8, cooldown: 18, weight: 2, damage: 0, count: 5, anim: 'muster' },
    // Second phase: a hail of pieces.
    { id: 'hail', kind: 'shot', range: [12, 160], windup: 1.6, active: 0.6, recover: 1.4, cooldown: 9, weight: 2, damage: 16, speed: 42, count: 7, arc: 0.25, radius: 3, phase: 1, from: 'top', anim: 'fling' },
  ],
};

const HISHA: BossBodyDef = {
  shape: 'hisha',
  name: 'hisha',
  hp: 1700,
  scale: 0.85,
  radius: 2.4,
  height: 6.4,
  walk: 3,
  run: 9,
  turn: 2.4,
  keep: 3,
  offset: [6, 0],
  parts: [
    ...wood(0.8),
    // The cracked tip of its point.
    { id: 'tip', a: [0, 5.95, 0], r: 0.5, a1: turnX([0, 5.95, 0], SHOGI_FALL), mul: 4.5, weak: true },
  ],
  attacks: [
    // The rook's move: a long straight run at its prey.
    { id: 'rook', kind: 'charge', range: [14, 170], windup: 1.1, active: 2.8, recover: 1.6, cooldown: 5, weight: 4, damage: 42, speed: 22, radius: 2.6, anim: 'rook' },
    // Toppled forward onto whoever is close.
    { id: 'topple', kind: 'slam', range: [0, 8], windup: 1.0, active: 0.3, recover: 1.6, cooldown: 4, weight: 3, damage: 40, radius: 4.5, ahead: 4, pose: 1, anim: 'fall' },
    // Second phase: promoted — it spins round, the red of its other side flashing.
    { id: 'promote', kind: 'slam', range: [0, 9], windup: 1.2, active: 0.5, recover: 1.2, cooldown: 6, weight: 2, damage: 34, radius: 8, phase: 1, anim: 'promote' },
  ],
};

export const SHOGI: BossDef = {
  id: 'shogi',
  pref: 6,
  radius: 250,
  denShift: [-250, -200],
  phaseAt: 0.5,
  phase2: { speed: 1.15, cooldown: 0.8, damage: 1.15 },
  enrage: { speed: 1.35, cooldown: 0.65, damage: 1.3 },
  minions: { kinds: ['walker'], onWake: 6, max: 12 },
  reward: { ears: 200, stock: { wood: 60, parts: 20, food: 30, medicine: 15 }, ammo: 120 },
  bodies: [OUSHO, HISHA],
};
