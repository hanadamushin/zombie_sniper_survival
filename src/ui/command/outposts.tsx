// G1: the outpost screen — the command layer's "駐屯地" tab and the strategic map's outpost panel.
// How many live there and how many it holds, its stores, its facilities and what is going up, the
// split by role, the residents, its tier, hiring on the spot and moving people. Only moving people
// works from anywhere; everything else wants the player in the outpost's cell (greyed out otherwise,
// with the reason). Reads GameState, sends commands.

import { useState } from 'preact/hooks';
import { usePartnerConfirm } from './confirm.tsx';
import type { GameState, Outpost, StaticGrid } from '../../core/types.ts';
import { BUILD } from '../../data/buildings.ts';
import { FACILITIES, FACILITY_IDS, OUTPOST, OUTPOST_RES, OUTPOST_ROLES, type OutpostRole } from '../../data/outposts.ts';
import { askedWage, homePopulation, isFit, populationCap, signingFee } from '../../sim/colony/survivors.ts';
import { facilityError, outpostFoodDays, roleCounts } from '../../sim/world/autonomy.ts';
import { ammoCap, facilityCount, garrisonOf, inbound, isPresent, outpostCap, outpostDefense, stockOf, storeCap, watchRange } from '../../sim/world/garrison.ts';
import { upgradeError } from '../../sim/world/outposts.ts';
import { cellDistance } from '../../sim/world/grid.ts';
import { t, type TextKey } from '../i18n/ja.ts';
import type { UiActions } from '../store.ts';
import { cellName } from '../world/info.ts';
import { costText } from './build.tsx';
import { num, tk } from './format.ts';

interface Props {
  state: GameState;
  actions: UiActions;
  grid: StaticGrid | null;
}

/** The outpost to show when the command layer opens next (the strategic map's "駐屯地の画面"). */
let requested: number | null = null;
export function requestOutpostScreen(id: number): void {
  requested = id;
}
/** Read (once) whether an outpost screen was asked for: the command panel opens on that tab. */
export function outpostScreenRequested(): boolean {
  return requested !== null;
}

const tierName = (o: Outpost): string => t(`world.outpost.tier.${o.tier}` as TextKey);

/** "n/cap人・食料d日" — the outposts' markers on the strategic map and the list in the command layer. */
export function outpostLabel(state: GameState, o: Outpost): string {
  const n = o.garrison.length;
  const cap = outpostCap(o, state);
  const days = outpostFoodDays(state, o);
  return Number.isFinite(days) ? t('outpost.marker', { n, cap, d: num(Math.floor(days * 10) / 10) }) : t('outpost.markerEmpty', { n, cap });
}

/** The command layer's tab: every outpost, and the screen of the chosen one (the one the player stands in first). */
export function OutpostsTab({ state, actions, grid }: Props) {
  const list = state.world.outposts;
  const here = list.find((o) => isPresent(state, o));
  const [sel, setSel] = useState<number | null>(() => {
    const id = requested;
    requested = null;
    return id ?? here?.id ?? list[0]?.id ?? null;
  });
  const o = list.find((x) => x.id === sel) ?? here ?? list[0];
  const cap = populationCap(state);
  return (
    <div class="rows" data-testid="outposts-tab">
      <p class="note" data-testid="home-pop">{cap < 1000 ? t('outpost.homeCap', { n: homePopulation(state), cap }) : ''}</p>
      {list.length === 0 && <p class="empty">{t('outpost.none')}</p>}
      {list.length > 0 && (
        <div class="outpost-list">
          {list.map((x) => (
            <button key={x.id} class={x === o ? 'chip active' : 'chip'} data-testid={`outpost-pick-${x.id}`} onClick={() => setSel(x.id)}>
              {grid ? cellName(grid, x.cell) : x.cell} <small>{outpostLabel(state, x)}</small>
            </button>
          ))}
        </div>
      )}
      {o && <OutpostScreen state={state} actions={actions} grid={grid} o={o} />}
    </div>
  );
}

