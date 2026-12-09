// V2: cars, trucks and buses left standing in the towns, and the traffic signals of the main
// crossings — scenery only (nobody drives them). Placed by gen/vehicles.ts, drawn by
// render/tactical/vehicles.ts. Spec: docs/02_systems_spec.md §3.13.
//
// Districts are those of the building mix (data/placement.ts: rural, suburb, dense, mid, core; a
// random area takes its land's), so the countryside has light trucks and the city cars and buses.

import type { District } from './placement.ts';

export const VEHICLE_KINDS = ['keiTruck', 'kei', 'sedan', 'minivan', 'truck', 'bus'] as const;
export type VehicleKind = (typeof VEHICLE_KINDS)[number];

type Mix = Record<VehicleKind, number>;

export const VEHICLES = {
  /**
   * Body of each kind (m): length, width, height of the roof (the collision box). Kei: 3.4 × 1.48;
   * a sedan 4.7 × 1.78; a minivan 4.7 × 1.75 × 1.85; a 2 t van-body truck 6.0 × 1.9 × 3.0; a route bus
   * 10.5 × 2.5 × 3.1.
   */
  size: {
    keiTruck: { l: 3.4, w: 1.48, h: 1.8 },
    kei: { l: 3.4, w: 1.48, h: 1.7 },
    sedan: { l: 4.7, w: 1.78, h: 1.45 },
    minivan: { l: 4.7, w: 1.75, h: 1.85 },
    truck: { l: 6.0, w: 1.9, h: 3.0 },
    bus: { l: 10.5, w: 2.5, h: 3.1 },
  } satisfies Record<VehicleKind, { l: number; w: number; h: number }>,

  /** Relative weights of the kinds by district, on a motorway (the jam), in a car park, at a house. */
  mix: {
    rural: { keiTruck: 45, kei: 28, sedan: 9, minivan: 10, truck: 7, bus: 1 },
    suburb: { keiTruck: 10, kei: 30, sedan: 24, minivan: 25, truck: 8, bus: 3 },
    dense: { keiTruck: 7, kei: 26, sedan: 30, minivan: 22, truck: 10, bus: 5 },
    mid: { keiTruck: 4, kei: 18, sedan: 38, minivan: 20, truck: 12, bus: 8 },
    core: { keiTruck: 2, kei: 12, sedan: 42, minivan: 18, truck: 14, bus: 12 },
    industry: { keiTruck: 15, kei: 15, sedan: 15, minivan: 10, truck: 45, bus: 0 },
    motorway: { keiTruck: 3, kei: 10, sedan: 34, minivan: 24, truck: 22, bus: 7 },
    /** Car parks and the yard of a house: no buses, few trucks. */
    parking: { keiTruck: 6, kei: 32, sedan: 32, minivan: 26, truck: 4, bus: 0 },
    house: { keiTruck: 22, kei: 40, sedan: 14, minivan: 22, truck: 2, bus: 0 },
    farm: { keiTruck: 62, kei: 26, sedan: 4, minivan: 6, truck: 2, bus: 0 },
  } satisfies Record<District | 'motorway' | 'parking' | 'house' | 'farm', Mix>,

  /** Most vehicles in one area, by the cell's land (what the triangle budget and the collision can carry). */
  cap: { urban: 240, suburb: 170, rural: 70, forest: 16, mountain: 12 },

  /** Parked by the kerb: vehicles per 100 m of road, by district (before the cap). */
  kerb: { rural: 0.35, suburb: 1.1, dense: 1.6, mid: 2.2, core: 2.6, industry: 1.2 } satisfies Record<District, number>,
  /** Candidate spacing along a road (m) and the gap left to the road's edge (m). */
  kerbStep: 11,
  kerbGap: [0.2, 0.55] as [number, number],
  /** A kerb car leaves at least this much of the road open beside it (m): zombies and people walk past. */
  roadLeft: 3.2,
  /** Each stretch of this length parks on one side only (m), so the road is never narrowed from both sides. */
  sideStretch: 70,
  /** Share of kerb cars that stopped askew (an accident, a driver who ran): yaw off by up to `askew` rad. */
  crashed: 0.18,
  askew: 0.42,

  /** Car parks: bay width and depth, aisle (m); share of bays taken by district. */
  bay: { w: 2.75, d: 5.2, aisle: 6.5, inset: 1.2 },
  bayFill: { rural: 0.22, suburb: 0.3, dense: 0.34, mid: 0.4, core: 0.45, industry: 0.3 } satisfies Record<District, number>,
  /** Most cars in one car park. */
  lotMax: 28,

  /** Houses with a car in the yard beside them, by district (farmhouses: `farm`). */
  houseCar: { rural: 0.4, suburb: 0.22, dense: 0.08, mid: 0.04, core: 0.02, industry: 0.1 } satisfies Record<District, number>,
  farmCar: 0.55,
  /** A random area's barn has a farm car at this share of farmCar. */
  barnCar: 0.6,
  /** Road-side shops (filling station, drive-in convenience store, family restaurant...): cars in front of them. */
  shopCars: [1, 3] as [number, number],
  /** A car in front of a shop may reach this far (m) into the street's edge, when roadLeft of it stays open. */
  shopIntrude: 1,
  /** Of the cap, the most for the motorway jam, the car parks, and the shops and houses (the kerbs take the rest). */
  share: { jam: 0.25, parking: 0.4, buildings: 0.3 },
  /** A kerb car facing the wrong way for left-hand traffic. */
  wrongWay: 0.12,
  shops: ['shop.gas_station', 'shop.konbini_road', 'shop.famires', 'shop.fastfood', 'shop.ramen', 'shop.kaitenzushi', 'shop.konbini', 'public.machi_koba', 'office.soko'],

  /** Motorway (real data): stretches of a traffic jam on one carriageway. */
  jam: { stretches: [1, 3] as [number, number], length: [50, 140] as [number, number], gap: [1.2, 4.5] as [number, number], lanes: 2, laneW: 3.5, skip: 0.2, minPiece: 30 },

  /** Clearances (m) from: an enterable building's envelope (its doors: the doors check walks from 2 m out), another building, door steps, anything else. */
  clear: { enterable: 3.3, building: 2.2, stair: 2, solid: 0.8, tree: 0.35, edge: 24, home: 24 },
  /** Steepest ground a vehicle stands on: the most the ground under it may rise (m). */
  slope: 0.9,

  /** Of the vehicles drawn: a door left open, and how dirty / faded the paint is (0..1). */
  doorOpen: 0.3,
  grime: [0.05, 0.6] as [number, number],

  /** Body colours (Japanese cars: white, silver, black, navy, dark red, grey, beige...), per kind. */
  paint: {
    keiTruck: [0xe8e8e4, 0xe8e8e4, 0xd6d8d4, 0x9da4a8, 0x2d4a78],
    kei: [0xe8e8e4, 0xb8bcc0, 0x22252a, 0x8a2a2a, 0xd8c8a0, 0x6c8aa0, 0x5a6a4a],
    sedan: [0xe8e8e4, 0xb8bcc0, 0x1c1e22, 0x24304a, 0x6a6e72, 0x7a2228, 0xe8e8e4],
    minivan: [0xe8e8e4, 0xb8bcc0, 0x1c1e22, 0x24304a, 0x6a6e72, 0x8a8070],
    truck: [0xe8e8e4, 0xe8e8e4, 0x4a6a8a, 0x2c4a3a, 0x9a3a2a],
    bus: [0xe4e2d8, 0xd8e0e0, 0xe8e0c8],
  } satisfies Record<VehicleKind, number[]>,
} as const;

