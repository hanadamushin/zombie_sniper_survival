// B1: 福井 — 越前の暴竜, a great meat-eating dinosaur loose among the dead. Its roar brings zombies
// running; it charges fast and bites. The inside of its open mouth is the weak point: it opens it
// to roar and to bite.

import type { BossDef } from './types.ts';

export const DINO: BossDef = {
  id: 'dino',
  pref: 18,
  radius: 250,
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['runner', 'walker'], onWake: 5, max: 14 },
  reward: { ears: 200, stock: { metal: 30, parts: 20, fuel: 20, food: 40 }, ammo: 120 },
  bodies: [
    {
      shape: 'dino',
      name: 'dino',
      hp: 3400,
      scale: 1,
      radius: 2.0,
      height: 5.2,
      walk: 3.5,
      run: 12,
      turn: 2.0,
      keep: 4,
      offset: [0, 0],
      // Pose 1 = the mouth wide open (the roar, the bite): the lower jaw drops 0.7 rad about its
      // hinge (0, 4.2, -2.8) and the inside of the mouth is there to be hit.
      parts: [
        { id: 'body', a: [0, 3.3, 1.2], b: [0, 3.6, -1.2], r: 1.5, mul: 1 },
        { id: 'neck', a: [0, 3.9, -1.7], b: [0, 4.6, -2.6], r: 0.65, mul: 1.2 },
        { id: 'head', a: [0, 4.75, -2.7], b: [0, 4.7, -4.9], r: 0.55, mul: 2 },
        { id: 'jaw', a: [0, 4.05, -2.9], b: [0, 3.95, -4.8], r: 0.35, a1: [0, 3.95, -2.9], b1: [0, 2.75, -4.3], mul: 1.5 },
        { id: 'mouth', a: [0, 4.2, -3.9], r: 0.4, a1: [0, 3.8, -3.9], mul: 6, weak: true, exposed: true },
        { id: 'tail', a: [0, 3.3, 2.4], b: [0, 2.4, 7.5], r: 0.6, mul: 0.5 },
        { id: 'legL', a: [-0.9, 0.3, 0.6], b: [-0.9, 3.0, 0.8], r: 0.55, mul: 0.7 },
        { id: 'legR', a: [0.9, 0.3, 0.6], b: [0.9, 3.0, 0.8], r: 0.55, mul: 0.7 },
      ],
      attacks: [
        // The roar: its mouth wide open, the zombies about come running.
        { id: 'roar', kind: 'summon', range: [0, 400], windup: 1.5, active: 0.8, recover: 0.8, cooldown: 18, weight: 2, damage: 0, count: 5, pose: 1, anim: 'roar' },
        { id: 'charge', kind: 'charge', range: [14, 120], windup: 0.8, active: 2.4, recover: 1.4, cooldown: 6, weight: 3, damage: 40, speed: 18, radius: 2.6, anim: 'charge' },
        { id: 'bite', kind: 'melee', range: [0, 7], windup: 0.6, active: 0.2, recover: 1.0, cooldown: 2, weight: 4, damage: 38, reach: 7, arc: 0.7, pose: 1, anim: 'bite' },
        // Second phase: the tail swings round.
        { id: 'tail', kind: 'slam', range: [0, 9], windup: 0.9, active: 0.3, recover: 1.2, cooldown: 6, weight: 2, damage: 30, radius: 8, phase: 1, anim: 'tail' },
      ],
    },
  ],
};
