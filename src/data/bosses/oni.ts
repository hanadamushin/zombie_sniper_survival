// B6: 岡山 — 吉備の大鬼, the ogre of the old tales of Kibi: nine metres of dark red hide, a wild black
// mane and two short horns, a loincloth of striped hide, an iron club (金棒) in its right hand and on
// its left arm a shield of a single great peach stone, ridged and furrowed. The stone covers its
// heart from the front and its left (×0.15) — the heart (the weak point) is open to whoever shoots
// from its right (the club side), or from the front when it swings the shield aside to raise the
// club over its head: to smash the ground before it, or to bat a boulder at its prey. It charges
// behind the shield; wounded, it spins with the club held out.
// Den: moved 200 m west of the government office, off the castle and Kōraku-en by the Asahi River
// onto the streets towards the station (Kibitsu shrine and Kibitsuhiko shrine are far to the west).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the club arm raised overhead (render/tactical/bosses/oni.ts turns `armR` the same). */
export const ONI_RAISE: BoneTurn = { pivot: [1.7, 6.8, -0.1], angle: 2.6 };
/** Pose 1: the shield arm swung out and down to its left side. */
export const ONI_SWING: BoneTurn = { pivot: [-1.7, 6.7, -0.3], angle: 0, roll: -1.5 };

const raise = (p: readonly [number, number, number]): [number, number, number] => turnX(p, ONI_RAISE);
const swing = (p: readonly [number, number, number]): [number, number, number] => turnX(p, ONI_SWING);

/** The peach-stone shield: three spheres down the face of the stone. */
const SHIELD: readonly (readonly [number, number, number])[] = [[-0.3, 4.6, -2.45], [-0.3, 5.75, -2.45], [-0.3, 6.9, -2.45]];

export const ONI: BossDef = {
  id: 'oni',
  pref: 33,
  radius: 250,
  denShift: [-200, 0],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'brute'], onWake: 4, max: 10 },
  reward: { ears: 230, stock: { metal: 50, food: 40, parts: 20, medicine: 10 }, ammo: 120 },
  bodies: [
    {
      shape: 'oni',
      name: 'oni',
      hp: 3300,
      scale: 1,
      radius: 2.0,
      height: 9.5,
      walk: 2.2,
      run: 6.5,
      turn: 1.5,
      keep: 5,
      offset: [0, 0],
      parts: [
        { id: 'torso', a: [0, 4.3, 0], b: [0, 6.5, 0], r: 1.45, mul: 1 },
        // The heart: covered by the stone from the front and its left, open from its right or with the stone swung aside.
        { id: 'heart', a: [-0.2, 6.0, -1.25], r: 0.6, mul: 5.5, weak: true },
        { id: 'head', a: [0, 7.9, -0.3], r: 0.85, mul: 2 },
        { id: 'legL', a: [-0.9, 0.4, 0], b: [-0.9, 3.4, 0], r: 0.6, mul: 0.6 },
        { id: 'legR', a: [0.9, 0.4, 0], b: [0.9, 3.4, 0], r: 0.6, mul: 0.6 },
        ...SHIELD.map((p, i) => ({ id: `shield${i + 1}`, a: p, a1: swing(p), r: 1.05, mul: 0.15 })),
        { id: 'armR', a: [1.7, 6.8, -0.1], b: [1.9, 3.6, -0.8], b1: raise([1.9, 3.6, -0.8]), r: 0.55, mul: 0.6 },
        { id: 'club', a: [1.9, 3.6, -0.8], b: [2.0, 0.9, -2.7], a1: raise([1.9, 3.6, -0.8]), b1: raise([2.0, 0.9, -2.7]), r: 0.45, mul: 0.3 },
      ],
      attacks: [
        // The club raised over its head (the stone swung aside) and brought down before it.
        { id: 'smash', kind: 'slam', range: [0, 12], windup: 1.3, active: 0.3, recover: 1.4, cooldown: 4.5, weight: 4, damage: 42, radius: 6, ahead: 6, pose: 1, anim: 'smash' },
        // A boulder batted at its prey with the club (the stone swung aside).
        { id: 'boulder', kind: 'shot', range: [14, 170], windup: 1.4, active: 0.4, recover: 1.3, cooldown: 6, weight: 3, damage: 34, speed: 34, count: 1, radius: 6, pose: 1, from: 'club', anim: 'boulder' },
        // Behind the stone, at its prey (the heart covered).
        { id: 'bash', kind: 'charge', range: [12, 100], windup: 1.0, active: 1.2, recover: 1.3, cooldown: 6, weight: 3, damage: 40, speed: 16, radius: 3.5, anim: 'bash' },
        // Second phase: round and round with the club held out.
        { id: 'whirl', kind: 'melee', range: [0, 11], windup: 1.1, active: 0.6, recover: 1.4, cooldown: 5, weight: 3, damage: 34, reach: 11, arc: 3.2, phase: 1, anim: 'whirl' },
      ],
    },
  ],
};
