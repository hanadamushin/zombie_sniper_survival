// 09b: the sills of the outside doors of every enterable building in every real area of Japan (all
// cells, generated as the game does with seed 12), in parallel worker threads:
//   node tools/real/doors.ts [--cells id,id] [--workers n] [--list n] [--before] [--bad file]
//                            [--player [--defs house.,apartment.] [--player-out file.json]]
// (--home, P2: the areas as generated for a base there: its clearing, the ground blended into it, the belt of trees.)
// (--before: without the door steps of gen/doorsteps.ts, what the areas were like before 09b.)
// (--player, P1: also walk every door in with the player's own movement — updatePlayer, forward held —
//  from the foot, from 2 m out and at 45 degrees, and the walker / runner / brute zombies from 2 m out.
//  About 25 minutes for the whole country; --defs keeps to building types starting with these.)
// For every usable way in from outside (a door or an open front; ladders and bridges left out):
//   sill   the door's floor minus the ground a walker stands on just outside it (the terrain, or the
//          top of the door steps when the placement has them)
//   climb  the highest single step on the walk from the ground outside to the floor inside, taken with
//          the game's own collision (supportAt / pushOut, the walkers' radius and step-up)
// Prints the counts over 0.5 m (the walkers' step-up), their share and the largest, per building type.
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { TACTICAL } from '../../src/data/tactical.ts';
import { buildingDef, detailOf, type BuildingDetail } from '../../src/gen/buildings/index.ts';
import { setDoorSteps } from '../../src/gen/doorsteps.ts';
import type { TacticalMap } from '../../src/gen/index.ts';
import { heightAt, pushOut, supportAt, waterDepthAt } from '../../src/sim/tactical/collision.ts';
import { updatePlayer } from '../../src/sim/tactical/player.ts';
import { emptyInputFrame, type PlayerState } from '../../src/core/types.ts';
import { BALANCE } from '../../src/data/balance.ts';
import { mapFor } from './check.ts';
import { loadGrid, loadRealIndexes } from './lib/game.ts';

/** P2 (--home): walk the areas as a base's own area. */
let asHome = false;

export interface DoorCheck {
  enter: number;
  def: string;
  link: number;
  /** World position of the door's outside point. */
  x: number;
  z: number;
  /** Floor minus the support just outside the door (m; negative: the ground is above the floor). */
  sill: number;
  /** Highest single rise on the walk in (m); Infinity when the walker is stopped by something. */
  climb: number;
  /** The walker arrived inside at floor height. */
  ok: boolean;
  /** What stopped the walk. */
  by?: 'own' | 'other' | 'tree';
  /**
   * P1 (--player): the walk with the player's own movement from the foot of the way in, from 2 m
   * further out, and from 2 m out at 45 degrees to each side (null: that start is inside something).
   */
  player?: (boolean | null)[];
  /** Where the first failed player walk got stuck, and the waypoint it was heading for. */
  stuck?: [number, number, number, number, number];
  /** Has door steps (09b). */
  steps?: boolean;
  /** P1 (--player): zombies (walker, runner, brute radius) walking in from 2 m out (or the foot). */
  zombies?: boolean[];
}

const STEP = TACTICAL.player.stepUp;
/** Doors that cannot be walked into for a reason other than a step (found by the count of all areas, 09b). */
const KNOWN = [
  { cell: 20765, def: 'house.hiraya', why: 'a 3.1 m drop into a walled yard of 2.4 x 3.3 m: no flight fits (the house has two other doors with steps)' },
  { cell: 15145, def: 'public.fire', why: 'the walk arrives, but the ground of the ungraded band at the area edge rises through the floor behind the door' },
];
const RADIUS = 0.32;

