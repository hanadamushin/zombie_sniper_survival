// B4: a boss that dazzles (Ishikawa's gold-leaf giant, data/bosses/kinpaku.ts `glare`): while the
// attack its shape names as `glare` is active, whoever looks at it from in front — within the
// attack's `reach` and `arc`, with nothing between their eye and the shining part — sees nothing but
// light for a moment. Only the view is dazzled (render/tactical/bosses/index.ts draws it over the
// whole screen, over the scope); the sim is not changed by it.

import type { GameState } from '../../../core/types.ts';
import { BOSSES } from '../../../data/bosses/index.ts';
import { mapOf } from '../../../sim/tactical/area.ts';
import { partWorld } from '../../../sim/tactical/boss.ts';
import { sightBlocked, type Vec3 } from '../../../sim/tactical/collision.ts';

/**
 * How much the light of a dazzling boss fills the view from `eye` now (0 nothing .. 1 white).
 * `anims`: the shape's glare animation by shape name (SHAPES[shape].glare).
 */
export function glareAt(state: GameState, eye: Readonly<Vec3>, anims: Readonly<Record<string, string | undefined>>): number {
  const bodies = state.mode === 'tactical' ? state.tactical?.bosses : undefined;
  if (!bodies || bodies.length === 0) return 0;
  let best = 0;
  for (const b of bodies) {
    if (b.state !== 'active' || b.attack < 0) continue;
    const bd = BOSSES[b.boss]?.bodies[b.body];
    const atk = bd?.attacks[b.attack];
    if (!bd || !atk || !anims[bd.shape] || atk.anim !== anims[bd.shape]) continue;
    const src = (atk.from ? partWorld(b, atk.from) : null) ?? partWorld(b, bd.parts.find((p) => p.weak)?.id ?? bd.parts[0]!.id);
    if (!src) continue;
    const dx = eye[0] - src[0];
    const dz = eye[2] - src[2];
    const d = Math.hypot(dx, dz);
    if (d > (atk.reach ?? 100) * bd.scale) continue;
    const fx = -Math.sin(b.yaw);
    const fz = -Math.cos(b.yaw);
    const off = d > 1e-3 ? Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / d))) : 0;
    const arc = atk.arc ?? 0.5;
    if (off > arc) continue;
    const map = mapOf(state);
    if (map && sightBlocked(map, src, eye)) continue;
    // A flash that comes at once and fades over the last part of the blow; brightest straight ahead.
    const k = Math.min(1, b.t / Math.max(0.05, atk.active));
    const time = Math.min(1, k / 0.08) * (k > 0.55 ? Math.max(0, 1 - (k - 0.55) / 0.45) : 1);
    best = Math.max(best, time * (1 - 0.4 * (off / arc)));
  }
  return best;
}
