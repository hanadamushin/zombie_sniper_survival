// Keyboard + mouse (Pointer Lock) -> InputFrame for the sim, and UI-level keys -> Commands.
// Touch controls are added by session 10 behind the same interface.
//
// Real-time controls are only sampled in the tactical mode; the pointer is locked only there.

import type { Command } from '../core/commands.ts';
import type { EventBus } from '../core/events.ts';
import { emptyInputFrame, type GameState, type InputFrame, type Mode, type Speed } from '../core/types.ts';
import { INPUT } from '../data/input.ts';
import { TACTICAL } from '../data/tactical.ts';
import { actionForCode, COMPANION_KEYS, PIN_KEYS, SPEED_KEYS, WEAPON_KEYS, type Action } from './bindings.ts';
import { settings } from '../settings.ts';
import { chosenSpeed } from '../sim/time.ts';

export interface InputDeps {
  canvas: HTMLCanvasElement;
  dispatch(cmd: Command): void;
  /** Current game state, or null on the title screen. */
  getState(): GameState | null;
  events: EventBus;
  /** MP2: a pin key (G / H / J / K) was pressed. */
  pin?(kind: (typeof PIN_KEYS)[keyof typeof PIN_KEYS]): void;
}

export interface Input {
  /** Current frame: held controls + one-shot deltas accumulated since the last consume(). */
  poll(): InputFrame;
  /** Clear the one-shot parts. Call after a sim step has received them. */
  consume(): void;
  /** Toggle helpers shared with on-screen buttons. */
  toggleMode(target: 'command' | 'world' | 'menu'): void;
  togglePause(): void;
  dispose(): void;
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

export function createInput(deps: InputDeps): Input {
  const { canvas, dispatch, getState, events } = deps;
  const held = new Set<Action>();
  const frame = emptyInputFrame();
  let fireHeld = false;
  let scopeHeld = false;
  /** Scope latched on with the keyboard (Q); a right-click release or leaving the mode clears it. */
  let scopeToggled = false;
  /** Speed to return to when un-pausing with Space. */
  let resumeSpeed: Speed = 1;
  /** Modes to return to when the world map / menu is closed. */
  let beforeWorld: Mode = 'tactical';
  let beforeMenu: Mode = 'tactical';

  /** Arrow-key aiming: seconds each axis has been held, and the time of the last poll. */
  let lookHeldX = 0;
  let lookHeldY = 0;
  let lastPoll = performance.now();
  const K = INPUT.keyLook;
  const PX_PER_DEG = Math.PI / 180 / TACTICAL.player.lookSensitivity;
  /** Pixels of mouse movement that `dt` seconds of a held arrow key are worth. */
  const keyLook = (heldBefore: number, dt: number, scoped: boolean): number => {
    const k = scoped ? K.scoped : K.hip;
    const u = Math.min(1, (heldBefore + dt / 2) / k.ramp);
    return (k.start + (k.max - k.start) * u * u) * PX_PER_DEG * dt * settings.keyLookSpeed;
  };

  const locked = (): boolean => document.pointerLockElement === canvas;
  /** A full-screen result is up (defeat, or the ending not yet dismissed): the game is not being played. */
  const overlayUp = (s: GameState): boolean => s.flags.defeat === true || (s.research.victory != null && s.flags.endingSeen !== true);
  /** Playing in the tactical view: controls are live and the pointer may be locked. */
  const tactical = (): boolean => {
    const s = getState();
    return s?.mode === 'tactical' && !overlayUp(s);
  };

  /** A lock request is on its way (a second request while one is pending can make Chromium drop both). */
  let lockPending = false;
  const requestLock = (): void => {
    if (locked() || lockPending) return;
    try {
      // May reject (no user gesture, headless): the game stays usable, just without mouse look.
      lockPending = true;
      void Promise.resolve(canvas.requestPointerLock()).catch(() => {}).finally(() => {
        lockPending = false;
      });
    } catch {
      lockPending = false; /* unsupported */
    }
  };

  const clearHeld = (): void => {
    held.clear();
    fireHeld = false;
    scopeHeld = false;
    scopeToggled = false;
  };

  /** Mode asked for since the last poll (commands land in that frame): a quick second press toggles from it. */
  let pendingMode: Mode | null = null;
  const toggleMode = (target: 'command' | 'world' | 'menu'): void => {
    const state = getState();
    if (!state) return;
    const mode = pendingMode ?? state.mode;
    let next: Mode;
    if (target === 'command') next = mode === 'command' ? 'tactical' : 'command';
    else if (mode === target) next = target === 'menu' ? beforeMenu : beforeWorld;
    else next = target;
    dispatch({ type: 'setMode', mode: next });
    pendingMode = next;
    // Request the lock inside the user gesture; the modeChanged handler alone may be too late.
    if (next === 'tactical' && !overlayUp(state)) requestLock();
  };

  const togglePause = (): void => {
    const state = getState();
    if (!state) return;
    // MP3: in a multiplayer game this player's own choice is toggled (the clock follows the room).
    const mine = chosenSpeed(state);
    if (mine === 0) dispatch({ type: 'setSpeed', speed: resumeSpeed });
    else {
      resumeSpeed = mine;
      dispatch({ type: 'setSpeed', speed: 0 });
    }
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    const state = getState();
    if (!state || isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    const action = actionForCode(e.code);
    if (!action) return;
    e.preventDefault(); // Tab focus change, Space scroll, ...
    if (e.repeat) return;
    held.add(action);

    switch (action) {
      case 'toggleCommand': toggleMode('command'); return;
      case 'toggleWorld': toggleMode('world'); return;
      case 'menu': toggleMode('menu'); return;
      case 'pause': togglePause(); return;
      case 'resupply': dispatch({ type: 'resupply' }); return;
      case 'pinHere':
      case 'pinEnemy':
      case 'pinRally':
      case 'pinSupply': deps.pin?.(PIN_KEYS[action]); return;
      case 'speed1':
      case 'speed2':
      case 'speed3': dispatch({ type: 'setSpeed', speed: SPEED_KEYS[action] }); return;
      // MP3: agree to / refuse the proposal to move the party (any layer; the proposer's N withdraws it).
      case 'voteYes':
      case 'voteNo':
        if (state.mp?.proposal) dispatch({ type: 'mpVote', id: state.mp.proposal.id, yes: action === 'voteYes' });
        return;
      default: break;
    }
    if (state.mode !== 'tactical') return;
    switch (action) {
      case 'scopeToggle': scopeToggled = !scopeToggled; break;
      case 'zoomIn': frame.zoomDelta += 1; break;
      case 'zoomOut': frame.zoomDelta -= 1; break;
      case 'reload': frame.reload = true; break;
      case 'knife': frame.knife = true; break;
      case 'interact': frame.interact = true; break;
      case 'crouch': frame.stance = state.player.stance === 'crouch' ? 'stand' : 'crouch'; break;
      case 'prone': frame.stance = state.player.stance === 'prone' ? 'stand' : 'prone'; break;
      case 'zeroUp': frame.zeroDelta += 1; break;
      case 'zeroDown': frame.zeroDelta -= 1; break;
      case 'weapon1':
      case 'weapon2':
      case 'weapon3':
      case 'weaponNext': frame.weaponSlot = WEAPON_KEYS[action]; break;
      // C1: orders to the companions (the sim works out the point the view rests on for Y).
      case 'companionWait':
      case 'companionGoto':
      case 'companionFire': dispatch({ type: 'companionOrder', order: COMPANION_KEYS[action] }); break;
      default: break;
    }
  };

  const onKeyUp = (e: KeyboardEvent): void => {
    const action = actionForCode(e.code);
    if (action) held.delete(action);
  };

  const onMouseDown = (e: MouseEvent): void => {
    if (!tactical()) return;
    if (!locked()) {
      requestLock(); // first click only captures the mouse
      return;
    }
    if (e.button === 0) fireHeld = true;
    // 08: the right button either holds the scope up or toggles it (settings).
    if (e.button === 2) {
      if (settings.scopeMode === 'toggle') scopeToggled = !scopeToggled;
      else scopeHeld = true;
    }
  };
  const onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) fireHeld = false;
    if (e.button === 2 && settings.scopeMode === 'hold') {
      scopeHeld = false;
      scopeToggled = false;
    }
  };
  const onMouseMove = (e: MouseEvent): void => {
    if (!locked() || !tactical()) return;
    frame.lookDX += e.movementX * settings.mouseSens;
    frame.lookDY += e.movementY * settings.mouseSens;
  };
  const onWheel = (e: WheelEvent): void => {
    if (!tactical()) return;
    e.preventDefault();
    frame.zoomDelta += e.deltaY < 0 ? 1 : e.deltaY > 0 ? -1 : 0;
  };
  const onContextMenu = (e: Event): void => e.preventDefault();