/** Walk a polyline with the game's collision; returns the highest single rise, or Infinity when stopped. */
export function walkIn(map: TacticalMap, pts: readonly (readonly [number, number, number])[], floor: number): { climb: number; y: number; by?: 'own' | 'other' | 'tree'; at?: [number, number] } {
  let x = pts[0]![0];
  let z = pts[0]![2];
  let y = supportAt(map, x, z, heightAt(map, x, z), STEP);
  let climb = 0;
  const xz: [number, number] = [x, z];
  // A start within a walker's radius of a fence or a wall: from where the walker can stand.
  pushOut(map, xz, RADIUS, y, 1.7, STEP);
  if (Math.hypot(xz[0] - x, xz[1] - z) < 0.5) {
    x = xz[0];
    z = xz[1];
    y = supportAt(map, x, z, y, STEP);
  }
  for (let i = 1; i < pts.length; i++) {
    const [tx, , tz] = pts[i]!;
    // P1: the walker goes on from where it was pushed to (before P1 it went on from where it meant to
    // be, so a push of a few centimetres a step — a step too high just inside its radius — was not seen).
    let stuck = 0;
    for (let guard = 0; guard < 4000; guard++) {
      const len = Math.hypot(tx - x, tz - z);
      if (len < 0.03) break;
      const ux = (tx - x) / len;
      const uz = (tz - z) / len;
      const h = Math.min(0.05, len);
      const nx = x + ux * h;
      const nz = z + uz * h;
      // What is in front, up to the floor the walk leads to (to report the rise when it is too high).
      const need = supportAt(map, nx, nz, floor + 0.01, 0) - y;
      xz[0] = nx;
      xz[1] = nz;
      pushOut(map, xz, RADIUS, y, 1.7, STEP);
      const ahead = (xz[0] - x) * ux + (xz[1] - z) * uz;
      if (ahead < h * 0.2) {
        // A waypoint the walker's radius does not let it reach (the foot of steps by a yard wall): close
        // enough, on to the next one (as playerIn does).
        if (len < 0.6 && i < pts.length - 1) break;
        if (++stuck < 20) {
          x = xz[0];
          z = xz[1];
          continue;
        }
        // Stopped: by a rise over the step-up (report it), or by a wall (Infinity).
        if (need > STEP) return { climb: Math.max(climb, need), y };
        // What stands there: something of the map (a neighbour, a prop, a rock), a tree, or the building's own boxes.
        const other = map.solids.some((s) => s.enter === undefined && nx > s.x0 - RADIUS && nx < s.x1 + RADIUS && nz > s.z0 - RADIUS && nz < s.z1 + RADIUS && s.y1 > y + STEP && s.y0 < y + 1.7);
        let tree = false;
        for (let i = 0; i < map.trees.n; i++) if (Math.hypot(map.trees.x[i]! - nx, map.trees.z[i]! - nz) < RADIUS + 0.6) tree = true;
        return { climb: Infinity, y, by: other ? 'other' : tree ? 'tree' : 'own', at: [x, z] };
      }
      stuck = 0;
      x = xz[0];
      z = xz[1];
      const s = supportAt(map, x, z, y, STEP);
      if (s > y) climb = Math.max(climb, s - y);
      y = s;
    }
  }
  return { climb, y };
}

/** Where a walk with the player's own movement ended. */
export interface PlayerWalk {
  ok: boolean;
  /** Where it got stuck (feet), and which waypoint it was heading for. */
  at: [number, number, number];
  target: number;
}

const DT = BALANCE.time.fixedStep;
const input = emptyInputFrame();

/**
 * P1: walk into a door the way a player does: updatePlayer (the player's radius, step-up, push-out,
 * slope and fall) with "forward" held, turning towards each waypoint in turn (the foot of the steps,
 * the landing, the sill, the room). `from` is where the walk starts (on the ground in front).
 */
