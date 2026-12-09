// V2: the vehicles left standing in the areas and the traffic signals (gen/vehicles.ts), for every
// map drawn (the current one and its neighbours) in one set of meshes, so the draw calls do not grow
// with the maps: one InstancedMesh per kind of vehicle (its model: boxes and wheels merged with vertex
// colours, built in code like the jeep's) and one of plain boxes for everything else — the far
// vehicles (two boxes each), the doors left open and the signal poles.
//
// The body colour is per instance; the shader applies it only to the painted parts (`aPaint` = 1), so
// glass, tyres and lamps keep theirs. Nearest first: within RENDER.vehicles.near and the triangle
// budget a vehicle is its model, further out (to `far`) its two boxes. The instances are written
// again only when the camera has moved `repack` m or the maps drawn change.

import * as THREE from 'three';
import { RENDER } from '../../data/render.ts';
import { SIGNALS, VEHICLES, VEHICLE_KINDS, type VehicleKind } from '../../data/vehicles.ts';
import type { TacticalMap, Vehicle } from '../../gen/index.ts';

const R = RENDER.vehicles;

interface Model {
  geo: THREE.BufferGeometry;
  tris: number;
}

/** Builder of one merged model: boxes (optionally tilted about z) and wheels, each painted or of a fixed colour. */
function modelKit(): {
  box: (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: number | 'paint', tilt?: number) => void;
  wheel: (x: number, z: number, r: number, width: number) => void;
  done: () => Model;
} {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const paint: number[] = [];
  const colour = new THREE.Color();
  const add = (g: THREE.BufferGeometry, hex: number | 'paint'): void => {
    const flat = g.index ? g.toNonIndexed() : g;
    const p = flat.getAttribute('position');
    const n = flat.getAttribute('normal');
    if (hex === 'paint') colour.setRGB(1, 1, 1);
    else colour.setHex(hex);
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      col.push(colour.r, colour.g, colour.b);
      paint.push(hex === 'paint' ? 1 : 0);
    }
    if (flat !== g) flat.dispose();
    g.dispose();
  };
  return {
    box(x0, y0, z0, x1, y1, z1, hex, tilt = 0) {
      const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
      if (tilt !== 0) g.rotateZ(tilt);
      add(g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), hex);
    },
    wheel(x, z, r, width) {
      const g = new THREE.CylinderGeometry(r, r, width, 8, 1, false);
      add(g.rotateX(Math.PI / 2).translate(x, r, z), R.tyre);
      const hub = new THREE.CylinderGeometry(r * 0.5, r * 0.5, width + 0.02, 6, 1, false);
      add(hub.rotateX(Math.PI / 2).translate(x, r, z), R.hub);
    },
    done() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('aPaint', new THREE.Float32BufferAttribute(paint, 1));
      g.computeBoundingSphere();
      return { geo: g, tris: pos.length / 9 };
    },
  };
}

