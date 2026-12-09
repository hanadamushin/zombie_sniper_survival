// Strategic layer: the map of Japan during the game. Reads GameState; the only thing it sends back
// is the `travel` command.

import { useMemo, useState } from 'preact/hooks';
import { STASH_IDS, type CellFacts, type CellId, type GameState, type StaticGrid } from '../../core/types.ts';
import { BALANCE } from '../../data/balance.ts';
import { cluesRead, stashKnown, stashLeft, stashTotalLeft } from '../../sim/world/stash.ts';
import { dangerOf, isCleared } from '../../sim/world/derive.ts';
import { findRoute, travelFactor, travelMinutesLeft } from '../../sim/world/travel.ts';
import { fuelAfter, fuelOnHand, fuelToPump, jeepCan, jeepHere, jeepSeats, jeepTank, seatsOf, tripFuel } from '../../sim/world/jeep.ts';
import { followers, rescueWaitDays, waitingCells } from '../../sim/colony/rescue.ts';
import { JEEP } from '../../data/jeep.ts';
import { forecastInfection } from '../../sim/research/forecast.ts';
import { hasFlag } from '../../sim/research/modifiers.ts';
import { BUILD } from '../../data/buildings.ts';
import { isFit } from '../../sim/colony/survivors.ts';
import { foundError, garrisonOf, isStation, outpostAt, outpostDefense, supplyPoints, upgradeError } from '../../sim/world/outposts.ts';
import { costText } from '../command/build.tsx';
import { outpostLabel, requestOutpostScreen } from '../command/outposts.tsx';
import { isPresent, outpostCap } from '../../sim/world/garrison.ts';
import { tk } from '../command/format.ts';
import { t, type TextKey } from '../i18n/ja.ts';
import { mateColour, mateViews } from '../../sim/tactical/party.ts';
import { RENDER } from '../../data/render.ts';
import type { UiActions } from '../store.ts';
import { cellName, fmt, formatDuration, intelOf, knownCount, roughly, zBand, zBandValue } from './info.ts';
import { LANDMARK_COLOR, MapCanvas, MARKER_COLOR, SUPPLY_COLOR, setJeepGlyph, setSupplyGlyph, type MapFocus, type MapMarker } from './MapCanvas.tsx';
import { allLandmarks } from '../../gen/real/landmarks.ts';
import { legendGradient, lootColor, popColor, UNKNOWN, Z_CLEAR, zColor } from './palette.ts';
import { BOSS_BY_PREF, BOSS_LAIRS } from '../../data/bosses/index.ts';
import { isBeaten, prefCells, revivalAt, sweepInfo } from '../../sim/world/conquest.ts';
import type { Pin } from '../../net/index.ts';

/** MP4: the players' colours as CSS (the figures' and the lobby's, RENDER.peers.colors). */
const PLAYER_COLORS = RENDER.peers.colors.map((c) => `#${c.toString(16).padStart(6, '0')}`);

type ViewMode = 'z' | 'loot' | 'pop';

/** MP2: the cell a pin key (G / H / J / K) marks on this map: the one under the cursor, else the selected one. */
let pinCell: CellId | null = null;
export function pinCellOnMap(): CellId | null {
  return pinCell;
}

/** O1: what the map says of a hidden stash in (or, for the rumour, near) this cell. */
function stashInfo(state: GameState, cell: CellId): string | null {
  for (const id of STASH_IDS) {
    const k = stashKnown(state, id);
    const D = BALANCE[id];
    // P1: in Nagasaki's cell (where the name is), where Hashima is from there.
    if (id === 'hashima' && k !== 'none' && cell === BALANCE.hashima.nagasakiCell) return t('world.stashInfo.hashima.nagasaki');
    if (k === 'rumour' && (cell === D.rumourCell || cell === D.cell)) return id === 'okinawa' ? t('world.stashInfo.okinawa.rumour', { n: cluesRead(state, id) }) : t('world.stashInfo.hashima.rumour');
    if (k !== 'exact' || cell !== D.cell) continue;
    const left = stashLeft(state, id);
    const st = state.world.stashes?.[id];
    const elites = D.elites.length - (st?.met?.length ?? 0);
    if (id === 'okinawa') return t('world.stashInfo.okinawa.exact', { ammo: Math.floor(left.ammo ?? 0).toLocaleString('ja-JP'), ears: st?.vault ? 0 : D.vault.toLocaleString('ja-JP'), elites });
    return t('world.stashInfo.hashima.exact', { n: Math.floor(stashTotalLeft(state, id)).toLocaleString('ja-JP'), elites });
  }
  return null;
}

