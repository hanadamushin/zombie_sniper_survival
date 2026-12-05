// I1: gamepad math, the button router, rebinding (capture, conflicts, required actions), stored
// bindings, and the key names in the texts following the device used last.

import { afterEach, describe, expect, it } from 'vitest';
import { INPUT } from '../src/data/input.ts';
import {
  ACTIONS, actionsForCode, assignBinding, defaultKeyBinds, defaultPadBinds, KEYS, missingRequired, PAD,
  sanitizeBinds, setKeyBindings, type PadBinds,
} from '../src/input/bindings.ts';
import { padView, updatePadView } from '../src/input/device.ts';
import { actionText, keyLabel, padLabel, stickLabel } from '../src/input/labels.ts';
import { axisValue, PadCapture, padLook, PadRouter, parsePadInput, PX_PER_DEG, shapeStick, type PadSnapshot } from '../src/input/pad.ts';
import { defaultSettings, sanitizeSettings, settings, updateSettings } from '../src/settings.ts';
import { t } from '../src/ui/i18n/ja.ts';

const P = INPUT.pad;

function snap(pressed: number[] = [], axes: number[] = [0, 0, 0, 0], mapping = 'standard'): PadSnapshot {
  return {
    id: 'test pad',
    mapping,
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
  };
}

afterEach(() => {
  updatePadView({ device: 'kbm', standard: true });
  updateSettings({ keyBinds: defaultKeyBinds(), padBinds: defaultPadBinds(), padSwapSticks: false });
});

describe('stick shaping and the look rate', () => {
  it('has a round dead zone and a response curve that keeps the direction', () => {
    const dz = 0.15;
    expect(shapeStick(0.1, 0.1, dz, 2)).toEqual([0, 0]); // |v| 0.141 < 0.15
    expect(shapeStick(0, 0, dz, 2)).toEqual([0, 0]);
    const [x, y] = shapeStick(1, 0, dz, 2);
    expect(x).toBeCloseTo(1, 6);
    expect(y).toBe(0);
    // Half way through the live travel: (0.575 - 0.15) / 0.85 = 0.5 -> 0.25 with the square.
    const [hx] = shapeStick(0.575, 0, dz, 2);
    expect(hx).toBeCloseTo(0.25, 6);
    // Linear (exponent 1) gives 0.5 there.
    expect(shapeStick(0.575, 0, dz, 1)[0]).toBeCloseTo(0.5, 6);
    // Diagonal: the direction stays 45 degrees, the length is shaped.
    const [dx, dy] = shapeStick(0.5, -0.5, dz, 2);
    expect(dx).toBeCloseTo(-dy, 9);
    expect(Math.hypot(dx, dy)).toBeCloseTo(Math.pow((Math.SQRT1_2 - dz) / (1 - dz), 2), 6);
    // Past full travel (square-ish pads report |v| > 1 on the diagonal): capped at 1.
    expect(Math.hypot(...shapeStick(1, 1, dz, 2))).toBeCloseTo(1, 6);
  });

  it('turns at lookMax degrees per second at full tilt, slower through the scope, and inverts', () => {
    const feel = { sensX: 1, sensY: 1, invertY: false };
    const [dx, dy] = padLook(1, 0, 0.5, false, feel);
    expect(dx / PX_PER_DEG).toBeCloseTo(P.lookMax * 0.5, 6); // degrees in half a second
    expect(dy).toBeCloseTo(0, 9);
    // Up on the stick looks up: lookDY is negative (as the mouse moving away from the player).
    const [, up] = padLook(0, 1, 0.1, false, feel);
    expect(up).toBeLessThan(0);
    expect(-up / PX_PER_DEG).toBeCloseTo(P.lookMax * 0.1 * P.pitchFactor, 6);
    expect(padLook(0, 1, 0.1, false, { ...feel, invertY: true })[1]).toBeCloseTo(-up, 9);
    // Scope: scopedFactor of the hip rate (the sim divides further by the magnification, as for the mouse).
    expect(padLook(1, 0, 0.1, true, feel)[0]).toBeCloseTo(padLook(1, 0, 0.1, false, feel)[0] * P.scopedFactor, 9);
    // Sensitivities apply per axis.
    expect(padLook(1, 1, 0.1, false, { sensX: 2, sensY: 0.5, invertY: false })).toEqual([
      expect.closeTo(padLook(1, 0, 0.1, false, feel)[0] * 2, 9),
      expect.closeTo(padLook(0, 1, 0.1, false, feel)[1] * 0.5, 9),
    ]);
  });

  it('reads stick rows by the remembered axis and its sign', () => {
    const pad = snap([], [0.3, -0.8, 0, 0.6]);
    expect(axisValue(pad, 'a1-')).toBeCloseTo(0.8, 9); // forward
    expect(axisValue(pad, 'a0+')).toBeCloseTo(0.3, 9);
    expect(axisValue(pad, 'a3-')).toBeCloseTo(-0.6, 9);
    expect(axisValue(pad, 'a7+')).toBe(0); // a missing axis
    expect(axisValue(pad, null)).toBe(0);
    expect(parsePadInput('m:h:b8')).toMatchObject({ mod: true, hold: true, kind: 'b', index: 8, base: 'b8' });
    expect(parsePadInput('a2-')).toMatchObject({ kind: 'a', index: 2, dir: -1, base: 'a2-' });
    expect(parsePadInput('x9')).toBeNull();
  });
});