/** The model of a kind: nose towards +x, the right side (the driver's) towards +z, the ground at y = 0. */
export function vehicleModel(kind: VehicleKind): Model {
  const { l, w, h } = VEHICLES.size[kind];
  const k = modelKit();
  const L = l / 2;
  const W = w / 2;
  const P = 'paint' as const;
  /** Front lamps and rear lamps on the ends of a body from y0 to y1. */
  const lamps = (y0: number, y1: number, inset: number): void => {
    for (const s of [-1, 1]) {
      k.box(L - 0.04, y0, s * (W - inset) - 0.14, L + 0.02, y1, s * (W - inset) + 0.14, R.lamp);
      k.box(-L - 0.02, y0, s * (W - inset) - 0.12, -L + 0.04, y1, s * (W - inset) + 0.12, R.rear);
    }
  };
  if (kind === 'kei' || kind === 'sedan' || kind === 'minivan') {
    // Lower body, cabin (glass band round it, the pillars painted), bumpers, lamps.
    const r = kind === 'sedan' ? 0.32 : kind === 'kei' ? 0.27 : 0.32;
    const belt = kind === 'sedan' ? 0.86 : kind === 'kei' ? 0.92 : 1.0;
    const cab0 = kind === 'sedan' ? -L + 1.05 : kind === 'kei' ? -L + 0.1 : -L + 0.12; // back of the cabin
    const cab1 = kind === 'sedan' ? L - 1.45 : kind === 'kei' ? L - 0.62 : L - 0.92; // foot of the windscreen
    const ci = 0.06;
    k.box(-L, 0.26, -W, L, belt, W, P);
    k.box(-L - 0.04, 0.2, -W + 0.05, -L + 0.12, 0.45, W - 0.05, R.dark);
    k.box(L - 0.12, 0.2, -W + 0.05, L + 0.04, 0.45, W - 0.05, R.dark);
    k.box(L - 0.02, 0.48, -W * 0.45, L + 0.03, belt - 0.12, W * 0.45, R.grille);
    lamps(belt - 0.22, belt - 0.06, 0.2);
    // Cabin: roof, glass band, the windscreen and the back window leaning.
    const roof0 = cab0 + (kind === 'sedan' ? 0.4 : 0.05);
    const roof1 = cab1 - (kind === 'sedan' ? 0.55 : kind === 'kei' ? 0.25 : 0.4);
    k.box(roof0, h - 0.07, -W + ci + 0.04, roof1, h, W - ci - 0.04, P);
    k.box(cab0 + 0.08, belt, -W + ci, roof1 - 0.04, h - 0.07, W - ci, R.glass);
    for (const s of [-1, 1]) {
      // Pillars: behind the front door, at the back.
      k.box(cab0 + 0.04, belt, s * (W - ci) - 0.035, cab0 + 0.18, h - 0.05, s * (W - ci) + 0.035, P);
      k.box((cab0 + roof1) / 2 - 0.06, belt, s * (W - ci) - 0.035, (cab0 + roof1) / 2 + 0.06, h - 0.05, s * (W - ci) + 0.035, P);
    }
    const ws = Math.atan2(cab1 - roof1, h - 0.05 - belt); // lean of the windscreen (its top back towards the roof)
    const wsLen = Math.hypot(roof1 - cab1, h - 0.05 - belt);
    k.box((cab1 + roof1) / 2 - 0.03, (belt + h) / 2 - wsLen / 2 - 0.02, -W + ci + 0.02, (cab1 + roof1) / 2 + 0.03, (belt + h) / 2 + wsLen / 2 - 0.04, W - ci - 0.02, R.glass, ws);
    if (kind === 'sedan') {
      // Boot lid and the back window leaning to it.
      const bl = Math.hypot(roof0 - cab0, h - belt);
      k.box((cab0 + roof0) / 2 - 0.03, (belt + h) / 2 - bl / 2, -W + ci + 0.02, (cab0 + roof0) / 2 + 0.03, (belt + h) / 2 + bl / 2 - 0.05, W - ci - 0.02, R.glass, -Math.atan2(roof0 - cab0, h - belt));
    } else k.box(cab0 - 0.02, belt + 0.05, -W + ci + 0.08, cab0 + 0.06, h - 0.12, W - ci - 0.08, R.glass);
    // Mirrors.
    for (const s of [-1, 1]) k.box(cab1 - 0.1, belt + 0.02, s * W - 0.06, cab1 + 0.05, belt + 0.16, s * W + 0.06, R.dark);
    const ax = l * 0.31;
    for (const x of [-ax, ax]) for (const s of [-1, 1]) k.wheel(x, s * (W - 0.1), r, 0.2);
  } else if (kind === 'keiTruck') {
    const cabBack = L - 1.25;
    // Chassis, the cab (painted, glass), the bed with its gates and the guard behind the cab.
    k.box(-L + 0.1, 0.3, -W + 0.15, cabBack, 0.6, W - 0.15, R.dark);
    k.box(cabBack, 0.28, -W, L, 1.02, W, P);
    k.box(cabBack + 0.05, 1.02, -W + 0.04, L - 0.35, h - 0.06, W - 0.04, R.glass);
    k.box(cabBack, h - 0.08, -W + 0.02, L - 0.32, h, W - 0.02, P);
    k.box(cabBack, 1.02, -W + 0.02, cabBack + 0.1, h - 0.06, W - 0.02, P);
    for (const s of [-1, 1]) k.box(L - 0.48, 1.02, s * (W - 0.02) - 0.03, L - 0.35, h - 0.06, s * (W - 0.02) + 0.03, P);
    const lean = Math.atan2(0.3, h - 1.06);
    k.box(L - 0.36, 1.0, -W + 0.06, L - 0.3, h - 0.06, W - 0.06, R.glass, lean);
    k.box(L - 0.02, 0.4, -W * 0.5, L + 0.03, 0.85, W * 0.5, R.grille);
    k.box(L - 0.06, 0.2, -W + 0.04, L + 0.05, 0.38, W - 0.04, R.dark);
    k.box(-L, 0.6, -W, cabBack - 0.02, 0.7, W, P);
    for (const s of [-1, 1]) k.box(-L, 0.7, s * W - (s > 0 ? 0.05 : 0), cabBack - 0.02, 1.02, s * W + (s > 0 ? 0 : 0.05), P);
    k.box(-L, 0.7, -W, -L + 0.05, 1.02, W, P);
    k.box(cabBack - 0.1, 0.7, -W + 0.05, cabBack - 0.03, 1.45, W - 0.05, R.dark);
    lamps(0.62, 0.8, 0.12);
    for (const x of [-L + 0.85, L - 0.6]) for (const s of [-1, 1]) k.wheel(x, s * (W - 0.12), 0.27, 0.18);
  } else if (kind === 'truck') {
    const cabBack = L - 1.65;
    k.box(-L + 0.1, 0.42, -W + 0.2, cabBack, 0.8, W - 0.2, R.dark);
    // Cab: a square box, windscreen, side windows, roof deflector.
    k.box(cabBack, 0.45, -W, L, 1.55, W, P);
    k.box(cabBack + 0.08, 1.55, -W + 0.03, L - 0.05, 2.32, W - 0.03, R.glass);
    k.box(cabBack, 2.32, -W, L, 2.42, W, P);
    k.box(cabBack, 1.55, -W, cabBack + 0.5, 2.32, W, P);
    for (const s of [-1, 1]) k.box(L - 0.16, 1.55, s * (W - 0.01) - 0.03, L - 0.04, 2.32, s * (W - 0.01) + 0.03, P);
    k.box(L - 0.02, 0.5, -W * 0.6, L + 0.04, 1.1, W * 0.6, R.grille);
    k.box(L - 0.06, 0.32, -W + 0.02, L + 0.06, 0.5, W - 0.02, R.dark);
    for (const s of [-1, 1]) k.box(L - 0.25, 1.9, s * W - 0.1, L - 0.1, 2.2, s * W + 0.1, R.dark);
    // The van body (aluminium) with its back doors.
    k.box(-L, 0.8, -W - 0.02, cabBack - 0.08, h, W + 0.02, R.van);
    k.box(-L - 0.02, 0.9, -0.02, -L + 0.01, h - 0.1, 0.02, R.dark);
    lamps(0.55, 0.75, 0.15);
    k.wheel(L - 0.95, -W + 0.18, 0.4, 0.26);
    k.wheel(L - 0.95, W - 0.18, 0.4, 0.26);
    k.wheel(-L + 1.5, -W + 0.2, 0.4, 0.34);
    k.wheel(-L + 1.5, W - 0.2, 0.4, 0.34);
  } else {
    // Route bus: the body, a coloured stripe, the window band, windscreen, the doors on the kerb side (left, -z).
    k.box(-L, 0.32, -W, L, h - 0.08, W, P);
    k.box(-L + 0.2, h - 0.08, -W + 0.3, L - 0.6, h, W - 0.3, P);
    k.box(-L - 0.01, 0.75, -W - 0.01, L + 0.01, 1.05, W + 0.01, R.busStripe);
    k.box(-L + 0.4, 1.45, -W - 0.02, L - 0.5, 2.4, W + 0.02, R.glass);
    k.box(L - 0.02, 1.05, -W + 0.08, L + 0.02, h - 0.35, W - 0.08, R.glass);
    k.box(L - 0.03, h - 0.33, -W + 0.3, L + 0.03, h - 0.12, W - 0.3, R.dark);
    k.box(-L - 0.02, 1.6, -W + 0.2, -L + 0.02, 2.4, W - 0.2, R.glass);
    k.box(L - 1.6, 0.4, -W - 0.03, L - 0.6, 2.4, -W + 0.02, R.glass);
    k.box(-0.6, 0.4, -W - 0.03, 0.4, 2.4, -W + 0.02, R.glass);
    k.box(L - 0.08, 0.25, -W + 0.04, L + 0.06, 0.5, W - 0.04, R.dark);
    k.box(-L - 0.06, 0.25, -W + 0.04, -L + 0.08, 0.5, W - 0.04, R.dark);
    k.box(-L + 1.2, h, -0.7, -L + 3.2, h + 0.3, 0.7, R.van);
    lamps(0.6, 0.85, 0.2);
    for (const x of [L - 2.1, -L + 2.6]) for (const s of [-1, 1]) k.wheel(x, s * (W - 0.18), 0.48, 0.3);
  }
  return k.done();
}

