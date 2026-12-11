// N1: a short line over the partner's head ("こっちこっち！", the hint she is giving) while she is
// near the player in the same area. One sprite (one draw call, only while shown); the text comes
// from a getter (main.ts: ui/guide.ts partnerBubble), the place from the sim.
// N2: her small face at the start of the line (her expression now); a new line makes her talk
// (src/partner/mood.ts: her mouth moves, her hands go with it).

import * as THREE from 'three';
import type { GameState } from '../../core/types.ts';
import { RENDER } from '../../data/render.ts';
import { REST } from '../../data/rest.ts';
import { partnerLook, partnerOf } from '../../sim/colony/partner.ts';
import { PARTNER } from '../../data/partner.ts';
import { drawPortrait, type Expr } from '../../partner/face.ts';
import { partnerMood, partnerSaid } from '../../partner/mood.ts';
import { isHome } from '../../sim/colony/survivors.ts';
import { mapOf } from '../../sim/tactical/area.ts';
import { heightAt, supportAt } from '../../sim/tactical/collision.ts';
import type { FrameInfo, RenderContext, SubRenderer } from '../index.ts';

/** Where the partner stands in the area being shown, or null (elsewhere, away, dead). */
export function partnerSpot(state: GameState): [number, number, number] | null {
  const s = partnerOf(state);
  const t = state.tactical;
  const map = mapOf(state);
  if (!s || !t || !map || s.status === 'dead' || state.world.travel) return null;
  if (s.party) return s.party.cell === t.cell ? [s.party.pos[0], s.party.pos[1], s.party.pos[2]] : null;
  if (!isHome(s) || t.cell !== state.world.homeCell) return null;
  const x = s.pos[0], z = s.pos[1];
  return [x, supportAt(map, x, z, heightAt(map, x, z) + 0.6), z];
}

export function createBubbleRenderer(text: (state: GameState) => string | null): SubRenderer {
  const B = RENDER.bubble;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 80;
  let tex: THREE.CanvasTexture;
  let sprite: THREE.Sprite;
  let shown = '';
  let shownFace = '';
  /** The text is asked for four times a second (the hint is not cheap to work out). */
  let raw: string | null = null;
  let since = Infinity;

  const paint = (line: string, face: { look: number; era: number; expr: Expr } | null): void => {
    const g = canvas.getContext('2d')!;
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.font = `bold ${B.fontPx}px sans-serif`;
    const h = canvas.height - 22;
    const icon = face ? h - 6 : 0;
    const w = Math.min(canvas.width - 8, g.measureText(line).width + 36 + (face ? icon + 6 : 0));
    const x0 = (canvas.width - w) / 2;
    g.fillStyle = B.paper;
    g.strokeStyle = B.edge;
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(x0, 4, w, h, 14);
    g.moveTo(canvas.width / 2 - 10, h + 3);
    g.lineTo(canvas.width / 2, canvas.height - 4);
    g.lineTo(canvas.width / 2 + 10, h + 3);
    g.fill();
    g.stroke();
    if (face) {
      // Her face in a small round frame at the start of the line.
      const cx = x0 + 8 + icon / 2, cy = 4 + h / 2;
      g.save();
      g.beginPath();
      g.arc(cx, cy, icon / 2, 0, Math.PI * 2);
      g.fillStyle = '#d9cdb0';
      g.fill();
      g.clip();
      drawPortrait(g, cx - icon / 2, cy - icon / 2, icon, icon, { look: PARTNER.looks[face.look]!, era: PARTNER.eras[face.era]!, face: { expr: face.expr, shut: false, open: false }, frame: 'head' });
      g.restore();
    }
    g.fillStyle = B.fill;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const tx = x0 + (face ? icon + 6 : 0);
    g.fillText(line, tx + (w - (face ? icon + 6 : 0)) / 2, 4 + h / 2, w - 24 - (face ? icon + 6 : 0));
    tex.needsUpdate = true;
  };

  return {
    id: 'bubble',
    init(ctx: RenderContext) {
      tex = new THREE.CanvasTexture(canvas);
      sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, sizeAttenuation: false }));
      sprite.scale.set(B.scale * (canvas.width / canvas.height), B.scale, 1);
      sprite.renderOrder = 11;
      sprite.visible = false;
      ctx.scene.add(sprite);
    },
    update(state: GameState, frame: FrameInfo) {
      const at = state.mode === 'tactical' && !state.sleep && state.player.aim.scopeT < 0.5 ? partnerSpot(state) : null;
      const p = state.player.pos;
      const near = at !== null && Math.hypot(at[0] - p[0], at[2] - p[2]) <= REST.partner.bubbleRange;
      since += frame.realDt;
      if (!near) raw = null;
      else if (since >= 0.25) {
        since = 0;
        raw = text(state);
      }
      if (!raw) {
        sprite.visible = false;
        return;
      }
      const line = raw.length > REST.partner.bubbleChars ? `${raw.slice(0, REST.partner.bubbleChars - 1)}…` : raw;
      const mate = partnerOf(state);
      const face = mate ? { look: partnerLook(mate), era: Math.min(PARTNER.eras.length - 1, state.research.era), expr: partnerMood(state)?.expr ?? 'normal' } : null;
      const faceKey = face ? `${face.look}:${face.era}:${face.expr}` : '';
      if (line !== shown || faceKey !== shownFace) {
        // N2: a new line is said aloud (her mouth and hands move).
        if (line !== shown) partnerSaid(line);
        shown = line;
        shownFace = faceKey;
        paint(line, face);
      }
      sprite.position.set(at![0], at![1] + B.lift, at![2]);
      sprite.visible = true;
    },
    dispose() {
      sprite.geometry.dispose();
      sprite.material.dispose();
      tex.dispose();
      sprite.removeFromParent();
    },
  };
}
