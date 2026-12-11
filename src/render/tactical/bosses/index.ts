// B1: the prefecture bosses in the operation area (docs/bosses_guide.md).
//   - each body is a SkinnedMesh built by its shape (./<shape>.ts) from ./rig.ts: 2 draw calls
//   - its fireballs: one InstancedMesh (1 draw call)
//   - a revival base's camp (tent, crates, sandbags, the fire, a tall flag): one mesh, 2 draw calls
// Everything follows TacticalState.bosses / bossShots / GameState.bosses.bases; nothing here
// changes the state.
//
// A new boss: write its shape module and add it to SHAPES below (the key is BossBodyDef.shape).

import * as THREE from 'three';
import type { BossBody, GameState } from '../../../core/types.ts';
import { BOSSES } from '../../../data/bosses/index.ts';
import { mapOf } from '../../../sim/tactical/area.ts';
import { heightAt } from '../../../sim/tactical/collision.ts';
import { revivalAt } from '../../../sim/world/conquest.ts';
import type { FrameInfo, RenderContext, SubRenderer } from '../../index.ts';
import { AKABEKO_SHAPE } from './akabeko.ts';
import { DARUMA_SHAPE } from './daruma.ts';
import { DINO_SHAPE } from './dino.ts';
import { FUGU_SHAPE } from './fugu.ts';
import { glareAt } from './glare.ts';
import { GUNSHU_SHAPE } from './gunshu.ts';
import { HOTARU_SHAPE } from './hotaru.ts';
import { ISEEBI_SHAPE } from './iseebi.ts';
import { KAKI_SHAPE } from './kaki.ts';
import { KANI_SHAPE } from './kani.ts';
import { KARASU_SHAPE } from './karasu.ts';
import { KIBA_SHAPE } from './kiba.ts';
import { KINPAKU_SHAPE } from './kinpaku.ts';
import { KITSUNE_SHAPE } from './kitsune.ts';
import { KOI_SHAPE } from './koi.ts';
import { KUMA_SHAPE } from './kuma.ts';
import { MIKAN_SHAPE } from './mikan.ts';
import { MIKAZUKI_SHAPE } from './mikazuki.ts';
import { NAMAHAGE_SHAPE } from './namahage.ts';
import { NAMAZU_SHAPE } from './namazu.ts';
import { NATTO_SHAPE } from './natto.ts';
import { NEBUTA_SHAPE } from './nebuta.ts';
import { NEMURI_SHAPE } from './nemuri.ts';
import { ODORI_SHAPE } from './odori.ts';
import { ONBASHIRA_SHAPE } from './onbashira.ts';
import { ONI_SHAPE } from './oni.ts';
import { OROCHI_SHAPE } from './orochi.ts';
import { RAKKASEI_SHAPE } from './rakkasei.ts';
import { RigBuilder, type PoseInput, type Rig } from './rig.ts';
import { SETSUZO_SHAPE } from './setsuzo.ts';
import { SHACHI_SHAPE } from './shachi.ts';
import { SHIKA_SHAPE } from './shika.ts';
import { SHISA_CLOSED, SHISA_OPEN } from './shisa.ts';
import { SHISHI_SHAPE } from './shishi.ts';
import { HISHA_SHAPE, OUSHO_SHAPE } from './shogi.ts';
import { TAKO_SHAPE } from './tako.ts';
import { TANUKI_SHAPE } from './tanuki.ts';
import { TEKKI_SHAPE } from './tekki.ts';
import { TEKKOTSU_SHAPE } from './tekkotsu.ts';
import { TOSA_SHAPE } from './tosa.ts';
import { HANIWA_SHAPE } from './haniwa.ts';
import { JAODORI_SHAPE } from './jaodori.ts';
import { MUTSUGORO_SHAPE } from './mutsugoro.ts';
import { SARU_SHAPE } from './saru.ts';
import { YAMAKASA_SHAPE } from './yamakasa.ts';
import { YOGAN_SHAPE } from './yogan.ts';
import { UDON_SHAPE } from './udon.ts';
import { UKAI_SHAPE } from './ukai.ts';
import { UNAGI_SHAPE } from './unagi.ts';

