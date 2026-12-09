// B1: 熊本 — a giant black bear with a pale crescent on its chest (an Asian black bear's mark, grown
// huge). Charges and swipes on all fours; rears up to bring its paws down, and only then does the
// crescent show: the weak point. Below half health it roars for the dead of the city.
// Not modelled on any mascot: a wild bear, black fur, no cheeks, small eyes.

import type { BossDef } from './types.ts';

export const KUMA: BossDef = {
  id: 'kuma',
  pref: 43,
  radius: 250,
  phaseAt: 0.5,
  phase2: { speed: 1.25, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'runner'], onWake: 4, max: 12 },
  reward: { ears: 200, stock: { metal: 40, parts: 15, medicine: 10, food: 60 }, ammo: 120 },
  bodies: [
    {
      shape: 'kuma',
      name: 'kuma',
      hp: 3200,
      scale: 1,
      radius: 2.2,
      height: 4.6,
      walk: 3,
      run: 9,
      turn: 2.2,
      keep: 4,
      offset: [0, 0],
      // Pose 1 = reared on its hind legs: the torso turns up 1.15 rad about the hips (0, 2.3, 1.9),
      // which is where the pose-1 points come from (render/tactical/bosses/kuma.ts turns the same bone).
      parts: [
        { id: 'body', a: [0, 2.4, 1.8], b: [0, 2.6, -1.6], r: 1.5, a1: [0, 2.43, 1.95], b1: [0, 5.62, 0.74], mul: 1 },
        { id: 'head', a: [0, 2.9, -3.3], r: 0.85, a1: [0, 7.29, 0.32], mul: 2.5 },
        // The crescent under the chest: faces the ground on all fours, the front when it stands.
        { id: 'moon', a: [0, 1.55, -1.6], r: 0.7, a1: [0, 5.19, -0.21], mul: 6, weak: true, exposed: true },
        { id: 'armL', a: [-1.1, 0.3, -1.8], b: [-1.1, 2.2, -1.8], r: 0.5, a1: [-1.1, 4.86, -1.44], b1: [-1.1, 5.72, 0.48], mul: 0.6 },
        { id: 'armR', a: [1.1, 0.3, -1.8], b: [1.1, 2.2, -1.8], r: 0.5, a1: [1.1, 4.86, -1.44], b1: [1.1, 5.72, 0.48], mul: 0.6 },
        { id: 'legL', a: [-1.0, 0.3, 1.9], b: [-1.0, 2.0, 1.9], r: 0.55, mul: 0.6 },
        { id: 'legR', a: [1.0, 0.3, 1.9], b: [1.0, 2.0, 1.9], r: 0.55, mul: 0.6 },
      ],
      attacks: [
        // Rushes at whoever it is after: run out of its line (or behind a wall) as it comes.
        { id: 'charge', kind: 'charge', range: [12, 90], windup: 1.0, active: 2.2, recover: 1.6, cooldown: 6, weight: 3, damage: 45, speed: 14, radius: 3, anim: 'charge' },
        // A paw from the side, close in.
        { id: 'swipe', kind: 'melee', range: [0, 7], windup: 0.7, active: 0.25, recover: 1.0, cooldown: 2.5, weight: 4, damage: 30, reach: 7, arc: 1.1, anim: 'swipe' },
        // Stands up (the crescent shows) and brings both paws down in front of it.
        { id: 'slam', kind: 'slam', range: [0, 11], windup: 1.6, active: 0.3, recover: 2.0, cooldown: 7, weight: 3, damage: 50, radius: 6, ahead: 4, pose: 1, anim: 'slam' },
        // Second phase: stands and roars, and the dead of the city come.
        { id: 'roar', kind: 'summon', range: [0, 400], windup: 2.0, active: 0.5, recover: 1.0, cooldown: 25, weight: 1, damage: 0, count: 6, pose: 1, phase: 1, anim: 'roar' },
      ],
    },
  ],
};
