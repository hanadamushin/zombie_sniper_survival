// B6: 徳島 — 阿波の大踊り, a dance troupe (連) of the Awa Odori that never stopped: in the middle a
// dancer nine metres tall in an indigo yukata, a pink underskirt, wooden clogs, her face hidden under
// the half-moon straw hat (編笠) pulled low; round her feet six dancers of a man's height, dancing in
// her step. The hat hides her face (the weak point) from a round fired from afar (×0.3 for the hat):
// it is open only when she throws her head back with both hands high in the dance — or to whoever
// stands close below and shoots up under the brim. The small dancers take rounds for her (×0.5).
// It sweeps the street round it with the hands of the troupe; stamps in time, all together; calls
// more dancers in; throws paper lanterns; wounded, the whole troupe dances at its prey.
// Den: moved 250 m east and 250 m north of the government office, across the Shinmachi River onto
// the streets of its north bank (the river between the arrival and the den: a long view to shoot across).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef, BossPartDef } from './types.ts';

/** Pose 1: her head thrown back (render/tactical/bosses/odori.ts turns `head` the same) and her arms up. */
export const ODORI_TILT: BoneTurn = { pivot: [0, 7.1, -0.1], angle: 0.9 };
export const ODORI_ARM_L: BoneTurn = { pivot: [-0.9, 6.7, -0.1], angle: 0, roll: -2.4 };
export const ODORI_ARM_R: BoneTurn = { pivot: [0.9, 6.7, -0.1], angle: 0, roll: 2.4 };
/** The six small dancers round her feet (x, z), the front half of a ring. */
export const ODORI_REN: readonly (readonly [number, number])[] = [
  [-3.4, -1.2], [-2.0, -3.0], [-0.6, -3.6], [0.8, -3.5], [2.2, -2.8], [3.4, -1.0],
];

const tilt = (p: readonly [number, number, number]): [number, number, number] => turnX(p, ODORI_TILT);

const dancer = ([x, z]: readonly [number, number], i: number): BossPartDef => ({ id: `ren${i + 1}`, a: [x, 0.4, z], b: [x, 1.9, z], r: 0.45, mul: 0.5 });

export const ODORI: BossDef = {
  id: 'odori',
  pref: 36,
  radius: 250,
  denShift: [250, -250],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'runner'], onWake: 5, max: 14 },
  reward: { ears: 220, stock: { food: 60, wood: 30, parts: 15, medicine: 15 }, ammo: 120 },
  bodies: [
    {
      shape: 'odori',
      name: 'odori',
      hp: 3300,
      scale: 1,
      radius: 2.2,
      height: 9.5,
      walk: 2.2,
      run: 6,
      turn: 1.6,
      keep: 8,
      offset: [0, 0],
      parts: [
        { id: 'skirt', a: [0, 0.6, 0], b: [0, 4.2, 0], r: 1.15, mul: 0.8 },
        { id: 'torso', a: [0, 4.6, 0], b: [0, 6.7, 0], r: 0.95, mul: 1 },
        // Her face: under the brim of the hat (0.7 m before it and down to her chin) — open from close
        // below, or from anywhere when she throws her head back.
        { id: 'face', a: [0, 7.7, -0.55], a1: tilt([0, 7.7, -0.55]), r: 0.42, mul: 5.5, weak: true },
        { id: 'brim', a: [-0.85, 7.6, -1.25], b: [0.85, 7.6, -1.25], a1: tilt([-0.85, 7.6, -1.25]), b1: tilt([0.85, 7.6, -1.25]), r: 0.4, mul: 0.3 },
        { id: 'hat', a: [0, 8.3, -0.3], a1: tilt([0, 8.3, -0.3]), r: 0.75, mul: 0.3 },
        { id: 'armL', a: [-0.9, 6.7, -0.1], b: [-1.9, 4.9, -0.9], b1: turnX([-1.9, 4.9, -0.9], ODORI_ARM_L), r: 0.32, mul: 0.5 },
        { id: 'armR', a: [0.9, 6.7, -0.1], b: [1.9, 4.9, -0.9], b1: turnX([1.9, 4.9, -0.9], ODORI_ARM_R), r: 0.32, mul: 0.5 },
        ...ODORI_REN.map(dancer),
      ],
      attacks: [
        // The hands of the whole troupe sweep the street round it.
        { id: 'hands', kind: 'melee', range: [0, 12], windup: 0.9, active: 0.4, recover: 1.1, cooldown: 3.5, weight: 4, damage: 32, reach: 12, arc: 1.5, anim: 'hands' },
        // Hands high, head back, the troupe stamps all together.
        { id: 'stamp', kind: 'slam', range: [0, 14], windup: 1.2, active: 0.3, recover: 1.3, cooldown: 5, weight: 3, damage: 34, radius: 11, pose: 1, anim: 'stamp' },
        // Hands high, more dancers called in.
        { id: 'call', kind: 'summon', range: [14, 220], windup: 1.6, active: 0.8, recover: 1.0, cooldown: 15, weight: 2, damage: 0, count: 5, pose: 1, anim: 'call' },
        // Paper lanterns thrown (hands high).
        { id: 'lanterns', kind: 'shot', range: [12, 170], windup: 1.3, active: 0.4, recover: 1.2, cooldown: 6, weight: 3, damage: 24, speed: 38, count: 3, arc: 0.25, radius: 5, pose: 1, from: 'armR', anim: 'lanterns' },
        // Second phase: the whole troupe dances at its prey.
        { id: 'odorikomi', kind: 'charge', range: [14, 120], windup: 1.0, active: 2.2, recover: 1.4, cooldown: 7, weight: 3, damage: 34, speed: 13, radius: 5, phase: 1, anim: 'odorikomi' },
      ],
    },
  ],
};
