// N2: where the survivors' renderer (survivors.ts) would have drawn the partner this frame, at the
// base or in an outpost: it works out her place, height and facing like everyone's, then leaves the
// drawing to her own renderer (./index.ts, which runs after it).

import type { JobId } from '../../../core/types.ts';

export interface PartnerSpot {
  /** Feet in the world as drawn (with the shift of a neighbouring cell). */
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Distance walked (the gait's phase). */
  walk: number;
  /** What she is doing (the task kind: walk, work, eat, sleep, rest, wave, free...). */
  kind: string;
  job: JobId;
}

let spot: PartnerSpot | null = null;

export function putPartnerSpot(s: PartnerSpot): void {
  spot = s;
}

/** This frame's spot (once: it is cleared). */
export function takePartnerSpot(): PartnerSpot | null {
  const s = spot;
  spot = null;
  return s;
}
