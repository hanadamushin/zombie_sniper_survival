// I1: names of keys, mouse buttons and gamepad buttons / axes as the screen shows them, and the
// `{@action}` placeholders of the texts in ui/i18n/ja.ts: they name the binding of the device used
// last, so that "E で調べる" becomes "A で調べる" once the gamepad is touched (and follows the
// player's own bindings). Importing this module installs the resolver into t().

import { settings } from '../settings.ts';
import { setTextResolver, t, type TextKey } from '../ui/i18n/ja.ts';
import { KEYS, type Device, type PadAction } from './bindings.ts';
import { padView } from './device.ts';
import { parsePadInput } from './pad.ts';

const KEY_NAMES: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  ShiftLeft: 'Shift', ShiftRight: '右Shift', ControlLeft: 'Ctrl', ControlRight: '右Ctrl', AltLeft: 'Alt', AltRight: '右Alt',
  Escape: 'Esc', Space: 'Space', Tab: 'Tab', Enter: 'Enter', Backspace: 'BackSpace', CapsLock: 'CapsLock',
  Equal: '＝', Minus: '－', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Backquote: '`',
  Comma: ',', Period: '.', Slash: '/', Backslash: '\\', IntlRo: '\\', IntlYen: '¥',
  NumpadAdd: 'テンキー＋', NumpadSubtract: 'テンキー－', NumpadMultiply: 'テンキー＊', NumpadDivide: 'テンキー／', NumpadEnter: 'テンキーEnter', NumpadDecimal: 'テンキー.',
};

/** Name of a KeyboardEvent.code or `Mouse<n>`. */
export function keyLabel(code: string): string {
  const mouse = /^Mouse(\d)$/.exec(code);
  if (mouse) {
    const n = Number(mouse[1]);
    return n <= 2 ? t(`key.mouse${n}` as TextKey) : t('key.mouseN', { n: n + 1 });
  }
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  let m = /^Key([A-Z])$/.exec(code);
  if (m) return m[1]!;
  m = /^Digit(\d)$/.exec(code);
  if (m) return m[1]!;
  m = /^Numpad(\d)$/.exec(code);
  if (m) return t('key.numpad', { n: m[1]! });
  return code;
}

/** Button names of the `standard` mapping (Xbox layout). */
const STD_BUTTONS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'L3', 'R3', 'pad.dpadUp', 'pad.dpadDown', 'pad.dpadLeft', 'pad.dpadRight', 'pad.guide'] as const;

function buttonName(i: number, standard: boolean): string {
  const s = standard ? STD_BUTTONS[i] : undefined;
  if (!s) return t('pad.button', { n: i });
  return s.startsWith('pad.') ? t(s as TextKey) : s;
}

function axisName(i: number, dir: 1 | -1, standard: boolean): string {
  if (standard && i < 4) {
    const stick = t(i < 2 ? 'pad.lstick' : 'pad.rstick');
    const arrow = i % 2 === 0 ? (dir > 0 ? '→' : '←') : dir > 0 ? '↓' : '↑';
    return `${stick}${arrow}`;
  }
  return t('pad.axis', { n: i, dir: dir > 0 ? '＋' : '−' });
}

/** Name of a gamepad binding (`m:h:b0` → "RB＋A 長押し"). */
export function padLabel(input: string, standard = padView.standard): string {
  const p = parsePadInput(input);
  if (!p) return input;
  let s = p.kind === 'b' ? buttonName(p.index, standard) : axisName(p.index, p.dir, standard);
  if (p.mod) {
    const m = settings.padBinds.modifier[0];
    const mp = m ? parsePadInput(m) : null;
    const mod = mp ? (mp.kind === 'b' ? buttonName(mp.index, standard) : axisName(mp.index, mp.dir, standard)) : '?';
    s = t('pad.mod', { m: mod, k: s });
  }
  if (p.hold) s = t('pad.hold', { k: s });
  return s;
}

