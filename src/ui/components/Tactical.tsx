// Tactical HUD (04, 07b, 07c; restyled and reorganised by 08). Small boxes at the edges of the
// screen; through the scope only ammunition, breath, zero and magnification remain. Gauges that
// move every frame (health, stamina, breath, ear collection, the screen effects, the compass) are
// written straight into the DOM by `useLive` — the rest follows the 10 Hz sync.

import { useRef } from 'preact/hooks';
import type { GameState, StaticGrid } from '../../core/types.ts';
import { toAbsMinutes } from '../../core/time.ts';
import { BALANCE } from '../../data/balance.ts';
import { RENDER } from '../../data/render.ts';
import { TACTICAL } from '../../data/tactical.ts';
import { ZOMBIES } from '../../data/zombies.ts';
import { WEAPONS } from '../../data/weapons.ts';
import type { TacticalMap } from '../../gen/index.ts';
import { interactionAt, nearestHideout } from '../../sim/colony/encounters.ts';
import { followers, rescuedOf, rescueWaitDays } from '../../sim/colony/rescue.ts';
import { jeepBearing } from '../../sim/world/jeep.ts';
import { JEEP } from '../../data/jeep.ts';
import { partnerOf } from '../../sim/colony/partner.ts';
import { bedInReach, sleepBlocked } from '../../sim/colony/rest.ts';
import { clueInReach, clueIsRead, dockInReach, hashimaGuide, stashInReach, stashOpen, stashTotalLeft } from '../../sim/world/stash.ts';

import { playerAtHome } from '../../sim/colony/morale.ts';
import { hasFlag } from '../../sim/research/modifiers.ts';
import { areaParams, cachedMap, mapOf } from '../../sim/tactical/area.ts';
import { windOf } from '../../sim/tactical/ballistics.ts';
import { corpseInReach, fellableTree, fellingId } from '../../sim/tactical/combat.ts';
import { fellSeconds, fellWood } from '../../sim/build/ground.ts';
import { observe } from '../../sim/tactical/observe.ts';
import { headingDeg } from '../../sim/tactical/player.ts';
import { weaponOf, zeroDistance } from '../../sim/tactical/weapon.ts';
import { bearingName, raidStragglers, type Straggler } from '../../sim/build/raids.ts';
import { BUILD } from '../../data/buildings.ts';
import { cellsWithin } from '../../sim/world/grid.ts';
import { cacheInReach, isStation, nearestSupply, outpostAt } from '../../sim/world/outposts.ts';
import { roundsHeld } from '../../sim/colony/pack.ts';
import { playerAmmoMax } from '../../sim/colony/stock.ts';
import { companionGun, companionPoses, companionsOf, usesRounds } from '../../sim/tactical/companions.ts';
import { mateColour, mateViews, type MateView } from '../../sim/tactical/party.ts';
import { MAX_MEMBERS } from '../../net/protocol.ts';
import { settings } from '../../settings.ts';
import { tk } from '../command/format.ts';
import { t, type TextKey } from '../i18n/ja.ts';
import { BossBars, bossFighting, BossGuide, bossGuide } from './Boss.tsx';
import { revivalAt } from '../../sim/world/conquest.ts';
import { setStyle, useLive } from '../live.ts';
import type { UiActions } from '../store.ts';
import { Banner, Delta, HintLine, Objectives, Toasts, useServices } from './common.tsx';
import { BedWaiting } from './Rest.tsx';

/** V1: rows of rescued people listed on a narrow screen (styles.css hides the others there and shows a count). */
const RESCUED_ROWS_NARROW = 3;
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

/** Nearest body that still has its ears: distance and bearing relative to where the player looks. */
function nearestEars(state: GameState): { dist: number; turn: number } | null {
  const p = state.player;
  let best: { dist: number; turn: number } | null = null;
  for (const c of state.tactical?.corpses ?? []) {
    if (c.ears <= 0) continue;
    const dx = c.pos[0] - p.pos[0];
    const dz = c.pos[2] - p.pos[2];
    const dist = Math.hypot(dx, dz);
    if (!best || dist < best.dist) best = { dist, turn: Math.atan2(-dx, -dz) - p.yaw };
  }
  return best;
}

const fmtDist = (d: number): string => (d < 1000 ? `${Math.max(1, Math.round(d / 10) * 10)}m` : `${(d / 1000).toFixed(1)}km`);

/** Health, stamina, stance: bottom left. */
function Vitals({ state }: { state: GameState }) {
  const p = state.player;
  const hp = useRef<HTMLSpanElement>(null);
  const st = useRef<HTMLSpanElement>(null);
  useLive((s) => {
    setStyle(hp.current, 'transform', `scaleX(${Math.max(0, Math.min(1, s.player.hp / BALANCE.player.hp)).toFixed(3)})`);
    setStyle(st.current, 'transform', `scaleX(${Math.max(0, Math.min(1, s.player.stamina / TACTICAL.player.staminaMax)).toFixed(3)})`);
  });
  return (
    <div class="hud-box vitals">
      <span class="gauge hp" title={t('hud.hp')} data-testid="hud-hp" data-hp={Math.round(p.hp)}>
        <span ref={hp} />
      </span>
      <span class="stance" data-testid="hud-stance" data-stance={p.stance}>
        {t(`stance.${p.stance}` as TextKey)}
        {p.infectedUntil && <span class="infected">{t('hud.infected')}</span>}
      </span>
      <span class="gauge stamina" title={t('hud.stamina')}>
        <span ref={st} />
      </span>
    </div>
  );
}