/** L1: the landmarks per cell (names from ja.ts; one label per cell: the first name and how many more). */
let landmarkCache: { list: { cell: CellId; name: string }[]; byCell: Map<CellId, string[]> } | null = null;
function landmarkMarks(): { list: { cell: CellId; name: string }[]; byCell: Map<CellId, string[]> } {
  if (landmarkCache) return landmarkCache;
  const byCell = new Map<CellId, string[]>();
  for (const l of allLandmarks()) byCell.set(l.cell, [...(byCell.get(l.cell) ?? []), t(l.spot.id as TextKey)]);
  const list = [...byCell].map(([cell, names]) => ({ cell, name: names.length > 1 ? t('world.landmarks.more', { name: names[0]!, n: names.length - 1 }) : names[0]! }));
  return (landmarkCache = { list, byCell });
}
const VIEWS: readonly ViewMode[] = ['z', 'loot', 'pop'];

/** B1: where a conquered prefecture's name goes: its cell nearest the middle of its cells. */
const prefMiddle = new Map<number, CellId>();
function prefLabelCell(grid: StaticGrid, pref: number): CellId {
  const hit = prefMiddle.get(pref);
  if (hit !== undefined) return hit;
  const ids = prefCells(grid, pref);
  const W = grid.gridW;
  let sx = 0, sy = 0;
  for (const id of ids) {
    sx += id % W;
    sy += Math.floor(id / W);
  }
  const mx = sx / Math.max(1, ids.length);
  const my = sy / Math.max(1, ids.length);
  let best = ids[0] ?? BOSS_LAIRS[pref]?.cell ?? 0;
  let bd = Infinity;
  for (const id of ids) {
    const d = (id % W - mx) ** 2 + (Math.floor(id / W) - my) ** 2;
    if (d < bd) {
      bd = d;
      best = id;
    }
  }
  prefMiddle.set(pref, best);
  return best;
}

interface Props {
  state: GameState;
  grid: StaticGrid | null;
  actions: UiActions;
  /** MP2: the party's pins. */
  pins?: readonly Pin[];
}

