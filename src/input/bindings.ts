// Key / button bindings (docs/02_systems_spec.md §3.1). I1: the tables below are the defaults; the
// player's own bindings live in `settings.keyBinds` / `settings.padBinds` (localStorage, per
// browser — never in GameState) and are installed with `setBindings`.
//
// Keyboard values are KeyboardEvent.code, or `Mouse<n>` for a mouse button (MouseEvent.button).
// Gamepad values remember the raw button / axis number of the Gamepad API (works for pads that the
// browser does not give the `standard` mapping too):
//   `b<n>`         button n (or a trigger) pressed
//   `a<n>+` `a<n>-` axis n pushed past half way in that direction
//   prefix `m:`    with the modifier (RB by default) held
//   prefix `h:`    held for INPUT.pad.holdMs (long press); a short press of the same input does the
//                  plain binding on release
// e.g. `m:b0` RB + A, `h:b8` Back held. Stick rows (`padMoveX` …) hold one axis whose sign points
// right / forward / right / up.

export const KEYS = {
  forward: ['KeyW'],
  back: ['KeyS'],
  left: ['KeyA'],
  right: ['KeyD'],
  // 07b: the arrow keys aim (they used to double as movement). Rates: data/input.ts.
  lookUp: ['ArrowUp'],
  lookDown: ['ArrowDown'],
  lookLeft: ['ArrowLeft'],
  lookRight: ['ArrowRight'],
  sprintOrBreath: ['ShiftLeft', 'ShiftRight'],
  // I1: the mouse buttons are bindings too. `scope` follows settings.scopeMode (hold / toggle).
  fire: ['Mouse0', 'KeyF'],
  scope: ['Mouse2'],
  // Keyboard alternatives to the mouse buttons / wheel (touchpads cannot hold right + left click).
  scopeToggle: ['KeyQ'],
  zoomIn: ['Equal', 'NumpadAdd'],
  zoomOut: ['Minus', 'NumpadSubtract'],
  reload: ['KeyR'],
  crouch: ['KeyC'],
  prone: ['KeyZ'],
  zeroUp: ['PageUp'],
  zeroDown: ['PageDown'],
  knife: ['KeyV'],
  // W1: weapons — 4 / 5 the long guns, 6 the sidearm, X the next one (1 / 2 / 3 stay the speeds).
  weapon1: ['Digit4', 'Numpad4'],
  weapon2: ['Digit5', 'Numpad5'],
  weapon3: ['Digit6', 'Numpad6'],
  weaponNext: ['KeyX'],
  interact: ['KeyE'],
  // I1: separate sprint / hold breath (the pad's L3 / LB); the keyboard's Shift does both.
  sprint: [],
  holdBreath: [],
  // MP2: pins (multiplayer only; on the ground where the view points, or on the strategic map's cell)
  pinHere: ['KeyG'],
  pinEnemy: ['KeyH'],
  pinRally: ['KeyJ'],
  pinSupply: ['KeyK'],
  // MP3: the proposal to move the party — O agree, N refuse (multiplayer only)
  voteYes: ['KeyO'],
  voteNo: ['KeyN'],
  // C1: companions — T follow / wait, Y go there (where the view points), U fire at will / hold fire.
  companionWait: ['KeyT'],
  companionGoto: ['KeyY'],
  companionFire: ['KeyU'],
  resupply: ['KeyB'],
  toggleCommand: ['Tab'],
  toggleWorld: ['KeyM'],
  pause: ['Space'],
  speed1: ['Digit1', 'Numpad1'],
  speed2: ['Digit2', 'Numpad2'],
  speed3: ['Digit3', 'Numpad3'],
  menu: ['Escape'],
} as const satisfies Record<string, readonly string[]>;

export type Action = keyof typeof KEYS;

/** I1: what only the gamepad has — the sticks, the modifier and the on-screen cursor. */
export type PadOnly =
  | 'padMoveX' | 'padMoveY' | 'padLookX' | 'padLookY'
  | 'modifier'
  | 'uiClick' | 'uiBack' | 'uiTabPrev' | 'uiTabNext' | 'uiZoomIn' | 'uiZoomOut' | 'uiSpeedDown' | 'uiSpeedUp';
export type PadAction = Action | PadOnly;

