// Pause menu (08): resume, save slots, the firing range, settings and the in-game help.

import { useEffect, useState } from 'preact/hooks';
import { AUTO_SLOT, type SaveMeta } from '../../core/save.ts';
import type { GameState, JobId, ZombieKind } from '../../core/types.ts';
import { BALANCE } from '../../data/balance.ts';
import { CONQUEST } from '../../data/bosses/index.ts';
import { ZOMBIES } from '../../data/zombies.ts';
import { WEAPON_ORDER } from '../../data/weapons.ts';
import { resetSettings, settings, SETTINGS_LIMITS, updateSettings, type Settings } from '../../settings.ts';
import { tk } from '../command/format.ts';
import { formatClock, t, type TextKey } from '../i18n/ja.ts';
import type { UiActions } from '../store.ts';
import { saveSummary, slotLabel } from './TitleScreen.tsx';
import { CreditsPanel } from './Credits.tsx';
import { BindingsPanel } from './Bindings.tsx';
import { prefecturesNeeded } from '../../sim/research/victory.ts';
import { partnerOf } from '../../sim/colony/partner.ts';
import { PartnerNow } from './PartnerFace.tsx';
import { LookPicker } from './Rest.tsx';

/** Controls listed in the help (07b: includes the keyboard-only way to aim and shoot). */
export const HELP_KEYS: readonly TextKey[] = ['help.move', 'help.look', 'help.scope', 'help.fire', 'help.breath', 'help.zoom', 'help.zero', 'help.stance', 'help.reload', 'help.knife', 'help.weapons', 'help.interact', 'help.resupply', 'help.companions', 'help.jeep', 'help.outposts', 'help.layers', 'help.layers2', 'help.time', 'help.mpVote', 'help.modifier', 'help.menu'];

/** The controls list, worded for the device used last (I1: a line can be empty for one device). */
export function HelpKeys({ testId }: { testId?: string }) {
  return (
    <ul class="help keys" data-testid={testId} style={testId ? undefined : { gridColumn: '1 / -1' }}>
      {HELP_KEYS.map((k) => [k, t(k)] as const).filter(([, text]) => text !== '').map(([k, text]) => <li key={k}>{text}</li>)}
    </ul>
  );
}

type MenuTab = 'game' | 'settings' | 'help' | 'credits';

export function MenuOverlay({ state, actions }: { state: GameState; actions: UiActions }) {
  const range = state.flags.range === true;
  const [tab, setTab] = useState<MenuTab>('game');
  return (
    <div class="mode-layer menu" data-testid="mode-menu">
      <div class="panel menu-panel">
        <h2>{t('menu.title')}<small class="note"> — {t(state.mp ? 'menu.notPaused' : 'menu.paused')}</small></h2>
        <div class="menu-tabs" role="tablist">
          {(['game', 'settings', 'help', 'credits'] as const).map((x) => (
            <button key={x} class={x === tab ? 'active' : ''} data-testid={`menu-tab-${x}`} onClick={() => setTab(x)}>{t(`menu.tab.${x}` as TextKey)}</button>
          ))}
        </div>
        {tab === 'game' && <GameTab state={state} actions={actions} range={range} />}
        {tab === 'settings' && <SettingsPanel actions={actions} state={state} />}
        {tab === 'help' && <HelpPanel />}
        {tab === 'credits' && <CreditsPanel />}
      </div>
    </div>
  );
}