/** A boss's look: its parts and bones, and how it moves them each frame. */
export interface BossShape {
  build(r: RigBuilder): void;
  pose(rig: Rig, p: PoseInput): void;
  /** Colour of its glowing parts. */
  glow: number;
  /** B2: colour of what it throws (snowballs, arrows; default the fireballs' orange). */
  shot?: number;
  /**
   * B4: the animation (BossAttackDef.anim) of its attack that dazzles: while it is active the view of
   * whoever looks at the boss from in front goes white (./glare.ts; Ishikawa's gold-leaf giant).
   */
  glare?: string;
}

export const SHAPES: Readonly<Record<string, BossShape>> = {
  kuma: KUMA_SHAPE,
  shisaOpen: SHISA_OPEN,
  shisaClosed: SHISA_CLOSED,
  udon: UDON_SHAPE,
  dino: DINO_SHAPE,
  // B2
  setsuzo: SETSUZO_SHAPE,
  nebuta: NEBUTA_SHAPE,
  tekki: TEKKI_SHAPE,
  mikazuki: MIKAZUKI_SHAPE,
  namahage: NAMAHAGE_SHAPE,
  ousho: OUSHO_SHAPE,
  hisha: HISHA_SHAPE,
  akabeko: AKABEKO_SHAPE,
  // B3
  natto: NATTO_SHAPE,
  nemuri: NEMURI_SHAPE,
  daruma: DARUMA_SHAPE,
  namazu: NAMAZU_SHAPE,
  rakkasei: RAKKASEI_SHAPE,
  gunshu: GUNSHU_SHAPE,
  shishi: SHISHI_SHAPE,
  // B4
  koi: KOI_SHAPE,
  hotaru: HOTARU_SHAPE,
  kinpaku: KINPAKU_SHAPE,
  kiba: KIBA_SHAPE,
  onbashira: ONBASHIRA_SHAPE,
  ukai: UKAI_SHAPE,
  unagi: UNAGI_SHAPE,
  shachi: SHACHI_SHAPE,
  // B5
  iseebi: ISEEBI_SHAPE,
  tanuki: TANUKI_SHAPE,
  kitsune: KITSUNE_SHAPE,
  tako: TAKO_SHAPE,
  tekkotsu: TEKKOTSU_SHAPE,
  shika: SHIKA_SHAPE,
  karasu: KARASU_SHAPE,
  // B6
  kani: KANI_SHAPE,
  orochi: OROCHI_SHAPE,
  oni: ONI_SHAPE,
  kaki: KAKI_SHAPE,
  fugu: FUGU_SHAPE,
  odori: ODORI_SHAPE,
  mikan: MIKAN_SHAPE,
  tosa: TOSA_SHAPE,
  // B7
  yamakasa: YAMAKASA_SHAPE,
  mutsugoro: MUTSUGORO_SHAPE,
  jaodori: JAODORI_SHAPE,
  saru: SARU_SHAPE,
  haniwa: HANIWA_SHAPE,
  yogan: YOGAN_SHAPE,
};

/** B4: the glare animation of each shape that has one (./glare.ts). */
const GLARES: Readonly<Record<string, string | undefined>> = Object.fromEntries(Object.entries(SHAPES).filter(([, s]) => s.glare).map(([k, s]) => [k, s.glare]));

const MAX_SHOTS = 48;
/** The fireballs' colour (a shape with no `shot` of its own). */
const SHOT = 0xff7a2a;
/** Seconds a fallen body takes to topple onto its side. */
const FALL = 1.4;

interface Slot {
  rig: Rig;
  group: THREE.Group;
}

