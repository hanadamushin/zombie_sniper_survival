// Scope overlay: one full-screen triangle drawn over the scene. Outside the circle it is black,
// inside there is a slight vignette, the wandering shadow of the eye box, and the mil-dot reticle.
//
// The reticle sits in the first focal plane: it is drawn in mil, converted to pixels with the
// current field of view (px per mil = 0.001 * (H / 2) / tan(fov / 2)). Zooming in enlarges the
// reticle together with the target, so one dot spacing is always 1 mil (10 cm at 100 m).

import * as THREE from 'three';
import type { GameState } from '../../core/types.ts';
import { RENDER } from '../../data/render.ts';
import type { ReticleStyle } from '../../data/weapons.ts';
import { zeroAngle } from '../../sim/tactical/ballistics.ts';
import { viewTan, weaponOf, zeroDistance } from '../../sim/tactical/weapon.ts';

/** Order of the styles in the shader's uStyle. */
const RETICLES: readonly ReticleStyle[] = ['mildot', 'fine', 'chevron', 'heavy', 'dot', 'bead', 'irons', 'pins'];
import type { FrameInfo, RenderContext, SubRenderer } from '../index.ts';

const S = RENDER.scope;

const VERTEX = /* glsl */ `
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform vec2 uRes;
uniform float uPxPerMil;
uniform float uAmount;
uniform float uRadius;
uniform float uEdge;
uniform vec2 uShadow;
uniform vec3 uColor;
uniform float uVignette;
uniform vec4 uLine;   // line half width (mil), dot radius (mil), post half width (mil), post start (mil)
uniform float uDots;
uniform float uStyle; // W1: data/weapons.ts ReticleStyle, in RETICLES order
uniform vec3 uPins;   // bow: the 20 / 30 / 40 m pins, mil below the centre (current zero = 0)
uniform vec3 uDotColor;

float band(float d, float half_, float px) { return 1.0 - smoothstep(half_ - px, half_ + px, abs(d)); }
float box(vec2 q, vec2 c, vec2 h, float px) {
  vec2 d = abs(q - c) - h;
  return 1.0 - smoothstep(-px, px, max(d.x, d.y));
}
float disc(vec2 q, vec2 c, float r, float px) { return 1.0 - smoothstep(r - px, r + px, length(q - c)); }

void main() {
  vec2 p = gl_FragCoord.xy - 0.5 * uRes;
  float r = length(p);
  float e = uAmount * uAmount * (3.0 - 2.0 * uAmount);
  float open = step(4.5, uStyle); // bead / irons / pins: open sights, no tube
  // The tube closes in from beyond the corners of the screen while the rifle comes up.
  float R = mix(length(uRes) * 0.75, uRadius * mix(1.0, 1.25, step(3.5, uStyle)), e);
  float mask = smoothstep(R - uEdge, R + uEdge, r) * (1.0 - open);
  // Eye-box shadow: a second, softer circle that lags behind when the view turns.
  float sh = smoothstep(R * 0.78, R * 1.04, length(p - uShadow)) * (1.0 - open);
  float vig = uVignette * pow(clamp(r / R, 0.0, 1.0), 4.0) * (1.0 - 0.85 * open);
  float dark = max(mask, max(sh * 0.96, vig)) * e;

  // Reticle, in mil.
  vec2 q = p / uPxPerMil;
  float px = 0.5 / uPxPerMil;
  vec2 a = abs(q);
  float ret = 0.0;
  float lit = 0.0; // the carbine's red dot
  if (uStyle < 0.5 || (uStyle > 0.5 && uStyle < 1.5)) {
    // mildot (hunting rifle) / fine (sniper: thinner lines, longer fine section, half-mil ticks always)
    float fine = step(0.5, uStyle);
    float lw = uLine.x * mix(1.0, 0.6, fine);
    float post = uLine.w * mix(1.0, 1.5, fine);
    ret = max(ret, band(q.x, lw, px) * step(a.y, post + 40.0 * step(0.0, q.y)));
    ret = max(ret, band(q.y, lw, px) * step(a.x, post));
    ret = max(ret, band(q.y, uLine.z, px) * step(post, a.x));
    ret = max(ret, band(q.x, uLine.z, px) * step(post, -q.y));
    vec2 n = clamp(floor(a + 0.5), 1.0, uDots);
    float dx = length(vec2(a.x - n.x, q.y));
    float dy = length(vec2(q.x, a.y - n.y));
    ret = max(ret, 1.0 - smoothstep(uLine.y * mix(1.0, 0.7, fine) - px, uLine.y * mix(1.0, 0.7, fine) + px, min(dx, dy)));
    float room = max(fine, smoothstep(8.5, 10.5, uPxPerMil));
    vec2 h = clamp(floor(a) + 0.5, 0.5, uDots - 0.5);
    float tick = max(band(a.x - h.x, lw, px) * step(a.y, 0.16), band(a.y - h.y, lw, px) * step(a.x, 0.16));
    ret = max(ret, tick * room);
  } else if (uStyle < 2.5) {
    // chevron (marksman): an open chevron on the aim point, holdover bars below, fine horizontal line
    float cy = q.y + a.x * 1.2; // the two arms rise away from the tip at the centre
    ret = max(ret, band(cy, uLine.x * 2.5, px) * step(a.x, 1.2) * step(q.y, 0.05));
    for (int i = 1; i <= 4; i++) {
      float y = -2.0 * float(i);
      ret = max(ret, box(q, vec2(0.0, y), vec2(1.6 - 0.25 * float(i), uLine.x * 2.0), px));
    }
    ret = max(ret, band(q.y, uLine.x, px) * step(3.0, a.x) * step(a.x, 30.0));
  } else if (uStyle < 3.5) {
    // heavy (anti-materiel): a thick duplex with a centre circle and coarse 2-mil ticks
    ret = max(ret, band(q.x, uLine.z * 1.4, px) * step(4.0, a.y));
    ret = max(ret, band(q.y, uLine.z * 1.4, px) * step(4.0, a.x));
    ret = max(ret, band(q.x, uLine.x * 1.5, px) * step(a.y, 4.0));
    ret = max(ret, band(q.y, uLine.x * 1.5, px) * step(a.x, 4.0));
    ret = max(ret, band(length(q) - 1.0, uLine.x * 1.5, px));
    vec2 h = clamp(floor(a / 2.0 + 0.5) * 2.0, 2.0, 8.0);
    ret = max(ret, max(band(a.x - h.x, uLine.x * 2.0, px) * step(a.y, 0.4), band(a.y - h.y, uLine.x * 2.0, px) * step(a.x, 0.4)));
  } else if (uStyle < 4.5) {
    // dot (suppressed carbine): a lit 2-mil dot inside a thin 30-mil ring
    lit = disc(q, vec2(0.0), max(1.0, 2.5 * px * 2.0), px);
    ret = max(ret, band(length(q) - 30.0, uLine.x * 3.0, px) * 0.6);
  } else if (uStyle < 5.5) {
    // bead (shotgun): a brass bead on the end of a ventilated rib
    float bead = disc(q, vec2(0.0, 0.0), max(3.0, 6.0 * px), px);
    float rib = box(q, vec2(0.0, -70.0), vec2(2.0 + (-q.y - 3.0) * 0.05, 67.0), px);
    ret = max(rib, bead);
    lit = bead * 0.7;
  } else if (uStyle < 6.5) {
    // irons (pistol): a front post sitting in the rear notch, tops level with the aim point
    float post = box(q, vec2(0.0, -30.0), vec2(3.0, 30.0), px);
    float rear = max(box(q, vec2(-14.0, -36.0), vec2(8.0, 36.0), px), box(q, vec2(14.0, -36.0), vec2(8.0, 36.0), px));
    float rearDots = max(disc(q, vec2(-12.0, -6.0), 1.6, px), disc(q, vec2(12.0, -6.0), 1.6, px));
    ret = max(post, rear * (1.0 - rearDots * 0.8));
  } else {
    // pins (bow): three short pins, each on the hold for its distance
    for (int i = 0; i < 3; i++) {
      float y = -uPins[i];
      ret = max(ret, box(q, vec2(-12.0, y), vec2(12.0, 0.6), px));
      ret = max(ret, disc(q, vec2(0.0, y), 1.2, px));
    }
    ret = max(ret, band(length(q) - 22.0, 1.0, px) * 0.8); // the pin guard ring
  }
  ret *= smoothstep(0.75, 1.0, uAmount) * (1.0 - mask);
  lit *= smoothstep(0.75, 1.0, uAmount) * (1.0 - mask);
  vec3 col = mix(uColor * (1.0 - dark), uDotColor, lit);
  gl_FragColor = vec4(col, max(max(dark, ret * 0.92), lit));
}`;

