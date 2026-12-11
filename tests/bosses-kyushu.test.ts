// B7: the bosses of Kyushu (博多の大山笠・有明の大ムツゴロウ・龍踊りの大龍・湯けむりの大猿・西都原の大埴輪・
// 桜島の溶岩巨人; Kumamoto's bear and Okinawa's pair are B1's). The same checks as B6's (tests/bosses-
// chugoku.test.ts): each in its capital on the real map lies away from shrines and temples (and keeps
// the great ones — Kushida, Suwa, Sōfuku-ji, Miyazaki Jingū, Terukuni… — out of its territory;
// Nagasaki's keeps the Peace Park and the hypocentre far outside), wakes, fights with its own
// attacks, changes phase at half health and falls; the hit points at pose 1 are where the shape's
// bones carry them. And where each weak point can be hit from: the float's knot only from behind, the
// mudskipper's eyes only while it is sunk, the dragon's lamps one after another down its body (the new
// `hpBelow`), the monkey's face only sat up, the clay figure's ember only through the holes in its
// face, the crater only while the giant bends its head.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { BossBody } from '../src/core/types.ts';
import { BOSS, BOSS_BY_PREF, BOSSES } from '../src/data/bosses/index.ts';
import { JAODORI_JEWEL, JAODORI_LAMPS } from '../src/data/bosses/jaodori.ts';
import { POI } from '../src/gen/real/format.ts';
import { glareAt } from '../src/render/tactical/bosses/glare.ts';
import { SHAPES } from '../src/render/tactical/bosses/index.ts';
import { RigBuilder } from '../src/render/tactical/bosses/rig.ts';
import { areaOf, mapOf } from '../src/sim/tactical/area.ts';
import { bodyDefOf, bossAwake, damageBoss, hitBosses, partOpen, partWorld } from '../src/sim/tactical/boss.ts';
import { heightAt, sightBlocked, supportAt, type Vec3 } from '../src/sim/tactical/collision.ts';
import { emptyInputFrame } from '../src/core/types.ts';
import type { GameEvent } from '../src/core/events.ts';
import { DT, fight, grid, type Fight } from './bossFight.ts';

const B7 = ['yamakasa', 'mutsugoro', 'jaodori', 'saru', 'haniwa', 'yogan'] as const;
const PREFS = [40, 41, 42, 44, 45, 46];

const ctxOf = (f: Fight) => ({ dt: 0, input: emptyInputFrame(), emit: (e: GameEvent) => f.sim.events.emit(e), prevEvents: [], grid, warn: () => {} });

/** A point on open ground `d` m from the den with a clear view of it (tests/bosses-chugoku.test.ts). */
function ground(f: Fight, d: number): [number, number] {
  const map = mapOf(f.state)!;
  const [ax, az] = f.at(d);
  const a0 = Math.atan2(az - f.den[1], ax - f.den[0]);
  const den: Vec3 = [f.den[0], heightAt(map, f.den[0], f.den[1]) + 3, f.den[1]];
  for (let k = 0; k < 72; k++) {
    const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 36);
    for (const dd of [d, d - 4, d + 4]) {
      const x = f.den[0] + Math.cos(a) * dd;
      const z = f.den[1] + Math.sin(a) * dd;
      if (x < 8 || z < 8 || x > map.size - 8 || z > map.size - 8) continue;
      const ti = Math.floor(z / map.tile) * map.tiles + Math.floor(x / map.tile);
      if (!map.walk[ti] || supportAt(map, x, z, Infinity) - heightAt(map, x, z) > 0.5) continue;
      const h = heightAt(map, x, z);
      const clear = [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].every(([ox, oz]) => !sightBlocked(map, [x + ox!, h + 1.2, z + oz!], den) && !sightBlocked(map, [x + ox!, h + 1.6, z + oz!], den));
      if (clear) return [x, z];
    }
  }
  return [ax, az];
}

/**
 * What a round from `dist` m off, `side` radians round from straight in front of the body (+ to its
 * right), 1.6 m above the ground, hits when aimed at `aim` (a world point; default the part's middle).
 * The body is turned and posed in place; nothing else moves (tests/bosses-chugoku.test.ts).
 */
