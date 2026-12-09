// The weapon in the player's hands: scope transition, zoom, zeroing, sway, breath, recoil, bolt,
// magazine and reload. Shots leave from the eye along the view direction + the view offset
// (sway and recoil) + the zero elevation, so what the reticle shows is exactly where the barrel points.
// W1: eight weapons (data/weapons.ts) with their own handling — sway and recoil by stance, mechanical
// dispersion, shotgun pellets, arrows — and a noise radius that draws zombies (zombies.ts hearShot).
// Switching weapons is loadout.ts; nothing fires or comes up while a switch is under way.

import { gauss, stream } from '../../core/rng.ts';
import type { GameState, PlayerState } from '../../core/types.ts';
import { BALANCE } from '../../data/balance.ts';
import { RENDER } from '../../data/render.ts';
import { MOD_KEYS, RESEARCH, type ModKey } from '../../data/techs.ts';
import { WEAPONS, type WeaponDef } from '../../data/weapons.ts';
import { daylight } from '../../core/time.ts';
import { getMod, hasFlag, modTable, type ModTable } from '../research/modifiers.ts';
import type { SimContext } from '../system.ts';
import type { TacticalArea } from './area.ts';
import { spawnBullet, zeroAngle } from './ballistics.ts';
import { switching } from './loadout.ts';
import { viewDir } from './player.ts';
import { hearShot } from './zombies.ts';

const C = BALANCE.combat;
const MIL = 0.001;
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

const variants = new WeakMap<ModTable, Map<string, WeaponDef>>();

/** Modifier scopes that reach a weapon (data/techs.ts MOD_KEYS): every firearm, the rifles, the W5 bolt rifles. */
function scopesOf(def: WeaponDef): string[] {
  const out: string[] = [];
  if (def.ammo === 'ammo') out.push('weapon');
  if (def.cls === 'rifle') out.push('rifle');
  if (def.bolt) out.push('bolt');
  return out;
}
/** A number of a weapon with every modifier that reaches it, scope after scope. */
export function weaponMod(state: GameState, def: WeaponDef, field: string, base: number): number {
  let v = base;
  for (const s of scopesOf(def)) {
    const key = `${s}.${field}`;
    if (key in MOD_KEYS) v = getMod(state, key as ModKey, v);
  }
  return v;
}

/**
 * A weapon's definition with the researched technologies applied (cached per modifier table): the
 * weapon in the hands by default, or any other by id.
 */
export function weaponOf(state: GameState, id: string = state.player.weapon.id): WeaponDef {
  const base = WEAPONS[id] ?? WEAPONS.rifle!;
  const table = modTable(state);
  let byId = variants.get(table);
  if (!byId) variants.set(table, (byId = new Map()));
  let def = byId.get(base.id);
  if (!def) {
    const m = (field: string, v: number): number => weaponMod(state, base, field, v);
    def = {
      ...base,
      damageMul: m('damage', base.damageMul),
      torsoMul: m('torso', base.torsoMul),
      pierce: Math.max(1, Math.round(m('pierce', base.pierce))),
      muzzleVelocity: m('velocity', base.muzzleVelocity),
      dragPerKm: m('drag', base.dragPerKm),
      boltTime: m('bolt', base.boltTime),
      magSize: Math.max(1, Math.round(m('mag', base.magSize))),
      zoomMax: m('zoomMax', base.zoomMax),
      maxRange: m('range', base.maxRange),
      recoilMil: m('recoil', base.recoilMil),
      recoilSideMil: m('recoil', base.recoilSideMil),
      ammoPerShot: Math.max(0.25, m('ammoPerShot', base.ammoPerShot)),
      reloadTime: m('reload', base.reloadTime),
      noise: m('noise', base.noise),
    };
    byId.set(base.id, def);
  }
  return def;
}

