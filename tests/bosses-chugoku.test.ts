// B6: the bosses of Chugoku and Shikoku (因幡の大蟹・八岐の大蛇・吉備の大鬼・牡蠣殻の巨人・毒霧の大河豚・
// 阿波の大踊り・伊予の大蜜柑樹・土佐の大闘犬). The same checks as B5's (tests/bosses-kinki.test.ts): each in its
// capital on the real map lies away from shrines and temples (and keeps the great ones — Rurikō-ji,
// Ishite-ji, Chikurin-ji… — out of its territory; Hiroshima's keeps the Atomic Bomb Dome and the Peace
// Memorial Park far outside), wakes, fights with its own attacks, changes phase at half health and
// falls; the hit points at pose 1 are where the shape's bones carry them. And what is new in B6: where
// each weak point can be hit from (the crab's eyes only while it does NOT strike, the serpent's belly
// behind a fence of necks that are cut one by one, the ogre's heart behind a stone shield, the
// dancer's face under her hat), and the parts that fall away below a share of the health (`hpAbove`).

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { BossBody } from '../src/core/types.ts';
import { BOSS, BOSS_BY_PREF, BOSSES } from '../src/data/bosses/index.ts';
import { KAKI_CRUST } from '../src/data/bosses/kaki.ts';
import { OROCHI_CUT } from '../src/data/bosses/orochi.ts';
import { POI } from '../src/gen/real/format.ts';
import { SHAPES } from '../src/render/tactical/bosses/index.ts';
import { RigBuilder } from '../src/render/tactical/bosses/rig.ts';
import { areaOf, mapOf } from '../src/sim/tactical/area.ts';
import { bodyDefOf, bossAwake, damageBoss, hitBosses, partOpen, partWorld } from '../src/sim/tactical/boss.ts';
import { heightAt, sightBlocked, supportAt, type Vec3 } from '../src/sim/tactical/collision.ts';
import { emptyInputFrame } from '../src/core/types.ts';
import type { GameEvent } from '../src/core/events.ts';
import { fight, grid, type Fight } from './bossFight.ts';

const B6 = ['kani', 'orochi', 'oni', 'kaki', 'fugu', 'odori', 'mikan', 'tosa'] as const;
const PREFS = [31, 32, 33, 34, 35, 36, 38, 39];

const ctxOf = (f: Fight) => ({ dt: 0, input: emptyInputFrame(), emit: (e: GameEvent) => f.sim.events.emit(e), prevEvents: [], grid, warn: () => {} });

/** A point on open ground `d` m from the den with a clear view of it (tests/bosses-kinki.test.ts). */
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
 * The body is turned and posed in place; nothing else moves.
 */
