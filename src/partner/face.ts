// N2: the partner's face and portrait, drawn on a 2D canvas (no image files). One way of drawing the
// eyes, brows and mouth serves three places:
//   - the face texture of her 3D body: an atlas of 4 expressions x (eyes open / shut) x (mouth shut /
//     open), laid over the front of the head (render/tactical/partner/model.ts maps it there);
//   - the portrait in the name field and the settings (head and shoulders, hair, scarf, coat);
//   - the small face icons on the hint line, the people list and the speech bubble.
//
// Features are placed in "patch" coordinates: u 0..1 left to right as one looks at her, v 0..1 from
// the forehead to the chin, the same grid the 3D face uses (FACE_PATCH). The portrait maps them onto
// its head the way the 3D head shows them from the front, so both read as the same face.

import { PARTNER, type PartnerEraDef, type PartnerLookDef } from '../data/partner.ts';

export type Expr = 'normal' | 'smile' | 'worry' | 'surprise';
export const EXPRS: readonly Expr[] = ['normal', 'smile', 'worry', 'surprise'];

/** The face drawn this moment: an expression, whether the eyes are shut (a blink, asleep) and the mouth open (talking). */
export interface FaceState {
  expr: Expr;
  shut: boolean;
  open: boolean;
}

/**
 * Where the face lies on the head (render/tactical/partner/model.ts): around the head's vertical axis
 * `az` degrees each side of the front, and from `t0` to `t1` degrees down from the crown.
 */
export const FACE_PATCH = { az: 75, t0: 52, t1: 168 } as const;

/** The atlas: cells of `cell` px, 4 columns (shut x open) by 4 rows (expressions). */
export const ATLAS = { cell: 256, cols: 4, rows: 4 } as const;

/** The atlas cell of a face (column, row). */
export function atlasCell(f: FaceState): [number, number] {
  return [(f.shut ? 1 : 0) + (f.open ? 2 : 0), EXPRS.indexOf(f.expr)];
}

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
/** A colour `k` of the way towards black (k < 0: towards white). */
function shade(n: number, k: number): string {
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = (c: number): number => Math.round(k >= 0 ? c * (1 - k) : c + (255 - c) * -k);
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
}

const LASH = '#2b1b16';
const MOUTH_LINE = '#8a4a42';
const MOUTH_IN = '#6a2a2a';
const TONGUE = '#c9675f';
const BLUSH = 'rgba(232, 118, 112, 0.30)';

type G = CanvasRenderingContext2D;
/** Where (u, v) of the patch is on the canvas, and how many px one unit of u / v is there. */
type Place = (u: number, v: number) => { x: number; y: number; sx: number; sy: number };

/** Run `draw` in the local frame of the patch point (u, v): one unit = the whole patch's width / height. */
function at(g: G, place: Place, u: number, v: number, draw: () => void): void {
  const p = place(u, v);
  g.save();
  g.translate(p.x, p.y);
  g.scale(p.sx, p.sy);
  draw();
  g.restore();
}

