// B4: 静岡 — 浜名湖の大鰻, an eel of the brackish lake in the west of the prefecture, grown to
// sixteen metres and as thick as a car, dark olive above and yellowish below, slick with slime, come
// up the rivers and the drains to the city. It slithers along the street in long curves and comes
// on fast; it raises its head and strikes; it throws its body round whoever is near, drags them in
// and squeezes (巻き付く). Wounded it lashes its tail all round it. Its slime turns a round aside
// (the body takes little); only when it raises its head do the gill openings behind it flare (the
// weak points, one on each side).
// Den: moved 425 m east and 200 m north of the government office (which stands at the west edge
// of the area beside a huge block that shuts off the view), onto the open blocks by the railway.

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the head and the front of the body raised (render/tactical/bosses/unagi.ts turns `neck` the same). */
export const UNAGI_RAISE: BoneTurn = { pivot: [0, 0.8, 0.1], angle: 0.9 };

const up = (p: readonly [number, number, number]): [number, number, number] => turnX(p, UNAGI_RAISE);

export const UNAGI: BossDef = {
  id: 'unagi',
  pref: 22,
  radius: 250,
  denShift: [425, -200],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['crawler', 'walker'], onWake: 4, max: 10 },
  reward: { ears: 200, stock: { food: 90, medicine: 15, parts: 10, fuel: 15 }, ammo: 120 },
  bodies: [
    {
      shape: 'unagi',
      name: 'unagi',
      hp: 3200,
      scale: 1,
      radius: 1.6,
      height: 3.0,
      walk: 2.6,
      run: 7,
      turn: 1.6,
      keep: 6,
      offset: [0, 0],
      parts: [
        { id: 'head', a: [0, 0.95, -4.5], r: 0.85, a1: up([0, 0.95, -4.5]), mul: 2 },
        // The gill openings behind the head: they flare only while the head is up.
        { id: 'gillL', a: [-0.95, 0.95, -3.6], r: 0.35, a1: up([-0.95, 0.95, -3.6]), mul: 5, weak: true, exposed: true },
        { id: 'gillR', a: [0.95, 0.95, -3.6], r: 0.35, a1: up([0.95, 0.95, -3.6]), mul: 5, weak: true, exposed: true },
        // Slime: the body turns a round aside.
        { id: 'neck', a: [0, 0.85, -3.7], b: [0, 0.8, -0.3], r: 0.75, a1: up([0, 0.85, -3.7]), b1: up([0, 0.8, -0.3]), mul: 0.5 },
        { id: 'body', a: [0, 0.8, -0.3], b: [0, 0.8, 6.2], r: 0.85, mul: 0.5 },
        { id: 'tail', a: [0, 0.7, 6.2], b: [0, 0.6, 11.7], r: 0.6, mul: 0.4 },
      ],
      attacks: [
        // The body thrown round whoever is near: dragged in and squeezed.
        { id: 'coil', kind: 'grab', range: [7, 30], windup: 1.1, active: 0.6, recover: 1.6, cooldown: 7, weight: 4, damage: 36, reach: 30, pull: 22, arc: 0.5, pose: 1, anim: 'coil' },
        // The raised head strikes.
        { id: 'bite', kind: 'melee', range: [0, 9], windup: 0.8, active: 0.25, recover: 1.1, cooldown: 3, weight: 4, damage: 34, reach: 9, arc: 0.6, pose: 1, anim: 'bite' },
        // Long curves along the street, fast.
        { id: 'slither', kind: 'charge', range: [16, 150], windup: 1.0, active: 2.4, recover: 1.4, cooldown: 6, weight: 3, damage: 36, speed: 16, radius: 2.5, anim: 'slither' },
        // Second phase: the tail lashed all round it.
        { id: 'thrash', kind: 'slam', range: [0, 20], windup: 1.3, active: 0.5, recover: 1.6, cooldown: 7, weight: 3, damage: 32, radius: 13, phase: 1, anim: 'thrash' },
      ],
    },
  ],
};
