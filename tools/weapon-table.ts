// `npm run weapons:table` — W1: the weapons side by side on the real simulation's firing range.
//
// For every weapon, stance and distance a hand (aiming error, seconds on target, breath held for the
// last 1.5 s) puts the sight on a standing walker's head and fires; the table gives the share of
// shots that hit the body at all and the share that hit the head. Then, per weapon: how long the
// view takes to settle after a shot (recoil return, standing and prone), the flight time, and the
// expected time to kill a walker at the weapon's working distance and a brute at 50 m.
//
//   node tools/weapon-table.ts [trials=40]
//
// The numbers it reads are all in src/data/weapons.ts; tune there and run this again.

import type { GameEvent } from '../src/core/events.ts';
import { createInitialState, emptyInputFrame, type GameState, type InputFrame, type Stance } from '../src/core/types.ts';
import { BALANCE } from '../src/data/balance.ts';
import { LOADOUT, WEAPON_ORDER, WEAPONS } from '../src/data/weapons.ts';
import { ZOMBIES } from '../src/data/zombies.ts';
import { createSim } from '../src/sim/index.ts';
import { areaOf } from '../src/sim/tactical/area.ts';
import { timeTo } from '../src/sim/tactical/ballistics.ts';
import { freshItem } from '../src/sim/tactical/loadout.ts';
import { RANGE_SPOTS } from '../src/sim/tactical/range.ts';
import { weaponOf } from '../src/sim/tactical/weapon.ts';
import { addZombie } from '../src/sim/tactical/zombies.ts';

const DT = BALANCE.time.fixedStep;
const MIL = 0.001;
const TRIALS = Number(process.argv[2] ?? 40);
const ONLY = process.argv[3];
const DISTANCES = [15, 30, 60, 100, 200, 300, 450];
const STANCES: Stance[] = ['stand', 'crouch', 'prone'];
/**
 * The average hand of tests/balance/playthrough.ts: 0.7 mil (1 sigma) through an 8x scope. More
 * magnification lets the reticle be put down more finely (error ∝ 1 / sqrt(zoom)); open sights are coarse.
 */
const HAND = { aimSeconds: 2.5, errorMil: Number(process.env.HAND_MIL ?? 0.7), breath: 1.5 };
/** Where each weapon works (the walker column of the second table). */
const WORK: Record<string, number> = { rifle: 200, sniper: 300, marksman: 100, antimat: 300, carbine: 60, shotgun: 15, pistol: 15, bow: 30 };

let seed = 12345;
function rnd(): number {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}
function gaussian(): number {
  return Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
}

const input = (over: Partial<InputFrame> = {}): InputFrame => ({ ...emptyInputFrame(), ...over });

function rig(): { state: GameState; tick(f: InputFrame): void; events: GameEvent[] } {
  const state = createInitialState(7, 1);
  state.flags.range = true;
  const sim = createSim({ grid: null });
  const events: GameEvent[] = [];
  sim.events.onAny((e) => events.push(e));
  sim.tick(state, DT, input());
  state.tactical!.rangeT = RANGE_SPOTS.map(() => -1e9); // no dummies respawn
  return { state, events, tick: (f) => sim.tick(state, DT, f) };
}

function hold(state: GameState, id: string): void {
  const p = state.player;
  const slot = WEAPONS[id]!.slot === 'side' ? LOADOUT.sideSlot : 0;
  p.loadout.slots = [null, null, null];
  p.loadout.slots[slot] = freshItem(id);
  p.loadout.active = slot;
  p.loadout.switchT = 0;
  p.loadout.next = null;
  p.loadout.arrows = 999;
  const def = WEAPONS[id]!;
  p.weapon = { id, mag: def.magSize, zeroIdx: 0, zoom: def.zoomMax, boltT: 0, reloadT: 0 };
  p.inv.ammo = 999;
}

interface Cell { body: number; head: number }

function measure(id: string, stance: Stance, d: number): Cell {
  const r = rig();
  const { state } = r;
  const area = areaOf(state)!;
  hold(state, id);
  const def = weaponOf(state, id);
  const p = state.player;
  // Zero: the setting nearest the distance.
  let best = 0;
  def.zeroes.forEach((z, i) => { if (Math.abs(z - d) < Math.abs(def.zeroes[best]! - d)) best = i; });
  p.weapon.zeroIdx = best;
  r.tick(input({ stance }));
  for (let i = 0; i < 90; i++) r.tick(input());
  const errorMil = HAND.errorMil * Math.sqrt(8 / def.zoomMax);
  let body = 0;
  let head = 0;
  for (let t = 0; t < TRIALS; t++) {
    state.tactical!.zombies.length = 0;
    area.dynamic.clear();
    state.tactical!.bullets.length = 0;
    const [px, , pz] = p.pos;
    const z = addZombie(state, area, 'walker', px, pz - d, 0)!;
    z.dummy = 1;
    z.hp = 1e12;
    p.weapon.mag = def.magSize;
    p.weapon.boltT = 0;
    p.weapon.reloadT = 0;
    p.aim.breathLock = 0;
    p.breath = BALANCE.player.breath;
    p.stamina = BALANCE.player.stamina;
    const headY = z.pos[1] + ZOMBIES.walker.height - ZOMBIES.walker.headR;
    const eyeY = p.pos[1] + p.eye;
    // The aim point is the head; the zero takes care of the drop, the hand adds its error.
    const ex = gaussian() * errorMil * MIL;
    const ey = gaussian() * errorMil * MIL;
    const steps = Math.round(HAND.aimSeconds / DT);
    for (let i = 0; i < steps; i++) {
      p.yaw = ex;
      p.pitch = Math.atan2(headY - eyeY, d) + ey;
      r.tick(input({ scope: true, holdBreath: i > steps - HAND.breath / DT }));
    }
    r.events.length = 0;
    r.tick(input({ scope: true, fire: true }));
    const fly = timeTo(def, d) + 0.25;
    for (let i = 0; i < fly / DT; i++) r.tick(input({ scope: true }));
    const hits = r.events.filter((e) => e.type === 'bulletHit' && e.zombie !== null);
    if (hits.length > 0) body++;
    if (hits.some((e) => e.type === 'bulletHit' && e.part === 'head')) head++;
    r.tick(input());
  }
  return { body: body / TRIALS, head: head / TRIALS };
}

