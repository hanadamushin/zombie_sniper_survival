// Multiplayer facade (MP1): rooms, lobby, and the host / guest sessions, as main.ts and the UI
// see them. The single-player game never touches this: every hook below is a no-op until the
// player opens the multiplayer screen. The sim does not import src/net.

import type { Command } from '../core/commands.ts';
import type { SaveMeta } from '../core/save.ts';
import type { EventBus } from '../core/events.ts';
import type { Difficulty, GameState, InputFrame, PeerFrame } from '../core/types.ts';
import { NET } from '../data/net.ts';
import { RoomClient, createRoom, type LinkState } from './client.ts';
import { GuestSession, LOCAL_COMMANDS } from './guest.ts';
import { HostSession } from './host.ts';
import { cleanName, validCode, type MemberInfo, type PinKind, type PinMsg, type RoomEndReason, type ServerMsg } from './protocol.ts';
import type { PeerPose } from './snapshot.ts';

export type NetPhase = 'off' | 'menu' | 'connecting' | 'lobby' | 'playing' | 'ended';
export type NetError = 'bad-code' | 'not-found' | 'full' | 'network' | 'server';

export interface NetView {
  phase: NetPhase;
  role: 'host' | 'guest' | null;
  code: string | null;
  selfId: number;
  name: string;
  members: MemberInfo[];
  started: boolean;
  link: LinkState;
  /** performance.now() by which the room closes unless the host comes back (null: the host is there). */
  hostLostUntil: number | null;
  /** Why the room ended (phase 'ended'). */
  ended: RoomEndReason | 'network' | null;
  /** Last error on the multiplayer screen. */
  error: NetError | null;
  /** Guest after the start: waiting for the host to choose the start / for the world to arrive. */
  waiting: boolean;
  /** MP4, guest: the game was already under way when this player came in. */
  late: boolean;
  rtt: number;
  /** MP2: everyone's pins (the newest of each player; faded ones are dropped by pins()). */
  pins: readonly Pin[];
  /** Bytes per second sent / received over the last few seconds. */
  up: number;
  down: number;
  /** MP4, host: the room was made to continue the saved game (its day and who was in it). */
  resume: { day: number; minute: number; names: string[] } | null;
}

export interface Body {
  pose: PeerPose;
  name: string;
}

/** A pin as this page shows it (MP2): `at` is when it arrived here (performance.now()). */
export type Pin = PinMsg & { at: number; mine: boolean };

export interface NetDeps {
  events: EventBus;
  /** Host: a guest's command for the shared colony. */
  applyCommand(cmd: Command, from: number): void;
  /** Host: prepare a new world and show the opening (main.newGame). */
  startHostGame(difficulty: Difficulty): Promise<boolean>;
  /** MP4, host: start the room's game from the multiplayer save. */
  resumeHostGame(): Promise<boolean>;
  /** MP4, host: write the multiplayer save now (the host is leaving). True when it was written. */
  saveOnLeave(): boolean;
  /** MP4: a pin was set (a sound; `mine`: by this player). */
  pinned?(kind: PinKind | 'clear', mine: boolean): void;
  /** Guest: the host's world arrived (main.start). */
  guestWorld(mirror: GameState): void;
  /** The player left the room (back to the title). */
  left(): void;
  /** The view changed (the UI repaints). */
  changed(view: NetView): void;
}

const NAME_KEY = 'mimi.mp.name';
const SEAT_KEY = 'mimi.mp.seat';
/** MP4: this browser's mark: who the player was in a saved game (kept for good, never shown). */
const MARK_KEY = 'mimi.mp.mark';

function playerMark(): string {
  try {
    let mark = localStorage.getItem(MARK_KEY);
    if (!mark) {
      mark = crypto.randomUUID();
      localStorage.setItem(MARK_KEY, mark);
    }
    return mark;
  } catch {
    return '';
  }
}

function storedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