/** Rounds (or arrows) available to the weapon: the carried stock it draws on. */
export function ammoFor(p: PlayerState, def: WeaponDef): number {
  return def.ammo === 'arrows' ? p.loadout.arrows : (p.inv.ammo ?? 0);
}
function spendAmmo(p: PlayerState, def: WeaponDef, n: number): void {
  if (def.ammo === 'arrows') p.loadout.arrows = Math.max(0, p.loadout.arrows - n);
  else p.inv.ammo = Math.max(0, Math.round(((p.inv.ammo ?? 0) - n) * 1000) / 1000);
}
/** Whole cartridges the stock can fill (a pistol cartridge is half a stock round). */
export function cartridgesFor(p: PlayerState, def: WeaponDef): number {
  return Math.floor(ammoFor(p, def) / def.ammoPerShot + 1e-9);
}

/** Vertical field of view (degrees) at a magnification: tan(fov / 2) = tan(reference / 2) / zoom. */
export function scopeFovDeg(zoom: number): number {
  return (2 * Math.atan(Math.tan((C.scope.referenceFov * DEG) / 2) / zoom)) / DEG;
}

const HIP_TAN = Math.tan((RENDER.camera.fov * DEG) / 2);

/** tan(fov / 2) of the current view: eases between the hip view and the scope (in tangent space). */
export function viewTan(player: PlayerState): number {
  const scoped = Math.tan((scopeFovDeg(player.weapon.zoom) * DEG) / 2);
  const t = player.aim.scopeT;
  const e = t * t * (3 - 2 * t);
  return HIP_TAN * Math.pow(scoped / HIP_TAN, e);
}
export function viewFovDeg(player: PlayerState): number {
  return (2 * Math.atan(viewTan(player))) / DEG;
}
/** Mouse sensitivity factor so that the picture moves equally fast on screen at any zoom. */
export function lookScale(player: PlayerState): number {
  return viewTan(player) / HIP_TAN;
}

/** Selected zero distance (m). */
export function zeroDistance(state: GameState): number {
  const def = weaponOf(state);
  return def.zeroes[Math.min(def.zeroes.length - 1, Math.max(0, state.player.weapon.zeroIdx))]!;
}

/** Sway amplitude the player is heading for, in mil (spec §3.3). */
export function swayTarget(state: GameState): number {
  const p = state.player;
  if (state.flags.noSway === true) return 0; // firing-range option: check the ballistics without the wobble
  const fatigue = 1 - p.stamina / BALANCE.player.stamina;
  // Difficulty comes in through the `weapon.sway` modifier, the large calibre (W5a) through `bolt.sway`;
  // the weapon's own handling by stance (W1) on top.
  const def = WEAPONS[p.weapon.id] ?? WEAPONS.rifle!;
  let sway = getMod(state, 'weapon.sway', C.swayBase[p.stance] * def.sway[p.stance] * (1 + C.swayMove * p.aim.moved) * (1 + C.swayFatigue * fatigue));
  if (def.bolt) sway = getMod(state, 'bolt.sway', sway);
  // In the dark the target swims — unless the scope sees in the dark (W7).
  if (!state.flags.range && daylight(state.time.minute / 60) < RESEARCH.nightBelow && !hasFlag(state, 'scope.nightVision')) sway *= RESEARCH.nightSway;
  if (p.aim.holding) sway *= C.breathFactor;
  else if (p.aim.breathLock > 0) sway *= C.breathPenalty;
  if (p.weapon.boltT > 0) sway *= C.swayBolt;
  return sway;
}

/**
 * Smooth sway pattern at time t, unit amplitude: a breathing figure-eight plus a fine tremor.
 * Returns [yaw, pitch]; the magnitude stays within about 1.
 */
export function swayPattern(t: number, out: [number, number]): [number, number] {
  const w = (TAU / C.swayPeriod) * t;
  const f = C.tremorHz;
  const tx = (Math.sin(TAU * f[0] * t + 1.3) + Math.sin(TAU * f[1] * t + 4.1) + Math.sin(TAU * f[2] * t + 0.4)) / 3;
  const ty = (Math.sin(TAU * f[0] * t * 1.13 + 2.2) + Math.sin(TAU * f[1] * t * 0.91 + 0.7) + Math.sin(TAU * f[2] * t * 1.07 + 5.0)) / 3;
  out[0] = 0.8 * Math.sin(w) + C.tremorShare * tx;
  out[1] = 0.55 * Math.sin(2 * w + 0.6) + C.tremorShare * ty;
  return out;
}