function GameTab({ actions, range, state }: { state: GameState; actions: UiActions; range: boolean }) {
  const [message, setMessage] = useState('');
  const [metas, setMetas] = useState<SaveMeta[]>([]);
  const refresh = (): void => void actions.listSaves().then(setMetas, () => setMetas([]));
  useEffect(refresh, [actions]);
  const save = (slot: string): void => {
    void actions.saveSlot(slot).then((ok) => {
      setMessage(t(ok ? 'menu.saved' : 'menu.saveFailed'));
      refresh();
    });
  };
  const slots = Array.from({ length: BALANCE.save.manualSlots }, (_, i) => `slot${i + 1}`);
  return (
    <>
      <button class="primary" data-testid="menu-resume" onClick={() => actions.toggleMode('menu')}>{t('menu.resume')}</button>
      {state.mp && !state.flags.defeat && <MpSave state={state} actions={actions} />}
      {!range && !state.flags.defeat && !state.mp && (
        <>
          <h3>{t('menu.save')}</h3>
          <div class="slots">
            {slots.map((slot) => {
              const meta = metas.find((m) => m.slot === slot);
              return (
                <button key={slot} data-testid={`save-${slot}`} onClick={() => save(slot)}>
                  <b>{slotLabel(slot)}</b>
                  <small>{meta ? `${saveSummary(meta)}（${t('menu.overwrite')}）` : t('menu.empty')}</small>
                </button>
              );
            })}
          </div>
          {metas.some((m) => m.slot === AUTO_SLOT) && <p class="note">{slotLabel(AUTO_SLOT)}: {saveSummary(metas.find((m) => m.slot === AUTO_SLOT)!)}</p>}
        </>
      )}
      <p class="status" data-testid="menu-status">{message}</p>
      {/* Firing range (07b): from a game it is a detour — the game waits and is resumed afterwards. */}
      {!range && !state.mp && <button data-testid="menu-range" onClick={() => actions.openRange()}>{t('menu.range')}</button>}
      {range && state.flags.rangeReturn === true && <button data-testid="menu-leave-range" onClick={() => actions.leaveRange()}>{t('menu.leaveRange')}</button>}
      <button data-testid="menu-title" onClick={() => actions.quitToTitle()}>{t('menu.toTitle')}</button>
      <h3>{t('help.title')}</h3>
      <HelpKeys testId="menu-help" />
    </>
  );
}

