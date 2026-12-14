// N2 / N3: the partner's face and portrait, drawn on a 2D canvas (no image files). One way of drawing
// the eyes, brows, nose and mouth serves three places:
//   - the texture of her 3D head: an atlas of 4 expressions x (eyes open / shut) x (mouth shut /
//     open); render/tactical/partner/model.ts lays a cell over the front of the head it sculpts;
//   - the portrait in the name field and the settings (head and shoulders, hair, scarf, coat);
//   - the small face icons on the hint line, the people list and the speech bubble.
//
// N3 redrew all of it. The features are now placed ON THE HEAD (degrees round it from her front and
// down from the crown, the same angles the 3D head is built from) and drawn in METRES, so the eyes
// are as large on the 3D face as in the portrait; the portrait's head, fringe and locks are the 3D
// ones seen from the front (the numbers of data/partner.ts: `head`, `fringe`).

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
 * The part of the head an atlas cell covers (render/tactical/partner/model.ts): `az` degrees each
 * side of her front round the head's vertical axis, from `t0` to `t1` degrees down from the crown.
 * The rest of the head takes the colour of the cell's edge (plain skin).
 */
export const FACE_PATCH = { az: 64, t0: 54, t1: 166 } as const;

/** The atlas: cells of `cell` px, 4 columns (shut x open) by 4 rows (expressions). */
export const ATLAS = { cell: 384, cols: 4, rows: 4 } as const;

/** The atlas cell of a face (column, row). */
export function atlasCell(f: FaceState): [number, number] {
  return [(f.shut ? 1 : 0) + (f.open ? 2 : 0), EXPRS.indexOf(f.expr)];
}

// --- the head's shape, shared with the 3D model ---

const H = PARTNER.head;
const DEG = Math.PI / 180;
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/**
 * How far out the head's surface is at the height `sy` (the cosine of the angle down from the
 * crown), as a share of its radius: a ball above the middle, squarer below (cheeks and a jaw).
 */
export function headSt(sy: number, depth = false): number {
  if (sy >= 0) return Math.sqrt(Math.max(0, 1 - sy * sy));
  const d = Math.min(1, -sy);
  // Squarer still towards the very bottom, side to side: the chin is a rounded end, not a point.
  // (Not front to back, `depth`: seen from the side the chin would jut.)
  const p = H.lower + (depth ? 0 : H.chin * d * d * d * d);
  return Math.pow(Math.max(0, 1 - Math.pow(d, p)), 1 / p);
}

/** The head's half-height at the height `sy`: shorter below the middle (a short face under the eyes). */
export function headRy(sy: number): number {
  return sy >= 0 ? H.ry : H.ryLow;
}

/** How much the jaw has narrowed (side to side) at that height. */
export function headJaw(sy: number): number {
  return 1 - H.jaw * Math.pow(Math.max(0, -sy), H.jawPow);
}

/** One lock of the fringe (PARTNER.fringe) as points on the head: [degrees round, degrees down, m off the skin]. */
export function fringeLock(lock: readonly [number, number, number, number]): [number, number, number][] {
  const [a0, a1, tip] = lock;
  const mid = (a0 + a1) / 2 + (a1 - a0) * 0.3;
  // The last point is the tip itself, a little beyond where the lock is still broad.
  return [[a0 * 0.75, 17, 0.017], [a0, 34, 0.021], [mid, 52, 0.02], [lerp(mid, a1, 0.55), lerp(52, tip, 0.55), 0.015], [lerp(mid, a1, 0.95), tip - 4.5, 0.009], [a1 + (a1 - mid) * 0.12, tip, 0.006]];
}

/** Half the width of a lock `t` of the way along it (0 root .. 1 tip): pointed, or `blunt` (cut straight). */
export function lockHalf(t: number, half: number, blunt = false): number {
  if (blunt) return half * (0.82 + 0.18 * Math.sin(Math.PI * Math.min(1, t / 0.8))) * (1 - 0.3 * Math.pow(t, 5));
  // Widest a third of the way down, still broad near the end: the tip is a short soft point.
  return half * (t < 0.35 ? 1 - 0.3 * (1 - t / 0.35) ** 2 : 1 - 0.5 * Math.pow((t - 0.35) / 0.65, 2.2));
}

// --- colours ---

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
/** A colour `k` of the way towards black (k < 0: towards white), with an alpha. */
function shade(n: number, k: number, alpha = 1): string {
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = (c: number): number => Math.round(k >= 0 ? c * (1 - k) : c + (255 - c) * -k);
  return alpha >= 1 ? `rgb(${f(r)}, ${f(g)}, ${f(b)})` : `rgba(${f(r)}, ${f(g)}, ${f(b)}, ${alpha})`;
}
const num = (css: string): number => parseInt(css.slice(1), 16);

const LASH = '#2a1a17';
const LID = 'rgba(120, 70, 58, 0.6)';
const SKIN_SHADOW = '168, 104, 84';
const MOUTH_LINE = '#8f4a44';
const MOUTH_IN = '#6b2729';
const TONGUE = '#d4756c';
const LIP = '224, 128, 122';

type G = CanvasRenderingContext2D;
/** Where the point of the head (az, th: degrees) is on the canvas, and how many px a metre is there (across, down). */
type Place = (az: number, th: number) => { x: number; y: number; sx: number; sy: number };

/** Run `draw` at the point (az, th) of the head, in metres (x to the viewer's right, y down). */
function at(g: G, place: Place, az: number, th: number, draw: () => void): void {
  const p = place(az, th);
  g.save();
  g.translate(p.x, p.y);
  g.scale(p.sx, p.sy);
  draw();
  g.restore();
}

// Where the features are on the head (degrees).
const EYE = { az: 25.5, th: 93 };
const BROW = { az: 26.5, th: 79.5 };
const NOSE = { th: H.nose };
const MOUTH = { th: H.mouth };
const CHEEK = { az: 39, th: 109 };

