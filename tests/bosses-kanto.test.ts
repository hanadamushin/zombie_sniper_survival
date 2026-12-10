// B3: the bosses of Kanto (水戸の大納豆・日光の眠り大猫・高崎の大だるま・地底の大ナマズ・落花生の殻鎧・
// 新宿の群体巨人・中華街の大獅子). The same checks as B2's (tests/bosses-tohoku.test.ts): each in its
// capital on the real map lies outside the reach of shrines and temples, wakes, fights with its own
// attacks, changes phase at half health and falls; its weak point can be hit from the front with
// its multiplier; the hit points at pose 1 are where the shape's bones carry them. And what is new in
// B3: the catfish is out of reach while it is sunk, the cat dozes, the peanut giant's shell breaks.

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { BossBody } from '../src/core/types.ts';
import { BOSS, BOSS_BY_PREF, BOSSES } from '../src/data/bosses/index.ts';
import { POI } from '../src/gen/real/format.ts';
import { SHAPES } from '../src/render/tactical/bosses/index.ts';
import { RigBuilder } from '../src/render/tactical/bosses/rig.ts';
import { areaOf, mapOf } from '../src/sim/tactical/area.ts';
import { bodyDefOf, bossAwake, damageBoss, hitBosses, partWorld } from '../src/sim/tactical/boss.ts';
import { heightAt, sightBlocked, supportAt, type Vec3 } from '../src/sim/tactical/collision.ts';
import { emptyInputFrame } from '../src/core/types.ts';
import type { GameEvent } from '../src/core/events.ts';
import { fight, grid, type Fight } from './bossFight.ts';

const B3 = ['natto', 'nemuri', 'daruma', 'namazu', 'rakkasei', 'gunshu', 'shishi'] as const;

const ctxOf = (f: Fight) => ({ dt: 0, input: emptyInputFrame(), emit: (e: GameEvent) => f.sim.events.emit(e), prevEvents: [], grid, warn: () => {} });

/**
 * A point on open ground (not on a roof, not indoors) `d` m from the den with a clear view of it —
 * where a player would stand to fight (towards the player's arrival if that way is open).
 */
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
      if (!sightBlocked(map, [x, heightAt(map, x, z) + 1.6, z], den)) return [x, z];
    }
  }
  return [ax, az];
}

/** Turn a body to face (x, z) and set its pose. */
function face(b: BossBody, x: number, z: number, pose: number): void {
  b.yaw = Math.atan2(-(x - b.pos[0]), -(z - b.pos[2]));
  b.pose = pose;
}

