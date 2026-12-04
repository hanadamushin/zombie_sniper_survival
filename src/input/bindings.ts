// Key bindings (docs/02_systems_spec.md §3.1). Values are KeyboardEvent.code.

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
  // Keyboard alternatives to the mouse buttons / wheel (touchpads cannot hold right + left click).
  fire: ['KeyF'],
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
} as const;

export type Action = keyof typeof KEYS;

const lookup = new Map<string, Action>();
for (const action of Object.keys(KEYS) as Action[]) for (const code of KEYS[action]) lookup.set(code, action);

export function actionForCode(code: string): Action | undefined {
  return lookup.get(code);
}

/** W1: loadout slots selected by the 4 / 5 / 6 keys (X: the next one, -1). */
export const WEAPON_KEYS = { weapon1: 0, weapon2: 1, weapon3: 2, weaponNext: -1 } as const;

/** MP2: the pin each key sets. */
export const PIN_KEYS = { pinHere: 'here', pinEnemy: 'enemy', pinRally: 'rally', pinSupply: 'supply' } as const;

/** Speeds selected by the 1 / 2 / 3 keys. */
export const SPEED_KEYS = { speed1: 1, speed2: 3, speed3: 10 } as const;

/** C1: the order each companion key gives. */
export const COMPANION_KEYS = { companionWait: 'toggleWait', companionGoto: 'goto', companionFire: 'toggleFire' } as const;