export function createScopeRenderer(): SubRenderer {
  let ctx: RenderContext;
  let mesh: THREE.Mesh;
  const uniforms = {
    uRes: { value: new THREE.Vector2(1, 1) },
    uPxPerMil: { value: 4 },
    uAmount: { value: 0 },
    uRadius: { value: 300 },
    uEdge: { value: 4 },
    uShadow: { value: new THREE.Vector2() },
    uColor: { value: new THREE.Color(S.reticle) },
    uVignette: { value: S.vignette },
    uLine: { value: new THREE.Vector4() },
    uDots: { value: S.dots },
    uStyle: { value: 0 },
    uPins: { value: new THREE.Vector3() },
    uDotColor: { value: new THREE.Color(S.dotColor) },
  };
  const size = new THREE.Vector2();
  let lastYaw = 0;
  let lastPitch = 0;
  const shadow = new THREE.Vector2();

  return {
    id: 'scope',
    init(c: RenderContext) {
      ctx = c;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
      const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthTest: false, depthWrite: false, fog: false });
      mesh = new THREE.Mesh(geo, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 1000;
      mesh.visible = false;
      ctx.scene.add(mesh);
    },
    update(state: GameState, frame: FrameInfo) {
      const p = state.player;
      const amount = state.mode === 'tactical' ? p.aim.scopeT : 0;
      mesh.visible = amount > 0;
      const yaw = p.yaw + p.aim.off[0];
      const pitch = p.pitch + p.aim.off[1];
      if (!mesh.visible) {
        lastYaw = yaw;
        lastPitch = pitch;
        shadow.set(0, 0);
        return;
      }
      ctx.renderer.getDrawingBufferSize(size);
      const tan = viewTan(p);
      const pxPerRad = size.y / 2 / tan;
      const pxPerMil = pxPerRad * 0.001;
      uniforms.uRes.value.copy(size);
      uniforms.uPxPerMil.value = pxPerMil;
      uniforms.uAmount.value = amount;
      uniforms.uRadius.value = S.radius * Math.min(size.x, size.y); // fits narrow (portrait) screens too
      uniforms.uEdge.value = Math.max(1.5, S.edge * size.y);
      uniforms.uLine.value.set(
        Math.max(S.lineMil, (S.lineMinPx * size.y) / 720 / pxPerMil),
        Math.max(S.dotMil, (S.dotMinPx * size.y) / 720 / pxPerMil),
        S.postMil,
        S.postFrom,
      );
      // The eye lags behind the rifle: turning the view pushes the shadow in from the leading edge.
      const dt = Math.max(frame.realDt, 1 / 240);
      let dyaw = yaw - lastYaw;
      dyaw -= Math.round(dyaw / (Math.PI * 2)) * Math.PI * 2;
      const rate = pxPerRad / size.y; // screen heights per radian: the same hand movement looks faster zoomed in
      const tx = Math.max(-S.shadowMax, Math.min(S.shadowMax, (-dyaw / dt) * rate * S.shadowGain)) * size.y;
      const ty = Math.max(-S.shadowMax, Math.min(S.shadowMax, ((pitch - lastPitch) / dt) * rate * S.shadowGain)) * size.y;
      const k = Math.min(1, 10 * dt);
      shadow.x += (tx - shadow.x) * k;
      shadow.y += (ty - shadow.y) * k;
      uniforms.uShadow.value.copy(shadow);
      // W1: the sight of the weapon in hand.
      const def = weaponOf(state);
      uniforms.uStyle.value = RETICLES.indexOf(def.reticle);
      uniforms.uDotColor.value.set(def.reticle === 'bead' ? S.beadColor : S.dotColor);
      if (def.reticle === 'pins') {
        const base = zeroAngle(def, zeroDistance(state));
        const pin = (i: number): number => (zeroAngle(def, def.zeroes[Math.min(i, def.zeroes.length - 1)]!) - base) * 1000;
        uniforms.uPins.value.set(pin(0), pin(1), pin(2));
      }
      lastYaw = yaw;
      lastPitch = pitch;
    },
    dispose() {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    },
  };
}