/** Traffic signals (V2): poles at the main crossings. They never light. */
export const SIGNALS = {
  /** Chance of signals at a crossing, by the roads that cross (real data: national, prefectural and wide roads; the town's wide streets). */
  chance: { major: 0.85, majorStreet: 0.35, core: 0.45, mid: 0.2, random: 0.7 },
  /** Out in the countryside (town grade 1, a rural district) the main-road chances are this much lower. */
  ruralFactor: 0.4,
  /** Real line kinds that count as main roads (gen/real/format.ts LINE: national 1, prefectural 2, wide 3). */
  majorLines: [1, 2, 3],
  /** Most signalled crossings in one area; crossings closer than `merge` are one (m). */
  max: 36,
  merge: 18,
  /** Two roads count as crossing when their directions differ by more than this (rad). */
  minAngle: 0.6,
  /** The pole stands this far outside the edges of both roads (m); its height, the arm's length cap. */
  corner: 1.1,
  height: 5.2,
  arm: 4.6,
  pole: 0.24,
  /** Of the four corners, the poles kept: the two of a diagonal always, the other two by this chance. */
  allCorners: 0.5,
  /** A pole keeps this far (m) from an enterable building, a plain building, steps, other solids, a road's edge and a trunk. */
  clear: { enterable: 2.2, building: 1.5, stair: 1.5, solid: 0.6, road: 0.3, tree: 0.4 },
  /** Zebra crossings on each road arm: their depth and the distance outside the crossing road's edge (m). */
  zebra: { depth: 3.5, from: 1.4, stripe: 0.75 },
} as const;