function shoot(f: Fight, b: BossBody, partId: string, pose: number, dist: number, side = 0, aim?: (at: Vec3) => Vec3): { id: string | undefined; eye: Vec3; dir: Vec3; at: Vec3 } {
  const area = areaOf(f.state)!;
  const toward = 0.3;
  const ex = b.pos[0] + dist * Math.cos(toward);
  const ez = b.pos[2] + dist * Math.sin(toward);
  // Face the shooter, then turn so the shooter stands `side` round to the body's right.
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

describe('B6: the bosses of Chugoku and Shikoku', () => {
  it('are the bosses of prefectures 31..39 (Kagawa is B1\'s), near the stand-in boss of the balance bot', () => {
    expect(PREFS.map((p) => BOSS_BY_PREF[p])).toEqual([...B6]);
    expect(BOSS_BY_PREF[37]).toBe('udon');
    for (const id of B6) {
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

  for (const id of B6) {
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
      kani: { 6: ['snap', 'sweep'], 40: ['froth', 'scuttle'], 120: ['froth'] },
      orochi: { 6: ['bites'], 40: ['rush'], 120: ['venom', 'rush'] },
      oni: { 6: ['smash'], 40: ['boulder', 'bash'], 120: ['boulder'] },
      kaki: { 6: ['rope', 'pound'], 40: ['shards'], 120: ['shards'] },
      fugu: { 6: ['bite', 'fog'], 40: ['spines', 'dart'], 120: ['spines'] },
      odori: { 6: ['hands', 'stamp'], 40: ['lanterns'], 120: ['lanterns'] },
      mikan: { 6: ['branch'], 40: ['volley'], 120: ['volley'] },
      tosa: { 6: ['bite', 'pin'], 40: ['lunge'], 120: ['shiko'] },
    };
    for (const id of B6) {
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
    // Where each weak point is open to a round from 60 m in front: at which pose (and, for the ogre and
    // the dancer, from where else).
    const open: Record<string, { part: string; front: [number, boolean][] }> = {
      kani: { part: 'eyeL', front: [[0, true], [1, false]] },
      orochi: { part: 'belly', front: [[0, false], [1, true]] },
      oni: { part: 'heart', front: [[0, false], [1, true]] },
      kaki: { part: 'pearl', front: [[0, false], [1, true]] },
      fugu: { part: 'belly', front: [[0, false], [1, true]] },
      odori: { part: 'face', front: [[0, false], [1, true]] },
      mikan: { part: 'heart', front: [[0, false], [1, true]] },
      tosa: { part: 'throat', front: [[0, false], [1, true]] },
    };
    for (const id of B6) {
      const { f, b } = awake(id);
      const area = areaOf(f.state)!;
      const w = bodyDefOf(b).parts.find((p) => p.id === open[id]!.part)!;
      expect(w.weak, id).toBe(true);
      for (const [pose, hits] of open[id]!.front) {
        const s = shoot(f, b, w.id, pose, 60);
        if (!hits) {
          expect(s.id, `${id}: ${w.id} at pose ${pose}`).not.toBe(w.id);
          continue;
        }
        expect(s.id, `${id}: ${w.id} at pose ${pose}`).toBe(w.id);
        const hp = b.hp;
        b.weakT = BOSS.weakEvery;
        damageBoss(f.state, area, ctxOf(f), { body: b, part: w, t: 0 }, 1, s.at, s.dir);
        expect(hp - b.hp, `${id}: ${w.id}`).toBe(Math.round(BOSS.hitBase * w.mul));
        expect(b.flinch).toBeGreaterThan(0);
        b.hp = b.maxHp;
      }
    }
  });

  it('kani: its eyes stand up while it walks, spits and scuttles, and fold into the carapace when it strikes', () => {
    const { f, b } = awake('kani');
    const bd = bodyDefOf(b);
    for (const a of bd.attacks) expect(a.pose ?? 0, a.id).toBe(a.kind === 'melee' || a.kind === 'slam' ? 1 : 0);
    // Folded, the eye is behind the carapace (from the front and from 45° round).
    for (const side of [0, 0.8, -0.8]) expect(shoot(f, b, 'eyeR', 1, 60, side).id, `side ${side}`).not.toMatch(/^eye/);
    expect(shoot(f, b, 'eyeR', 0, 60, 0.6).id).toBe('eyeR');
  });

  it('orochi: a neck and its head are gone every eighth of its health, from the middle out; the fence before the belly opens', () => {
    const { f, b } = awake('orochi');
    const bd = bodyDefOf(b);
    const heads = (): string[] => bd.parts.filter((p) => p.id.startsWith('head') && partOpen(b, p)).map((p) => p.id);
    expect(heads()).toHaveLength(8);
    const order: string[] = [];
    for (let k = 7; k >= 0; k--) {
      b.hp = Math.floor(b.maxHp * (k / 8)) - 1;
      const now = heads();
      expect(now.length, `at ${k}/8`).toBe(Math.max(1, k));
      for (const h of ['head1', 'head2', 'head3', 'head4', 'head5', 'head6', 'head7', 'head8']) if (!now.includes(h) && !order.includes(h)) order.push(h);
    }
    // The middle two first, the far right one never.
    expect(order.slice(0, 2)).toEqual(['head4', 'head5']);
    expect(order).not.toContain('head8');
    expect(OROCHI_CUT[7]).toBe(0);
    // Its necks go with them; at 70 % (the two middle necks gone) the belly is open from the front, necks down.
    b.hp = b.maxHp * 0.7;
    expect(bd.parts.filter((p) => p.id.startsWith('neck') && !partOpen(b, p)).map((p) => p.id)).toEqual(['neck4', 'neck5']);
    expect(shoot(f, b, 'belly', 0, 60).id).toBe('belly');
    b.hp = b.maxHp;
    expect(shoot(f, b, 'belly', 0, 60).id).toMatch(/^(neck|head)/);
  });

  it('oni: the stone covers its heart from the front and its left; from its right, or with the stone swung aside, the heart is open', () => {
    const { f, b } = awake('oni');
    expect(shoot(f, b, 'heart', 0, 60).id).toMatch(/^shield/);
    // The stone is on its left arm (x < 0): some 50° round to its right the heart is open, to its left not.
    expect(shoot(f, b, 'heart', 0, 60, 0.9).id, 'from its right').toBe('heart');
    expect(shoot(f, b, 'heart', 0, 60, -0.9).id, 'from its left').toMatch(/^shield/);
    expect(shoot(f, b, 'heart', 1, 60).id).toBe('heart');
    // The charge keeps the stone before it.
    expect(bodyDefOf(b).attacks.find((a) => a.id === 'bash')!.pose ?? 0).toBe(0);
  });

  it('kaki: the crust turns rounds until it breaks away below 65 % of its health', () => {
    const { f, b } = awake('kaki');
    expect(shoot(f, b, 'crust', 0, 60, Math.PI).id).toBe('crust');
    b.hp = b.maxHp * (KAKI_CRUST - 0.01);
    expect(shoot(f, b, 'crust', 0, 60, Math.PI).id).toBe('hide');
    const bd = bodyDefOf(b);
    expect(bd.parts.find((p) => p.id === 'crust')!.mul).toBeLessThan(bd.parts.find((p) => p.id === 'hide')!.mul);
  });

  it('odori: her face is hidden under the hat from afar, but open to whoever stands close below', () => {
    const { f, b } = awake('odori');
    expect(shoot(f, b, 'face', 0, 60).id).toMatch(/^(brim|hat)$/);
    expect(shoot(f, b, 'face', 0, 30).id).toMatch(/^(brim|hat)$/);
    // From 8 m, aimed at her chin.
    expect(shoot(f, b, 'face', 0, 8, 0, (at) => [at[0], at[1] - 0.25, at[2]]).id).toBe('face');
  });

  it('fugu: it floats; puffed up, the spines turn rounds but the belly bulges out before them', () => {
    const { f, b } = awake('fugu');
    const bd = bodyDefOf(b);
    expect(Math.min(...bd.parts.filter((p) => !p.exposed).map((p) => p.a[1] - p.r))).toBeGreaterThan(1.5);
    expect(shoot(f, b, 'spines', 1, 60, 0, (at) => [at[0], at[1] + 1.5, at[2]]).id).toBe('spines');
    expect(bd.attacks.find((a) => a.id === 'fog')!.windup).toBeGreaterThanOrEqual(1.8);
  });

  it('mikan and tosa: the tree keeps its distance; the dog bares its throat far off too (the ring-entry stamp)', () => {
    expect(BOSSES.mikan!.bodies[0]!.keep).toBeGreaterThan(20);
    const shiko = BOSSES.tosa!.bodies[0]!.attacks.find((a) => a.id === 'shiko')!;
    expect(shiko.pose).toBe(1);
    expect(shiko.range[1]).toBeGreaterThan(150);
  });

  it('the hit points at pose 1 are where the shape carries them (data and bones turn together)', () => {
    const lit = new THREE.MeshBasicMaterial();
    const glow = new THREE.MeshBasicMaterial();
    const m = new THREE.Matrix4();
    const v = new THREE.Vector3();
    for (const id of B6) {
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

  it('the great temples and shrines stay outside every territory; Hiroshima\'s keeps the Dome and the Peace Memorial Park far outside', () => {
    const great: Record<string, string[]> = {
      kani: ['鳥取東照宮', '宇倍神社'],
      orochi: ['月照寺'],
      oni: ['吉備津神社', '吉備津彦神社'],
      kaki: [],
      fugu: ['瑠璃光寺', '山口大神宮'],
      odori: [],
      mikan: ['五十一番石手寺', '伊佐爾波神社', '椿神社', '大宝寺'],
      tosa: ['土佐神社', '三十一番竹林寺', '護国神社', '三十番善楽寺'],
    };
    for (const id of B6) {
      const f = fight(id);
      const map = mapOf(f.state)!;
      for (const name of great[id]!) {
        const poi = (map.pois ?? []).find((p) => p.name === name);
        expect(poi, `${id}: ${name} is in the area`).toBeDefined();
        expect(Math.hypot(poi!.x - f.den[0], poi!.z - f.den[1]), `${id}: ${name}`).toBeGreaterThan(BOSSES[id]!.radius);
      }
      if (id !== 'kaki') continue;
      const dome = map.placements.find((p) => p.def === 'landmark.genbaku_dome')!;
      expect(dome, 'the Dome is in the area').toBeDefined();
      const dx = Math.max(dome.x0 - f.den[0], 0, f.den[0] - dome.x1);
      const dz = Math.max(dome.z0 - f.den[1], 0, f.den[1] - dome.z1);
      expect(Math.hypot(dx, dz), 'the Atomic Bomb Dome').toBeGreaterThan(BOSSES.kaki!.radius + 100);
      const park = (map.pois ?? []).find((p) => p.name === '平和記念公園')!;
      expect(Math.hypot(park.x - f.den[0], park.z - f.den[1]), 'the Peace Memorial Park').toBeGreaterThan(BOSSES.kaki!.radius + 100);
    }
  });

  it('kept light: Hiroshima\'s giant under 2,000 triangles, every other under 3,500', () => {
    for (const id of B6) {
      const r = new RigBuilder();
      SHAPES[BOSSES[id]!.bodies[0]!.shape]!.build(r);
      const rig = r.build(new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial());
      const tris = rig.mesh.geometry.getAttribute('position').count / 3;
      expect(tris, id).toBeLessThanOrEqual(id === 'kaki' ? 2000 : 3500);
    }
  });
});