describe('B3: the bosses of Kanto', () => {
  it('are the bosses of prefectures 8..14, near the stand-in boss of the balance bot', () => {
    expect([8, 9, 10, 11, 12, 13, 14].map((p) => BOSS_BY_PREF[p])).toEqual([...B3]);
    // Weak points and health near the stand-in boss the balance bot fights where there is none (docs/balance_log.md §18).
    for (const id of B3) {
      const def = BOSSES[id]!;
      const hp = def.bodies.reduce((s, b) => s + b.hp, 0);
      expect(hp, id).toBeGreaterThanOrEqual(3000);
      expect(hp, id).toBeLessThanOrEqual(3700);
      for (const bd of def.bodies) {
        const weak = bd.parts.filter((p) => p.weak);
        for (const w of weak) {
          expect(w.mul, `${id} ${w.id}`).toBeGreaterThanOrEqual(4);
          expect(w.mul, `${id} ${w.id}`).toBeLessThanOrEqual(6);
        }
        // Room to shoot from afar: a long windup, nothing that reaches 200 m.
        for (const a of bd.attacks) {
          expect(a.windup, `${id} ${a.id}`).toBeGreaterThanOrEqual(a.kind === 'melee' ? 0.6 : 0.8);
          if (a.kind === 'shot' || a.kind === 'grab' || a.kind === 'charge') expect(a.range[1], `${id} ${a.id}`).toBeLessThan(200);
        }
      }
    }
  });

  for (const id of B3) {
    it(`${id}: its den is open ground with no shrine or temple near; it wakes, changes phase and falls`, () => {
      const def = BOSSES[id]!;
      const f = fight(id);
      const map = mapOf(f.state)!;
      const p = f.state.player.pos;
      expect(Math.hypot(p[0] - f.den[0], p[2] - f.den[1])).toBeGreaterThan(f.R);
      // Not on water, not indoors (the inside of a big building is walkable), not by a shrine or a
      // temple (nobody fights at the main hall).
      const n = map.tiles;
      expect(map.walk[Math.floor(f.den[1] / map.tile) * n + Math.floor(f.den[0] / map.tile)]).toBe(1);
      expect(map.buildings.some((b) => f.den[0] > b.x0 - 8 && f.den[0] < b.x1 + 8 && f.den[1] > b.z0 - 8 && f.den[1] < b.z1 + 8), `${id}: den by a building`).toBe(false);
      let roofed = 0;
      for (let dz = -14; dz <= 14; dz += 2) for (let dx = -14; dx <= 14; dx += 2) if (supportAt(map, f.den[0] + dx, f.den[1] + dz, Infinity) - heightAt(map, f.den[0] + dx, f.den[1] + dz) > 1.5) roofed++;
      expect(roofed, `${id}: solids over the den`).toBeLessThanOrEqual(15);
      // Not in a wood on a hillside (Yamagata's first den was: the pieces hid among the trees, 11 m
      // above the town).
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
      // The territory is mostly inside the area (the den keeps half its radius from the edges; Aomori's
      // lies in a corner of the area, on the shore).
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
      expect(f.bodies().every((b) => b.minions.length > 0 || def.minions.onWake === 0 || b.body > 0)).toBe(true);
      f.hurt(0.55);
      expect(f.bodies().every((b) => b.phase === 1)).toBe(true);
      // Phase 2: it keeps fighting (no NaN, still in its territory).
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
    // What each body does with the player standing 6 m, 40 m and 120 m off (inside the territory).
    const want: Record<string, Record<number, string[]>> = {
      natto: { 6: ['smother'], 40: ['thread', 'spatter'], 120: ['spatter'] },
      nemuri: { 6: ['paw'], 40: ['pounce'], 120: ['pounce'] },
      daruma: { 6: ['bump', 'topple'], 40: ['roll'], 120: ['roll'] },
      namazu: { 6: ['gulp'], 40: ['dive', 'spout'], 120: ['dive', 'spout'] },
      rakkasei: { 6: ['flail'], 40: ['pods'], 120: ['pods'] },
      gunshu: { 6: ['sweep'], 40: ['hurl'], 120: ['hurl'] },
      shishi: { 6: ['snap'], 40: ['leap', 'crackers'], 120: ['leap'] },
    };
    for (const id of B3) {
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

  it('its weak point can be hit from the front (an exposed one only with the pose up), with its multiplier, and staggers it', () => {
    for (const id of B3) {
      const f = fight(id);
      const [ix, iz] = f.at(40);
      f.stand(ix, iz, 0.5);
      const area = areaOf(f.state)!;
      for (const b of f.bodies()) {
        const bd = bodyDefOf(b);
        for (const w of bd.parts.filter((p) => p.weak)) {
          // B3: a part of one phase only (the peanut giant's kernel) is tried in that phase.
          b.phase = w.inPhase ?? 0;
          for (const pose of w.exposed ? [0, 1] : [0]) {
            // From 60 m in front, 1.6 m above the ground, at the weak point.
            const ex = b.pos[0] + 60 * Math.cos(0.3);
            const ez = b.pos[2] + 60 * Math.sin(0.3);
            face(b, ex, ez, pose);
            b.state = 'move';
            b.flinch = 0;
            const at = partWorld(b, w.id)!;
            const eye: Vec3 = [ex, heightAt(area.map, ex, ez) + 1.6, ez];
            const dx = at[0] - eye[0];
            const dy = at[1] - eye[1];
            const dz = at[2] - eye[2];
            const len = Math.hypot(dx, dy, dz);
            const dir: Vec3 = [dx / len, dy / len, dz / len];
            const hit = hitBosses(f.state.tactical!, eye, dir, len + 5);
            if (w.exposed && pose === 0) {
              expect(hit?.part.id, `${id}: ${w.id} is closed at pose 0`).not.toBe(w.id);
              continue;
            }
            expect(hit?.part.id, `${id}: ${w.id} from the front`).toBe(w.id);
            const hp = b.hp;
            b.weakT = BOSS.weakEvery;
            damageBoss(f.state, area, ctxOf(f), hit!, 1, at, dir);
            expect(hp - b.hp, `${id}: ${w.id}`).toBe(Math.round(BOSS.hitBase * w.mul));
            expect(b.flinch).toBeGreaterThan(0);
            b.hp = b.maxHp;
          }
        }
        b.phase = 0;
      }
    }
  });

  it('the hit points at pose 1 are where the shape carries them (data and bones turn together)', () => {
    const lit = new THREE.MeshBasicMaterial();
    const glow = new THREE.MeshBasicMaterial();
    const m = new THREE.Matrix4();
    const v = new THREE.Vector3();
    for (const id of B3) {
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
            // Some bone carries the rest point to the pose-1 point.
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

  it('namazu: sunk into the ground (its dive), no part of it is above the street', () => {
    const f = fight('namazu');
    const [ix, iz] = f.at(40);
    f.stand(ix, iz, 0.5);
    const map = mapOf(f.state)!;
    const b = f.bodies()[0]!;
    const bd = bodyDefOf(b);
    for (const pose of [0, 1]) {
      b.pose = pose;
      for (const part of bd.parts) {
        const at = partWorld(b, part.id)!;
        const top = at[1] + part.r * bd.scale;
        if (pose === 1) expect(top, `${part.id} sunk`).toBeLessThan(heightAt(map, at[0], at[2]));
        else expect(top, `${part.id} up`).toBeGreaterThan(heightAt(map, at[0], at[2]) + 0.5);
      }
    }
    // The dive is the attack that sinks it.
    const dive = bd.attacks.find((a) => a.id === 'dive')!;
    expect(dive.kind).toBe('charge');
    expect(dive.pose).toBe(1);
  });

  it('nemuri: it dozes in the street now and then, its eyes shut, and hurts nobody meanwhile', () => {
    const f = fight('nemuri');
    const [x, z] = ground(f, 30);
    f.stand(x, z, 0.5);
    let dozed = 0;
    let open = 0;
    f.stand(x, z, 60, () => {
      const b = f.bodies()[0]!;
      const a = b.attack >= 0 ? bodyDefOf(b).attacks[b.attack]! : null;
      if (a?.id === 'doze' && b.state === 'active') {
        dozed += 1;
        if (b.pose >= 0.5) open++;
      }
    });
    expect(dozed, 'steps dozing').toBeGreaterThan(0);
    expect(open, 'eyes open while dozing').toBe(0);
    const doze = BOSSES.nemuri!.bodies[0]!.attacks.find((a) => a.id === 'doze')!;
    expect(doze.damage).toBe(0);
    expect(doze.active).toBeGreaterThanOrEqual(3);
  });

  it('rakkasei: the shell over the chest takes the round in the first phase; at half health it breaks and the kernel is bare', () => {
    const f = fight('rakkasei');
    const [ix, iz] = f.at(40);
    f.stand(ix, iz, 0.5);
    const area = areaOf(f.state)!;
    const b = f.bodies()[0]!;
    const shoot = (): string | undefined => {
      const ex = b.pos[0] + 60 * Math.cos(0.3);
      const ez = b.pos[2] + 60 * Math.sin(0.3);
      face(b, ex, ez, 0);
      b.state = 'move';
      const at = partWorld(b, 'kernel')!;
      const eye: Vec3 = [ex, heightAt(area.map, ex, ez) + 1.6, ez];
      const len = Math.hypot(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]);
      const dir: Vec3 = [(at[0] - eye[0]) / len, (at[1] - eye[1]) / len, (at[2] - eye[2]) / len];
      return hitBosses(f.state.tactical!, eye, dir, len + 5)?.part.id;
    };
    expect(shoot()).toBe('shell');
    f.hurt(0.55);
    expect(b.phase).toBe(1);
    expect(shoot()).toBe('kernel');
  });
});