function shoot(f: Fight, b: BossBody, partId: string, pose: number, dist: number, side = 0, aim?: (at: Vec3) => Vec3): { id: string | undefined; eye: Vec3; dir: Vec3; at: Vec3 } {
  const area = areaOf(f.state)!;
  const toward = 0.3;
  const ex = b.pos[0] + dist * Math.cos(toward);
  const ez = b.pos[2] + dist * Math.sin(toward);
  b.yaw = Math.atan2(-(ex - b.pos[0]), -(ez - b.pos[2])) + side;
  b.pose = pose;
  b.state = 'move';
  b.flinch = 0;
  const eye: Vec3 = [ex, heightAt(area.map, ex, ez) + 1.6, ez];
  const mid = partWorld(b, partId)!;
  const at = aim ? aim(mid) : mid;
  const dx = at[0] - eye[0];
  const dy = at[1] - eye[1];
  const dz = at[2] - eye[2];
  const len = Math.hypot(dx, dy, dz);
  const dir: Vec3 = [dx / len, dy / len, dz / len];
  return { id: hitBosses(f.state.tactical!, eye, dir, len + 5)?.part.id, eye, dir, at };
}

/** A fight woken from 40 m, the body standing where it lay. */
function awake(id: string): { f: Fight; b: BossBody } {
  const f = fight(id);
  const [ix, iz] = f.at(40);
  f.stand(ix, iz, 0.5);
  return { f, b: f.bodies()[0]! };
}