/** MP4: the multiplayer save — the host writes it (one per browser); a guest is told where it lives. */
function MpSave({ state, actions }: { state: GameState; actions: UiActions }) {
  const host = state.player.id === state.mp?.host;
  const [last, setLast] = useState<SaveMeta | null>(null);
  const [note, setNote] = useState('');
  const refresh = (): void => void actions.mp?.saved().then(setLast, () => setLast(null));
  useEffect(refresh, [actions]);
  if (!host) {
    return (
      <>
        <h3>{t('mp.saveTitle')}</h3>
        <p class="note" data-testid="mp-save-guest">{t('mp.saveGuestNote')}</p>
      </>
    );
  }
  const save = (): void => {
    void actions.saveSlot('mp').then((ok) => {
      setNote(t(ok ? 'menu.saved' : 'menu.saveFailed'));
      refresh();
    });
  };
  return (
    <>
      <h3>{t('mp.saveTitle')}</h3>
      <div class="slots">
        <button data-testid="save-mp" onClick={save}>
          <b>{t('mp.saveHost')}</b>
          {last && <small>{t('mp.saveLast', { day: last.day, clock: formatClock(last.minute) })}</small>}
        </button>
      </div>
      <p class="note">{t('mp.saveAuto')}</p>
      {note && <p class="status" data-testid="mp-save-status">{note}</p>}
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------------------------

function Slider({ id, label, value, min, max, step, format, onInput }: { id: string; label: string; value: number; min: number; max: number; step: number; format: (v: number) => string; onInput(v: number): void }) {
  return (
    <>
      <label for={id}>{label}</label>
      <div class="ctl">
        <input id={id} data-testid={id} type="range" min={min} max={max} step={step} value={value} onInput={(e) => onInput(Number((e.target as HTMLInputElement).value))} />
        <output>{format(value)}</output>
      </div>
    </>
  );
}
const pct = (v: number): string => `${Math.round(v * 100)}%`;
const times = (v: number): string => `×${v.toFixed(2)}`;

/** Whether sound is playing, and a button that makes some (and wakes the audio up). */
function AudioCheck({ actions }: { actions?: UiActions }) {
  const [state, setState] = useState(() => actions?.audioState?.() ?? 'none');
  useEffect(() => {
    const id = window.setInterval(() => setState(actions?.audioState?.() ?? 'none'), 500);
    return () => window.clearInterval(id);
  }, [actions]);
  const key = state === 'running' ? 'set.audio.running' : state === 'none' ? 'set.audio.none' : 'set.audio.suspended';
  return (
    <>
      <label>{t('set.audio.state')}</label>
      <div class="ctl">
        <span class={state === 'running' ? 'level-good' : 'level-warn'} data-testid="set-audio-state" data-state={state}>{t(key)}</span>
        <button class="chip" data-testid="set-audio-test" onClick={() => { actions?.audioTest?.(); window.setTimeout(() => setState(actions?.audioState?.() ?? 'none'), 100); }}>{t('set.audio.test')}</button>
      </div>
    </>
  );
}

export function SettingsPanel({ actions, state }: { actions?: UiActions; state?: GameState }) {
  const [, force] = useState(0);
  const set = (patch: Parameters<typeof updateSettings>[0]): void => {
    updateSettings(patch);
    force((n) => n + 1);
  };
  const s: Settings = settings;
  const L = SETTINGS_LIMITS;
  return (
    <div class="settings" data-testid="settings">
      <h3>{t('set.controls')}</h3>
      <Slider id="set-mouse" label={t('set.mouseSens')} value={s.mouseSens} {...L.mouseSens} format={times} onInput={(v) => set({ mouseSens: v })} />
      <Slider id="set-keylook" label={t('set.keyLook')} value={s.keyLookSpeed} {...L.keyLookSpeed} format={times} onInput={(v) => set({ keyLookSpeed: v })} />
      <label>{t('set.scopeMode')}</label>
      <div class="ctl" role="group">
        {(['hold', 'toggle'] as const).map((m) => (
          <button key={m} class={s.scopeMode === m ? 'chip active' : 'chip'} data-testid={`set-scope-${m}`} onClick={() => set({ scopeMode: m })}>{t(`set.scope.${m}` as TextKey)}</button>
        ))}
      </div>
      <Slider id="set-fov" label={t('set.fov')} value={s.fov} {...L.fov} format={(v) => `${Math.round(v)}°`} onInput={(v) => set({ fov: v })} />

      <h3>{t('set.audio')}</h3>
      <AudioCheck actions={actions} />
      {(['master', 'sfx', 'ambience', 'ui'] as const).map((k) => (
        <Slider key={k} id={`set-vol-${k}`} label={t(`set.vol.${k}` as TextKey)} value={s.volume[k]} min={0} max={1} step={0.05} format={pct} onInput={(v) => set({ volume: { [k]: v } })} />
      ))}

      <h3>{t('set.quality')}</h3>
      <Slider id="set-view" label={t('set.viewDistance')} value={s.viewDistance} {...L.viewDistance} format={(v) => `${Math.round(800 * v)}m`} onInput={(v) => set({ viewDistance: v })} />
      <label>{t('set.autoRes')}</label>
      <div class="ctl">
        <input type="checkbox" data-testid="set-autores" checked={s.autoResolution} onChange={(e) => set({ autoResolution: (e.target as HTMLInputElement).checked })} />
        <span class="note">{t('set.autoResNote')}</span>
      </div>
      {!s.autoResolution && <Slider id="set-scale" label={t('set.scale')} value={s.renderScale} {...L.renderScale} format={pct} onInput={(v) => set({ renderScale: v })} />}
      <label>{t('set.shadows')}</label>
      <span class="note">{t('set.shadowsNote')}</span>

      {state && actions && <PartnerLookSetting state={state} actions={actions} />}

      <h3>{t('set.display')}</h3>
      <label>{t('set.hints')}</label>
      <div class="ctl"><input type="checkbox" data-testid="set-hints" checked={s.hints} onChange={(e) => set({ hints: (e.target as HTMLInputElement).checked })} /></div>
      <label>{t('set.perf')}</label>
      <div class="ctl"><input type="checkbox" data-testid="set-perf" checked={s.showPerf} onChange={(e) => set({ showPerf: (e.target as HTMLInputElement).checked })} /></div>
      <label>{t('set.companionPanel')}</label>
      <div class="ctl"><input type="checkbox" data-testid="set-companions" checked={s.companionPanel} onChange={(e) => set({ companionPanel: (e.target as HTMLInputElement).checked })} /></div>
      <label>{t('set.pauseInCommand')}</label>
      <div class="ctl"><input type="checkbox" data-testid="set-pause-command" checked={s.pauseInCommand} onChange={(e) => set({ pauseInCommand: (e.target as HTMLInputElement).checked })} /></div>

      <h3>{t('bind.title')}</h3>
      <div style={{ gridColumn: '1 / -1', minWidth: 0 }}>
        <BindingsPanel />
      </div>
      <h3>{t('set.keys')}</h3>
      <HelpKeys />
      <div style={{ gridColumn: '1 / -1' }}>
        <button data-testid="set-reset" onClick={() => { resetSettings(); force((n) => n + 1); }}>{t('set.reset')}</button>
      </div>
    </div>
  );
}

/** N2: the partner's look, changed any time (in a room only by the host: she is the host's partner). */
function PartnerLookSetting({ state, actions }: { state: GameState; actions: UiActions }) {
  const mate = partnerOf(state);
  if (!mate || mate.status === 'dead') return null;
  const host = !state.mp || state.player.id === state.mp.host;
  return (
    <>
      <h3>{t('set.partner')}</h3>
      <div class="set-partner" data-testid="set-partner" style={{ gridColumn: '1 / -1', minWidth: 0 }}>
        <PartnerNow state={state} mate={mate} frame="bust" w={72} h={88} class="set-partner-portrait" testid="set-partner-portrait" />
        {host ? (
          <div>
            <LookPicker state={state} mate={mate} dispatch={actions.dispatch} testid="set-partner-look" />
            <p class="note">{t('set.partnerLookNote')}</p>
          </div>
        ) : (
          <p class="note" data-testid="set-partner-guest">{t('set.partnerGuest')}</p>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Help
// ---------------------------------------------------------------------------------------------

type HelpTab = 'controls' | 'weapons' | 'jobs' | 'zombies' | 'ballistics' | 'goal';
const JOB_ROWS: readonly JobId[] = ['farming', 'defense', 'scavenging', 'construction', 'research', 'crafting', 'medical'];
const KINDS: readonly ZombieKind[] = ['walker', 'runner', 'brute', 'crawler'];

export function HelpPanel() {
  const [tab, setTab] = useState<HelpTab>('controls');
  return (
    <div data-testid="help">
      <div class="row" role="tablist" style={{ marginBottom: '8px' }}>
        {(['controls', 'weapons', 'jobs', 'zombies', 'ballistics', 'goal'] as const).map((x) => (
          <button key={x} class={x === tab ? 'chip active' : 'chip'} data-testid={`help-tab-${x}`} onClick={() => setTab(x)}>{t(`help.tab.${x}` as TextKey)}</button>
        ))}
      </div>
      {tab === 'controls' && <HelpKeys testId="help-keys" />}
      {tab === 'weapons' && (
        <>
          <p class="help">{t('help.weapons.lead')}</p>
          <table class="help-table" data-testid="help-weapons">
            <thead><tr><th>{t('help.weapons.col.name')}</th><th>{t('help.weapons.col.where')}</th><th>{t('help.weapons.col.note')}</th></tr></thead>
            <tbody>
              {WEAPON_ORDER.map((id) => (
                <tr key={id}><td>{tk(`weapon.${id}`)}</td><td>{tk(`weapon.where.${id}`)}</td><td>{tk(`weapon.desc.${id}`)}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {tab === 'jobs' && (
        <>
          <p class="help">{t('help.jobs.lead')}</p>
          <table class="help-table">
            <thead><tr><th>{t('help.jobs.col.job')}</th><th>{t('help.jobs.col.stat')}</th><th>{t('help.jobs.col.out')}</th></tr></thead>
            <tbody>
              {JOB_ROWS.map((j) => {
                const [stat, out] = tk(`help.jobs.${j}`).split('|');
                return <tr key={j}><td>{tk(`job.${j}`)}</td><td>{stat}</td><td>{out}</td></tr>;
              })}
            </tbody>
          </table>
        </>
      )}
      {tab === 'zombies' && (
        <>
          <div class="bestiary">
            {KINDS.map((k) => (
              <div key={k}>
                <b>{tk(`zkind.${k}`)}</b>
                <span>{tk(`help.zombie.${k}`)}</span>
                <br />
                <span class="num">{t('help.zombie.stats', { hp: ZOMBIES[k].hp, speed: ZOMBIES[k].speed, wall: ZOMBIES[k].wallDps })}</span>
              </div>
            ))}
          </div>
          <p class="help">{t('help.zombie.night')}</p>
        </>
      )}
      {tab === 'ballistics' && (
        <ul class="help">
          {(['help.ball.1', 'help.ball.2', 'help.ball.3', 'help.ball.4', 'help.ball.5', 'help.ball.6'] as const).map((k) => <li key={k}>・{t(k)}</li>)}
        </ul>
      )}
      {tab === 'goal' && (
        <ul class="help">
          {(['help.goal.1', 'help.goal.2', 'help.goal.3', 'tut.tip.tower', 'tut.tip.hq', 'tut.tip.moat', 'tut.tip.ammo'] as const).map((k) => <li key={k}>・{t(k, { need: prefecturesNeeded(), days: CONQUEST.days })}</li>)}
        </ul>
      )}
    </div>
  );
}
