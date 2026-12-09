// B1: the prefecture boss on the tactical HUD.
//   - BossGuide: in the boss's cell and the eight round it, "◯◯の縄張りまで 420m" with the way to it
//     (in the column of guides at the top right, like the way to the ammunition)
//   - BossBars: once it is awake, its name in large letters and a long health bar at the bottom
//     middle (two side by side for Okinawa's pair), under the column of prompts
//   - a short "弱点" mark under the reticle when a round finds a weak point

import type { EventBus } from '../../core/events.ts';
import type { BossBody, GameState, StaticGrid } from '../../core/types.ts';
import { BOSS, BOSS_LAIRS, BOSSES, type BossDef } from '../../data/bosses/index.ts';
import { TACTICAL } from '../../data/tactical.ts';
import { mapOf } from '../../sim/tactical/area.ts';
import { denOf } from '../../sim/tactical/boss.ts';
import { isBeaten } from '../../sim/world/conquest.ts';
import { t, type TextKey } from '../i18n/ja.ts';

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
const fmtDist = (d: number): string => (d < 1000 ? `${Math.max(1, Math.round(d / 10) * 10)}m` : `${(d / 1000).toFixed(1)}km`);

export interface BossGuideInfo {
  boss: BossDef;
  /** Metres to the edge of the territory (0 inside) and to the den. */
  edge: number;
  den: number;
  inside: boolean;
  dir: (typeof COMPASS)[number];
  /** Turn from the player's facing to the den (radians, for the arrow). */
  turn: number;
}

/**
 * The boss not yet beaten whose lair is in the player's cell or one of the eight round it, and how
 * far its territory is. In the boss's own cell the den is exact; next door it is reckoned from the
 * government office (the den is chosen near it, at least `radius x BOSS.denFromEdge` from the edges).
 */
export function bossGuide(state: GameState, grid: StaticGrid | null): BossGuideInfo | null {
  if (!grid || state.flags.range || state.world.travel) return null;
  const p = state.player;
  const here = p.cell;
  const w = grid.gridW;
  const hx = here % w;
  const hy = Math.floor(here / w);
  const size = TACTICAL.size;
  let best: BossGuideInfo | null = null;
  for (const id of Object.keys(BOSSES)) {
    const def = BOSSES[id]!;
    const lair = BOSS_LAIRS[def.pref];
    if (!lair || isBeaten(state, def.pref)) continue;
    const lx = lair.cell % w;
    const ly = Math.floor(lair.cell / w);
    if (Math.abs(lx - hx) > BOSS.guideCells || Math.abs(ly - hy) > BOSS.guideCells) continue;
    let den: readonly [number, number];
    const map = lair.cell === here ? mapOf(state) : null;
    if (map) den = denOf(map, def);
    else {
      const lo = def.radius * BOSS.denFromEdge;
      den = [Math.min(size - lo, Math.max(lo, lair.x + (def.denShift?.[0] ?? 0))), Math.min(size - lo, Math.max(lo, lair.z + (def.denShift?.[1] ?? 0)))];
    }
    // In this area's frame: the neighbouring area lies one area's width over.
    const dx = den[0] + (lx - hx) * size - p.pos[0];
    const dz = den[1] + (ly - hy) * size - p.pos[2];
    const d = Math.hypot(dx, dz);
    if (best && d >= best.den) continue;
    const bearing = (Math.atan2(dx, -dz) + Math.PI * 2) % (Math.PI * 2);
    best = { boss: def, den: d, edge: Math.max(0, d - def.radius), inside: d <= def.radius, dir: COMPASS[Math.round(bearing / (Math.PI / 4)) % 8]!, turn: Math.atan2(-dx, -dz) - p.yaw };
  }
  return best;
}

/** In the column of guides at the top right: how far to the territory, which way. Hidden while it fights (the bars say enough). */
export function BossGuide({ state, guide }: { state: GameState; guide: BossGuideInfo }) {
  if (bossFighting(state)) return null;
  const name = t(`boss.title.${guide.boss.id}` as TextKey);
  return (
    <div class="hud-box supply-hint boss-hint" data-testid="hud-boss-guide" data-boss={guide.boss.id} data-inside={guide.inside} data-edge={Math.round(guide.edge)}>
      <span class="arrow" style={{ transform: `rotate(${(-guide.turn).toFixed(2)}rad)` }}>▲</span>
      <span>{guide.inside
        ? t('hud.bossInside', { name, dist: fmtDist(guide.den), dir: t(`compass.${guide.dir}` as TextKey) })
        : t('hud.bossTerritory', { name, dist: fmtDist(guide.edge), dir: t(`compass.${guide.dir}` as TextKey) })}</span>
    </div>
  );
}

/** Seconds the bars stay after the last body falls. */
const AFTER = 5;

/** Is a boss of this area awake, or just fallen (the bars are up)? */
export function bossFighting(state: GameState): boolean {
  const list = state.tactical?.bosses;
  if (!list || list.length === 0 || state.mode !== 'tactical') return false;
  if (list.some((b) => b.state !== 'sleep' && b.state !== 'down')) return true;
  return list.every((b) => b.state === 'down') && list.some((b) => b.t < AFTER);
}

let weakAt = 0;
/** Hooked to the event bus once (ui/index.tsx): the weak-point mark. */
export function watchBoss(events: EventBus, onChange: () => void): void {
  events.on('bossHit', (e) => {
    if (e.pid !== undefined || !e.weak) return;
    weakAt = performance.now();
    onChange();
    setTimeout(onChange, 900);
  });
}

function Bar({ b }: { b: BossBody }) {
  const def = BOSSES[b.boss]!;
  const bd = def.bodies[b.body]!;
  const share = Math.max(0, Math.min(1, b.hp / b.maxHp));
  const look = b.state === 'down' ? 'down' : b.enraged ? 'enraged' : b.phase >= 1 ? 'phase2' : 'ok';
  return (
    <div class="boss-bar" data-testid="hud-boss-bar" data-body={b.body} data-hp={Math.round(b.hp)} data-max={b.maxHp} data-state={look}>
      <span class="boss-name">
        {t(`boss.${bd.name}` as TextKey)}
        {b.enraged && b.state !== 'down' && <small>{t('hud.bossEnraged')}</small>}
      </span>
      <span class="boss-gauge"><span style={{ transform: `scaleX(${share.toFixed(4)})` }} /></span>
    </div>
  );
}

export function BossBars({ state }: { state: GameState }) {
  if (!bossFighting(state)) return null;
  const list = state.tactical!.bosses!;
  const beaten = list.every((b) => b.state === 'down');
  const weak = performance.now() - weakAt < 800;
  return (
    <>
      <div class="boss-bars" data-testid="hud-boss" data-boss={list[0]!.boss} data-n={list.length} data-beaten={beaten}>
        {list.map((b) => <Bar key={b.body} b={b} />)}
        {beaten && <div class="boss-beaten" data-testid="hud-boss-beaten">{t('hud.bossBeaten')}</div>}
      </div>
      {weak && <div class="weak-mark" data-testid="hud-weak">{t('hud.bossWeak')}</div>}
    </>
  );
}
