// I1: gamepad reading without the DOM — stick shaping, the look rate, and turning raw buttons /
// axes into actions through the player's bindings (modifier `m:` and long press `h:`).
// input/index.ts reads navigator.getGamepads() once per frame and feeds a PadSnapshot in.

import { INPUT } from '../data/input.ts';
import { TACTICAL } from '../data/tactical.ts';
import { ACTION_DEF, type ActionContext, type PadAction, type PadBinds } from './bindings.ts';

const P = INPUT.pad;

/** The parts of a Gamepad this module reads (a fake one in tests and e2e). */
export interface PadSnapshot {
  id: string;
  mapping: string;
  buttons: readonly { pressed: boolean; value: number }[];
  axes: readonly number[];
}

export interface PadInput {
  mod: boolean;
  hold: boolean;
  kind: 'b' | 'a';
  index: number;
  /** Axis direction (+1 / -1); 1 for buttons. */
  dir: 1 | -1;
  /** The input without the prefixes (`b3`, `a2+`): the physical thing pressed. */
  base: string;
}

const RE = /^(m:)?(h:)?(?:b(\d{1,2})|a(\d{1,2})([+-]))$/;
const parsed = new Map<string, PadInput | null>();

export function parsePadInput(s: string): PadInput | null {
  let p = parsed.get(s);
  if (p !== undefined) return p;
  const m = RE.exec(s);
  p = m
    ? m[3] !== undefined
      ? { mod: !!m[1], hold: !!m[2], kind: 'b', index: Number(m[3]), dir: 1, base: `b${m[3]}` }
      : { mod: !!m[1], hold: !!m[2], kind: 'a', index: Number(m[4]), dir: m[5] === '-' ? -1 : 1, base: `a${m[4]}${m[5]}` }
    : null;
  parsed.set(s, p);
  return p;
}

export function formatPadInput(p: { mod: boolean; hold: boolean; base: string }): string {
  return `${p.mod ? 'm:' : ''}${p.hold ? 'h:' : ''}${p.base}`;
}

/** How far a button / axis direction is pressed (0..1). */
export function inputValue(pad: PadSnapshot, p: PadInput): number {
  if (p.kind === 'b') {
    const b = pad.buttons[p.index];
    if (!b) return 0;
    return b.pressed ? Math.max(b.value, P.press + 0.01) : b.value;
  }
  const v = (pad.axes[p.index] ?? 0) * p.dir;
  return v > 0 ? Math.min(1, v) : 0;
}

/** Signed stick value of a stick row (`a2+`: axis 2 as it is, `a1-`: axis 1 turned over). */
export function axisValue(pad: PadSnapshot, binding: string | null): number {
  const p = binding ? parsePadInput(binding) : null;
  if (!p || p.kind !== 'a') return 0;
  const v = (pad.axes[p.index] ?? 0) * p.dir;
  return Math.max(-1, Math.min(1, v));
}

/**
 * Round dead zone + response curve: nothing inside `deadzone`, then the rest of the travel mapped
 * to 0..1 and raised to `exponent`, keeping the direction. Returns the shaped (x, y).
 */
export function shapeStick(x: number, y: number, deadzone: number, exponent: number): [number, number] {
  const m = Math.hypot(x, y);
  if (m <= deadzone || m === 0) return [0, 0];
  const t = (Math.min(1, m) - deadzone) / (1 - deadzone);
  const k = Math.pow(t, exponent) / m;
  return [x * k, y * k];
}

export interface LookFeel {
  sensX: number;
  sensY: number;
  invertY: boolean;
}

/** Mouse pixels that one degree of turn is worth (the sim multiplies by lookSensitivity). */
export const PX_PER_DEG = Math.PI / 180 / TACTICAL.player.lookSensitivity;

/**
 * Look delta for one frame, in the units of mouse movement (InputFrame.lookDX / lookDY).
 * `x`, `y`: the shaped right stick (y: up +). Through the scope the rate is `scopedFactor` of the
 * hip rate; the sim then divides by the magnification as it does for the mouse.
 */
export function padLook(x: number, y: number, dt: number, scoped: boolean, feel: LookFeel): [number, number] {
  const rate = P.lookMax * (scoped ? P.scopedFactor : 1) * PX_PER_DEG * dt;
  const dx = x * rate * feel.sensX;
  // lookDY > 0 turns the view down (as the mouse moving towards the player); the stick's up is +.
  const dy = -y * rate * feel.sensY * P.pitchFactor * (feel.invertY ? -1 : 1);
  return [dx, dy];
}

