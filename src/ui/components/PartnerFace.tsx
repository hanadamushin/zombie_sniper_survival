// N2: the partner's face on the screens — the portrait in the naming dialog and the small round
// icons (hint line, people list, the look choices). Drawn with the same code as the face of her 3D
// body (src/partner/face.ts), in her look, her era's coat and her expression now.

import { useEffect, useRef } from 'preact/hooks';
import type { GameState, Survivor } from '../../core/types.ts';
import { PARTNER } from '../../data/partner.ts';
import { drawPortrait, type Expr } from '../../partner/face.ts';
import { partnerMood } from '../../partner/mood.ts';
import { partnerLook } from '../../sim/colony/partner.ts';
import { t } from '../i18n/ja.ts';

export interface PartnerFaceProps {
  look: number;
  era: number;
  expr: Expr;
  /** `head`: a round icon of her face; `bust`: head and shoulders. */
  frame?: 'head' | 'bust';
  /** CSS px. */
  w: number;
  h?: number;
  class?: string;
  testid?: string;
}

export function PartnerFace({ look, era, expr, frame = 'head', w, h = w, class: cls, testid }: PartnerFaceProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
    const g = c.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, c.width, c.height);
    const L = PARTNER.looks[look] ?? PARTNER.looks[0]!;
    const E = PARTNER.eras[Math.max(0, Math.min(PARTNER.eras.length - 1, era))]!;
    drawPortrait(g, 0, 0, c.width, c.height, { look: L, era: E, face: { expr, shut: false, open: false }, frame });
  }, [look, era, expr, frame, w, h]);
  return (
    <canvas
      ref={ref}
      class={`partner-face ${frame}${cls ? ` ${cls}` : ''}`}
      style={{ width: `${w}px`, height: `${h}px` }}
      data-testid={testid}
      data-look={look}
      data-expr={expr}
      role="img"
      aria-label={t('partner.faceAlt')}
    />
  );
}

/** Her face now (her look, the era's coat, the expression the events and the state give). */
export function PartnerNow({ state, mate, w, h, frame, expr, class: cls, testid }: { state: GameState; mate: Survivor; w: number; h?: number; frame?: 'head' | 'bust'; expr?: Expr; class?: string; testid?: string }) {
  return <PartnerFace look={partnerLook(mate)} era={state.research.era} expr={expr ?? partnerMood(state)?.expr ?? 'normal'} frame={frame} w={w} h={h} class={cls} testid={testid} />;
}
