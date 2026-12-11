// B5: 大阪 — 浪速の大蛸, an octopus out of the harbour that has crawled up into the streets of
// Osaka among the stalls of 粉もん: a dark red-brown body the size of a lorry, pale suckers, eight
// arms each longer than a bus, iron griddle plates of the takoyaki stalls clutched in its arms. It
// lashes the street round it with its arms; flings itself at its prey to wrap it, arms spread; and
// hurls griddle plates. The arms take rounds badly (×0.5), its eyes (×4.5) are small but always
// there to hit. Shoot its arms: at half health four of the eight are shot off (they are no longer
// there to soak up rounds), and on the four it has left it whirls round, faster.
// Den: moved 300 m east and 250 m south of the government office, past Osaka Castle's park onto the
// grid of streets of Higashinari (the castle's Hokoku shrine, Ikutama and Shitenno-ji outside the
// territory).

import type { BossDef } from './types.ts';

/** The eight arms: from the body out along the ground (x, z of the tip; the root is 1.6 m out). */
const ARMS: readonly (readonly [number, number])[] = [
  [-3.2, -7.4], [3.2, -7.4], // front
  [-7.4, -3.0], [7.4, -3.0], // sides, forward
  [-7.6, 2.8], [7.6, 2.8], // sides, back
  [-3.0, 7.6], [3.0, 7.6], // back
];
/** Shot off by half health (the first of each pair on the left, the second on the right, alternating). */
export const TAKO_LOST: readonly number[] = [0, 3, 4, 7];

function arm(i: number): { id: string; a: [number, number, number]; b: [number, number, number]; r: number; mul: number; inPhase?: 0 } {
  const [x, z] = ARMS[i]!;
  const l = Math.hypot(x, z);
  const a: [number, number, number] = [Math.round((x / l) * 1.6 * 100) / 100, 1.3, Math.round((z / l) * 1.6 * 100) / 100];
  return { id: `arm${i + 1}`, a, b: [x, 0.35, z], r: 0.45, mul: 0.5, ...(TAKO_LOST.includes(i) ? { inPhase: 0 as const } : {}) };
}

/** Where an arm runs (render/tactical/bosses/tako.ts lays its arms along the same lines). */
export const TAKO_ARMS = ARMS;

export const TAKO: BossDef = {
  id: 'tako',
  pref: 27,
  radius: 250,
  denShift: [300, 250],
  phaseAt: 0.5,
  phase2: { speed: 1.3, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'runner'], onWake: 4, max: 12 },
  reward: { ears: 230, stock: { food: 60, metal: 30, parts: 20, medicine: 10 }, ammo: 120 },
  bodies: [
    {
      shape: 'tako',
      name: 'tako',
      hp: 3300,
      scale: 1,
      radius: 2.6,
      height: 7,
      walk: 2.0,
      run: 6.0,
      turn: 1.4,
      keep: 12,
      offset: [0, 0],
      parts: [
        { id: 'mantle', a: [0, 4.4, 1.4], b: [0, 5.6, 2.4], r: 2.0, mul: 1 },
        { id: 'head', a: [0, 2.9, -0.4], r: 1.5, mul: 1.2 },
        // Its eyes: small, always there to hit.
        { id: 'eyeL', a: [-0.95, 3.5, -1.55], r: 0.42, mul: 4.5, weak: true },
        { id: 'eyeR', a: [0.95, 3.5, -1.55], r: 0.42, mul: 4.5, weak: true },
        ...ARMS.map((_, i) => arm(i)),
      ],
      attacks: [
        // The arms lash the street all round its front.
        { id: 'lash', kind: 'melee', range: [0, 16], windup: 0.9, active: 0.4, recover: 1.2, cooldown: 3.5, weight: 4, damage: 32, reach: 16, arc: 1.4, anim: 'lash' },
        // It flings itself at its prey, arms spread, to wrap it.
        { id: 'wrap', kind: 'charge', range: [10, 60], windup: 1.1, active: 0.9, recover: 1.6, cooldown: 6, weight: 3, damage: 42, speed: 20, radius: 5.5, anim: 'wrap' },
        // Iron griddle plates of the takoyaki stalls, hurled.
        { id: 'griddle', kind: 'shot', range: [14, 170], windup: 1.3, active: 0.4, recover: 1.3, cooldown: 6, weight: 3, damage: 30, speed: 34, count: 2, arc: 0.08, radius: 5, from: 'arm2', anim: 'griddle' },
        // Second phase: on the arms it has left it whirls round and sweeps all about it.
        { id: 'whirl', kind: 'slam', range: [0, 20], windup: 1.3, active: 0.6, recover: 1.6, cooldown: 6, weight: 3, damage: 30, radius: 13, phase: 1, anim: 'whirl' },
      ],
    },
  ],
};