/** Gamepad defaults (Xbox 360 layout as the `standard` mapping numbers it; docs/02 §3.1). */
export const PAD: Partial<Record<PadAction, readonly string[]>> = {
  padMoveX: ['a0+'],
  padMoveY: ['a1-'],
  padLookX: ['a2+'],
  padLookY: ['a3-'],
  sprint: ['b10'], // L3
  crouch: ['b11'], // R3
  prone: ['h:b11'], // R3 held
  scope: ['b6'], // LT
  fire: ['b7'], // RT
  holdBreath: ['b4'], // LB (while scoped)
  interact: ['b0'], // A (held: the same as holding E)
  resupply: ['b1'], // B
  reload: ['b2'], // X
  weaponNext: ['b3'], // Y
  zoomIn: ['b12'], // d-pad
  zoomOut: ['b13'],
  zeroDown: ['b14'],
  zeroUp: ['b15'],
  modifier: ['b5'], // RB
  // RB + …: the actions with many keys
  companionGoto: ['m:b0'],
  companionWait: ['m:b1'],
  knife: ['m:b2'],
  companionFire: ['m:b3'],
  pinHere: ['m:b12'],
  pinEnemy: ['m:b15'],
  pinRally: ['m:b13'],
  pinSupply: ['m:b14'],
  voteYes: ['m:b9'],
  voteNo: ['m:b8'],
  toggleCommand: ['b8'], // Back
  toggleWorld: ['h:b8'], // Back held
  menu: ['b9'], // Start
  // The cursor outside the tactical view
  uiClick: ['b0'],
  uiBack: ['b1'],
  uiTabPrev: ['b4'],
  uiTabNext: ['b5'],
  uiZoomOut: ['b6'],
  uiZoomIn: ['b7'],
  uiSpeedDown: ['b14'],
  uiSpeedUp: ['b15'],
};

/** Two slots per action (the settings table's columns). */
export type Slots = [string | null, string | null];
export type KeyBinds = Record<Action, Slots>;
export type PadBinds = Record<PadAction, Slots>;

export type Device = 'kbm' | 'pad';
/** Where an action works: a pad input may do one thing in the tactical view and another on the cursor. */
export type ActionContext = 'tactical' | 'ui' | 'global';

export interface ActionDef {
  id: PadAction;
  /** Group heading in the settings table (bind.group.*). */
  group: 'move' | 'aim' | 'act' | 'party' | 'layer' | 'cursor';
  ctx: ActionContext;
  kbd: boolean;
  pad: boolean;
  /** Stick row: one axis, recorded by tilting the stick. */
  stick?: boolean;
}

const def = (id: PadAction, group: ActionDef['group'], ctx: ActionContext, kbd = true, pad = true, stick = false): ActionDef => ({ id, group, ctx, kbd, pad, stick });

/** Every bindable action, in the order the settings table lists them. */
export const ACTIONS: readonly ActionDef[] = [
  def('padMoveX', 'move', 'tactical', false, true, true),
  def('padMoveY', 'move', 'tactical', false, true, true),
  def('forward', 'move', 'tactical'),
  def('back', 'move', 'tactical'),
  def('left', 'move', 'tactical'),
  def('right', 'move', 'tactical'),
  def('sprintOrBreath', 'move', 'tactical'),
  def('sprint', 'move', 'tactical'),
  def('crouch', 'move', 'tactical'),
  def('prone', 'move', 'tactical'),
  def('padLookX', 'aim', 'tactical', false, true, true),
  def('padLookY', 'aim', 'tactical', false, true, true),
  def('lookUp', 'aim', 'tactical'),
  def('lookDown', 'aim', 'tactical'),
  def('lookLeft', 'aim', 'tactical'),
  def('lookRight', 'aim', 'tactical'),
  def('fire', 'aim', 'tactical'),
  def('scope', 'aim', 'tactical'),
  def('scopeToggle', 'aim', 'tactical'),
  def('holdBreath', 'aim', 'tactical'),
  def('zoomIn', 'aim', 'tactical'),
  def('zoomOut', 'aim', 'tactical'),
  def('zeroUp', 'aim', 'tactical'),
  def('zeroDown', 'aim', 'tactical'),
  def('reload', 'aim', 'tactical'),
  def('weapon1', 'aim', 'tactical'),
  def('weapon2', 'aim', 'tactical'),
  def('weapon3', 'aim', 'tactical'),
  def('weaponNext', 'aim', 'tactical'),
  def('knife', 'aim', 'tactical'),
  def('interact', 'act', 'tactical'),
  def('resupply', 'act', 'tactical'),
  def('modifier', 'act', 'tactical', false, true),
  def('companionWait', 'party', 'tactical'),
  def('companionGoto', 'party', 'tactical'),
  def('companionFire', 'party', 'tactical'),
  def('pinHere', 'party', 'global'),
  def('pinEnemy', 'party', 'global'),
  def('pinRally', 'party', 'global'),
  def('pinSupply', 'party', 'global'),
  def('voteYes', 'party', 'global'),
  def('voteNo', 'party', 'global'),
  def('toggleCommand', 'layer', 'global'),
  def('toggleWorld', 'layer', 'global'),
  def('menu', 'layer', 'global'),
  def('pause', 'layer', 'global'),
  def('speed1', 'layer', 'global'),
  def('speed2', 'layer', 'global'),
  def('speed3', 'layer', 'global'),
  def('uiClick', 'cursor', 'ui', false),
  def('uiBack', 'cursor', 'ui', false),
  def('uiTabPrev', 'cursor', 'ui', false),
  def('uiTabNext', 'cursor', 'ui', false),
  def('uiZoomIn', 'cursor', 'ui', false),
  def('uiZoomOut', 'cursor', 'ui', false),
  def('uiSpeedDown', 'cursor', 'ui', false),
  def('uiSpeedUp', 'cursor', 'ui', false),
];