describe('the pad router', () => {
  const binds = (): PadBinds => defaultPadBinds();

  it('fires a plain binding on the press and keeps it held', () => {
    const r = new PadRouter();
    expect(r.update(snap(), binds(), 'tactical', 0).presses).toEqual([]);
    const o = r.update(snap([7]), binds(), 'tactical', 16);
    expect(o.presses).toEqual(['fire']);
    expect([...o.held]).toContain('fire');
    expect(r.update(snap([7]), binds(), 'tactical', 32).presses).toEqual([]);
    const up = r.update(snap(), binds(), 'tactical', 48);
    expect(up.releases).toContain('fire');
    expect(up.held.has('fire')).toBe(false);
  });

  it('tells a short press from a long one on the same button (Back / Back held, R3 / R3 held)', () => {
    const r = new PadRouter();
    r.update(snap(), binds(), 'tactical', 0);
    expect(r.update(snap([8]), binds(), 'tactical', 10).presses).toEqual([]); // waits
    expect(r.update(snap(), binds(), 'tactical', 200).presses).toEqual(['toggleCommand']); // short: on release
    r.update(snap([8]), binds(), 'tactical', 300);
    expect(r.update(snap([8]), binds(), 'tactical', 300 + P.holdMs - 1).presses).toEqual([]);
    expect(r.update(snap([8]), binds(), 'tactical', 300 + P.holdMs).presses).toEqual(['toggleWorld']);
    expect(r.update(snap(), binds(), 'tactical', 1200).presses).toEqual([]); // no short press after a long one
    r.update(snap([11]), binds(), 'tactical', 2000);
    expect(r.update(snap([11]), binds(), 'tactical', 2000 + P.holdMs).presses).toEqual(['prone']);
  });

  it('uses the second bindings while the modifier is held, and the modifier alone on the cursor', () => {
    const r = new PadRouter();
    r.update(snap(), binds(), 'tactical', 0);
    const m = r.update(snap([5]), binds(), 'tactical', 10);
    expect(m.presses).toEqual([]);
    expect(m.modifier).toBe(true);
    expect(r.update(snap([5, 0]), binds(), 'tactical', 20).presses).toEqual(['companionGoto']); // RB + A, not interact
    expect(r.update(snap([5, 12]), binds(), 'tactical', 30).presses).toEqual(['pinHere']); // RB + d-pad up, not zoom
    r.update(snap(), binds(), 'tactical', 40);
    expect(r.update(snap([0]), binds(), 'tactical', 50).presses).toEqual(['interact']);
    r.update(snap(), binds(), 'tactical', 60);
    // On the cursor: RB on its own is the next tab (when let go), RB + Start still agrees to a proposal.
    const u = new PadRouter();
    u.update(snap(), binds(), 'ui', 0);
    expect(u.update(snap([5]), binds(), 'ui', 10).presses).toEqual([]);
    expect(u.update(snap(), binds(), 'ui', 100).presses).toEqual(['uiTabNext']);
    u.update(snap([5]), binds(), 'ui', 200);
    expect(u.update(snap([5, 9]), binds(), 'ui', 210).presses).toEqual(['voteYes']);
    expect(u.update(snap(), binds(), 'ui', 220).presses).toEqual([]); // used as a modifier: no tab
    // A on the cursor clicks (uiClick), not interact.
    expect(u.update(snap([0]), binds(), 'ui', 300).presses).toEqual(['uiClick']);
  });

  it('ignores what is held across a change of screen until it is let go', () => {
    const r = new PadRouter();
    r.update(snap(), binds(), 'ui', 0);
    expect(r.update(snap([0]), binds(), 'ui', 10).presses).toEqual(['uiClick']);
    const o = r.update(snap([0]), binds(), 'tactical', 20);
    expect(o.held.has('interact')).toBe(false);
    expect(r.update(snap(), binds(), 'tactical', 30).presses).toEqual([]);
    expect(r.update(snap([0]), binds(), 'tactical', 40).presses).toEqual(['interact']);
  });
});