/** Screen effects: being hit, low health, infection. Strength written every frame. */
function ScreenFx() {
  const hurt = useRef<HTMLDivElement>(null);
  const low = useRef<HTMLDivElement>(null);
  const sick = useRef<HTMLDivElement>(null);
  useLive((s) => {
    const p = s.player;
    setStyle(hurt.current, 'opacity', (Math.min(1, p.aim.hurtT) * 0.85).toFixed(2));
    const frac = p.hp / BALANCE.player.hp;
    setStyle(low.current, 'opacity', p.aim.deadT > 0 ? '0' : frac < 0.35 ? (0.25 + (0.35 - frac) * 2).toFixed(2) : '0');
    setStyle(sick.current, 'opacity', p.infectedUntil ? '1' : '0');
  });
  return (
    <>
      <div class="fx infect" ref={sick} />
      <div class="fx lowhp" ref={low} data-testid="fx-lowhp" />
      <div class="fx hurt" ref={hurt} />
    </>
  );
}

/** Compass: written every frame so that turning reads smoothly. */
function Compass({ state }: { state: GameState }) {
  const point = useRef<HTMLSpanElement>(null);
  const deg = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const marks = useRef<HTMLDivElement>(null);
  const mates = useRef<HTMLDivElement>(null);
  const jeepMark = useRef<HTMLSpanElement>(null);
  const heading0 = Math.round(headingDeg(state.player.yaw)) % 360;
  useLive((s) => {
    const h = Math.round(headingDeg(s.player.yaw)) % 360;
    const text = `${String(h).padStart(3, '0')}°`;
    if (deg.current && deg.current.textContent !== text) {
      deg.current.textContent = text;
      if (point.current) point.current.textContent = t(`compass.${COMPASS[Math.round(h / 45) % 8]!}` as TextKey);
      box.current?.setAttribute('data-heading', String(h));
    }
    // MP4: the team-mates in this area: their colour and name across the view, at the edge beyond it.
    const row = mates.current;
    if (row) {
      const me = s.player.pos;
      const heading = (headingDeg(s.player.yaw) * Math.PI) / 180;
      const list = s.mp ? mateViews(s).filter((m) => m.pos && !m.away) : [];
      row.setAttribute('data-n', String(list.length));
      const lines: number[][] = []; // labels in the same direction go one under the other
      for (let i = 0; i < row.children.length; i++) {
        const el = row.children[i] as HTMLElement;
        const m = list[i];
        if (!m?.pos) {
          setStyle(el, 'display', 'none');
          continue;
        }
        const dx = m.pos[0] - me[0];
        const dz = m.pos[2] - me[2];
        const bearing = Math.atan2(dx, -dz);
        const rel = Math.atan2(Math.sin(bearing - heading), Math.cos(bearing - heading));
        const x = Math.max(-1, Math.min(1, rel / (Math.PI / 2)));
        const short = m.name.slice(0, 3);
        const text = Math.abs(rel) > Math.PI / 2 ? (rel < 0 ? `◀${short}` : `${short}▶`) : `${short}`;
        const left = 50 + x * 50;
        let line = lines.findIndex((xs) => xs.every((o) => Math.abs(o - left) > 22));
        if (line < 0) line = lines.push([]) - 1;
        lines[line]!.push(left);
        setStyle(el, 'display', 'block');
        setStyle(el, 'left', `${left.toFixed(1)}%`);
        setStyle(el, 'top', `${line * 13}px`);
        if (el.textContent !== text) el.textContent = text;
        el.setAttribute('data-id', String(m.id));
        el.setAttribute('data-color', String(mateColour(m.id)));
        el.setAttribute('data-dead', String(m.dead));
        el.setAttribute('data-rel', String(Math.round((rel * 180) / Math.PI)));
        el.setAttribute('data-dist', String(Math.round(Math.hypot(dx, dz))));
      }
    }
    // V1: the jeep in this area: its glyph across the view, an arrow at the edge beyond it.
    const jm = jeepMark.current;
    if (jm) {
      const at = jeepBearing(s, mapOf(s));
      if (!at || s.flags.range) setStyle(jm, 'display', 'none');
      else {
        const hd = (headingDeg(s.player.yaw) * Math.PI) / 180;
        const rel = Math.atan2(Math.sin(at.bearing - hd), Math.cos(at.bearing - hd));
        const x = Math.max(-1, Math.min(1, rel / (Math.PI / 2)));
        const glyph = t('world.jeepGlyph');
        const text = Math.abs(rel) > Math.PI / 2 ? (rel < 0 ? `◀${glyph}` : `${glyph}▶`) : glyph;
        setStyle(jm, 'display', 'block');
        setStyle(jm, 'left', `${(50 + x * 50).toFixed(1)}%`);
        if (jm.textContent !== text) jm.textContent = text;
        jm.setAttribute('data-rel', String(Math.round((rel * 180) / Math.PI)));
        jm.setAttribute('data-dist', String(Math.round(at.dist)));
      }
    }
    // P1: the last few raiders on the compass — a mark across the view (±90°), an arrow at the edge beyond it.
    const strip = marks.current;
    if (!strip) return;
    const few = s.player.aim.deadT > 0 ? null : raidStragglers(s);
    const heading = (headingDeg(s.player.yaw) * Math.PI) / 180;
    strip.setAttribute('data-n', String(few?.length ?? 0));
    for (let i = 0; i < strip.children.length; i++) {
      const el = strip.children[i] as HTMLElement;
      const z = few?.[i];
      if (!z) {
        setStyle(el, 'display', 'none');
        continue;
      }
      const rel = Math.atan2(Math.sin(z.bearing - heading), Math.cos(z.bearing - heading));
      const x = Math.max(-1, Math.min(1, rel / (Math.PI / 2)));
      const mark = Math.abs(rel) > Math.PI / 2 ? (rel < 0 ? '◀' : '▶') : '▼';
      setStyle(el, 'display', 'block');
      setStyle(el, 'left', `${(50 + x * 50).toFixed(1)}%`);
      if (el.textContent !== mark) el.textContent = mark;
      el.setAttribute('data-rel', String(Math.round((rel * 180) / Math.PI)));
    }
  });
  return (
    <div class="compass" ref={box} data-testid="hud-compass" data-heading={heading0}>
      <span class="compass-point" ref={point}>{t(`compass.${COMPASS[Math.round(heading0 / 45) % 8]!}` as TextKey)}</span>
      <span class="compass-deg" ref={deg}>{String(heading0).padStart(3, '0')}°</span>
      <div class="compass-jeeps"><span class="compass-jeep" ref={jeepMark} data-testid="hud-compass-jeep" style={{ display: 'none' }} /></div>
      <div class="compass-marks" ref={marks} data-testid="hud-compass-marks" data-n="0">
        {Array.from({ length: BUILD.raid.lastFew }, (_, i) => <span key={i} class="compass-mark" style={{ display: 'none' }} />)}
      </div>
      {state.mp && (
        <div class="compass-mates" ref={mates} data-testid="hud-compass-mates" data-n="0">
          {Array.from({ length: MAX_MEMBERS - 1 }, (_, i) => <span key={i} class="compass-mate" data-testid="hud-compass-mate" style={{ display: 'none' }} />)}
        </div>
      )}
    </div>
  );
}

