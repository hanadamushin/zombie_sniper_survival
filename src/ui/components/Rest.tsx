// N1: the night in bed and the partner's name.
//
// - SleepOverlay: the screen fades while the night runs fast (state.sleep), the day and the clock
//   in the middle; on waking it stays a moment with "◯日目 05:00" (or the reason one was woken) and fades.
// - BedWaiting: in a multiplayer game, who is lying down already (2/3).
// - PartnerDialog: talking to the partner before she has a name opens a name field with a few
//   candidates (keyboard input; the gamepad picks a candidate with its cursor).
//   N2: her portrait beside her line, and the choice of her look (hair, its colour, the colour of her
//   scarf: PARTNER.looks), which changes her body at once (setPartnerLook).

import { useEffect, useRef, useState } from 'preact/hooks';
import type { EventBus } from '../../core/events.ts';
import type { EntityId, GameState, Survivor } from '../../core/types.ts';
import type { Command } from '../../core/commands.ts';
import { REST } from '../../data/rest.ts';
import { setModal } from '../../input/modal.ts';
import { memberName, presentIds } from '../../sim/tactical/party.ts';
import { PARTNER } from '../../data/partner.ts';
import { partnerMood } from '../../partner/mood.ts';
import { partnerLook } from '../../sim/colony/partner.ts';
import { formatClock, t, type TextKey } from '../i18n/ja.ts';
import { PartnerFace } from './PartnerFace.tsx';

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
        <div class="partner-head">
          <PartnerFace look={partnerLook(mate)} era={state.research.era} expr={done ? 'smile' : partnerMood(state)?.expr ?? 'smile'} frame="bust" w={112} h={136} class="partner-portrait" testid="partner-portrait" />
          <p class="partner-line" data-testid="partner-line">{done ? t('partner.thanks', { name: done }) : t('partner.greet')}</p>
        </div>
        {!done && (
          <>
            <LookPicker state={state} mate={mate} dispatch={dispatch} />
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

/** N2: the three looks of the partner, each with her face in it; a click changes her at once. */
export function LookPicker({ state, mate, dispatch, testid = 'partner-look' }: { state: GameState; mate: Survivor; dispatch(cmd: Command): void; testid?: string }) {
  const now = partnerLook(mate);
  return (
    <div class="partner-looks" role="radiogroup" aria-label={t('partner.lookLabel')}>
      <p class="partner-pick-label">{t('partner.lookLabel')}</p>
      {PARTNER.looks.map((_, i) => (
        <button
          type="button"
          key={i}
          role="radio"
          aria-checked={i === now}
          class={`partner-look${i === now ? ' on' : ''}`}
          data-testid={testid}
          data-look={i}
          onClick={() => dispatch({ type: 'setPartnerLook', survivor: mate.id, look: i })}
        >
          <PartnerFace look={i} era={state.research.era} expr="normal" w={40} />
          <span>{t(`partner.look.${i}` as TextKey)}</span>
        </button>
      ))}
    </div>
  );
}