describe('capturing a new binding', () => {
  const opts = { stick: false, modifier: 'b5', cancel: 'b9', allowMod: true };

  it('records a button, a long press, a chord with the modifier, and cancels on Start', () => {
    let c = new PadCapture(opts);
    expect(c.update(snap(), 0)).toBeNull(); // baseline
    expect(c.update(snap([2]), 10)).toBeNull(); // waits to see how long
    expect(c.update(snap(), 100)).toEqual({ kind: 'set', input: 'b2' });
    c = new PadCapture(opts);
    c.update(snap(), 0);
    c.update(snap([3]), 10);
    expect(c.update(snap([3]), 10 + P.holdMs)).toEqual({ kind: 'set', input: 'h:b3' });
    c = new PadCapture(opts);
    c.update(snap(), 0);
    expect(c.update(snap([5]), 10)).toBeNull(); // the modifier on its own is not recorded
    c.update(snap([5, 1]), 20);
    expect(c.update(snap([5]), 60)).toEqual({ kind: 'set', input: 'm:b1' });
    c = new PadCapture(opts);
    c.update(snap(), 0);
    expect(c.update(snap([9]), 10)).toEqual({ kind: 'cancel' });
    // Something already held when the capture starts is not taken.
    c = new PadCapture(opts);
    c.update(snap([0]), 0);
    expect(c.update(snap([0]), 10)).toBeNull();
  });

  it('records an axis from where it rested (a trigger resting at -1) and a stick by the way it was pushed', () => {
    let c = new PadCapture(opts);
    c.update(snap([], [0, 0, 0, 0, -1]), 0);
    expect(c.update(snap([], [0, 0, 0, 0, -0.6]), 10)).toBeNull(); // moved 0.4: not yet
    c.update(snap([], [0, 0, 0, 0, 0.9]), 20);
    expect(c.update(snap([], [0, 0, 0, 0, -1]), 60)).toEqual({ kind: 'set', input: 'a4+' });
    c = new PadCapture({ ...opts, stick: true });
    c.update(snap(), 0);
    expect(c.update(snap([7]), 10)).toBeNull(); // buttons do not count for a stick row
    expect(c.update(snap([], [0, 0, 0, 0, 0, -0.9]), 20)).toEqual({ kind: 'set', input: 'a5-' });
  });
});