describe('B7: the bosses of Kyushu', () => {
  it('are the bosses of prefectures 40..46 (Kumamoto is B1\'s), near the stand-in boss of the balance bot', () => {
    expect(PREFS.map((p) => BOSS_BY_PREF[p])).toEqual([...B7]);
    expect(BOSS_BY_PREF[43]).toBe('kuma');
    expect(BOSS_BY_PREF[47]).toBe('shisa');
    // Every prefecture has its boss now.
    for (let p = 1; p <= 47; p++) expect(BOSS_BY_PREF[p], `prefecture ${p}`).toBeDefined();
    for (const id of B7) {
      const def = BOSSES[id]!;
      const hp = def.bodies.reduce((s, b) => s + b.hp, 0);
      expect(hp, id).toBeGreaterThanOrEqual(3000);
      expect(hp, id).toBeLessThanOrEqual(3700);
      for (const bd of def.bodies) {
        for (const w of bd.parts.filter((p) => p.weak)) {
          expect(w.mul, `${id} ${w.id}`).toBeGreaterThanOrEqual(4);
          expect(w.mul, `${id} ${w.id}`).toBeLessThanOrEqual(6);
        }
        for (const a of bd.attacks) {
          expect(a.windup, `${id} ${a.id}`).toBeGreaterThanOrEqual(a.kind === 'melee' ? 0.6 : 0.8);
          if (a.kind === 'shot' || a.kind === 'grab' || a.kind === 'charge') expect(a.range[1], `${id} ${a.id}`).toBeLessThan(200);
        }
      }
    }
  });

  for (const id of B7) {
    it(`${id}: its den is open ground with no shrine or temple near; it wakes, changes phase and falls`, () => {
      const def = BOSSES[id]!;
      const f = fight(id);
      const map = mapOf(f.state)!;
      const p = f.state.player.pos;
      expect(Math.hypot(p[0] - f.den[0], p[2] - f.den[1])).toBeGreaterThan(f.R);
      const n = map.tiles;
      expect(map.walk[Math.floor(f.den[1] / map.tile) * n + Math.floor(f.den[0] / map.tile)]).toBe(1);
      expect(map.buildings.some((b) => f.den[0] > b.x0 - 8 && f.den[0] < b.x1 + 8 && f.den[1] > b.z0 - 8 && f.den[1] < b.z1 + 8), `${id}: den by a building`).toBe(false);
      let roofed = 0;
      for (let dz = -14; dz <= 14; dz += 2) for (let dx = -14; dx <= 14; dx += 2) if (supportAt(map, f.den[0] + dx, f.den[1] + dz, Infinity) - heightAt(map, f.den[0] + dx, f.den[1] + dz) > 1.5) roofed++;
      expect(roofed, `${id}: solids over the den`).toBeLessThanOrEqual(15);
      const h0 = heightAt(map, f.den[0], f.den[1]);
      let relief = 0;
      for (let a = 0; a < 16; a++) for (const r of [10, 25]) relief = Math.max(relief, Math.abs(heightAt(map, f.den[0] + Math.cos(a) * r, f.den[1] + Math.sin(a) * r) - h0));
      expect(relief, `${id}: the ground round the den`).toBeLessThan(6);
      let trees = 0;
      for (let i = 0; i < map.trees.n; i++) if (Math.hypot(map.trees.x[i]! - f.den[0], map.trees.z[i]! - f.den[1]) < 30) trees++;
      expect(trees, `${id}: trees by the den`).toBeLessThanOrEqual(5);
      for (const poi of map.pois ?? []) {
        if (poi.kind === POI.shrine || poi.kind === POI.temple) expect(Math.hypot(poi.x - f.den[0], poi.z - f.den[1]), `${id}: ${poi.name}`).toBeGreaterThan(80);
      }
      let inside = 0;
      for (let k = 0; k < 36; k++) {
        const x = f.den[0] + Math.cos((k / 36) * Math.PI * 2) * def.radius * 0.7;
        const z = f.den[1] + Math.sin((k / 36) * Math.PI * 2) * def.radius * 0.7;
        if (x >= 0 && z >= 0 && x <= map.size && z <= map.size) inside++;
      }
      expect(inside, id).toBeGreaterThanOrEqual(20);

      const [ix, iz] = f.at(40);
      f.stand(ix, iz, 0.5);
      expect(bossAwake(f.state.tactical)).toBe(true);
      expect(f.events.filter((e) => e.type === 'bossWoke')).toEqual([{ type: 'bossWoke', boss: id }]);
      f.hurt(0.55);
      expect(f.bodies().every((b) => b.phase === 1)).toBe(true);
      f.stand(ix, iz, 30);
      for (const b of f.bodies()) {
        expect(Number.isFinite(b.pos[0]) && Number.isFinite(b.pos[2])).toBe(true);
        expect(Math.hypot(b.pos[0] - f.den[0], b.pos[2] - f.den[1])).toBeLessThanOrEqual(def.radius);
      }
      f.hurt(1.01);
      expect(f.state.bosses!.beaten[String(def.pref)]).toBe(f.state.time.day);
    });
  }

  it('each fights with its own attacks: close in, at middle range and from afar', () => {
    const want: Record<string, Record<number, string[]>> = {
      yamakasa: { 6: ['bobana'], 40: ['oiyama'], 120: ['mizu', 'oiyama'] },
      mutsugoro: { 6: ['bite', 'flop'], 40: ['glide'], 120: ['spit'] },
      jaodori: { 6: ['snap', 'sweep'], 40: ['chase'], 120: ['fireball'] },
      saru: { 6: ['swipe'], 40: ['leap'], 120: ['stones'] },
      haniwa: { 6: ['sword'], 40: ['hop'], 120: ['sparks'] },
      yogan: { 6: ['fists'], 40: ['bomb'], 120: ['ash'] },
    };
    for (const id of B7) {
      for (const d of [6, 40, 120]) {
        const f = fight(id);
        const [x, z] = ground(f, d);
        f.stand(x, z, 0.5);
        const seen = new Set<string>();
        f.stand(x, z, 25, () => {
          for (const b of f.bodies()) if (b.attack >= 0) seen.add(bodyDefOf(b).attacks[b.attack]!.id);
        });
        for (const a of want[id]![d]!) expect(seen.has(a), `${id} at ${d} m: ${a} (seen ${[...seen].join(' ')})`).toBe(true);
      }
    }
  });

  it('its weak point, from where it can be hit, with its multiplier, staggers it', () => {
    // Where each weak point is open to a round from 60 m: at which pose, from which side (0 in front, π behind).
    const open: Record<string, { part: string; at: [number, number, boolean][]; hp?: number }> = {
      yamakasa: { part: 'knot', at: [[0, 0, false], [0, Math.PI, true], [1, Math.PI, true]] },
      mutsugoro: { part: 'eyeL', at: [[0, 0, false], [1, 0, true]] },
      jaodori: { part: 'lamp4', at: [[0, 0, true], [1, 0, true]] },
      saru: { part: 'face', at: [[0, 0, false], [1, 0, true]] },
      haniwa: { part: 'ember', at: [[0, 0, true], [1, 0, true]] },
      yogan: { part: 'crater', at: [[0, 0, false], [1, 0, true]] },
    };
    for (const id of B7) {
      const { f, b } = awake(id);
      const area = areaOf(f.state)!;
      const w = bodyDefOf(b).parts.find((p) => p.id === open[id]!.part)!;
      expect(w.weak, id).toBe(true);
      for (const [pose, side, hits] of open[id]!.at) {
        const s = shoot(f, b, w.id, pose, 60, side);
        if (!hits) {
          expect(s.id, `${id}: ${w.id} at pose ${pose}, side ${side}`).not.toBe(w.id);
          continue;
        }
        expect(s.id, `${id}: ${w.id} at pose ${pose}, side ${side}`).toBe(w.id);
        const hp = b.hp;
        b.weakT = BOSS.weakEvery;
        damageBoss(f.state, area, ctxOf(f), { body: b, part: w, t: 0 }, 1, s.at, s.dir);
        expect(hp - b.hp, `${id}: ${w.id}`).toBe(Math.round(BOSS.hitBase * w.mul));
        expect(b.flinch).toBeGreaterThan(0);
        b.hp = b.maxHp;
      }
    }
  });

  it('yamakasa: the knot is covered from in front and from the sides; a rush that misses leaves its back to its prey', () => {
    const { f, b } = awake('yamakasa');
    for (const side of [0, 0.6, -0.6, Math.PI / 2, -Math.PI / 2]) expect(shoot(f, b, 'knot', 0, 60, side).id, `side ${side}`).not.toBe('knot');
    expect(shoot(f, b, 'knot', 0, 60, Math.PI * 0.8).id).toBe('knot');
    // The dawn race: long, straight; it turns slowly after it.
    const bd = bodyDefOf(b);
    const rush = bd.attacks.find((a) => a.id === 'oiyama')!;
    expect(rush.speed! * rush.active).toBeGreaterThan(45);
    expect(rush.recover).toBeGreaterThanOrEqual(2);
    expect(bd.turn).toBeLessThan(1);
    // Charged at from 30 m by a player who steps 8 m aside as the rush begins: it runs on past and
    // stops with its back to them.
    let at = ground(f, 30);
    f.stand(at[0], at[1], 1);
    let seen = false;
    let back = false;
    for (let i = 0; i < Math.round(40 / DT) && !back; i++) {
      f.stand(at[0], at[1], DT);
      const rushing = b.attack >= 0 && bd.attacks[b.attack]!.id === 'oiyama';
      if (rushing && b.state === 'active' && !seen) {
        seen = true;
        at = [at[0] - b.aim[1] * 8, at[1] + b.aim[0] * 8];
      }
      if (seen && rushing && b.state === 'recover') {
        const p = f.state.player.pos;
        let off = Math.abs(Math.atan2(-(p[0] - b.pos[0]), -(p[2] - b.pos[2])) - b.yaw);
        while (off > Math.PI) off = Math.abs(off - 2 * Math.PI);
        if (off > 2) back = true;
      }
    }
    expect(seen, 'it rushed').toBe(true);
    expect(back, 'its back to its prey after the rush').toBe(true);
  });

  it('mutsugoro: sunk, nothing but its eyes and the end of its snout stands above the ground', () => {
    const { f, b } = awake('mutsugoro');
    const bd = bodyDefOf(b);
    const map = mapOf(f.state)!;
    b.pose = 1;
    const g = heightAt(map, b.pos[0], b.pos[2]);
    for (const part of bd.parts) {
      const top = Math.max(...[part.a1 ?? part.a, part.b1 ?? part.b].filter((v) => v).map((v) => v![1])) + part.r;
      if (part.id.startsWith('eye') || part.id === 'snout') expect(top, part.id).toBeGreaterThan(0.5);
      else expect(top, part.id).toBeLessThan(0.1);
    }
    expect(g).toBeDefined();
    // Every attack that sinks it keeps its eyes up; the glide is the long one.
    for (const a of bd.attacks.filter((x) => x.pose === 1)) expect(['glide', 'spit']).toContain(a.id);
  });

  it('jaodori: one lamp burns at a time, from the tail to the head, and the jewel last', () => {
    const { f, b } = awake('jaodori');
    const bd = bodyDefOf(b);
    const lit = (): string[] => bd.parts.filter((p) => p.weak && partOpen(b, p)).map((p) => p.id);
    const order: string[] = [];
    for (const share of [1, 0.9, 0.81, 0.79, 0.7, 0.61, 0.59, 0.45, 0.39, 0.25, 0.19, 0.05]) {
      b.hp = Math.round(b.maxHp * share);
      const now = lit();
      expect(now, `at ${share}`).toHaveLength(1);
      if (order[order.length - 1] !== now[0]) order.push(now[0]!);
    }
    expect(order).toEqual(['lamp4', 'lamp3', 'lamp2', 'lamp1', 'jewel']);
    expect(JAODORI_LAMPS.map((l) => l.above)).toEqual([0.8, 0.6, 0.4, 0.2]);
    expect(JAODORI_JEWEL).toBe(0.2);
    // Each lamp in its turn can be hit from in front, at 60 m and 150 m.
    for (const [share, part] of [[0.9, 'lamp4'], [0.7, 'lamp3'], [0.5, 'lamp2'], [0.3, 'lamp1'], [0.1, 'jewel']] as const) {
      b.hp = Math.round(b.maxHp * share);
      for (const d of [60, 150]) expect(shoot(f, b, part, 0, d).id, `${part} from ${d} m`).toBe(part);
    }
    // The unlit lamps are only the body: a round there does the body's damage.
    b.hp = b.maxHp;
    expect(shoot(f, b, 'lamp1', 0, 60).id).not.toBe('lamp1');
  });

  it('saru: the steam blinds whoever is within 30 m (the view only) while its face is bare to whoever stands further off', () => {
    const { f, b } = awake('saru');
    const bd = bodyDefOf(b);
    const i = bd.attacks.findIndex((a) => a.id === 'steam');
    const steam = bd.attacks[i]!;
    expect(steam.damage).toBe(0);
    expect(steam.pose).toBe(1);
    expect(SHAPES.saru!.glare).toBe('steam');
    b.attack = i;
    b.state = 'active';
    b.t = steam.active * 0.3;
    b.pose = 1;
    const map = mapOf(f.state)!;
    const eyeAt = (d: number): Vec3 => {
      const x = b.pos[0] - Math.sin(b.yaw) * d;
      const z = b.pos[2] - Math.cos(b.yaw) * d;
      return [x, heightAt(map, x, z) + 1.6, z];
    };
    f.state.mode = 'tactical';
    const anims = { saru: 'steam' };
    const near = glareAt(f.state, eyeAt(12), anims);
    const far = glareAt(f.state, eyeAt(45), anims);
    // (Near: unless a wall stands between — the den is open ground.)
    expect(near).toBeGreaterThan(0.5);
    expect(far).toBe(0);
    expect(steam.range[1]).toBeGreaterThan(steam.reach! + 20);
    // The stones are thrown sat up too: the face bare from afar.
    expect(bd.attacks.find((a) => a.id === 'stones')!.pose).toBe(1);
  });

  it('haniwa: the ember is seen only through the holes of its face — from the side, the clay', () => {
    const { f, b } = awake('haniwa');
    for (const d of [30, 60, 150]) expect(shoot(f, b, 'ember', 0, d).id, `front ${d} m`).toBe('ember');
    for (const side of [0.9, -0.9, Math.PI / 2, Math.PI]) expect(shoot(f, b, 'ember', 0, 60, side).id, `side ${side}`).not.toBe('ember');
    // Aimed half a metre to the side of the holes: clay.
    expect(shoot(f, b, 'ember', 0, 60, 0, (at) => [at[0] + Math.cos(b.yaw) * 0.6, at[1], at[2] - Math.sin(b.yaw) * 0.6]).id).toMatch(/^cheek/);
  });

  it('yogan: the crater opens to the front only when it bends its head — the long rain of ash is the time to shoot', () => {
    const { f, b } = awake('yogan');
    const ash = bodyDefOf(b).attacks.find((a) => a.id === 'ash')!;
    expect(ash.pose).toBe(1);
    expect(ash.windup).toBeGreaterThanOrEqual(1.8);
    expect(ash.range[1]).toBeGreaterThan(150);
    expect(shoot(f, b, 'crater', 1, 150).id).toBe('crater');
  });

  it('the hit points at pose 1 are where the shape carries them (data and bones turn together)', () => {
    const lit = new THREE.MeshBasicMaterial();
    const glow = new THREE.MeshBasicMaterial();
    const m = new THREE.Matrix4();
    const v = new THREE.Vector3();
    for (const id of B7) {
      for (const bd of BOSSES[id]!.bodies) {
        const shape = SHAPES[bd.shape]!;
        const r = new RigBuilder();
        shape.build(r);
        const rig = r.build(lit, glow);
        const body = { pose: 1, gait: 0, speed: 0, state: 'move', t: 0, attack: -1, flinch: 0, body: 0 } as unknown as BossBody;
        shape.pose(rig, { body, time: 0, anim: '', phase: 'idle', k: 0 });
        rig.mesh.updateMatrixWorld(true);
        const sk = rig.mesh.skeleton;
        for (const part of bd.parts) {
          for (const [p0, p1] of [[part.a, part.a1], [part.b, part.b1]] as const) {
            if (!p0 || !p1) continue;
            let best = Infinity;
            for (let i = 0; i < sk.bones.length; i++) {
              m.multiplyMatrices(sk.bones[i]!.matrixWorld, sk.boneInverses[i]!);
              v.set(p0[0], p0[1], p0[2]).applyMatrix4(m);
              best = Math.min(best, v.distanceTo(new THREE.Vector3(p1[0], p1[1], p1[2])));
            }
            expect(best, `${id} ${bd.shape} ${part.id}`).toBeLessThan(0.3);
          }
        }
      }
    }
  });

  it('the great temples and shrines stay outside every territory; Nagasaki\'s keeps the Peace Park and the hypocentre far outside', () => {
    const great: Record<string, string[]> = {
      yamakasa: ['櫛田神社', '住吉神社', '警固神社'],
      mutsugoro: ['佐嘉神社', '与賀神社', '高伝寺'],
      jaodori: ['諏訪神社', '崇福寺', '興福寺'],
      saru: ['護国神社'],
      haniwa: ['宮崎神宮', '江田神社'],
      yogan: ['照国神社', '東本願寺', '南洲神社'],
    };
    for (const id of B7) {
      const f = fight(id);
      const map = mapOf(f.state)!;
      for (const name of great[id]!) {
        const poi = (map.pois ?? []).find((p) => p.name === name);
        expect(poi, `${id}: ${name} is in the area`).toBeDefined();
        expect(Math.hypot(poi!.x - f.den[0], poi!.z - f.den[1]), `${id}: ${name}`).toBeGreaterThan(BOSSES[id]!.radius);
      }
      if (id !== 'jaodori') continue;
      const R = BOSSES.jaodori!.radius;
      const park = (map.pois ?? []).find((p) => p.name === '平和公園')!;
      expect(park, 'the Peace Park is in the area').toBeDefined();
      expect(Math.hypot(park.x - f.den[0], park.z - f.den[1]), 'the Peace Park').toBeGreaterThan(R + 100);
      // The hypocentre, the bomb museum and Urakami cathedral are not in the area's data: their places
      // from the Ōura church's lot (32.7342 N, 129.8702 E) at a tenth of the real distance.
      const oura = map.placements.find((p) => p.def === 'landmark.oura_cathedral')!;
      const ox = (oura.x0 + oura.x1) / 2;
      const oz = (oura.z0 + oura.z1) / 2;
      const at = (lat: number, lon: number): [number, number] => [ox + (lon - 129.8702) * 111_320 * Math.cos((32.75 * Math.PI) / 180) * 0.1, oz - (lat - 32.7342) * 110_950 * 0.1];
      for (const [name, lat, lon] of [['hypocentre', 32.7738, 129.8634], ['museum', 32.7726, 129.865], ['Urakami', 32.7768, 129.8686]] as const) {
        const [x, z] = at(lat, lon);
        expect(Math.hypot(x - f.den[0], z - f.den[1]), name).toBeGreaterThan(R + 100);
      }
    }
  });

  it('kept light: Fukuoka\'s float under 2,000 triangles, every other under 3,500', () => {
    for (const id of B7) {
      const r = new RigBuilder();
      SHAPES[BOSSES[id]!.bodies[0]!.shape]!.build(r);
      const rig = r.build(new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial());
      const tris = rig.mesh.geometry.getAttribute('position').count / 3;
      expect(tris, id).toBeLessThanOrEqual(id === 'yamakasa' ? 2000 : 3500);
    }
  });
});

