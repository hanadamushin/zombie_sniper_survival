// N2 / N3: how the protagonist's partner looks (docs/02_systems_spec.md §4.9). Her own body (a skinned
// mesh, render/tactical/partner/), her face (drawn on a canvas, src/partner/face.ts) and the small
// face icons on the screens are all made from these numbers: no image or model files.
//
// One skeleton and one way of drawing the face; three looks (hair style, hair colour, the one accent
// colour of her scarf). Her clothes get a little tidier with the eras (patched coat -> clean coat).
// N3 remade the shapes (a sculpted head, hair in locks, a taller body with skinned joints) and the
// way the face is drawn; the looks, the eras and the gestures are N2's.

/** The hair styles (same head, different silhouette). */
export type HairStyle = 'pony' | 'bob' | 'braid';

export interface PartnerLookDef {
  hair: HairStyle;
  /** Hair colour, and a lighter tone for its shine. */
  hairColour: number;
  hairShine: number;
  /** The one accent colour (the scarf; the armband of the last era). */
  accent: number;
  /** A darker tone of the accent (the knit's ridges, the fringe of the scarf). */
  accentDark: number;
  /** Eye colour (the iris). */
  eyes: string;
}

/** What she wears in an era (0 survival, 1 settlement, 2 rebuilding, 3 revival). */
export interface PartnerEraDef {
  coat: number;
  /** The coat's seams, cuffs and hem. */
  coatDark: number;
  /** Patches sewn on (0..3: elbow, skirt, knee, shoulder). */
  patches: number;
  patch: readonly number[];
  trousers: number;
  /** Mud on the knees and boots (0 none). */
  mud: number;
  boots: number;
  bag: number;
  bagDark: number;
  /** A belt over the coat (from the rebuilding era). */
  belt: boolean;
  /** An armband in the accent colour (the last era: the nation's people). */
  armband: boolean;
}