export const ACTION_DEF = new Map<PadAction, ActionDef>(ACTIONS.map((d) => [d.id, d]));
export const KEY_ACTIONS: readonly Action[] = ACTIONS.filter((d) => d.kbd).map((d) => d.id as Action);
export const PAD_ACTIONS: readonly PadAction[] = ACTIONS.filter((d) => d.pad).map((d) => d.id);

/**
 * Actions that must have a binding before the table is saved without a warning: shooting, moving,
 * the scope, talking / picking up and the menu (and, on the pad, clicking with the cursor).
 * Each entry is a list of alternatives: one of them bound is enough.
 */
export const REQUIRED: Record<Device, readonly (readonly PadAction[])[]> = {
  kbm: [['fire'], ['forward'], ['back'], ['left'], ['right'], ['scope', 'scopeToggle'], ['interact'], ['menu']],
  pad: [['fire'], ['padMoveX'], ['padMoveY'], ['padLookX'], ['padLookY'], ['scope', 'scopeToggle'], ['interact'], ['menu'], ['uiClick']],
};

const slotsOf = (list: readonly string[] | undefined): Slots => [list?.[0] ?? null, list?.[1] ?? null];

export function defaultKeyBinds(): KeyBinds {
  const out = {} as KeyBinds;
  for (const a of KEY_ACTIONS) out[a] = slotsOf(KEYS[a]);
  return out;
}

export function defaultPadBinds(): PadBinds {
  const out = {} as PadBinds;
  for (const a of PAD_ACTIONS) out[a] = slotsOf(PAD[a]);
  return out;
}

const KEY_RE = /^(Mouse\d|[A-Za-z][A-Za-z0-9]*)$/;
const PAD_RE = /^(m:)?(h:)?(b\d{1,2}|a\d{1,2}[+-])$/;
const STICK_RE = /^a\d{1,2}[+-]$/;

/**
 * Stored bindings over the defaults: an action missing from storage (an older save of the
 * settings, or an action added later) gets its default; malformed values become empty.
 */
export function sanitizeBinds<T extends Device>(raw: unknown, device: T): T extends 'kbm' ? KeyBinds : PadBinds {
  const base: Record<string, Slots> = device === 'kbm' ? defaultKeyBinds() : defaultPadBinds();
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  for (const action of Object.keys(base)) {
    const v = r[action];
    if (!Array.isArray(v)) continue;
    const stick = ACTION_DEF.get(action as PadAction)?.stick === true;
    const ok = (x: unknown): string | null => {
      if (typeof x !== 'string') return null;
      if (device === 'kbm') return KEY_RE.test(x) ? x : null;
      return (stick ? STICK_RE : PAD_RE).test(x) ? x : null;
    };
    base[action] = [ok(v[0]), stick ? null : ok(v[1])];
  }
  return base as T extends 'kbm' ? KeyBinds : PadBinds;
}

/**
 * Actions that are held rather than pressed once. On the pad a button that also has a long-press
 * binding only does its short one when let go, which is no good for these: putting one of them on
 * a button takes the long press of that button off (and the other way round).
 */
export const CONTINUOUS: ReadonlySet<PadAction> = new Set<PadAction>([
  'fire', 'scope', 'holdBreath', 'sprintOrBreath', 'sprint', 'interact', 'forward', 'back', 'left', 'right',
  'lookUp', 'lookDown', 'lookLeft', 'lookRight', 'uiClick', 'uiZoomIn', 'uiZoomOut', 'modifier',
]);

/** `m:h:b3` <-> `m:b3`: the long and the short press of the same button. */
function holdPartner(input: string): { partner: string; hold: boolean } {
  const m = /^(m:)?(h:)?(.*)$/.exec(input)!;
  return { partner: `${m[1] ?? ''}${m[2] ? '' : 'h:'}${m[3]}`, hold: !!m[2] };
}

function overlaps(a: ActionContext, b: ActionContext): boolean {
  return a === b || a === 'global' || b === 'global';
}

export interface Removed {
  action: PadAction;
  slot: 0 | 1;
  input: string;
}

