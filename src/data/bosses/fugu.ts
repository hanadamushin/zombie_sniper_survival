// B6: 山口 — 毒霧の大河豚, a tiger puffer (虎河豚) of the straits that swims through the air of the town
// three metres above the street: olive-brown back with dark spots, the black, white-ringed blot behind
// each fin, a white belly, a beak of fused teeth. It puffs itself up into a ball of spines twice its
// size before it does anything grave — to burst a cloud of poison all round it (stay out of it: 15 m),
// to fire its spines, to spit globs of poison. Puffed up, the spines turn rounds (×0.35), but the white
// belly stretched taut under it (the weak point) faces the front: a hit there breaks the puffing off.
// Flat, it darts at its prey and bites.
// Den: moved 225 m west and 175 m south of the government office, down from the temples and shrines
// at the foot of the hills (Rurikō-ji and its pagoda, Yamaguchi Daijingū) to the west end of the town.

import { scaled } from './pose.ts';
import type { BossDef } from './types.ts';

/** The middle of the fish (it floats with its centre this high) and its puff at pose 1 (render/tactical/bosses/fugu.ts scales `puff` the same). */
export const FUGU_C: readonly [number, number, number] = [0, 3.6, 0];
export const FUGU_PUFF: readonly [number, number, number] = [1.8, 1.85, 1.3];

const puff = (p: readonly [number, number, number]): [number, number, number] => scaled(p, FUGU_C, FUGU_PUFF);

export const FUGU: BossDef = {
  id: 'fugu',
  pref: 35,
  radius: 250,
  denShift: [-225, 175],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'runner'], onWake: 4, max: 12 },
  reward: { ears: 210, stock: { food: 60, medicine: 30, parts: 15, metal: 15 }, ammo: 120 },
  bodies: [
    {
      shape: 'fugu',
      name: 'fugu',
      hp: 3200,
      scale: 1,
      radius: 2.2,
      height: 6.5,
      walk: 2.4,
      run: 7,
      turn: 1.7,
      keep: 10,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 3.6, -1.2], b: [0, 3.6, 1.2], r: 1.6, mul: 1 },
        { id: 'mouth', a: [0, 3.45, -2.5], a1: puff([0, 3.45, -2.5]), r: 0.55, mul: 1.5 },
        { id: 'tail', a: [0, 3.7, 2.7], b: [0, 3.8, 4.0], a1: puff([0, 3.7, 2.7]), b1: puff([0, 3.8, 4.0]), r: 0.6, mul: 0.6 },
        // Puffed up: a ball of spines, and the taut belly bulging out of it at the front.
        { id: 'spines', a: FUGU_C, r: 2.9, mul: 0.35, exposed: true },
        { id: 'belly', a: [0, 2.85, -1.45], a1: puff([0, 2.85, -1.45]), r: 1.0, mul: 5, weak: true, exposed: true },
      ],
      attacks: [
        // Puffed up, a cloud of poison burst all round it.
        { id: 'fog', kind: 'slam', range: [0, 16], windup: 2.0, active: 0.6, recover: 1.6, cooldown: 7, weight: 4, damage: 36, radius: 15, pose: 1, anim: 'fog' },
        // Puffed up, its spines fired in a fan.
        { id: 'spines', kind: 'shot', range: [10, 150], windup: 1.2, active: 0.4, recover: 1.2, cooldown: 5.5, weight: 4, damage: 16, speed: 46, count: 8, arc: 0.7, radius: 2.5, pose: 1, from: 'mouth', anim: 'spines' },
        // Flat, it darts through the air at its prey.
        { id: 'dart', kind: 'charge', range: [12, 110], windup: 0.9, active: 1.0, recover: 1.2, cooldown: 6, weight: 3, damage: 34, speed: 21, radius: 3, anim: 'dart' },
        { id: 'bite', kind: 'melee', range: [0, 9], windup: 0.8, active: 0.3, recover: 1.0, cooldown: 3, weight: 3, damage: 34, reach: 9, arc: 0.7, anim: 'bite' },
        // Second phase: puffed up, globs of poison spat high.
        { id: 'globs', kind: 'shot', range: [14, 140], windup: 1.5, active: 0.4, recover: 1.3, cooldown: 7, weight: 3, damage: 26, speed: 34, count: 3, arc: 0.3, radius: 8, pose: 1, from: 'mouth', phase: 1, anim: 'globs' },
      ],
    },
  ],
};
