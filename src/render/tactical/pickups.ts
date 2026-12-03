// W1: weapons lying on the ground (put down for another, found with no free slot, laid out on the
// firing range's table) and arrows that can be picked up again. One instanced draw call of boxes:
// each weapon is a barrel, a stock and a dark grip, its length from the weapon's class; an arrow is
// one thin shaft with a red fletching.

import * as THREE from 'three';
import type { GameState } from '../../core/types.ts';
import { RENDER } from '../../data/render.ts';
import { WEAPONS } from '../../data/weapons.ts';
import type { RenderContext, SubRenderer } from '../index.ts';

const MAX = 320;
const VC = RENDER.viewmodel.colors;
/** Overall length (m) and stock colour of a weapon lying down. */
const LOOK: Record<string, { len: number; stock: number }> = {
  rifle: { len: 1.1, stock: VC.wood },
  sniper: { len: 1.25, stock: VC.olive },
  marksman: { len: 1.0, stock: VC.black },
  antimat: { len: 1.45, stock: VC.dark },
  carbine: { len: 0.85, stock: VC.black },
  shotgun: { len: 1.0, stock: VC.wood },
  pistol: { len: 0.22, stock: VC.black },
  bow: { len: 1.1, stock: VC.wood },
};

/** Stable turn of a pickup on the ground (no Math.random: the same each frame). */
function yawOf(id: number): number {
  return ((id * 2654435761) % 6283) / 1000;
}

export function createPickupRenderer(): SubRenderer {
  const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geo, mat, MAX);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  mesh.frustumCulled = false;
  mesh.count = 0;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  let n = 0;
  /** A box along the yaw direction: its base centre `along` metres from (x, y, z). */
  const bar = (x: number, y: number, z: number, yaw: number, along: number, w: number, h: number, l: number, color: number): void => {
    if (n >= MAX) return;
    q.setFromAxisAngle(up, yaw);
    mesh.setMatrixAt(n, m.compose(v.set(x - Math.sin(yaw) * along, y, z - Math.cos(yaw) * along), q, s.set(w, h, l)));
    mesh.setColorAt(n, col.setHex(color));
    n++;
  };
  return {
    id: 'pickups',
    init(ctx: RenderContext) {
      ctx.scene.add(mesh);
    },
    update(state: GameState) {
      n = 0;
      const t = state.mode === 'tactical' ? state.tactical : null;
      if (t) {
        for (const p of t.pickups ?? []) {
          const look = LOOK[p.item.id] ?? LOOK.rifle!;
          const [x, y, z] = p.pos;
          const yaw = yawOf(p.id);
          const L = look.len;
          if (WEAPONS[p.item.id]?.cls === 'bow') {
            bar(x, y, z, yaw, 0, 0.05, 0.03, L, look.stock);
            bar(x, y + 0.03, z, yaw, 0, 0.004, 0.004, L * 0.95, VC.string);
            continue;
          }
          bar(x, y, z, yaw, L * 0.18, 0.05, 0.07, L * 0.36, look.stock); // stock
          bar(x, y, z, yaw, -L * 0.12, 0.045, 0.05, L * 0.3, VC.dark); // receiver
          bar(x, y + 0.01, z, yaw, -L * 0.38, 0.025, 0.025, L * 0.45, VC.metal); // barrel
        }
        for (const a of t.arrows ?? []) {
          const yaw = yawOf(a.id + 7);
          bar(a.pos[0], a.pos[1] + 0.02, a.pos[2], yaw, 0, 0.012, 0.012, 0.62, VC.wood);
          bar(a.pos[0], a.pos[1] + 0.02, a.pos[2], yaw, 0.28, 0.003, 0.03, 0.06, VC.fletch);
        }
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      mat.dispose();
    },
  };
}
