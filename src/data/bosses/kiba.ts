// B4: 山梨 — 甲斐の騎馬武者, a mounted warrior of the old Kai cavalry grown to the height of a house:
// a dark bay warhorse in red-laced barding and a rider in dark armour with a long spear, and on the
// rider's back a tall banner with the four characters 風林火山 (swift as the wind, quiet as the
// forest, fierce as fire, unmoving as the mountain). It charges the length of the avenue, wheels and
// charges again; close in the spear thrusts and the horse rears and stamps; it rears and the rider
// lifts the banner to call the dead to its ranks. Wounded it charges harder. When the horse rears up
// the soft belly under the girth faces the front (the weak point).
// Not any real person: no face behind the mask, no family crest — only the four characters.
// Den: moved 250 m west and 200 m south of the government office, onto the wide crossing of the
// avenues south-west of the station (room to charge, long views down four roads).

import { turnX, type BoneTurn } from './pose.ts';
import type { BossDef } from './types.ts';

/** Pose 1: the horse reared on its hind legs (render/tactical/bosses/kiba.ts turns `horse` the same; the rider rides on it). */
export const KIBA_REAR: BoneTurn = { pivot: [0, 3.0, 2.4], angle: 0.7 };

const up = (p: readonly [number, number, number]): [number, number, number] => turnX(p, KIBA_REAR);

export const KIBA: BossDef = {
  id: 'kiba',
  pref: 19,
  radius: 250,
  denShift: [-250, 200],
  phaseAt: 0.5,
  phase2: { speed: 1.2, cooldown: 0.7, damage: 1.2 },
  minions: { kinds: ['walker', 'runner'], onWake: 5, max: 12 },
  reward: { ears: 200, stock: { food: 60, metal: 25, parts: 15, medicine: 15 }, ammo: 120 },
  bodies: [
    {
      shape: 'kiba',
      name: 'kiba',
      hp: 3300,
      scale: 1,
      radius: 2.0,
      height: 7.5,
      walk: 3.0,
      run: 9,
      turn: 1.8,
      keep: 6,
      offset: [0, 0],
      parts: [
        { id: 'horse', a: [0, 3.2, -2.0], b: [0, 3.2, 2.0], r: 1.15, a1: up([0, 3.2, -2.0]), b1: up([0, 3.2, 2.0]), mul: 0.8 },
        { id: 'neck', a: [0, 4.0, -2.4], b: [0, 5.4, -3.5], r: 0.55, a1: up([0, 4.0, -2.4]), b1: up([0, 5.4, -3.5]), mul: 0.8 },
        { id: 'muzzle', a: [0, 5.3, -4.1], r: 0.6, a1: up([0, 5.3, -4.1]), mul: 1.6 },
        // The soft belly under the girth: it faces the front only while the horse rears.
        { id: 'belly', a: [0, 2.2, -0.8], r: 0.6, a1: up([0, 2.2, -0.8]), mul: 5, weak: true, exposed: true },
        { id: 'rider', a: [0, 4.7, 0.4], b: [0, 6.4, 0.4], r: 0.7, a1: up([0, 4.7, 0.4]), b1: up([0, 6.4, 0.4]), mul: 1 },
        { id: 'helm', a: [0, 7.0, 0.3], r: 0.45, a1: up([0, 7.0, 0.3]), mul: 2 },
        { id: 'legFL', a: [-0.6, 2.6, -1.8], b: [-0.6, 0.3, -1.9], r: 0.35, a1: up([-0.6, 2.6, -1.8]), b1: up([-0.6, 0.3, -1.9]), mul: 0.5 },
        { id: 'legFR', a: [0.6, 2.6, -1.8], b: [0.6, 0.3, -1.9], r: 0.35, a1: up([0.6, 2.6, -1.8]), b1: up([0.6, 0.3, -1.9]), mul: 0.5 },
        { id: 'legBL', a: [-0.6, 2.6, 1.8], b: [-0.6, 0.3, 1.9], r: 0.35, mul: 0.5 },
        { id: 'legBR', a: [0.6, 2.6, 1.8], b: [0.6, 0.3, 1.9], r: 0.35, mul: 0.5 },
      ],
      attacks: [
        // The charge down the avenue (and back again when it is ready).
        { id: 'gallop', kind: 'charge', range: [16, 180], windup: 1.0, active: 3.2, recover: 1.6, cooldown: 6, weight: 4, damage: 46, speed: 20, radius: 3.2, anim: 'gallop' },
        // The long spear thrust straight ahead.
        { id: 'yari', kind: 'melee', range: [0, 16], windup: 0.9, active: 0.3, recover: 1.2, cooldown: 3, weight: 4, damage: 38, reach: 16, arc: 0.35, anim: 'yari' },
        // The horse rears and stamps down in front.
        { id: 'rear', kind: 'slam', range: [0, 12], windup: 1.3, active: 0.35, recover: 1.5, cooldown: 5, weight: 3, damage: 40, radius: 6, ahead: 4, pose: 1, anim: 'rear' },
        // The horse rears, the rider lifts the banner: the dead fall in behind it.
        { id: 'muster', kind: 'summon', range: [0, 200], windup: 1.6, active: 0.6, recover: 1.2, cooldown: 16, weight: 2, damage: 0, count: 3, pose: 1, anim: 'muster' },
        // Second phase: a harder, faster charge.
        { id: 'onslaught', kind: 'charge', range: [16, 180], windup: 1.0, active: 2.6, recover: 1.6, cooldown: 7, weight: 3, damage: 52, speed: 26, radius: 3.4, phase: 1, anim: 'gallop' },
      ],
    },
  ],
};
