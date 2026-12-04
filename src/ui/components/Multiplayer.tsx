// MP1: the multiplayer screens — make or join a room, the lobby, and the status line / notices
// shown over a game in a room. Text in i18n/ja.ts ('mp.*').

import { useEffect, useState } from 'preact/hooks';
import type { Command } from '../../core/commands.ts';
import type { Difficulty, GameState, Mode, StaticGrid } from '../../core/types.ts';
import type { NetView } from '../../net/index.ts';
import { MAX_MEMBERS } from '../../net/protocol.ts';
import { t, type TextKey } from '../i18n/ja.ts';
import type { MpActions } from '../store.ts';
import { memberName, presentIds } from '../../sim/tactical/party.ts';
import { cellName, formatDuration } from '../world/info.ts';
import type { SaveMeta } from '../../core/save.ts';
import { formatClock } from '../i18n/ja.ts';

const endKey = (reason: NetView['ended']): TextKey =>
  reason === 'host-saved' ? 'mp.end.hostSaved' : reason === 'host-left' ? 'mp.end.hostLeft' : reason === 'host-lost' ? 'mp.end.hostLost' : reason === 'full' ? 'mp.end.full' : reason === 'not-found' ? 'mp.end.notFound' : 'mp.end.network';

/** Title-screen side: menu (make / join), connecting, lobby, ended. */
export function MultiplayerScreen({ net, actions }: { net: NetView; actions: MpActions }) {
  const [name, setName] = useState(net.name);
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get('room') ?? '');
  const [difficulty, setDifficulty] = useState<Difficulty>(1);
  // MP4: the multiplayer save of this browser, if any (the host continues it in a new room).
  const [saved, setSaved] = useState<SaveMeta | null>(null);
  useEffect(() => {
    let alive = true;
    if (net.phase === 'menu') actions.saved().then((m) => alive && setSaved(m), () => alive && setSaved(null));
    return () => {
      alive = false;
    };
  }, [actions, net.phase]);

  if (net.phase === 'ended') {
    return (
      <div class="title-screen" data-testid="mp-ended">
        <div class="title-card mp-card">
          <h2>{t('mp.title')}</h2>
          <p class="error" data-testid="mp-ended-reason">{t(endKey(net.ended))}</p>
          <button class="primary" onClick={() => actions.leave()}>{t('mp.backToTitle')}</button>
        </div>
      </div>
    );
  }

  if (net.phase === 'menu' || net.phase === 'connecting') {
    const busy = net.phase === 'connecting';
    const err = net.error ? t(`mp.error.${net.error}` as TextKey) : null;
    return (
      <div class="title-screen" data-testid="mp-menu">
        <div class="title-card mp-card">
          <h2>{t('mp.title')}</h2>
          <p class="mp-note">{t('mp.menuNote')}</p>
          <label class="mp-field">
            <span class="label">{t('mp.name')}</span>
            <input data-testid="mp-name" maxLength={16} value={name} placeholder={t('mp.namePlaceholder')} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
          </label>
          <button class="primary" data-testid="mp-create" disabled={busy} onClick={() => actions.create(name)}>
            {t('mp.create')}
            <small> — {t('mp.createNote')}</small>
          </button>
          {saved && (
            <button class="primary" data-testid="mp-resume" disabled={busy} onClick={() => actions.resume(name, saved)}>
              {t('mp.resume')}
              <small> — {t('mp.resumeNote', { day: saved.day, clock: formatClock(saved.minute), names: (saved.names ?? []).join('・') })}</small>
            </button>
          )}
          <div class="mp-join">
            <input
              data-testid="mp-code" inputMode="numeric" maxLength={7} value={code} placeholder={t('mp.codePlaceholder')}
              onInput={(e) => setCode((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => e.key === 'Enter' && actions.join(code, name)}
            />
            <button class="primary" data-testid="mp-join" disabled={busy} onClick={() => actions.join(code, name)}>{t('mp.join')}</button>
          </div>
          {busy && <p class="mp-note">{t('mp.connecting')}</p>}
          {err && <p class="error" data-testid="mp-error">{err}</p>}
          <button data-testid="mp-back" onClick={() => (busy ? actions.leave() : actions.close())}>{t('mp.back')}</button>
        </div>
      </div>
    );
  }

  // Lobby (and a guest waiting for the world).
  const me = net.members.find((m) => m.id === net.selfId);
  const guests = net.members.filter((m) => !m.host && m.online);
  const allReady = guests.every((m) => m.ready);
  return (
    <div class="title-screen" data-testid="mp-lobby">
      <div class="title-card mp-card">
        <h2>{t('mp.lobby')}</h2>
        <div class="mp-code">
          <span class="label">{t('mp.code')}</span>
          <strong data-testid="mp-room-code">{net.code}</strong>
        </div>
        <p class="mp-note">{net.role === 'host' ? t('mp.shareCode') : t('mp.joinedAs', { name: me?.name ?? net.name })}</p>
        {net.resume && (
          <div class="mp-resume" data-testid="mp-resume-info">
            <p class="mp-note">{t('mp.resumeLobby', { day: net.resume.day, clock: formatClock(net.resume.minute) })}</p>
            <ul class="mp-resume-mates">
              {net.resume.names.slice(1).map((n) => {
                const back = net.members.some((m) => !m.host && m.online && m.name === n);
                return (
                  <li key={n} data-testid="mp-resume-mate" data-back={back} class={back ? 'back' : ''}>
                    {back ? '✓' : '…'} {n} <small>{t(back ? 'mp.resumeBack' : 'mp.resumeWait')}</small>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <ul class="mp-members" data-testid="mp-members">
          {net.members.map((m) => (
            <li key={m.id} class={m.online ? '' : 'offline'} data-ready={m.ready}>
              <span class="mp-dot" data-color={(m.id - 1) % 4} />
              <span class="mp-member-name">{m.name}{m.id === net.selfId ? t('mp.you') : ''}</span>
              <span class="mp-member-state">{!m.online ? t('mp.offline') : m.host ? t('mp.host') : m.ready ? t('mp.ready') : t('mp.notReady')}</span>
            </li>
          ))}
          {Array.from({ length: Math.max(0, MAX_MEMBERS - net.members.length) }, (_, i) => (
            <li key={`empty${i}`} class="empty"><span class="mp-member-name">{t('mp.emptySeat')}</span></li>
          ))}
        </ul>
        {net.role === 'host' ? (
          <>
            {!net.resume && <div class="row" role="group" aria-label={t('title.difficulty')}>
              <span class="label">{t('title.difficulty')}</span>
              {([0, 1, 2] as const).map((d) => (
                <button key={d} class={d === difficulty ? 'chip active' : 'chip'} onClick={() => setDifficulty(d)}>
                  {t(`difficulty.${d}` as TextKey)}
                </button>
              ))}
            </div>}
            <button class="primary" data-testid="mp-start" disabled={!allReady} onClick={() => actions.start(difficulty)}>
              {t('mp.start')}
              {!allReady && <small> — {t('mp.waitReady')}</small>}
            </button>
          </>
        ) : net.waiting ? (
          <p class="mp-note" data-testid="mp-waiting">{net.late ? t('mp.waitJoin') : net.started ? t('mp.waitWorld') : t('mp.waitHost')}</p>
        ) : (
          <button class={me?.ready ? 'primary active' : 'primary'} data-testid="mp-ready" onClick={() => actions.ready(!me?.ready)}>
            {me?.ready ? t('mp.unready') : t('mp.readyButton')}
          </button>
        )}
        {net.hostLostUntil !== null && <p class="error">{t('mp.hostLostShort')}</p>}
        <button data-testid="mp-leave" onClick={() => actions.leave()}>{t('mp.leave')}</button>
      </div>
    </div>
  );
}

/** Over a running game: room, players, link; the host's disconnection; the end of the room. */
export function MpStatus({ net, actions, mode }: { net: NetView; actions: MpActions; mode: Mode }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (net.hostLostUntil === null) return;
    const id = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(id);
  }, [net.hostLostUntil]);
  const online = net.members.filter((m) => m.online).length;
  const left = net.hostLostUntil !== null ? Math.max(0, Math.ceil((net.hostLostUntil - performance.now()) / 1000)) : 0;
  return (
    <>
      <div class="mp-status" data-testid="mp-status" data-mode={mode}>
        <span>{t('mp.statusRoom', { code: net.code ?? '' })}</span>
        <span>{t('mp.statusPlayers', { n: online })}</span>
        {net.role === 'guest' && Number.isFinite(net.rtt) && <span>{t('mp.statusRtt', { ms: Math.round(net.rtt) })}</span>}
        <span>{t(net.role === 'host' ? 'mp.roleHost' : 'mp.roleGuest')}</span>
        {net.link === 'reconnecting' && <span class="warn">{t('mp.reconnecting')}</span>}
      </div>
      {net.phase === 'playing' && (mode === 'tactical' || mode === 'world') && (
        <div class="mp-pins" data-testid="mp-pins">
          <span class="hint">{t('pin.keys')}</span>
          {net.pins.map((p) => (
            <span key={p.from} class={`pin pin-${p.kind}`} data-testid="mp-pin">{t('pin.label', { name: p.name, kind: t(`pin.${p.kind}` as TextKey) })}</span>
          ))}
        </div>
      )}
      {net.hostLostUntil !== null && net.phase !== 'ended' && (
        <div class="mp-banner" data-testid="mp-host-lost">{t('mp.hostLost', { s: left })}</div>
      )}
      {net.phase === 'ended' && (
        <div class="mp-ended-overlay" data-testid="mp-ended">
          <div class="mp-ended-box">
            <p data-testid="mp-ended-reason">{t(endKey(net.ended))}</p>
            <button class="primary" onClick={() => actions.leave()}>{t('mp.backToTitle')}</button>
          </div>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// MP3: the party's proposal to move, and who asked for which speed
// ---------------------------------------------------------------------------------------------

/** This player's room id in the game state (the host's own when alone). */
const selfOf = (state: GameState): number => state.player.id ?? state.mp?.host ?? 0;

/**
 * A proposal to move the party (strategic map, sea, boat): what, who has agreed, and O / N. Shown in
 * every layer until everyone has agreed or someone refused.
 */
export function MpProposal({ state, grid, dispatch }: { state: GameState; grid: StaticGrid | null; dispatch(cmd: Command): void }) {
  const p = state.mp?.proposal;
  if (!p) return null;
  const me = selfOf(state);
  const mine = p.by === me;
  const agreed = p.yes.includes(me);
  const ids = presentIds(state);
  const by = memberName(state, p.by);
  const place = grid ? cellName(grid, p.to) : '';
  const text =
    p.kind === 'boat'
      ? t(p.boat === 'over' ? 'mp.proposal.boatOver' : 'mp.proposal.boatBack', { name: by })
      : t(p.sea ? 'mp.proposal.sea' : p.fast ? 'mp.proposal.fast' : 'mp.proposal.travel', { name: by, place, time: formatDuration(p.minutes) });
  const vote = (yes: boolean): void => dispatch({ type: 'mpVote', id: p.id, yes });
  return (
    <div class="mp-proposal" data-testid="mp-proposal" data-id={p.id} data-kind={p.kind} data-to={p.to}>
      <p class="mp-proposal-text">{text}</p>
      <ul class="mp-proposal-votes">
        {ids.map((id) => (
          <li key={id} data-testid="mp-vote" data-id={id} data-yes={p.yes.includes(id)} class={p.yes.includes(id) ? 'yes' : ''}>
            {p.yes.includes(id) ? '✓' : '…'} {memberName(state, id)}{id === me ? t('mp.you') : ''}
          </li>
        ))}
      </ul>
      <div class="mp-proposal-actions">
        {!agreed && <button class="primary" data-testid="mp-vote-yes" onClick={() => vote(true)}>{t('mp.proposal.yes')}</button>}
        <button data-testid="mp-vote-no" onClick={() => vote(false)}>{t(mine ? 'mp.proposal.withdraw' : 'mp.proposal.no')}</button>
        {agreed && <span class="note">{t(mine ? 'mp.proposal.waitingMine' : 'mp.proposal.waiting')}</span>}
      </div>
    </div>
  );
}

/** Who asked for which speed (top bar). The clock runs at the speed everyone chose, otherwise x1. */
export function MpSpeedVotes({ state }: { state: GameState }) {
  const mp = state.mp;
  if (!mp) return null;
  const me = selfOf(state);
  const ids = presentIds(state);
  const agreed = ids.every((id) => (mp.speeds[String(id)] ?? 1) === (mp.speeds[String(ids[0])] ?? 1));
  return (
    <span class="mp-speed-votes" data-testid="mp-speed-votes" data-agreed={agreed} title={t('mp.speed.rule')}>
      {ids.map((id) => {
        const s = mp.speeds[String(id)] ?? 1;
        return (
          <span key={id} class={id === me ? 'mp-speed-vote me' : 'mp-speed-vote'} data-testid="mp-speed-vote" data-id={id} data-speed={s}>
            {memberName(state, id)} {s === 0 ? '❚❚' : `x${s}`}
          </span>
        );
      })}
    </span>
  );
}
