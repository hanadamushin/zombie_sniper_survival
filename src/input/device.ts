// I1: which input device was used last (the hints and the controls list name its keys / buttons),
// whether a gamepad is plugged in, and the bits of gamepad state the screen shows (the modifier's
// quick reference, the "connected" notice). Presentation only; never part of GameState.

import type { Device } from './bindings.ts';

export interface PadView {
  /** Last device the player touched. */
  device: Device;
  /** A gamepad is connected. */
  connected: boolean;
  /** Its Gamepad.id. */
  name: string;
  /** Its `mapping` is `standard` (the button names A / B / LB … apply). */
  standard: boolean;
  /** The modifier (RB) is held in the tactical view: show what it does. */
  modifier: boolean;
  /** "Connected" / "disconnected" notice and when it was raised (performance.now()). */
  notice: { kind: 'connected' | 'disconnected'; at: number } | null;
  /** Bumped on every change (so that the bindings' labels can be re-read). */
  rev: number;
}

export const padView: PadView = { device: 'kbm', connected: false, name: '', standard: true, modifier: false, notice: null, rev: 0 };

type Listener = (v: PadView) => void;
const listeners = new Set<Listener>();

export function onPadView(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Change the view (only the given fields) and tell the listeners if anything changed. */
export function updatePadView(patch: Partial<Omit<PadView, 'rev'>>): void {
  let changed = false;
  for (const k of Object.keys(patch) as (keyof typeof patch)[]) {
    if (padView[k] !== patch[k]) {
      (padView as unknown as Record<string, unknown>)[k] = patch[k];
      changed = true;
    }
  }
  if (!changed) return;
  padView.rev++;
  for (const fn of listeners) fn(padView);
}

/** Tell the listeners that the bindings changed (the labels on the screen follow). */
export function bumpPadView(): void {
  padView.rev++;
  for (const fn of listeners) fn(padView);
}
