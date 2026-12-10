// B3: 茨城 — 水戸の大納豆, a heap of fermented beans the size of a lorry, still half in the straw bundle
// (藁苞 / wara-zuto) it was sold in, the straw split along the top where the beans bulge out, the whole
// mass strung together by pale sticky threads. It crawls. From a distance it lifts the straw flap at
// its front and casts threads that stick to its prey and haul them in; close up it flops over its
// surroundings and smothers them; it spatters beans across the street. Wounded it casts a wider web.
// Its heart is the mother bean at the front of the bundle, glowing amber (the weak point): only when
// it lifts the flap to cast its threads does it show.
// Den: moved 200 m west and 75 m north of the government office (whose grounds lie among big blocks
// with no view), into the open low-rise blocks of the suburb with long views down the roads.

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the straw flap at the front lifted up like a visor (render/tactical/bosses/natto.ts turns the `flap` bone the same). */
export const NATTO_FLAP: BoneTurn = { pivot: [0, 3.5, -3.5], angle: 1.3 };

export const NATTO: BossDef = {
  id: 'natto',
  pref: 8,
  radius: 250,
  denShift: [-200, -75],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'crawler'], onWake: 4, max: 10 },
  reward: { ears: 200, stock: { food: 70, medicine: 15, wood: 20, parts: 10 }, ammo: 120 },
  bodies: [
    {
      shape: 'natto',
      name: 'natto',
      hp: 3300,
      scale: 1,
      radius: 3.0,
      height: 4.8,
      walk: 1.6,
      run: 3.6,
      turn: 1.2,
      keep: 18,
      offset: [0, 0],
      parts: [
        { id: 'body', a: [0, 2.1, -1.3], b: [0, 2.1, 2.4], r: 2.1, mul: 1 },
        // The beans bulging from the split along the top (the spatter leaves from here).
        { id: 'beans', a: [0, 4.0, 0.4], r: 1.2, mul: 1 },
        // The straw flap over the front: most of a round is lost in the straw.
        { id: 'flap', a: [0, 2.0, -4.0], r: 1.3, a1: turnX([0, 2.0, -4.0], NATTO_FLAP), mul: 0.4 },
        // The mother bean behind the flap, open only while the flap is up.
        { id: 'core', a: [0, 1.9, -3.4], r: 0.75, mul: 5.5, weak: true, exposed: true },
      ],
      attacks: [
        // The flap up, threads cast at its prey: they stick and drag it 14 m in.
        { id: 'thread', kind: 'grab', range: [10, 60], windup: 1.3, active: 0.4, recover: 1.5, cooldown: 7, weight: 4, damage: 14, reach: 60, pull: 14, arc: 0.35, pose: 1, anim: 'thread' },
        // Beans spattered across the street from the split in the straw.
        { id: 'spatter', kind: 'shot', range: [8, 130], windup: 1.2, active: 0.5, recover: 1.3, cooldown: 5, weight: 3, damage: 14, speed: 28, count: 6, arc: 0.22, radius: 3, from: 'beans', anim: 'spatter' },
        // It rears up and flops over all round it, smothering.
        { id: 'smother', kind: 'slam', range: [0, 11], windup: 1.2, active: 0.35, recover: 1.6, cooldown: 4.5, weight: 4, damage: 38, radius: 8, anim: 'smother' },
        // Second phase: a wide web, cast further, hauling further.
        { id: 'web', kind: 'grab', range: [10, 80], windup: 1.4, active: 0.5, recover: 1.6, cooldown: 9, weight: 3, damage: 18, reach: 80, pull: 24, arc: 0.6, pose: 1, phase: 1, anim: 'thread' },
      ],
    },
  ],
};