/**
 * Put `input` on `action`'s `slot` (null empties it). The same input on another action whose
 * context overlaps (keyboard: any other action) is taken off there; the result lists what was
 * taken off so that the screen can say so. Pure: the tables passed in are not changed.
 */
export function assignBinding<B extends Partial<Record<PadAction, Slots>>>(binds: B, device: Device, action: PadAction, slot: 0 | 1, input: string | null): { binds: B; removed: Removed[] } {
  const next = {} as B;
  for (const k of Object.keys(binds) as (keyof B)[]) next[k] = [...(binds[k] as Slots)] as B[keyof B];
  const removed: Removed[] = [];
  const ctx = ACTION_DEF.get(action)?.ctx ?? 'tactical';
  if (input !== null) {
    const pair = device === 'pad' && !ACTION_DEF.get(action)?.stick ? holdPartner(input) : null;
    for (const other of Object.keys(next) as PadAction[]) {
      const slots = next[other] as Slots;
      const otherCtx = ACTION_DEF.get(other)?.ctx ?? 'tactical';
      if (device === 'pad' && !overlaps(ctx, otherCtx)) continue;
      // The long / short press of the same button, when either side is held rather than pressed.
      const partnerClash = pair !== null && (pair.hold ? CONTINUOUS.has(other) : CONTINUOUS.has(action));
      for (const i of [0, 1] as const) {
        if (other === action && i === slot) continue;
        if (slots[i] === input || (partnerClash && slots[i] === pair.partner)) {
          const was = slots[i]!;
          slots[i] = null;
          if (other !== action) removed.push({ action: other, slot: i, input: was });
        }
      }
    }
  }
  const own = (next[action] as Slots | undefined) ?? [null, null];
  own[slot] = input;
  (next as Record<string, Slots>)[action] = own;
  return { binds: next, removed };
}

/** Required actions that have no binding left (each entry: the first of its alternatives). */
export function missingRequired(binds: Partial<Record<PadAction, Slots>>, device: Device): PadAction[] {
  const out: PadAction[] = [];
  for (const alts of REQUIRED[device]) {
    if (!alts.some((a) => (binds[a] ?? [null, null]).some((x) => x !== null))) out.push(alts[0]!);
  }
  return out;
}

// --- the live keyboard lookup (rebuilt when the settings change) -------------------------------

let lookup = new Map<string, Action[]>();

/** Install the player's keyboard / mouse bindings (input/index.ts does this from the settings). */
export function setKeyBindings(binds: KeyBinds): void {
  const next = new Map<string, Action[]>();
  for (const action of KEY_ACTIONS) {
    for (const code of binds[action] ?? []) {
      if (!code) continue;
      const list = next.get(code) ?? [];
      list.push(action);
      next.set(code, list);
    }
  }
  lookup = next;
}
setKeyBindings(defaultKeyBinds());

/** The actions a key (KeyboardEvent.code) or mouse button (`Mouse<n>`) is bound to. */
export function actionsForCode(code: string): readonly Action[] {
  return lookup.get(code) ?? [];
}

/** The first action a key is bound to (kept for older callers). */
export function actionForCode(code: string): Action | undefined {
  return lookup.get(code)?.[0];
}

/** W1: loadout slots selected by the 4 / 5 / 6 keys (X: the next one, -1). */
export const WEAPON_KEYS = { weapon1: 0, weapon2: 1, weapon3: 2, weaponNext: -1 } as const;

/** MP2: the pin each key sets. */
export const PIN_KEYS = { pinHere: 'here', pinEnemy: 'enemy', pinRally: 'rally', pinSupply: 'supply' } as const;

/** Speeds selected by the 1 / 2 / 3 keys. */
export const SPEED_KEYS = { speed1: 1, speed2: 3, speed3: 10 } as const;

/** I1: the speeds the d-pad steps through on the command view and the strategic map. */
export const PAD_SPEEDS = [0, 1, 3, 10] as const;

/** C1: the order each companion key gives. */
export const COMPANION_KEYS = { companionWait: 'toggleWait', companionGoto: 'goto', companionFire: 'toggleFire' } as const;

/**
 * Swap the A and B buttons (buttons 0 and 1 of the standard mapping) everywhere in the pad's
 * bindings — the cursor's "click" / "back" and the field's actions alike, held and RB + forms too.
 * Pressing it again swaps them back. (Client's request after I1: a one-press A / B switch.)
 */
export function swapAB(binds: PadBinds): PadBinds {
  const flip = (v: string | null): string | null => {
    if (v === null) return v;
    const m = /^((?:[mh]:)?)b([01])$/.exec(v);
    return m ? `${m[1]}b${m[2] === '0' ? 1 : 0}` : v;
  };
  const out = {} as PadBinds;
  for (const k of Object.keys(binds) as PadAction[]) out[k] = [flip(binds[k][0]), flip(binds[k][1])];
  return out;
}
