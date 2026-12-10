// B4: 石川 — 加賀の金箔巨人, a giant eight metres tall in armour beaten over with gold leaf (the
// craft of Kanazawa), bright as the gilded rooms of the old castle town, with an iron club leafed in
// gold. Close in it clubs; from afar it flings sheets of gold leaf whose edges cut. Its trick: it
// throws open the two doors of its breastplate, polished like mirrors inside, and turns the sun on
// whoever looks at it — for a moment the scope is nothing but light (the dazzle is drawn by
// render/tactical/bosses/index.ts from the `glare` attack: what hurts is the blindness). Behind the
// doors is its heart, glowing red-gold (the weak point): bare only while the doors are open, so a
// shot must go in as they open, before the flash. Wounded it brings the club down two-handed.
// Not any real person: a faceless helmet with a gold mask, no crest.
// Den: moved 250 m east and 150 m north of the government office (the office stands at the edge of
// the area by the station blocks), onto the open blocks south of the great rail yard.

import type { BossDef } from './types.ts';

export const KINPAKU: BossDef = {
  id: 'kinpaku',
  pref: 17,
  radius: 250,
  denShift: [250, -150],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'brute'], onWake: 4, max: 10 },
  reward: { ears: 220, stock: { metal: 35, parts: 20, medicine: 15, food: 40 }, ammo: 120 },
  bodies: [
    {
      shape: 'kinpaku',
      name: 'kinpaku',
      hp: 3300,
      scale: 1,
      radius: 1.9,
      height: 8.0,
      walk: 2.6,
      run: 6.5,
      turn: 1.6,
      keep: 8,
      offset: [0, 0],
      parts: [
        // Gold over iron: a round loses some of its bite.
        { id: 'body', a: [0, 4.2, 0.3], b: [0, 6.3, 0.3], r: 1.0, mul: 0.7 },
        { id: 'head', a: [0, 7.3, 0.1], r: 0.6, mul: 2 },
        // The heart behind the breastplate's doors: bare only while they are open.
        { id: 'heart', a: [0, 5.5, -0.85], r: 0.55, mul: 6, weak: true, exposed: true },
        { id: 'armL', a: [-1.4, 6.2, 0.2], b: [-1.6, 3.6, -0.2], r: 0.45, mul: 0.5 },
        { id: 'armR', a: [1.4, 6.2, 0.2], b: [1.6, 3.6, -0.2], r: 0.45, mul: 0.5 },
        // The gold-leafed iron club in the right hand.
        { id: 'club', a: [1.6, 3.6, -0.5], b: [1.7, 3.0, -4.4], r: 0.45, mul: 0.3 },
        { id: 'legL', a: [-0.7, 0.3, 0.3], b: [-0.7, 3.6, 0.3], r: 0.55, mul: 0.6 },
        { id: 'legR', a: [0.7, 0.3, 0.3], b: [0.7, 3.6, 0.3], r: 0.55, mul: 0.6 },
      ],
      attacks: [
        // The doors of the breastplate thrown open to the sun: whoever looks at it from in front sees
        // nothing but light for a moment (no wound: render/tactical/bosses/index.ts dazzles the view
        // within `reach` and `arc` with a clear line to the heart).
        { id: 'glare', kind: 'melee', range: [14, 170], windup: 1.3, active: 1.2, recover: 1.2, cooldown: 9, weight: 3, damage: 0, reach: 170, arc: 0.45, pose: 1, anim: 'glare' },
        // The gold-leafed club swung down at whoever is near.
        { id: 'club', kind: 'melee', range: [0, 11], windup: 1.1, active: 0.3, recover: 1.3, cooldown: 3.5, weight: 4, damage: 40, reach: 11, arc: 0.9, anim: 'club' },
        // Sheets of gold leaf flung flat: their edges cut.
        { id: 'leaf', kind: 'shot', range: [10, 180], windup: 1.2, active: 0.4, recover: 1.3, cooldown: 5, weight: 3, damage: 16, speed: 55, count: 4, arc: 0.15, radius: 2, from: 'armR', anim: 'leaf' },
        // Second phase: the club brought down two-handed in front of it.
        { id: 'smash', kind: 'slam', range: [0, 16], windup: 1.4, active: 0.4, recover: 1.6, cooldown: 7, weight: 3, damage: 42, radius: 9, ahead: 5, phase: 1, anim: 'smash' },
      ],
    },
  ],
};
