// C1: the companions in the operation area, drawn as the peers' figures (render/tactical/peers.ts):
// clothes in the colour of their place in the formation, the weapon in their hands (a club for a
// melee weapon), a name tag coloured by health. Their pack, when they fall, is drawn by the peers
// renderer with the other packs (TacticalState.remains).

import type { GameState } from '../../core/types.ts';
import { RENDER } from '../../data/render.ts';
import { PARTNER } from '../../data/partner.ts';
import { WEAPON_ORDER } from '../../data/weapons.ts';
import { companionGun, companionPoses, companionsOf } from '../../sim/tactical/companions.ts';
import type { PeerBody } from './peers.ts';

const R = RENDER.companions;
/** N2: the partner is a little shorter than the common figure: her tag sits lower (N3: PARTNER.body.tag). */
const PARTNER_HEIGHT = PARTNER.body.tag;

/** The tag colour for a companion's health / status. */
export function companionTagColour(hp: number, status: string): string {
  if (status === 'infected') return R.tag.infected;
  if (status === 'injured') return R.tag.injured;
  return hp < R.hurtBelow ? R.tag.hurt : R.tag.ok;
}

/** The figures to draw this frame (empty without companions, or on the map / command layer of another cell). */
export function companionFigures(state: GameState | null): PeerBody[] {
  const t = state?.tactical;
  if (!state || !t || state.mode === 'world') return [];
  const poses = companionPoses(state);
  if (poses.length === 0) return [];
  const out: PeerBody[] = [];
  // V1: the people under protection walk behind them: plain clothes, nothing in their hands.
  for (const s of state.colony.rescued ?? []) {
    const pose = poses.find((p) => p.id === s.id);
    if (!pose || !s.party) continue;
    out.push({
      pose: { id: -s.id, pos: pose.pos, yaw: pose.yaw, pitch: 0, stance: 'stand', dead: false, weapon: -1 },
      name: s.name,
      colour: R.rescued[s.party.slot % R.rescued.length],
      tagColour: R.rescuedTag,
    });
  }
  for (const s of companionsOf(state)) {
    const pose = poses.find((p) => p.id === s.id);
    if (!pose) continue;
    const gun = companionGun(s.party!);
    const weapon = gun ? WEAPON_ORDER.indexOf(gun as (typeof WEAPON_ORDER)[number]) : -1;
    // N2: the partner's body is her own (render/tactical/partner/); only her name tag is drawn here.
    if (s.partner) {
      out.push({ pose: { id: -s.id, pos: pose.pos, yaw: pose.yaw, stance: 'stand', dead: false }, name: s.name, tagColour: companionTagColour(s.hp, s.status), tagOnly: true, height: PARTNER_HEIGHT });
      continue;
    }
    out.push({
      pose: {
        id: -s.id, pos: pose.pos, yaw: pose.aiming ? pose.aimYaw : pose.yaw, pitch: pose.aiming ? pose.aimPitch : 0,
        stance: 'stand', dead: false, weapon,
      },
      name: s.name,
      colour: R.colors[s.party!.slot % R.colors.length],
      tagColour: companionTagColour(s.hp, s.status),
      club: gun === null,
    });
  }
  return out;
}