// ---------------------------------------------------------------------------------------------
// Buttons -> actions
// ---------------------------------------------------------------------------------------------

export interface RouterOut {
  /** Actions pressed this frame (one-shot). */
  presses: PadAction[];
  /** Actions held down now (continuous ones: fire, scope, sprint, the cursor's click …). */
  held: Set<PadAction>;
  /** Actions let go this frame. */
  releases: PadAction[];
  /** The modifier button is down. */
  modifier: boolean;
}

interface BaseState {
  /** performance.now() when it went down, or -1 when up. */
  since: number;
  /** Pressed together with the modifier. */
  mod: boolean;
  /** The long-press action already went off. */
  heldFired: boolean;
  /** Down when the bindings changed (mode switch): ignored until let go. */
  stale: boolean;
  /** Frames it has been seen down (a long press needs two: a tap over one slow frame is not one). */
  reads: number;
}

function ctxActive(ctx: ActionContext, mode: 'tactical' | 'ui'): boolean {
  return ctx === 'global' || ctx === mode;
}

type Entry = { action: PadAction; p: PadInput };

function groupBindings(binds: PadBinds, mode: 'tactical' | 'ui'): { byBase: Map<string, Entry[]>; modInput: PadInput | null } {
  const byBase = new Map<string, Entry[]>();
  let modInput: PadInput | null = null;
  for (const action of Object.keys(binds) as PadAction[]) {
    const d = ACTION_DEF.get(action);
    if (!d || d.stick) continue;
    for (const s of binds[action]) {
      const p = s ? parsePadInput(s) : null;
      if (!p) continue;
      if (action === 'modifier') {
        modInput ??= p;
        continue;
      }
      if (!ctxActive(d.ctx, mode)) continue;
      const list = byBase.get(p.base) ?? [];
      list.push({ action, p });
      byBase.set(p.base, list);
    }
  }
  return { byBase, modInput };
}

/**
 * Turns pad buttons into actions. Rules: a plain binding goes off when the button goes down,
 * unless the same button also has a long-press binding — then the short press goes off when the
 * button is let go before `holdMs`, and the long one at `holdMs`. With the modifier held, only the
 * `m:` bindings count. The modifier's own bindings (RB on the cursor: next tab) go off when it is
 * let go without having been used as a modifier.
 */
export class PadRouter {
  private bases = new Map<string, BaseState>();
  private lastMode: 'tactical' | 'ui' | null = null;
  private heldBefore = new Set<PadAction>();
  private modUsed = false;
  private modDown = false;
  private cache: { binds: PadBinds; mode: 'tactical' | 'ui'; byBase: Map<string, Entry[]>; modInput: PadInput | null } | null = null;

  /** Forget everything that is down (e.g. the pad was unplugged). */
  reset(): void {
    this.bases.clear();
    this.heldBefore.clear();
    this.modUsed = false;
    this.modDown = false;
  }

  update(pad: PadSnapshot | null, binds: PadBinds, mode: 'tactical' | 'ui', now: number): RouterOut {
    const out: RouterOut = { presses: [], held: new Set(), releases: [], modifier: false };
    if (!pad) {
      for (const a of this.heldBefore) out.releases.push(a);
      this.reset();
      return out;
    }
    const modeChanged = this.lastMode !== null && this.lastMode !== mode;
    this.lastMode = mode;

    // Bindings that apply in this mode, by physical input (rebuilt when the table or the mode changes).
    if (this.cache?.binds !== binds || this.cache.mode !== mode) this.cache = { binds, mode, ...groupBindings(binds, mode) };
    const { byBase, modInput } = this.cache;
    const modBase = modInput?.base ?? null;
    const modNow = modInput !== null && inputValue(pad, modInput) > P.press;
    out.modifier = modNow;
    if (modNow && !this.modDown) this.modUsed = false;

    const bases = new Set<string>(byBase.keys());
    if (modBase) bases.add(modBase);
    for (const base of bases) {
      const p = parsePadInput(base)!;
      const down = inputValue(pad, p) > P.press;
      let st = this.bases.get(base);
      if (!st) {
        st = { since: -1, mod: false, heldFired: false, stale: false, reads: 0 };
        this.bases.set(base, st);
      }
      if (modeChanged && st.since >= 0) st.stale = true;
      const entries = byBase.get(base) ?? [];
      const isMod = base === modBase;
      if (down && st.since < 0) {
        st.since = now;
        st.mod = !isMod && modNow;
        st.heldFired = false;
        st.reads = 0;
        if (st.mod) this.modUsed = true;
      }
      if (st.stale) {
        if (!down) {
          st.since = -1;
          st.stale = false;
        }
        continue;
      }
      const set = entries.filter((e) => e.p.mod === st.mod);
      const tap = set.filter((e) => !e.p.hold);
      const hold = set.filter((e) => e.p.hold);
      if (isMod) {
        // The modifier's own bindings: on release, if no other button was pressed with it.
        if (!down && st.since >= 0) {
          if (!this.modUsed) for (const e of entries.filter((x) => !x.p.mod && !x.p.hold)) out.presses.push(e.action);
          st.since = -1;
        }
        continue;
      }
      if (down) {
        const fresh = st.since === now;
        st.reads++;
        if (hold.length === 0) {
          for (const e of tap) {
            if (fresh) out.presses.push(e.action);
            out.held.add(e.action);
          }
        } else if (!st.heldFired && now - st.since >= P.holdMs && st.reads >= 2) {
          st.heldFired = true;
          for (const e of hold) out.presses.push(e.action);
        }
        if (st.heldFired) for (const e of hold) out.held.add(e.action);
      } else if (st.since >= 0) {
        if (hold.length > 0 && !st.heldFired) for (const e of tap) out.presses.push(e.action);
        st.since = -1;
      }
    }
    this.modDown = modNow;
    for (const a of this.heldBefore) if (!out.held.has(a)) out.releases.push(a);
    this.heldBefore = new Set(out.held);
    return out;
  }
}

