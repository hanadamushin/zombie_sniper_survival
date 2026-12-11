// B7: 福岡 — 博多の大山笠, a festival float of Hakata grown into the bodies that carried it: a platform of
// black-lacquered beams on four long poles, a tall tiered decoration above (painted waves, rocks and
// pines round a faceless armoured figure, red and gold banners), and under it all a single mass of
// bearers in white headbands and festival coats, fused into the poles and into each other. It runs
// the streets the way the floats run the dawn race (追い山): a long, straight, headlong rush that does
// not turn — and turns slowly afterwards. Bearers splash water from buckets at its prey (勢い水), the
// long pole ends sweep whoever is close, and wounded, it heaves the whole float up and throws it down.
// The knot where the bearers grow into the poles glows under the back of the platform (the weak
// point): the float and the front rank cover it from in front and from the sides. Stand aside from the
// rush and shoot it in the back as it runs past.
// Den: moved 225 m east and 275 m south of the government office, past the station's long block onto
// the streets to the south-west of it (Kushida shrine 318 m and Sumiyoshi shrine 266 m off: outside).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the float heaved up, its front lifted (render/tactical/bosses/yamakasa.ts turns `float` the same). */
export const YAMAKASA_HEAVE: BoneTurn = { pivot: [0, 3.0, 3.2], angle: 0.45 };

const heave = (p: readonly [number, number, number]): [number, number, number] => turnX(p, YAMAKASA_HEAVE);

export const YAMAKASA: BossDef = {
  id: 'yamakasa',
  pref: 40,
  radius: 250,
  denShift: [225, 275],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['runner', 'walker'], onWake: 5, max: 12 },
  reward: { ears: 230, stock: { food: 60, metal: 40, parts: 20, medicine: 10 }, ammo: 120 },
  bodies: [
    {
      shape: 'yamakasa',
      name: 'yamakasa',
      hp: 3300,
      scale: 1,
      radius: 3.2,
      height: 10.5,
      walk: 2.4,
      run: 7,
      // Heavy: it turns slowly (after a rush that missed, its back is to its prey for a while).
      turn: 0.9,
      keep: 7,
      offset: [0, 0],
      parts: [
        // The bearers: the front rank and the two flanks (rounds sink into them).
        { id: 'front', a: [-2.9, 1.4, -3.3], b: [2.9, 1.4, -3.3], r: 1.4, mul: 0.5 },
        { id: 'flankL', a: [-3.1, 1.4, -2.4], b: [-3.1, 1.4, 2.4], r: 1.3, mul: 0.5 },
        { id: 'flankR', a: [3.1, 1.4, -2.4], b: [3.1, 1.4, 2.4], r: 1.3, mul: 0.5 },
        { id: 'rearL', a: [-2.3, 1.3, 3.3], r: 1.0, mul: 0.5 },
        { id: 'rearR', a: [2.3, 1.3, 3.3], r: 1.0, mul: 0.5 },
        // The platform (two beams of lacquered wood) and the decoration over it.
        { id: 'deckL', a: [-1.6, 3.0, -3.6], b: [-1.6, 3.0, 3.6], a1: heave([-1.6, 3.0, -3.6]), b1: heave([-1.6, 3.0, 3.6]), r: 0.9, mul: 0.4 },
        { id: 'deckR', a: [1.6, 3.0, -3.6], b: [1.6, 3.0, 3.6], a1: heave([1.6, 3.0, -3.6]), b1: heave([1.6, 3.0, 3.6]), r: 0.9, mul: 0.4 },
        { id: 'decor', a: [0, 4.6, 0.2], b: [0, 9.2, 0.4], a1: heave([0, 4.6, 0.2]), b1: heave([0, 9.2, 0.4]), r: 2.0, mul: 0.4 },
        { id: 'figure', a: [0, 7.2, -1.9], a1: heave([0, 7.2, -1.9]), r: 1.0, mul: 0.6 },
        // The knot under the back of the platform where the bearers grow into the poles.
        { id: 'knot', a: [0, 2.1, 3.6], r: 0.65, mul: 5.5, weak: true },
      ],
      attacks: [
        // The dawn race: a long straight rush down the street that does not turn.
        { id: 'oiyama', kind: 'charge', range: [12, 160], windup: 1.2, active: 3.0, recover: 2.2, cooldown: 6, weight: 4, damage: 44, speed: 17, radius: 4, anim: 'oiyama' },
        // Buckets of water flung from the platform by the bearers riding it (勢い水).
        { id: 'mizu', kind: 'shot', range: [8, 120], windup: 1.0, active: 0.5, recover: 1.2, cooldown: 5, weight: 3, damage: 14, speed: 26, count: 6, arc: 0.3, radius: 3, from: 'figure', anim: 'mizu' },
        // The long pole ends swept round at whoever is close (棒鼻).
        { id: 'bobana', kind: 'melee', range: [0, 11], windup: 0.9, active: 0.4, recover: 1.2, cooldown: 3.5, weight: 4, damage: 34, reach: 11, arc: 1.0, anim: 'bobana' },
        // Second phase: the whole float heaved up and thrown down before it.
        { id: 'kakiage', kind: 'slam', range: [0, 16], windup: 1.4, active: 0.3, recover: 1.6, cooldown: 6, weight: 3, damage: 42, radius: 9, ahead: 5, pose: 1, phase: 1, anim: 'kakiage' },
      ],
    },
  ],
};
