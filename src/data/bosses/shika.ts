// B5: 奈良 — 奈良の大角鹿, the lord of Nara's deer: a sika stag four metres at the shoulder with a
// head of antlers three metres high, a dark winter coat with faint spots and a white rump. Like the
// deer of Nara it bows — and the bow is how it attacks: it lowers its head, then drives the antlers
// forward. It bounds at its prey with its head held high; stamps with its forefeet; throws its
// head up and calls, and the dead come as the herd would. Wounded it swings its antlers wide. The
// bases of the antlers, where they grow from the skull (the weak point), face the front only while
// it bows: shoot them in the moment before the antlers come.
// Den: moved 100 m east and 650 m south of the government office, down the town to the open ground
// at the foot of the hills (Todai-ji, Kofuku-ji, Kasuga Taisha, Shin-Yakushi-ji and the park round
// the office are temple and shrine ground: none of them in the territory).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the bow, head and antlers lowered (render/tactical/bosses/shika.ts turns `neck` the same). */
export const SHIKA_BOW: BoneTurn = { pivot: [0, 4.2, -1.6], angle: -1.3 };

const bow = (p: readonly [number, number, number]): [number, number, number] => turnX(p, SHIKA_BOW);

export const SHIKA: BossDef = {
  id: 'shika',
  pref: 29,
  radius: 250,
  denShift: [100, 650],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['runner', 'walker'], onWake: 5, max: 12 },
  reward: { ears: 210, stock: { food: 60, wood: 30, medicine: 20, parts: 10 }, ammo: 120 },
  bodies: [
    {
      shape: 'shika',
      name: 'shika',
      hp: 3300,
      scale: 1,
      radius: 1.8,
      height: 9,
      walk: 2.6,
      run: 8,
      turn: 1.8,
      keep: 5,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 3.4, -1.2], b: [0, 3.4, 2.0], r: 1.3, mul: 1 },
        { id: 'neck', a: [0, 4.3, -1.7], b: [0, 5.5, -2.5], r: 0.6, a1: bow([0, 4.3, -1.7]), b1: bow([0, 5.5, -2.5]), mul: 1 },
        { id: 'head', a: [0, 5.9, -3.1], r: 0.62, a1: bow([0, 5.9, -3.1]), mul: 2 },
        // The bases of the antlers: to the front only while it bows.
        { id: 'burrs', a: [0, 6.4, -2.7], r: 0.55, a1: bow([0, 6.4, -2.7]), mul: 5.5, weak: true, exposed: true },
        { id: 'antL', a: [-0.45, 6.6, -2.8], b: [-2.2, 8.9, -2.2], r: 0.35, a1: bow([-0.45, 6.6, -2.8]), b1: bow([-2.2, 8.9, -2.2]), mul: 0.3 },
        { id: 'antR', a: [0.45, 6.6, -2.8], b: [2.2, 8.9, -2.2], r: 0.35, a1: bow([0.45, 6.6, -2.8]), b1: bow([2.2, 8.9, -2.2]), mul: 0.3 },
        { id: 'legFL', a: [-0.7, 0.3, -1.3], b: [-0.7, 2.4, -1.3], r: 0.35, mul: 0.6 },
        { id: 'legFR', a: [0.7, 0.3, -1.3], b: [0.7, 2.4, -1.3], r: 0.35, mul: 0.6 },
        { id: 'legBL', a: [-0.7, 0.3, 2.0], b: [-0.7, 2.4, 2.0], r: 0.35, mul: 0.6 },
        { id: 'legBR', a: [0.7, 0.3, 2.0], b: [0.7, 2.4, 2.0], r: 0.35, mul: 0.6 },
      ],
      attacks: [
        // The bow, then the antlers driven forward.
        { id: 'bow', kind: 'melee', range: [0, 13], windup: 1.3, active: 0.35, recover: 1.3, cooldown: 4, weight: 4, damage: 40, reach: 13, arc: 0.5, pose: 1, anim: 'bow' },
        // Bounding at its prey, head held high.
        { id: 'bound', kind: 'charge', range: [12, 160], windup: 0.9, active: 1.6, recover: 1.3, cooldown: 6, weight: 3, damage: 36, speed: 22, radius: 3, anim: 'bound' },
        // Up on its hind legs, the forefeet stamped down.
        { id: 'stamp', kind: 'slam', range: [0, 10], windup: 1.0, active: 0.3, recover: 1.2, cooldown: 5, weight: 3, damage: 34, radius: 7, ahead: 3, anim: 'stamp' },
        // Head thrown up, the stag's call: the dead come as a herd.
        { id: 'call', kind: 'summon', range: [16, 220], windup: 1.8, active: 0.8, recover: 1.0, cooldown: 16, weight: 2, damage: 0, count: 4, anim: 'call' },
        // Second phase: bowed, it swings its antlers wide.
        { id: 'sweep', kind: 'melee', range: [0, 14], windup: 1.1, active: 0.4, recover: 1.3, cooldown: 5, weight: 3, damage: 34, reach: 14, arc: 1.4, pose: 1, phase: 1, anim: 'sweep' },
      ],
    },
  ],
};