describe('bindings: conflicts, required actions, storage', () => {
  it('takes a key off the action that had it (keyboard: E -> G on talk removes the pin)', () => {
    const before = defaultKeyBinds();
    const { binds, removed } = assignBinding(before, 'kbm', 'interact', 0, 'KeyG');
    expect(binds.interact[0]).toBe('KeyG');
    expect(binds.pinHere[0]).toBeNull();
    expect(removed).toEqual([{ action: 'pinHere', slot: 0, input: 'KeyG' }]);
    expect(before.interact[0]).toBe('KeyE'); // pure
    // Moving a key between the two slots of the same action is not a conflict.
    const again = assignBinding(binds, 'kbm', 'interact', 1, 'KeyG');
    expect(again.binds.interact).toEqual([null, 'KeyG']);
    expect(again.removed).toEqual([]);
    // Clearing.
    expect(assignBinding(before, 'kbm', 'fire', 0, null).binds.fire).toEqual([null, 'KeyF']);
  });

  it('on the pad, only clashes where both work (the cursor A stays when fire takes A)', () => {
    const { binds, removed } = assignBinding(defaultPadBinds(), 'pad', 'fire', 0, 'b0');
    expect(binds.fire[0]).toBe('b0');
    expect(binds.interact[0]).toBeNull();
    expect(binds.uiClick[0]).toBe('b0');
    expect(removed.map((r) => r.action)).toEqual(['interact']);
    expect(missingRequired(binds, 'pad')).toEqual(['interact']);
    // A global action clashes with both sides.
    const g = assignBinding(defaultPadBinds(), 'pad', 'menu', 0, 'b1');
    expect(g.removed.map((r) => r.action).sort()).toEqual(['resupply', 'uiBack']);
  });

  it('takes the long press off a button that something held now uses (fire on R3 drops prone on R3 held)', () => {
    const { binds, removed } = assignBinding(defaultPadBinds(), 'pad', 'fire', 0, 'b11');
    expect(binds.crouch[0]).toBeNull();
    expect(binds.prone[0]).toBeNull();
    expect(removed.map((r) => `${r.action}:${r.input}`).sort()).toEqual(['crouch:b11', 'prone:h:b11']);
    // The other way round: a long press on a button that shoots takes the shooting off.
    const back = assignBinding(defaultPadBinds(), 'pad', 'toggleWorld', 1, 'h:b7');
    expect(back.binds.fire[0]).toBeNull();
    // Two pressed-once actions share a button as tap / long press (the default Back / Back held).
    const ok = assignBinding(defaultPadBinds(), 'pad', 'reload', 1, 'h:b1');
    expect(ok.binds.resupply[0]).toBe('b1');
    expect(ok.removed).toEqual([]);
  });

  it('lists the required actions left without a binding', () => {
    expect(missingRequired(defaultKeyBinds(), 'kbm')).toEqual([]);
    expect(missingRequired(defaultPadBinds(), 'pad')).toEqual([]);
    let k = assignBinding(defaultKeyBinds(), 'kbm', 'fire', 0, null).binds;
    expect(missingRequired(k, 'kbm')).toEqual([]); // F is still there
    k = assignBinding(k, 'kbm', 'fire', 1, null).binds;
    expect(missingRequired(k, 'kbm')).toEqual(['fire']);
    // The scope needs one of its two ways.
    k = assignBinding(defaultKeyBinds(), 'kbm', 'scope', 0, null).binds;
    expect(missingRequired(k, 'kbm')).toEqual([]);
    k = assignBinding(k, 'kbm', 'scopeToggle', 0, null).binds;
    expect(missingRequired(k, 'kbm')).toEqual(['scope']);
  });

  it('loads stored bindings over the defaults (older settings get the defaults)', () => {
    // Settings saved before I1: no bindings at all.
    const old = sanitizeSettings({ mouseSens: 1.5, scopeMode: 'toggle' });
    expect(old.mouseSens).toBe(1.5);
    expect(old.keyBinds).toEqual(defaultKeyBinds());
    expect(old.padBinds).toEqual(defaultPadBinds());
    expect(old.padDeadzone).toBe(P.deadzone);
    // Partial / malformed tables: what is there is kept, the rest is the default, junk becomes empty.
    const k = sanitizeBinds({ fire: ['KeyJ', 42], interact: 'KeyE', unknownAction: ['KeyQ'] }, 'kbm');
    expect(k.fire).toEqual(['KeyJ', null]);
    expect(k.interact).toEqual(['KeyE', null]); // not an array: default
    expect((k as Record<string, unknown>).unknownAction).toBeUndefined();
    const p = sanitizeBinds({ fire: ['b0', 'x:1'], padMoveX: ['b3', 'a0+'], toggleWorld: ['m:h:b8', null] }, 'pad');
    expect(p.fire).toEqual(['b0', null]);
    expect(p.padMoveX).toEqual([null, null]); // a stick row takes only an axis, and only one
    expect(p.toggleWorld).toEqual(['m:h:b8', null]);
    // Every default is valid and every action has a row.
    for (const d of ACTIONS) {
      if (d.kbd) expect(KEYS[d.id as keyof typeof KEYS]).toBeDefined();
    }
    expect(Object.keys(PAD).every((a) => ACTIONS.some((d) => d.id === a))).toBe(true);
    expect(sanitizeBinds(defaultPadBinds(), 'pad')).toEqual(defaultPadBinds());
    expect(sanitizeBinds(defaultKeyBinds(), 'kbm')).toEqual(defaultKeyBinds());
    // Saved, then read back through JSON (as localStorage does).
    const s = { ...defaultSettings(), keyBinds: assignBinding(defaultKeyBinds(), 'kbm', 'reload', 0, 'KeyP').binds };
    expect(sanitizeSettings(JSON.parse(JSON.stringify(s))).keyBinds.reload).toEqual(['KeyP', null]);
  });

  it('routes keys through the installed bindings', () => {
    setKeyBindings(defaultKeyBinds());
    expect(actionsForCode('KeyE')).toEqual(['interact']);
    expect(actionsForCode('Mouse0')).toEqual(['fire']);
    setKeyBindings(assignBinding(defaultKeyBinds(), 'kbm', 'interact', 0, 'KeyG').binds);
    expect(actionsForCode('KeyG')).toEqual(['interact']);
    expect(actionsForCode('KeyE')).toEqual([]);
    setKeyBindings(defaultKeyBinds());
  });
});

