// B4: 愛知 — 名古屋の金鯱, the golden ornament of the castle roof come down to the street: a fish
// eight metres long with the fierce head of a tiger, plated in gold scales, its tail curled up over
// its back. It slides on its belly at its prey; it spouts water from its mouth (the ornament is
// there to put out fires); it stands on its head the way it stands on the roof (鯱立ち), its tail
// high overhead, and brings the tail down in front of it. Wounded it shakes its scales off in a
// glittering fan, standing on its head again. Where a thief once stripped scales from its back the
// bare patch glows red (the weak point): it faces the front only while the fish stands on its head.
// Den: moved 50 m east of the government office, onto the wide street east of it, by the castle.
// The shape is kept light (Nagoya's area is the busiest of all: under 1,000 triangles).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: on its head, the body and tail swung up over it (render/tactical/bosses/shachi.ts turns `body` the same). */
export const SHACHI_STAND: BoneTurn = { pivot: [0, 1.9, -1.6], angle: -1.3 };

const up = (p: readonly [number, number, number]): [number, number, number] => turnX(p, SHACHI_STAND);

export const SHACHI: BossDef = {
  id: 'shachi',
  pref: 23,
  radius: 250,
  denShift: [50, 0],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'runner'], onWake: 4, max: 12 },
  reward: { ears: 240, stock: { metal: 40, parts: 20, food: 40, medicine: 10 }, ammo: 120 },
  bodies: [
    {
      shape: 'shachi',
      name: 'shachi',
      hp: 3400,
      scale: 1,
      radius: 1.8,
      height: 5.0,
      walk: 2.4,
      run: 6.5,
      turn: 1.5,
      keep: 12,
      offset: [0, 0],
      parts: [
        { id: 'head', a: [0, 2.0, -2.6], r: 1.3, mul: 2 },
        // The mouth (the water leaves from it).
        { id: 'mouth', a: [0, 1.6, -3.8], r: 0.5, mul: 2 },
        // Gold over the body: a round loses some of its bite.
        { id: 'body', a: [0, 2.0, -1.2], b: [0, 2.3, 2.2], r: 1.25, a1: up([0, 2.0, -1.2]), b1: up([0, 2.3, 2.2]), mul: 0.8 },
        // The bare patch on its back where the scales were stripped: in front only while it stands on its head.
        { id: 'bare', a: [0, 3.3, 0.6], r: 0.55, a1: up([0, 3.3, 0.6]), mul: 5.5, weak: true, exposed: true },
        { id: 'tail', a: [0, 2.4, 2.2], b: [0, 5.2, 3.4], r: 0.7, a1: up([0, 2.4, 2.2]), b1: up([0, 5.2, 3.4]), mul: 0.6 },
      ],
      attacks: [
        // On its head, the tail brought down in front of it.
        { id: 'handstand', kind: 'slam', range: [0, 16], windup: 1.4, active: 0.4, recover: 1.6, cooldown: 5, weight: 4, damage: 44, radius: 7, ahead: 6, pose: 1, anim: 'handstand' },
        // A heavy jet of water from the mouth.
        { id: 'spout', kind: 'shot', range: [5, 170], windup: 1.2, active: 0.6, recover: 1.3, cooldown: 5, weight: 4, damage: 26, speed: 45, count: 1, radius: 6, from: 'mouth', anim: 'spout' },
        // A slide on its gold belly along the street.
        { id: 'slide', kind: 'charge', range: [16, 150], windup: 1.0, active: 2.2, recover: 1.5, cooldown: 7, weight: 2, damage: 40, speed: 18, radius: 3.2, anim: 'slide' },
        // Second phase: on its head again, it shakes off its scales in a glittering fan.
        { id: 'scales', kind: 'shot', range: [5, 150], windup: 1.5, active: 0.5, recover: 1.5, cooldown: 7, weight: 3, damage: 12, speed: 36, count: 7, arc: 0.35, radius: 2.5, pose: 1, from: 'body', phase: 1, anim: 'scales' },
      ],
    },
  ],
};