// ---------------------------------------------------------------------------------------------
// Rebinding: wait for the next button / axis
// ---------------------------------------------------------------------------------------------

export type CaptureResult = { kind: 'set'; input: string } | { kind: 'cancel' } | null;

/**
 * Records the next thing pressed on the pad. `stick`: only an axis counts (its sign: the way it was
 * pushed). Buttons: pressed with the modifier → `m:`, held past `holdMs` → `h:`. An axis must move
 * `captureAxis` away from where it rested when the capture started (triggers rest at -1 on some pads).
 */
export class PadCapture {
  private rest: number[] | null = null;
  private wasDown: boolean[] | null = null;
  private pending: { base: string; since: number; mod: boolean } | null = null;

  private readonly opts: { stick: boolean; modifier: string | null; cancel: string | null; allowMod: boolean };

  constructor(opts: { stick: boolean; modifier: string | null; cancel: string | null; allowMod: boolean }) {
    this.opts = opts;
  }

  update(pad: PadSnapshot, now: number): CaptureResult {
    if (!this.rest || !this.wasDown) {
      this.rest = [...pad.axes];
      this.wasDown = pad.buttons.map((b) => b.pressed || b.value > P.press);
      return null;
    }
    const modP = this.opts.modifier ? parsePadInput(this.opts.modifier) : null;
    const modDown = this.opts.allowMod && modP !== null && inputValue(pad, modP) > P.press;
    if (this.pending) {
      const p = parsePadInput(this.pending.base)!;
      const down = inputValue(pad, p) > P.press;
      const held = now - this.pending.since >= P.holdMs;
      if (!down || held) {
        const r = formatPadInput({ mod: this.pending.mod, hold: down && held, base: this.pending.base });
        this.pending = null;
        return { kind: 'set', input: r };
      }
      return null;
    }
    for (let i = 0; i < pad.axes.length; i++) {
      const d = (pad.axes[i] ?? 0) - (this.rest[i] ?? 0);
      if (Math.abs(d) < P.captureAxis) continue;
      const base = `a${i}${d > 0 ? '+' : '-'}`;
      if (this.opts.stick) return { kind: 'set', input: base };
      this.pending = { base, since: now, mod: modDown };
      return null;
    }
    if (this.opts.stick) return null;
    for (let i = 0; i < pad.buttons.length; i++) {
      const b = pad.buttons[i]!;
      const down = b.pressed || b.value > P.press;
      const was = this.wasDown[i] ?? false;
      this.wasDown[i] = down;
      if (!down || was) continue;
      const base = `b${i}`;
      if (base === this.opts.modifier && this.opts.allowMod) continue; // a chord's first half
      if (base === this.opts.cancel) return { kind: 'cancel' };
      this.pending = { base, since: now, mod: modDown };
      return null;
    }
    return null;
  }
}

/** Whether anything on the pad is touched (for "the last device used"). */
export function padActive(pad: PadSnapshot, deadzone: number): boolean {
  for (const b of pad.buttons) if (b.pressed || b.value > P.press) return true;
  for (const a of pad.axes) if (Math.abs(a) > Math.max(deadzone, 0.3)) return true;
  return false;
}
