// N2: the partner, drawn as herself (not the common figure of survivors.ts / companions.ts).
//
// - At the base or in an outpost, survivors.ts works out where she is and what she does (as for
//   everyone: ./where.ts); out with the player, the companions' poses (sim/tactical/companions.ts).
// - Her body is one skinned mesh (./model.ts): near the camera 2 draw calls (body, face), beyond
//   PARTNER.farDist (as it looks on screen: the scope brings her near) 1 (a simpler shape); plus her
//   shadow (1). Rebuilt only when her look or the era changes.
// - Her face (src/partner/face.ts atlas, src/partner/mood.ts expression, blink, talking) is chosen by
//   moving the texture over the atlas: nothing is redrawn per frame.
// - The gestures (./pose.ts) come from what she does plus a few things kept here: the greeting when
//   the player walks up, where she looks, the swing of her hair and scarf.
// Reads the state only.

import * as THREE from 'three';
import type { GameState } from '../../../core/types.ts';
import { PARTNER } from '../../../data/partner.ts';
import { RENDER } from '../../../data/render.ts';
import { WEAPONS } from '../../../data/weapons.ts';
import { partnerLook, partnerOf } from '../../../sim/colony/partner.ts';
import { companionGun, companionPoses } from '../../../sim/tactical/companions.ts';
import { mapOf } from '../../../sim/tactical/area.ts';
import { daylight } from '../../../core/time.ts';
import { heightAt, supportAt } from '../../../sim/tactical/collision.ts';
import { ATLAS, atlasCell, drawFaceAtlas, type Expr } from '../../../partner/face.ts';
import { moodReact, partnerFace, partnerMood, partnerTalking } from '../../../partner/mood.ts';
import type { FrameInfo, RenderContext, SubRenderer } from '../../index.ts';
import { buildPartner, type PartnerRig } from './model.ts';
import { posePartner, type Act, type Held } from './pose.ts';
import { takePartnerSpot } from './where.ts';

/** e2e / screenshots: put her somewhere doing something (render only; the game is not changed). */
export interface PartnerStage {
  pos?: [number, number];
  yaw?: number;
  act?: Act;
  held?: Held;
  aimPitch?: number;
  injured?: boolean;
  /** Talk with her hands (and her mouth) for up to 30 s (false: she keeps quiet, whatever she says). */
  talk?: boolean;
  /** Start the greeting wave now. */
  greet?: boolean;
  lod?: 'near' | 'far';
  hidden?: boolean;
  /** Where she looks (radians, relative to her body); default: the usual. */
  headYaw?: number;
  headPitch?: number;
}

export interface PartnerInfo {
  shown: boolean;
  at: [number, number, number] | null;
  yaw: number;
  act: Act | null;
  held: Held;
  lod: 'near' | 'far' | null;
  look: number;
  era: number;
  expr: Expr | null;
  why: string | null;
  shut: boolean;
  open: boolean;
  /** The atlas cell her face shows (column, row). */
  cell: [number, number] | null;
  /** Triangles of each group (near body, face, far body) and the draw calls she takes now. */
  tris: { near: number; face: number; far: number };
  calls: number;
  greeting: boolean;
  talking: boolean;
}

export interface PartnerRenderer extends SubRenderer {
  info(): PartnerInfo;
  stage(s: PartnerStage | null): void;
}

const MD = PARTNER.mood;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** Turn `a` towards `b` by the fraction `k` (angles). */
const turnTo = (a: number, b: number, k: number): number => a + wrap(b - a) * Math.min(1, k);
const GLANCES = [0, 0.55, -0.4, 0.15, -0.75, 0.3, -0.1, 0.65];

/** A spring for the hair and the scarf: follows `drive`, overshoots a little. */
class Swing {
  a = 0;
  v = 0;
  step(drive: number, dt: number, k = 55, d = 7): number {
    const h = Math.min(dt, 0.05);
    this.v += (k * (drive - this.a) - d * this.v) * h;
    this.a += this.v * h;
    return this.a;
  }
}

