// B1: prefecture bosses (docs/02_systems_spec.md §12, docs/bosses_guide.md).
// BOSS_BY_PREF: JIS prefecture code → boss id. A prefecture without an entry has no boss yet (B2–B7
// add them: one data file here + one shape in render/tactical/bosses/). Its lair is the prefecture's
// government office (./lairs.ts, written by tools/boss-lairs.ts).

import { AKABEKO } from './akabeko.ts';
import { DARUMA } from './daruma.ts';
import { DINO } from './dino.ts';
import { FUGU } from './fugu.ts';
import { GUNSHU } from './gunshu.ts';
import { HANIWA } from './haniwa.ts';
import { HOTARU } from './hotaru.ts';
import { ISEEBI } from './iseebi.ts';
import { JAODORI } from './jaodori.ts';
import { KAKI } from './kaki.ts';
import { KANI } from './kani.ts';
import { KARASU } from './karasu.ts';
import { KIBA } from './kiba.ts';
import { KINPAKU } from './kinpaku.ts';
import { KITSUNE } from './kitsune.ts';
import { KOI } from './koi.ts';
import { KUMA } from './kuma.ts';
import { BOSS_LAIRS } from './lairs.ts';
import { MIKAN } from './mikan.ts';
import { MIKAZUKI } from './mikazuki.ts';
import { MUTSUGORO } from './mutsugoro.ts';
import { NAMAHAGE } from './namahage.ts';
import { NAMAZU } from './namazu.ts';
import { NATTO } from './natto.ts';
import { NEBUTA } from './nebuta.ts';
import { NEMURI } from './nemuri.ts';
import { ODORI } from './odori.ts';
import { ONBASHIRA } from './onbashira.ts';
import { ONI } from './oni.ts';
import { OROCHI } from './orochi.ts';
import { RAKKASEI } from './rakkasei.ts';
import { SARU } from './saru.ts';
import { SETSUZO } from './setsuzo.ts';
import { SHACHI } from './shachi.ts';
import { SHIKA } from './shika.ts';
import { SHISA } from './shisa.ts';
import { SHISHI } from './shishi.ts';
import { SHOGI } from './shogi.ts';
import { TAKO } from './tako.ts';
import { TANUKI } from './tanuki.ts';
import { TEKKI } from './tekki.ts';
import { TEKKOTSU } from './tekkotsu.ts';
import { TOSA } from './tosa.ts';
import type { BossDef } from './types.ts';
import { UDON } from './udon.ts';
import { UKAI } from './ukai.ts';
import { UNAGI } from './unagi.ts';
import { YAMAKASA } from './yamakasa.ts';
import { YOGAN } from './yogan.ts';

export type { BossAttackDef, BossBodyDef, BossDef, BossPartDef } from './types.ts';
export { BOSS_LAIRS } from './lairs.ts';
export type { BossLair } from './lairs.ts';

export const BOSSES: Readonly<Record<string, BossDef>> = {
  kuma: KUMA,
  shisa: SHISA,
  udon: UDON,
  dino: DINO,
  // B2: Hokkaido and Tohoku.
  setsuzo: SETSUZO,
  nebuta: NEBUTA,
  tekki: TEKKI,
  mikazuki: MIKAZUKI,
  namahage: NAMAHAGE,
  shogi: SHOGI,
  akabeko: AKABEKO,
  // B3: Kanto.
  natto: NATTO,
  nemuri: NEMURI,
  daruma: DARUMA,
  namazu: NAMAZU,
  rakkasei: RAKKASEI,
  gunshu: GUNSHU,
  shishi: SHISHI,
  // B4: Chubu.
  koi: KOI,
  hotaru: HOTARU,
  kinpaku: KINPAKU,
  kiba: KIBA,
  onbashira: ONBASHIRA,
  ukai: UKAI,
  unagi: UNAGI,
  shachi: SHACHI,
  // B5: Kinki.
  iseebi: ISEEBI,
  tanuki: TANUKI,
  kitsune: KITSUNE,
  tako: TAKO,
  tekkotsu: TEKKOTSU,
  shika: SHIKA,
  karasu: KARASU,
  // B6: Chugoku and Shikoku.
  kani: KANI,
  orochi: OROCHI,
  oni: ONI,
  kaki: KAKI,
  fugu: FUGU,
  odori: ODORI,
  mikan: MIKAN,
  tosa: TOSA,
  // B7: Kyushu.
  yamakasa: YAMAKASA,
  mutsugoro: MUTSUGORO,
  jaodori: JAODORI,
  saru: SARU,
  haniwa: HANIWA,
  yogan: YOGAN,
};

