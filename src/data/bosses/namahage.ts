// B2: 秋田 — 男鹿の大なまはげ, the visiting demon of the New Year's night grown huge: a red mask with
// horns and fangs, a cape of straw, a great kitchen knife in one hand and a wooden bucket in the
// other. It stamps and chops; it bursts in on whoever hides near; and above all it howls — the dead
// of the city come at its call. Straw soaks up rounds. When it throws its head back to howl (or roars
// as it stamps), the mouth of the mask gapes open on a red glow (the weak point).
// Den: moved 150 m west of the government office: the office stands by a shrine (61 m); the den is
// now in the open blocks by the canal, with long sight lines and no shrine near.

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the head thrown back to howl (render/tactical/bosses/namahage.ts turns the `head` bone the same; the jaw drops too). */
export const NAMAHAGE_HOWL: BoneTurn = { pivot: [0, 5.9, -0.2], angle: 0.6 };

export const NAMAHAGE: BossDef = {
  id: 'namahage',
  pref: 5,
  radius: 250,
  denShift: [-150, 0],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.75, damage: 1.2 },
  minions: { kinds: ['walker', 'runner', 'brute'], onWake: 6, max: 14 },
  reward: { ears: 200, stock: { food: 60, wood: 30, medicine: 15, parts: 15 }, ammo: 120 },
  bodies: [
    {
      shape: 'namahage',
      name: 'namahage',
      hp: 3300,
      scale: 1,
      radius: 2.0,
      height: 7.2,
      walk: 3,
      run: 8.5,
      turn: 2.1,
      keep: 4,
      offset: [0, 0],
      parts: [
        // The straw cape: rounds lose themselves in it.
        { id: 'body', a: [0, 3.0, 0.2], b: [0, 5.2, 0.1], r: 1.5, mul: 0.7 },
        { id: 'head', a: [0, 6.4, -0.45], r: 0.85, a1: turnX([0, 6.4, -0.45], NAMAHAGE_HOWL), mul: 1.5 },
        // The open mouth of the mask, only while it howls.
        { id: 'mouth', a: [0, 5.85, -1.05], r: 0.45, a1: turnX([0, 5.85, -1.05], NAMAHAGE_HOWL), mul: 5.5, weak: true, exposed: true },
        { id: 'armR', a: [1.5, 5.4, 0], b: [1.7, 3.0, -0.4], r: 0.45, mul: 0.6 },
        { id: 'armL', a: [-1.5, 5.4, 0], b: [-1.7, 3.0, -0.4], r: 0.45, mul: 0.6 },
        { id: 'legL', a: [-0.7, 0.3, 0.2], b: [-0.7, 2.8, 0.2], r: 0.5, mul: 0.6 },
        { id: 'legR', a: [0.7, 0.3, 0.2], b: [0.7, 2.8, 0.2], r: 0.5, mul: 0.6 },
      ],
      attacks: [
        // The knife brought down.
        { id: 'chop', kind: 'melee', range: [0, 8], windup: 0.8, active: 0.2, recover: 1.0, cooldown: 2.5, weight: 4, damage: 40, reach: 8, arc: 0.8, anim: 'chop' },
        // The stamp of its dance, the head thrown back with a roar: the ground jumps round it.
        { id: 'stamp', kind: 'slam', range: [0, 10], windup: 1.2, active: 0.3, recover: 1.4, cooldown: 5, weight: 3, damage: 32, radius: 8, ahead: 2, pose: 1, anim: 'stamp' },
        // It bursts in on whoever hides near: "泣ぐ子はいねが".
        { id: 'rush', kind: 'charge', range: [15, 110], windup: 0.9, active: 1.8, recover: 1.4, cooldown: 6, weight: 3, damage: 38, speed: 17, radius: 2.4, anim: 'rush' },
        // The howl (from the start): head back, the mask's mouth open; the dead come.
        { id: 'howl', kind: 'summon', range: [0, 400], windup: 1.6, active: 0.8, recover: 0.8, cooldown: 16, weight: 2, damage: 0, count: 5, pose: 1, anim: 'howl' },
        // Second phase: the knife whirled round, and a howl between the blows.
        { id: 'whirl', kind: 'slam', range: [0, 10], windup: 1.0, active: 0.4, recover: 1.2, cooldown: 6, weight: 3, damage: 36, radius: 9, phase: 1, anim: 'whirl' },
        { id: 'cry', kind: 'summon', range: [0, 400], windup: 1.4, active: 0.6, recover: 0.6, cooldown: 12, weight: 2, damage: 0, count: 4, pose: 1, phase: 1, anim: 'howl' },
      ],
    },
  ],
};