function BreathGauge({ state }: { state: GameState }) {
  const bar = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useLive((s) => {
    setStyle(bar.current, 'transform', `scaleY(${Math.max(0, Math.min(1, s.player.breath)).toFixed(3)})`);
    box.current?.setAttribute('data-locked', String(s.player.aim.breathLock > 0));
  });
  return (
    <div class="breath" ref={box} title={t('hud.breath')} data-testid="hud-breath" data-locked={state.player.aim.breathLock > 0}>
      <span ref={bar} />
    </div>
  );
}

function EarsPrompt() {
  const bar = useRef<HTMLSpanElement>(null);
  useLive((s) => setStyle(bar.current, 'transform', `scaleX(${Math.min(1, s.player.aim.interactT / BALANCE.combat.ears.seconds).toFixed(3)})`));
  return (
    <div class="prompt" data-testid="hud-interact">
      <span>{t('hud.takeEars')}</span>
      <span class="bar"><span ref={bar} /></span>
    </div>
  );
}

/** P2: beside a tree of the base: hold E to fell it (the bar fills over the seconds its size takes). */
function FellPrompt({ tree, seconds, wood }: { tree: number; seconds: number; wood: number }) {
  const bar = useRef<HTMLSpanElement>(null);
  useLive((s) => setStyle(bar.current, 'transform', `scaleX(${(s.player.aim.interactId === fellingId(tree) ? Math.min(1, s.player.aim.interactT / seconds) : 0).toFixed(3)})`));
  return (
    <div class="prompt" data-testid="hud-fell" data-tree={tree}>
      <span>{t('hud.fell', { n: wood })}</span>
      <span class="bar"><span ref={bar} /></span>
    </div>
  );
}

