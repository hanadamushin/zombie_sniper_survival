// B2: 福島 — 会津の大赤べこ, the red papier-mâché ox of Aizu grown to the size of a bus, its head still
// hung loose on its hook so that it nods and sways. It charges with its head thrown up and shaking,
// tosses whoever is near with a swing of the head, and brings its head down hard on the ground before
// it. Wounded it rampages in longer, faster runs. With the head up the hollow of its neck shows, dull
// red inside (the weak point): it charges with it open — shoot into it as it comes.
// Den: by the government office (no shift): open blocks along the river with long sight lines.

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the head thrown up on its hook (render/tactical/bosses/akabeko.ts turns the `head` bone the same). */
export const AKABEKO_HEAD: BoneTurn = { pivot: [0, 3.3, -2.2], angle: 1.2 };

export const AKABEKO: BossDef = {
  id: 'akabeko',
  pref: 7,
  radius: 250,
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['runner', 'walker'], onWake: 4, max: 12 },
  reward: { ears: 200, stock: { food: 50, medicine: 20, wood: 30, parts: 15 }, ammo: 120 },
  bodies: [
    {
      shape: 'akabeko',
      name: 'akabeko',
      hp: 3300,
      scale: 1,
      radius: 2.0,
      height: 4.6,
      walk: 3,
      run: 10,
      turn: 2.0,
      keep: 4,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 2.6, 1.9], b: [0, 2.6, -1.2], r: 1.45, mul: 1 },
        { id: 'head', a: [0, 3.0, -3.3], r: 0.9, a1: turnX([0, 3.0, -3.3], AKABEKO_HEAD), mul: 2 },
        // The hollow of the neck, open while the head is up.
        { id: 'hollow', a: [0, 3.0, -2.55], r: 0.6, mul: 5.5, weak: true, exposed: true },
        { id: 'legFL', a: [-0.9, 0.3, -1.4], b: [-0.9, 1.5, -1.4], r: 0.45, mul: 0.6 },
        { id: 'legFR', a: [0.9, 0.3, -1.4], b: [0.9, 1.5, -1.4], r: 0.45, mul: 0.6 },
        { id: 'legBL', a: [-0.9, 0.3, 2.0], b: [-0.9, 1.5, 2.0], r: 0.45, mul: 0.6 },
        { id: 'legBR', a: [0.9, 0.3, 2.0], b: [0.9, 1.5, 2.0], r: 0.45, mul: 0.6 },
      ],
      attacks: [
        // Head thrown up and shaking, it runs at its prey (the hollow open all the way in).
        { id: 'charge', kind: 'charge', range: [14, 130], windup: 1.1, active: 2.6, recover: 1.5, cooldown: 5.5, weight: 4, damage: 42, speed: 17, radius: 3, pose: 1, anim: 'charge' },
        // A swing of the head that tosses whoever is beside it.
        { id: 'toss', kind: 'melee', range: [0, 7], windup: 0.7, active: 0.25, recover: 1.0, cooldown: 2.5, weight: 4, damage: 34, reach: 7, arc: 1.0, anim: 'toss' },
        // The head brought down hard on the ground before it.
        { id: 'nod', kind: 'slam', range: [0, 10], windup: 1.2, active: 0.3, recover: 1.4, cooldown: 5, weight: 3, damage: 40, radius: 6, ahead: 5, anim: 'nod' },
        // Second phase: a longer, faster run.
        { id: 'rampage', kind: 'charge', range: [14, 160], windup: 1.3, active: 3.4, recover: 1.8, cooldown: 10, weight: 3, damage: 48, speed: 21, radius: 3.2, pose: 1, phase: 1, anim: 'charge' },
      ],
    },
  ],
};