const TINT = 'vColor.rgb *= instanceColor.rgb;';
if (!THREE.ShaderChunk.color_vertex.includes(TINT)) throw new Error('vehicles: three.js color_vertex chunk changed');
/** The colour chunk with the instance colour applied by `aPaint`. */
const PAINTED = THREE.ShaderChunk.color_vertex.replace(TINT, 'vColor.rgb *= mix( vec3( 1.0 ), instanceColor.rgb, aPaint );');

/** Lambert with vertex colours where the instance colour paints only the parts with aPaint = 1. */
function paintMaterial(): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPaint;')
      .replace('#include <color_vertex>', PAINTED);
  };
  m.customProgramCacheKey = () => 'v2-paint';
  return m;
}

/** Hinge (along the body from its middle, m), length and height of the driver's / front door of a kind. */
const DOORS: Record<VehicleKind, { at: number; len: number; y0: number; y1: number } | null> = {
  kei: { at: 0.5, len: 0.95, y0: 0.32, y1: 1.5 },
  sedan: { at: 0.75, len: 1.05, y0: 0.32, y1: 1.35 },
  minivan: { at: 0.85, len: 1.0, y0: 0.35, y1: 1.7 },
  keiTruck: { at: 1.6, len: 0.85, y0: 0.32, y1: 1.7 },
  truck: { at: 2.95, len: 1.0, y0: 0.55, y1: 2.3 },
  bus: null,
};

