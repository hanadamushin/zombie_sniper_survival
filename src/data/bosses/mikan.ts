// B6: 愛媛 — 伊予の大蜜柑樹, a mikan tree of the terraced orchards above the Seto Inland Sea that pulled
// its roots out of the hillside and walked down into Matsuyama: a gnarled grey trunk, a dense round
// crown of dark glossy leaves hung with hundreds of orange fruit, four great roots for legs. It keeps
// its distance (it backs away from whoever comes within 12 m) and lobs volleys of fruit, the crown
// swinging open to throw; it bursts its roots up out of the street 15 m before it; it swipes with a
// branch; wounded, it shakes its whole crown and the fruit fall all round it. Wood and leaves soak
// up rounds (×0.4–0.5). Deep in the crown hangs the first fruit (the weak point), golden and the size
// of a man: it can be seen only while the crown is open.
// Den: moved 250 m west and 350 m south of the government office, past the castle hill into the flat
// streets of the south-west (Ishite-ji, Isaniwa shrine by Dōgo, Tsubaki shrine and Taihō-ji outside).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the two halves of the crown swing apart (render/tactical/bosses/mikan.ts rolls `crownL` / `crownR` the same). */
export const MIKAN_OPEN_L: BoneTurn = { pivot: [-0.4, 5.2, 0], angle: 0, roll: 0.75 };
export const MIKAN_OPEN_R: BoneTurn = { pivot: [0.4, 5.2, 0], angle: 0, roll: -0.75 };

export const MIKAN: BossDef = {
  id: 'mikan',
  pref: 38,
  radius: 250,
  denShift: [-250, 350],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'crawler'], onWake: 4, max: 10 },
  reward: { ears: 210, stock: { food: 90, wood: 40, medicine: 15 }, ammo: 120 },
  bodies: [
    {
      shape: 'mikan',
      name: 'mikan',
      hp: 3300,
      scale: 1,
      radius: 2.4,
      height: 10.5,
      walk: 1.5,
      run: 3.6,
      turn: 1.1,
      keep: 24,
      offset: [0, 0],
      parts: [
        { id: 'trunk', a: [0, 0.8, 0], b: [0, 5.2, 0], r: 0.9, mul: 0.4 },
        { id: 'crownL', a: [-1.6, 7.2, -0.3], a1: turnX([-1.6, 7.2, -0.3], MIKAN_OPEN_L), r: 2.4, mul: 0.5 },
        { id: 'crownR', a: [1.6, 7.2, -0.3], a1: turnX([1.6, 7.2, -0.3], MIKAN_OPEN_R), r: 2.4, mul: 0.5 },
        { id: 'crownTop', a: [0, 9.0, 0.3], r: 1.9, mul: 0.5 },
        // The first fruit, deep in the crown: only while it is open.
        { id: 'heart', a: [0, 6.6, -0.6], r: 0.75, mul: 5.5, weak: true, exposed: true },
        { id: 'rootFL', a: [-0.7, 1.2, -0.7], b: [-2.6, 0.25, -2.6], r: 0.45, mul: 0.4 },
        { id: 'rootFR', a: [0.7, 1.2, -0.7], b: [2.6, 0.25, -2.6], r: 0.45, mul: 0.4 },
        { id: 'rootBL', a: [-0.7, 1.2, 0.7], b: [-2.6, 0.25, 2.6], r: 0.45, mul: 0.4 },
        { id: 'rootBR', a: [0.7, 1.2, 0.7], b: [2.6, 0.25, 2.6], r: 0.45, mul: 0.4 },
      ],
      attacks: [
        // The crown swings open and a volley of fruit is lobbed.
        { id: 'volley', kind: 'shot', range: [14, 170], windup: 1.3, active: 0.5, recover: 1.3, cooldown: 5, weight: 4, damage: 20, speed: 38, count: 6, arc: 0.5, radius: 4, pose: 1, from: 'heart', anim: 'volley' },
        // Roots burst up out of the street 15 m before it.
        { id: 'roots', kind: 'slam', range: [9, 22], windup: 1.2, active: 0.4, recover: 1.3, cooldown: 5, weight: 3, damage: 36, radius: 6, ahead: 15, anim: 'roots' },
        { id: 'branch', kind: 'melee', range: [0, 10], windup: 0.9, active: 0.4, recover: 1.1, cooldown: 3.5, weight: 3, damage: 32, reach: 10, arc: 1.4, anim: 'branch' },
        // Second phase: the crown open, shaken; the fruit fall all round it.
        { id: 'shake', kind: 'slam', range: [0, 16], windup: 1.3, active: 0.5, recover: 1.4, cooldown: 6, weight: 3, damage: 30, radius: 13, pose: 1, phase: 1, anim: 'shake' },
      ],
    },
  ],
};