/** An arrow towards a raid or an approaching horde, around the centre of the view. */
function RaidArrow({ state }: { state: GameState }) {
  // P1: once only the last few are left, the arrow points at the nearest of them.
  const few = raidStragglers(state);
  const dir = few?.[0] ? few[0].bearing : state.build.raid ? state.build.raid.dir : state.world.pendingHorde?.warned ? state.world.pendingHorde.dir : null;
  const el = useRef<HTMLDivElement>(null);
  useLive((s) => {
    if (dir === null || !el.current) return;
    const rot = (dir * 180) / Math.PI - headingDeg(s.player.yaw);
    setStyle(el.current, 'transform', `rotate(${rot.toFixed(1)}deg)`);
  });
  if (dir === null || !playerAtHome(state) || state.player.aim.scopeT > 0.5) return null;
  return (
    <div class="raid-arrow" ref={el} data-testid="hud-raid-arrow">
      <span>▲<small>{t(`dir.${bearingName(dir)}` as TextKey)}</small></span>
    </div>
  );
}

/** P1: the last few raiders of an attack: how many, and where each one is. */
function RaidLeft({ state, few }: { state: GameState; few: Straggler[] }) {
  const raid = state.build.raid!;
  const quiet = raid.quietSince === undefined ? null : Math.max(0, Math.ceil(BUILD.raid.scatterMinutes - (toAbsMinutes(state.time) - raid.quietSince)));
  const near = few[0]!;
  return (
    <div class="hud-box supply-hint raid-left" data-testid="hud-raid-left" data-n={few.length + raid.toSpawn} data-list={few.map((f) => `${f.dir}:${Math.round(f.dist)}`).join(',')} data-bearing={Math.round((near.bearing * 180) / Math.PI)}>
      <span class="arrow" style={{ transform: `rotate(${(near.bearing + state.player.yaw).toFixed(2)}rad)` }}>▲</span>
      <span>
        {t('hud.raidLeft', {
          n: few.length + raid.toSpawn,
          list: few.map((f) => t('hud.raidLeftAt', { dir: t(`compass.${f.dir}` as TextKey), dist: fmtDist(f.dist) })).join(' / '),
        })}
        {quiet !== null && <small class="scatter" data-testid="hud-raid-scatter">{t('hud.raidScatterIn', { min: quiet })}</small>}
      </span>
    </div>
  );
}

function KillMark() {
  const { notifier } = useServices();
  const k = notifier?.kill();
  if (!k) return null;
  return (
    <div class="kill-mark" key={k.at} data-head={k.headshot} data-testid="hud-kill">
      {k.knife ? t('kill.knife') : t(k.headshot ? 'kill.head' : 'kill.body', { m: Math.round(k.range) })}
    </div>
  );
}

/** MP4: one of the other players in the party list — name in their colour, health, and where / how they are. */
function PlayerRow({ state, m }: { state: GameState; m: MateView }) {
  const p = state.player.pos;
  const now = toAbsMinutes(state.time);
  let doing: string;
  if (m.away) doing = t('mp.mate.away');
  else if (m.dead) doing = m.reviveAt !== undefined ? t('mp.mate.downFor', { min: Math.max(0, Math.ceil(m.reviveAt - now)) }) : t('mp.mate.down');
  else if (!m.pos) doing = t('mp.mate.elsewhere');
  else {
    const dx = m.pos[0] - p[0];
    const dz = m.pos[2] - p[2];
    const bearing = (Math.atan2(dx, -dz) + Math.PI * 2) % (Math.PI * 2);
    doing = t('mp.mate.at', { dir: t(`compass.${COMPASS[Math.round((bearing * 180) / Math.PI / 45) % 8]!}` as TextKey), dist: fmtDist(Math.hypot(dx, dz)) });
  }
  const look = m.away ? 'away' : m.dead ? 'down' : m.hp < RENDER.companions.hurtBelow ? 'hurt' : 'ok';
  return (
    <div class="mate player" data-testid="hud-player" data-id={m.id} data-state={look} data-hp={Math.round(m.hp)}>
      <span class="mname"><span class="mp-dot" data-color={mateColour(m.id)} />{m.name}</span>
      <span class="gauge hp"><span style={{ transform: `scaleX(${m.dead || m.away ? 0 : Math.max(0, Math.min(1, m.hp / BALANCE.player.hp)).toFixed(3)})` }} /></span>
      <span class="mammo">{m.dead || m.away ? '' : Math.round(m.hp)}</span>
      <span class="morder"><i>{doing}</i></span>
    </div>
  );
}