export interface VehicleStats {
  near: number;
  far: number;
  signals: number;
  tris: number;
  /** Instanced meshes with something in them (draw calls when in view; at most a kind each and the boxes). */
  meshes: number;
}

export interface VehicleLayer {
  object: THREE.Group;
  /** Maps drawn with their offsets (world = map + offset) and the camera; repacks when needed. */
  update(maps: readonly { map: TacticalMap; off: [number, number] }[], cx: number, cz: number): void;
  stats(): VehicleStats;
  dispose(): void;
}

export function createVehicleLayer(): VehicleLayer {
  const group = new THREE.Group();
  group.name = 'vehicles';
  const material = paintMaterial();
  const kinds = new Map<VehicleKind, { mesh: THREE.InstancedMesh; tris: number; cap: number }>();
  for (const kind of VEHICLE_KINDS) {
    const m = vehicleModel(kind);
    const cap = Math.min(600, Math.ceil(R.nearTris / m.tris) + 4);
    const mesh = new THREE.InstancedMesh(m.geo, material, cap);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.name = `vehicles-${kind}`;
    group.add(mesh);
    kinds.set(kind, { mesh, tris: m.tris, cap });
  }
  const boxCap = R.farMax * 2 + 600 + SIGNALS.max * 4 * 6 * 4;
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const boxMat = new THREE.MeshLambertMaterial();
  const boxes = new THREE.InstancedMesh(boxGeo, boxMat, boxCap);
  boxes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  boxes.setColorAt(0, new THREE.Color(1, 1, 1));
  boxes.count = 0;
  boxes.visible = false;
  boxes.frustumCulled = false;
  boxes.name = 'vehicles-boxes';
  group.add(boxes);

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler(0, 0, 0, 'YZX');
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  const colour = new THREE.Color();
  const dirt = new THREE.Color(R.dirt);
  let key = '';
  let at: [number, number] = [Infinity, Infinity];
  let st: VehicleStats = { near: 0, far: 0, signals: 0, tris: 0, meshes: 0 };

  const paintOf = (veh: Vehicle): THREE.Color => colour.setHex(veh.paint).lerp(dirt, veh.grime * 0.45).multiplyScalar(1 - veh.grime * R.dirtDarken);
  let nb = 0;
  /** A box: centre, size along its own x / y / z, turned by the Euler (yaw about y, then pitch, roll). */
  const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, pitch: number, roll: number, c: THREE.Color | number): void => {
    if (nb >= boxCap) return;
    e.set(roll, -yaw, pitch);
    q.setFromEuler(e);
    boxes.setMatrixAt(nb, m4.compose(v.set(x, y, z), q, s.set(sx, sy, sz)));
    boxes.setColorAt(nb, typeof c === 'number' ? colour.setHex(c) : c);
    nb++;
  };

  const repack = (maps: readonly { map: TacticalMap; off: [number, number] }[], cx: number, cz: number): void => {
    const list: { veh: Vehicle; x: number; z: number; d: number }[] = [];
    for (const { map, off } of maps) {
      for (const veh of map.vehicles ?? []) {
        const x = veh.x + off[0];
        const z = veh.z + off[1];
        const d = Math.hypot(x - cx, z - cz);
        if (d <= R.far) list.push({ veh, x, z, d });
      }
    }
    list.sort((a, b) => a.d - b.d);
    const counts = new Map<VehicleKind, number>();
    nb = 0;
    let tris = 0;
    let near = 0;
    let far = 0;
    for (const it of list) {
      const { veh } = it;
      const kd = kinds.get(veh.kind)!;
      const n = counts.get(veh.kind) ?? 0;
      const { l, w, h } = VEHICLES.size[veh.kind];
      if (it.d <= R.near && tris + kd.tris <= R.nearTris && n < kd.cap) {
        e.set(veh.roll, -veh.yaw, veh.pitch);
        q.setFromEuler(e);
        kd.mesh.setMatrixAt(n, m4.compose(v.set(it.x, veh.y, it.z), q, s.set(1, 1, 1)));
        kd.mesh.setColorAt(n, paintOf(veh));
        counts.set(veh.kind, n + 1);
        tris += kd.tris;
        near++;
        // A door left open: a panel swung out about 55 degrees from its hinge.
        const dr = DOORS[veh.kind];
        if (veh.door && dr) {
          const side = veh.door === 1 ? 1 : -1;
          const a = 0.95 * side;
          const ux = Math.cos(veh.yaw);
          const uz = Math.sin(veh.yaw);
          // Hinge on the side of the body, the door reaching back from it and out by `a`.
          const hx = it.x + ux * dr.at - uz * side * (w / 2);
          const hz = it.z + uz * dr.at + ux * side * (w / 2);
          const yaw = veh.yaw - a;
          const dx = Math.cos(yaw);
          const dz = Math.sin(yaw);
          box(hx - dx * dr.len * 0.5, veh.y + (dr.y0 + dr.y1) / 2, hz - dz * dr.len * 0.5, dr.len, dr.y1 - dr.y0, 0.07, yaw, 0, 0, paintOf(veh));
        }
        continue;
      }
      if (far >= R.farMax) continue;
      far++;
      // Two boxes: the lower body, the cabin / box above it (glass-dark for cars).
      const ux = Math.cos(veh.yaw);
      const uz = Math.sin(veh.yaw);
      const car = veh.kind === 'kei' || veh.kind === 'sedan' || veh.kind === 'minivan';
      const low = veh.kind === 'bus' ? h * 0.42 : veh.kind === 'truck' ? 0.8 : 0.9;
      box(it.x, veh.y + 0.3 + (low - 0.3) / 2, it.z, l, low - 0.3, w, veh.yaw, veh.pitch, veh.roll, paintOf(veh));
      if (veh.kind === 'bus') box(it.x, veh.y + (low + h) / 2, it.z, l, h - low, w * 0.98, veh.yaw, veh.pitch, veh.roll, R.glassFar);
      else if (veh.kind === 'truck') box(it.x - ux * l * 0.14, veh.y + (low + h) / 2, it.z - uz * l * 0.14, l * 0.72, h - low, w, veh.yaw, veh.pitch, veh.roll, R.van);
      else {
        const off = car ? -0.08 * l : -0.3 * l;
        const len = car ? l * 0.62 : l * 0.3;
        box(it.x + ux * (car ? off : 0.3 * l), veh.y + (low + h) / 2, it.z + uz * (car ? off : 0.3 * l), len, h - low, w * 0.92, veh.yaw, veh.pitch, veh.roll, R.glassFar);
      }
    }
    for (const [kind, kd] of kinds) {
      const n = counts.get(kind) ?? 0;
      kd.mesh.count = n;
      kd.mesh.visible = n > 0;
      kd.mesh.instanceMatrix.needsUpdate = true;
      if (kd.mesh.instanceColor) kd.mesh.instanceColor.needsUpdate = true;
    }
    // Signals: pole, arm, the head at its end and three dark lamps on the face towards the traffic.
    let signals = 0;
    const G = SIGNALS;
    for (const { map, off } of maps) {
      for (const sg of map.signals ?? []) {
        const x = sg.x + off[0];
        const z = sg.z + off[1];
        if (Math.hypot(x - cx, z - cz) > R.signalRange) continue;
        signals++;
        const y = sg.y;
        box(x, y + G.height / 2 - 0.25, z, G.pole, G.height + 0.5, G.pole, 0, 0, 0, R.signal.pole);
        const ay = y + G.height - 0.35;
        const yaw = Math.atan2(sg.az, sg.ax);
        box(x + (sg.ax * sg.arm) / 2, ay, z + (sg.az * sg.arm) / 2, sg.arm, 0.12, 0.12, yaw, 0, 0, R.signal.pole);
        const hx = x + sg.ax * (sg.arm - 0.7);
        const hz = z + sg.az * (sg.arm - 0.7);
        const hy = ay - 0.34;
        box(hx, hy, hz, 1.3, 0.44, 0.3, yaw, 0, 0, R.signal.head);
        for (let i = 0; i < 3; i++) {
          const t = (i - 1) * 0.4;
          box(hx + sg.ax * t + sg.fx * 0.16, hy, hz + sg.az * t + sg.fz * 0.16, 0.3, 0.3, 0.06, yaw, 0, 0, R.signal.lamps[i]!);
        }
        // A visor over the lamps.
        box(hx + sg.fx * 0.22, hy + 0.24, hz + sg.fz * 0.22, 1.3, 0.04, 0.16, yaw, 0, 0, R.signal.head);
      }
    }
    boxes.count = nb;
    boxes.visible = nb > 0;
    boxes.instanceMatrix.needsUpdate = true;
    if (boxes.instanceColor) boxes.instanceColor.needsUpdate = true;
    st = { near, far, signals, tris: tris + nb * 12, meshes: group.children.filter((o) => o.visible).length };
  };

  return {
    object: group,
    update(maps, cx, cz) {
      const k = maps.map(({ map, off }) => `${map.params.mapSeed}:${off[0]}:${off[1]}:${map.vehicles?.length ?? 0}`).join('|');
      if (k === key && Math.hypot(cx - at[0], cz - at[1]) < R.repack) return;
      key = k;
      at = [cx, cz];
      repack(maps, cx, cz);
    },
    stats: () => ({ ...st }),
    dispose() {
      group.removeFromParent();
      for (const kd of kinds.values()) {
        kd.mesh.geometry.dispose();
        kd.mesh.dispose();
      }
      material.dispose();
      boxGeo.dispose();
      boxMat.dispose();
      boxes.dispose();
    },
  };
}