/** Where the room server is: `?server=` (tests, a dev server elsewhere), the build setting, or this origin. */
function serverBase(): string {
  const param = new URLSearchParams(location.search).get('server');
  const env = (import.meta.env as Record<string, string | undefined>).VITE_ROOM_SERVER;
  return param || env || location.origin;
}

export interface Net {
  readonly view: NetView;
  /** In a room (or on the multiplayer screens): single-player-only things are off. */
  active(): boolean;
  isHost(): boolean;
  isGuest(): boolean;
  openMenu(): void;
  closeMenu(): void;
  /** MP4: `resume` — the room continues the multiplayer save (its meta). */
  create(name: string, resume?: SaveMeta | null): Promise<void>;
  join(code: string, name: string): void;
  ready(on: boolean): void;
  start(difficulty: Difficulty): Promise<void>;
  leave(): void;
  /** Host: its game started (main.start). */
  hostStarted(state: GameState): void;
  /** Host: after the sim each frame. */
  hostFrame(state: GameState, speed: number): void;
  /** Guest: instead of the sim each frame; returns the camera's interpolation factor. */
  guestFrame(state: GameState, realDt: number, input: InputFrame, consumed: () => void): number;
  /** Guest: route a command. Returns false when it should be applied locally (the guest's own view). */
  route(cmd: Command): boolean;
  /** MP3, host: the host gave a command (the guests get the shared state's change soon). */
  hostCommand(cmd: Command): void;
  /** Other players' bodies to draw this frame. */
  bodies(realDt: number): Body[];
  /** MP2, host: the guests' reports for the next sim step (undefined when not hosting). */
  peerFrames(): Record<string, PeerFrame> | undefined;
  /** MP2: set this player's pin (on the ground of `cell` at `pos`, or on the map's cell when `pos` is null). */
  pin(kind: PinKind | 'clear', cell: number, pos: [number, number, number] | null): void;
  /** MP2: everyone's pins that have not faded yet. */
  pins(): readonly Pin[];
  /** e2e / debug. */
  readonly debug: {
    host(): HostSession | null;
    guest(): GuestSession | null;
    client(): RoomClient | null;
    drop(): void;
    totals(): { up: number; down: number; msgsUp: number; msgsDown: number };
  };
}

