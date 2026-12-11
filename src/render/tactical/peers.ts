// Multiplayer (MP1, MP2): the other players' bodies — a figure in the player's colour (legs, body,
// arms, head) holding its weapon, with a name tag above it; a fallen player lies on the ground,
// and so do the bodies whose packs are left (TacticalState.remains, with the pack beside them).
// Three instanced meshes (clothes, heads, guns) plus one sprite per name tag (at most 3).
// Reads the bodies through a getter (src/net), never the network itself.

import * as THREE from 'three';
import type { GameState } from '../../core/types.ts';
import { RENDER } from '../../data/render.ts';
import { WEAPON_ORDER, WEAPONS } from '../../data/weapons.ts';
import type { FrameInfo, RenderContext, SubRenderer } from '../index.ts';

export interface PeerBody {
  pose: { id: number; pos: [number, number, number]; yaw: number; pitch?: number; stance: 'stand' | 'crouch' | 'prone'; dead: boolean; weapon?: number };
  name: string;
  /** C1: the clothes' colour (default: the player's colour by id) and the name tag's (default: pale). */
  colour?: number;
  tagColour?: string;
  /** C1: a melee weapon in the hands (a club; `weapon` is then -1). */
  club?: boolean;
  /** N2: only the name tag (the body is drawn elsewhere: the partner's own), `height` m above the feet. */
  tagOnly?: boolean;
  height?: number;
}

/** C1: the same figures for the companions (more bodies, no packs; colours and tags of their own). */
export interface PeerRenderOptions {
  id?: string;
  /** Bodies shown at once (MP: three other players). */
  max?: number;
  /** Draw the packs left on the ground (TacticalState.remains; only one renderer does). */
  remains?: boolean;
}
/** Clothes boxes per body: two legs, the body, two arms, the pack. */
const PARTS = 6;

type Box = readonly [x: number, y: number, z: number, w: number, h: number, d: number];
// Standing figure, feet at the origin, facing -z.
const LEG_L: Box = [-0.1, 0.45, 0, 0.16, 0.9, 0.18];
const LEG_R: Box = [0.1, 0.45, 0, 0.16, 0.9, 0.18];
const BODY: Box = [0, 1.2, 0, 0.44, 0.6, 0.26];
const HEAD: Box = [0, 1.63, 0, 0.24, 0.26, 0.24];
/** Arms held forward to the gun (around the shoulders, turned with the pitch). */
const ARM_R: Box = [0.17, 0, -0.22, 0.11, 0.11, 0.48];
const ARM_L: Box = [-0.07, 0, -0.33, 0.11, 0.11, 0.6];
const ARM_DOWN_R: Box = [0.27, 1.15, 0, 0.11, 0.55, 0.11];
const ARM_DOWN_L: Box = [-0.27, 1.15, 0, 0.11, 0.55, 0.11];
const SHOULDER = 1.38;
const PACK: Box = [0.45, 0.12, 0.2, 0.36, 0.24, 0.28];
/** Crouching: the legs are shorter and everything above them comes down. */
const CROUCH_DROP = 0.38;