/** Seconds until the view is back within 0.3 mil of where it was after a shot. */
function recoilReturn(id: string, stance: Stance): number {
  const r = rig();
  const { state } = r;
  hold(state, id);
  state.flags.noSway = true;
  r.tick(input({ stance }));
  for (let i = 0; i < 90; i++) r.tick(input({ scope: true }));
  r.tick(input({ scope: true, fire: true }));
  let t = 0;
  let peak = 0;
  for (let i = 0; i < 600; i++) {
    r.tick(input({ scope: true }));
    t += DT;
    const m = Math.hypot(state.player.aim.recoil[0]!, state.player.aim.recoil[1]!) / MIL;
    peak = Math.max(peak, m);
    if (peak > 0.3 && m < 0.3) return t;
  }
  return t;
}

const pct = (x: number): string => `${Math.round(x * 100)}`;
const lines: string[] = [];
lines.push(`### 命中率（%：体に当たった / 頭に当たった、${TRIALS} 発ずつ、手のぶれ 8 倍で ${HAND.errorMil} mil（倍率の平方根に反比例）、狙い ${HAND.aimSeconds} 秒＋最後 ${HAND.breath} 秒息止め）`);
lines.push('');
lines.push(`| 武器 | 姿勢 | ${DISTANCES.map((d) => `${d} m`).join(' | ')} |`);
lines.push(`|---|---|${DISTANCES.map(() => '---').join('|')}|`);
const hitAt = new Map<string, Cell>();
for (const id of WEAPON_ORDER.filter((x) => !ONLY || x === ONLY)) {
  const def = WEAPONS[id]!;
  for (const stance of STANCES) {
    const cells = DISTANCES.map((d) => {
      if (d > def.maxRange) return '—';
      const c = measure(id, stance, d);
      hitAt.set(`${id}:${stance}:${d}`, c);
      return `${pct(c.body)} / ${pct(c.head)}`;
    });
    lines.push(`| ${id} | ${stance} | ${cells.join(' | ')} |`);
    process.stderr.write(`${id} ${stance}\n`);
  }
}
lines.push('');
lines.push('### 1 丁ごとの性格（しゃがみ。TTK は期待値: (必要な命中 ÷ 命中率 − 1) × 1 発の間隔 ＋ 弾の飛行時間）');
lines.push('');
lines.push('| 武器 | 1 発の間隔 s | 反動の戻り 立ち / 伏せ s | 飛行時間 100 / 300 m s | 歩く者 @ 働く距離 | 肥大型 @ 50 m か働く距離（頭） | 弾 / 発 | 銃声 m | 持ち替え s |');
lines.push('|---|---|---|---|---|---|---|---|---|');
for (const id of WEAPON_ORDER) {
  const state = createInitialState(1, 1);
  const def = weaponOf(state, id);
  const rs = recoilReturn(id, 'stand');
  const rp = recoilReturn(id, 'prone');
  const cycle = Math.max(def.boltTime, rs);
  const near = (d: number): number => DISTANCES.reduce((a, b) => (Math.abs(b - d) < Math.abs(a - d) ? b : a));
  const w = WORK[id]!;
  const cw = hitAt.get(`${id}:crouch:${near(w)}`);
  // Walker: one head hit, or enough body hits (pellets all land together).
  const pellets = def.pellets ?? 1;
  const torso = ZOMBIES.walker.torso * def.damageMul * def.torsoMul * (pellets > 1 ? pellets * 0.6 : 1);
  const bodyHits = Math.ceil(ZOMBIES.walker.hp / torso);
  const ttkWalker = cw && cw.body > 0 ? (Math.min(1 / Math.max(cw.head, 1e-3), bodyHits / cw.body) - 1) * cycle + timeTo(def, w) : Infinity;
  const bd = Math.min(50, w);
  const c50 = hitAt.get(`${id}:crouch:${near(bd)}`);
  const headHits = Math.ceil(ZOMBIES.brute.hp / (ZOMBIES.brute.head * def.damageMul * (pellets > 1 ? pellets * 0.6 : 1)));
  const ttkBrute = c50 && c50.head > 0 ? (headHits / c50.head - 1) * cycle + timeTo(def, bd) : Infinity;
  const fmt = (x: number): string => (Number.isFinite(x) ? x.toFixed(1) : '—');
  lines.push(`| ${id} | ${def.boltTime.toFixed(2)} | ${rs.toFixed(2)} / ${rp.toFixed(2)} | ${def.maxRange >= 100 ? timeTo(def, 100).toFixed(2) : '—'} / ${def.maxRange >= 300 ? timeTo(def, 300).toFixed(2) : '—'} | ${fmt(ttkWalker)} s @ ${w} m | ${fmt(ttkBrute)} s @ ${bd} m（${headHits} 発） | ${def.ammoPerShot} | ${def.noise} | ${(LOADOUT.holster + def.drawTime).toFixed(2)} |`);
}
console.log(lines.join('\n'));
