// N1: sending the partner where she may not come back from (out with the player, on an expedition,
// to an outpost) asks first. Anyone else goes at once.

import type { JSX } from 'preact';
import { useState } from 'preact/hooks';
import type { Survivor } from '../../core/types.ts';
import { t } from '../i18n/ja.ts';

export type RiskKind = 'party' | 'expedition' | 'outpost';

interface Pending {
  text: string;
  then: () => void;
}

/** `ask(kind, people, then)`: runs `then` at once, or after a yes when the partner is among `people`. */
export function usePartnerConfirm(): [(kind: RiskKind, people: readonly (Survivor | undefined)[], then: () => void) => void, JSX.Element | null] {
  const [pending, setPending] = useState<Pending | null>(null);
  const ask = (kind: RiskKind, people: readonly (Survivor | undefined)[], then: () => void): void => {
    const mate = people.find((s) => s?.partner);
    if (!mate) {
      then();
      return;
    }
    setPending({ text: t(`cmd.partnerConfirm.${kind}`, { name: mate.name }), then });
  };
  const box = pending ? (
    <div class="partner-confirm" data-testid="partner-confirm" role="alertdialog">
      <span>{pending.text}</span>
      <button
        class="chip danger"
        data-testid="partner-confirm-yes"
        onClick={() => {
          pending.then();
          setPending(null);
        }}
      >
        {t('cmd.confirmYes')}
      </button>
      <button class="chip" data-testid="partner-confirm-no" onClick={() => setPending(null)}>{t('cmd.confirmNo')}</button>
    </div>
  ) : null;
  return [ask, box];
}