export function playerIn(map: TacticalMap, from: readonly [number, number], pts: readonly (readonly [number, number, number])[], speedMul = 1): PlayerWalk {
  const y0 = supportAt(map, from[0], from[1], heightAt(map, from[0], from[1]) + 0.05, 0.05);
  const pl = {
    pos: [from[0], y0, from[1]], vel: [0, 0, 0], yaw: 0, pitch: 0, stance: 'stand', eye: 1.7, stamina: 100, winded: false,
  } as unknown as PlayerState;
  input.moveZ = 1;
  let i = 0;
  let still = 0;
  let lastX = from[0];
  let lastZ = from[1];
  const last = pts.length - 1;
  for (let t = 0; t < 40; t += DT) {
    const p = pl.pos;
    const tg = pts[i]!;
    const dx = tg[0] - p[0];
    const dz = tg[2] - p[2];
    const d = Math.hypot(dx, dz);
    if (d < (i === last ? 0.2 : 0.3)) {
      if (i === last) return { ok: Math.abs(p[1] - tg[1]) < 0.3, at: [p[0], p[1], p[2]], target: i };
      i++;
      continue;
    }
    pl.yaw = Math.atan2(-dx, -dz);
    updatePlayer(pl, map, input, DT, 1, speedMul);
    // Stuck: hardly moved in 1.5 s. Held up close to a waypoint on the way (one by a wall, which the
    // player's radius does not let it reach): on to the next one, as a player heads for the door.
    if (Math.hypot(p[0] - lastX, p[2] - lastZ) > 0.15) {
      lastX = p[0];
      lastZ = p[2];
      still = 0;
    } else if ((still += DT) > 0.5 && i < last && d < 1.2) {
      i++;
      still = 0;
    } else if (still > 1.5) return { ok: false, at: [p[0], p[1], p[2]], target: i };
  }
  return { ok: false, at: [pl.pos[0], pl.pos[1], pl.pos[2]], target: i };
}

/**
 * P1: a zombie of radius `radius` walking the same way (sim/tactical/zombies.ts moveToward and settle:
 * straight at the waypoint, pushOut with the zombies' step-up, then follow the support or fall).
 */
export function zombieIn(map: TacticalMap, from: readonly [number, number], pts: readonly (readonly [number, number, number])[], radius: number, height = 1.75): boolean {
  const up = BALANCE.zombie.stepUp;
  const pos: [number, number, number] = [from[0], supportAt(map, from[0], from[1], heightAt(map, from[0], from[1]) + 0.05, 0.05), from[1]];
  let vy = 0;
  let i = 0;
  let still = 0;
  let lastX = pos[0];
  let lastZ = pos[2];
  const xz: [number, number] = [0, 0];
  for (let t = 0; t < 60; t += DT) {
    const tg = pts[i]!;
    const dx = tg[0] - pos[0];
    const dz = tg[2] - pos[2];
    const d = Math.hypot(dx, dz);
    if (d < (i === pts.length - 1 ? 0.2 : TACTICAL.interior.reach)) {
      if (i === pts.length - 1) return Math.abs(pos[1] - tg[1]) < 0.3;
      i++;
      continue;
    }
    const step = Math.min(d, 1.0 * DT);
    xz[0] = pos[0] + (dx / d) * step;
    xz[1] = pos[2] + (dz / d) * step;
    pushOut(map, xz, radius, pos[1], height, up);
    pos[0] = xz[0];
    pos[2] = xz[1];
    const support = supportAt(map, pos[0], pos[2], pos[1], up);
    if (vy === 0 && support >= pos[1] - up) pos[1] = support;
    else {
      vy -= BALANCE.zombie.gravity * DT;
      pos[1] += vy * DT;
      if (pos[1] <= support) {
        pos[1] = support;
        vy = 0;
      }
    }
    if (Math.hypot(pos[0] - lastX, pos[2] - lastZ) > 0.15) {
      lastX = pos[0];
      lastZ = pos[2];
      still = 0;
    } else if ((still += DT) > 0.8 && i < pts.length - 1 && d < 1.2) {
      i++;
      still = 0;
    } else if (still > 2.5) return false;
  }
  return false;
}