describe('names on the screen', () => {
  it('names keys, mouse buttons, pad buttons and axes', () => {
    expect(keyLabel('KeyE')).toBe('E');
    expect(keyLabel('Mouse0')).toBe('左クリック');
    expect(keyLabel('Mouse2')).toBe('右クリック');
    expect(keyLabel('Digit4')).toBe('4');
    expect(keyLabel('Numpad4')).toBe('テンキー4');
    expect(keyLabel('Escape')).toBe('Esc');
    expect(padLabel('b0', true)).toBe('A');
    expect(padLabel('b7', true)).toBe('RT');
    expect(padLabel('b7', false)).toBe('ボタン 7');
    expect(padLabel('a2-', false)).toBe('軸 2 −');
    expect(padLabel('a0+', true)).toBe('左スティック→');
    expect(padLabel('m:b0', true)).toBe('RB＋A');
    expect(padLabel('h:b8', true)).toBe('Back 長押し');
    expect(stickLabel('a2+', false, true)).toBe('右スティック 左右');
    expect(stickLabel('a3+', true, true)).toBe('右スティック 上下（反転）');
    expect(stickLabel('a5+', false, false)).toBe('軸 5');
  });

  it('names the keys of the device used last in the texts, and follows the bindings', () => {
    expect(padView.device).toBe('kbm');
    expect(t('hud.talk')).toBe('E: 話しかける');
    expect(t('tut.move')).toContain('W A S D で歩く');
    expect(t('tut.scope')).toContain('右クリック（または Q）');
    expect(t('help.fire')).toBe('射撃 … 左クリック・F');
    expect(t('hud.hireHint', { n: 2 })).toContain('Tab（指揮）');
    updatePadView({ device: 'pad' });
    expect(t('hud.talk')).toBe('A: 話しかける');
    expect(t('tut.move')).toBe('左スティックで歩く。右スティックで見回す');
    expect(t('tut.scope')).toContain('LTでスコープを覗き、LB で息を止める');
    expect(t('hud.hireHint', { n: 2 })).toContain('Back（指揮）');
    expect(t('help.companions')).toContain('RB＋B（待て／ついて来い）');
    expect(t('help.layers2')).toContain('左スティックでカーソル、A でクリック'); // the pad's own wording
    // A rebinding shows up at once.
    updateSettings({ padBinds: assignBinding(settings.padBinds, 'pad', 'interact', 0, 'b3').binds });
    expect(t('hud.talk')).toBe('Y: 話しかける');
    updateSettings({ padSwapSticks: true });
    expect(actionText('move', 'first', 'pad')).toBe('右スティック');
    updatePadView({ device: 'kbm' });
    updateSettings({ keyBinds: assignBinding(settings.keyBinds, 'kbm', 'interact', 0, 'KeyG').binds });
    expect(t('hud.talk')).toBe('G: 話しかける');
  });
});

describe('A / B swap (coordinator, after I1)', () => {
  it('swaps buttons 0 and 1 in every form (plain, RB +, held), leaves the rest, and undoes itself', async () => {
    const { defaultPadBinds, swapAB } = await import('../src/input/bindings.ts');
    const d = defaultPadBinds();
    const s = swapAB(d);
    expect(s.uiClick[0]).toBe('b1');
    expect(s.uiBack[0]).toBe('b0');
    expect(s.interact[0]).toBe(d.interact[0] === 'b0' ? 'b1' : d.interact[0]);
    expect(s.companionGoto[0]).toBe('m:b1');
    expect(s.companionWait[0]).toBe('m:b0');
    expect(s.fire).toEqual(d.fire);
    expect(swapAB(s)).toEqual(d);
  });
});