export function createBossRenderer(): SubRenderer {
  const lit = new THREE.MeshLambertMaterial({ vertexColors: true });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  const pools = new Map<string, Slot[]>();
  let scene: THREE.Scene;
  let clock = 0;

  const shotGeo = new THREE.IcosahedronGeometry(0.7, 1);
  const shotMat = new THREE.MeshBasicMaterial({ color: SHOT });
  const shots = new THREE.InstancedMesh(shotGeo, shotMat, MAX_SHOTS);
  shots.frustumCulled = false;
  shots.count = 0;
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sv = new THREE.Vector3();
  const pv = new THREE.Vector3();

  const camp = buildCamp(lit, glow);
  camp.visible = false;

  // B4: the dazzle of a glaring boss — a white veil over the whole screen (over the scope too).
  const veilGeo = new THREE.BufferGeometry();
  veilGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const veilMat = new THREE.ShaderMaterial({
    uniforms: { uA: { value: 0 } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform float uA; void main() { gl_FragColor = vec4(1.0, 0.97, 0.86, uA); }',
    transparent: true,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const veil = new THREE.Mesh(veilGeo, veilMat);
  veil.frustumCulled = false;
  veil.renderOrder = 1001;
  veil.visible = false;
  let camera: THREE.Camera | null = null;
  const eye: [number, number, number] = [0, 0, 0];

  const slotFor = (shape: string, i: number): Slot | null => {
    const def = SHAPES[shape];
    if (!def) return null;
    let pool = pools.get(shape);
    if (!pool) pools.set(shape, (pool = []));
    while (pool.length <= i) {
      const r = new RigBuilder();
      def.build(r);
      const rig = r.build(lit, glow);
      const group = new THREE.Group();
      group.add(rig.mesh);
      group.visible = false;
      scene.add(group);
      pool.push({ rig, group });
    }
    return pool[i]!;
  };

  const poseInput: PoseInput = { body: null as unknown as BossBody, time: 0, anim: '', phase: 'idle', k: 0 };

  return {
    id: 'bosses',
    init(ctx: RenderContext) {
      scene = ctx.scene;
      camera = ctx.camera;
      scene.add(shots);
      scene.add(camp);
      scene.add(veil);
    },
    update(state: GameState, frame: FrameInfo) {
      clock += Math.min(0.1, frame.realDt);
      const t = state.mode === 'world' ? null : state.tactical;
      const bodies = t?.bosses ?? [];
      const usedPerShape = new Map<string, number>();
      for (const pool of pools.values()) for (const s of pool) s.group.visible = false;
      for (const b of bodies) {
        const def = BOSSES[b.boss];
        const bd = def?.bodies[b.body];
        if (!bd) continue;
        const n = usedPerShape.get(bd.shape) ?? 0;
        usedPerShape.set(bd.shape, n + 1);
        const slot = slotFor(bd.shape, n);
        if (!slot) continue;
        const { group, rig } = slot;
        group.visible = true;
        group.position.set(b.pos[0], b.pos[1], b.pos[2]);
        group.rotation.set(0, b.yaw, 0);
        group.scale.setScalar(bd.scale);
        // A stagger: a jolt back; a fall: over onto its side and a little into the ground.
        const fall = b.state === 'down' ? Math.min(1, b.t / FALL) : 0;
        const ease = fall * fall * (3 - 2 * fall);
        rig.mesh.rotation.set(b.flinch > 0 ? -0.12 * Math.min(1, b.flinch * 3) : 0, 0, ease * 1.35);
        rig.mesh.position.set(ease * bd.radius * 0.6, -ease * bd.radius * 0.35, 0);
        const atk = b.attack >= 0 ? bd.attacks[b.attack] : undefined;
        poseInput.body = b;
        poseInput.time = clock + b.body * 1.7;
        poseInput.anim = atk?.anim ?? '';
        poseInput.phase = b.state === 'windup' || b.state === 'active' || b.state === 'recover' || b.state === 'sleep' || b.state === 'wake' || b.state === 'down' ? b.state : b.speed > 0.2 ? 'move' : 'idle';
        const dur = atk ? (b.state === 'windup' ? atk.windup : b.state === 'active' ? atk.active : b.state === 'recover' ? atk.recover : 0) : b.state === 'wake' ? 2.2 : 0;
        poseInput.k = dur > 0 ? Math.min(1, b.t / dur) : 0;
        SHAPES[bd.shape]!.pose(rig, poseInput);
      }
      // Fireballs in flight (snowballs, arrows: the colour of the boss here that throws them).
      const list = t?.bossShots ?? [];
      const n = Math.min(MAX_SHOTS, list.length);
      if (n > 0) {
        let colour = SHOT;
        for (const b of bodies) {
          const bd = BOSSES[b.boss]?.bodies[b.body];
          const c = bd && bd.attacks.some((a) => a.kind === 'shot') ? SHAPES[bd.shape]?.shot : undefined;
          if (c !== undefined) colour = c;
        }
        if (shotMat.color.getHex() !== colour) shotMat.color.setHex(colour);
      }
      const flick = 0.85 + Math.sin(clock * 37) * 0.15;
      for (let i = 0; i < n; i++) {
        const s = list[i]!;
        pv.set(s.pos[0], s.pos[1], s.pos[2]);
        sv.setScalar(flick * (0.8 + (s.radius / 4) * 0.4));
        m4.compose(pv, q, sv);
        shots.setMatrixAt(i, m4);
      }
      shots.count = n;
      shots.visible = n > 0;
      if (n > 0) shots.instanceMatrix.needsUpdate = true;
      // B4: the dazzle (the light fades a little slower than it comes).
      let dazzle = 0;
      if (camera && bodies.length > 0) {
        eye[0] = camera.position.x;
        eye[1] = camera.position.y;
        eye[2] = camera.position.z;
        dazzle = glareAt(state, eye, GLARES);
      }
      const a = Math.max(dazzle, veilMat.uniforms.uA!.value - Math.min(0.1, frame.realDt) * 2);
      veilMat.uniforms.uA!.value = a > 0.01 ? a : 0;
      veil.visible = a > 0.01;
      // The revival base of this cell.
      const base = t ? revivalAt(state, t.cell) : undefined;
      const map = base ? mapOf(state) : null;
      camp.visible = !!(base && map);
      if (base && map) camp.position.set(base.pos[0], heightAt(map, base.pos[0], base.pos[1]), base.pos[1]);
    },
    dispose() {
      for (const pool of pools.values()) {
        for (const s of pool) {
          s.group.removeFromParent();
          s.rig.mesh.geometry.dispose();
          s.rig.mesh.skeleton.dispose();
        }
      }
      shots.removeFromParent();
      shotGeo.dispose();
      shotMat.dispose();
      camp.removeFromParent();
      camp.geometry.dispose();
      veil.removeFromParent();
      veilGeo.dispose();
      veilMat.dispose();
      lit.dispose();
      glow.dispose();
    },
  };
}

/**
 * 復興拠点: a tent, crates of rounds, sandbags in a ring, a fire in a drum, and a tall pole with a
 * yellow-green flag (the colour of a cleared cell on the strategic map) seen from far off.
 */
function buildCamp(lit: THREE.Material, glow: THREE.Material): THREE.Mesh {
  const r = new RigBuilder();
  r.bone('root', null, [0, 0, 0]);
  const CANVAS = 0x6f7458;
  const CANVAS2 = 0x5b6048;
  const WOOD = 0x7a5a36;
  const CRATE = 0x5d6b3a;
  const SAND = 0xa89a72;
  const STEEL = 0x4a4c50;
  const FLAG = 0xa6d84a;
  // Tent: a ridge tent of two sloping boxes and the gable ends.
  r.box('root', [-1.3, 1.1, 0], [2.0, 0.12, 5.2], CANVAS, { rz: 0.82 });
  r.box('root', [1.3, 1.1, 0], [2.0, 0.12, 5.2], CANVAS2, { rz: -0.82 });
  r.box('root', [0, 0.9, -2.55], [2.6, 1.8, 0.08], CANVAS2);
  r.box('root', [0, 0.9, 2.55], [2.6, 1.8, 0.08], CANVAS);
  // Crates of rounds and the cot beside the tent.
  for (const [x, z, h] of [[3.2, -1.5, 0.7], [3.2, -0.6, 0.7], [3.9, -1.05, 0.7], [3.55, -1.0, 1.4]] as const) r.box('root', [x, h - 0.35, z], [0.8, 0.7, 0.8], CRATE);
  r.box('root', [4, 0.35, 2.5], [0.9, 0.12, 2.0], CANVAS);
  r.box('root', [4, 0.15, 2.5], [0.8, 0.3, 1.9], WOOD);
  // Sandbags in an open ring.
  for (let i = 0; i < 14; i++) {
    const a = (i / 16) * Math.PI * 2 + 0.6;
    r.box('root', [Math.cos(a) * 7.5, 0.35, Math.sin(a) * 7.5], [1.4, 0.7, 0.7], SAND, { ry: -a });
  }
  // The fire in a drum.
  r.limb('root', [-3, 0, 2.5], [-3, 0.9, 2.5], 0.32, 0.32, STEEL);
  r.cone('root', [-3, 0.9, 2.5], [-3, 1.6, 2.5], 0.3, 0xff8a2a, { glow: true, seg: 6 });
  // The flag on a tall pole.
  r.limb('root', [-1.5, 0, -4], [-1.5, 9, -4], 0.08, 0.06, STEEL);
  r.box('root', [-0.6, 8.3, -4], [1.8, 1.1, 0.05], FLAG, { glow: true });
  const rig = r.build(lit, glow);
  // A camp does not move: keep it as a plain mesh with the same geometry.
  const mesh = new THREE.Mesh(rig.mesh.geometry, [lit, glow]);
  rig.mesh.skeleton.dispose();
  return mesh;
}