export const PARTNER = {
  /** The three looks to choose from (the first is every old save's). */
  looks: [
    { hair: 'pony', hairColour: 0x33221a, hairShine: 0x6e4a36, accent: 0xc2372c, accentDark: 0x8c231c, eyes: '#5a3622' },
    { hair: 'bob', hairColour: 0x7a4628, hairShine: 0xa26a42, accent: 0xd9a12a, accentDark: 0xa0731a, eyes: '#6b4426' },
    { hair: 'braid', hairColour: 0x3b3230, hairShine: 0x63554e, accent: 0x2a8f89, accentDark: 0x1b625e, eyes: '#3e3a44' },
  ] as readonly PartnerLookDef[],
  eras: [
    { coat: 0x5c5f44, coatDark: 0x3f412e, patches: 3, patch: [0x7c6a48, 0x4b5866, 0x6e5a3c], trousers: 0x3a3b42, mud: 0x5b4935, boots: 0x5a3c28, bag: 0x8a7a58, bagDark: 0x655838, belt: false, armband: false },
    { coat: 0x5f6646, coatDark: 0x41462f, patches: 1, patch: [0x7c6a48], trousers: 0x34384a, mud: 0x5b4935, boots: 0x5c3e28, bag: 0x857654, bagDark: 0x625536, belt: false, armband: false },
    { coat: 0x566648, coatDark: 0x3a4630, patches: 0, patch: [], trousers: 0x30354a, mud: 0, boots: 0x5e3d26, bag: 0x6e4a30, bagDark: 0x4d3220, belt: true, armband: false },
    { coat: 0x4c6450, coatDark: 0x334636, patches: 0, patch: [], trousers: 0x2c3248, mud: 0, boots: 0x5a3a24, bag: 0x6e4a30, bagDark: 0x4d3220, belt: true, armband: true },
  ] as readonly PartnerEraDef[],
  skin: 0xf6d5ba,
  skinShade: 0xe0b596,
  /** The jumper under the open coat, and the strap of the bag. */
  inner: 0xd8ccb2,
  strap: 0x4a3a28,
  hairTie: 0x2a2622,
  belt: 0x3a2a1c,
  sole: 0x2a2018,

  /**
   * N3: her build (m; feet at 0). She stands about 1.67 m with her hair (the common figure of the
   * other survivors is 1.72 m): the heights of the hip and shoulder joints, of the middle of her
   * head, and of the coat's hem; `tag` is where her name tag floats when she is out with the player.
   */
  body: { hipY: 0.865, shoulderY: 1.318, headY: 1.536, hemY: 0.7, tag: 1.69 },
  /**
   * N3: her head (m): half-width, half-height, half-depth in front and behind; how the jaw narrows
   * (`jaw` x depth-below-the-middle ^ `jawPow`) and how square the lower half is (`lower`: 2 = a ball).
   * The 3D head (render/tactical/partner/model.ts) and the drawn portrait (src/partner/face.ts) are
   * both made from these, so they are the same face.
   * Below the eyes the head is shorter than above (`ryLow`: the half-height under the middle), and
   * the chin is rounded off, not a point (`chin`: how much squarer the very bottom is than `lower`).
   * `nose` and `mouth`: where they sit (degrees down from the crown).
   */
  head: { rx: 0.092, ry: 0.121, ryLow: 0.108, rzFront: 0.1, rzBack: 0.11, jaw: 0.46, jawPow: 2.0, lower: 2.25, chin: 0.3, nose: 108, mouth: 124.5 },
  /**
   * N3: the fringe, lock by lock: [where it leaves the crown, where its tip is (degrees round the
   * head from her front, + towards her left), how far down the tip is (degrees from the crown; the
   * brows are at 80, the eyes at 93), half its width (m)]. `parted`: the ponytail and the braid (a
   * parting a little to her right); `bob`: heavier, straighter.
   */
  fringe: {
    parted: [[-64, -61, 97, 0.018], [-47, -48, 85, 0.02], [-31, -35, 77, 0.021], [-15, -21, 73, 0.021], [-5, 3, 75, 0.019], [9, 16, 72, 0.021], [25, 30, 76, 0.021], [41, 44, 85, 0.02], [58, 57, 98, 0.018]],
    bob: [[-66, -63, 99, 0.02], [-50, -51, 88, 0.021], [-35, -38, 79, 0.021], [-20, -24, 76, 0.021], [-7, -8, 77, 0.02], [7, 8, 77, 0.02], [20, 23, 76, 0.021], [35, 37, 80, 0.021], [50, 50, 89, 0.021], [66, 62, 100, 0.02]],
  } as { readonly parted: readonly (readonly [number, number, number, number])[]; readonly bob: readonly (readonly [number, number, number, number])[] },
  gun: 0x2a2a26,
  stock: 0x6e4a2c,
  bow: 0x6b4a2a,
  blobOpacity: 0.32,

  /** Her body is drawn in detail within this distance of the camera (m); beyond it, a simple shape. */
  farDist: 40,
  /** Budget of her body near (both checked by tests): draw calls (body, face, shadow) and triangles. */
  nearCalls: 3,
  nearTris: 8000,
  /**
   * N3: how much of the skin's own colour her head keeps whatever the light (the material's emissive,
   * by day), and the share of that left at night.
   */
  skinFill: 0.2,
  skinFillNight: 0.3,

  // --- the gestures (render/tactical/partner/pose.ts) ---
  /** She notices the player coming within `greetNear` m (after being further than `greetFar`): turns and waves. */
  greetNear: 7,
  greetFar: 13,
  /** How long the wave lasts (s), and how often the hand goes to and fro (Hz). */
  greetSeconds: 2.8,
  waveHz: 2.6,
  /** She looks at the player within this distance (m). */
  watchDist: 12,
  /** Breathing (per second) and the slow looking about (s per glance). */
  breathHz: 0.28,
  glanceSeconds: 3.6,
  /** Blinks: every `blinkEvery` .. +`blinkJitter` s, eyes shut for `blinkShut` s. */
  blinkEvery: 2.6,
  blinkJitter: 2.4,
  blinkShut: 0.13,
  /** The mouth while she talks: opens and shuts this many times a second. */
  talkHz: 7,

  // --- her face changes with what happens (src/partner/mood.ts): seconds each reaction lasts ---
  mood: {
    /** Talked to (E): a smile. */
    talk: 5,
    /** The name given: a smile. */
    named: 6,
    /** The player came back after falling: surprise, then a smile. */
    revivedSurprise: 2.4,
    revivedSmile: 5,
    /** Hurt: a start (surprise). */
    hurt: 1.4,
    /** A horde announced: a start, then the worried face (while it is coming). */
    horde: 1.6,
    /** The raid repelled / a quiet morning: a smile. */
    cheer: 4.5,
    morning: 3.5,
    /** The greeting wave: a smile. */
    greet: 3.2,
    /** Health below this (hers, or the player's beside her): worried. */
    hurtBelow: 45,
    /** Talking: seconds per character of a new line in her bubble (at least `talkMin`, at most `talkMax`). */
    talkPerChar: 0.085,
    talkMin: 0.9,
    talkMax: 3.2,
  },
} as const;

/** The number of looks to choose from. */
export const PARTNER_LOOKS = PARTNER.looks.length;