/** C1: the companions at the left edge — name, health, rounds, the standing order (and what they are doing). MP4: the other players above them. */
function PartyList({ state }: { state: GameState }) {
  const mates = companionsOf(state).sort((a, b) => a.party!.slot - b.party!.slot);
  const players = state.mp ? mateViews(state) : [];
  // V1: the people under protection, in the same box under the companions.
  const saved = rescuedOf(state);
  if ((mates.length === 0 && players.length === 0 && saved.length === 0) || !settings.companionPanel) return null;
  const poses = new Map(companionPoses(state).map((q) => [q.id, q]));
  const here = state.tactical?.cell;
  return (
    <div class="hud-box party-list" data-testid="hud-party" data-n={mates.length} data-players={players.length} data-rescued={saved.length}>
      {players.length > 0 && (
        <>
          <div class="party-head"><span>{t('mp.mates')}</span></div>
          {players.map((m) => <PlayerRow key={`p${m.id}`} state={state} m={m} />)}
        </>
      )}
      {mates.length > 0 && <div class="party-head">
        <span>{t('cmp.title')}</span>
        <small>{t('cmp.keys')}</small>
      </div>}
      {mates.map((s) => {
        const cp = s.party!;
        const pose = poses.get(s.id);
        const gun = companionGun(cp);
        const look = s.status === 'infected' ? 'infected' : s.status === 'injured' ? 'injured' : s.hp < RENDER.companions.hurtBelow ? 'hurt' : 'ok';
        const rounds = Math.floor(roundsHeld(s) + 1e-9);
        const arms = gun === null ? t('cmp.melee') : usesRounds(cp) ? String(rounds) : t('cmp.arrows');
        const doing = cp.cell !== here ? t('cmp.away') : pose?.reloading ? t('cmp.reload') : pose?.task ? t(`cmp.task.${pose.task}`) : '';
        return (
          <div key={s.id} class="mate" data-testid="hud-mate" data-id={s.id} data-state={look} data-order={cp.order} data-hold={cp.hold} data-ammo={rounds} data-hp={Math.round(s.hp)}>
            <span class="mname">{s.name}</span>
            <span class="gauge hp"><span style={{ transform: `scaleX(${Math.max(0, Math.min(1, s.hp / BALANCE.player.hp)).toFixed(3)})` }} /></span>
            <span class="mammo" data-low={gun !== null && usesRounds(cp) && rounds < 10}>{arms}</span>
            <span class="morder">
              {t(`cmp.order.${cp.order}`)}
              {(look === 'injured' || look === 'infected') && <b class="hurt">{t(`cmp.${look}`)}</b>}
              {cp.hold && <b class="hold">{t('cmp.hold')}</b>}
              {doing && <i>{doing}</i>}
            </span>
          </div>
        );
      })}
      {saved.length > 0 && <div class="party-head">
        <span>{t('rescue.title')}</span>
        <small>{t('rescue.note')}</small>
      </div>}
      {saved.map((s, i) => {
        const cp = s.party!;
        const waiting = cp.order === 'wait';
        const days = Math.max(0, (s.rescued?.left ?? state.time.day) + rescueWaitDays(state) - state.time.day);
        return (
          <div key={s.id} class={i < RESCUED_ROWS_NARROW ? 'mate rescued' : 'mate rescued extra'} data-testid="hud-rescued" data-id={s.id} data-order={cp.order} data-hp={Math.round(s.hp)}>
            <span class="mname">{s.name}</span>
            <span class="gauge hp"><span style={{ transform: `scaleX(${Math.max(0, Math.min(1, s.hp / BALANCE.player.hp)).toFixed(3)})` }} /></span>
            <span class="mammo">{t('rescue.tag')}</span>
            <span class="morder">
              {waiting ? t(cp.cell === here ? 'rescue.waitHere' : 'rescue.waitAway', { days }) : t('rescue.follow')}
            </span>
          </div>
        );
      })}
      {saved.length > RESCUED_ROWS_NARROW && <div class="mate rescued more" data-testid="hud-rescued-more">
        <span class="mname">{t('rescue.more', { n: saved.length - RESCUED_ROWS_NARROW })}</span>
      </div>}
    </div>
  );
}

/** N1: why the bed in reach cannot be slept in now (null: it can, or the player is already lying down). */
function bedWhy(state: GameState): string | null {
  const bed = bedInReach(state);
  if (!bed) return 'bedNone';
  const me = state.player.id ?? state.mp?.host;
  if (state.mp?.beds?.includes(me ?? -1)) return null;
  return sleepBlocked(state, bed.at);
}

/** The text of the E prompt for the simpler kinds of interaction. */
function actionText(state: GameState, kind: string, readBefore: boolean): string {
  switch (kind) {
    case 'talk': return t('hud.talk');
    case 'read': return t(readBefore ? 'hud.readAgain' : 'hud.read');
    case 'boat': return t(dockInReach(state) === 'island' ? 'hud.boatBack' : 'hud.boatOver');
    case 'partner': return t('hud.partnerTalk', { name: partnerOf(state)?.name ?? '' });
    // V1: at the base or an outpost the people under protection get out first; otherwise the map opens.
    case 'jeep': return t(followers(state).some((s) => s.rescued?.drove === state.player.cell) && isStation(state, state.player.cell) ? 'hud.jeepLetOff' : 'hud.jeep');
    case 'bed': {
      const why = bedWhy(state);
      if (why) return t('hud.bedBlocked', { why: tk(`reject.${why}`) });
      const me = state.player.id ?? state.mp?.host;
      return t(state.mp?.beds?.includes(me ?? -1) ? 'hud.bedGetUp' : 'hud.bed');
    }
    default: return t('hud.search');
  }
}