export function WorldMap({ state, grid, actions, pins }: Props) {
  const [mode, setMode] = useState<ViewMode>('z');
  const [hover, setHover] = useState<CellId | null>(null);
  const [forecastOn, setForecast] = useState(false);
  const [selected, setSelected] = useState<CellId | null>(null);
  const [focus, setFocus] = useState<MapFocus>(() => ({ key: 'start', cell: state.player.cell, scale: 14 }));

  const here = state.player.cell;
  const travel = state.world.travel;
  const route = useMemo(
    () => (grid && selected !== null && selected !== here && !travel ? findRoute(grid, here, selected) : null),
    [grid, selected, here, travel],
  );
  // Fast travel (06): only between the base and outposts.
  const stations = state.world.outposts.length + (state.bosses?.bases.length ?? 0);
  const fastRoute = useMemo(
    () => (grid && selected !== null && selected !== here && !travel && isStation(state, here) && isStation(state, selected) ? findRoute(grid, here, selected, true) : null),
    // (`state` is mutated in place; the station count stands in for it)
    [grid, selected, here, travel, stations],
  );

  // V1: by jeep, when it stands in this cell.
  const jeepCell = state.world.jeep?.cell ?? -1;
  const jeepRoute = useMemo(
    () => (grid && selected !== null && selected !== here && !travel && jeepCell === here ? findRoute(grid, here, selected, 'jeep') : null),
    [grid, selected, here, travel, jeepCell],
  );
  // ... and the drive from there to the nearest pump (is there fuel left for it?).
  const techs = state.research.done.length;
  const backFuel = useMemo(
    () => (grid && jeepRoute && selected !== null ? fuelToPump(state, grid, selected) : 0),
    // (`state` is mutated in place; the station and technology counts stand in for it)
    [grid, jeepRoute, selected, stations, techs],
  );

  if (!grid || state.world.gridW !== grid.gridW) return <div class="mode-layer world" data-testid="mode-world" />;
  const cells = state.world.cells;
  // Epidemiological survey (S7a): the zombie view can show where they will be in a week.
  const canForecast = hasFlag(state, 'map.forecast');
  const forecast = canForecast && forecastOn && mode === 'z' ? forecastInfection(state, grid) : null;

  const paint = (id: CellId): string => {
    const intel = cells.intel[id] ?? 0;
    if (mode === 'pop') return popColor(grid.cells[id]!.pop0);
    if (mode === 'loot') return intel === 0 ? UNKNOWN : lootColor(intel === 1 ? Math.round(cells.loot[id]! * 4) / 4 : cells.loot[id]!);
    const z = forecast ? forecast.Z[id]! : cells.Z[id]!;
    // B1: a cell known to have none left at all (what a conquered prefecture becomes) is yellow-green.
    if (z === 0 && intel >= 1) return Z_CLEAR;
    return zColor(intel >= 2 ? z : intel === 1 ? roughly(z) : zBandValue(z));
  };

  // 07c: the base and every outpost are where ammunition is taken (B): badge + the rounds there.
  setSupplyGlyph(t('world.supplyGlyph'));
  setJeepGlyph(t('world.jeepGlyph'));
  const markers: MapMarker[] = [];
  let hereLabel = t('world.here');
  // Caches (07c): known in the cells that have been walked; one marker per cell with the count and the rounds left.
  const caches = new Map<CellId, { n: number; rounds: number }>();
  for (const sp of supplyPoints(state, undefined, grid, grid.landIds.filter((id) => cells.visited[id]))) {
    if (sp.kind !== 'cache') continue;
    const c = caches.get(sp.cell) ?? { n: 0, rounds: 0 };
    c.n++;
    c.rounds += sp.ammo;
    caches.set(sp.cell, c);
  }
  for (const [cell, c] of caches) {
    if (cell === here || cell === state.world.homeCell || outpostAt(state, cell)) continue;
    markers.push({ cell, kind: 'cache', label: t('world.cacheLabel', { n: c.n, rounds: c.rounds }), supply: true });
  }
  // O1: the hidden stashes — the rumour after one clue, the cell once it is known.
  for (const id of STASH_IDS) {
    const k = stashKnown(state, id);
    if (k === 'none') continue;
    const D = BALANCE[id];
    if (k === 'rumour') markers.push({ cell: D.rumourCell, kind: 'rumour', label: t(`world.rumour.${id}`) });
    else markers.push({ cell: D.cell, kind: 'stash', label: t(`world.stash.${id}`, { n: Math.floor(stashTotalLeft(state, id)) }), supply: id === 'okinawa' && (stashLeft(state, id).ammo ?? 0) > 0 });
  }
  for (const sp of supplyPoints(state)) {
    const o = sp.kind === 'outpost' ? outpostAt(state, sp.cell) : undefined;
    if (sp.kind === 'revival') {
      // B1: a revival base: its own marker (ammunition and fast travel, nobody lives there).
      const label = t('world.supplyLabel', { name: t('world.revival'), n: sp.ammo });
      if (sp.cell === here) hereLabel = t('world.hereAt', { place: label });
      markers.push({ cell: sp.cell, kind: 'revival', label: sp.cell === here ? undefined : label, supply: true });
      continue;
    }
    const name = sp.kind === 'home' ? t('world.home') : t(`world.outpost.tier.${o?.tier ?? 1}` as TextKey);
    // G1: an outpost's marker also says how many live there (of how many it holds) and how long its food lasts.
    const label = o ? `${t('world.supplyLabel', { name, n: sp.ammo })}・${outpostLabel(state, o)}` : t('world.supplyLabel', { name, n: sp.ammo });
    if (sp.cell === here) hereLabel = t('world.hereAt', { place: label });
    markers.push({ cell: sp.cell, kind: sp.kind === 'outpost' ? 'outpost' : 'home', label: sp.cell === here ? undefined : label, supply: true });
  }
  // E1: parties out there, told apart by what they went for (colour, dashed ring and ⚔ for a sweep).
  const parties = new Map<string, { cell: CellId; kind: 'scavenge' | 'sweep'; n: number }>();
  for (const e of state.world.expeditions) {
    const kind = e.purpose === 'sweep' ? 'sweep' : 'scavenge';
    const key = `${e.target}:${kind}`;
    const g = parties.get(key) ?? { cell: e.target, kind, n: 0 };
    g.n += e.members.length;
    parties.set(key, g);
  }
  for (const g of parties.values()) markers.push({ cell: g.cell, kind: g.kind, label: t(`world.exp.${g.kind}`, { n: g.n }) });
  // V1: the people left waiting for the jeep, and the jeep itself.
  for (const w of waitingCells(state)) markers.push({ cell: w.cell, kind: 'rescued', label: t('world.rescuedLabel', { n: w.n, days: w.days }) });
  // B1: the bosses still standing in their prefectural capitals.
  for (const [pref, id] of Object.entries(BOSS_BY_PREF)) {
    const lair = BOSS_LAIRS[Number(pref)];
    if (!lair || isBeaten(state, Number(pref)) || lair.cell === here) continue;
    markers.push({ cell: lair.cell, kind: 'boss', label: t(`boss.title.${id}` as TextKey) });
  }
  const regions = Object.keys(state.bosses?.conquered ?? {}).map((k) => ({ pref: Number(k), label: t('world.conquered', { pref: grid.prefNames[Number(k)] ?? '' }), at: prefLabelCell(grid, Number(k)) }));
  const jeep = state.world.jeep;
  if (jeep) markers.push({ cell: jeep.cell, kind: 'jeep', label: jeep.cell === here && !travel ? undefined : t('world.jeepLabel', { fuel: jeep.fuel }) });
  if (selected !== null && selected !== here) markers.push({ cell: selected, kind: 'target' });
  if (travel) markers.push({ cell: travel.to, kind: 'target' });
  // MP2: the party's pins (on the ground of an area or on a cell of this map: shown on the cell either way).
  for (const p of pins ?? []) markers.push({ cell: p.cell, kind: 'pin', label: t('pin.label', { name: p.name, kind: t(`pin.${p.kind}` as TextKey) }) });
  // MP4: the party travels together: everyone's colour on the player's marker, the names under it.
  const party = state.mp
    ? [{ id: state.player.id ?? state.mp.host, name: state.player.name ?? '', down: state.player.aim.deadT > 0 }, ...mateViews(state).filter((m) => !m.away).map((m) => ({ id: m.id, name: m.name, down: m.dead }))]
        .sort((a, b) => a.id - b.id)
        .map((p) => ({ name: p.name, color: PLAYER_COLORS[mateColour(p.id)]!, down: p.down }))
    : undefined;
  markers.push({ cell: here, kind: 'player', label: hereLabel, ...(party ? { party } : {}) });

  const shown = hover ?? selected ?? here;
  pinCell = hover ?? selected;
  const info = grid.cells[shown]!;
  const intel = intelOf(state, shown);
  const z = cells.Z[shown]!;
  const hub = info.hubId !== undefined ? grid.hubs[info.hubId] : undefined;
  const go = (fast = false, byJeep = false): void => {
    if (selected === null) return;
    actions.dispatch(byJeep ? { type: 'travel', to: selected, jeep: true } : fast ? { type: 'travel', to: selected, fast: true } : { type: 'travel', to: selected });
    setSelected(null);
  };
  // V1: what a drive to the selected cell takes (time, fuel, seats) and why it cannot be made.
  const jeepNow = jeepHere(state);
  const seats = seatsOf(state);
  const drive = jeepNow && jeepRoute
    ? { minutes: jeepRoute.minutes * travelFactor(state, 'jeep'), fuel: tripFuel(state, grid, jeepRoute.path), have: fuelOnHand(state), left: fuelAfter(state, grid, jeepRoute.path), back: backFuel }
    : null;
  const driveWhy = !drive ? null : seats.over > 0 ? 'jeepSeats' : drive.fuel > drive.have + 1e-9 ? 'noFuel' : null;
  const walkers = followers(state).length;
  const sea = grid.seaLinks?.find((l) => l.a === shown || l.b === shown);
  const outpost = outpostAt(state, shown);
  const O = BUILD.outpost;
  // Founding is offered for the selected cell (or the one the player stands in).
  const site = selected ?? here;
  const canFoundHere = site === shown && !outpost && shown !== state.world.homeCell;
  const foundReason = canFoundHere ? foundError(state, grid, shown) : null;
  const upReason = outpost ? upgradeError(state, outpost) : null;
  const nextTier = outpost && outpost.tier < 3 ? (O.tiers as readonly (typeof O.tiers)[number][])[outpost.tier]! : null;
  const free = state.colony.survivors.filter(isFit);

  return (
    <div class="mode-layer world world-map" data-testid="mode-world">
      <MapCanvas
        grid={grid}
        paint={paint}
        markers={markers}
        path={travel ? travel.path.slice(Math.floor(travel.progress)) : route?.path}
        focus={focus}
        labels
        landmarks={landmarkMarks().list}
        regions={regions}
        onHover={setHover}
        onPick={(cell) => !travel && setSelected(cell === here ? null : cell)}
      />

      <div class="map-tools panel">
        <div class="row" role="group" aria-label={t('world.view.label')}>
          {VIEWS.map((v) => (
            <button key={v} class={v === mode ? 'chip active' : 'chip'} data-testid={`view-${v}`} onClick={() => setMode(v)}>
              {t(`world.view.${v}` as TextKey)}
            </button>
          ))}
          {canForecast && mode === 'z' && (
            <button class={forecastOn ? 'chip active' : 'chip'} data-testid="view-forecast" onClick={() => setForecast(!forecastOn)}>{t('world.forecast')}</button>
          )}
        </div>
        <div class="legend">
          <span>{t('world.legend.low')}</span>
          <span class="legend-bar" style={{ background: legendGradient(mode) }} />
          <span>{t('world.legend.high')}</span>
        </div>
        <p class="legend marker-legend" data-testid="map-marker-legend">
          {(['player', 'home', 'outpost', ...((state.bosses?.bases.length ?? 0) > 0 ? ['revival'] as const : []), 'boss', 'target', 'cache', ...(jeep ? ['jeep'] as const : []), ...(waitingCells(state).length > 0 ? ['rescued'] as const : []), ...STASH_IDS.some((id) => stashKnown(state, id) !== 'none') ? ['rumour', 'stash'] as const : [], ...state.world.expeditions.length > 0 ? ['scavenge', 'sweep'] as const : []] as const).map((k) => (
            <span key={k}><i class="dot" style={{ background: MARKER_COLOR[k] }} />{t(`world.legend.${k}` as TextKey)}</span>
          ))}
          {mode === 'z' && <span data-testid="map-clear-legend"><i class="dot" style={{ background: Z_CLEAR }} />{t('world.legend.clear')}</span>}
          <span><i class="dash" />{t('world.legend.sea')}</span>
          <span data-testid="map-landmark-legend"><i class="diamond" style={{ background: LANDMARK_COLOR }} />{t('world.legend.landmark')}</span>
        </p>
        <p class="legend supply-legend" data-testid="map-supply-legend">
          <span class="supply-badge" style={{ background: SUPPLY_COLOR }}>{t('world.supplyGlyph')}</span>
          <span>{t('world.supplyLegend')}</span>
        </p>
        <div class="row">
          <button class="chip" onClick={() => setFocus({ key: `fit${Date.now()}` })}>{t('world.fit')}</button>
          <button class="chip" onClick={() => setFocus({ key: `here${Date.now()}`, cell: here, scale: 14 })}>{t('world.locate')}</button>
        </div>
      </div>

      <div class="map-info panel" data-testid="map-info">
        <h3>
          {cellName(grid, shown)}
          <small>{t(`land.${info.land}` as TextKey)}</small>
        </h3>
        <dl>
          <dt>{t('world.z')}</dt>
          <dd data-testid="info-z">
            {intel === 0 ? t(zBand(z)) : knownCount(z, intel, 'world.bodies')}
            {intel >= 2 && isCleared(z) ? `（${t('world.cleared')}）` : ''}
            {forecast ? <small data-testid="info-forecast"> {t('world.forecastNote', { day: forecast.forDay, z: knownCount(forecast.Z[shown]!, Math.max(1, intel), 'world.bodies') })}</small> : null}
          </dd>
          <dt>{t('world.h')}</dt>
          <dd>{knownCount(cells.H[shown]!, intel, 'world.people')}</dd>
          <dt>{t('world.loot')}</dt>
          <dd>{intel === 0 ? t('world.unknown') : `${Math.round((intel === 1 ? Math.round(cells.loot[shown]! * 4) / 4 : cells.loot[shown]!) * 100)}%`}</dd>
          <dt>{t('world.danger')}</dt>
          <dd>{intel === 0 ? t('world.unknown') : `${Math.round(dangerOf(intel === 1 ? roughly(z) : z) * 100)}%`}</dd>
          <dt>{t('world.pop0')}</dt>
          <dd>{t('world.people', { n: fmt(info.pop0) })}</dd>
          <dt>{t('world.intel')}</dt>
          <dd>{t(`world.intel.${intel}` as TextKey)}</dd>
          {shown === state.world.homeCell && (
            <>
              <dt>{t('world.horde')}</dt>
              <dd>{fmt(state.world.hordeMeter)}</dd>
            </>
          )}
        </dl>
        {info.real && <RealFacts facts={info.real} />}
        {stashInfo(state, shown) && <p class="help" data-testid="info-stash">{stashInfo(state, shown)}</p>}
        {landmarkMarks().byCell.has(shown) && <p class="help" data-testid="info-landmarks">{t('world.landmarks', { names: landmarkMarks().byCell.get(shown)!.join('・') })}</p>}
        {hub && <p class="help">{t('world.hub', { name: hub.name })}</p>}
        {sea && <p class="help">{t('world.sea', { name: sea.name })}</p>}
        <BossInfo state={state} grid={grid} cell={shown} />

        {outpost && (
          <div class="outpost" data-testid="outpost-info" data-tier={outpost.tier} data-ammo={outpost.ammo}>
            <b>{t('world.outpost')}</b>
            <span>
              {t('world.outpost.info', { tier: t(`world.outpost.tier.${outpost.tier}` as TextKey), ammo: Math.floor(outpost.ammo), cap: O.tiers[outpost.tier - 1]!.ammoCap, n: outpost.garrison.length, def: Math.round(outpostDefense(state, outpost)) })}
            </span>
            <span class="help" data-testid="outpost-label" data-n={outpost.garrison.length} data-cap={outpostCap(outpost, state)}>{outpostLabel(state, outpost)}</span>
            <button
              data-testid="outpost-open"
              onClick={() => {
                requestOutpostScreen(outpost.id);
                actions.toggleMode('command');
              }}
            >
              {t('outpost.open')}
            </button>
            {!isPresent(state, outpost) && <span class="help">{t('outpost.notPresent')}</span>}
            {outpost.convoy && <span class="help">{t('world.outpost.convoy', { day: outpost.convoy.day, ammo: outpost.convoy.ammo })}</span>}
            {garrisonOf(state, outpost).map((s) => (
              <span class="who" key={s.id}>
                {s.name}
                <button class="chip" onClick={() => actions.dispatch({ type: 'assignGarrison', survivor: s.id, outpost: null })}>{t('world.outpost.recall')}</button>
              </span>
            ))}
            {free.length > 0 && (
              <select
                data-testid="outpost-post"
                value=""
                onChange={(e) => {
                  const id = Number((e.target as HTMLSelectElement).value);
                  if (id) actions.dispatch({ type: 'assignGarrison', survivor: id, outpost: outpost.id });
                }}
              >
                <option value="">{t('world.outpost.pick')}</option>
                {free.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}（{t('world.outpost.post')}）</option>
                ))}
              </select>
            )}
            {nextTier && (
              <button data-testid="outpost-upgrade" disabled={upReason !== null} title={upReason ? tk(`reject.${upReason}`) : ''} onClick={() => actions.dispatch({ type: 'upgradeOutpost', id: outpost.id })}>
                {t('world.outpost.upgrade', { tier: t(`world.outpost.tier.${outpost.tier + 1}` as TextKey), ears: nextTier.ears, items: costText(nextTier.cost), n: nextTier.garrison })}
              </button>
            )}
            {upReason && nextTier && <span class="help">{tk(`reject.${upReason}`)}</span>}
          </div>
        )}
        {canFoundHere && (
          <div class="outpost">
            <button data-testid="outpost-found" disabled={foundReason !== null} onClick={() => actions.dispatch({ type: 'foundOutpost', cell: shown })}>
              {t('world.outpost.found', { ears: O.tiers[0].ears, items: costText(O.tiers[0].cost) })}
            </button>
            {foundReason && <span class="help" data-testid="outpost-reason">{tk(`reject.${foundReason}`)}</span>}
          </div>
        )}

        {travel ? (
          <p class="status" data-testid="travel-status">
            {t('world.travelling', { name: cellName(grid, travel.to), time: formatDuration(travelMinutesLeft(state, grid)) })}
          </p>
        ) : selected !== null && selected !== here ? (
          <div class="route">
            {route ? (
              <>
                <p class="status" data-testid="route-info">{t('world.route', { cells: route.path.length - 1, time: formatDuration(route.minutes * travelFactor(state)) })}</p>
                {/* V1: by jeep when it stands here: the time, the fuel and the seats */}
                {drive && (
                  <>
                    <button class={driveWhy ? '' : 'primary'} data-testid="travel-jeep" disabled={driveWhy !== null} data-fuel={drive.fuel} data-minutes={Math.round(drive.minutes)} onClick={() => go(false, true)}>
                      {t(state.mp ? 'world.proposeJeep' : 'world.jeepGo', { time: formatDuration(drive.minutes), fuel: drive.fuel })}
                    </button>
                    <p class="help jeep-line" data-testid="jeep-info" data-have={drive.have} data-seats={seats.crew + seats.riding}>
                      {t('world.jeepInfo', { have: drive.have, tank: jeepTank(state), n: seats.crew + seats.riding, seats: jeepSeats(state) })}
                    </p>
                    {driveWhy === 'noFuel' && <p class="error" data-testid="jeep-nofuel">{t('world.jeepNoFuel', { need: drive.fuel, have: drive.have })}</p>}
                    {driveWhy === 'jeepSeats' && <p class="error" data-testid="jeep-over">{t('world.jeepOver', { n: seats.crew, seats: jeepSeats(state) })}</p>}
                    {!driveWhy && seats.rescued > seats.riding && <p class="error" data-testid="jeep-short">{t('world.jeepShort', { n: seats.rescued - seats.riding, days: rescueWaitDays(state) })}</p>}
                    {!driveWhy && drive.back > drive.left + 1e-9 && <p class="error" data-testid="jeep-return" data-left={drive.left} data-back={drive.back}>{t('world.jeepReturn', { left: drive.left, back: drive.back })}</p>}
                  </>
                )}
                {/* MP3: in a room the party only moves together — the button asks everyone */}
                <button class={drive && !driveWhy ? '' : 'primary'} data-testid="travel-go" onClick={() => go()}>
                  {state.mp ? t('world.propose') : drive || jeep ? t('world.walkGo', { time: formatDuration(route.minutes * travelFactor(state)) }) : t('world.go')}
                </button>
                {drive && <p class="help" data-testid="jeep-stays">{t('world.jeepStays')}</p>}
                {!drive && jeep && jeep.cell !== here && <p class="help" data-testid="jeep-away">{t('world.jeepAway', { name: cellName(grid, jeep.cell), fuel: jeep.fuel })}{jeepCan(state) > 0 ? ` ${t('world.jeepCan', { can: JEEP.can })}` : ''}</p>}
                {walkers > 0 && <p class="help" data-testid="rescued-note">{t('world.rescuedNote', { n: walkers })}</p>}
                {fastRoute && <button data-testid="travel-fast" onClick={() => go(true)}>{t(state.mp ? 'world.proposeFast' : 'world.fast', { time: formatDuration(fastRoute.minutes * travelFactor(state, true)) })}</button>}
                {state.mp && <p class="help" data-testid="travel-together">{t('world.together')}</p>}
              </>
            ) : (
              <p class="error" data-testid="route-info">{t('world.noRoute')}</p>
            )}
            <button onClick={() => setSelected(null)}>{t('world.cancel')}</button>
          </div>
        ) : (
          <p class="help">{t('world.hint')}</p>
        )}
      </div>
    </div>
  );
}

