// B1: 香川 — 讃岐の手長, a tall pale thing whose arms are long, white and soft as noodles. It lashes
// them across the street and reaches far to snatch whoever stands off and shoots. Where the arms
// grow from its shoulders is the weak point.

import type { BossDef } from './types.ts';

export const UDON: BossDef = {
  id: 'udon',
  pref: 37,
  radius: 250,
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'crawler'], onWake: 5, max: 12 },
  reward: { ears: 200, stock: { food: 80, wood: 40, parts: 15, medicine: 10 }, ammo: 120 },
  bodies: [
    {
      shape: 'udon',
      name: 'udon',
      hp: 3000,
      scale: 1,
      radius: 1.8,
      height: 8.2,
      walk: 2.4,
      run: 5.5,
      turn: 1.8,
      keep: 16,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 2.4, 0], b: [0, 6.0, 0], r: 1.3, mul: 1 },
        { id: 'head', a: [0, 7.5, -0.2], r: 0.8, mul: 2 },
        { id: 'rootL', a: [-1.6, 6.0, -0.2], r: 0.55, mul: 5, weak: true },
        { id: 'rootR', a: [1.6, 6.0, -0.2], r: 0.55, mul: 5, weak: true },
        // The arms soak up shots: hitting them does little.
        { id: 'armL', a: [-1.9, 5.6, -0.6], b: [-2.6, 1.0, -5.0], r: 0.35, a1: [-1.9, 5.6, -0.8], b1: [-1.0, 2.2, -16], mul: 0.3 },
        { id: 'armR', a: [1.9, 5.6, -0.6], b: [2.6, 1.0, -5.0], r: 0.35, a1: [1.9, 5.6, -0.8], b1: [1.0, 2.2, -16], mul: 0.3 },
        { id: 'legs', a: [0, 0.3, 0], b: [0, 2.2, 0], r: 0.9, mul: 0.7 },
      ],
      attacks: [
        // An arm lashes across in front of it.
        { id: 'whip', kind: 'melee', range: [0, 22], windup: 0.9, active: 0.3, recover: 1.2, cooldown: 3, weight: 4, damage: 30, reach: 22, arc: 0.55, anim: 'whip' },
        // Reaches far out and drags its prey in.
        { id: 'grab', kind: 'grab', range: [14, 45], windup: 1.3, active: 0.4, recover: 1.6, cooldown: 9, weight: 3, damage: 15, reach: 45, pull: 25, arc: 0.3, pose: 1, anim: 'grab' },
        // Both arms come down on the street ahead.
        { id: 'slam', kind: 'slam', range: [4, 18], windup: 1.4, active: 0.3, recover: 1.8, cooldown: 6, weight: 2, damage: 40, radius: 5, ahead: 11, anim: 'slam' },
        { id: 'call', kind: 'summon', range: [0, 400], windup: 1.8, active: 0.5, recover: 1.0, cooldown: 22, weight: 1, damage: 0, count: 6, phase: 1, anim: 'roar' },
      ],
    },
  ],
};
