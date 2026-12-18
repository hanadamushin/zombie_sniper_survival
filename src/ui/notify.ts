// Notifications (08): toasts driven by sim events, a history of this session's notices, and the
// short banners (crossing into another cell, a new era, a raid). Most colony matters already
// write a log entry (colony.log, saved); those become toasts here. A few things that have no log
// entry (infection, rejected orders, the kill confirmation) are added from their events.
// Zombie kills are never toasted one by one — there can be a hundred in view.

import { BALANCE } from '../data/balance.ts';
import type { EventBus, GameEvent } from '../core/events.ts';
import type { GameState, LogEntry, StaticGrid } from '../core/types.ts';
import { cellTactical } from '../sim/world/derive.ts';
import { BOSSES, CONQUEST } from '../data/bosses/index.ts';
import { PREFECTURES } from '../sim/research/victory.ts';
import { logText, tk } from './command/format.ts';
import { cellName } from './world/info.ts';
import { t, type TextKey } from './i18n/ja.ts';
import { prefecturesNeeded } from '../sim/research/victory.ts';

export type NoticeLevel = 'info' | 'good' | 'warn' | 'danger';

export interface Notice {
  id: number;
  level: NoticeLevel;
  text: string;
  /** performance.now() when it arrived. */
  at: number;
  /** Game clock at the time (for the history). */
  day: number;
  minute: number;
  /** Raid: bearing it comes from (radians, 0 = north, clockwise). */
  dir?: number;
  /** How many of the same arrived together. */
  count: number;
}

export interface Banner {
  kind: 'cell' | 'era' | 'raid' | 'mate' | 'boss';
  title: string;
  sub: string;
  at: number;
  danger?: number;
}

/** The player's own kill, shown under the reticle for a moment. */
export interface KillMark {
  at: number;
  headshot: boolean;
  range: number;
  knife: boolean;
}

const LEVEL_OF: Record<string, NoticeLevel> = {
  'log.died': 'danger', 'log.hqLost': 'danger', 'log.defeat': 'danger', 'log.playerDown': 'danger', 'log.structureLost': 'danger',
  'log.outpostLost': 'danger', 'log.expDead': 'danger', 'log.deserted': 'danger', 'log.hordeWarning': 'danger', 'log.nightRaid': 'danger',
  'log.hordeArrived': 'danger', 'log.raidAway': 'warn',
  'log.noFood': 'warn', 'log.unpaid': 'warn', 'log.noMaterials': 'warn', 'log.noMedicine': 'warn', 'log.homeless': 'warn',
  'log.candidateLeft': 'warn', 'log.expBitten': 'warn', 'log.expHurt': 'warn', 'log.expLost': 'warn',
  'log.resupplyEmpty': 'warn', 'log.resupplyFull': 'warn', 'log.resupplyNowhere': 'warn',
  'log.stashLocked': 'warn', 'log.stashEmpty': 'warn', 'log.stashStoresFull': 'warn',
  'log.stashVault': 'good', 'log.eliteMet': 'good', 'log.expStash': 'good', 'log.clueOkinawa': 'good', 'log.clueHashima': 'good', 'log.stashTaken': 'good',
  'log.hired': 'good', 'log.built': 'good', 'log.techDone': 'good', 'log.eraAdvanced': 'good', 'log.raidRepelled': 'good',
  'log.outpostFounded': 'good', 'log.outpostGrew': 'good', 'log.outpostUpgraded': 'good', 'log.victory': 'good', 'log.cured': 'good',
  'log.playerCured': 'good', 'log.met': 'good', 'log.expBack': 'good', 'log.expHaul': 'good', 'log.expRescue': 'good', 'log.radioVisitor': 'good',
  // G1: outposts that run themselves
  'log.outpostRuined': 'danger', 'log.outpostDanger': 'danger', 'log.outpostHungry': 'warn', 'log.outpostWithdrew': 'warn',
  'log.outpostAttackHeld': 'warn', 'log.residentLeft': 'warn', 'log.residentHurt': 'warn',
  'log.outpostBuilt': 'good', 'log.hiredAtOutpost': 'good',
  // N1
  'log.partnerDied': 'danger', 'log.sleepWoken': 'warn', 'log.partnerNamed': 'good',
  // V1: the people under protection
  'log.rescued': 'good', 'log.rescuedArrived': 'good', 'log.rescuedRejoined': 'good', 'log.rescuedLeft': 'warn', 'log.rescuedLeftFell': 'warn',
  'log.rescuedWalked': 'warn', 'log.rescuedGone': 'warn', 'log.rescueFull': 'warn', 'log.rescuedListFull': 'warn', 'log.rescuedDied': 'danger',
  // B1: prefecture bosses and conquest
  'log.bossDefeated': 'good', 'log.prefConquered': 'good', 'log.prefSweep': 'info',
};
/** Seconds a toast stays up, by level. */
const LIFE: Record<NoticeLevel, number> = { info: 4.5, good: 5, warn: 6.5, danger: 9 };
/** Commands whose refusal the player should hear about (others come from dragging and would be noise). */
/** MP2: kinds of colony log lines that are news for every player, whoever's doing they were. */
const SHARED_LOG_KINDS: ReadonlySet<string> = new Set(['death', 'people', 'defense', 'outpost', 'expedition', 'build', 'research', 'morale', 'health', 'boss']);