/** One eye, its centre at the local origin; `side` -1 her right (left as one looks), +1 her left. */
function eye(g: G, look: PartnerLookDef, f: FaceState, side: number): void {
  const out = side; // the outer corner is towards the side of the face
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (f.expr === 'smile') {
    // Happy eyes: arcs bowed upwards (the same open or shut).
    g.strokeStyle = LASH;
    g.lineWidth = 0.022;
    g.beginPath();
    g.moveTo(-0.058, 0.012);
    g.quadraticCurveTo(0, -0.062, 0.058, 0.012);
    g.stroke();
    return;
  }
  if (f.shut) {
    // Shut: a gentle curve bowed downwards, lashes at the outer end.
    g.strokeStyle = LASH;
    g.lineWidth = 0.02;
    g.beginPath();
    g.moveTo(-0.06, -0.006);
    g.quadraticCurveTo(0, 0.04, 0.06, -0.006);
    g.stroke();
    g.beginPath();
    g.moveTo(0.052 * out, 0.0);
    g.lineTo(0.072 * out, 0.014);
    g.stroke();
    return;
  }
  const wide = f.expr === 'surprise';
  const rx = wide ? 0.05 : 0.046;
  const ry = wide ? 0.066 : 0.058;
  // The white of the eye (shows around the iris when wide).
  g.fillStyle = '#fbf7f0';
  g.beginPath();
  g.ellipse(0, 0.004, rx * 1.28, ry * 0.98, 0, 0, Math.PI * 2);
  g.fill();
  // Iris: the eye colour, darker under the lid; looking a little down when worried.
  const ir = wide ? 0.034 : 0.042;
  const iy = f.expr === 'worry' ? 0.012 : 0.006;
  const grad = g.createLinearGradient(0, iy - ry, 0, iy + ry);
  grad.addColorStop(0, '#1e120d');
  grad.addColorStop(0.55, look.eyes);
  grad.addColorStop(1, shade(parseInt(look.eyes.slice(1), 16), -0.25));
  g.fillStyle = grad;
  g.beginPath();
  g.ellipse(0, iy, ir, ry * (wide ? 0.72 : 0.92), 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#1a0f0b';
  g.beginPath();
  g.ellipse(0, iy + 0.004, ir * 0.42, ry * 0.38, 0, 0, Math.PI * 2);
  g.fill();
  // Highlights.
  g.fillStyle = 'rgba(255, 255, 255, 0.95)';
  g.beginPath();
  g.ellipse(-0.014, iy - 0.022, 0.013, 0.016, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(255, 255, 255, 0.6)';
  g.beginPath();
  g.ellipse(0.014, iy + 0.022, 0.007, 0.008, 0, 0, Math.PI * 2);
  g.fill();
  // Upper lid and lashes: thick, a flick at the outer corner; slanting down outwards when worried.
  const tilt = f.expr === 'worry' ? 0.016 : 0;
  g.strokeStyle = LASH;
  g.lineWidth = 0.022;
  g.beginPath();
  g.moveTo(-0.064, -0.016 + tilt * -out);
  g.quadraticCurveTo(0, -ry - 0.03 + (wide ? -0.004 : 0), 0.064, -0.016 + tilt * out);
  g.stroke();
  g.lineWidth = 0.016;
  g.beginPath();
  g.moveTo(0.058 * out, -0.018 + tilt);
  g.lineTo(0.08 * out, -0.03 + tilt);
  g.stroke();
  // Lower lid: a short thin line.
  g.lineWidth = 0.009;
  g.strokeStyle = 'rgba(80, 48, 38, 0.7)';
  g.beginPath();
  g.moveTo(-0.032, ry * 0.95);
  g.quadraticCurveTo(0, ry * 1.08, 0.032, ry * 0.95);
  g.stroke();
}

/** One brow; `side` as for eye(). */
function brow(g: G, look: PartnerLookDef, f: FaceState, side: number): void {
  const out = side;
  g.strokeStyle = shade(look.hairColour, 0.25);
  g.lineCap = 'round';
  g.lineWidth = 0.016;
  g.beginPath();
  if (f.expr === 'worry') {
    // Inner ends raised: the brows of someone anxious.
    g.moveTo(-0.05 * out, -0.026);
    g.quadraticCurveTo(0.005 * out, -0.012, 0.055 * out, 0.012);
  } else if (f.expr === 'surprise') {
    g.moveTo(-0.05 * out, -0.012);
    g.quadraticCurveTo(0, -0.05, 0.055 * out, -0.008);
  } else if (f.expr === 'smile') {
    g.moveTo(-0.05 * out, 0.006);
    g.quadraticCurveTo(0, -0.026, 0.055 * out, 0.008);
  } else {
    g.moveTo(-0.05 * out, 0.004);
    g.quadraticCurveTo(0, -0.02, 0.055 * out, 0.006);
  }
  g.stroke();
}

function mouth(g: G, f: FaceState): void {
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = MOUTH_LINE;
  g.lineWidth = 0.014;
  const open = f.open;
  switch (f.expr) {
    case 'smile':
      // An open smile (a D lying on its back), wider when talking.
      g.fillStyle = MOUTH_IN;
      g.beginPath();
      g.moveTo(-0.064, -0.012);
      g.quadraticCurveTo(0, open ? 0.105 : 0.075, 0.064, -0.012);
      g.closePath();
      g.fill();
      g.fillStyle = TONGUE;
      g.beginPath();
      g.ellipse(0, open ? 0.045 : 0.03, 0.028, 0.016, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      return;
    case 'surprise':
      g.fillStyle = MOUTH_IN;
      g.beginPath();
      g.ellipse(0, 0.012, open ? 0.032 : 0.022, open ? 0.044 : 0.03, 0, 0, Math.PI * 2);
      g.fill();
      return;
    case 'worry':
      if (open) {
        g.fillStyle = MOUTH_IN;
        g.beginPath();
        g.ellipse(0, 0.01, 0.034, 0.022, 0, 0, Math.PI * 2);
        g.fill();
        return;
      }
      // A small wavering line, the corners down.
      g.beginPath();
      g.moveTo(-0.042, 0.016);
      g.quadraticCurveTo(-0.02, -0.006, 0, 0.004);
      g.quadraticCurveTo(0.02, -0.006, 0.042, 0.016);
      g.stroke();
      return;
    default:
      if (open) {
        g.fillStyle = MOUTH_IN;
        g.beginPath();
        g.moveTo(-0.04, -0.004);
        g.quadraticCurveTo(0, 0.062, 0.04, -0.004);
        g.quadraticCurveTo(0, 0.008, -0.04, -0.004);
        g.fill();
        return;
      }
      // A soft, slight smile.
      g.beginPath();
      g.moveTo(-0.042, 0.0);
      g.quadraticCurveTo(0, 0.022, 0.042, 0.0);
      g.stroke();
  }
}

/** The face's features (no skin, no hair) through `place`. */
function features(g: G, place: Place, look: PartnerLookDef, f: FaceState): void {
  // Cheeks first, under everything.
  for (const side of [-1, 1]) {
    at(g, place, 0.5 + side * 0.25, 0.54, () => {
      const blush = g.createRadialGradient(0, 0, 0, 0, 0, 0.07);
      blush.addColorStop(0, f.expr === 'smile' ? 'rgba(232, 112, 106, 0.42)' : BLUSH);
      blush.addColorStop(1, 'rgba(232, 118, 112, 0)');
      g.fillStyle = blush;
      g.beginPath();
      g.ellipse(0, 0, 0.07, 0.05, 0, 0, Math.PI * 2);
      g.fill();
    });
  }
  const browV = f.expr === 'surprise' ? 0.19 : 0.235;
  for (const side of [-1, 1]) {
    at(g, place, 0.5 + side * 0.185, browV, () => brow(g, look, f, side));
    at(g, place, 0.5 + side * 0.185, 0.385, () => eye(g, look, f, side));
  }
  // A hint of a nose.
  at(g, place, 0.5, 0.53, () => {
    g.strokeStyle = 'rgba(176, 112, 88, 0.55)';
    g.lineWidth = 0.011;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(0.004, -0.012);
    g.lineTo(-0.006, 0.01);
    g.stroke();
  });
  at(g, place, 0.5, 0.69, () => mouth(g, f));
  if (f.expr === 'worry') {
    // A small bead of sweat at the temple.
    at(g, place, 0.85, 0.24, () => {
      g.fillStyle = 'rgba(170, 214, 240, 0.9)';
      g.beginPath();
      g.moveTo(0, -0.03);
      g.quadraticCurveTo(0.024, 0.01, 0, 0.022);
      g.quadraticCurveTo(-0.024, 0.01, 0, -0.03);
      g.fill();
    });
  }
}

/**
 * The face texture of her 3D head: every expression x (shut, open), each cell filled with her skin
 * so that the edges blend into the head. `canvas` is ATLAS.cell * 4 square.
 */
export function drawFaceAtlas(canvas: HTMLCanvasElement | OffscreenCanvas, look: PartnerLookDef): void {
  const C = ATLAS.cell;
  canvas.width = C * ATLAS.cols;
  canvas.height = C * ATLAS.rows;
  const g = canvas.getContext('2d') as G;
  g.fillStyle = hex(PARTNER.skin);
  g.fillRect(0, 0, canvas.width, canvas.height);
  for (let row = 0; row < ATLAS.rows; row++) {
    for (let col = 0; col < ATLAS.cols; col++) {
      const f: FaceState = { expr: EXPRS[row]!, shut: (col & 1) === 1, open: (col & 2) === 2 };
      const x0 = col * C, y0 = row * C;
      features(g, (u, v) => ({ x: x0 + u * C, y: y0 + v * C, sx: C, sy: C }), look, f);
    }
  }
}

export interface PortraitOptions {
  look: PartnerLookDef;
  era: PartnerEraDef;
  face: FaceState;
  /** `bust`: head and shoulders (the portrait); `head`: the face filling the box (the small icons). */
  frame: 'bust' | 'head';
}

/** A path of the head: an egg, narrower at the chin. */
function headPath(g: G, cx: number, cy: number, rx: number, ry: number): void {
  g.beginPath();
  g.moveTo(cx - rx, cy);
  g.bezierCurveTo(cx - rx, cy - ry * 0.56, cx - rx * 0.56, cy - ry, cx, cy - ry);
  g.bezierCurveTo(cx + rx * 0.56, cy - ry, cx + rx, cy - ry * 0.56, cx + rx, cy);
  g.bezierCurveTo(cx + rx, cy + ry * 0.5, cx + rx * 0.5, cy + ry * 0.98, cx, cy + ry);
  g.bezierCurveTo(cx - rx * 0.5, cy + ry * 0.98, cx - rx, cy + ry * 0.5, cx - rx, cy);
  g.closePath();
}

/**
 * Her portrait in the box (x, y, w, h). The head is drawn as the 3D head shows it from the front: the
 * same patch of features, the same hair styles and colours, the scarf in her accent colour.
 */
export function drawPortrait(g: G, x: number, y: number, w: number, h: number, o: PortraitOptions): void {
  const { look, era } = o;
  const bust = o.frame === 'bust';
  // Unit: the head's height. A bust shows the head and shoulders; an icon the head and a bit of scarf.
  const hh = bust ? h * 0.5 : h * 0.86;
  const cx = x + w / 2;
  const cy = bust ? y + h * 0.36 : y + h * 0.47;
  const ry = hh / 2;
  const rx = ry * 0.84;
  const hair = hex(look.hairColour);
  const hairDark = shade(look.hairColour, 0.3);
  const skin = hex(PARTNER.skin);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();

  // --- behind the head: the hair at the back ---
  g.fillStyle = hairDark;
  if (look.hair === 'bob') {
    g.beginPath();
    g.ellipse(cx, cy + ry * 0.08, rx * 1.3, ry * 1.08, 0, 0, Math.PI * 2);
    g.fill();
  } else if (look.hair === 'pony') {
    // The tail shows past her neck, falling to one side behind.
    g.beginPath();
    g.moveTo(cx + rx * 0.5, cy - ry * 0.3);
    g.quadraticCurveTo(cx + rx * 1.55, cy + ry * 0.3, cx + rx * 1.15, cy + ry * 1.45);
    g.quadraticCurveTo(cx + rx * 0.95, cy + ry * 0.7, cx + rx * 0.3, cy + ry * 0.2);
    g.fill();
  }

  // --- shoulders: the coat, the jumper in the opening, the hood, the strap ---
  if (bust) {
    const sy = cy + ry * 1.22;
    g.fillStyle = hex(era.coat);
    g.beginPath();
    g.moveTo(cx - rx * 2.5, y + h + 2);
    g.bezierCurveTo(cx - rx * 2.45, sy + ry * 0.25, cx - rx * 1.9, sy, cx - rx * 0.6, sy - ry * 0.05);
    g.lineTo(cx + rx * 0.6, sy - ry * 0.05);
    g.bezierCurveTo(cx + rx * 1.9, sy, cx + rx * 2.45, sy + ry * 0.25, cx + rx * 2.5, y + h + 2);
    g.closePath();
    g.fill();
    // The jumper in the coat's opening.
    g.fillStyle = hex(PARTNER.inner);
    g.beginPath();
    g.moveTo(cx - rx * 0.42, sy + ry * 0.1);
    g.lineTo(cx + rx * 0.42, sy + ry * 0.1);
    g.lineTo(cx + rx * 0.3, y + h + 2);
    g.lineTo(cx - rx * 0.3, y + h + 2);
    g.closePath();
    g.fill();
    // Seams of the coat's front.
    g.strokeStyle = hex(era.coatDark);
    g.lineWidth = Math.max(1, rx * 0.06);
    g.beginPath();
    g.moveTo(cx - rx * 0.44, sy + ry * 0.1);
    g.lineTo(cx - rx * 0.32, y + h + 2);
    g.moveTo(cx + rx * 0.44, sy + ry * 0.1);
    g.lineTo(cx + rx * 0.32, y + h + 2);
    g.stroke();
    // Patches on the shoulder (worn coat).
    for (let i = 0; i < Math.min(era.patches, 2); i++) {
      g.fillStyle = hex(era.patch[i] ?? era.coatDark);
      const px = i === 0 ? cx + rx * 1.55 : cx - rx * 1.7;
      g.fillRect(px - rx * 0.2, sy + ry * 0.32 + i * ry * 0.1, rx * 0.36, rx * 0.3);
      g.strokeStyle = 'rgba(30, 26, 18, 0.5)';
      g.lineWidth = Math.max(1, rx * 0.03);
      g.setLineDash([rx * 0.06, rx * 0.05]);
      g.strokeRect(px - rx * 0.2, sy + ry * 0.32 + i * ry * 0.1, rx * 0.36, rx * 0.3);
      g.setLineDash([]);
    }
    // The bag's strap across the chest.
    g.strokeStyle = hex(PARTNER.strap);
    g.lineWidth = rx * 0.2;
    g.beginPath();
    g.moveTo(cx - rx * 1.35, sy + ry * 0.02);
    g.lineTo(cx + rx * 1.4, y + h + 4);
    g.stroke();
  }

  // --- neck ---
  g.fillStyle = shade(PARTNER.skin, 0.08);
  g.fillRect(cx - rx * 0.32, cy + ry * 0.6, rx * 0.64, ry * 0.7);

  // --- the scarf: a thick knitted loop round the neck, a tail hanging in front ---
  const scY = cy + ry * 1.12;
  g.fillStyle = hex(look.accent);
  g.beginPath();
  g.ellipse(cx, scY, rx * 0.98, ry * 0.26, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(cx + rx * 0.05, scY - ry * 0.12, rx * 0.82, ry * 0.2, -0.06, 0, Math.PI * 2);
  g.fill();
  if (bust) {
    // The tail on her left (the viewer's right), as on her 3D body.
    g.beginPath();
    g.moveTo(cx + rx * 0.62, scY);
    g.lineTo(cx + rx * 0.1, scY + ry * 0.05);
    g.lineTo(cx + rx * 0.18, y + h + 2);
    g.lineTo(cx + rx * 0.74, y + h + 2);
    g.closePath();
    g.fill();
  }
  // Knit ridges.
  g.strokeStyle = hex(look.accentDark);
  g.lineWidth = Math.max(1, rx * 0.05);
  for (let i = -3; i <= 3; i++) {
    g.beginPath();
    g.moveTo(cx + i * rx * 0.26, scY - ry * 0.2);
    g.lineTo(cx + i * rx * 0.24, scY + ry * 0.2);
    g.stroke();
  }

  // --- the head ---
  g.fillStyle = skin;
  // Ears (under the hair of a bob).
  g.beginPath();
  g.ellipse(cx - rx * 0.98, cy + ry * 0.08, rx * 0.14, ry * 0.18, 0, 0, Math.PI * 2);
  g.ellipse(cx + rx * 0.98, cy + ry * 0.08, rx * 0.14, ry * 0.18, 0, 0, Math.PI * 2);
  g.fill();
  headPath(g, cx, cy, rx, ry);
  g.fill();
  // Shade under the chin's edge.
  g.strokeStyle = 'rgba(150, 90, 70, 0.25)';
  g.lineWidth = Math.max(1, rx * 0.03);
  headPath(g, cx, cy, rx, ry);
  g.stroke();

  // --- the features, as the 3D head shows its patch from the front ---
  const rad = Math.PI / 180;
  const P = FACE_PATCH;
  const place: Place = (u, v) => {
    const az = (u - 0.5) * 2 * P.az * rad;
    const th = (P.t0 + v * (P.t1 - P.t0)) * rad;
    return {
      x: cx + Math.sin(az) * rx,
      y: cy - Math.cos(th) * ry,
      sx: Math.max(0.6, Math.cos(az)) * rx * 2 * P.az * rad,
      sy: Math.sin(th) * ry * (P.t1 - P.t0) * rad,
    };
  };
  features(g, place, look, o.face);

  // --- the hair in front: the crown, the fringe, the locks by the face ---
  g.fillStyle = hair;
  // Crown: covers the head down to the hairline.
  g.beginPath();
  g.moveTo(cx - rx * 1.08, cy + ry * 0.1);
  g.bezierCurveTo(cx - rx * 1.12, cy - ry * 0.9, cx - rx * 0.5, cy - ry * 1.12, cx, cy - ry * 1.1);
  g.bezierCurveTo(cx + rx * 0.5, cy - ry * 1.12, cx + rx * 1.12, cy - ry * 0.9, cx + rx * 1.08, cy + ry * 0.1);
  g.lineTo(cx + rx * 0.92, cy + ry * 0.1);
  g.bezierCurveTo(cx + rx * 0.9, cy - ry * 0.35, cx + rx * 0.6, cy - ry * 0.55, cx, cy - ry * 0.58);
  g.bezierCurveTo(cx - rx * 0.6, cy - ry * 0.55, cx - rx * 0.9, cy - ry * 0.35, cx - rx * 0.92, cy + ry * 0.1);
  g.closePath();
  g.fill();
  // Fringe: pointed locks across the forehead, parted a little off centre.
  const locks = [-0.78, -0.5, -0.22, 0.12, 0.42, 0.72];
  for (let i = 0; i < locks.length; i++) {
    const lx = cx + locks[i]! * rx;
    const len = ry * (0.36 + 0.06 * ((i * 7) % 3));
    g.beginPath();
    g.moveTo(lx - rx * 0.2, cy - ry * 0.56);
    g.quadraticCurveTo(lx - rx * 0.06, cy - ry * 0.56 + len * 0.6, lx + (i < 3 ? -1 : 1) * rx * 0.04, cy - ry * 0.56 + len);
    g.quadraticCurveTo(lx + rx * 0.08, cy - ry * 0.56 + len * 0.5, lx + rx * 0.22, cy - ry * 0.58);
    g.closePath();
    g.fill();
  }
  // Locks by the face (a bob: curtains to the jaw, turned in at the ends).
  for (const side of [-1, 1]) {
    g.beginPath();
    if (look.hair === 'bob') {
      g.moveTo(cx + side * rx * 1.12, cy - ry * 0.3);
      g.quadraticCurveTo(cx + side * rx * 1.3, cy + ry * 0.55, cx + side * rx * 1.08, cy + ry * 0.92);
      g.quadraticCurveTo(cx + side * rx * 0.9, cy + ry * 0.98, cx + side * rx * 0.76, cy + ry * 0.82);
      g.quadraticCurveTo(cx + side * rx * 0.84, cy + ry * 0.2, cx + side * rx * 0.86, cy - ry * 0.3);
    } else {
      g.moveTo(cx + side * rx * 1.06, cy - ry * 0.25);
      g.quadraticCurveTo(cx + side * rx * 1.1, cy + ry * 0.35, cx + side * rx * 0.98, cy + ry * 0.62);
      g.quadraticCurveTo(cx + side * rx * 0.86, cy + ry * 0.3, cx + side * rx * 0.86, cy - ry * 0.25);
    }
    g.closePath();
    g.fill();
  }
  if (look.hair === 'braid') {
    // The braid over her right shoulder (the viewer's left), in front of the scarf.
    const beads = bust ? 6 : 3;
    for (let i = 0; i < beads; i++) {
      const bx = cx - rx * (0.95 + 0.07 * i);
      const by = cy + ry * (0.45 + 0.27 * i);
      g.fillStyle = i % 2 === 0 ? hair : hairDark;
      g.beginPath();
      g.ellipse(bx, by, rx * 0.2, ry * 0.16, -0.5, 0, Math.PI * 2);
      g.fill();
    }
    if (bust) {
      g.fillStyle = hex(PARTNER.hairTie);
      g.beginPath();
      g.ellipse(cx - rx * 1.38, cy + ry * 2.08, rx * 0.12, ry * 0.06, -0.4, 0, Math.PI * 2);
      g.fill();
    }
  }
  if (look.hair === 'pony') {
    // The tie of the tail peeking over the crown.
    g.fillStyle = hex(PARTNER.hairTie);
    g.beginPath();
    g.ellipse(cx + rx * 0.62, cy - ry * 0.86, rx * 0.12, ry * 0.07, -0.7, 0, Math.PI * 2);
    g.fill();
  }
  // Shine on the hair.
  g.strokeStyle = hex(look.hairShine);
  g.lineWidth = Math.max(1, ry * 0.05);
  g.lineCap = 'round';
  g.beginPath();
  g.arc(cx - rx * 0.1, cy - ry * 0.05, ry * 0.86, -2.35, -1.75);
  g.stroke();
  g.restore();
}
