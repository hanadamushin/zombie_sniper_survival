// B2: the bosses of Hokkaido and Tohoku (雪まつりの大雪像・ねぶたの大武者・南部鉄甲の大亀・三日月の大鎧武者・
// 男鹿の大なまはげ・天童の王将と飛車・会津の大赤べこ). Each in its capital on the real map: it lies outside the
// reach of shrines and temples, wakes when the player comes in, fights with its own attacks (the
// kinds and the reach of each), changes phase at half health and falls. Its weak point can be hit
// from the front (when it is open), with its multiplier, and staggers it; an `exposed` one only
// while the pose is up. And the hit points at pose 1 are where the shape's bones carry them.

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

const B2 = ['setsuzo', 'nebuta', 'tekki', 'mikazuki', 'namahage', 'shogi', 'akabeko'] as const;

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

describe('B2: the bosses of Hokkaido and Tohoku', () => {
  it('are the bosses of prefectures 1..7, and need seven conquered prefectures for the founding', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((p) => BOSS_BY_PREF[p])).toEqual([...B2]);
    // Weak points and health near the stand-in boss the balance bot fights where there is none (docs/balance_log.md §18).
    for (const id of B2) {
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

  for (const id of B2) {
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
      setsuzo: { 6: ['sweep', 'stomp'], 40: ['heave'], 120: ['heave'] },
      nebuta: { 6: ['slash'], 40: ['slash', 'thrust'], 120: [] },
      tekki: { 6: ['snap'], 40: ['spin'], 120: ['steam'] },
      mikazuki: { 6: ['iai'], 40: ['arrow'], 120: ['arrow'] },
      namahage: { 6: ['chop', 'stamp'], 40: ['rush'], 120: [] },
      shogi: { 6: ['fall', 'topple'], 40: ['fling', 'rook'], 120: ['fling', 'rook'] },
      akabeko: { 6: ['toss', 'nod'], 40: ['charge'], 120: ['charge'] },
    };
    for (const id of B2) {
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
    for (const id of B2) {
      const f = fight(id);
      const [ix, iz] = f.at(40);
      f.stand(ix, iz, 0.5);
      const area = areaOf(f.state)!;
      for (const b of f.bodies()) {
        const bd = bodyDefOf(b);
        for (const w of bd.parts.filter((p) => p.weak)) {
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
      }
    }
  });

  it('the hit points at pose 1 are where the shape carries them (data and bones turn together)', () => {
    const lit = new THREE.MeshBasicMaterial();
    const glow = new THREE.MeshBasicMaterial();
    const m = new THREE.Matrix4();
    const v = new THREE.Vector3();
    for (const id of B2) {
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
});
