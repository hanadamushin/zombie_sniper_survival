// B1: 沖縄 — a pair of shisa, the guardian lions of the roofs, grown to the size of a truck.
// 阿形 (open mouth) keeps its distance and spits fire across the square; the inside of its open
// mouth is the weak point. 吽形 (closed mouth) guards with its head and charges; its front shrugs off
// bullets, the seam down its back does not. Two bars side by side; when one falls the other rages.

import type { BossDef } from './types.ts';

export const SHISA: BossDef = {
  id: 'shisa',
  pref: 47,
  radius: 250,
  phaseAt: 0.5,
  phase2: { speed: 1.15, cooldown: 0.8, damage: 1.1 },
  enrage: { speed: 1.4, cooldown: 0.6, damage: 1.3 },
  minions: { kinds: ['walker'], onWake: 6, max: 10 },
  reward: { ears: 200, stock: { metal: 30, parts: 20, medicine: 15, cement: 30 }, ammo: 120 },
  bodies: [
    {
      shape: 'shisaOpen',
      name: 'shisaOpen',
      hp: 1700,
      scale: 1,
      radius: 1.8,
      height: 4.2,
      walk: 3,
      run: 7,
      turn: 2.6,
      keep: 40,
      offset: [-5, 0],
      parts: [
        { id: 'body', a: [0, 2.1, 1.6], b: [0, 2.4, -0.8], r: 1.3, mul: 1 },
        { id: 'head', a: [0, 3.5, -1.9], r: 1.15, a1: [0, 3.7, -2.0], mul: 1.8 },
        { id: 'mouth', a: [0, 3.0, -2.9], r: 0.6, a1: [0, 3.1, -3.0], mul: 5, weak: true, exposed: true },
        { id: 'legs', a: [0, 0.4, 1.4], b: [0, 0.4, -1.2], r: 0.8, mul: 0.6 },
      ],
      attacks: [
        // Fire from the open mouth: three balls that burst where they land.
        { id: 'spit', kind: 'shot', range: [12, 200], windup: 1.2, active: 0.6, recover: 1.4, cooldown: 4.5, weight: 4, damage: 22, speed: 48, count: 3, arc: 0.05, radius: 4, pose: 1, anim: 'spit' },
        { id: 'bite', kind: 'melee', range: [0, 6], windup: 0.6, active: 0.2, recover: 1.0, cooldown: 2.5, weight: 3, damage: 28, reach: 6, arc: 0.9, pose: 1, anim: 'bite' },
        // Second phase: a wider spray.
        { id: 'spray', kind: 'shot', range: [12, 160], windup: 1.6, active: 0.8, recover: 1.6, cooldown: 9, weight: 2, damage: 18, speed: 42, count: 7, arc: 0.18, radius: 4, pose: 1, phase: 1, anim: 'spit' },
      ],
    },
    {
      shape: 'shisaClosed',
      name: 'shisaClosed',
      hp: 1900,
      scale: 1,
      radius: 1.8,
      height: 4.2,
      walk: 3.2,
      run: 10,
      turn: 2.4,
      keep: 3,
      offset: [5, 0],
      parts: [
        // The front (head and chest) turns bullets aside; the seam down the back does not.
        { id: 'head', a: [0, 3.5, -1.9], r: 1.2, mul: 0.25 },
        { id: 'chest', a: [0, 2.2, -0.9], r: 1.3, mul: 0.25 },
        { id: 'back', a: [0, 3.2, 0.4], b: [0, 3.0, 1.9], r: 0.55, mul: 4, weak: true },
        { id: 'body', a: [0, 2.1, 1.9], b: [0, 2.3, 0.2], r: 1.2, mul: 1 },
        { id: 'legs', a: [0, 0.4, 1.4], b: [0, 0.4, -1.2], r: 0.8, mul: 0.6 },
      ],
      attacks: [
        { id: 'charge', kind: 'charge', range: [10, 80], windup: 0.9, active: 2.0, recover: 1.8, cooldown: 5, weight: 4, damage: 40, speed: 15, radius: 2.6, anim: 'charge' },
        { id: 'stomp', kind: 'slam', range: [0, 8], windup: 1.1, active: 0.3, recover: 1.4, cooldown: 5, weight: 3, damage: 35, radius: 7, anim: 'slam' },
        { id: 'roar', kind: 'summon', range: [0, 400], windup: 1.5, active: 0.5, recover: 1.0, cooldown: 30, weight: 1, damage: 0, count: 5, phase: 1, anim: 'roar' },
      ],
    },
  ],
};
