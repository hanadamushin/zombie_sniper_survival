// B5: 京都 — 京の九尾狐, the nine-tailed fox of the old tales come out into the grid of Kyoto's
// streets: a pale gold fox four metres at the shoulder, darker along the back, white at the throat
// and the tips of its nine tails, blue-white fox-fires (狐火) drifting round it. It is wary: it keeps
// its distance and backs away from whoever comes near, raising its nine tails in a fan over its
// back to send the fires arcing down on its prey; it pounces when one gets close and bites.
// Wounded it fans all nine and sends nine fires. Where the tails meet, at the heart of the fan, the
// fire gathers (the weak point): it shows over its back only while the tails are raised.
// No shrine gate, no jewel, no mask: a fox of the tales, not of any shrine.
// Den: moved 225 m west and 150 m south of the government office, onto the crossing of the wide
// streets west of Nijo Castle (Kitano Tenmangu, Rokkaku-do and the Honganji temples outside the
// territory; the castle's grounds inside it).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the nine tails swung up into a fan over its back (render/tactical/bosses/kitsune.ts turns `tails` the same). */
export const KITSUNE_FAN: BoneTurn = { pivot: [0, 3.0, 2.6], angle: -1.5 };
/** Pose 1: the head lowered, ears back, as it casts (the same file turns `head`). */
export const KITSUNE_HEAD: BoneTurn = { pivot: [0, 3.6, -2.4], angle: -0.35 };

const fan = (p: readonly [number, number, number]): [number, number, number] => turnX(p, KITSUNE_FAN);
const low = (p: readonly [number, number, number]): [number, number, number] => turnX(p, KITSUNE_HEAD);

export const KITSUNE: BossDef = {
  id: 'kitsune',
  pref: 26,
  radius: 250,
  denShift: [-225, 150],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['runner', 'walker'], onWake: 4, max: 10 },
  reward: { ears: 220, stock: { food: 40, medicine: 25, parts: 20, wood: 20 }, ammo: 120 },
  bodies: [
    {
      shape: 'kitsune',
      name: 'kitsune',
      hp: 3200,
      scale: 1,
      radius: 1.6,
      height: 9,
      walk: 3.0,
      run: 10,
      turn: 2.4,
      keep: 40,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 2.9, -1.8], b: [0, 2.9, 2.2], r: 1.0, mul: 1 },
        { id: 'head', a: [0, 4.2, -4.0], r: 0.7, a1: low([0, 4.2, -4.0]), mul: 2 },
        { id: 'neck', a: [0, 3.2, -2.4], b: [0, 3.9, -3.3], r: 0.55, a1: low([0, 3.2, -2.4]), b1: low([0, 3.9, -3.3]), mul: 1 },
        // The nine tails: a brush of fur that soaks up rounds.
        { id: 'tails', a: [0, 3.0, 2.8], b: [0, 2.4, 8.0], r: 0.8, a1: fan([0, 3.0, 2.8]), b1: fan([0, 2.4, 8.0]), mul: 0.4 },
        // The heart of the fan where the fires gather: over its back only while the tails are up.
        { id: 'core', a: [0, 3.6, 5.2], r: 0.65, a1: fan([0, 3.6, 5.2]), mul: 5.5, weak: true, exposed: true },
        { id: 'legsF', a: [0, 0.3, -1.6], b: [0, 2.0, -1.6], r: 0.55, mul: 0.6 },
        { id: 'legsB', a: [0, 0.3, 1.9], b: [0, 2.0, 1.9], r: 0.55, mul: 0.6 },
      ],
      attacks: [
        // Tails raised in a fan, it sends three fox-fires arcing down at its prey.
        { id: 'foxfire', kind: 'shot', range: [14, 180], windup: 1.4, active: 0.5, recover: 1.2, cooldown: 5, weight: 4, damage: 16, speed: 24, count: 3, arc: 0.18, radius: 4, pose: 1, from: 'core', anim: 'foxfire' },
        // A pounce on whoever comes near.
        { id: 'pounce', kind: 'charge', range: [6, 45], windup: 0.9, active: 0.7, recover: 1.1, cooldown: 5, weight: 3, damage: 36, speed: 24, radius: 3, anim: 'pounce' },
        { id: 'bite', kind: 'melee', range: [0, 7], windup: 0.7, active: 0.25, recover: 0.9, cooldown: 2.5, weight: 4, damage: 32, reach: 7, arc: 0.8, anim: 'bite' },
        // Second phase: all nine tails, nine fires in a wide fan.
        { id: 'ninefold', kind: 'shot', range: [10, 180], windup: 1.6, active: 0.6, recover: 1.4, cooldown: 8, weight: 3, damage: 14, speed: 22, count: 9, arc: 0.6, radius: 3.5, pose: 1, from: 'core', phase: 1, anim: 'ninefold' },
      ],
    },
  ],
};
