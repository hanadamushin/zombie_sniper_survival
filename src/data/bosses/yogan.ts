// B7: 鹿児島 — 桜島の溶岩巨人, a giant of the lava of the volcano across the bay, twelve metres of black
// and grey crust cracked over red-hot rock, its head a smoking cone with a crater at the top, the ash
// it breathes lying grey on its shoulders. Slow, heavy, hard to hurt through its crust. It bends its
// head forward and its crater opens towards its prey (the weak point: only then): a long rain of ash
// and cinders over the streets about them — the shot from afar while it rains — or one great
// volcanic bomb. It punches the ground and the lava breaks out round its fists, throws a lump of
// rock, and pushes on like a lava flow; wounded, a burning cloud rolls out all round it.
// Den: moved 50 m west and 75 m north of the government office onto the open streets by the park
// (the Higashi-Honganji 256 m, Terukuni shrine 321 m and Saigō's statue 349 m off).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the head bent forward, the crater to the front (render/tactical/bosses/yogan.ts turns `head` the same). */
export const YOGAN_BOW: BoneTurn = { pivot: [0, 8.4, 0.1], angle: -0.95 };

const bow = (p: readonly [number, number, number]): [number, number, number] => turnX(p, YOGAN_BOW);

export const YOGAN: BossDef = {
  id: 'yogan',
  pref: 46,
  radius: 250,
  denShift: [-50, -75],
  phaseAt: 0.5,
  phase2: { speed: 1.15, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'brute'], onWake: 4, max: 10 },
  reward: { ears: 240, stock: { metal: 50, cement: 30, parts: 20, medicine: 10 }, ammo: 120 },
  bodies: [
    {
      shape: 'yogan',
      name: 'yogan',
      hp: 3400,
      scale: 1,
      radius: 2.4,
      height: 12,
      walk: 1.8,
      run: 5,
      turn: 1.2,
      keep: 6,
      offset: [0, 0],
      parts: [
        // The crust: rounds do little.
        { id: 'torso', a: [0, 4.6, 0], b: [0, 7.6, 0], r: 1.9, mul: 0.7 },
        { id: 'head', a: [0, 9.6, 0.1], a1: bow([0, 9.6, 0.1]), r: 1.25, mul: 1.2 },
        // The crater at the top of the head: open to the front only while the head is bent.
        { id: 'crater', a: [0, 10.85, 0.1], a1: bow([0, 10.85, 0.1]), r: 0.65, mul: 5, weak: true, exposed: true },
        { id: 'armL', a: [-2.4, 7.6, 0], b: [-2.8, 3.4, -0.6], r: 0.75, mul: 0.5 },
        { id: 'armR', a: [2.4, 7.6, 0], b: [2.8, 3.4, -0.6], r: 0.75, mul: 0.5 },
        { id: 'legL', a: [-1.1, 0.5, 0], b: [-1.1, 3.6, 0], r: 0.85, mul: 0.5 },
        { id: 'legR', a: [1.1, 0.5, 0], b: [1.1, 3.6, 0], r: 0.85, mul: 0.5 },
      ],
      attacks: [
        // Ash and cinders rained from the bent crater over the streets about its prey.
        { id: 'ash', kind: 'shot', range: [18, 190], windup: 2.0, active: 1.2, recover: 1.4, cooldown: 8, weight: 3, damage: 12, speed: 22, count: 10, arc: 0.55, radius: 4, pose: 1, from: 'crater', anim: 'ash' },
        // One great volcanic bomb from the crater.
        { id: 'bomb', kind: 'shot', range: [10, 150], windup: 1.4, active: 0.4, recover: 1.3, cooldown: 6, weight: 3, damage: 40, speed: 30, count: 1, radius: 8, pose: 1, from: 'crater', anim: 'bomb' },
        // Both fists into the ground: the lava breaks out before it.
        { id: 'fists', kind: 'slam', range: [0, 13], windup: 1.2, active: 0.4, recover: 1.4, cooldown: 4.5, weight: 4, damage: 40, radius: 8, ahead: 4, anim: 'fists' },
        // On like a lava flow.
        { id: 'flow', kind: 'charge', range: [12, 100], windup: 1.1, active: 2.2, recover: 1.4, cooldown: 6, weight: 2, damage: 40, speed: 10, radius: 4, anim: 'flow' },
        // Second phase: a burning cloud rolls out all round it.
        { id: 'surge', kind: 'slam', range: [0, 26], windup: 1.8, active: 0.6, recover: 1.8, cooldown: 8, weight: 3, damage: 36, radius: 16, phase: 1, anim: 'surge' },
      ],
    },
  ],
};
