// G1: where the residents of an outpost are seen in its operation area — the figures only; what they
// do is decided in numbers (sim/world/autonomy.ts). By the hour: on watch at the gate and the fence
// (on the tower when there is one), at work in the fields or out hunting by the south gate, building
// by the workshop, around the fire at meals and in the evening, asleep in the shelters at night.
// The scavengers are out searching during their working hours. Pure: drawn by survivors.ts.

import type { GameState, JobId, Outpost, Survivor } from '../../core/types.ts';
import { COLONY } from '../../data/colony.ts';
import type { TacticalMap } from '../../gen/index.ts';
import { isWorkTime } from '../../sim/colony/jobs.ts';
import { ROLE_JOB } from '../../sim/world/autonomy.ts';
import { facilityCount, garrisonOf } from '../../sim/world/garrison.ts';
import { outpostSite } from '../../sim/world/outposts.ts';

export interface ResidentSpot {
  s: Survivor;
  x: number;
  z: number;
  /** Height above the ground (the watchtower's deck). */
  lift: number;
  yaw: number;
  /** Pose (render/tactical/survivors.ts figure): sleep, rest, eat, work, free. */
  kind: string;
  job: JobId;
}

const T = COLONY.schedule;

/** Facing the direction (dx, dz) (the figure looks along local -Z). */
const facing = (dx: number, dz: number): number => Math.atan2(-dx, -dz);

function activity(s: Survivor, minute: number): string {
  if (s.status !== 'ok') return 'rest';
  if (minute < T.wake || minute >= T.sleep) return 'sleep';
  if (isWorkTime(s, minute)) return 'work';
  if ((minute >= T.breakfast && minute < T.workStart) || (minute >= T.lunch && minute < T.lunchEnd) || (minute >= T.dinner && minute < T.dinnerEnd)) return 'eat';
  return 'free';
}

/** Guard posts (m from the compound's middle): the gate, the fences, the corners. */
const POSTS: readonly [number, number][] = [[-2.4, 8], [2.4, 8], [-8.1, -1.5], [8.1, 4.4], [0, -8.2], [-8.1, 6.2], [8.1, -5.6], [-4.5, -8.2], [4.5, -8.2]];

export function residentSpots(state: GameState, o: Outpost, map: TacticalMap): ResidentSpot[] {
  const site = outpostSite(map);
  if (!site) return [];
  const [cx, cz] = site;
  const minute = state.time.minute;
  const out: ResidentSpot[] = [];
  const counter: Record<string, number> = {};
  const next = (key: string): number => (counter[key] = (counter[key] ?? -1) + 1);
  const fields = facilityCount(o, 'field');
  const tower = facilityCount(o, 'watchtower') > 0;
  const huts = facilityCount(o, 'bunk');
  const shelters = Math.min(4, Math.max(o.tier + 1, huts));
  const fire: [number, number] = [cx - 2.4, cz + 4.6];
  for (const s of garrisonOf(state, o)) {
    const role = s.role ?? 'defense';
    const job = ROLE_JOB[role];
    const act = activity(s, minute);
    if (act === 'sleep' || act === 'rest') {
      // In the shelters, six to one; the rest outside along them.
      const k = next('bed');
      const shelter = Math.floor(k / 6) % shelters;
      const slot = k % 6;
      const x = cx - 6.4 + shelter * 4.2 + (slot % 2) * 1.6 + (k >= shelters * 6 ? 0.8 : 0);
      const z = k >= shelters * 6 ? cz - 2.4 : cz - 6.6 + Math.floor(slot / 2) * 1.1;
      out.push({ s, x, z, lift: 0, yaw: Math.PI / 2, kind: act, job });
      continue;
    }
    if (act === 'work') {
      if (role === 'scavenge') continue; // out searching
      if (role === 'defense') {
        const k = next('post');
        if (tower && k === 0) {
          out.push({ s, x: cx + 7.5, z: cz + 7.4, lift: 7.5, yaw: facing(1, 1), kind: 'work', job });
          continue;
        }
        const [px, pz] = POSTS[(tower ? k - 1 : k) % POSTS.length]!;
        out.push({ s, x: cx + px, z: cz + pz, lift: 0, yaw: facing(px, pz), kind: 'work', job });
        continue;
      }
      if (role === 'food') {
        const k = next('food');
        if (k < fields * 2) {
          // Two to a field: west and east of the compound, north row first.
          const f = Math.floor(k / 2);
          const x0 = f % 2 === 0 ? cx - 13.6 : cx + 9.7;
          const z0 = Math.floor(f / 2) === 0 ? cz - 8.4 : cz + 0.4;
          out.push({ s, x: x0 + 1.1 + (k % 2) * 1.6, z: z0 + 2.5 + (k % 2) * 3, lift: 0, yaw: facing(0, 1), kind: 'work', job });
        } else {
          // Hunting and gathering out past the south gate.
          const j = k - fields * 2;
          out.push({ s, x: cx - 6 + (j % 8) * 1.7, z: cz + 11.5 + Math.floor(j / 8) * 1.4, lift: 0, yaw: facing(0, 1), kind: 'work', job: 'scavenging' });
        }
        continue;
      }
      // Builders by the workshop and the crates.
      const k = next('build');
      out.push({ s, x: cx + 2.6 + (k % 3) * 1.2, z: cz - 1.8 + Math.floor(k / 3) * 1.3, lift: 0, yaw: facing(1, 0), kind: 'work', job });
      continue;
    }
    // Meals and free time around the fire: rings of 10, 14, 18.
    const k = next('fire');
    const ring = k < 10 ? 0 : k < 24 ? 1 : 2;
    const inRing = ring === 0 ? k : ring === 1 ? k - 10 : k - 24;
    const size = [10, 14, 18][ring]!;
    const r = 1.8 + ring;
    const ang = (inRing / size) * Math.PI * 2 + ring * 0.3;
    const x = fire[0] + Math.cos(ang) * r;
    const z = fire[1] + Math.sin(ang) * r;
    out.push({ s, x, z, lift: 0, yaw: facing(fire[0] - x, fire[1] - z), kind: act, job });
  }
  return out;
}