export function createNet(deps: NetDeps): Net {
  const view: NetView = {
    phase: 'off', role: null, code: null, selfId: 0, name: storedName(), members: [], started: false, link: 'closed',
    hostLostUntil: null, ended: null, error: null, waiting: false, rtt: NaN, up: 0, down: 0, pins: [], resume: null, late: false,
  };
  let client: RoomClient | null = null;
  let host: HostSession | null = null;
  let guest: GuestSession | null = null;
  let rateT = 0;
  let pinList: Pin[] = [];
  const addPin = (pin: PinMsg, mine: boolean): void => {
    pinList = pinList.filter((p) => p.from !== pin.from);
    if (pin.kind !== 'clear') pinList.push({ ...pin, at: performance.now(), mine });
    view.pins = pinList;
    deps.pinned?.(pin.kind, mine);
    changed();
  };
  const changed = (): void => deps.changed({ ...view, members: [...view.members] });

  const reset = (): void => {
    client = null;
    pinList = [];
    view.pins = [];
    host?.dispose();
    host = null;
    guest = null;
    Object.assign(view, { role: null, code: null, selfId: 0, members: [], started: false, link: 'closed', hostLostUntil: null, ended: null, waiting: false, rtt: NaN, up: 0, down: 0, resume: null, late: false });
  };

  const saveName = (name: string): string => {
    const n = cleanName(name, 'プレイヤー');
    view.name = n;
    try {
      localStorage.setItem(NAME_KEY, n);
    } catch {
      // private mode
    }
    return n;
  };

  const onJson = (msg: ServerMsg): void => {
    switch (msg.t) {
      case 'welcome':
        view.selfId = msg.id;
        view.code = msg.code;
        view.started = msg.started;
        view.error = null;
        if (view.phase === 'connecting') view.phase = 'lobby';
        if (view.role === 'guest') {
          view.waiting = msg.started && !guest?.mirror;
          if (msg.started && !msg.rejoin) view.late = true;
          try {
            sessionStorage.setItem(SEAT_KEY, JSON.stringify({ code: msg.code, token: msg.token }));
          } catch {
            // private mode
          }
        }
        break;
      case 'roster':
        view.members = msg.members;
        view.started = msg.started;
        if (guest) guest.names = new Map(msg.members.map((m) => [m.id, m.name]));
        break;
      case 'joined':
        host?.joined(msg.id, msg.name, msg.mark);
        break;
      case 'left':
        host?.left(msg.id, msg.gone);
        break;
      case 'started':
        view.started = true;
        if (view.role === 'guest') view.waiting = !guest?.mirror;
        break;
      case 'hostLost':
        view.hostLostUntil = performance.now() + msg.grace * 1000;
        break;
      case 'hostBack':
        view.hostLostUntil = null;
        break;
      case 'closed':
        view.ended = msg.reason;
        break;
      case 'pong':
        break;
    }
    changed();
  };

  const onLink = (link: LinkState, reason?: RoomEndReason | 'network'): void => {
    view.link = link;
    if (link === 'closed') {
      if (view.phase === 'connecting') {
        // Never got in: back to the menu with the reason.
        const err: NetError = reason === 'full' ? 'full' : reason === 'not-found' ? 'not-found' : 'network';
        reset();
        view.phase = 'menu';
        view.error = err;
      } else {
        guest?.stop();
        view.ended = view.ended ?? reason ?? 'network';
        view.phase = 'ended';
        view.hostLostUntil = null;
      }
    }
    changed();
  };

  const connect = (code: string, name: string, token: string | null, role: 'host' | 'guest'): void => {
    view.phase = 'connecting';
    view.role = role;
    view.code = code;
    view.error = null;
    view.ended = null;
    const delay = Number(new URLSearchParams(location.search).get('netDelay') ?? 0);
    client = new RoomClient({
      base: serverBase(), code, name, token, mark: playerMark(), delayMs: Number.isFinite(delay) && delay > 0 ? delay / 2 : 0,
      onJson, onLink,
      onBinary: (bytes) => {
        if (host) host.binary(bytes);
        else guest?.binary(bytes);
      },
    });
    const send = (bytes: Uint8Array): void => client?.sendBinary(bytes);
    if (role === 'host') {
      host = new HostSession({ send }, () => view.selfId, deps.events, deps.applyCommand, (pin) => addPin(pin, false));
    } else {
      guest = new GuestSession({
        send, selfId: () => view.selfId, events: deps.events,
        pin: (pin) => addPin(pin, false),
        world: (mirror) => {
          if (view.phase === 'ended') return;
          view.phase = 'playing';
          view.waiting = false;
          deps.guestWorld(mirror);
          changed();
        },
      });
    }
    changed();
  };

  const net: Net = {
    view,
    active: () => view.phase !== 'off',
    isHost: () => view.role === 'host' && host !== null,
    isGuest: () => view.role === 'guest' && guest !== null && guest.mirror !== null,
    openMenu() {
      if (view.phase !== 'off') return;
      view.phase = 'menu';
      view.error = null;
      changed();
    },
    closeMenu() {
      if (view.phase !== 'menu') return;
      view.phase = 'off';
      changed();
    },
    async create(name, resume) {
      const n = saveName(name);
      view.phase = 'connecting';
      view.error = null;
      changed();
      try {
        const room = await createRoom(serverBase());
        connect(room.code, n, room.hostToken, 'host');
        view.resume = resume ? { day: resume.day, minute: resume.minute, names: resume.names ?? [] } : null;
      } catch (err) {
        console.warn('[net] could not create a room', err);
        reset();
        view.phase = 'menu';
        view.error = 'server';
        changed();
      }
    },
    join(code, name) {
      const c = code.replace(/\D/g, '');
      if (!validCode(c)) {
        view.error = 'bad-code';
        changed();
        return;
      }
      const n = saveName(name);
      let token: string | null = null;
      try {
        const seat = JSON.parse(sessionStorage.getItem(SEAT_KEY) ?? 'null') as { code: string; token: string } | null;
        if (seat?.code === c) token = seat.token;
      } catch {
        // none
      }
      connect(c, n, token, 'guest');
    },
    ready(on) {
      client?.send({ t: 'ready', ready: on });
    },
    async start(difficulty) {
      if (view.role !== 'host' || !client) return;
      if (!view.started) client.send({ t: 'start' });
      if (view.resume) await deps.resumeHostGame();
      else await deps.startHostGame(difficulty);
    },
    leave() {
      const was = view.phase;
      // MP4: the host's leaving ends the room; the game is saved first, and the others are told so.
      const saved = view.role === 'host' && host !== null && was === 'playing' && deps.saveOnLeave();
      client?.leave(saved);
      reset();
      view.phase = 'off';
      view.error = null;
      try {
        sessionStorage.removeItem(SEAT_KEY);
      } catch {
        // none
      }
      changed();
      if (was !== 'off' && was !== 'menu') deps.left();
    },
    hostStarted(state) {
      if (!host) return;
      host.seat(view.name, playerMark()); // MP2: the host's own seat and the guests' bodies in the sim
      view.phase = 'playing';
      host.restart();
      // MP4: the first keyframe waits for the next frame, after the seats above are in the sim (a
      // continued game gives the guests their saved bodies there).
      host.watch(state);
      changed();
    },
    hostFrame(state, speed) {
      if (!host) return;
      host.frame(state, speed);
      tickRates();
    },
    guestFrame(state, realDt, input, consumed) {
      const g = guest;
      if (!g) return 1;
      const a = g.frame(state, realDt, input, consumed);
      view.rtt = g.stats.rtt;
      tickRates();
      return a;
    },
    route(cmd) {
      if (!guest) return false;
      if (LOCAL_COMMANDS.has(cmd.type)) return false;
      guest.command(cmd);
      return true;
    },
    hostCommand(cmd) {
      if (host && cmd.type !== 'setMode' && cmd.type !== 'markSeen') host.hostCommand();
    },
    peerFrames() {
      return host?.peerFrames();
    },
    pin(kind, cell, pos) {
      if (view.phase !== 'playing') return;
      const pin: PinMsg = { kind, cell, pos, from: view.selfId, name: view.name, t: performance.now() };
      addPin(pin, true);
      if (host) host.pin(pin);
      else guest?.pin(pin);
    },
    pins() {
      const now = performance.now();
      if (pinList.some((p) => now - p.at > NET.pinSeconds * 1000)) {
        pinList = pinList.filter((p) => now - p.at <= NET.pinSeconds * 1000);
        view.pins = pinList;
        changed();
      }
      return pinList;
    },
    bodies(realDt) {
      if (host) return host.bodies(realDt);
      if (guest) return guest.bodies;
      return [];
    },
    debug: {
      host: () => host,
      guest: () => guest,
      client: () => client,
      drop: () => client?.drop(),
      totals: () => ({ up: client?.meter.totalUp ?? 0, down: client?.meter.totalDown ?? 0, msgsUp: client?.meter.msgsUp ?? 0, msgsDown: client?.meter.msgsDown ?? 0 }),
    },
  };

  function tickRates(): void {
    const now = performance.now();
    if (!client || now - rateT < 1000) return;
    rateT = now;
    const r = client.meter.rate();
    view.up = r.up;
    view.down = r.down;
    changed();
  }

  return net;
}
