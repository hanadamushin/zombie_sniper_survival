// V1: the Self-Defense Force jeep — travel by car on the strategic map, the fuel it burns, its seats,
// and the people rescued far from the base who have to be driven home. Spec: docs/02_systems_spec.md
// §2.6 (travel by jeep) and §4.10 (rescue).

export const JEEP = {
  /** Seats, the driver (the player) included: players, companions (C1) and rescued people share them. */
  seats: 6,
  /**
   * Game minutes for one land cell (walking: BALANCE.world.travel.minutesPerCell 180; fast travel
   * between stations: 60). Diagonals and mountains cost more by the walking factors; a sea crossing
   * takes what fast travel takes (the jeep goes on the ferry / through the tunnel).
   */
  minutesPerCell: 30,
  /** Fuel for one land cell (times the same diagonal / mountain factors). Sea crossings burn none. */
  fuelPerCell: 1,
  /** Fuel the jeep takes along from the stores when it leaves the base (it is filled up to this). */
  tank: 20,
  /** Fuel in the jeep of a new game (and of a game saved before there was a jeep). */
  startFuel: 10,
  /**
   * While the jeep stands in another cell, each player at the base keeps a can of this much fuel in
   * the pack (filled from the stores): walked out to the jeep, it is what gets a jeep home that ran dry.
   */
  can: 10,
  /** Rescued people who could not get a seat wait this many days where they were left, then go back into hiding. */
  waitDays: 4,
  /** People under the player's protection at one time (walking with them or waiting somewhere). */
  maxRescued: 8,
  /** They join the player again when the player comes this close (m). */
  rejoin: 8,
  /** Reach of E at the jeep (m from its body). */
  reach: 2.2,
  /** Body: width, length, the height of the bonnet and of the canvas top (m). Axis-aligned collision boxes. */
  size: { w: 1.8, l: 3.9, hood: 1.05, top: 1.85 },
  /** At the base: this far from the headquarters' west wall (m), level with its middle. */
  homeGap: 2.6,
  /** After a drive: this far to the right of the road where the party gets out (m), a little ahead of them. */
  arriveSide: 4.5,
  arriveAhead: 2,
  /** The HUD says where the jeep is (bearing, distance) when it is farther than this (m). */
  hintDist: 30,
} as const;