  const onLockChange = (): void => {
    if (locked()) return;
    clearHeld();
    // The browser released the pointer (Esc) while playing: open the menu.
    if (tactical()) dispatch({ type: 'setMode', mode: 'menu' });
  };
  const onBlur = (): void => clearHeld();

  const offMode = events.on('modeChanged', (e) => {
    if (e.mode === 'menu') beforeMenu = e.prev;
    if (e.mode === 'world' && e.prev !== 'menu') beforeWorld = e.prev;
    if (e.mode === 'tactical' && tactical()) requestLock();
    else {
      clearHeld();
      if (locked()) document.exitPointerLock();
    }
  });

  // Game over / the ending: hand the cursor back so that the buttons on the screen can be clicked.
  const release = (): void => {
    clearHeld();
    if (locked()) document.exitPointerLock();
  };
  const offDefeat = events.on('defeat', release);
  const offVictory = events.on('victory', release);

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('contextmenu', onContextMenu);
  document.addEventListener('pointerlockchange', onLockChange);

  return {
    poll() {
      // The main loop applies queued commands right after polling: nothing is pending past this point.
      pendingMode = null;
      const active = tactical();
      const has = (a: Action): boolean => active && held.has(a);
      // Arrow keys -> look deltas, in the same units as mouse movement. Nothing accumulates while paused.
      const now = performance.now();
      const dt = Math.min(K.maxStep, Math.max(0, (now - lastPoll) / 1000));
      lastPoll = now;
      const state = getState();
      const dirX = (has('lookRight') ? 1 : 0) - (has('lookLeft') ? 1 : 0);
      const dirY = (has('lookDown') ? 1 : 0) - (has('lookUp') ? 1 : 0);
      const running = state !== null && state.time.speed !== 0;
      const scoped = state?.player.scoped === true;
      if (dirX !== 0 && running) frame.lookDX += dirX * keyLook(lookHeldX, dt, scoped);
      if (dirY !== 0 && running) frame.lookDY += dirY * keyLook(lookHeldY, dt, scoped) * K.pitchFactor;
      lookHeldX = dirX !== 0 ? lookHeldX + dt : 0;
      lookHeldY = dirY !== 0 ? lookHeldY + dt : 0;
      frame.moveX = (has('right') ? 1 : 0) - (has('left') ? 1 : 0);
      frame.moveZ = (has('forward') ? 1 : 0) - (has('back') ? 1 : 0);
      frame.fire = active && (fireHeld || held.has('fire'));
      frame.scope = active && (scopeHeld || scopeToggled);
      // Shift: hold breath while scoped, sprint otherwise.
      const shift = has('sprintOrBreath');
      frame.holdBreath = shift && frame.scope;
      frame.sprint = shift && !frame.scope;
      frame.interactHeld = has('interact');
      return frame;
    },
    consume() {
      frame.lookDX = 0;
      frame.lookDY = 0;
      frame.reload = false;
      frame.stance = null;
      frame.zoomDelta = 0;
      frame.zeroDelta = 0;
      frame.knife = false;
      frame.interact = false;
      frame.weaponSlot = null;
    },
    toggleMode,
    togglePause,
    dispose() {
      offMode();
      offDefeat();
      offVictory();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('pointerlockchange', onLockChange);
    },
  };
}