export function createPeerRenderer(bodies: (realDt: number) => readonly PeerBody[], opts: PeerRenderOptions = {}): SubRenderer {
  const R = RENDER.peers;
  const MAX_PLAYERS = opts.max ?? 3;
  const withRemains = opts.remains !== false;
  const MAX = MAX_PLAYERS + (withRemains ? 8 : 0);
  let cloth: THREE.InstancedMesh;
  let head: THREE.InstancedMesh;
  let gun: THREE.InstancedMesh;
  const tags: { sprite: THREE.Sprite; canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; text: string }[] = [];
  const root = new THREE.Matrix4();
  const arm = new THREE.Matrix4();
  const part = new THREE.Matrix4();
  const out = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const c = new THREE.Color();
  let nc = 0;
  let nh = 0;
  let ng = 0;

  const tagFor = (i: number, text: string, fill = '#efe6cf'): THREE.Sprite => {
    const t = tags[i]!;
    if (t.text !== text + fill) {
      t.text = text + fill;
      const g = t.canvas.getContext('2d')!;
      g.clearRect(0, 0, t.canvas.width, t.canvas.height);
      g.font = `bold ${R.tagFontPx}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineWidth = 6;
      g.strokeStyle = 'rgba(20,22,16,0.85)';
      g.strokeText(text, t.canvas.width / 2, t.canvas.height / 2);
      g.fillStyle = fill;
      g.fillText(text, t.canvas.width / 2, t.canvas.height / 2);
      t.tex.needsUpdate = true;
    }
    return t.sprite;
  };

  /** One box of a figure: `frame` (the body's or the arms') times the box's place and size, with a drop below `cut`. */
  const box = (mesh: THREE.InstancedMesh, i: number, frame: THREE.Matrix4, b: Box, drop = 0, shrinkLegs = false): void => {
    const [x, y0, z, w, h0, d] = b;
    const h = shrinkLegs ? h0 - drop : h0;
    const y = shrinkLegs ? h / 2 : y0 - drop;
    part.compose(v.set(x, y, z), q.identity(), sc.set(w, h, d));
    out.multiplyMatrices(frame, part);
    mesh.setMatrixAt(i, out);
  };

  /** A figure at `pos` facing `yaw`; lying (prone, dead) it lies on its front along its facing. */
  const figure = (pos: readonly number[], yaw: number, pitch: number, stance: 'stand' | 'crouch' | 'prone', lying: boolean, colour: number, weapon: number, pack: boolean, club = false): void => {
    e.set(lying ? -Math.PI / 2 : 0, yaw, 0, 'YXZ');
    q.setFromEuler(e);
    root.compose(v.set(pos[0]!, pos[1]! + (lying ? 0.14 : 0), pos[2]!), q, sc.set(1, 1, 1));
    const drop = !lying && stance === 'crouch' ? CROUCH_DROP : 0;
    c.setHex(colour);
    const first = nc;
    box(cloth, nc++, root, LEG_L, drop, true);
    box(cloth, nc++, root, LEG_R, drop, true);
    box(cloth, nc++, root, BODY, drop);
    const def = weapon >= 0 && !lying ? WEAPONS[WEAPON_ORDER[weapon] ?? ''] : undefined;
    if (def) {
      // Arms and gun turn with the view's pitch around the shoulders.
      e.set(pitch, 0, 0, 'YXZ');
      q.setFromEuler(e);
      part.compose(v.set(0, SHOULDER - drop, 0), q, sc.set(1, 1, 1));
      arm.multiplyMatrices(root, part);
      box(cloth, nc++, arm, ARM_R);
      box(cloth, nc++, arm, ARM_L);
      const len = R.gunLength[def.cls as keyof typeof R.gunLength] ?? R.gunLength.rifle;
      if (def.cls === 'bow') box(gun, ng++, arm, [-0.07, 0, -0.62, 0.04, len, 0.05]);
      else box(gun, ng++, arm, [0.05, 0.05, -0.2 - len / 2 + 0.25, 0.07, 0.11, len]);
      gun.setColorAt(ng - 1, c.setHex(def.cls === 'bow' ? R.bow : R.gun));
      c.setHex(colour);
    } else {
      box(cloth, nc++, root, ARM_DOWN_R, drop);
      box(cloth, nc++, root, ARM_DOWN_L, drop);
      if (club && !lying && ng < MAX_PLAYERS) {
        // C1: a club / tool hanging from the right hand.
        box(gun, ng++, root, [0.3, 0.62, -0.08, 0.06, 0.7, 0.06], drop);
        gun.setColorAt(ng - 1, c.setHex(R.bow));
        c.setHex(colour);
      }
    }
    if (pack) box(cloth, nc++, root, PACK);
    for (let i = first; i < nc; i++) cloth.setColorAt(i, i === nc - 1 && pack ? c.setHex(R.pack) : c.setHex(colour));
    box(head, nh++, root, HEAD, drop);
  };

  return {
    id: opts.id ?? 'peers',
    init(ctx: RenderContext) {
      const unit = new THREE.BoxGeometry(1, 1, 1);
      cloth = new THREE.InstancedMesh(unit, new THREE.MeshLambertMaterial(), MAX * PARTS);
      head = new THREE.InstancedMesh(unit, new THREE.MeshLambertMaterial({ color: R.skin }), MAX);
      gun = new THREE.InstancedMesh(unit, new THREE.MeshLambertMaterial(), MAX_PLAYERS);
      for (const mesh of [cloth, head, gun]) {
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.visible = false;
        ctx.scene.add(mesh);
      }
      for (let i = 0; i < MAX_PLAYERS; i++) {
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
      const t = state.tactical;
      const list = t && state.mode !== 'world' ? bodies(frame.realDt) : [];
      const remains = t && state.mode !== 'world' && withRemains ? (t.remains ?? []) : [];
      nc = nh = ng = 0;
      const colourOf = (id: number): number => R.colors[(Math.max(1, id) - 1) % R.colors.length]!;
      const shade = (hex: number): number => c.setHex(hex).multiplyScalar(R.deadShade).getHex();
      let tagsShown = 0;
      for (let i = 0; i < Math.min(MAX_PLAYERS, list.length); i++) {
        const b = list[i]!;
        const pose = b.pose;
        const [x, y, z] = pose.pos;
        // A fallen player whose pack lies there is drawn as that pack's body (below).
        if (pose.dead && remains.some((r) => r.pid === pose.id)) continue;
        const lying = pose.dead || pose.stance === 'prone';
        const colour = b.colour ?? colourOf(pose.id);
        if (!b.tagOnly) figure(pose.pos, pose.yaw, pose.pitch ?? 0, pose.stance, lying, pose.dead ? shade(colour) : colour, pose.dead ? -1 : (pose.weapon ?? -1), false, b.club === true);
        const tall = b.height ?? R.height;
        const h = lying ? 0.45 : pose.stance === 'crouch' ? tall - CROUCH_DROP : tall;
        const tag = tagFor(tagsShown++, b.name, b.tagColour);
        tag.position.set(x, y + h + R.tagLift, z);
        tag.visible = true;
      }
      for (let i = Math.max(0, remains.length - (MAX - MAX_PLAYERS)); i < remains.length; i++) {
        const r = remains[i]!;
        const full = Object.values(r.inv).some((n) => (n ?? 0) > 0);
        figure(r.pos, r.yaw, 0, 'prone', true, shade(colourOf(r.pid)), -1, full);
      }
      for (let i = tagsShown; i < MAX_PLAYERS; i++) tags[i]!.sprite.visible = false;
      cloth.count = nc;
      head.count = nh;
      gun.count = ng;
      // Single-player: nothing drawn, no draw calls.
      cloth.visible = nc > 0;
      head.visible = nh > 0;
      gun.visible = ng > 0;
      for (const mesh of [cloth, head, gun]) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    },
    dispose() {
      cloth.geometry.dispose();
      for (const mesh of [cloth, head, gun]) (mesh.material as THREE.Material).dispose();
      for (const t of tags) {
        t.tex.dispose();
        t.sprite.material.dispose();
      }
    },
  };
}
