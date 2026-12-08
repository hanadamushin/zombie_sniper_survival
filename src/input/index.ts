// Keyboard + mouse (Pointer Lock) + gamepad (I1) -> InputFrame for the sim, and UI-level keys -> Commands.
// Touch controls are added by session 10 behind the same interface.
//
// Real-time controls are only sampled in the tactical mode; the pointer is locked only there.
// I1: every key, mouse button and pad button goes through the player's bindings (settings.keyBinds /
// settings.padBinds; defaults in bindings.ts). The gamepad is read once per frame in update(); outside
// the tactical view it drives an on-screen cursor (cursor.ts).

import type { Command } from '../core/commands.ts';
import type { EventBus } from '../core/events.ts';
import { emptyInputFrame, type GameState, type InputFrame, type Mode, type Speed } from '../core/types.ts';
import { INPUT } from '../data/input.ts';
import { TACTICAL } from '../data/tactical.ts';
import {
  actionsForCode, COMPANION_KEYS, PAD_SPEEDS, PIN_KEYS, setKeyBindings, SPEED_KEYS, WEAPON_KEYS, ACTION_DEF,
  type Action, type PadAction,
} from './bindings.ts';
import { onSettings, settings } from '../settings.ts';
import { chosenSpeed } from '../sim/time.ts';
import { capturing, finishCapture } from './capture.ts';
import { createPadCursor, stepRange, type PadCursor } from './cursor.ts';
import { padView, updatePadView } from './device.ts';
import { modalOpen, onModal } from './modal.ts';
import { axisValue, PadCapture, padActive, padLook, PadRouter, parsePadInput, shapeStick, type PadSnapshot } from './pad.ts';
import './labels.ts'; // installs the key names into the texts (t())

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
  /** I1: once per animation frame (the title screen too): read the gamepad, move its cursor. */
  update(now: number): void;
  /** Toggle helpers shared with on-screen buttons. */
  toggleMode(target: 'command' | 'world' | 'menu'): void;
  togglePause(): void;
  dispose(): void;
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

type GamepadLike = PadSnapshot & { connected?: boolean; vibrationActuator?: { playEffect?(type: string, params: Record<string, number>): Promise<unknown> } | null };