/** The outside doors of a placement: its links to the outside (-1), ladders left out. */
export function outsideDoors(map: TacticalMap, enter: number, det: BuildingDetail = detailOf(map.placements[enter]!), player = false): DoorCheck[] {
  const p = det.place;
  const out: DoorCheck[] = [];
  det.links.forEach((l, li) => {
    if ((l.a !== -1 && l.b !== -1) || l.kind === 'ladder') return;
    const pts = l.a === -1 ? l.wpts : [...l.wpts].reverse();
    // The waypoint on the sill and the one before it: the last two (door steps lead up to them).
    const inside = pts[pts.length - 1]!;
    const door = pts[pts.length - 2]!;
    const floor = inside[1];
    if (floor - p.base > 2) return; // a door of an upper floor (an outside gallery)
    const ground = supportAt(map, door[0], door[2], heightAt(map, door[0], door[2]), 0.05);
    // From the ground at the foot of the door steps; without steps from the door's own
    // outside point (it may stand in a fenced yard or an open gallery inside the footprint).
    const a = pts[0]!;
    const b = pts[1]!;
    const d = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
    const back = 0;
    const start: [number, number, number] = [a[0] - ((b[0] - a[0]) / d) * back, 0, a[2] - ((b[2] - a[2]) / d) * back];
    const w = walkIn(map, [start, ...pts], floor);
    const c: DoorCheck = { enter, def: p.def, link: li, x: door[0], z: door[2], sill: floor - ground, climb: w.climb, ok: Number.isFinite(w.climb) && Math.abs(w.y - inside[1]) < 0.3 };
    if (w.by) c.by = w.by;
    if (p.steps?.some((st) => st.link === li)) c.steps = true;
    if (player) {
      // Outwards from the first waypoint, and at 45 degrees to either side.
      const ox = (a[0] - b[0]) / d;
      const oz = (a[2] - b[2]) / d;
      const starts: ([number, number] | null)[] = [[a[0], a[2]]];
      for (const ang of [0, Math.PI / 4, -Math.PI / 4]) {
        const c0 = Math.cos(ang);
        const s0 = Math.sin(ang);
        const sx = a[0] + (ox * c0 - oz * s0) * 2;
        const sz = a[2] + (ox * s0 + oz * c0) * 2;
        // A start the player could not stand on (inside a fence, a wall, the water): left out.
        const q: [number, number] = [sx, sz];
        const sy = supportAt(map, sx, sz, heightAt(map, sx, sz) + 0.05, 0.05);
        pushOut(map, q, TACTICAL.player.radius, sy, 1.8);
        const wet = map.water ? waterDepthAt(map, sx, sz, sy) > 0.5 : false;
        // ...and one with something standing in the straight way to the foot (a parapet, a wall, a mesh
        // fence round a school yard, the side of a flight, a bicycle rack): the player walks round it, by the
        // gate. A probe as wide as the player (less a centimetre) along the line, with the collision's own rule (what is
        // under the step-up is walked over).
        let seen = false;
        const len = Math.hypot(a[0] - sx, a[2] - sz);
        for (let t = 0; t <= len && !seen; t += 0.1) {
          const px = sx + ((a[0] - sx) * t) / len;
          const pz = sz + ((a[2] - sz) * t) / len;
          const probe: [number, number] = [px, pz];
          seen = pushOut(map, probe, TACTICAL.player.radius - 0.01, supportAt(map, px, pz, heightAt(map, px, pz) + 0.05, 0.05), TACTICAL.player.bodyHeight.stand);
        }
        starts.push(Math.hypot(q[0] - sx, q[1] - sz) > 0.01 || wet || seen || sx < 3 || sz < 3 || sx > map.size - 3 || sz > map.size - 3 ? null : q);
      }
      c.player = starts.map((st) => {
        if (!st) return null;
        const r = playerIn(map, st, pts);
        if (!r.ok && !c.stuck) c.stuck = [r.at[0], r.at[1], r.at[2], r.target, starts.indexOf(st)];
        return r.ok;
      });
      const zs = starts[1] ?? starts[0]!;
      c.zombies = [0.32, 0.28, 0.5].map((r) => zombieIn(map, zs, pts, r));
    }
    out.push(c);
  });
  return out;
}

/** Every outside door of a map. */
export function doorsOf(map: TacticalMap, player = false, defs: readonly string[] = []): DoorCheck[] {
  const out: DoorCheck[] = [];
  map.placements.forEach((p, i) => {
    if (p.span || buildingDef(p.def).exteriorOnly) return;
    if (defs.length && !defs.some((d) => p.def.startsWith(d))) return;
    out.push(...outsideDoors(map, i, undefined, player));
  });
  return out;
}