/** Name of a stick row (`a2+` → "右スティック 左右"; a turned-over axis is marked). */
export function stickLabel(input: string | null, vertical: boolean, standard = padView.standard): string {
  const p = input ? parsePadInput(input) : null;
  if (!p || p.kind !== 'a') return t('bind.none');
  const natural = vertical ? -1 : 1; // standard pads: up is -, right is +
  if (standard && p.index < 4) {
    const stick = t(p.index < 2 ? 'pad.lstick' : 'pad.rstick');
    const along = t(p.index % 2 === 0 ? 'pad.horizontal' : 'pad.vertical');
    return `${stick} ${along}${p.dir === natural ? '' : t('pad.reversed')}`;
  }
  return `${t('pad.axis', { n: p.index, dir: '' }).trim()}${p.dir === natural ? '' : t('pad.reversed')}`;
}

/** Name of one binding of either device. */
export function bindingLabel(device: Device, input: string | null): string {
  if (!input) return t('bind.none');
  return device === 'kbm' ? keyLabel(input) : padLabel(input);
}

function bound(device: Device, action: PadAction): string[] {
  const slots = device === 'kbm' ? settings.keyBinds[action as keyof typeof settings.keyBinds] : settings.padBinds[action];
  const out: string[] = [];
  for (const s of slots ?? []) {
    if (!s) continue;
    const l = bindingLabel(device, s);
    if (!out.includes(l)) out.push(l);
  }
  return out;
}

/** The stick the two axes of a stick pair are on ("左スティック"), or the axes' names. */
function stickPair(x: string | null, y: string | null): string {
  const px = x ? parsePadInput(x) : null;
  const py = y ? parsePadInput(y) : null;
  if (!px || !py) return t('bind.none');
  if (padView.standard && Math.floor(px.index / 2) === Math.floor(py.index / 2) && px.index < 4 && px.index % 2 === 0) {
    return t(px.index < 2 ? 'pad.lstick' : 'pad.rstick');
  }
  return `${stickLabel(x, false)}・${stickLabel(y, true)}`;
}

const ARROW_ACTIONS = ['lookUp', 'lookDown', 'lookLeft', 'lookRight'] as const;

/**
 * `{@action}`: the first binding of the device used last; `{@action:2}` the second;
 * `{@action*}`: all of them, joined with '・'. `{@move}` / `{@look}`: the movement keys or the stick.
 */
export function actionText(name: string, which: 'first' | 'second' | 'all' = 'first', device: Device = padView.device): string {
  if (name === 'move') {
    if (device === 'pad') {
      const [x, y] = sticks();
      return stickPair(x.move, y.move);
    }
    return (['forward', 'left', 'back', 'right'] as const).map((a) => bound('kbm', a)[0] ?? '?').join(' ');
  }
  if (name === 'look') {
    if (device === 'pad') {
      const [x, y] = sticks();
      return stickPair(x.look, y.look);
    }
    const arrows = ARROW_ACTIONS.map((a) => settings.keyBinds[a][0]);
    if (arrows.every((c, i) => c === KEYS[ARROW_ACTIONS[i]!][0])) return t('key.arrows');
    return arrows.map((c) => (c ? keyLabel(c) : '?')).join('');
  }
  const list = bound(device, name as PadAction);
  const pick = which === 'all' ? list.join('・') : which === 'second' ? list[1] : list[0];
  return pick || t('bind.none');
}

/** The stick rows as the player uses them (settings.padSwapSticks swaps move and look). */
function sticks(): [{ move: string | null; look: string | null }, { move: string | null; look: string | null }] {
  const b = settings.padBinds;
  const swap = settings.padSwapSticks;
  const mx = b.padMoveX[0], my = b.padMoveY[0], lx = b.padLookX[0], ly = b.padLookY[0];
  return swap ? [{ move: lx, look: mx }, { move: ly, look: my }] : [{ move: mx, look: lx }, { move: my, look: ly }];
}

setTextResolver({
  variant: () => (padView.device === 'pad' ? '@pad' : ''),
  token: (name, which) => actionText(name, which),
});
