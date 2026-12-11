// B6: 高知 — 土佐の大闘犬, a Tosa fighting dog the size of a lorry: a fawn-red coat, a black muzzle,
// heavy jowls and a dewlap, small folded ears, a neck as thick as its head, and the dress of a
// champion of the ring — a thick white twisted rope round its neck and a fringed apron hanging before
// its chest. A fighter that does not bark: it bites; it springs at its prey in short bursts; it seizes
// and shakes and drags its prey in; and it rears up on its hind legs to crash down with its forepaws —
// or, far off, to stamp the ground as the champions do in the ring, and the dead come at the sound.
// Only rearing does it lift its head: the throat under the dewlap (the weak point) faces the front.
// Wounded, it runs amok.
// Den: moved 100 m east and 50 m south of the government office, across the Enokuchi River from the
// castle onto the streets south of Harimaya bridge (Tosa shrine, Chikurin-ji and the Gokoku shrine are
// far off).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: it rears on its hind legs (render/tactical/bosses/tosa.ts turns `body` the same about the hips). */
export const TOSA_REAR: BoneTurn = { pivot: [0, 2.9, 2.2], angle: 0.85 };

const rear = (p: readonly [number, number, number]): [number, number, number] => turnX(p, TOSA_REAR);

export const TOSA: BossDef = {
  id: 'tosa',
  pref: 39,
  radius: 250,
  denShift: [100, 50],
  phaseAt: 0.5,
  phase2: { speed: 1.25, cooldown: 0.65, damage: 1.2 },
  minions: { kinds: ['runner', 'walker'], onWake: 4, max: 12 },
  reward: { ears: 220, stock: { food: 60, metal: 30, parts: 15, medicine: 15 }, ammo: 120 },
  bodies: [
    {
      shape: 'tosa',
      name: 'tosa',
      hp: 3200,
      scale: 1,
      radius: 2.0,
      height: 6,
      walk: 2.8,
      run: 9,
      turn: 2.0,
      keep: 3,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 3.3, -1.0], b: [0, 3.2, 2.2], a1: rear([0, 3.3, -1.0]), b1: rear([0, 3.2, 2.2]), r: 1.45, mul: 1 },
        { id: 'head', a: [0, 4.4, -3.3], a1: rear([0, 4.4, -3.3]), r: 0.95, mul: 2 },
        // The throat under the dewlap: to the front only while it rears.
        { id: 'throat', a: [0, 3.2, -2.75], a1: rear([0, 3.2, -2.75]), r: 0.55, mul: 5.5, weak: true, exposed: true },
        { id: 'legFL', a: [-0.8, 0.3, -1.4], b: [-0.8, 2.5, -1.4], a1: rear([-0.8, 0.3, -1.4]), b1: rear([-0.8, 2.5, -1.4]), r: 0.42, mul: 0.6 },
        { id: 'legFR', a: [0.8, 0.3, -1.4], b: [0.8, 2.5, -1.4], a1: rear([0.8, 0.3, -1.4]), b1: rear([0.8, 2.5, -1.4]), r: 0.42, mul: 0.6 },
        { id: 'legBL', a: [-0.8, 0.3, 2.2], b: [-0.8, 2.4, 2.2], r: 0.42, mul: 0.6 },
        { id: 'legBR', a: [0.8, 0.3, 2.2], b: [0.8, 2.4, 2.2], r: 0.42, mul: 0.6 },
      ],
      attacks: [
        { id: 'bite', kind: 'melee', range: [0, 7], windup: 0.7, active: 0.3, recover: 1.0, cooldown: 2.8, weight: 4, damage: 36, reach: 7, arc: 0.8, anim: 'bite' },
        // A short, hard spring at its prey.
        { id: 'lunge', kind: 'charge', range: [10, 90], windup: 0.9, active: 0.8, recover: 1.2, cooldown: 5, weight: 3, damage: 38, speed: 25, radius: 3, anim: 'lunge' },
        // Seized in its jaws, shaken and dragged in.
        { id: 'shake', kind: 'grab', range: [4, 13], windup: 0.9, active: 0.6, recover: 1.3, cooldown: 6, weight: 3, damage: 30, reach: 13, arc: 0.5, pull: 8, anim: 'shake' },
        // Reared up, the forepaws crashed down before it (the throat bare).
        { id: 'pin', kind: 'slam', range: [0, 12], windup: 1.2, active: 0.3, recover: 1.4, cooldown: 5, weight: 3, damage: 40, radius: 6, ahead: 4.5, pose: 1, anim: 'pin' },
        // Far off, it rears and stamps like a champion in the ring: the dead come (the throat bare).
        { id: 'shiko', kind: 'summon', range: [18, 220], windup: 1.8, active: 0.8, recover: 1.0, cooldown: 15, weight: 2, damage: 0, count: 4, pose: 1, anim: 'shiko' },
        // Second phase: amok, a long fast run.
        { id: 'amok', kind: 'charge', range: [8, 140], windup: 0.8, active: 1.6, recover: 1.3, cooldown: 4.5, weight: 3, damage: 40, speed: 28, radius: 3.5, phase: 1, anim: 'amok' },
      ],
    },
  ],
};
