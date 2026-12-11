// B3: where a boss's den could go (docs/bosses_guide.md §2.5, §6.5). For a boss (or a prefecture
// with no boss yet), builds its capital's operation area the way the game does and compares den
// shifts on a grid round the government office:
//   node tools/boss-dens.ts <boss id | prefecture number> [--step 50] [--span 250]
// For each shift: where the den lands, its height and the relief round it (10 / 25 m), trees within
// 30 m, solids over it, the nearest shrine / temple, how much of the territory is in the area, and
// in how many of 72 directions a standing player 150 m / 200 m off sees the den (no building or
// ground between, no more than one tree crown). The best rows are printed first.

import { emptyInputFrame } from '../src/core/types.ts';
import { BOSS_LAIRS, BOSSES, type BossDef } from '../src/data/bosses/index.ts';
import { POI } from '../src/gen/real/format.ts';
import type { TacticalMap } from '../src/gen/index.ts';
import { createSim } from '../src/sim/index.ts';
import { mapOf } from '../src/sim/tactical/area.ts';
import { denOf } from '../src/sim/tactical/boss.ts';
import { heightAt, sightBlocked, supportAt, type Vec3 } from '../src/sim/tactical/collision.ts';
import { beginAt } from '../src/sim/world/start.ts';
import { gameState, loadGrid, loadRealIndexes, provideAround } from './real/lib/game.ts';
import { BALANCE } from '../src/data/balance.ts';
import { writeFileSync } from 'node:fs';
import { renderTacticalMap, type Rgb } from './tactical-preview.ts';

const args = process.argv.slice(2);
const opt = (name: string, def: number): number => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : def;
};
const which = args[0];
if (!which) {
  console.error('usage: node tools/boss-dens.ts <boss id | prefecture> [--step 50] [--span 250]');
  process.exit(1);
}
const step = opt('step', 50);
const span = opt('span', 250);
/** --png <file>: the area from above, the office (white), the best dens (yellow: the first; orange: the next four) and the territory of the first. */
const pngAt = args.indexOf('--png');
const png = pngAt >= 0 ? args[pngAt + 1] : undefined;
/** --show x,z: also ring this den (magenta) and its territory. */
const showAt = args.indexOf('--show');
const show = showAt >= 0 ? args[showAt + 1]!.split(',').map(Number) : undefined;

const known = BOSSES[which];
const pref = known ? known.pref : Number(which);
const base: BossDef = known ?? { ...Object.values(BOSSES)[0]!, id: `pref${pref}`, pref, denShift: undefined };
const lair = BOSS_LAIRS[pref];
if (!lair) throw new Error(`no lair for ${which}`);

const grid = loadGrid();
loadRealIndexes(grid);
const state = gameState(grid, 12, null);
// The games begin in Kagoshima (25912); for Kagoshima's own boss, next door (its area is not the home base).
beginAt(state, grid, lair.cell === 25912 ? 25911 : 25912);
const sim = createSim({ grid });
sim.tick(state, BALANCE.time.fixedStep, emptyInputFrame());
provideAround(grid, lair.cell);
state.player.cell = lair.cell;
state.tactical = null;
sim.tick(state, BALANCE.time.fixedStep, emptyInputFrame());
const map = mapOf(state)!;

function crowns(m: TacticalMap, a: Vec3, b: Vec3): number {
  let n = 0;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const len2 = dx * dx + dy * dy + dz * dz;
  const t = m.trees;
  const minX = Math.min(a[0], b[0]) - 12;
  const maxX = Math.max(a[0], b[0]) + 12;
  const minZ = Math.min(a[2], b[2]) - 12;
  const maxZ = Math.max(a[2], b[2]) + 12;
  for (let i = 0; i < t.n; i++) {
    const x = t.x[i]!;
    const z = t.z[i]!;
    if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
    const cy = t.y[i]! + t.h[i]! * 0.65;
    const r = Math.max(1, t.r[i]!);
    const k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (cy - a[1]) * dy + (z - a[2]) * dz) / len2));
    const d = Math.hypot(a[0] + dx * k - x, a[1] + dy * k - cy, a[2] + dz * k - z);
    if (d < r) n++;
  }
  return n;
}

function views(den: [number, number], d: number): number {
  const h = heightAt(map, den[0], den[1]) + 3;
  let ok = 0;
  for (let k = 0; k < 72; k++) {
    const a = (k / 72) * Math.PI * 2;
    const x = den[0] + Math.cos(a) * d;
    const z = den[1] + Math.sin(a) * d;
    if (x < 4 || z < 4 || x > map.size - 4 || z > map.size - 4) continue;
    const ti = Math.floor(z / map.tile) * map.tiles + Math.floor(x / map.tile);
    if (!map.walk[ti] || supportAt(map, x, z, Infinity) - heightAt(map, x, z) > 0.5) continue;
    const eye: Vec3 = [x, heightAt(map, x, z) + 1.6, z];
    const at: Vec3 = [den[0], h, den[1]];
    if (sightBlocked(map, eye, at)) continue;
    if (crowns(map, eye, at) >= 2) continue;
    ok++;
  }
  return ok;
}

