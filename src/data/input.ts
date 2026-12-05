// Input feel (07b): numbers the input layer uses to turn key presses into InputFrame values.
// Mouse sensitivity itself is TACTICAL.player.lookSensitivity (the sim applies it).

export const INPUT = {
  /**
   * Aiming with the arrow keys (laptops without a mouse: a touchpad stops moving the cursor
   * while keys are held, so the rifle must be usable from the keyboard alone).
   * Turn rates in degrees per second of the un-zoomed view; the sim scales them down with the
   * magnification like mouse movement. A press starts at `start` and reaches `max` after `ramp`
   * seconds (quadratic ease), so that a tap nudges the reticle and holding the key swings it.
   */
  keyLook: {
    hip: { start: 22, max: 150, ramp: 0.9 },
    /** Through the scope: at 12x a tap of 0.1 s moves the reticle about 0.15 mil. */
    scoped: { start: 2, max: 70, ramp: 1.6 },
    /** Vertical rates are this share of the horizontal ones. */
    pitchFactor: 0.7,
    /** Longest time step one frame may contribute (s) — keeps a slow frame from flinging the view. */
    maxStep: 0.1,
  },
  /**
   * I1: the gamepad (Gamepad API). Stick values go through a round dead zone and a response curve
   * (|v| after the dead zone, to the power `curve`), so that a small tilt makes a fine movement.
   * Look rates are degrees per second of the un-zoomed view at full tilt; like the mouse, the sim
   * scales them down with the magnification, and through the scope they are `scopedFactor` of it.
   */
  pad: {
    /** The cursor ignores the stick this long (ms) after A goes down: a click, not a drag (input/cursor.ts). */
    clickStillMs: 250,
    /** Default dead zone (share of the stick's travel); the player can change it (settings). */
    deadzone: 0.15,
    deadzoneMin: 0.05,
    deadzoneMax: 0.4,
    /** Exponent of the look response (2: half tilt turns at a quarter of the full rate). */
    curve: 2,
    /** Movement keeps a gentler curve: walking slowly is less delicate than aiming. */
    moveCurve: 1.2,
    lookMax: 200,
    /** Vertical rate as a share of the horizontal one (before the player's own up / down sensitivity). */
    pitchFactor: 0.7,
    scopedFactor: 0.5,
    /** A button or axis counts as pressed past this (triggers, axes used as buttons). */
    press: 0.5,
    /** Long press (Back held: strategic map; R3 held: prone). */
    holdMs: 500,
    /** Rebinding: an axis must move this far from where it rested to be recorded. */
    captureAxis: 0.6,
    /** The on-screen cursor: pixels per second at full tilt (same curve as the look). */
    cursorSpeed: 1100,
    /** Right stick on screens: pixels per second of scrolling / map panning at full tilt. */
    scrollSpeed: 900,
    /** LT / RT on the maps: wheel units per second. */
    zoomRate: 500,
    /** Rumble (vibrationActuator.playEffect 'dual-rumble'). */
    rumble: {
      shot: { duration: 70, strong: 0.55, weak: 0.35 },
      bitten: { duration: 160, strong: 0.9, weak: 0.5 },
    },
    /** How long the "controller connected" notice stays (ms). */
    noticeMs: 3500,
  },
} as const;