/** B1: the prefecture's boss (in its capital's cell) and how the clearing of a beaten one is going. */
function BossInfo({ state, grid, cell }: { state: GameState; grid: StaticGrid; cell: CellId }) {
  const pref = grid.cells[cell]?.pref ?? 0;
  const id = BOSS_BY_PREF[pref];
  const sweep = sweepInfo(state, grid, pref);
  const lair = BOSS_LAIRS[pref];
  const lines: string[] = [];
  if (id && lair && lair.cell === cell) lines.push(t(isBeaten(state, pref) ? 'info.bossBeaten' : 'info.boss', { name: t(`boss.title.${id}` as TextKey) }));
  if (revivalAt(state, cell)) lines.push(t('world.revival'));
  if (sweep) lines.push(sweep.conquered ? t('info.conquered', { pref: grid.prefNames[pref] ?? '' }) : t('info.sweep', { cleared: sweep.cleared, total: sweep.total, days: sweep.daysLeft }));
  if (lines.length === 0) return null;
  return (
    <p class="help boss-info" data-testid="info-boss" data-pref={pref} data-cleared={sweep?.cleared ?? ''} data-total={sweep?.total ?? ''} data-conquered={sweep?.conquered ? 1 : 0}>
      {lines.join('・')}
    </p>
  );
}

/** R0: what the real map says about the cell (municipality, station, airports, facilities, SDF, area data). */
function RealFacts({ facts }: { facts: CellFacts }) {
  const lines: string[] = [];
  if (facts.muni) lines.push(t('world.real.muni', { name: facts.muni, grade: t(`world.real.town.${facts.town}` as TextKey) }));
  if (facts.station) lines.push(t('world.real.station', { name: facts.station.name, grade: t(`world.real.station.${facts.station.grade}` as TextKey) }));
  for (const a of facts.airports ?? []) lines.push(t('world.real.airport', { name: a.name, size: t(`world.real.airport.${a.size}` as TextKey) }));
  for (const s of facts.sdf ?? []) lines.push(t('world.real.sdf', { name: s.name }));
  lines.push(t('world.real.facilities', { schools: facts.schools, hospitals: facts.hospitals, police: facts.police, fire: facts.fire }));
  lines.push(t('world.real.elev', { m: fmt(facts.elev) }));
  if (facts.area) lines.push(t('world.real.area'));
  return (
    <div class="real-facts" data-testid="real-facts">
      {lines.map((l, i) => (
        <p class="help" key={i}>{l}</p>
      ))}
    </div>
  );
}