export function createPartnerRenderer(): PartnerRenderer {
  const mats: [THREE.MeshLambertMaterial, THREE.MeshLambertMaterial, THREE.MeshLambertMaterial] = [
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    new THREE.MeshLambertMaterial(),
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  ];
  const canvas = document.createElement('canvas');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.repeat.set(1 / ATLAS.cols, 1 / ATLAS.rows);
  mats[1].map = tex;
  // N3: a little of her own colour stays on her skin in the shade (the sky's blue and the ground's
  // green would turn it grey); it follows the daylight, so she does not glow at night.
  mats[1].emissive.setRGB(1, 1, 1);
  mats[1].emissiveMap = tex;
  mats[1].color.setScalar(1 - PARTNER.skinFill * 0.5);
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: PARTNER.blobOpacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  blob.renderOrder = 2;
  blob.frustumCulled = false;
  blob.visible = false;
  let scene: THREE.Scene | null = null;
  let camera: THREE.PerspectiveCamera | null = null;
  let rig: PartnerRig | null = null;
  let built = '';
  let atlasLook = -1;
  let stage: PartnerStage | null = null;
  let stageSince = 0;

  // What persists from frame to frame (her motion, the gestures).
  const m = {
    clock: 0,
    x: 0,
    z: 0,
    has: false,
    yaw: 0,
    gait: 0,
    speed: 0,
    lastYaw: 0,
    lastSpeed: 0,
    headYaw: 0,
    headPitch: 0,
    talk: 0,
    greet: -1,
    armed: false,
    far: false,
    kick: 0,
  };
  const hairX = new Swing();
  const hairZ = new Swing();
  const scarfX = new Swing();
  const scarfZ = new Swing();
  let info: PartnerInfo = emptyInfo();
  const mid = new THREE.Vector3();

  function emptyInfo(): PartnerInfo {
    return { shown: false, at: null, yaw: 0, act: null, held: null, lod: null, look: 0, era: 0, expr: null, why: null, shut: false, open: false, cell: null, tris: { near: 0, face: 0, far: 0 }, calls: 0, greeting: false, talking: false };
  }

  const hide = (): void => {
    if (rig) rig.mesh.visible = false;
    blob.visible = false;
    m.has = false;
    info = { ...emptyInfo(), tris: rig ? rig.tris : info.tris, look: info.look, era: info.era };
  };

  /** Her body in this look and era (rebuilt when either changes). */
  const ensure = (look: number, era: number): PartnerRig => {
    const key = `${look}:${era}`;
    if (atlasLook !== look) {
      drawFaceAtlas(canvas, PARTNER.looks[look]!);
      tex.needsUpdate = true;
      atlasLook = look;
    }
    if (rig && built === key) return rig;
    if (rig) {
      rig.mesh.removeFromParent();
      rig.mesh.geometry.dispose();
      rig.mesh.skeleton.dispose();
    }
    rig = buildPartner(PARTNER.looks[look]!, PARTNER.eras[Math.min(PARTNER.eras.length - 1, Math.max(0, era))]!, mats);
    rig.mesh.visible = false;
    built = key;
    scene?.add(rig.mesh);
    return rig;
  };

  return {
    id: 'partner',
    init(ctx: RenderContext) {
      scene = ctx.scene;
      camera = ctx.camera;
      scene.add(blob);
    },
    reset() {
      m.has = false;
      m.greet = -1;
      m.armed = false;
      m.talk = 0;
      stage = null;
    },
    info: () => info,
    stage(s) {
      stage = s;
      stageSince = m.clock;
      if (s?.greet) m.greet = 0;
    },
    update(state: GameState, frame: FrameInfo) {
      const dt = Math.min(0.1, frame.realDt);
      m.clock += dt;
      const s = partnerOf(state);
      const t = state.tactical;
      const map = mapOf(state);
      const spot = takePartnerSpot();
      if (!s || !t || !map || state.flags.range || state.mode === 'world' || stage?.hidden) return hide();
      // --- where she is, and what she does ---
      let x: number, y: number, z: number, base: number;
      let act: Act = 'stand';
      let job = s.job;
      let held: Held = null;
      let gunLength = 1.05;
      let aimPitch = 0;
      let reload = false;
      let moving = false;
      let fromSpot = false;
      if (stage?.pos) {
        [x, z] = stage.pos;
        y = supportAt(map, x, z, heightAt(map, x, z) + 0.6);
        base = stage.yaw ?? 0;
      } else if (s.location.kind === 'party' && s.party && s.party.cell === t.cell && !state.world.travel) {
        const pose = companionPoses(state).find((p) => p.id === s.id);
        if (!pose) return hide();
        [x, y, z] = pose.pos;
        const gun = companionGun(s.party);
        const cls = gun ? WEAPONS[gun]?.cls : undefined;
        held = gun === null ? 'club' : cls === 'pistol' ? 'pistol' : cls === 'bow' ? 'bow' : 'rifle';
        gunLength = RENDER.peers.gunLength[cls as keyof typeof RENDER.peers.gunLength] ?? RENDER.peers.gunLength.rifle;
        base = pose.aiming ? pose.aimYaw : pose.yaw;
        aimPitch = pose.aimPitch;
        act = pose.task === 'ears' ? 'kneel' : pose.task === 'spot' ? 'search' : pose.aiming ? 'aim' : 'ready';
        moving = pose.moving;
        reload = pose.reloading;
        if (pose.shotT < 0.05) m.kick = 1;
      } else if (spot) {
        ({ x, y, z } = spot);
        base = spot.yaw;
        job = spot.job;
        fromSpot = true;
        moving = spot.kind === 'walk';
        act = spot.kind === 'walk' ? 'walk' : spot.kind === 'sleep' ? 'sleep' : spot.kind === 'rest' ? 'rest' : spot.kind === 'eat' ? 'eat' : spot.kind === 'work' ? 'work' : spot.kind === 'wave' ? 'call' : 'stand';
      } else return hide();
      if (stage?.act) act = stage.act;
      if (stage?.held !== undefined) held = stage.held;
      if (stage?.aimPitch !== undefined) aimPitch = stage.aimPitch;
      const injured = stage?.injured ?? (s.status === 'injured' || s.status === 'infected' || s.hp < MD.hurtBelow);

      // --- motion: speed, gait, the facing ---
      const d = m.has ? Math.hypot(x - m.x, z - m.z) : 0;
      if (!m.has || d > 4) {
        m.yaw = base;
        m.speed = 0;
        hairX.a = hairZ.a = scarfX.a = scarfZ.a = 0;
      } else {
        m.gait += (d / 1.3) * Math.PI * 2;
        m.speed += (d / Math.max(dt, 1e-3) - m.speed) * Math.min(1, dt * 6);
      }
      m.x = x;
      m.z = z;
      m.has = true;
      let stride = moving || m.speed > 0.3 ? Math.min(1.6, Math.max(0.45, m.speed / 1.35)) : 0;
      if (act === 'walk' && stride > 1.05) act = 'run';
      if (act === 'sleep' || act === 'rest' || act === 'eat' || act === 'call' || act === 'kneel') stride = 0;

      const p = state.player.pos;
      const dp = Math.hypot(p[0] - x, p[2] - z);
      const toPlayer = Math.atan2(-(p[0] - x), -(p[2] - z));
      // The greeting: the player comes up after being away.
      const canGreet = fromSpot && !stage && (act === 'stand' || act === 'walk' || (act === 'work' && job !== 'defense'));
      if (dp > PARTNER.greetFar) m.armed = true;
      if (m.armed && canGreet && dp < PARTNER.greetNear && state.player.hp > 0) {
        m.armed = false;
        m.greet = 0;
        moodReact('smile', MD.greet, 'greet');
      }
      if (m.greet >= 0) {
        m.greet += dt;
        if (m.greet > PARTNER.greetSeconds) m.greet = -1;
      }
      const talking = stage?.talk !== undefined ? stage.talk && m.clock - stageSince < 30 : partnerTalking();
      m.talk += ((talking ? 1 : 0) - m.talk) * Math.min(1, dt * 5);
      // She turns to the player to wave, to call, and to talk to them close by.
      let want = stage?.yaw ?? base;
      if (!stage && (m.greet >= 0 || (act === 'call' && dp < 30) || (talking && dp < 5 && (act === 'stand' || act === 'walk')))) want = toPlayer;
      if (m.greet >= 0 && act === 'work') act = 'stand';
      m.yaw = turnTo(m.yaw, want, dt * (held ? 12 : 6));
      const yawRate = wrap(m.yaw - m.lastYaw) / Math.max(dt, 1e-3);
      m.lastYaw = m.yaw;

      // Where she looks: at the player near her, otherwise about her.
      let hy = 0, hp = 0;
      const busy = act === 'aim' || act === 'sleep' || act === 'work' || act === 'kneel' || act === 'search';
      if (stage?.headYaw !== undefined || stage?.headPitch !== undefined) {
        hy = stage.headYaw ?? 0;
        hp = stage.headPitch ?? 0;
      } else if (!busy && dp < PARTNER.watchDist) {
        hy = Math.max(-1.1, Math.min(1.1, wrap(toPlayer - m.yaw)));
        hp = Math.max(-0.45, Math.min(0.45, Math.atan2(p[1] + state.player.eye - (y + PARTNER.body.headY), Math.max(0.5, dp))));
      } else if (!busy) {
        hy = GLANCES[Math.floor(m.clock / PARTNER.glanceSeconds) % GLANCES.length]! * (act === 'ready' ? 0.6 : 1);
        hp = 0.05 * Math.sin(m.clock * 0.4);
      }
      m.headYaw += (hy - m.headYaw) * Math.min(1, dt * 4);
      m.headPitch += (hp - m.headPitch) * Math.min(1, dt * 4);

      // Hair and scarf: they lag behind the turns and the steps.
      const accel = (m.speed - m.lastSpeed) / Math.max(dt, 1e-3);
      m.lastSpeed = m.speed;
      const look = partnerLook(s);
      const def = PARTNER.looks[look]!;
      const hairK = def.hair === 'bob' ? 0.3 : 1;
      const lying = act === 'sleep';
      const hx = lying ? 0 : hairX.step(hairK * (-0.2 * Math.min(1.6, stride) - 0.03 * Math.max(-3, Math.min(3, accel)) + 0.05 * Math.sin(m.clock * 1.3) + 0.06 * Math.sin(m.gait * 2) * stride), dt);
      const hz = lying ? 0 : hairZ.step(hairK * (-0.12 * Math.max(-4, Math.min(4, yawRate)) + 0.04 * Math.sin(m.clock * 0.9)), dt);
      const sx = lying ? 0 : scarfX.step(0.06 * stride * Math.abs(Math.sin(m.gait)) + 0.03 * Math.sin(m.clock * 1.1 + 1) + 0.03 * Math.max(0, accel), dt, 40, 6);
      const sz = lying ? 0 : scarfZ.step(-0.08 * Math.max(-4, Math.min(4, yawRate)) + 0.02 * Math.sin(m.clock * 0.8), dt, 40, 6);
      m.kick = Math.max(0, m.kick - dt * 7);

      // --- build (once per look / era), pose, place ---
      const era = state.research.era;
      const r = ensure(look, era);
      posePartner(r, {
        t: m.clock, act, job, gait: m.gait, stride, injured, talk: m.talk, greet: m.greet,
        headYaw: m.headYaw, headPitch: m.headPitch, hairX: hx, hairZ: hz, scarfX: sx, scarfZ: sz,
        held, gunLength, aimPitch, kick: m.kick, reload, seed: s.id % 7,
      });
      r.mesh.position.set(x, y, z);
      r.mesh.rotation.set(0, m.yaw, 0);
      r.mesh.visible = true;

      // --- near or far (by her size on screen), the face ---
      let far = m.far;
      if (camera) {
        const dist = camera.position.distanceTo(mid.set(x, y + 1, z));
        const zoom = Math.tan((RENDER.camera.fov * Math.PI) / 360) / Math.tan((camera.fov * Math.PI) / 360);
        const eff = dist / Math.max(1, zoom);
        far = eff > PARTNER.farDist + (m.far ? -2 : 2);
      }
      if (stage?.lod) far = stage.lod === 'far';
      m.far = far;
      mats[0].visible = !far;
      mats[1].visible = !far;
      mats[1].emissiveIntensity = PARTNER.skinFill * (PARTNER.skinFillNight + (1 - PARTNER.skinFillNight) * daylight(state.time.minute / 60));
      mats[2].visible = far;
      const face = partnerFace(state, lying);
      const cell = atlasCell(face);
      tex.offset.set(cell[0] / ATLAS.cols, 1 - (cell[1] + 1) / ATLAS.rows);

      // --- her shadow ---
      blob.visible = true;
      blob.position.set(x, y + 0.03, z);
      blob.rotation.set(0, m.yaw, 0);
      if (lying) blob.scale.set(0.44, 1, 1.0);
      else if (act === 'rest' || act === 'eat' || act === 'kneel') blob.scale.set(0.42, 1, 0.54);
      else blob.scale.set(0.37, 1, 0.37);

      const mood = partnerMood(state);
      info = {
        shown: true, at: [x, y, z], yaw: m.yaw, act, held, lod: far ? 'far' : 'near', look, era,
        expr: face.expr, why: mood?.why ?? null, shut: face.shut, open: face.open, cell,
        tris: r.tris, calls: (far ? 1 : 2) + 1, greeting: m.greet >= 0, talking,
      };
    },
    dispose() {
      if (rig) {
        rig.mesh.removeFromParent();
        rig.mesh.geometry.dispose();
        rig.mesh.skeleton.dispose();
      }
      for (const mat of mats) mat.dispose();
      tex.dispose();
      blob.removeFromParent();
      blob.geometry.dispose();
      (blob.material as THREE.Material).dispose();
    },
  };
}