interface EyeShape {
  /** Half-width, the height of the upper lid's arch, the depth of the lower lid (m). */
  a: number;
  hu: number;
  hl: number;
  /** The outer corner lower than the inner by this slope (a worried eye). */
  tilt: number;
  /** The iris: radius and where it looks (down +). */
  ir: number;
  iy: number;
}

function eyeShape(expr: Expr): EyeShape {
  switch (expr) {
    case 'smile': return { a: 0.0208, hu: 0.0142, hl: 0.0056, tilt: -0.03, ir: 0.0122, iy: -0.0018 };
    case 'worry': return { a: 0.0202, hu: 0.0136, hl: 0.0108, tilt: 0.15, ir: 0.0114, iy: 0.0014 };
    case 'surprise': return { a: 0.0196, hu: 0.018, hl: 0.0146, tilt: 0, ir: 0.0094, iy: 0.0002 };
    default: return { a: 0.0208, hu: 0.0156, hl: 0.0112, tilt: 0, ir: 0.0122, iy: 0.0002 };
  }
}

/** One eye, its centre at the origin; `side` -1 her right (on the left as one looks), +1 her left. */
function eye(g: G, look: PartnerLookDef, f: FaceState, side: number): void {
  const e = eyeShape(f.expr);
  const { a, hu, hl } = e;
  const drop = e.tilt * a;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.save();
  // Mirrored so that +x is the outer corner of either eye.
  g.scale(side, 1);
  if (f.shut) {
    g.strokeStyle = LASH;
    g.lineWidth = 0.003;
    g.beginPath();
    if (f.expr === 'smile') {
      // Shut in a smile: an arc bowed upwards.
      g.moveTo(-a * 0.9, 0.0034);
      g.quadraticCurveTo(0, -0.0092, a * 0.94, 0.003);
    } else {
      // Shut: the lid's edge, bowed downwards, the lashes at the outer end.
      g.moveTo(-a * 0.92, 0.0004);
      g.quadraticCurveTo(0, 0.0086, a * 0.96, -0.0008 + drop);
    }
    g.stroke();
    g.lineWidth = 0.0018;
    g.beginPath();
    const down = f.expr === 'smile' ? -1 : 1;
    for (const [x, len] of [[0.92, 0.0042], [0.66, 0.003]] as const) {
      const y0 = f.expr === 'smile' ? 0.0016 : 0.0024 + drop * x;
      g.moveTo(a * x, y0);
      g.lineTo(a * x + len, y0 + down * len * 0.62);
    }
    g.stroke();
    if (f.expr !== 'smile') {
      g.strokeStyle = LID;
      g.lineWidth = 0.001;
      g.beginPath();
      g.moveTo(-a * 0.6, -0.004);
      g.quadraticCurveTo(a * 0.1, -0.0068, a * 0.78, -0.0044 + drop);
      g.stroke();
    }
    g.restore();
    return;
  }
  const inner: [number, number] = [-a, 0.0016];
  const outer: [number, number] = [a, -0.001 + drop];
  const upper = (): void => g.bezierCurveTo(-a * 0.56, -hu * 1.3, a * 0.32, -hu * 1.4 + drop * 0.3, outer[0], outer[1]);
  const opening = (): void => {
    g.beginPath();
    g.moveTo(inner[0], inner[1]);
    upper();
    g.bezierCurveTo(a * 0.56, hl * 1.25 + drop * 0.6, -a * 0.5, hl * 1.32, inner[0], inner[1]);
    g.closePath();
  };
  // --- inside the opening: the white, the iris, the lid's shadow, the lights ---
  g.save();
  opening();
  g.clip();
  g.scale(side, 1); // back to the viewer's left / right: both eyes are lit from the same side
  g.fillStyle = '#fffaf4';
  g.fillRect(-a * 1.2, -hu * 1.6, a * 2.4, (hu + hl) * 1.8);
  const c = num(look.eyes);
  const { ir, iy } = e;
  g.fillStyle = shade(c, 0.58);
  g.beginPath();
  g.arc(0, iy, ir, 0, Math.PI * 2);
  g.fill();
  const iris = g.createLinearGradient(0, iy - ir, 0, iy + ir);
  iris.addColorStop(0, shade(c, 0.6));
  iris.addColorStop(0.48, shade(c, 0.08));
  iris.addColorStop(1, shade(c, -0.42));
  g.fillStyle = iris;
  g.beginPath();
  g.arc(0, iy, ir * 0.87, 0, Math.PI * 2);
  g.fill();
  // The light caught in the lower half of the iris.
  g.strokeStyle = shade(c, -0.62, 0.6);
  g.lineWidth = ir * 0.2;
  g.beginPath();
  g.arc(0, iy, ir * 0.6, Math.PI * 0.18, Math.PI * 0.82);
  g.stroke();
  g.fillStyle = '#140b09';
  g.beginPath();
  g.ellipse(0, iy, ir * 0.4, ir * 0.44, 0, 0, Math.PI * 2);
  g.fill();
  // The upper lid's shadow over the white and the iris.
  const lid = g.createLinearGradient(0, -hu * 1.15, 0, hu * 0.1);
  lid.addColorStop(0, 'rgba(60, 30, 26, 0.5)');
  lid.addColorStop(1, 'rgba(60, 30, 26, 0)');
  g.fillStyle = lid;
  g.fillRect(-a * 1.2, -hu * 1.6, a * 2.4, hu * 1.8);
  g.fillStyle = 'rgba(255, 255, 255, 0.97)';
  g.beginPath();
  g.ellipse(-ir * 0.4, iy - ir * 0.42, ir * 0.33, ir * 0.4, -0.5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = 'rgba(255, 255, 255, 0.82)';
  g.beginPath();
  g.arc(ir * 0.44, iy + ir * 0.4, ir * 0.15, 0, Math.PI * 2);
  g.fill();
  g.restore();
  // --- the upper lid: a thick line of lashes, a wing and two lashes at the outer corner ---
  g.strokeStyle = LASH;
  g.fillStyle = LASH;
  g.lineWidth = 0.003;
  g.beginPath();
  g.moveTo(inner[0], inner[1]);
  upper();
  g.stroke();
  g.beginPath();
  g.moveTo(a * 0.52, -hu * 1.06 + drop * 0.5);
  g.quadraticCurveTo(a * 0.98, -hu * 0.7 + drop, a + 0.0052, -0.0046 + drop);
  g.quadraticCurveTo(a + 0.0012, -0.0006 + drop, a * 0.9, 0.0012 + drop);
  g.closePath();
  g.fill();
  // The fold of the lid above it.
  g.strokeStyle = LID;
  g.lineWidth = 0.001;
  g.beginPath();
  g.moveTo(-a * 0.66, -hu * 1.08 - 0.0016);
  g.quadraticCurveTo(a * 0.05, -hu * 1.5 - 0.0018, a * 0.8, -hu * 1.0 - 0.002 + drop * 0.7);
  g.stroke();
  // The lower lid: a thin line under the outer half; pushed up in a smile.
  g.strokeStyle = 'rgba(96, 54, 44, 0.62)';
  g.lineWidth = f.expr === 'smile' ? 0.0014 : 0.001;
  g.beginPath();
  g.moveTo(a * 0.94, 0.0012 + drop);
  g.quadraticCurveTo(a * 0.5, hl * 1.12 + drop * 0.5, f.expr === 'smile' ? -a * 0.7 : -a * 0.05, hl * (f.expr === 'smile' ? 0.86 : 1.02));
  g.stroke();
  g.restore();
}

/** One brow, its middle at the origin; `side` as for eye(). */
function brow(g: G, look: PartnerLookDef, f: FaceState, side: number): void {
  // Heights (m, down +) of the inner end, the arch and the outer end.
  const [yi, ym, yo] = f.expr === 'worry' ? [-0.0042, -0.0012, 0.0032] : f.expr === 'surprise' ? [-0.0008, -0.0052, -0.001] : f.expr === 'smile' ? [0.0004, -0.0036, -0.0002] : [0.0012, -0.0024, 0.0006];
  g.save();
  g.scale(side, 1);
  g.fillStyle = shade(look.hairColour, 0.12, 0.94);
  g.beginPath();
  g.moveTo(-0.0168, yi - 0.002);
  g.quadraticCurveTo(0.001, ym - 0.003, 0.0188, yo);
  g.quadraticCurveTo(0.002, ym + 0.001, -0.0162, yi + 0.0022);
  g.quadraticCurveTo(-0.0184, yi, -0.0168, yi - 0.002);
  g.closePath();
  g.fill();
  g.restore();
}

function mouth(g: G, f: FaceState): void {
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = MOUTH_LINE;
  g.lineWidth = 0.0016;
  const open = f.open;
  const lowerLip = (y: number, w: number, alpha: number): void => {
    // The lower lip: a soft tint and the shadow under it.
    const lip = g.createRadialGradient(0, y, 0, 0, y, w);
    lip.addColorStop(0, `rgba(${LIP}, ${alpha})`);
    lip.addColorStop(1, `rgba(${LIP}, 0)`);
    g.fillStyle = lip;
    g.beginPath();
    g.ellipse(0, y, w, w * 0.42, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = `rgba(${SKIN_SHADOW}, 0.5)`;
    g.lineWidth = 0.0011;
    g.beginPath();
    g.moveTo(-w * 0.42, y + w * 0.36);
    g.quadraticCurveTo(0, y + w * 0.52, w * 0.42, y + w * 0.36);
    g.stroke();
    g.strokeStyle = MOUTH_LINE;
    g.lineWidth = 0.0016;
  };
  switch (f.expr) {
    case 'smile': {
      // An open smile: the corners up, the upper teeth, the tongue; wider open when she talks.
      const w = 0.0152, deep = open ? 0.0122 : 0.0088;
      const shape = (): void => {
        g.beginPath();
        g.moveTo(-w, -0.0022);
        g.quadraticCurveTo(0, 0.0014, w, -0.0022);
        g.bezierCurveTo(w * 0.78, deep * 1.05, -w * 0.78, deep * 1.05, -w, -0.0022);
        g.closePath();
      };
      g.save();
      shape();
      g.clip();
      g.fillStyle = MOUTH_IN;
      g.fillRect(-w, -0.004, w * 2, deep + 0.006);
      g.fillStyle = TONGUE;
      g.beginPath();
      g.ellipse(0, deep * 0.92, w * 0.56, deep * 0.4, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#fffdf8';
      g.beginPath();
      g.moveTo(-w, -0.004);
      g.lineTo(w, -0.004);
      g.lineTo(w * 0.8, 0.0012);
      g.quadraticCurveTo(0, 0.0036, -w * 0.8, 0.0012);
      g.closePath();
      g.fill();
      g.restore();
      shape();
      g.stroke();
      lowerLip(deep + 0.0012, 0.008, 0.3);
      return;
    }
    case 'surprise': {
      const rx = open ? 0.0058 : 0.0048, ry = open ? 0.0084 : 0.0064;
      g.fillStyle = MOUTH_IN;
      g.beginPath();
      g.ellipse(0, 0.0014, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = TONGUE;
      g.beginPath();
      g.ellipse(0, 0.0014 + ry * 0.58, rx * 0.6, ry * 0.3, 0, 0, Math.PI * 2);
      g.fill();
      lowerLip(ry + 0.0034, 0.0064, 0.26);
      return;
    }
    case 'worry':
      if (open) {
        // Speaking anxiously: a small mouth, wider below.
        g.fillStyle = MOUTH_IN;
        g.beginPath();
        g.moveTo(-0.0062, 0.0);
        g.quadraticCurveTo(0, -0.0024, 0.0062, 0.0);
        g.bezierCurveTo(0.0078, 0.0074, -0.0078, 0.0074, -0.0062, 0.0);
        g.fill();
        g.stroke();
        lowerLip(0.0084, 0.0066, 0.24);
        return;
      }
      // Pressed together, the corners down, not quite steady.
      g.beginPath();
      g.moveTo(-0.0098, 0.0028);
      g.bezierCurveTo(-0.0056, -0.0018, -0.0022, 0.0006, 0, -0.0002);
      g.bezierCurveTo(0.0026, -0.0012, 0.006, -0.0016, 0.0098, 0.0028);
      g.stroke();
      lowerLip(0.0046, 0.0066, 0.24);
      return;
    default:
      if (open) {
        g.fillStyle = MOUTH_IN;
        g.beginPath();
        g.moveTo(-0.0086, -0.0012);
        g.quadraticCurveTo(0, 0.0008, 0.0086, -0.0012);
        g.bezierCurveTo(0.0072, 0.0086, -0.0072, 0.0086, -0.0086, -0.0012);
        g.fill();
        g.fillStyle = TONGUE;
        g.beginPath();
        g.ellipse(0, 0.0048, 0.0042, 0.0018, 0, 0, Math.PI * 2);
        g.fill();
        g.beginPath();
        g.moveTo(-0.0086, -0.0012);
        g.quadraticCurveTo(0, 0.0008, 0.0086, -0.0012);
        g.bezierCurveTo(0.0072, 0.0086, -0.0072, 0.0086, -0.0086, -0.0012);
        g.stroke();
        lowerLip(0.0086, 0.0068, 0.26);
        return;
      }
      // Shut: a soft smile, a dip in the middle of the upper lip.
      g.beginPath();
      g.moveTo(-0.0112, -0.0014);
      g.bezierCurveTo(-0.0066, 0.0026, -0.0022, 0.002, 0, 0.0012);
      g.bezierCurveTo(0.0022, 0.002, 0.0066, 0.0026, 0.0112, -0.0014);
      g.stroke();
      lowerLip(0.0052, 0.0072, 0.3);
  }
}

/** The face's features (no skin, no hair) through `place`. */
function features(g: G, place: Place, look: PartnerLookDef, f: FaceState): void {
  // Under everything: the hollows round the eyes, the colour in the cheeks.
  for (const side of [-1, 1]) {
    at(g, place, side * EYE.az, EYE.th - 2, () => {
      const hollow = g.createRadialGradient(0, 0, 0, 0, 0, 0.027);
      hollow.addColorStop(0, `rgba(${SKIN_SHADOW}, 0.2)`);
      hollow.addColorStop(1, `rgba(${SKIN_SHADOW}, 0)`);
      g.fillStyle = hollow;
      g.beginPath();
      g.ellipse(0, 0, 0.027, 0.02, 0, 0, Math.PI * 2);
      g.fill();
    });
    at(g, place, side * CHEEK.az, CHEEK.th, () => {
      const a = f.expr === 'smile' ? 0.5 : f.expr === 'worry' ? 0.2 : 0.32;
      const blush = g.createRadialGradient(0, 0, 0, 0, 0, 0.02);
      blush.addColorStop(0, `rgba(236, 120, 112, ${a})`);
      blush.addColorStop(0.6, `rgba(236, 120, 112, ${a * 0.45})`);
      blush.addColorStop(1, 'rgba(236, 120, 112, 0)');
      g.fillStyle = blush;
      g.beginPath();
      g.ellipse(0, 0, 0.02, 0.0125, 0, 0, Math.PI * 2);
      g.fill();
    });
  }
  const browTh = BROW.th - (f.expr === 'surprise' ? 3.4 : f.expr === 'smile' ? 0.8 : 0);
  for (const side of [-1, 1]) {
    at(g, place, side * BROW.az, browTh, () => brow(g, look, f, side));
    at(g, place, side * EYE.az, EYE.th, () => eye(g, look, f, side));
  }
  // The nose (its shape is on the 3D head): the shadow under the tip, a shade down one side, a light on the tip.
  at(g, place, 0, NOSE.th, () => {
    g.lineCap = 'round';
    g.strokeStyle = `rgba(150, 84, 66, 0.72)`;
    g.lineWidth = 0.0013;
    g.beginPath();
    g.moveTo(-0.0034, 0.0032);
    g.quadraticCurveTo(0.0004, 0.0054, 0.0038, 0.003);
    g.stroke();
    g.fillStyle = 'rgba(255, 255, 255, 0.4)';
    g.beginPath();
    g.ellipse(-0.0008, -0.0026, 0.0016, 0.0022, 0, 0, Math.PI * 2);
    g.fill();
  });
  at(g, place, 0, MOUTH.th, () => mouth(g, f));
  if (f.expr === 'worry') {
    // A bead of sweat below the corner of her left eye (her temple is under the fringe).
    at(g, place, 44, 103, () => {
      g.fillStyle = 'rgba(176, 220, 244, 0.92)';
      g.strokeStyle = 'rgba(110, 160, 200, 0.7)';
      g.lineWidth = 0.0007;
      g.beginPath();
      g.moveTo(0, -0.0062);
      g.bezierCurveTo(0.0052, 0.001, 0.0036, 0.0054, 0, 0.0054);
      g.bezierCurveTo(-0.0036, 0.0054, -0.0052, 0.001, 0, -0.0062);
      g.fill();
      g.stroke();
      g.fillStyle = 'rgba(255, 255, 255, 0.8)';
      g.beginPath();
      g.ellipse(-0.0012, 0.0018, 0.0008, 0.0014, 0, 0, Math.PI * 2);
      g.fill();
    });
  }
}

/** Metres across the surface of the head per degree round it, at the height `th` (degrees from the crown). */
function girth(th: number): number {
  const sy = Math.cos(th * DEG);
  return Math.max(0.03, H.rx * headJaw(sy) * headSt(sy)) * DEG;
}

/**
 * The texture of her 3D head: every expression x (shut, open). A cell is her skin with the shadows a
 * face has (under the fringe, down the sides, under the chin) and the features over it; its edges
 * are plain, so the rest of the head continues them. `canvas` becomes ATLAS.cell * 4 square.
 */
export function drawFaceAtlas(canvas: HTMLCanvasElement | OffscreenCanvas, look: PartnerLookDef): void {
  const C = ATLAS.cell;
  const F = FACE_PATCH;
  canvas.width = C * ATLAS.cols;
  canvas.height = C * ATLAS.rows;
  const g = canvas.getContext('2d') as G;
  g.fillStyle = hex(PARTNER.skin);
  g.fillRect(0, 0, canvas.width, canvas.height);
  for (let row = 0; row < ATLAS.rows; row++) {
    for (let col = 0; col < ATLAS.cols; col++) {
      const f: FaceState = { expr: EXPRS[row]!, shut: (col & 1) === 1, open: (col & 2) === 2 };
      const x0 = col * C, y0 = row * C;
      g.save();
      g.beginPath();
      g.rect(x0, y0, C, C);
      g.clip();
      // The fringe's shadow on the forehead.
      const top = g.createLinearGradient(0, y0, 0, y0 + C * 0.24);
      top.addColorStop(0, `rgba(${SKIN_SHADOW}, 0.5)`);
      top.addColorStop(0.55, `rgba(${SKIN_SHADOW}, 0.2)`);
      top.addColorStop(1, `rgba(${SKIN_SHADOW}, 0)`);
      g.fillStyle = top;
      g.fillRect(x0, y0, C, C * 0.24);
      // The sides of the face turn away from the light.
      for (const side of [0, 1]) {
        const edge = g.createLinearGradient(side ? x0 + C : x0, 0, side ? x0 + C * 0.8 : x0 + C * 0.2, 0);
        edge.addColorStop(0, `rgba(${SKIN_SHADOW}, 0.24)`);
        edge.addColorStop(1, `rgba(${SKIN_SHADOW}, 0)`);
        g.fillStyle = edge;
        g.fillRect(side ? x0 + C * 0.8 : x0, y0, C * 0.2, C);
      }
      // Under the jaw.
      const under = g.createLinearGradient(0, y0 + C * 0.84, 0, y0 + C);
      under.addColorStop(0, `rgba(${SKIN_SHADOW}, 0)`);
      under.addColorStop(0.55, `rgba(${SKIN_SHADOW}, 0.42)`);
      under.addColorStop(1, `rgba(${SKIN_SHADOW}, 0.5)`);
      g.fillStyle = under;
      g.fillRect(x0, y0 + C * 0.84, C, C * 0.16);
      const place: Place = (az, th) => ({
        x: x0 + (0.5 + az / (2 * F.az)) * C,
        y: y0 + ((th - F.t0) / (F.t1 - F.t0)) * C,
        sx: C / (2 * F.az * girth(th)),
        // (Round the eyes the head's half-height is between the upper one and the lower.)
        sy: C / ((F.t1 - F.t0) * DEG * lerp(H.ry, H.ryLow, Math.min(1, Math.max(0, (th - 80) / 40)))),
      });
      features(g, place, look, f);
      g.restore();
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

/**
 * Her portrait in the box (x, y, w, h): the 3D head seen from the front (the same outline, the same
 * features, fringe and locks), the scarf in her accent colour, the coat of the era.
 */
export function drawPortrait(g: G, x: number, y: number, w: number, h: number, o: PortraitOptions): void {
  const { look, era } = o;
  const bust = o.frame === 'bust';
  // S: px per metre. A bust shows the head and shoulders; an icon the head, hair and a bit of scarf.
  const S = bust ? (h * 0.43) / (2 * H.ry) : (h * 0.7) / (2 * H.ry);
  const cx = x + w / 2;
  const cy = bust ? y + h * 0.4 : y + h * 0.5;
  const ry = H.ry * S;
  const hair = look.hairColour;
  const hairDark = shade(hair, 0.3);
  const hairLine = shade(hair, 0.42, 0.75);
  const skin = PARTNER.skin;
  const lw = Math.max(0.75, S * 0.0011);
  /** The point of the head (az, th), `lift` m off the skin, as seen from the front. */
  const pt = (az: number, th: number, lift = 0): [number, number] => {
    const sy = Math.cos(th * DEG);
    return [cx + Math.sin(az * DEG) * (H.rx * headJaw(sy) * headSt(sy) + lift * Math.sin(th * DEG)) * S, cy - sy * (headRy(sy) + lift) * S];
  };
  /** A point `mx` m to her left of the head's middle and `my` m below it. */
  const m = (mx: number, my: number): [number, number] => [cx + mx * S, cy + my * S];
  const poly = (pts: readonly (readonly [number, number])[]): void => {
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.closePath();
  };
  /** A lock along `path` (px) with half-widths `hw` (px): filled, a line of light along it, a thin dark edge. */
  const lockShape = (path: readonly (readonly [number, number])[], hw: (t: number) => number, fill: string, light: number): void => {
    const left: [number, number][] = [], right: [number, number][] = [];
    const n = path.length;
    for (let i = 0; i < n; i++) {
      const a = path[Math.max(0, i - 1)]!, c = path[Math.min(n - 1, i + 1)]!;
      const dx = c[0] - a[0], dy = c[1] - a[1];
      const l = Math.hypot(dx, dy) || 1;
      const k = hw(i / (n - 1));
      left.push([path[i]![0] - (dy / l) * k, path[i]![1] + (dx / l) * k]);
      right.push([path[i]![0] + (dy / l) * k, path[i]![1] - (dx / l) * k]);
    }
    g.beginPath();
    g.moveTo(left[0]![0], left[0]![1]);
    for (let i = 1; i < n; i++) g.quadraticCurveTo(left[i - 1]![0], left[i - 1]![1], (left[i - 1]![0] + left[i]![0]) / 2, (left[i - 1]![1] + left[i]![1]) / 2);
    g.lineTo(left[n - 1]![0], left[n - 1]![1]);
    g.lineTo(right[n - 1]![0], right[n - 1]![1]);
    for (let i = n - 1; i >= 1; i--) g.quadraticCurveTo(right[i]![0], right[i]![1], (right[i - 1]![0] + right[i]![0]) / 2, (right[i - 1]![1] + right[i]![1]) / 2);
    g.lineTo(right[0]![0], right[0]![1]);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    g.strokeStyle = hairLine;
    g.lineWidth = lw;
    g.stroke();
    if (light > 0) {
      const i0 = Math.max(1, Math.round((n - 1) * 0.28)), i1 = Math.min(n - 1, Math.round((n - 1) * 0.62));
      g.strokeStyle = shade(look.hairShine, -0.1, light);
      g.lineWidth = Math.max(1, hw(0.4) * 0.5);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(path[i0]![0], path[i0]![1]);
      for (let i = i0 + 1; i <= i1; i++) g.lineTo(path[i]![0], path[i]![1]);
      g.stroke();
    }
  };
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.lineJoin = 'round';

  // --- behind the head: the hair at the back ---
  if (look.hair === 'bob') {
    // The back of the bob: round behind the face, down to the jaw.
    g.fillStyle = hairDark;
    g.beginPath();
    g.moveTo(...m(-0.112, -0.02));
    g.bezierCurveTo(...m(-0.12, 0.07), ...m(-0.106, 0.114), ...m(-0.07, 0.118));
    g.lineTo(...m(0.07, 0.118));
    g.bezierCurveTo(...m(0.106, 0.114), ...m(0.12, 0.07), ...m(0.112, -0.02));
    g.closePath();
    g.fill();
  } else if (look.hair === 'pony') {
    // The tail: its arch shows over the crown, its length falls behind her left shoulder.
    // (The rise of the tail out of its tie is a low mound over the crown; the accent tie peeps out.)
    lockShape([m(0.036, -0.1), m(0.082, -0.04), m(0.1, 0.04), m(0.104, 0.12), m(0.098, 0.2), m(0.088, 0.262)], (t) => lockHalf(0.15 + t * 0.85, 0.042) * S, hairDark, 0.35);
    lockShape([m(0.06, -0.07), m(0.112, 0.01), m(0.126, 0.09), m(0.13, 0.17), m(0.126, 0.225)], (t) => lockHalf(0.2 + t * 0.8, 0.02) * S, hex(hair), 0.3);
    g.fillStyle = hex(hair);
    g.beginPath();
    g.ellipse(cx + 0.008 * S, cy - 0.14 * S, 0.047 * S, 0.037 * S, 0.12, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = hairLine;
    g.lineWidth = lw;
    g.stroke();
    g.strokeStyle = shade(look.hairShine, -0.1, 0.5);
    g.lineWidth = Math.max(1, 0.008 * S);
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(...m(-0.012, -0.166));
    g.quadraticCurveTo(...m(0.008, -0.174), ...m(0.03, -0.164));
    g.stroke();
    g.fillStyle = hex(look.accent);
    g.beginPath();
    g.ellipse(cx + 0.006 * S, cy - 0.139 * S, 0.03 * S, 0.008 * S, 0.1, 0, Math.PI * 2);
    g.fill();
  }

  // --- shoulders: the hood behind, the coat, the jumper in the opening, the strap ---
  const sy = cy + 0.212 * S; // the shoulder line (m below the middle of the head)
  if (bust) {
    g.fillStyle = hex(era.coatDark);
    g.beginPath();
    g.moveTo(...m(-0.16, 0.2));
    g.bezierCurveTo(...m(-0.17, 0.13), ...m(-0.1, 0.105), ...m(0, 0.105));
    g.bezierCurveTo(...m(0.1, 0.105), ...m(0.17, 0.13), ...m(0.16, 0.2));
    g.lineTo(...m(0.16, 0.26));
    g.lineTo(...m(-0.16, 0.26));
    g.closePath();
    g.fill();
    const coat = g.createLinearGradient(0, sy, 0, y + h);
    coat.addColorStop(0, hex(era.coat));
    coat.addColorStop(1, shade(era.coat, 0.16));
    g.fillStyle = coat;
    g.beginPath();
    g.moveTo(...m(-0.25, 0.6));
    g.bezierCurveTo(...m(-0.245, 0.3), ...m(-0.215, 0.232), ...m(-0.1, 0.2));
    g.lineTo(...m(0.1, 0.2));
    g.bezierCurveTo(...m(0.215, 0.232), ...m(0.245, 0.3), ...m(0.25, 0.6));
    g.closePath();
    g.fill();
    g.strokeStyle = shade(era.coatDark, 0.1, 0.8);
    g.lineWidth = lw * 1.4;
    g.stroke();
    // The jumper in the coat's opening, the coat's two edges.
    g.fillStyle = hex(PARTNER.inner);
    poly([m(-0.04, 0.22), m(0.04, 0.22), m(0.034, 0.6), m(-0.034, 0.6)]);
    g.fill();
    g.strokeStyle = shade(PARTNER.inner, 0.22, 0.8);
    g.lineWidth = lw;
    for (let i = -2; i <= 2; i++) {
      g.beginPath();
      g.moveTo(...m(i * 0.014, 0.24));
      g.lineTo(...m(i * 0.012, 0.6));
      g.stroke();
    }
    g.fillStyle = hex(era.coatDark);
    for (const side of [-1, 1]) {
      poly([m(side * 0.04, 0.22), m(side * 0.058, 0.222), m(side * 0.05, 0.6), m(side * 0.034, 0.6)]);
      g.fill();
    }
    // The seams of the sleeves.
    g.strokeStyle = shade(era.coatDark, 0, 0.7);
    g.lineWidth = lw * 1.2;
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(...m(side * 0.168, 0.226));
      g.quadraticCurveTo(...m(side * 0.182, 0.32), ...m(side * 0.176, 0.6));
      g.stroke();
    }
    // Patches of a worn coat (her left shoulder, her right breast).
    for (let i = 0; i < Math.min(era.patches, 2); i++) {
      const [px, py] = i === 0 ? m(0.186, 0.262) : m(-0.136, 0.33);
      const s = 0.042 * S;
      g.fillStyle = hex(era.patch[i] ?? era.coatDark);
      g.fillRect(px - s / 2, py - s / 2, s, s * 0.86);
      g.strokeStyle = 'rgba(30, 26, 18, 0.55)';
      g.lineWidth = lw;
      g.setLineDash([s * 0.14, s * 0.1]);
      g.strokeRect(px - s / 2 + lw, py - s / 2 + lw, s - lw * 2, s * 0.86 - lw * 2);
      g.setLineDash([]);
    }
    // The bag's strap from her right shoulder across the chest.
    g.strokeStyle = hex(PARTNER.strap);
    g.lineWidth = 0.034 * S;
    g.lineCap = 'butt';
    g.beginPath();
    g.moveTo(...m(-0.128, 0.21));
    g.lineTo(...m(0.13, 0.6));
    g.stroke();
    if (era.armband) {
      g.fillStyle = hex(look.accent);
      poly([m(0.19, 0.4), m(0.25, 0.39), m(0.252, 0.46), m(0.192, 0.47)]);
      g.fill();
    }
  }

  // --- neck ---
  const neck = g.createLinearGradient(0, cy + ry * 0.8, 0, cy + ry * 1.5);
  neck.addColorStop(0, shade(PARTNER.skinShade, 0.16));
  neck.addColorStop(1, hex(PARTNER.skinShade));
  g.fillStyle = neck;
  poly([m(-0.036, 0.08), m(0.036, 0.08), m(0.04, 0.2), m(-0.04, 0.2)]);
  g.fill();

  // --- the scarf: two thick knitted loops round the neck, the knot, a tail down the front ---
  const acc = hex(look.accent);
  const accD = hex(look.accentDark);
  const loop = (my: number, rw: number, rh: number, mx: number): void => {
    g.fillStyle = acc;
    g.beginPath();
    g.ellipse(cx + mx * S, cy + my * S, rw * S, rh * S, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = shade(look.accentDark, 0.1, 0.75);
    g.lineWidth = lw * 1.2;
    g.stroke();
    // The knit's ribs.
    g.save();
    g.clip();
    g.strokeStyle = shade(look.accentDark, 0, 0.6);
    g.lineWidth = Math.max(1, 0.006 * S);
    for (let i = -6; i <= 6; i++) {
      g.beginPath();
      g.moveTo(cx + (mx + i * 0.021 - 0.006) * S, cy + (my - rh) * S);
      g.lineTo(cx + (mx + i * 0.021 + 0.006) * S, cy + (my + rh) * S);
      g.stroke();
    }
    g.restore();
  };
  if (bust) {
    // The tail on her left of the middle (the viewer's right), as on her 3D body.
    g.fillStyle = acc;
    poly([m(0.012, 0.21), m(0.098, 0.2), m(0.106, 0.6), m(0.016, 0.6)]);
    g.fill();
    g.strokeStyle = shade(look.accentDark, 0, 0.6);
    g.lineWidth = Math.max(1, 0.006 * S);
    for (let i = 0; i < 12; i++) {
      g.beginPath();
      g.moveTo(...m(0.014, 0.25 + i * 0.03));
      g.lineTo(...m(0.104, 0.244 + i * 0.03));
      g.stroke();
    }
  }
  loop(0.196, 0.118, 0.046, 0.004);
  loop(0.142, 0.1, 0.044, 0);
  g.fillStyle = accD;
  g.beginPath();
  g.ellipse(cx + 0.05 * S, cy + 0.208 * S, 0.046 * S, 0.036 * S, 0.2, 0, Math.PI * 2);
  g.fill();

  // --- the head: the outline of the 3D head from the front ---
  if (look.hair !== 'bob') {
    for (const side of [-1, 1]) {
      const [ex, ey] = pt(side * 90, 97);
      g.fillStyle = hex(skin);
      g.beginPath();
      g.ellipse(ex + side * 0.006 * S, ey, 0.011 * S, 0.024 * S, side * 0.12, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = shade(PARTNER.skinShade, 0.08);
      g.beginPath();
      g.ellipse(ex + side * 0.007 * S, ey, 0.005 * S, 0.014 * S, side * 0.12, 0, Math.PI * 2);
      g.fill();
    }
  }
  const outline = (): void => {
    g.beginPath();
    const n = 40;
    for (let i = 0; i <= n; i++) {
      const p = pt(90, (i / n) * 180);
      if (i) g.lineTo(p[0], p[1]);
      else g.moveTo(p[0], p[1]);
    }
    for (let i = n; i >= 0; i--) g.lineTo(...pt(-90, (i / n) * 180));
    g.closePath();
  };
  outline();
  g.fillStyle = hex(skin);
  g.fill();
  g.save();
  outline();
  g.clip();
  // The same shadows as on the 3D face: under the fringe, down the sides, under the chin.
  const top = g.createLinearGradient(0, cy - ry * 0.62, 0, cy - ry * 0.12);
  top.addColorStop(0, `rgba(${SKIN_SHADOW}, 0.5)`);
  top.addColorStop(1, `rgba(${SKIN_SHADOW}, 0)`);
  g.fillStyle = top;
  g.fillRect(cx - ry, cy - ry * 1.1, ry * 2, ry);
  for (const side of [-1, 1]) {
    const edge = g.createLinearGradient(cx + side * H.rx * S, 0, cx + side * H.rx * S * 0.62, 0);
    edge.addColorStop(0, `rgba(${SKIN_SHADOW}, 0.3)`);
    edge.addColorStop(1, `rgba(${SKIN_SHADOW}, 0)`);
    g.fillStyle = edge;
    g.fillRect(side > 0 ? cx + H.rx * S * 0.62 : cx - H.rx * S, cy - ry, H.rx * S * 0.38, ry * 2);
  }
  const place: Place = (az, th) => {
    const p = pt(az, th);
    return { x: p[0], y: p[1], sx: S * Math.max(0.72, Math.cos(az * DEG)), sy: S * Math.max(0.82, Math.sin(th * DEG)) };
  };
  features(g, place, look, o.face);
  g.restore();
  outline();
  g.strokeStyle = 'rgba(150, 86, 66, 0.55)';
  g.lineWidth = lw * 1.3;
  g.stroke();

  // --- the hair in front: the cap down to the hairline, the locks by the face, the fringe ---
  const cap: [number, number][] = [];
  const sideTh = look.hair === 'bob' ? 122 : 86;
  for (let i = 0; i <= 24; i++) cap.push(pt(90, sideTh * (1 - i / 24), 0.018));
  for (let i = 1; i <= 24; i++) cap.push(pt(-90, (sideTh * i) / 24, 0.018));
  for (let i = 0; i <= 16; i++) {
    const az = lerp(-78, 78, i / 16);
    cap.push(pt(az, 40 + 22 * Math.pow(Math.abs(az) / 78, 2)));
  }
  poly(cap);
  const capFill = g.createLinearGradient(0, cy - ry * 1.15, 0, cy - ry * 0.2);
  capFill.addColorStop(0, hex(hair));
  capFill.addColorStop(0.3, hex(look.hairShine));
  capFill.addColorStop(0.5, hex(hair));
  capFill.addColorStop(1, hex(hair));
  g.fillStyle = capFill;
  g.fill();
  g.strokeStyle = hairLine;
  g.lineWidth = lw;
  g.stroke();
  // The locks in front of the ears.
  const bob = look.hair === 'bob';
  for (const side of [-1, 1]) {
    const on: [number, number][] = [pt(side * 58, 24, 0.017), pt(side * 68, 46, 0.019), pt(side * 80, 66, 0.016), pt(side * 84, 84, 0.012)];
    const last = on[on.length - 1]!;
    const len = (bob ? 0.062 : 0.085) * S;
    const path = [...on, [last[0] + side * 0.002 * S, last[1] + len * 0.5] as [number, number], [last[0] - side * 0.008 * S, last[1] + len] as [number, number]];
    lockShape(path, (t) => lockHalf(t, bob ? 0.022 : 0.016, bob) * S, hex(hair), 0.45);
  }
  // The fringe: the locks of the 3D head, from the outside in.
  const fringe = PARTNER.fringe[bob ? 'bob' : 'parted'];
  const order = fringe.map((_, i) => i).sort((p, q) => Math.abs(fringe[q]![1]) - Math.abs(fringe[p]![1]));
  for (const i of order) {
    const lock = fringe[i]!;
    const path = fringeLock(lock).map((q) => pt(q[0], q[1], q[2]));
    const turn = Math.max(0.5, Math.cos(lock[1] * DEG));
    lockShape(path, (t) => lockHalf(t, lock[3]) * S * turn * 1.12, i % 2 ? hex(hair) : shade(hair, -0.035), 0.5);
  }
  if (look.hair === 'braid') {
    // The braid over her right shoulder (the viewer's left), in front of the scarf.
    const beads = bust ? 8 : 4;
    for (let i = 0; i < beads; i++) {
      const t = i / 7;
      const [bx, by] = m(-0.098 - 0.03 * Math.sin(t * 1.6), 0.07 + 0.262 * t);
      const fat = 1 - 0.3 * t * t;
      g.fillStyle = i % 2 === 0 ? hex(hair) : hex(look.hairShine);
      g.beginPath();
      g.ellipse(bx + (i % 2 ? 0.006 : -0.006) * S, by, 0.03 * S * fat, 0.026 * S * fat, i % 2 ? 0.6 : -0.6, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = hairLine;
      g.lineWidth = lw;
      g.stroke();
    }
    if (bust) {
      const [bx, by] = m(-0.126, 0.36);
      g.fillStyle = acc;
      g.fillRect(bx - 0.02 * S, by - 0.008 * S, 0.04 * S, 0.016 * S);
      lockShape([[bx, by + 0.006 * S], [bx - 0.002 * S, by + 0.04 * S], [bx - 0.004 * S, by + 0.078 * S]], (t) => 0.02 * S * (1 - t * 0.9), hex(hair), 0);
    }
  }
  if (bob) {
    // The bob's sides come down past the cheeks and turn in at the jaw.
    for (const side of [-1, 1]) {
      const edge: [number, number][] = [];
      for (let i = 0; i <= 8; i++) edge.push(pt(side * 90, lerp(34, 100, i / 8), 0.026));
      edge.push(m(side * 0.11, 0.062), m(side * 0.1, 0.104), m(side * 0.078, 0.112), m(side * 0.07, 0.07));
      for (let i = 0; i <= 5; i++) edge.push(pt(side * lerp(68, 56, i / 5), lerp(100, 44, i / 5), 0.004));
      poly(edge);
      g.fillStyle = hex(hair);
      g.fill();
      g.strokeStyle = hairLine;
      g.lineWidth = lw;
      g.stroke();
      g.strokeStyle = shade(look.hairShine, -0.1, 0.4);
      g.lineWidth = Math.max(1, 0.011 * S);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(...pt(side * 80, 52, 0.02));
      g.lineTo(...pt(side * 84, 82, 0.02));
      g.stroke();
    }
  }
  g.restore();
}