interface CellDoors {
  cell: number;
  buildings: number;
  doors: number;
  /** Placements with door steps, flights, and their boxes. */
  stepped: number;
  flights: number;
  boxes: number;
  /** [def, sill, climb, ok, x, z, by, drop, other] of the doors with a sill or a climb over the step-up, or a
   *  failed walk; `drop`: no steps over a drop of more than a step, `other`: the building has a door walked in by. */
  bad: [string, number, number, boolean, number, number, string, boolean, boolean][];
  /** Sills in 0.1 m bins from -1 to 4 m (51 bins, clamped). */
  hist: number[];
  byDef: Record<string, [number, number]>;
  /** P1 (--player): walks tried and failed per start (foot, 2 m out, 45 degrees left, right), zombies failed (walker, runner, brute), and the failed doors. */
  /** `drop`: a door with no steps over a drop of more than a step (a balcony door over a small walled yard
   *  where no flight fits), and its building has another door the player walked in by (`other`). */
  player?: { tried: number[]; failed: number[]; zombies: number[]; list: { def: string; x: number; z: number; sill: number; steps: boolean; drop: boolean; other: boolean; player: (boolean | null)[]; zombies: boolean[]; stuck?: number[] }[] };
}

function cellDoors(grid: ReturnType<typeof loadGrid>, cell: number, player = false, defs: readonly string[] = []): CellDoors {
  const map = mapFor(grid, cell, asHome);
  const doors = doorsOf(map, player, defs);
  const hist = new Array<number>(51).fill(0);
  const byDef: Record<string, [number, number]> = {};
  const bad: CellDoors['bad'] = [];
  const okBy = new Set<number>();
  for (const d of doors) if (d.ok && d.climb <= STEP + 1e-6) okBy.add(d.enter);
  for (const d of doors) {
    hist[Math.min(50, Math.max(0, Math.round((d.sill + 1) * 10)))]!++;
    const e = (byDef[d.def] ??= [0, 0]);
    e[0]++;
    if (Math.abs(d.sill) > STEP + 1e-6 || d.climb > STEP + 1e-6 || !d.ok) {
      if (Math.abs(d.sill) > STEP + 1e-6) e[1]++;
      bad.push([d.def, d.sill, d.climb, d.ok, d.x, d.z, d.by ?? '', !d.steps && d.sill > STEP + 1e-6, okBy.has(d.enter)]);
    }
  }
  const stepped = map.placements.filter((p) => p.steps).length;
  const flights = map.placements.reduce((a, p) => a + (p.steps?.length ?? 0), 0);
  const boxes = map.solids.filter((s) => s.kind === 'stair' && map.buildings[s.ref]?.enter !== undefined).length;
  const out: CellDoors = { cell, buildings: map.placements.length, doors: doors.length, stepped, flights, boxes, bad, hist, byDef };
  if (player) {
    const pr: NonNullable<CellDoors['player']> = { tried: [0, 0, 0, 0], failed: [0, 0, 0, 0], zombies: [0, 0, 0], list: [] };
    // Buildings the player walked into by some door (from the foot or straight out).
    const inBy = new Set<number>();
    for (const d of doors) if (d.player![0] || d.player![1]) inBy.add(d.enter);
    for (const d of doors) {
      d.player!.forEach((v, k) => {
        if (v === null) return;
        pr.tried[k]!++;
        if (!v) pr.failed[k]!++;
      });
      d.zombies!.forEach((v, k) => {
        if (!v) pr.zombies[k]!++;
      });
      if (d.player!.some((v) => v === false) || !d.zombies![0] || !d.zombies![1]) {
        const drop = !d.steps && d.sill > STEP + 1e-6;
        const e: (typeof pr.list)[number] = { def: d.def, x: d.x, z: d.z, sill: d.sill, steps: !!d.steps, drop, other: inBy.has(d.enter), player: d.player!, zombies: d.zombies! };
        if (d.stuck) e.stuck = d.stuck;
        pr.list.push(e);
      }
    }
    out.player = pr;
  }
  return out;
}