export function TacticalLayer({ state, grid, actions }: { state: GameState; grid: StaticGrid | null; actions: UiActions }) {
  const p = state.player;
  const aim = p.aim;
  const w = p.weapon;
  const def = weaponOf(state);
  const scoped = aim.scopeT > 0.5;
  const dead = aim.deadT > 0;
  const range = state.flags.range === true;
  const ears = nearestEars(state);
  const reach = corpseInReach(state);
  const wind = windOf(state);
  const windSpeed = Math.hypot(wind[0], wind[1]);
  const act = dead || state.sleep ? null : interactionAt(state); // N1: nothing to do while asleep
  // P2: a tree of the base within reach, when there is nothing else to do with E here.
  const tree = dead || state.sleep || act || reach ? -1 : fellableTree(state);
  const treeMap = tree >= 0 ? mapOf(state) : null;
  const someone = dead || act ? null : nearestHideout(state);
  // O1: a clue at a landmark (its text while standing at it, once read) and a hidden stash's supply point.
  const clue = dead ? null : clueInReach(state);
  const stashAt = dead ? null : stashInReach(state);
  const stashHere = stashAt ? { id: stashAt.site.id, open: stashOpen(stashAt.map, stashAt.site), left: Math.floor(stashTotalLeft(state, stashAt.site.id)) } : null;
  // First steps (07b): somebody is willing to join but nobody has been hired yet — say where to do that.
  const hireHint = !dead && !range && state.colony.candidates.length > 0 && state.colony.survivors.every((s) => s.partner);
  // 07c: where to get ammunition, when it cannot be had right here (caches in this and the neighbouring areas).
  const mapOfCell = (cell: number): TacticalMap | null => (cell === p.cell ? mapOf(state) : grid ? (() => {
    const params = areaParams(state, grid, cell);
    return params ? cachedMap(params) : null;
  })() : null);
  const nearCells = grid ? cellsWithin(grid, p.cell, 1) : [];
  const supplyAt = dead || range || state.world.travel ? null : nearestSupply(state, TACTICAL.size, mapOfCell, grid, nearCells);
  // P1: in Nagasaki's cell and in and around Hashima's, the way to the boat (as the nearest supply is shown).
  const boat = dead ? null : hashimaGuide(state, grid, mapOfCell);
  // P1: the last few raiders, each with its bearing and distance.
  const few = dead ? null : raidStragglers(state);
  // V1: where the jeep stands, when it is in this area and not close by.
  const carAt = dead || range ? null : jeepBearing(state, mapOf(state));
  const car = carAt && carAt.dist > JEEP.hintDist ? carAt : null;
  const cache = dead || playerAtHome(state) ? null : cacheInReach(state, grid, mapOf(state));
  const post = playerAtHome(state) || state.world.travel ? undefined : outpostAt(state, p.cell);
  // B1: a revival base keeps rounds too (anywhere in its cell, like an outpost).
  const camp = playerAtHome(state) || post || state.world.travel ? undefined : revivalAt(state, p.cell);
  const supply = playerAtHome(state) ? state.colony.stock.ammo : post ? post.ammo : camp ? camp.ammo : stashHere ? (stashHere.open ? stashHere.left : 0) : (cache?.left ?? 0);
  // B1: the prefecture boss nearby (its territory), and its bars once it fights.
  const boss = dead ? null : bossGuide(state, grid);
  const fight = bossFighting(state);
  const carried = p.inv.ammo ?? 0;
  const canResupply = !dead && supply >= 1 && carried < playerAmmoMax(state);
  // Rangefinder (W6a) and observation records (S2): what the reticle rests on.
  const rangefinder = scoped && !dead && hasFlag(state, 'scope.rangefinder');
  const records = scoped && !dead && hasFlag(state, 'intel.zombies');
  const seen = rangefinder || records ? observe(state) : null;
  // W1: arrows for the bow, rounds for the rest (a pistol shot is half a round: shown rounded down).
  const arrows = def.ammo === 'arrows';
  const pool = arrows ? p.loadout.arrows : Math.floor(carried);
  const busy = p.loadout.switchT > 0 ? t('hud.switching') : w.reloadT > 0 ? t('hud.reloading') : w.boltT > 0 ? t('hud.bolt') : w.mag === 0 ? t(pool > 0 ? 'hud.empty' : 'hud.noAmmo') : '';
  const lowAmmo = arrows ? w.mag + pool <= 3 : w.mag + carried <= 20;
  const actText = act ? actionText(state, act.kind, clue !== null && clueIsRead(state, clue)) : '';
  const pick = act?.kind === 'weapon' ? state.tactical?.pickups?.[act.pick ?? -1] : undefined;
  const pickSwap = pick ? (() => {
    const def2 = WEAPONS[pick.item.id];
    const kinds = def2?.slot === 'side' ? [2] : [0, 1];
    if (kinds.some((k) => !p.loadout.slots[k])) return null;
    const slot = kinds.includes(p.loadout.active) ? p.loadout.active : kinds[0]!;
    return p.loadout.slots[slot]?.id ?? null;
  })() : null;
  return (
    <div class={`mode-layer tactical${scoped ? ' scoped' : ''}${fight ? ' boss-fight' : ''}`} data-testid="mode-tactical">
      <ScreenFx />
      <Compass state={state} />
      {!range && <Objectives state={state} grid={grid} />}
      {scoped && <BreathGauge state={state} />}
      {clue && clueIsRead(state, clue) && (
        <div class="clue-note panel" data-testid="hud-clue" data-stash={clue.stash}>
          <p class="clue-kind">{t('clue.title', { place: t(`landmark.${clue.variant}` as TextKey) })}</p>
          <p>{t(`clue.${clue.variant}.${clue.stash[0]}` as TextKey)}</p>
        </div>
      )}
      {/* Playtest: the prompts at the bottom middle (talk / search, ears, someone hiding, a stash) and the
          tutorial's hint line are one column, so that none of them covers another however long the hint. */}
      <div class="prompt-stack" data-testid="prompt-stack">
        {reach && !dead && <EarsPrompt />}
        {tree >= 0 && treeMap && <FellPrompt tree={tree} seconds={fellSeconds(treeMap, tree)} wood={fellWood(treeMap, tree)} />}
        {act && !reach && (
          <div class="prompt" data-testid="hud-act" data-kind={act.kind} data-blocked={act.kind === 'bed' ? bedWhy(state) ?? '' : undefined}>
            <span>{act.kind === 'remains' ? t('mp.remains', { name: state.tactical?.remains?.[act.pick ?? -1]?.name ?? '' }) : act.kind === 'weapon' && pick ? (pickSwap
              ? t('hud.swapWeapon', { name: tk(`weapon.${pick.item.id}`), old: tk(`weapon.${pickSwap}`) })
              : t('hud.takeWeapon', { name: tk(`weapon.${pick.item.id}`) })) : actText}</span>
          </div>
        )}
        {state.mp && <BedWaiting state={state} />}
        {stashHere && (
          <div class="prompt" data-testid="hud-stash" data-open={stashHere.open ? 1 : 0}>
            <span>{stashHere.open ? t(stashHere.id === 'okinawa' ? 'hud.stashAmmo' : 'hud.stashMaterials', { n: stashHere.left }) : t('hud.stashLocked')}</span>
          </div>
        )}
        {someone && (
          <div class="prompt someone" data-testid="hud-someone" data-dir={someone.dir}>
            <span class="arrow" style={{ transform: `rotate(${(-someone.turn).toFixed(2)}rad)` }}>▲</span>
            <span>{t('hud.someone', { dir: t(`compass.${someone.dir}` as TextKey), m: Math.round(someone.dist) })}</span>
          </div>
        )}
        {ears && !reach && !dead && act?.kind !== 'remains' && (
          <div class="prompt" data-testid="hud-earhint">
            <span class="arrow" style={{ transform: `rotate(${(-ears.turn).toFixed(2)}rad)` }}>▲</span>
            <span>{t('hud.earsAt', { m: Math.round(ears.dist) })}</span>
          </div>
        )}
        {!dead && !range && !hireHint && <HintLine state={state} actions={actions} where="tactical" />}
        {hireHint && <div class="guide" data-testid="hud-hire-hint">{t('hud.hireHint', { n: state.colony.candidates.length })}</div>}
      </div>
      {(supplyAt || boat || few || car || boss) && (
        <div class="supply-stack">
          {few && <RaidLeft state={state} few={few} />}
          {boss && <BossGuide state={state} guide={boss} />}
          {car && (
            <div class="hud-box supply-hint jeep-hint" data-testid="hud-jeep" data-dist={Math.round(car.dist)}>
              <span class="arrow" style={{ transform: `rotate(${(-car.turn).toFixed(2)}rad)` }}>▲</span>
              <span>{t('hud.jeepAt', { dir: t(`compass.${COMPASS[Math.round(car.bearing / (Math.PI / 4)) % 8]!}` as TextKey), dist: fmtDist(car.dist) })}</span>
            </div>
          )}
          {supplyAt && (
            <div class="hud-box supply-hint" data-testid="hud-supply" data-dir={supplyAt.dir} data-kind={supplyAt.point.kind}>
              <span class="arrow" style={{ transform: `rotate(${(-supplyAt.turn).toFixed(2)}rad)` }}>▲</span>
              <span>{supplyAt.point.kind === 'stash' ? t('hud.supplyStash', {
                dir: t(`compass.${supplyAt.dir}` as TextKey),
                dist: fmtDist(supplyAt.dist),
                n: supplyAt.point.ammo,
              }) : supplyAt.point.kind === 'cache' ? t('hud.supplyCache', {
                dir: t(`compass.${supplyAt.dir}` as TextKey),
                dist: fmtDist(supplyAt.dist),
                n: supplyAt.point.ammo,
              }) : t(supplyAt.point.ammo > 0 ? 'hud.supply' : 'hud.supplyNone', {
                name: supplyAt.point.kind === 'home' ? t('world.home') : supplyAt.point.kind === 'revival' ? t('world.revival') : t(`world.outpost.tier.${outpostAt(state, supplyAt.point.cell)?.tier ?? 1}` as TextKey),
                dir: t(`compass.${supplyAt.dir}` as TextKey),
                dist: fmtDist(supplyAt.dist),
              })}</span>
            </div>
          )}
          {boat && (
            <div class="hud-box supply-hint boat-hint" data-testid="hud-boat" data-dir={boat.dir} data-to={boat.to} data-dist={Math.round(boat.dist)}>
              <span class="arrow" style={{ transform: `rotate(${(-boat.turn).toFixed(2)}rad)` }}>▲</span>
              <span>{t(boat.to === 'island' ? 'hud.boatBackAt' : 'hud.boatAt', { dir: t(`compass.${boat.dir}` as TextKey), dist: fmtDist(boat.dist) })}</span>
            </div>
          )}
        </div>
      )}
      {seen && (rangefinder ? seen.range !== null : seen.zombie !== null) && (
        <div class="scope-info" data-testid="hud-scope-info" data-range={seen.range !== null ? Math.round(seen.range) : ''}>
          {rangefinder && seen.range !== null && <span>{t('hud.range', { m: Math.round(seen.range) })}</span>}
          {rangefinder && seen.holdMil !== null && <span>{t('hud.holdover', { mil: (seen.holdMil >= 0 ? '+' : '') + seen.holdMil.toFixed(1) })}</span>}
          {records && seen.zombie && <span data-testid="hud-target">{t('hud.target', { kind: tk(`zkind.${seen.zombie.kind}`), hp: Math.max(0, Math.round(seen.zombie.hp)), max: ZOMBIES[seen.zombie.kind].hp })}</span>}
        </div>
      )}
      <RaidArrow state={state} />
      <BossBars state={state} />
      <KillMark />
      <Toasts />
      <Banner />
      <Vitals state={state} />
      {!range && <PartyList state={state} />}
      <div class="hud-box weapon-box" data-testid="hud-weapon" data-weapon={w.id}>
        <span class="wname" data-testid="hud-weapon-name">{tk(`weapon.${w.id}`)}</span>
        <span class="slots" data-testid="hud-slots" title={t('hud.weaponKeys')}>
          {p.loadout.slots.map((it, i) => (
            <span key={i} class={`slot${i === (p.loadout.next ?? p.loadout.active) ? ' on' : ''}${it ? '' : ' none'}`} data-slot={i} data-id={it?.id ?? ''}>
              {i + 4}{it ? ` ${tk(`weapon.short.${it.id}`)}` : ''}
            </span>
          ))}
        </span>
        <span class="ammo" data-testid="hud-ammo" data-mag={w.mag} data-ammo={carried} data-arrows={p.loadout.arrows} data-low={lowAmmo}>
          <b>{w.mag}</b> / {arrows ? t('hud.arrows', { n: pool }) : pool}
        </span>
        <span class="meta noise" data-testid="hud-noise" data-noise={def.noise}>{def.noise > 0 ? t('hud.loud', { m: def.noise }) : t('hud.silent')}</span>
        <span class="busy">{busy}</span>
        <span class="meta" data-testid="hud-zero" data-zero={zeroDistance(state)}>{t('hud.zero', { m: zeroDistance(state) })}</span>
        <span class="meta" data-testid="hud-zoom">{t('hud.zoom', { x: w.zoom.toFixed(1) })}</span>
        {windSpeed > 0.05 && <span class="wind">{t('hud.wind', { v: windSpeed.toFixed(1), deg: Math.round(headingDeg(Math.atan2(-wind[0], -wind[1]))) })}</span>}
        <span class="ears delta-host" data-testid="hud-ears" data-ears={p.inv.ears ?? 0}>
          {t('hud.ears', { n: p.inv.ears ?? 0 })}
          <Delta value={p.inv.ears ?? 0} testId="hud-ears-delta" />
        </span>
        {canResupply && <span class="resupply" data-testid="hud-resupply" data-cache={cache && !post && !camp ? 'true' : 'false'}>{cache && !post && !camp ? t('hud.cache', { n: cache.left }) : t('hud.resupply', { n: Math.floor(supply) })}</span>}
        <span class="mag-size sr-only">{def.magSize}</span>
      </div>
      {dead && (
        <div class="death" data-testid="hud-death">
          {/* MP2: in a multiplayer game the pack stays and the player comes back after a while. */}
          <div class="panel">{p.id !== undefined && p.reviveAt !== undefined
            ? t('mp.dead', { m: Math.max(0, Math.ceil(p.reviveAt - toAbsMinutes(state.time))) })
            : t('hud.dead')}</div>
        </div>
      )}
      {range && (
        <div class="hint">
          <p>{t('tactical.rangeHint')}</p>
          <p>{t('range.table')}</p>
          <p>{t('tactical.clickToAim')}</p>
          <p>{t('tactical.keysOnly')}</p>
        </div>
      )}
    </div>
  );
}
