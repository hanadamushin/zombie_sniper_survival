// Trees, tall grass and rocks. Placement follows the ground class, slope and the wooded-patch
// noise of the land; roads, fields, buildings, the home base and vantage points stay clear.

import { chance, fork, rand, randRange, seedRng } from '../core/rng.ts';
import { TACTICAL } from '../data/tactical.ts';
import { REAL_AREA } from '../data/realmap.ts';
import { hAt, homeDist, homeRadii, N, rngOf, SIZE, TILE, tileIndex, type Builder } from './builder.ts';
import { sampleGradient } from './height.ts';
import { fbm, smoothstep } from './noise.ts';
import { GROUND } from './types.ts';

const T = TACTICAL;

function quantile(values: number[], q: number): number {
  const sorted = values.slice().sort((a, c) => a - c);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)))]!;
}

export function heightStats(b: Builder): { min: number; max: number; median: number } {
  const sample: number[] = [];
  for (let iz = 0; iz < N; iz += 4) for (let ix = 0; ix < N; ix += 4) sample.push(b.height[iz * N + ix]!);
  return { min: quantile(sample, 0), max: quantile(sample, 1), median: quantile(sample, 0.5) };
}

export function scatterFlora(b: Builder): void {
  const land = b.params.land;
  const F = T.flora[land];
  const rng = rngOf(b, 'flora');
  let seedW = Math.floor(rand(rng) * 0x7fffffff);
  let seedK = Math.floor(rand(rng) * 0x7fffffff);
  // 07c: inside a world the woods and the mix of conifers continue into the neighbouring cells.
  const world = b.params.world;
  const ox = world ? world.gx * SIZE : 0;
  const oz = world ? world.gy * SIZE : 0;
  if (world) {
    const shared = fork(seedRng(world.seed), 'world.flora');
    seedW = Math.floor(rand(shared) * 0x7fffffff);
    seedK = Math.floor(rand(shared) * 0x7fffffff);
  }
  const stats = heightStats(b);
  const grad: [number, number] = [0, 0];
  const slopeAt = (x: number, z: number): number => {
    sampleGradient(b.height, N, TILE, x, z, grad);
    return Math.hypot(grad[0], grad[1]);
  };
  // R0: a real area says where its woods are (land use); the noise mask is for the random layout.
  const real = b.forestAt;
  const wood = real ?? ((x: number, z: number): number => {
    let m = fbm((x + ox) / 170, (z + oz) / 170, seedW, 3);
    // Rural hills are wooded; their fields lie on the low ground.
    if (land === 'rural') m += Math.min(0.5, Math.max(0, (hAt(b, x, z) - stats.median - 6) / 30));
    return m;
  });
  const probe: number[] = [];
  if (!real) for (let z = 16; z < SIZE; z += 32) for (let x = 16; x < SIZE; x += 32) probe.push(wood(x, z));
  const th = real ? 0.5 : F.wooded > 0 ? quantile(probe, 1 - F.wooded) : Infinity;
  const clearOfVantage = (x: number, z: number): boolean => b.vantages.every((v) => Math.hypot(v.pos[0] - x, v.pos[2] - z) > (v.kind === 'hill' ? T.vantage.hillClear : 13));
  const HR = homeRadii(b.params);
  const homeClear = (x: number, z: number): boolean => !b.params.isHome || homeDist(x, z) > HR.flat + (HR.legacy ? 8 : T.homeGrove.gap);
  // P2: the base's clearing is ringed by trees whatever the land (felled for wood and for room to build).
  const grove = b.params.isHome && !HR.legacy;
  const groveP = (T.homeGrove.treesPerHa / 10000) * 25;
  // Lanes through the belt are kept clear of trees out to where the old clearing ended (07b: the base keeps a few long lines of sight).
  const laneRng = rngOf(b, 'grove');
  const lanes = Array.from({ length: T.homeGrove.lanes }, (_, k) => ((k + rand(laneRng)) / T.homeGrove.lanes) * Math.PI * 2);
  const inLane = (x: number, z: number): boolean => {
    const a = Math.atan2(z - SIZE / 2, x - SIZE / 2);
    return lanes.some((l) => Math.abs(Math.atan2(Math.sin(a - l), Math.cos(a - l))) <= T.homeGrove.laneHalf);
  };
  const inGrove = (x: number, z: number): boolean => {
    const d = homeDist(x, z) - HR.flat - T.homeGrove.gap;
    return d > 0 && d < T.homeGrove.width;
  };
  const treeClear = (x: number, z: number): boolean => homeClear(x, z) && !(grove && homeDist(x, z) <= HR.keep + 8 && inLane(x, z));
  const parks = b.areas.filter((a) => a.kind === 'park');
  const inPark = (x: number, z: number): boolean => parks.some((a) => x > a.x0 + 2 && x < a.x1 - 2 && z > a.z0 + 2 && z < a.z1 - 2);
  const town = land === 'urban' || land === 'suburb';

  // --- trees: one candidate per 5 m cell ---
  const C = 5;
  // R0: in a real area the woods follow the land use (often most of the area), at their own density.
  const perCell = ((real ? REAL_AREA.forestTreesPerHa : F.treesPerHa) / 10000) * C * C;
  for (let cz = 0; cz < SIZE / C; cz++) {
    for (let cx = 0; cx < SIZE / C; cx++) {
      const x = (cx + rand(rng)) * C;
      const z = (cz + rand(rng)) * C;
      const roll = rand(rng);
      if (x < 3 || z < 3 || x > SIZE - 3 || z > SIZE - 3) continue;
      const ti = tileIndex(x, z);
      const g = b.ground[ti]!;
      if (b.occupied[ti] || (g !== GROUND.grass && g !== GROUND.forest && g !== GROUND.park)) continue;
      let p: number;
      const park = inPark(x, z);
      const m = wood(x, z);
      if (park) p = 0.1;
      else if (town && g === GROUND.grass) p = F.street * 0.05;
      else p = perCell * (smoothstep(th, th + 0.1, m) + 0.035);
      if (land === 'mountain') p *= 1 - smoothstep(0.5, 0.78, (hAt(b, x, z) - stats.min) / Math.max(1, stats.max - stats.min));
      if (grove && p < groveP && inGrove(x, z)) p = groveP;
      if (roll >= p) continue;
      if (!treeClear(x, z) || !clearOfVantage(x, z) || slopeAt(x, z) > 1.1) continue;
      const conifer = rand(rng) < F.conifer + 0.25 * fbm((x + ox) / 90, (z + oz) / 90, seedK, 2);
      const size = rand(rng);
      const h = conifer ? 9 + size * 9 : 6 + size * 6.5;
      const r = conifer ? 1.7 + size * 1.4 : 2.4 + size * 2.2;
      // Keep the view from hill tops: nothing nearby may rise above the eyes of someone standing there.
      const top = hAt(b, x, z) + h;
      if (b.vantages.some((v) => v.kind === 'hill' && top > v.pos[1] + 1 && Math.hypot(v.pos[0] - x, v.pos[2] - z) < T.vantage.hillView)) continue;
      b.trees.push(x, z, h, r, conifer ? 0 : 1);
      if (m > th && g === GROUND.grass && !park) b.ground[ti] = GROUND.forest;
    }
  }
  // Forest floor under the wooded patches, even where no trunk landed in the tile.
  if (F.wooded > 0 || real) {
    for (let ty = 0; ty < SIZE / TILE; ty++) {
      for (let tx = 0; tx < SIZE / TILE; tx++) {
        const i = ty * (SIZE / TILE) + tx;
        if (b.ground[i] === GROUND.grass && homeClear((tx + 0.5) * TILE, (ty + 0.5) * TILE) && wood((tx + 0.5) * TILE, (ty + 0.5) * TILE) > th + 0.03) b.ground[i] = GROUND.forest;
      }
    }
  }

  // --- tall grass / shrubs ---
  const G = Math.sqrt(10000 / F.grassPerHa);
  const seedG = Math.floor(rand(rng) * 0x7fffffff);
  for (let cz = 0; cz < SIZE / G; cz++) {
    for (let cx = 0; cx < SIZE / G; cx++) {
      const x = (cx + rand(rng)) * G;
      const z = (cz + rand(rng)) * G;
      const size = rand(rng);
      if (x < 2 || z < 2 || x > SIZE - 2 || z > SIZE - 2) continue;
      const ti = tileIndex(x, z);
      const g = b.ground[ti]!;
      if (b.occupied[ti] || (g !== GROUND.grass && g !== GROUND.forest && g !== GROUND.park)) continue;
      if (fbm(x / 60, z / 60, seedG, 2) < -0.1 || !homeClear(x, z)) continue;
      b.grass.push(x, z, 0.5 + size * 0.9);
    }
  }

  // --- rocks ---
  const rocks = Math.round(F.rocks);
  for (let i = 0, tries = 0; i < rocks && tries < rocks * 12; tries++) {
    const x = randRange(rng, 6, SIZE - 6);
    const z = randRange(rng, 6, SIZE - 6);
    const size = rand(rng);
    const keep = rand(rng);
    const ti = tileIndex(x, z);
    const g = b.ground[ti]!;
    if (b.occupied[ti] || g === GROUND.road || g === GROUND.track || g === GROUND.field || g === GROUND.paved) continue;
    if (!homeClear(x, z) || !clearOfVantage(x, z)) continue;
    const slope = slopeAt(x, z);
    if (keep > 0.25 + slope * 1.3) continue;
    const r = 0.45 + size * size * 2.6;
    b.rocks.push({ x, z, y: hAt(b, x, z), r, h: r * (chance(rng, 0.2) ? 1.5 : randRange(rng, 0.6, 1.1)) });
    i++;
  }
}