interface Row {
  shift: [number, number];
  den: [number, number];
  h: number;
  relief: number;
  trees: number;
  roofed: number;
  byBuilding: boolean;
  holy: number;
  holyName: string;
  inside: number;
  v150: number;
  v200: number;
}
const rows: Row[] = [];
let n = 0;
for (let sz = -span; sz <= span; sz += step) {
  for (let sx = -span; sx <= span; sx += step) {
    const def: BossDef = { ...base, id: `${base.id}-scan${n++}`, denShift: [sx, sz] };
    const den = denOf(map, def);
    if (rows.some((r) => r.den[0] === den[0] && r.den[1] === den[1])) continue;
    const h0 = heightAt(map, den[0], den[1]);
    let relief = 0;
    for (let a = 0; a < 16; a++) for (const r of [10, 25]) relief = Math.max(relief, Math.abs(heightAt(map, den[0] + Math.cos(a) * r, den[1] + Math.sin(a) * r) - h0));
    let trees = 0;
    for (let i = 0; i < map.trees.n; i++) if (Math.hypot(map.trees.x[i]! - den[0], map.trees.z[i]! - den[1]) < 30) trees++;
    let roofed = 0;
    for (let dz = -14; dz <= 14; dz += 2) for (let dx = -14; dx <= 14; dx += 2) if (supportAt(map, den[0] + dx, den[1] + dz, Infinity) - heightAt(map, den[0] + dx, den[1] + dz) > 1.5) roofed++;
    const byBuilding = map.buildings.some((b) => den[0] > b.x0 - 8 && den[0] < b.x1 + 8 && den[1] > b.z0 - 8 && den[1] < b.z1 + 8);
    let holy = Infinity;
    let holyName = '';
    for (const poi of map.pois ?? []) {
      if (poi.kind !== POI.shrine && poi.kind !== POI.temple) continue;
      const d = Math.hypot(poi.x - den[0], poi.z - den[1]);
      if (d < holy) {
        holy = d;
        holyName = poi.name;
      }
    }
    let inside = 0;
    for (let k = 0; k < 36; k++) {
      const x = den[0] + Math.cos((k / 36) * Math.PI * 2) * base.radius * 0.7;
      const z = den[1] + Math.sin((k / 36) * Math.PI * 2) * base.radius * 0.7;
      if (x >= 0 && z >= 0 && x <= map.size && z <= map.size) inside++;
    }
    rows.push({ shift: [sx, sz], den, h: h0, relief, trees, roofed, byBuilding, holy, holyName, inside, v150: views(den, 150), v200: views(den, 200) });
  }
}

const fine = (r: Row): boolean => !r.byBuilding && r.roofed <= 15 && r.relief < 6 && r.trees <= 5 && r.holy > 80 && r.inside >= 20;
rows.sort((a, b) => Number(fine(b)) - Number(fine(a)) || b.v150 + b.v200 - (a.v150 + a.v200));
console.log(`${which}: cell ${lair.cell}, office (${lair.x}, ${lair.z}); ${rows.length} dens`);
console.log('ok  shift        den           h     relief trees roof bldg holy(m)          in  v150 v200');
for (const r of rows) {
  console.log(
    `${fine(r) ? 'ok ' : '-- '} ${`[${r.shift.join(',')}]`.padEnd(12)} ${`(${r.den.map((v) => v.toFixed(0)).join(',')})`.padEnd(13)} ${r.h.toFixed(1).padStart(5)} ${r.relief.toFixed(1).padStart(6)} ${String(r.trees).padStart(5)} ${String(r.roofed).padStart(4)} ${r.byBuilding ? 'yes ' : 'no  '} ${(Number.isFinite(r.holy) ? r.holy.toFixed(0) : '-').padStart(4)} ${r.holyName.slice(0, 10).padEnd(12)} ${String(r.inside).padStart(3)} ${String(r.v150).padStart(5)} ${String(r.v200).padStart(4)}`,
  );
}

if (png) {
  const rings: { x: number; z: number; r: number; c: Rgb }[] = [{ x: lair.x, z: lair.z, r: 6, c: [255, 255, 255] }];
  const best = rows.filter(fine).slice(0, 5);
  best.forEach((r, i) => rings.push({ x: r.den[0], z: r.den[1], r: i === 0 ? 8 : 5, c: i === 0 ? [255, 255, 0] : [255, 150, 0] }));
  if (best[0]) rings.push({ x: best[0].den[0], z: best[0].den[1], r: base.radius, c: [255, 255, 0] });
  if (show) rings.push({ x: show[0]!, z: show[1]!, r: 8, c: [255, 0, 255] }, { x: show[0]!, z: show[1]!, r: base.radius, c: [255, 0, 255] });
  for (const poi of map.pois ?? []) if (poi.kind === POI.shrine || poi.kind === POI.temple) rings.push({ x: poi.x, z: poi.z, r: 4, c: [255, 0, 0] });
  writeFileSync(png, renderTacticalMap(map, rings));
  console.log(`wrote ${png}`);
}