/** Split the other roles so that the four still make 100 when one changes. */
function rebalance(roles: Record<OutpostRole, number>, role: OutpostRole, value: number): Record<OutpostRole, number> {
  const v = Math.max(0, Math.min(100, value));
  const rest = OUTPOST_ROLES.filter((r) => r !== role);
  const restSum = rest.reduce((s, r) => s + roles[r], 0);
  const next = { ...roles, [role]: v };
  for (const r of rest) next[r] = restSum > 0 ? (roles[r] / restSum) * (100 - v) : (100 - v) / rest.length;
  return next;
}

const PRESETS: Record<string, Record<OutpostRole, number>> = {
  balanced: { ...OUTPOST.defaultRoles },
  guard: { defense: 60, food: 25, scavenge: 10, build: 5 },
  grow: { defense: 20, food: 30, scavenge: 25, build: 25 },
  supply: { defense: 25, food: 30, scavenge: 40, build: 5 },
};

export function OutpostScreen({ state, actions, grid, o }: Props & { o: Outpost }) {
  const present = isPresent(state, o);
  const people = garrisonOf(state, o);
  const cap = outpostCap(o, state);
  const coming = inbound(state, o);
  const days = outpostFoodDays(state, o);
  const def = outpostDefense(state, o);
  const O = BUILD.outpost;
  const roles = o.roles ?? OUTPOST.defaultRoles;
  const counts = roleCounts(state, o);
  const lockTitle = present ? '' : t('outpost.notPresent');
  const name = grid ? cellName(grid, o.cell) : String(o.cell);
  const others = state.world.outposts.filter((x) => x !== o);
  const free = state.colony.survivors.filter(isFit);
  // N1: moving the partner to an outpost asks first.
  const [ask, confirmBox] = usePartnerConfirm();
  const nextTier = o.tier < 3 ? (O.tiers as readonly (typeof O.tiers)[number][])[o.tier]! : null;
  const upReason = upgradeError(state, o);
  const reach = Math.max(1, watchRange(o));
  const nearby = grid ? state.colony.candidates.filter((s) => s.fromCell !== undefined && cellDistance(grid, s.fromCell, o.cell) <= reach) : [];
  const ears = state.colony.stock.ears + (state.player.inv.ears ?? 0);
  const report = o.report;
  const hungry = (o.hungryDays ?? 0) > 0;
  return (
    <div class="outpost-screen" data-testid="outpost-screen" data-id={o.id} data-present={present} data-n={people.length} data-cap={cap} data-tier={o.tier}>
      <h3>{t('outpost.title', { name, tier: tierName(o) })}</h3>
      <p class="note">
        <span data-testid="outpost-people">{t('outpost.people', { n: people.length, cap })}</span>
        {coming > 0 ? t('outpost.incoming', { n: coming }) : ''}
        {Number.isFinite(days) ? `・${t('outpost.foodDays', { d: num(days) })}` : ''}
      </p>
      <p class="note">
        {t('outpost.defense', { def: Math.round(def), fall: Math.round(def * O.fallFactor) })}
        {(o.threat ?? 0) >= 1 ? `・${t('outpost.threat', { n: Math.round(o.threat ?? 0) })}` : ''}
        {watchRange(o) > 0 ? `・${t('outpost.watch', { n: watchRange(o) })}` : ''}
      </p>
      {hungry && <p class="warn" data-testid="outpost-hungry">{t('outpost.warnHungry', { n: OUTPOST.withdrawDays })}</p>}
      {report?.danger && <p class="warn" data-testid="outpost-danger">{t('outpost.warnDanger')}</p>}
      {people.length === 0 && <p class="warn">{o.fallenDay !== undefined ? t('outpost.warnFallen') : t('outpost.warnEmpty')}</p>}
      {!present && <p class="help" data-testid="outpost-locked">{t('outpost.notPresent')}</p>}

      <div class="stock-strip outpost-stock" data-testid="outpost-stock">
        {OUTPOST_RES.map((r) => (
          <span key={r} data-res={r} data-amount={stockOf(o, r)} data-low={r === 'food' && days < 1}>
            {t(`res.${r}` as TextKey)} <b>{num(stockOf(o, r))}</b><small>/{num(storeCap(o, r))}</small>
          </span>
        ))}
        <span data-res="ammo" data-amount={o.ammo}>{t('res.ammo')} <b>{Math.floor(o.ammo)}</b><small>/{ammoCap(o)}</small></span>
      </div>

      <h4>{t('outpost.facilities')}</h4>
      <p class="note" data-testid="outpost-building">
        {o.building ? t('outpost.building', { name: tk(`outpost.fac.${o.building.id}`), pct: Math.floor((o.building.work / FACILITIES[o.building.id].work) * 100) }) : t('outpost.buildingNone')}
        {'　'}
        {(o.priority ?? []).length > 0 ? t('outpost.priority', { list: o.priority!.map((f) => tk(`outpost.fac.${f}`)).join('→') }) : t('outpost.priorityNone')}
      </p>
      <div class="rows outpost-facilities">
        {FACILITY_IDS.map((id) => {
          const F = FACILITIES[id];
          const max = F.max[o.tier - 1]!;
          const err = facilityError(state, o, id);
          const n = F.beds ?? F.defense ?? F.buildMul ?? F.healMul ?? (F.eatMul !== undefined ? Math.round((1 - F.eatMul) * 100) : id === 'store' ? OUTPOST.storeAmmo : 1);
          const desc = tk(`outpost.fac.${id}.desc`, { n, m: F.moraleDay ?? 0 });
          const locked = err === 'locked';
          return (
            <div class="fac-row" key={id} data-testid={`fac-${id}`} data-count={facilityCount(o, id)} data-locked={locked}>
              <span class="who"><b>{tk(`outpost.fac.${id}`)}</b> {t('outpost.facCount', { n: facilityCount(o, id), max })}</span>
              <small>{locked && F.tech ? t('outpost.facLocked', { tech: tk(`tech.${F.tech}`) }) : `${desc}・${t('outpost.facCost', { items: costText(F.cost), work: F.work })}`}</small>
              <button
                class="chip"
                data-testid={`fac-first-${id}`}
                disabled={!present || locked || facilityCount(o, id) >= max}
                title={lockTitle || (err ? tk(`reject.${err}`) : '')}
                onClick={() => actions.dispatch({ type: 'outpostPriority', id: o.id, order: [id, ...(o.priority ?? []).filter((f) => f !== id)] })}
              >
                {t('outpost.priorityAdd')}
              </button>
            </div>
          );
        })}
      </div>
      {(o.priority ?? []).length > 0 && (
        <button class="chip" disabled={!present} title={lockTitle} onClick={() => actions.dispatch({ type: 'outpostPriority', id: o.id, order: [] })}>{t('outpost.priorityClear')}</button>
      )}

      <h4>{t('outpost.roles')}</h4>
      <p class="help">{t('outpost.rolesHelp')}</p>
      <div class="tech-alloc outpost-roles" data-testid="outpost-roles">
        {OUTPOST_ROLES.map((r) => (
          <label key={r} data-role={r} data-share={Math.round(roles[r])} title={tk(`outpost.role.${r}.desc`)}>
            <span class="cat">{tk(`outpost.role.${r}`)} <b>{Math.round(roles[r])}%</b></span>
            <input
              type="range" min="0" max="100" step="5" value={Math.round(roles[r])} disabled={!present} title={lockTitle} data-testid={`role-${r}`}
              onChange={(e) => actions.dispatch({ type: 'outpostRoles', id: o.id, roles: rebalance(roles, r, Number((e.target as HTMLInputElement).value)) })}
            />
          </label>
        ))}
      </div>
      <div class="outpost-presets">
        {Object.entries(PRESETS).map(([k, v]) => (
          <button key={k} class="chip" data-testid={`role-preset-${k}`} disabled={!present} title={lockTitle} onClick={() => actions.dispatch({ type: 'outpostRoles', id: o.id, roles: v })}>
            {OUTPOST_ROLES.map((r) => `${tk(`outpost.role.${r}`)}${v[r]}`).join(' ')}
          </button>
        ))}
      </div>
      <p class="note" data-testid="outpost-roles-now">{t('outpost.rolesNow', counts)}</p>

      <h4>{t('outpost.residents')}</h4>
      <div class="rows">
        {people.map((s) => (
          <div class="row-card" key={s.id} data-testid="resident-row" data-role={s.role ?? 'defense'} data-status={s.status}>
            <div class="who"><b>{s.name}</b></div>
            <span class="status">{s.status === 'injured' ? t('outpost.injured') : t('outpost.resident', { role: tk(`outpost.role.${s.role ?? 'defense'}`), hp: Math.round(s.hp), morale: Math.round(s.morale) })}</span>
            <div class="act">
              <select
                data-testid={`move-${s.id}`}
                value=""
                onChange={(e) => {
                  const v = (e.target as HTMLSelectElement).value;
                  if (v) ask(v === 'home' ? 'party' : 'outpost', v === 'home' ? [] : [s], () => actions.dispatch({ type: 'assignGarrison', survivor: s.id, outpost: v === 'home' ? null : Number(v) }));
                }}
              >
                <option value="">{t('outpost.moveTo')}</option>
                <option value="home">{t('outpost.moveHome')}</option>
                {others.map((x) => <option key={x.id} value={x.id}>{t('outpost.moveOther', { name: grid ? cellName(grid, x.cell) : String(x.cell) })}</option>)}
              </select>
            </div>
          </div>
        ))}
      </div>
      {free.length > 0 && (
        <select
          data-testid="outpost-send"
          value=""
          title={t('outpost.sendHelp')}
          onChange={(e) => {
            const id = Number((e.target as HTMLSelectElement).value);
            if (id) ask('outpost', [free.find((x) => x.id === id)], () => actions.dispatch({ type: 'assignGarrison', survivor: id, outpost: o.id }));
          }}
        >
          <option value="">{t('outpost.sendHere')}</option>
          {free.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      )}
      {confirmBox}
      <p class="help">{t('outpost.sendHelp')}</p>

      {nextTier && (
        <>
          <button data-testid="outpost-screen-upgrade" disabled={upReason !== null} title={upReason ? tk(`reject.${upReason}`) : ''} onClick={() => actions.dispatch({ type: 'upgradeOutpost', id: o.id })}>
            {t('world.outpost.upgrade', { tier: t(`world.outpost.tier.${o.tier + 1}` as TextKey), ears: nextTier.ears, items: costText(nextTier.cost), n: nextTier.garrison })}
          </button>
          {upReason && upReason !== 'notPresent' && <span class="help">{tk(`reject.${upReason}`)}</span>}
        </>
      )}

      <h4>{t('outpost.hire')}</h4>
      {nearby.length === 0 && <p class="empty">{t('outpost.hireNone')}</p>}
      {nearby.map((s) => (
        <div class="row-card" key={s.id} data-testid="outpost-candidate">
          <div class="who"><b>{s.name}</b> <span class="trait">{tk(`trait.${s.trait}`)}</span></div>
          <span class="wage">{t('cmd.wage', { n: askedWage(state, s) })}</span>
          <button class="primary" data-testid={`outpost-hire-${s.id}`} disabled={!present || people.length + coming >= cap || ears < signingFee(s, state)} title={lockTitle} onClick={() => actions.dispatch({ type: 'outpostHire', id: o.id, candidate: s.id })}>
            {t('outpost.hireBtn', { n: signingFee(s, state) })}
          </button>
        </div>
      ))}

      {report && (
        <p class="note" data-testid="outpost-report">
          {t('outpost.report', { food: num(report.food), eaten: num(report.eaten), build: num(report.build), attack: Math.round(report.attack), kills: report.kills })}
          {Object.keys(report.haul).length > 0 ? `・${t('outpost.haul', { items: Object.entries(report.haul).map(([r, n]) => `${tk(`res.${r}`)} ${num(n ?? 0)}`).join('、') })}` : ''}
          {report.held ? `・${t('outpost.reportHeld')}` : ''}
          {report.fell ? `・${t('outpost.reportFell')}` : ''}
        </p>
      )}
    </div>
  );
}
