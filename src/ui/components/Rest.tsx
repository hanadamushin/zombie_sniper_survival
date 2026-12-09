// N1: the night in bed and the partner's name.
//
// - SleepOverlay: the screen fades while the night runs fast (state.sleep), the day and the clock
//   in the middle; on waking it stays a moment with "◯日目 05:00" (or the reason one was woken) and fades.
// - BedWaiting: in a multiplayer game, who is lying down already (2/3).
// - PartnerDialog: talking to the partner before she has a name opens a name field with a few
//   candidates (keyboard input; the gamepad picks a candidate with its cursor).

import { useEffect, useRef, useState } from 'preact/hooks';
import type { EventBus } from '../../core/events.ts';
import type { EntityId, GameState } from '../../core/types.ts';
import type { Command } from '../../core/commands.ts';
import { REST } from '../../data/rest.ts';
import { setModal } from '../../input/modal.ts';
import { memberName, presentIds } from '../../sim/tactical/party.ts';
import { formatClock, t, type TextKey } from '../i18n/ja.ts';

/** Seconds the morning card stays up after waking. */
const WAKE_HOLD = 2.6;

interface Woke {
  at: number;
  reason: 'morning' | 'raid' | 'horde' | 'outpost' | 'moved' | 'boss';
  day: number;
  minute: number;
}

/** What the events said lately (module state: the UI is a singleton). */
const rest: { woke: Woke | null; naming: EntityId | null } = { woke: null, naming: null };

/** Hooked to the event bus once (ui/index.tsx). */
export function watchRest(events: EventBus, onChange: () => void): void {
  events.on('sleepStarted', () => {
    rest.woke = null;
    onChange();
  });
  events.on('sleepEnded', (e) => {
    rest.woke = { at: performance.now(), reason: e.reason, day: e.day, minute: e.minute };
    onChange();
    setTimeout(onChange, WAKE_HOLD * 1000 + 50);
  });
  events.on('partnerTalk', (e) => {
    if (e.naming) {
      rest.naming = e.id;
      setModal('partnerName');
      onChange();
    }
  });
}

/** A new or loaded game: nothing from the last one stays up. */
export function resetRest(): void {
  rest.woke = null;
  rest.naming = null;
  setModal(null);
}

export function SleepOverlay({ state }: { state: GameState }) {
  const s = state.sleep;
  const woke = rest.woke;
  const since = woke ? (performance.now() - woke.at) / 1000 : Infinity;
  if (!s && since > WAKE_HOLD) return null;
  const day = s ? state.time.day : woke!.day;
  const minute = s ? state.time.minute : woke!.minute;
  const reason = s ? null : woke!.reason;
  return (
    <div class="sleep-overlay" data-testid="sleep-overlay" data-asleep={s ? 'true' : 'false'} data-reason={reason ?? ''} data-day={day} data-minute={minute}>
      <div class="sleep-card">
        {s && <p class="sleep-title">{t('sleep.title')}</p>}
        <p class="sleep-clock" data-testid="sleep-clock">{t('sleep.clock', { day, time: formatClock(minute) })}</p>
        {reason && reason !== 'morning' && <p class="sleep-woken" data-testid="sleep-woken">{t(`sleep.woken.${reason}` as TextKey)}</p>}
      </div>
    </div>
  );
}

/** MP: the players lying down, while the others are still up. */
export function BedWaiting({ state }: { state: GameState }) {
  const beds = state.mp?.beds;
  if (!beds?.length || state.sleep) return null;
  const of = presentIds(state).length;
  return (
    <div class="prompt bed-wait" data-testid="hud-bed-wait" data-n={beds.length} data-of={of}>
      <span>
        {t('hud.bedWaiting', { names: beds.map((id) => memberName(state, id)).join('・'), n: beds.length, of })}
        <small>{t('hud.bedWaitHint')}</small>
      </span>
    </div>
  );
}

/** The name field for the partner, opened by talking to her (event `partnerTalk`). */
export function PartnerDialog({ state, dispatch }: { state: GameState; dispatch(cmd: Command): void }) {
  const id = rest.naming;
  const mate = id !== null ? state.colony.survivors.find((s) => s.id === id && s.partner) : undefined;
  const [name, setName] = useState(mate?.name ?? '');
  const [done, setDone] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (id === null) return;
    setName(mate?.name ?? '');
    setDone(null);
    // Focus after the pointer was let go (keyboard: type at once).
    const tm = setTimeout(() => field.current?.focus(), 30);
    return () => clearTimeout(tm);
  }, [id]);
  if (id === null || !mate) {
    if (id !== null) {
      rest.naming = null;
      setModal(null);
    }
    return null;
  }
  const close = (): void => {
    rest.naming = null;
    setModal(null);
    setDone(null);
  };
  const ok = (): void => {
    const v = name.trim().slice(0, REST.partner.nameMax);
    if (!v) return;
    dispatch({ type: 'renameSurvivor', survivor: id, name: v });
    setDone(v);
    setTimeout(close, 1600);
  };
  return (
    <div class="partner-dialog-wrap" data-testid="partner-dialog-wrap">
      <form
        class="panel partner-dialog"
        data-testid="partner-dialog"
        onSubmit={(e) => {
          e.preventDefault();
          ok();
        }}
      >
        <p class="stamp">{t('partner.title')}</p>
        <p class="partner-line" data-testid="partner-line">{done ? t('partner.thanks', { name: done }) : t('partner.greet')}</p>
        {!done && (
          <>
            <label class="partner-name">
              <span>{t('partner.nameLabel')}</span>
              <input
                ref={field}
                type="text"
                data-testid="partner-name"
                maxLength={REST.partner.nameMax}
                value={name}
                onInput={(e) => setName((e.target as HTMLInputElement).value)}
              />
            </label>
            <p class="partner-pick-label">{t('partner.pick')}</p>
            <div class="partner-picks">
              {REST.partner.names.map((n) => (
                <button type="button" key={n} class={`chip${n === name ? ' on' : ''}`} data-testid="partner-pick" data-name={n} onClick={() => setName(n)}>
                  {n}
                </button>
              ))}
            </div>
            <div class="partner-actions">
              <button type="submit" class="primary" data-testid="partner-ok" disabled={!name.trim()}>{t('partner.ok')}</button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
