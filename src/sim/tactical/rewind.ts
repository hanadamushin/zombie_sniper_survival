// MP2: lag compensation for the rounds of other players. A guest draws the zombies
// NET.interpDelayMs plus its one-way delay behind the host; when its round reaches the host, the
// zombies have moved on. The host keeps where every zombie was over the last
// BALANCE.multiplayer.historySteps fixed steps, and such a round is tested against the zombies
// as they stood `bullet.rewind` steps ago — what the shooter saw. Kept outside GameState (a
// cache of the area), rebuilt as the zombies move; only recorded while other players are in.

import type { TacticalState, Zombie } from '../../core/types.ts';
import { BALANCE } from '../../data/balance.ts';

const H = BALANCE.multiplayer.historySteps;
/** Per zombie: H slots of [x, y, z, yaw, step]. */
const W = 5;

interface History {
  byId: Map<number, Float64Array>;
  sweep: number;
}
const histories = new WeakMap<TacticalState, History>();

/** Note where every zombie is at the end of this step (t.step). */
export function recordHistory(t: TacticalState): void {
  let h = histories.get(t);
  if (!h) histories.set(t, (h = { byId: new Map(), sweep: 0 }));
  const step = t.step ?? 0;
  const at = (step % H) * W;
  for (const z of t.zombies) {
    if (z.state === 'down') continue;
    let a = h.byId.get(z.id);
    if (!a) {
      a = new Float64Array(H * W).fill(-1);
      h.byId.set(z.id, a);
    }
    a[at] = z.pos[0];
    a[at + 1] = z.pos[1];
    a[at + 2] = z.pos[2];
    a[at + 3] = z.yaw;
    a[at + 4] = step;
  }
  // Now and then forget the ones that are gone.
  if (++h.sweep >= H * 4) {
    h.sweep = 0;
    const alive = new Set(t.zombies.map((z) => z.id));
    for (const id of h.byId.keys()) if (!alive.has(id)) h.byId.delete(id);
  }
}

/**
 * Run `fn` with zombie `z` put back where it stood `steps` steps ago (when recorded; otherwise
 * where it is). Position and facing are restored afterwards.
 */
export function rewound<T>(t: TacticalState, z: Zombie, steps: number, fn: () => T): T {
  const a = steps > 0 ? histories.get(t)?.byId.get(z.id) : undefined;
  if (!a) return fn();
  const want = (t.step ?? 0) - Math.min(steps, H - 1);
  const at = (((want % H) + H) % H) * W;
  if (a[at + 4] !== want) return fn();
  const x = z.pos[0];
  const y = z.pos[1];
  const zz = z.pos[2];
  const yaw = z.yaw;
  z.pos[0] = a[at]!;
  z.pos[1] = a[at + 1]!;
  z.pos[2] = a[at + 2]!;
  z.yaw = a[at + 3]!;
  try {
    return fn();
  } finally {
    z.pos[0] = x;
    z.pos[1] = y;
    z.pos[2] = zz;
    z.yaw = yaw;
  }
}

/** Metres a zombie may have moved in `steps` steps (widens the search for a rewound round). */
export function rewindSlack(steps: number): number {
  return Math.min(steps, H) * BALANCE.time.fixedStep * 6;
}