const SAY_NO = new Set(['mp', 'mpVote', 'hire', 'assignJob', 'startResearch', 'sendExpedition', 'foundOutpost', 'upgradeOutpost', 'travel', 'buyFood', 'buySupply', 'dismiss', 'assignGarrison', 'outpostRoles', 'outpostPriority', 'outpostHire', 'companion', 'companionOrder', 'companionWeapon', 'renameSurvivor']);

export interface Notifier {
  /** Toasts still on screen, oldest first. */
  live(now?: number): Notice[];
  /** This session's notices, newest first. */
  history(): readonly Notice[];
  banner(now?: number): Banner | null;
  kill(now?: number): KillMark | null;
  /** Forget everything (new game, load). */
  reset(): void;
  /** Bumped whenever something new arrives. */
  readonly rev: number;
}

export function createNotifier(events: EventBus, getState: () => GameState | null, getGrid: () => StaticGrid | null, onChange: () => void): Notifier {
  let seq = 0;
  let rev = 0;
  const all: Notice[] = [];
  let banner: Banner | null = null;
  let kill: KillMark | null = null;

  const push = (level: NoticeLevel, text: string, dir?: number): void => {
    const s = getState();
    const now = performance.now();
    // The same line again within a few seconds: count it instead of stacking it.
    const last = all[0];
    if (last && last.text === text && now - last.at < 4000) {
      last.count++;
      last.at = now;
    } else {
      all.unshift({ id: ++seq, level, text, at: now, day: s?.time.day ?? 0, minute: s?.time.minute ?? 0, dir, count: 1 });
      if (all.length > 80) all.length = 80;
    }
    rev++;
    onChange();
  };

  const fromLog = (e: Extract<GameEvent, { type: 'colonyLog' }>): void => {
    const s = getState();
    if (!s) return;
    const log = s.colony.log;
    let entry: LogEntry | undefined;
    for (let i = log.length - 1; i >= 0 && i >= log.length - 12; i--) {
      if (log[i]!.text === e.text) {
        entry = log[i];
        break;
      }
    }
    // MP2: a guest hears of its own doings before the colony's log reaches it.
    if (!entry && e.params) entry = { day: s.time.day, minute: s.time.minute, kind: e.kind, text: e.text, params: e.params, ...(e.who ? { who: e.who } : {}) };
    if (!entry) return;
    push(LEVEL_OF[e.text] ?? (e.kind === 'death' ? 'danger' : 'info'), logText(entry, getGrid()));
  };

  events.onAny((e) => {
    const s = getState();
    if (!s) return;
    switch (e.type) {
      case 'colonyLog':
        // MP2: another player's own doings (their searches, their resupply) stay in the log; the colony's news is for everyone.
        if (e.pid !== undefined && !SHARED_LOG_KINDS.has(e.kind)) break;
        fromLog(e);
        break;
      case 'playerInfected':
        push('danger', t('note.infected'));
        break;
      // C1: a companion bitten (the death itself comes through the colony log).
      case 'companionHurt': {
        const who = s.colony.survivors.find((x) => x.id === e.survivor) ?? s.colony.rescued?.find((x) => x.id === e.survivor); // V1: or someone under protection
        if (who && e.hp > 0) push(e.infected ? 'danger' : 'warn', t(e.infected ? 'note.companionInfected' : 'note.companionHurt', { name: who.name, hp: Math.round(e.hp) }));
        break;
      }
      case 'companionOrdered':
        if (e.pid === undefined) push('info', t(`note.order.${e.order}` as TextKey));
        break;
      case 'raidStarted':
        // The colony log announces it too (that becomes the toast); here only the banner.
        if (!e.away) {
          banner = { kind: 'raid', title: t(e.kind === 'horde' ? 'banner.horde' : 'banner.night'), sub: t('banner.raidFrom', { dir: tk(`dir.${bearing(e.dir)}`) }), at: performance.now() };
          rev++;
          onChange();
        }
        break;
      case 'commandRejected':
        // N1: E at a bed that cannot be slept in yet says why.
        if (SAY_NO.has(e.command) || (e.command === 'interact' && e.reason.startsWith('bed'))) {
          const key = `reject.${e.reason}`;
          const text = tk(key);
          if (text !== key) push('warn', t('note.rejected', { why: text }));
        }
        break;
      // P2: a tree of the base came down: what it gave.
      case 'treeFelled':
        push('info', e.kept < e.wood ? t('note.treeFelledFull', { n: e.kept, lost: e.wood - e.kept }) : t('note.treeFelled', { n: e.wood }));
        break;
      // N1: woken in the night by an attack: loud, as the raid itself.
      case 'sleepEnded':
        if (e.reason !== 'morning') push(e.reason === 'moved' ? 'info' : 'danger', t(`sleep.woken.${e.reason}` as TextKey));
        break;
      case 'cellEntered': {
        const grid = getGrid();
        if (!grid || s.flags.range) break;
        const danger = cellTactical(s, grid, e.cell)?.danger ?? 0;
        banner = { kind: 'cell', title: cellName(grid, e.cell), sub: t(`land.${grid.cells[e.cell]!.land}` as TextKey), at: performance.now(), danger };
        rev++;
        onChange();
        break;
      }
      // MP4: a team-mate fell (one's own fall has its own screen): across the middle, as a raid is announced.
      case 'mateDown':
        if (e.pid !== undefined) {
          banner = { kind: 'mate', title: t('banner.mateDown', { name: e.name }), sub: t('banner.mateDownSub', { min: BALANCE.multiplayer.reviveMinutes }), at: performance.now() };
          rev++;
          onChange();
        }
        break;
      // B1: a boss beaten and a prefecture conquered are announced across the middle, as a new era is.
      case 'bossDefeated': {
        const grid = getGrid();
        banner = { kind: 'boss', title: t('banner.bossDefeated', { name: tk(`boss.title.${e.boss}`) }), sub: t('banner.bossDefeatedSub', { pref: grid?.prefNames[e.pref] ?? '', days: CONQUEST.days }), at: performance.now() };
        rev++;
        onChange();
        break;
      }
      case 'prefConquered': {
        const grid = getGrid();
        banner = { kind: 'boss', title: t('banner.prefConquered', { pref: grid?.prefNames[e.pref] ?? '' }), sub: t('banner.prefConqueredSub', { n: e.n, need: prefecturesNeeded(), all: PREFECTURES }), at: performance.now() };
        rev++;
        onChange();
        break;
      }
      case 'bossReset':
        push('warn', t('note.bossReset', { name: tk(`boss.title.${e.boss}`) }));
        break;
      case 'bossPhase':
        push(e.enraged ? 'danger' : 'warn', t(e.enraged ? 'note.bossEnraged' : 'note.bossPhase', { name: tk(`boss.${bodyName(e.boss, e.body)}`) }));
        break;
      case 'eraAdvanced':
        banner = { kind: 'era', title: t('banner.era', { era: tk(`tech.era.${e.era}`) }), sub: tk(`banner.era.${e.era}`), at: performance.now() };
        rev++;
        onChange();
        break;
      case 'zombieKilled':
        if (e.by === 'player' && e.pid === undefined) {
          const p = s.player.pos;
          kill = { at: performance.now(), headshot: e.headshot, range: Math.hypot(e.pos[0] - p[0], e.pos[2] - p[2]), knife: e.knife === true };
        }
        break;
      default:
        break;
    }
  });

  return {
    live(now = performance.now()) {
      const out: Notice[] = [];
      for (const n of all) {
        if (now - n.at > LIFE[n.level] * 1000) break; // newest first: everything after is older
        out.push(n);
        if (out.length >= 4) break;
      }
      return out.reverse();
    },
    history: () => all,
    banner(now = performance.now()) {
      if (!banner) return null;
      return now - banner.at < (banner.kind === 'era' || banner.kind === 'mate' || banner.kind === 'boss' ? 5000 : 3600) ? banner : null;
    },
    kill(now = performance.now()) {
      return kill && now - kill.at < 1400 ? kill : null;
    },
    reset() {
      all.length = 0;
      banner = null;
      kill = null;
      rev++;
    },
    get rev() {
      return rev;
    },
  };
}

/** B1: the name key of a boss's body (the shisa are two). */
function bodyName(boss: string, body: number): string {
  return BOSSES[boss]?.bodies[body]?.name ?? boss;
}

const BEARINGS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
function bearing(dir: number): string {
  const turns = ((dir / (Math.PI * 2)) % 1 + 1) % 1;
  return BEARINGS[Math.round(turns * 8) % 8]!;
}