/** Direction the barrel points: view + offset, raised by `elevation` radians. */
export function aimDir(player: PlayerState, elevation = 0): [number, number, number] {
  return viewDir(player.yaw + player.aim.off[0], player.pitch + player.aim.off[1] + elevation);
}

const pattern: [number, number] = [0, 0];

/** Advance scope / sway / breath / recoil and handle trigger, bolt, reload, zoom and zero input. */
export function updateWeapon(state: GameState, ctx: SimContext, area?: TacticalArea): void {
  const p = state.player;
  const aim = p.aim;
  const w = p.weapon;
  const def = weaponOf(state);
  const input = ctx.input;
  const dt = ctx.dt;
  const alive = aim.deadT <= 0;

  // --- zoom / zero ---
  if (input.zoomDelta !== 0) w.zoom = Math.min(def.zoomMax, Math.max(def.zoomMin, w.zoom * Math.pow(def.zoomStep, input.zoomDelta)));
  w.zoom = Math.min(def.zoomMax, Math.max(def.zoomMin, w.zoom));
  if (input.zeroDelta !== 0) w.zeroIdx = Math.min(def.zeroes.length - 1, Math.max(0, w.zeroIdx + Math.round(input.zeroDelta)));

  // --- timers ---
  if (w.boltT > 0) w.boltT = Math.max(0, w.boltT - dt);
  if (w.reloadT > 0) {
    w.reloadT = Math.max(0, w.reloadT - dt);
    if (w.reloadT === 0) {
      // A large-calibre cartridge is worth several ordinary rounds of the stock, a pistol's half of one.
      const n = Math.max(0, Math.min(def.magSize - w.mag, cartridgesFor(p, def)));
      w.mag += n;
      spendAmmo(p, def, n * def.ammoPerShot);
      ctx.emit({ type: 'reloadDone', mag: w.mag });
    }
  }

  // --- scope ---
  const busy = switching(p);
  p.scoped = alive && input.scope && w.reloadT <= 0 && !busy;
  const rate = dt / def.adsTime;
  aim.scopeT = p.scoped ? Math.min(1, aim.scopeT + rate) : Math.max(0, aim.scopeT - rate);

  // --- breath ---
  if (aim.breathLock > 0) aim.breathLock = Math.max(0, aim.breathLock - dt);
  aim.holding = p.scoped && input.holdBreath && aim.breathLock <= 0 && p.breath > 0;
  if (aim.holding) {
    p.breath = Math.max(0, p.breath - dt / C.breathSeconds);
    if (p.breath === 0) {
      aim.holding = false;
      aim.breathLock = C.breathPenaltySeconds;
    }
  } else p.breath = Math.min(1, p.breath + dt / (C.breathSeconds * C.breathRecover));

  // --- sway ---
  const moving = Math.hypot(p.vel[0], p.vel[2]) > 0.2;
  aim.moved = moving ? 1 : Math.max(0, aim.moved - dt / C.swayMoveDecay);
  aim.swayAmp += (swayTarget(state) - aim.swayAmp) * Math.min(1, C.swayEase * dt);
  // The breathing cycle nearly stops while the breath is held.
  aim.swayT += dt * (aim.holding ? 0.3 : 1);
  swayPattern(aim.swayT, pattern);

  // --- recoil spring (critically damped) ---
  // Exact step of x'' = -w² x - 2 w x' (frame-rate independent).
  const k = C.recoilStiffness * def.recoilReturn * def.recoilReturn;
  const om = Math.sqrt(k);
  const decay = Math.exp(-om * dt);
  for (let i = 0; i < 2; i++) {
    const x0 = aim.recoil[i]!;
    const c = aim.recoilV[i]! + om * x0;
    aim.recoil[i] = (x0 + c * dt) * decay;
    aim.recoilV[i] = (aim.recoilV[i]! - om * c * dt) * decay;
    if (Math.abs(aim.recoil[i]!) < 1e-7 && Math.abs(aim.recoilV[i]!) < 1e-6) {
      aim.recoil[i] = 0;
      aim.recoilV[i] = 0;
    }
  }
  const s = aim.swayAmp * MIL * aim.scopeT;
  aim.off[0] = pattern[0] * s + aim.recoil[0];
  aim.off[1] = pattern[1] * s + aim.recoil[1];

  // --- reload ---
  const canLoad = cartridgesFor(p, def) >= 1;
  const startReload = (): void => {
    w.reloadT = def.reloadTime;
    ctx.emit({ type: 'reloadStarted', seconds: def.reloadTime });
  };
  if (alive && !busy && input.reload && w.reloadT <= 0 && w.mag < def.magSize && canLoad) startReload();
  // The bow nocks the next arrow by itself.
  if (alive && !busy && def.autoReload && w.mag <= 0 && w.reloadT <= 0 && w.boltT <= 0 && canLoad) startReload();

  // --- trigger (fires on the press) ---
  const pressed = alive && input.fire && !aim.trigger;
  aim.trigger = input.fire;
  if (!pressed || busy || w.boltT > 0 || w.reloadT > 0 || !state.tactical) return;
  if (w.mag <= 0) {
    if (canLoad) startReload();
    else ctx.emit({ type: 'dryFire' });
    return;
  }
  const rng = stream(state, 'tactical.shot');
  const hip = (1 - aim.scopeT) * def.hipSpreadMil * MIL;
  // The firing range's "no sway" option checks pure ballistics: no dispersion either.
  const spread = state.flags.noSway === true ? 0 : def.spreadMil * MIL;
  const elevation = zeroAngle(def, zeroDistance(state));
  // Where the barrel points this time: sway and recoil (the view), hip-fire scatter, and the gun's own dispersion.
  const yaw0 = p.yaw + aim.off[0] + (hip > 0 ? gauss(rng) * hip : 0) + (spread > 0 ? gauss(rng) * spread : 0);
  const pitch0 = p.pitch + aim.off[1] + elevation + (hip > 0 ? gauss(rng) * hip : 0) + (spread > 0 ? gauss(rng) * spread : 0);
  const origin: [number, number, number] = [p.pos[0], p.pos[1] + p.eye, p.pos[2]];
  const pellets = def.pellets ?? 1;
  const cone = (def.pelletSpreadMil ?? 0) * MIL;
  const dir = viewDir(yaw0, pitch0);
  if (pellets <= 1) spawnBullet(state, def, origin, dir);
  else for (let i = 0; i < pellets; i++) spawnBullet(state, def, origin, viewDir(yaw0 + gauss(rng) * cone, pitch0 + gauss(rng) * cone));
  w.mag -= 1;
  w.boltT = def.boltTime;
  p.stats.shots += 1;
  ctx.emit({ type: 'shotFired', pos: origin, dir, weapon: def.id, scoped: aim.scopeT > 0.5 });
  // W1: the shot is heard (a silent weapon has noise 0). Not on the firing range: its targets do not walk.
  if (area && def.noise > 0 && !state.flags.range) {
    const heard = hearShot(state, area, origin, def.noise);
    ctx.emit({ type: 'gunshotHeard', pos: origin, radius: def.noise, heard });
  }
  if (def.autoReload && w.mag <= 0 && cartridgesFor(p, def) >= 1) startReload();
  // Kick: an impulse that peaks at recoilMil (peak of a critically damped spring = v0 / (e * omega)).
  const kick = def.recoilMil * MIL * C.recoilStance[p.stance] * def.recoilStance[p.stance] * Math.E * Math.sqrt(k);
  aim.recoilV[1] = aim.recoilV[1]! + kick;
  aim.recoilV[0] = aim.recoilV[0]! + kick * (def.recoilSideMil / def.recoilMil) * gauss(rng) * 0.6;
}