export const BOSS_BY_PREF: Readonly<Record<number, string>> = {
  1: 'setsuzo',
  2: 'nebuta',
  3: 'tekki',
  4: 'mikazuki',
  5: 'namahage',
  6: 'shogi',
  7: 'akabeko',
  8: 'natto',
  9: 'nemuri',
  10: 'daruma',
  11: 'namazu',
  12: 'rakkasei',
  13: 'gunshu',
  14: 'shishi',
  15: 'koi',
  16: 'hotaru',
  17: 'kinpaku',
  18: 'dino',
  19: 'kiba',
  20: 'onbashira',
  21: 'ukai',
  22: 'unagi',
  23: 'shachi',
  24: 'iseebi',
  25: 'tanuki',
  26: 'kitsune',
  27: 'tako',
  28: 'tekkotsu',
  29: 'shika',
  30: 'karasu',
  31: 'kani',
  32: 'orochi',
  33: 'oni',
  34: 'kaki',
  35: 'fugu',
  36: 'odori',
  37: 'udon',
  38: 'mikan',
  39: 'tosa',
  40: 'yamakasa',
  41: 'mutsugoro',
  42: 'jaodori',
  43: 'kuma',
  44: 'saru',
  45: 'haniwa',
  46: 'yogan',
  47: 'shisa',
};

/** The boss of a prefecture, if it has one. */
export function bossOfPref(pref: number): BossDef | undefined {
  const id = BOSS_BY_PREF[pref];
  return id ? BOSSES[id] : undefined;
}

/** The boss whose lair is in this cell, if any. */
export function bossAtCell(cell: number): BossDef | undefined {
  for (const id of Object.keys(BOSSES)) {
    const def = BOSSES[id]!;
    if (BOSS_LAIRS[def.pref]?.cell === cell) return def;
  }
  return undefined;
}

/** Tuning shared by every boss. */
export const BOSS = {
  /** Damage of a hit before the part's multiplier and the weapon's (`damageMul`: sniper 1.1, anti-materiel 2.3). */
  hitBase: 50,
  /** A hit on a weak point staggers the body this long (s); no more often than `weakEvery` s. */
  weakFlinch: 0.7,
  weakEvery: 3,
  /** The roar on waking (s): it does nothing else meanwhile. */
  wakeSeconds: 2.2,
  /** No living player inside the territory this long (s), or all of them dead: it heals and goes back to sleep. */
  resetSeconds: 45,
  /** It stops this far inside the edge of its territory (m) and turns back; the den is kept this far from the edge of the area. */
  edgeMargin: 6,
  denFromEdge: 0.5,
  /** How it hears: a round landing within this many m of its den (a miss from outside the territory) wakes it. */
  hearShot: 120,
  /** The bodies push through cars and fences up to this height (m); buildings stop them. */
  stepUp: 2.2,
  /** Seconds the corpse lies before the camp goes up. */
  downSeconds: 6,
  /** A boss's projectiles: gravity (m/s²), how long one flies at most (s). */
  shotGravity: 9.8,
  shotLife: 6,
  /** The guide on the HUD: shown in the boss's cell and the 8 around it, for a boss not yet beaten. */
  guideCells: 1,
  /** Summoned zombies appear this far from the boss (m), in a ring. */
  summonRing: 14,
} as const;

/**
 * After a boss falls the prefecture is cleared: its cells, in order of distance from the capital,
 * lose their zombies day by day; the last is empty `days` days after the fall (then the prefecture
 * is 制覇). Each cell takes `ramp` days to empty once its turn starts. No zombies migrate into a
 * cleared cell, nor into any cell of a conquered prefecture.
 */
export const CONQUEST = {
  days: 10,
  ramp: 3,
} as const;

/** The revival base (復興拠点) in the boss's cell: no people, a store of rounds that fills up again. */
export const REVIVAL = {
  /** Rounds it can hold, and what comes in a day (the supply line of the cleared prefecture). */
  ammoCap: 300,
  ammoPerDay: 60,
} as const;