export function createInput(deps: InputDeps): Input {
  const { canvas, dispatch, getState, events } = deps;
  /** Keyboard keys and mouse buttons held, as actions. */
  const held = new Set<Action>();
  /** Gamepad actions held (from the router, every frame). */
  let padHeld = new Set<PadAction>();
  const frame = emptyInputFrame();
  /** Scope latched on (Q, or the scope button in toggle mode); a release in hold mode or leaving the mode clears it. */
  let scopeToggled = false;
  /** L3: sprint until the stick comes back to the middle. */
  let padSprint = false;
  /** Left stick, shaped (x right, y forward). */
  let padMove: [number, number] = [0, 0];
  /** Speed to return to when un-pausing with Space. */
  let resumeSpeed: Speed = 1;
  /** Modes to return to when the world map / menu is closed. */
  let beforeWorld: Mode = 'tactical';
  let beforeMenu: Mode = 'tactical';

  setKeyBindings(settings.keyBinds);
  const offSettings = onSettings((s) => setKeyBindings(s.keyBinds));

  /** Arrow-key aiming: seconds each axis has been held, and the time of the last poll. */
  let lookHeldX = 0;
  let lookHeldY = 0;
  let lastPoll = performance.now();
  const K = INPUT.keyLook;
  const PAD = INPUT.pad;
  const PX_PER_DEG = Math.PI / 180 / TACTICAL.player.lookSensitivity;
  /** Pixels of mouse movement that `dt` seconds of a held arrow key are worth. */
  const keyLook = (heldBefore: number, dt: number, scoped: boolean): number => {
    const k = scoped ? K.scoped : K.hip;
    const u = Math.min(1, (heldBefore + dt / 2) / k.ramp);
    return (k.start + (k.max - k.start) * u * u) * PX_PER_DEG * dt * settings.keyLookSpeed;
  };

  const locked = (): boolean => document.pointerLockElement === canvas;
  /** A full-screen result is up (defeat, or the ending not yet dismissed): the game is not being played. */
  // N1: a dialog over the view (naming the partner) counts as well.
  const overlayUp = (s: GameState): boolean => s.flags.defeat === true || (s.research.victory != null && s.flags.endingSeen !== true) || modalOpen();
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
    scopeToggled = false;
    padSprint = false;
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
    setMode(next);
  };
  const setMode = (next: Mode): void => {
    const state = getState();
    if (!state) return;
    dispatch({ type: 'setMode', mode: next });
    pendingMode = next;
    // Request the lock inside the user gesture; the modeChanged handler alone may be too late.
    if (next === 'tactical' && !overlayUp(state) && padView.device === 'kbm') requestLock();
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

  /** I1: the d-pad on the command view / strategic map steps through pause, x1, x3, x10. */
  const stepSpeed = (state: GameState, dir: 1 | -1): void => {
    const mine = chosenSpeed(state);
    let i = PAD_SPEEDS.findIndex((v) => v === mine);
    if (i < 0) i = 1;
    const next = PAD_SPEEDS[Math.max(0, Math.min(PAD_SPEEDS.length - 1, i + dir))]!;
    if (next !== mine) dispatch({ type: 'setSpeed', speed: next });
  };

  /** An action went down (keyboard, mouse or pad). */
  const press = (action: PadAction, src: 'kbm' | 'pad'): void => {
    const state = getState();
    if (!state) return;
    switch (action) {
      case 'toggleCommand':
        // I1: on the pad, Back leaves the strategic map for the tactical view (the keyboard has Tab / M).
        if (src === 'pad' && (pendingMode ?? state.mode) === 'world') setMode('tactical');
        else toggleMode('command');
        return;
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
      case 'scope':
        if ((src === 'pad' ? settings.padScopeMode : settings.scopeMode) === 'toggle') scopeToggled = !scopeToggled;
        break;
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
      case 'sprint': if (src === 'pad') padSprint = !padSprint; break;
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

  /** An action came back up. */
  const release = (action: PadAction, src: 'kbm' | 'pad'): void => {
    // 08: with the scope on "hold", letting go of it also drops a toggled scope (Q).
    if (action === 'scope' && (src === 'pad' ? settings.padScopeMode : settings.scopeMode) === 'hold') scopeToggled = false;
  };

  const useKbm = (e: Event): void => {
    if (e.isTrusted && padView.device !== 'kbm') updatePadView({ device: 'kbm' });
  };

  /** A click that ends a mouse-button capture must not also press what is under it. */
  let swallowClick = false;

  const onKeyDown = (e: KeyboardEvent): void => {
    const cap = capturing();
    if (cap) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (e.code === 'Escape') finishCapture({ kind: 'cancel' });
      else if (e.code === 'Delete' || e.code === 'Backspace') finishCapture({ kind: 'clear' });
      else if (cap.device === 'kbm') finishCapture({ kind: 'set', input: e.code });
      return;
    }
    useKbm(e);
    const state = getState();
    if (!state || isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    const actions = actionsForCode(e.code);
    if (actions.length === 0) return;
    e.preventDefault(); // Tab focus change, Space scroll, ...
    if (e.repeat) return;
    for (const action of actions) {
      held.add(action);
      press(action, 'kbm');
    }
  };

  const onKeyUp = (e: KeyboardEvent): void => {
    for (const action of actionsForCode(e.code)) {
      held.delete(action);
      release(action, 'kbm');
    }
  };

  const onCaptureMouse = (e: MouseEvent): void => {
    const cap = capturing();
    if (!cap || cap.device !== 'kbm' || !e.isTrusted) return;
    e.preventDefault();
    e.stopPropagation();
    swallowClick = e.button === 0; // only the left button is followed by a click
    finishCapture({ kind: 'set', input: `Mouse${e.button}` });
  };
  const onCaptureClick = (e: MouseEvent): void => {
    if (!swallowClick) return;
    swallowClick = false;
    e.preventDefault();
    e.stopPropagation();
  };

  const onMouseDown = (e: MouseEvent): void => {
    useKbm(e);
    if (!tactical()) return;
    if (!locked()) {
      requestLock(); // first click only captures the mouse
      return;
    }
    for (const action of actionsForCode(`Mouse${e.button}`)) {
      held.add(action);
      press(action, 'kbm');
    }
  };
  const onMouseUp = (e: MouseEvent): void => {
    for (const action of actionsForCode(`Mouse${e.button}`)) {
      held.delete(action);
      release(action, 'kbm');
    }
  };
  const onMouseMove = (e: MouseEvent): void => {
    if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) useKbm(e);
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
    if (e.mode === 'tactical' && tactical()) {
      if (padView.device === 'kbm') requestLock();
    } else {
      clearHeld();
      if (locked()) document.exitPointerLock();
    }
  });

  // Game over / the ending: hand the cursor back so that the buttons on the screen can be clicked.
  const releaseAll = (): void => {
    clearHeld();
    if (locked()) document.exitPointerLock();
  };
  const offDefeat = events.on('defeat', releaseAll);
  // N1: a dialog opened over the view lets the cursor go; closing it takes it back.
  const offModal = onModal((open) => {
    if (open) releaseAll();
    else if (tactical() && padView.device === 'kbm') requestLock();
  });
  const offVictory = events.on('victory', releaseAll);

  // --- I1: gamepad ------------------------------------------------------------------------------

  let pad: GamepadLike | null = null;
  let padId: string | null = null;
  const router = new PadRouter();
  let cursor: PadCursor | null = null;
  let padCapture: { req: object; cap: PadCapture } | null = null;
  /** After a capture: ignore the pad until everything on it is let go. */
  let padQuiet = false;
  let lastUpdate = performance.now();

  const readPad = (): GamepadLike | null => {
    let list: ArrayLike<GamepadLike | null>;
    try {
      list = (navigator.getGamepads?.() ?? []) as unknown as ArrayLike<GamepadLike | null>;
    } catch {
      return null; // blocked by a permissions policy
    }
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (p && p.connected !== false) return p;
    }
    return null;
  };

  const rumble = (kind: keyof typeof PAD.rumble): void => {
    if (!settings.padVibration || padView.device !== 'pad' || !pad) return;
    const r = PAD.rumble[kind];
    try {
      void pad.vibrationActuator?.playEffect?.('dual-rumble', { startDelay: 0, duration: r.duration, strongMagnitude: r.strong, weakMagnitude: r.weak })?.catch(() => {});
    } catch {
      /* no rumble */
    }
  };
  const offShot = events.on('shotFired', () => rumble('shot'));
  const offHurt = events.on('playerHurt', (e) => {
    if (e.cause === 'bite') rumble('bitten');
  });

  const pressUi = (action: PadAction): void => {
    const state = getState();
    const c = cursor;
    switch (action) {
      case 'uiClick': c?.down(); return;
      case 'uiBack':
        if (c?.back()) return; // the drop-down's choices closed
        if (state) toggleMode('menu'); // the same as Esc
        return;
      case 'uiTabPrev': c?.tab(-1); return;
      case 'uiTabNext': c?.tab(1); return;
      case 'uiSpeedDown':
      case 'uiSpeedUp': {
        const dir = action === 'uiSpeedUp' ? 1 : -1;
        if (stepRange(c?.target() ?? null, dir)) return;
        if (state && (state.mode === 'command' || state.mode === 'world')) stepSpeed(state, dir);
        return;
      }
      default: break;
    }
  };

  const update = (now: number): void => {
    const dt = Math.min(K.maxStep, Math.max(0, (now - lastUpdate) / 1000));
    lastUpdate = now;
    pad = readPad();
    const id = pad?.id ?? null;
    if (id !== padId) {
      if (id) updatePadView({ connected: true, name: id, standard: pad!.mapping === 'standard', notice: { kind: 'connected', at: performance.now() } });
      else updatePadView({ connected: false, modifier: false, notice: { kind: 'disconnected', at: performance.now() } });
      padId = id;
      router.reset();
    }
    if (!pad) {
      padHeld = new Set();
      padMove = [0, 0];
      cursor?.show(false);
      return;
    }

    const cap = capturing();
    if (cap?.device === 'pad') {
      if (!padCapture || padCapture.req !== cap) {
        const d = ACTION_DEF.get(cap.action);
        const menu = settings.padBinds.menu[0];
        padCapture = {
          req: cap,
          cap: new PadCapture({
            stick: d?.stick === true,
            modifier: parsePadInput(settings.padBinds.modifier[0] ?? '')?.base ?? null,
            cancel: cap.action === 'menu' ? null : (parsePadInput(menu ?? '')?.base ?? null),
            allowMod: d?.ctx !== 'ui' && cap.action !== 'modifier',
          }),
        };
      }
      const r = padCapture.cap.update(pad, now);
      if (r) finishCapture(r.kind === 'set' ? { kind: 'set', input: r.input } : { kind: 'cancel' });
      padQuiet = true;
      padHeld = new Set();
      padMove = [0, 0];
      return;
    }
    padCapture = null;

    const touched = padActive(pad, settings.padDeadzone);
    if (touched && padView.device !== 'pad') updatePadView({ device: 'pad' });
    const ui = !tactical();
    if (ui && !cursor) cursor = createPadCursor();
    cursor?.show(ui && padView.device === 'pad');

    if (padQuiet) {
      if (touched) return;
      padQuiet = false;
      router.reset();
    }

    const out = router.update(pad, settings.padBinds, ui ? 'ui' : 'tactical', now);
    padHeld = out.held;
    updatePadView({ modifier: !ui && out.modifier });
    for (const a of out.presses) {
      if (ACTION_DEF.get(a)?.ctx === 'ui') pressUi(a);
      else press(a, 'pad');
    }
    for (const a of out.releases) {
      if (a === 'uiClick') cursor?.up();
      else release(a, 'pad');
    }

    const b = settings.padBinds;
    let mx = axisValue(pad, b.padMoveX[0]);
    let my = axisValue(pad, b.padMoveY[0]);
    let lx = axisValue(pad, b.padLookX[0]);
    let ly = axisValue(pad, b.padLookY[0]);
    if (settings.padSwapSticks) [mx, my, lx, ly] = [lx, ly, mx, my];
    const dz = settings.padDeadzone;
    const [smx, smy] = shapeStick(mx, my, dz, PAD.moveCurve);
    const [slx, sly] = shapeStick(lx, ly, dz, PAD.curve);
    if (ui) {
      padMove = [0, 0];
      padSprint = false;
      if (cursor) {
        cursor.move(smx * PAD.cursorSpeed * dt, -smy * PAD.cursorSpeed * dt);
        cursor.scroll(slx * PAD.scrollSpeed * dt, -sly * PAD.scrollSpeed * dt);
        if (padHeld.has('uiZoomIn')) cursor.wheel(-PAD.zoomRate * dt);
        if (padHeld.has('uiZoomOut')) cursor.wheel(PAD.zoomRate * dt);
      }
      return;
    }
    padMove = [smx, smy];
    if (Math.hypot(smx, smy) < 0.3) padSprint = false;
    const state = getState();
    if (state && state.time.speed !== 0) {
      const [dx, dy] = padLook(slx, sly, dt, state.player.scoped, { sensX: settings.padSensX, sensY: settings.padSensY, invertY: settings.padInvertY });
      frame.lookDX += dx;
      frame.lookDY += dy;
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('mousedown', onCaptureMouse, true);
  window.addEventListener('click', onCaptureClick, true);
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
      const has = (a: PadAction): boolean => active && (held.has(a as Action) || padHeld.has(a));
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
      const clamp1 = (v: number): number => Math.max(-1, Math.min(1, v));
      frame.moveX = clamp1((has('right') ? 1 : 0) - (has('left') ? 1 : 0) + (active ? padMove[0] : 0));
      frame.moveZ = clamp1((has('forward') ? 1 : 0) - (has('back') ? 1 : 0) + (active ? padMove[1] : 0));
      frame.fire = has('fire');
      const holdScope = (settings.scopeMode === 'hold' && held.has('scope')) || (settings.padScopeMode === 'hold' && padHeld.has('scope'));
      frame.scope = active && (holdScope || scopeToggled);
      // Shift: hold breath while scoped, sprint otherwise. The pad has a button for each.
      const shift = has('sprintOrBreath');
      frame.holdBreath = (shift || has('holdBreath')) && frame.scope;
      frame.sprint = ((shift && !frame.scope) || has('sprint') || (active && padSprint)) && !frame.scope;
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
    update,
    toggleMode,
    togglePause,
    dispose() {
      offMode();
      offDefeat();
      offModal();
      offVictory();
      offShot();
      offHurt();
      offSettings();
      cursor?.dispose();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('mousedown', onCaptureMouse, true);
      window.removeEventListener('click', onCaptureClick, true);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('pointerlockchange', onLockChange);
    },
  };
}
