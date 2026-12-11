// B5: 兵庫 — 神戸港の鉄骨巨人, a giant eleven metres tall that has put itself together out of the
// port of Kobe: lattice girders of the gantry cranes for legs and hips, a shipping container for a
// chest, a crane's operator cab for a head, a crane boom for its right arm with the hook still
// swinging on its cable, a girder for its left. It swings the boom round across the quay; raises
// it, lifts a container off its back and drops it in front of it; and fires the hot rivets that
// hold it together from its chest. Wounded it casts the hook out and reels its prey in. Steel turns
// most rounds (×0.3–0.5). The slewing ring at the root of the boom — the bearing the boom turns on
// — glows red-hot when the boom is raised (the weak point): it is bare only then.
// Den: moved 225 m east and 175 m south of the government office, across the water onto the
// piers of the port (no shrine or temple in the territory).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the boom (its right arm) raised (render/tactical/bosses/tekkotsu.ts turns `boom` the same). */
export const TEKKOTSU_BOOM: BoneTurn = { pivot: [1.9, 8.6, 0], angle: 1.1 };

const raised = (p: readonly [number, number, number]): [number, number, number] => turnX(p, TEKKOTSU_BOOM);

export const TEKKOTSU: BossDef = {
  id: 'tekkotsu',
  pref: 28,
  radius: 250,
  denShift: [225, 175],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'brute'], onWake: 4, max: 12 },
  reward: { ears: 240, stock: { metal: 80, parts: 40, food: 20 }, ammo: 120 },
  bodies: [
    {
      shape: 'tekkotsu',
      name: 'tekkotsu',
      hp: 3400,
      scale: 1,
      radius: 2.6,
      height: 12,
      walk: 1.6,
      run: 3.6,
      turn: 0.9,
      keep: 16,
      offset: [0, 0],
      parts: [
        // The container chest and the girder hips: steel.
        { id: 'chest', a: [-1.7, 8.0, 0], b: [1.7, 8.0, 0], r: 1.4, mul: 0.5 },
        { id: 'hips', a: [0, 5.2, 0], b: [0, 6.8, 0], r: 1.0, mul: 0.5 },
        // The operator's cab.
        { id: 'cab', a: [0, 10.3, -0.3], r: 0.9, mul: 1.5 },
        // The slewing ring at the root of the boom: bare only with the boom raised.
        { id: 'ring', a: [1.9, 8.6, -1.3], r: 0.6, mul: 5.5, weak: true, exposed: true },
        { id: 'boom', a: [2.1, 8.4, -0.9], b: [2.4, 4.2, -9.2], r: 0.5, a1: raised([2.1, 8.4, -0.9]), b1: raised([2.4, 4.2, -9.2]), mul: 0.3 },
        { id: 'armL', a: [-2.3, 8.2, 0], b: [-2.6, 4.6, -1.6], r: 0.5, mul: 0.4 },
        { id: 'legL', a: [-1.2, 0.3, 0], b: [-1.2, 5.0, 0], r: 0.7, mul: 0.4 },
        { id: 'legR', a: [1.2, 0.3, 0], b: [1.2, 5.0, 0], r: 0.7, mul: 0.4 },
      ],
      attacks: [
        // The boom swung round across the quay.
        { id: 'swing', kind: 'melee', range: [0, 24], windup: 1.4, active: 0.5, recover: 1.5, cooldown: 5, weight: 4, damage: 40, reach: 24, arc: 1.5, anim: 'swing' },
        // Boom raised, a container lifted off its back and dropped in front of it.
        { id: 'drop', kind: 'slam', range: [6, 26], windup: 1.6, active: 0.4, recover: 1.8, cooldown: 7, weight: 3, damage: 50, radius: 7, ahead: 14, pose: 1, anim: 'drop' },
        // Hot rivets shot from its chest: fast and flat.
        { id: 'rivets', kind: 'shot', range: [10, 180], windup: 1.2, active: 0.6, recover: 1.2, cooldown: 5, weight: 4, damage: 10, speed: 55, count: 6, arc: 0.2, radius: 2, from: 'chest', anim: 'rivets' },
        // Second phase: the hook cast out on its cable reels its prey in.
        { id: 'hook', kind: 'grab', range: [12, 60], windup: 1.4, active: 0.4, recover: 1.6, cooldown: 9, weight: 3, damage: 18, reach: 60, pull: 30, arc: 0.25, pose: 1, phase: 1, anim: 'hook' },
      ],
    },
  ],
};
