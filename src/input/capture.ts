// I1: "press a key or a button" — while the settings table waits for a new binding, the input
// layer hands the next key / mouse button (keyboard table) or pad button / axis (pad table) here
// instead of playing it.

import type { Device, PadAction } from './bindings.ts';

export type CaptureOutcome = { kind: 'set'; input: string } | { kind: 'clear' } | { kind: 'cancel' };

export interface CaptureRequest {
  device: Device;
  action: PadAction;
  slot: 0 | 1;
  /** Called once with what was pressed (or cancel / clear). */
  done(outcome: CaptureOutcome): void;
}

let current: CaptureRequest | null = null;

export function beginCapture(req: CaptureRequest): void {
  current?.done({ kind: 'cancel' });
  current = req;
}

export function capturing(): CaptureRequest | null {
  return current;
}

export function finishCapture(outcome: CaptureOutcome): void {
  const c = current;
  current = null;
  c?.done(outcome);
}

/** Drop a capture without telling anyone (the table went away). */
export function abandonCapture(req: CaptureRequest): void {
  if (current === req) current = null;
}
