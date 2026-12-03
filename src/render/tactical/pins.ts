// Multiplayer (MP2): the party's pins on the ground of this area — a column of light in the pin's
// colour where it was set, and a label ("name: kind") at eye level above it. One instanced mesh for
// the columns, one sprite per label (at most one pin per player). Nothing in single-player.

import * as THREE from 'three';
import type { GameState } from '../../core/types.ts';
import { RENDER } from '../../data/render.ts';
import type { FrameInfo, RenderContext, SubRenderer } from '../index.ts';

export interface GroundPin {
  kind: 'here' | 'enemy' | 'rally' | 'supply';
  cell: number;
  pos: [number, number, number] | null;
  /** The label ("name: kind"). */
  label: string;
}

const MAX = 4;

export function createPinRenderer(pins: () => readonly GroundPin[]): SubRenderer {
  const P = RENDER.pins;
  let beams: THREE.InstancedMesh;
  const tags: { sprite: THREE.Sprite; canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; text: string }[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  const c = new THREE.Color();

  const tagFor = (i: number, text: string, colour: number): THREE.Sprite => {
    const t = tags[i]!;
    const key = `${text}|${colour}`;
    if (t.text !== key) {
      t.text = key;
      const g = t.canvas.getContext('2d')!;
      g.clearRect(0, 0, t.canvas.width, t.canvas.height);
      g.font = `bold ${P.tagFontPx}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 6;
      g.strokeStyle = 'rgba(20,22,16,0.9)';
      g.strokeText(text, t.canvas.width / 2, t.canvas.height / 2);
      g.fillStyle = `#${c.setHex(colour).getHexString()}`;
      g.fillText(text, t.canvas.width / 2, t.canvas.height / 2);
      t.tex.needsUpdate = true;
    }
    return t.sprite;
  };

  return {
    id: 'pins',
    init(ctx: RenderContext) {
      const geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1, true).translate(0, 0.5, 0);
      const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: P.opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      beams = new THREE.InstancedMesh(geo, mat, MAX);
      beams.count = 0;
      beams.visible = false;
      beams.frustumCulled = false;
      ctx.scene.add(beams);
      for (let i = 0; i < MAX; i++) {
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 64;
        const tex = new THREE.CanvasTexture(canvas);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, sizeAttenuation: false }));
        sprite.scale.set(P.tagScale * 5, P.tagScale, 1);
        sprite.renderOrder = 11;
        sprite.visible = false;
        ctx.scene.add(sprite);
        tags.push({ sprite, canvas, tex, text: '' });
      }
    },
    update(state: GameState, _frame: FrameInfo) {
      const t = state.tactical;
      let n = 0;
      if (t && state.mode !== 'world') {
        for (const pin of pins()) {
          if (n >= MAX || !pin.pos || pin.cell !== t.cell) continue;
          const colour = P.colors[pin.kind];
          const [x, y, z] = pin.pos;
          m.compose(v.set(x, y, z), q, s.set(P.width, P.height, P.width));
          beams.setMatrixAt(n, m);
          beams.setColorAt(n, c.setHex(colour));
          const tag = tagFor(n, pin.label, colour);
          tag.position.set(x, y + 2.2, z);
          tag.visible = true;
          n++;
        }
      }
      for (let i = n; i < MAX; i++) tags[i]!.sprite.visible = false;
      beams.count = n;
      beams.visible = n > 0;
      beams.instanceMatrix.needsUpdate = true;
      if (beams.instanceColor) beams.instanceColor.needsUpdate = true;
    },
    dispose() {
      beams.geometry.dispose();
      (beams.material as THREE.Material).dispose();
      for (const t of tags) {
        t.tex.dispose();
        t.sprite.material.dispose();
      }
    },
  };
}
