// B5: 滋賀 — 信楽の大狸, a Shigaraki-ware raccoon dog eight metres tall, the kind that stands at the
// door of a shop, come down from its kiln: rough orange-brown clay under a glaze of ash green, a
// straw hat (笠), a sake flask (徳利) hanging from one hand and an account book (通帳) in the other,
// a round belly and a thick tail. It leans back and drums on its belly so the ground shakes round
// it; throws its flask, which bursts where it lands; puts a leaf on its head (the old trick of the
// raccoon dog) and the dead come. Glazed clay turns some of each round (×0.4–0.6). On its belly is
// a crack, with the glow of the kiln inside: it opens only when it leans back to drum (the weak
// point). As it breaks it gets easier: at half health its hat shatters and the crack splits wide
// for good (a second, always-open weak point) — and through the split it spits shards of itself.
// Den: moved 100 m east of the government office, onto the lake shore at Hama-Otsu (Mii-dera stays
// outside the territory).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: leaning back, belly up to drum (render/tactical/bosses/tanuki.ts turns `body` the same). */
export const TANUKI_DRUM: BoneTurn = { pivot: [0, 1.4, 0.6], angle: 0.3 };

const back = (p: readonly [number, number, number]): [number, number, number] => turnX(p, TANUKI_DRUM);

export const TANUKI: BossDef = {
  id: 'tanuki',
  pref: 25,
  radius: 250,
  denShift: [100, 0],
  phaseAt: 0.5,
  phase2: { speed: 1.25, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'runner'], onWake: 4, max: 12 },
  reward: { ears: 210, stock: { food: 40, wood: 30, parts: 20, medicine: 15 }, ammo: 120 },
  bodies: [
    {
      shape: 'tanuki',
      name: 'tanuki',
      hp: 3300,
      scale: 1,
      radius: 2.2,
      height: 9,
      walk: 1.8,
      run: 4.8,
      turn: 1.0,
      keep: 24,
      offset: [0, 0],
      parts: [
        { id: 'belly', a: [0, 3.0, -0.4], r: 2.0, a1: back([0, 3.0, -0.4]), mul: 0.6 },
        { id: 'chest', a: [0, 3.4, 0.3], b: [0, 5.0, 0.3], r: 1.8, a1: back([0, 3.4, 0.3]), b1: back([0, 5.0, 0.3]), mul: 0.6 },
        { id: 'head', a: [0, 6.4, -0.2], r: 1.3, a1: back([0, 6.4, -0.2]), mul: 1.8 },
        // The straw hat: it shatters at half health.
        { id: 'hat', a: [0, 7.6, -0.1], r: 1.2, a1: back([0, 7.6, -0.1]), mul: 0.4, inPhase: 0 },
        // The crack on the belly, the kiln's glow inside: open only while it leans back to drum...
        { id: 'crack', a: [0.3, 3.2, -2.3], r: 0.55, a1: back([0.3, 3.2, -2.3]), mul: 5.5, weak: true, exposed: true, inPhase: 0 },
        // ...and split wide open for good from half health.
        { id: 'rift', a: [0.3, 3.2, -2.3], r: 0.6, a1: back([0.3, 3.2, -2.3]), mul: 4.5, weak: true, inPhase: 1 },
        { id: 'armL', a: [-2.0, 4.6, -0.3], b: [-2.4, 2.9, -1.3], r: 0.55, a1: back([-2.0, 4.6, -0.3]), b1: back([-2.4, 2.9, -1.3]), mul: 0.5 },
        { id: 'armR', a: [2.0, 4.6, -0.3], b: [2.4, 2.9, -1.3], r: 0.55, a1: back([2.0, 4.6, -0.3]), b1: back([2.4, 2.9, -1.3]), mul: 0.5 },
        { id: 'legs', a: [0, 0.4, 0.2], b: [0, 1.3, 0.2], r: 1.3, mul: 0.5 },
      ],
      attacks: [
        // Leaning back, it drums its belly: the ground shakes all round.
        { id: 'drum', kind: 'slam', range: [0, 16], windup: 1.4, active: 0.5, recover: 1.4, cooldown: 5, weight: 4, damage: 34, radius: 14, pose: 1, anim: 'drum' },
        // The sake flask thrown overhand: it bursts where it lands.
        { id: 'flask', kind: 'shot', range: [12, 170], windup: 1.2, active: 0.4, recover: 1.2, cooldown: 5, weight: 4, damage: 30, speed: 32, count: 1, radius: 6, from: 'armR', anim: 'throw' },
        // A leaf on its head: the dead come.
        { id: 'leaf', kind: 'summon', range: [0, 220], windup: 1.6, active: 0.5, recover: 1.0, cooldown: 18, weight: 2, damage: 0, count: 4, anim: 'leaf' },
        // Second phase: leaning back, it spits shards of itself through the split.
        { id: 'shards', kind: 'shot', range: [6, 130], windup: 1.3, active: 0.4, recover: 1.4, cooldown: 6, weight: 3, damage: 12, speed: 34, count: 8, arc: 0.45, radius: 2.5, pose: 1, from: 'rift', phase: 1, anim: 'shards' },
      ],
    },
  ],
};
