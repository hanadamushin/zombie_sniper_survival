// Multiplayer (MP1): the other players' bodies — a plain figure in the player's colour with a name
// tag above it. MP2 gives them proper figures and weapons. 2 draw calls for the bodies plus one per
// name tag (at most 3). Reads the bodies through a getter (src/net), never the network itself.

import * as THREE from 'three';
import type { GameState } from '../../core/types.ts';
import { RENDER } from '../../data/render.ts';
import type { FrameInfo, RenderContext, SubRenderer } from '../index.ts';

export interface PeerBody {
  pose: { id: number; pos: [number, number, number]; yaw: number; stance: 'stand' | 'crouch' | 'prone'; dead: boolean };
  name: string;
}

const MAX = 3;

export function createPeerRenderer(bodies: (realDt: number) => readonly PeerBody[]): SubRenderer {
  const R = RENDER.peers;
  let torso: THREE.InstancedMesh;
  let head: THREE.InstancedMesh;
  const tags: { sprite: THREE.Sprite; canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; text: string }[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const c = new THREE.Color();

  const tagFor = (i: number, text: string): THREE.Sprite => {
    const t = tags[i]!;
    if (t.text !== text) {
      t.text = text;
      const g = t.canvas.getContext('2d')!;
      g.clearRect(0, 0, t.canvas.width, t.canvas.height);
      g.font = `bold ${R.tagFontPx}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 6;
      g.strokeStyle = 'rgba(20,22,16,0.85)';
      g.strokeText(text, t.canvas.width / 2, t.canvas.height / 2);
      g.fillStyle = '#efe6cf';
      g.fillText(text, t.canvas.width / 2, t.canvas.height / 2);
      t.tex.needsUpdate = true;
    }
    return t.sprite;
  };

  return {
    id: 'peers',
    init(ctx: RenderContext) {
      const mat = new THREE.MeshLambertMaterial();
      torso = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 1, 0.3).translate(0, 0.5, 0), mat, MAX);
      head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 0.28, 0.26), new THREE.MeshLambertMaterial({ color: 0xd8b48c }), MAX);
      for (const mesh of [torso, head]) {
        mesh.count = 0;
        mesh.frustumCulled = false;
        ctx.scene.add(mesh);
      }
      for (let i = 0; i < MAX; i++) {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 64;
        const tex = new THREE.CanvasTexture(canvas);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, sizeAttenuation: false }));
        sprite.scale.set(R.tagScale * 4, R.tagScale, 1);
        sprite.renderOrder = 10;
        sprite.visible = false;
        ctx.scene.add(sprite);
        tags.push({ sprite, canvas, tex, text: '' });
      }
    },
    update(state: GameState, frame: FrameInfo) {
      const list = state.tactical && state.mode !== 'world' ? bodies(frame.realDt) : [];
      const n = Math.min(MAX, list.length);
      for (let i = 0; i < n; i++) {
        const b = list[i]!;
        const [x, y, z] = b.pose.pos;
        const low = b.pose.dead || b.pose.stance === 'prone';
        const h = low ? 0.35 : b.pose.stance === 'crouch' ? R.height * 0.7 : R.height;
        // Lying: the body tips over along its facing.
        e.set(low ? -Math.PI / 2 : 0, b.pose.yaw, 0, 'YXZ');
        q.setFromEuler(e);
        s.set(1, low ? R.height * 0.85 : h - 0.3, 1);
        p.set(x, y + (low ? 0.15 : 0), z);
        m.compose(p, q, s);
        torso.setMatrixAt(i, m);
        torso.setColorAt(i, c.setHex(R.colors[(b.pose.id - 1) % R.colors.length]!));
        const hx = low ? x - Math.sin(b.pose.yaw) * R.height * 0.9 : x;
        const hz = low ? z - Math.cos(b.pose.yaw) * R.height * 0.9 : z;
        m.compose(p.set(hx, y + (low ? 0.2 : h - 0.15), hz), q, s.set(1, 1, 1));
        head.setMatrixAt(i, m);
        const tag = tagFor(i, b.name);
        tag.position.set(x, y + h + R.tagLift, z);
        tag.visible = true;
      }
      for (let i = n; i < MAX; i++) tags[i]!.sprite.visible = false;
      torso.count = n;
      head.count = n;
      // Single-player: nothing drawn, no draw calls.
      torso.visible = head.visible = n > 0;
      torso.instanceMatrix.needsUpdate = true;
      head.instanceMatrix.needsUpdate = true;
      if (torso.instanceColor) torso.instanceColor.needsUpdate = true;
    },
    dispose() {
      for (const mesh of [torso, head]) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
      for (const t of tags) {
        t.tex.dispose();
        t.sprite.material.dispose();
      }
    },
  };
}
