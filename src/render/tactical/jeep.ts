// V1: the jeep where it stands in the operation area (sim/world/jeep.ts jeepInArea). Nobody drives
// it here, so it is one static mesh: boxes and five wheels merged into a single geometry with
// vertex colours (one draw call, under 1,000 triangles), built in code.

import * as THREE from 'three';
import type { GameState } from '../../core/types.ts';
import { JEEP } from '../../data/jeep.ts';
import { RENDER } from '../../data/render.ts';
import { mapOf } from '../../sim/tactical/area.ts';
import { jeepInArea } from '../../sim/world/jeep.ts';
import type { RenderContext, SubRenderer } from '../index.ts';

const C = RENDER.jeep;

/** The model: nose towards -z, the ground at y = 0, the middle of the body at the origin. */
function buildGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const colour = new THREE.Color();
  const add = (g: THREE.BufferGeometry, hex: number): void => {
    const flat = g.index ? g.toNonIndexed() : g;
    const p = flat.getAttribute('position');
    const n = flat.getAttribute('normal');
    colour.setHex(hex);
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      col.push(colour.r, colour.g, colour.b);
    }
    if (flat !== g) flat.dispose();
    g.dispose();
  };
  /** A box from (x0, y0, z0) to (x1, y1, z1). */
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: number): void => {
    add(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), hex);
  };
  /** A wheel: axle along x (`flat`: along z, the spare on the back). */
  const wheel = (x: number, y: number, z: number, flat = false): void => {
    const r = C.wheelR;
    const turn = (g: THREE.BufferGeometry): THREE.BufferGeometry => (flat ? g.rotateX(Math.PI / 2) : g.rotateZ(Math.PI / 2)).translate(x, y, z);
    add(turn(new THREE.CylinderGeometry(r, r, 0.24, 12)), C.tyre);
    add(turn(new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.26, 8)), C.hub);
  };
  const w = JEEP.size.w / 2;
  const l = JEEP.size.l / 2;
  const hood = JEEP.size.hood;
  const top = JEEP.size.top;
  const cab = -l + JEEP.size.l * 0.38; // where the bonnet ends and the cab begins
  // Wheels.
  for (const sx of [-1, 1]) for (const z of [-l + 0.75, l - 0.8]) wheel(sx * (w - 0.13), C.wheelR, z);
  wheel(0.25, hood - 0.05, l + 0.1, true);
  // Chassis, tub and bonnet.
  box(-w + 0.2, 0.3, -l + 0.1, w - 0.2, 0.5, l - 0.1, C.dark);
  box(-w + 0.04, 0.5, cab, w - 0.04, hood - 0.05, l - 0.06, C.body);
  box(-w + 0.14, 0.5, -l + 0.12, w - 0.14, hood, cab, C.bonnet);
  // Mudguards over the front wheels, bumpers, grille and lamps.
  for (const sx of [-1, 1]) box(sx * w - (sx > 0 ? 0.3 : 0), 0.72, -l + 0.3, sx * w + (sx > 0 ? 0 : 0.3), 0.8, -l + 1.25, C.body);
  box(-w, 0.38, -l, w, 0.52, -l + 0.12, C.dark);
  box(-w + 0.1, 0.38, l - 0.08, w - 0.1, 0.5, l, C.dark);
  box(-0.45, 0.58, -l + 0.08, 0.45, hood - 0.08, -l + 0.13, C.dark);
  for (const sx of [-1, 1]) box(sx * 0.62 - 0.1, 0.7, -l + 0.07, sx * 0.62 + 0.1, 0.9, -l + 0.13, C.lamp);
  // Windscreen (frame and glass), the hoops and the canvas top with its back.
  box(-w + 0.06, hood, cab - 0.02, w - 0.06, hood + 0.08, cab + 0.04, C.body);
  box(-w + 0.1, hood + 0.08, cab, w - 0.1, top - 0.14, cab + 0.03, C.glass);
  for (const sx of [-1, 1]) {
    box(sx * (w - 0.08) - 0.03, hood, cab - 0.02, sx * (w - 0.08) + 0.03, top - 0.1, cab + 0.05, C.body);
    box(sx * (w - 0.08) - 0.025, hood - 0.05, l - 0.12, sx * (w - 0.08) + 0.025, top - 0.1, l - 0.07, C.dark);
  }
  box(-w + 0.02, top - 0.12, cab - 0.05, w - 0.02, top, l - 0.04, C.canvas);
  box(-w + 0.04, hood + 0.25, l - 0.08, w - 0.04, top - 0.1, l - 0.04, C.canvas);
  // Seats: two in front, a bench behind (six ride with those on the wheel arches).
  for (const sx of [-1, 1]) {
    box(sx * 0.42 - 0.24, hood - 0.25, cab + 0.55, sx * 0.42 + 0.24, hood - 0.1, cab + 1.0, C.seat);
    box(sx * 0.42 - 0.24, hood - 0.1, cab + 0.95, sx * 0.42 + 0.24, hood + 0.35, cab + 1.05, C.seat);
  }
  box(-w + 0.14, hood - 0.25, l - 0.75, w - 0.14, hood - 0.08, l - 0.3, C.seat);
  // Steering wheel column and the fuel can on the back.
  box(-0.47, hood - 0.05, cab + 0.25, -0.37, hood + 0.22, cab + 0.5, C.dark);
  box(-0.62, hood - 0.45, l, -0.3, hood + 0.02, l + 0.16, C.can);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

export function createJeepRenderer(): SubRenderer {
  const geo = buildGeometry();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.visible = false;
  return {
    id: 'jeep',
    init(ctx: RenderContext) {
      ctx.scene.add(mesh);
    },
    update(state: GameState) {
      const at = state.mode === 'world' ? null : jeepInArea(state, mapOf(state));
      mesh.visible = at !== null;
      if (!at) return;
      mesh.position.set(at.x, at.y, at.z);
      // rot 0: the nose to the north (-z); each step a quarter turn clockwise seen from above.
      mesh.rotation.y = -at.rot * (Math.PI / 2);
    },
    dispose() {
      mesh.removeFromParent();
      geo.dispose();
      mat.dispose();
    },
  };
}