if (!isMainThread && (workerData as { doors?: boolean } | null)?.doors) {
  if (workerData.before) setDoorSteps(false);
  asHome = workerData.home === true;
  const grid = loadGrid();
  loadRealIndexes(grid);
  const out: CellDoors[] = [];
  for (const cell of workerData.cells as number[]) out.push(cellDoors(grid, cell, workerData.player, workerData.defs));
  parentPort!.postMessage(out);
} else if (import.meta.url === `file://${process.argv[1]}`) {
  const grid = loadGrid();
  loadRealIndexes(grid);
  const arg = (name: string): string | undefined => {
    const i = process.argv.indexOf(name);
    return i >= 0 ? process.argv[i + 1] : undefined;
  };
  const cells = arg('--cells')?.split(',').map(Number) ?? grid.landIds.filter((id) => grid.cells[id]?.real?.area);
  const workers = Math.min(cells.length, Number(arg('--workers') ?? Math.max(1, availableParallelism())));
  const list = Number(arg('--list') ?? 15);
  const t0 = performance.now();
  const parts: number[][] = Array.from({ length: workers }, () => []);
  cells.forEach((c, i) => parts[i % workers]!.push(c));
  const rows = (await Promise.all(parts.map((p) => new Promise<CellDoors[]>((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { doors: true, cells: p, before: process.argv.includes('--before'), home: process.argv.includes('--home'), player: process.argv.includes('--player'), defs: arg('--defs')?.split(',') ?? [] } });
    w.once('message', resolve);
    w.once('error', reject);
  })))).flat().sort((a, b) => a.cell - b.cell);

  const doors = rows.reduce((a, r) => a + r.doors, 0);
  const all = rows.flatMap((r) => r.bad.map((b) => ({ cell: r.cell, def: b[0], sill: b[1], climb: b[2], ok: b[3], x: b[4], z: b[5], by: b[6], drop: b[7], other: b[8] })));
  const high = all.filter((b) => b.sill > STEP + 1e-6);
  const low = all.filter((b) => b.sill < -STEP - 1e-6);
  const climb = all.filter((b) => Number.isFinite(b.climb) && b.climb > STEP + 1e-6);
  const stopped = all.filter((b) => !Number.isFinite(b.climb));
  const failed = all.filter((b) => !b.ok);
  const max = (list: number[]): number => list.reduce((a, v) => Math.max(a, v), 0);
  const pct = (n: number): string => `${((100 * n) / Math.max(1, doors)).toFixed(2)}%`;
  console.log(`${rows.length} cells, ${rows.reduce((a, r) => a + r.buildings, 0)} enterable buildings, ${doors} outside doors in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
  console.log(`sill over ${STEP} m (floor above the ground outside): ${high.length} (${pct(high.length)}), largest ${max(high.map((b) => b.sill)).toFixed(2)} m`);
  console.log(`ground over ${STEP} m above the floor:                ${low.length} (${pct(low.length)}), largest ${max(low.map((b) => -b.sill)).toFixed(2)} m`);
  console.log(`walk in: a single rise over ${STEP} m: ${climb.length} (${pct(climb.length)}), largest ${max(climb.map((b) => b.climb)).toFixed(2)} m; stopped by something else: ${stopped.length} (${pct(stopped.length)}); did not arrive: ${failed.length} (${pct(failed.length)})`);
  console.log(`placements with door steps: ${rows.reduce((a, r) => a + r.stepped, 0)}, flights ${rows.reduce((a, r) => a + r.flights, 0)}, step boxes ${rows.reduce((a, r) => a + r.boxes, 0)} (most in a cell: ${max(rows.map((r) => r.boxes))})`);
  console.log(`cells with a sill over ${STEP} m: ${new Set(high.map((b) => b.cell)).size}`);
  const hist = new Array<number>(51).fill(0);
  for (const r of rows) r.hist.forEach((v, i) => (hist[i]! += v));
  const band = (a: number, b: number): number => hist.reduce((s, v, i) => s + (i >= a && i <= b ? v : 0), 0);
  console.log('\n| sill (m) | doors | share |\n|---|---|---|');
  for (const [name, a, b] of [['under -0.5', 0, 4], ['-0.5 to -0.1', 5, 9], ['-0.1 to 0.3', 10, 13], ['0.3 to 0.5', 14, 15], ['0.5 to 1', 16, 20], ['1 to 2', 21, 30], ['over 2', 31, 50]] as const) {
    console.log(`| ${name} | ${band(a, b)} | ${pct(band(a, b))} |`);
  }
  const byDef: Record<string, [number, number]> = {};
  for (const r of rows) for (const [k, v] of Object.entries(r.byDef)) {
    const e = (byDef[k] ??= [0, 0]);
    e[0] += v[0];
    e[1] += v[1];
  }
  console.log('\n| type | doors | sill over the step | share |\n|---|---|---|---|');
  for (const [k, v] of Object.entries(byDef).sort((a, b) => b[1][1] - a[1][1]).slice(0, list)) console.log(`| ${k} | ${v[0]} | ${v[1]} | ${((100 * v[1]) / v[0]).toFixed(1)}% |`);
  console.log('\nworst:');
  for (const b of [...all].sort((p, q) => Math.abs(q.sill) - Math.abs(p.sill)).slice(0, list)) console.log(`  cell ${b.cell} ${b.def} at (${b.x.toFixed(1)}, ${b.z.toFixed(1)}): sill ${b.sill.toFixed(2)} climb ${Number.isFinite(b.climb) ? b.climb.toFixed(2) : 'stopped'} ${b.ok ? '' : 'not in'}`);
  for (const why of ['own', 'other', 'tree']) {
    const list = stopped.filter((b) => b.by === why);
    const defs: Record<string, number> = {};
    for (const b of list) defs[b.def] = (defs[b.def] ?? 0) + 1;
    console.log(`stopped by ${why}: ${list.length}  ${Object.entries(defs).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  }
  if (stopped.length) {
    console.log('\nstopped (sample):');
    for (const b of stopped.slice(0, list)) console.log(`  cell ${b.cell} ${b.def} at (${b.x.toFixed(1)}, ${b.z.toFixed(1)}): sill ${b.sill.toFixed(2)} by ${b.by}`);
  }
  // P1 --player: the same doors walked into with the player's own movement (and the zombies').
  let playerFresh = 0;
  if (process.argv.includes('--player')) {
    const tried = [0, 0, 0, 0];
    const failedP = [0, 0, 0, 0];
    const zf = [0, 0, 0];
    for (const r of rows) {
      r.player!.tried.forEach((v, k) => (tried[k]! += v));
      r.player!.failed.forEach((v, k) => (failedP[k]! += v));
      r.player!.zombies.forEach((v, k) => (zf[k]! += v));
    }
    const plist = rows.flatMap((r) => r.player!.list.map((e) => ({ cell: r.cell, ...e })));
    console.log('\nplayer walks (updatePlayer, forward held, turning to each waypoint):');
    ['from the foot', 'from 2 m out', 'from 2 m out at 45 deg left', 'from 2 m out at 45 deg right'].forEach((name, k) => console.log(`  ${name}: ${failedP[k]} of ${tried[k]} did not get in`));
    console.log(`  zombies from 2 m out: walker ${zf[0]}, runner ${zf[1]}, brute ${zf[2]} of ${doors} did not get in (a brute is 1 m across: most doors are narrower)`);
    const hard = plist.filter((e) => e.player[0] === false || e.player[1] === false || !e.zombies[0] || !e.zombies[1]);
    const known = (e: { cell: number; def: string }): boolean => KNOWN.some((k) => k.cell === e.cell && k.def === e.def);
    // A door with no steps over a drop that is plain to see (no flight fits below it) is not an invisible
    // wall, as long as the building has another door the player walks in by. Anything else is a failure.
    const drops = hard.filter((e) => e.drop && e.other);
    const shut = plist.filter((e) => !e.other);
    playerFresh = new Set([...hard.filter((e) => !(e.drop && e.other)), ...shut].filter((e) => !known(e))).size;
    console.log(`  of those, doors with no steps over a visible drop whose building has another door the player walks in by: ${drops.length} (by type: ${Object.entries(drops.reduce<Record<string, number>>((a, e) => ((a[e.def] = (a[e.def] ?? 0) + 1), a), {})).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${v}`).join(', ')})`);
    console.log(`  buildings with a failed door and no door the player walks in by: ${new Set(shut.map((e) => `${e.cell}:${e.def}`)).size}${shut.length ? `: ${shut.slice(0, 10).map((e) => `${e.cell} ${e.def} (${e.x.toFixed(0)}, ${e.z.toFixed(0)})`).join(', ')}` : ''}`);
    console.log(`  NEW (an invisible wall, or a building nobody walks into): ${playerFresh}`);
    const byDefP: Record<string, number> = {};
    for (const e of hard) byDefP[e.def] = (byDefP[e.def] ?? 0) + 1;
    console.log(`  doors not got into from the foot or straight out (player or walker / runner zombie): ${hard.length} (steps: ${hard.filter((e) => e.steps).length}); by type: ${Object.entries(byDefP).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    for (const e of hard.slice(0, list)) console.log(`  cell ${e.cell} ${e.def} door (${e.x.toFixed(1)}, ${e.z.toFixed(1)}) sill ${e.sill.toFixed(2)}${e.steps ? ' steps' : ''} player ${e.player.map((v) => (v === null ? '-' : v ? 'in' : 'NO')).join('/')} zombies ${e.zombies.map((v) => (v ? 'in' : 'NO')).join('/')}${e.stuck ? ` stuck at (${e.stuck.slice(0, 3).map((v) => v.toFixed(2)).join(', ')}) heading for waypoint ${e.stuck[3]} from start ${e.stuck[4]}` : ''}${known(e) ? ' (known)' : ''}`);
    const side = plist.filter((e) => !hard.includes(e));
    console.log(`  only from 45 degrees: ${side.length}`);
    for (const e of side.slice(0, Math.min(list, 5))) console.log(`  cell ${e.cell} ${e.def} door (${e.x.toFixed(1)}, ${e.z.toFixed(1)}) sill ${e.sill.toFixed(2)}${e.steps ? ' steps' : ''} player ${e.player.map((v) => (v === null ? '-' : v ? 'in' : 'NO')).join('/')}`);
    const out = arg('--player-out');
    if (out) writeFileSync(out, JSON.stringify(plist));
  }
  // --bad: the cells with doors that cannot be walked into, to look at them again (--cells).
  const badFile = arg('--bad');
  if (badFile) writeFileSync(badFile, `${[...new Set([...failed, ...climb].map((b) => b.cell))].join(',')}\n`);
  // The sills are what the ground is like; the walk in is what counts. Two doors are known not to be
  // walked into for other reasons than a step (PROGRESS.md 09b): anything else is a failure.
  // P1: a door with no steps over a drop that is plain to see (a small walled yard where no flight fits) is
  // no invisible wall when its building has another door that is walked in by: counted, not a failure.
  const drops = failed.filter((b) => b.drop && b.other);
  console.log(`\nnot walked into, a door with no steps over a visible drop (the building has another door walked in by): ${drops.length}${drops.length ? ` (by type: ${Object.entries(drops.reduce<Record<string, number>>((a, b) => ((a[b.def] = (a[b.def] ?? 0) + 1), a), {})).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${v}`).join(', ')})` : ''}`);
  const fresh = failed.filter((b) => !KNOWN.some((k) => k.cell === b.cell && k.def === b.def) && !(b.drop && b.other));
  console.log(`\nnot walked into: ${failed.length} (${KNOWN.length} known: ${KNOWN.map((k) => `${k.cell} ${k.def} — ${k.why}`).join('; ')})${fresh.length ? `; NEW: ${fresh.map((b) => `${b.cell} ${b.def} (${b.x.toFixed(0)}, ${b.z.toFixed(0)})`).slice(0, 20).join(', ')}` : ''}`);
  if (!process.argv.includes('--before') && fresh.length + climb.filter((b) => !(b.drop && b.other)).length + playerFresh > 0) process.exitCode = 1;
}
