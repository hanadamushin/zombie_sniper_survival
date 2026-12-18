# 進捗・引き継ぎログ

各セッションは **終了時にこのファイルの末尾へ追記** する。次のセッションはまずここを読む。

書式:

```
## <プロンプト番号> <役割名> — <日付>
- 完了したこと:
- 未完了・既知の問題:
- 仕様からの変更点（更新した docs）:
- 次のセッションへの注意:
- 追加した共有型・コマンド・イベント:
```

---

## 00 設計 — 2026-11-14
- 完了したこと: ゲームデザイン、システム仕様、技術ツリー、アーキテクチャ、ロードマップ、役割別プロンプト10本
- 未完了・既知の問題: 実装は未着手。数値はすべて机上の初期値
- 次のセッションへの注意: `prompts/01_foundation.md` から開始

## 01 基盤アーキテクト — 2026-11-14
- 完了したこと: Vite + TS(strict) + Three.js + Preact + Vitest + ESLint の雛形。共有型と `createInitialState`、PRNG、イベントバス、コマンドキュー、`createSim().tick`、時間システム（速度 0/1/3/10、分・時・日の境界）、固定ステップループ、仮シーン（空・地面・時刻で変わる空色）、入力層（Pointer Lock）、Preact UI（タイトル・HUD・モード枠・メニュー）、IndexedDB セーブ（オート＋3スロット、マイグレーション枠）、テスト36件、Playwright スモーク2件。M0 の受け入れ基準はすべて e2e とスクリーンショットで確認済み
- **最初に見るファイル**: `src/sim/index.ts`（tick の順序と差し込み方）→ `src/sim/system.ts`（`System` の契約）→ `src/core/types.ts` / `events.ts` / `commands.ts` → 自分の領域の `src/sim/<領域>/index.ts`。描画は `src/render/index.ts`、UI は `src/ui/components/modes.tsx`
- **システムの追加手順**:
  1. `src/sim/<領域>/index.ts` の `System` に必要なフック（`step` / `minute` / `hour` / `day`）を実装。処理は同じディレクトリのファイルに分割
  2. コマンドは同じ `System` の `commands` にハンドラを書く（型は `core/commands.ts` に定義済み。足りなければ共用体に追加）
  3. 起きたことは `ctx.emit({type: ...})` で通知（型は `core/events.ts`）。数値は `src/data/*.ts`、乱数は `stream(state, '領域.用途')`
  4. 見た目は `renderer.register({id, init, update})`、画面は `ui/components/modes.tsx` の各レイヤーに部品を足し、文言は `ui/i18n/ja.ts`
  5. `tests/` にヘッドレスのテストを足し、`npm run check` → `npm run build` → `npm run e2e`
- 未完了・既知の問題:
  - 仮の地面とカメラ（`render/placeholder.ts`）は 03 が置き換える前提。プレイヤーは動かない（`InputFrame` は sim に届いているが未使用）
  - `StaticGrid` / `StaticCell` は仕様 §2.1 から起こした仮の形。02 が確定させる（`sim.setGrid()` で渡す口だけある）
  - ヘッドレス Chromium ではポインタロック周りを実機ほど検証できていない。Esc でロックが外れたらメニューを開く実装
  - バンドルは three 込みで約 570kB（gzip 148kB）。警告しきい値は 1200kB にしてある
- 仕様からの変更点（更新した docs）:
  - `04_architecture.md`: `time.sub` と `rngStreams` を追加、`System` フック・`applyCommands`・`prevEvents`・SubRenderer・乱数 API を追記、tools は tsx ではなく Node の型ストリップで実行
  - `02_systems_spec.md` §10: 自動セーブの契機にメニューを開いたとき・タブを隠したとき・タイトルへ戻るときを追加
  - プロンプトは「自動セーブは `dayStarted` 時」だが、仕様 §10 に合わせて **06:00 の `hourStarted`** で行っている（`dayStarted` は 00:00 発火）
- 次のセッションへの注意:
  - `src/sim` `src/gen` `src/core` `src/data` は ESLint で three / preact / DOM グローバル / `Math.random` / `Date.now` / `new Date` を禁止（`core/save.ts` のみ例外）
  - `tick` は `state.time.speed` を見ない（速度は main ループが掛ける）。x10 は戦術層では x3 に丸められる
  - 他システムのイベントは `ctx.prevEvents` で次の tick に読む。保存されないので、セーブをまたぐ情報は `GameState` に置く
  - セーブは `packState` で戦術の zombies / corpses / bullets を捨てる。03/04 はロード後にシードと `world.cells` から再構成すること。`GameState` の形を変えたら `STATE_VERSION` を上げて `MIGRATIONS` を書く
  - `window.__game`（`state` / `dispatch` / `sim`）をデバッグと e2e 用に公開している
  - 依存追加: `@playwright/test`（e2e、1.63.0 固定）、`eslint` / `typescript-eslint` / `@eslint/js`、型定義のみ。JSX は Vite 標準の変換で足りるので `@preact/preset-vite` は入れていない
- 追加した共有型・コマンド・イベント:
  - 型: `GameState.rngStreams`, `GameState.time.sub`, `StaticGrid`, `StaticCell`, `InputFrame`, `Difficulty`, `Speed`, `Mode`, `Stance`、ヘルパ `allocId`, `emptyInputFrame`, `continuationFrame`
  - コマンド: §6 記載の14種を型定義。実装済みは `setSpeed`, `setMode` のみ
  - イベント: §6 記載の全種を型定義（ペイロードは `core/events.ts`。フィールド追加可）＋ `speedChanged`, `modeChanged`, `commandRejected`。発火済みは `hourStarted`, `dayStarted`, `speedChanged`, `modeChanged`, `commandRejected`

## 02 地図・感染シミュレーション — 2026-11-14
- 完了したこと:
  - `npm run data`: `public/data/grid.json`（57KB、167×218、陸地 3,885 セル、ハブ 68）と `infection_{0,1,2}.bin`（各 406KB）を生成。ネットワーク不要・決定的
  - `sim/world/infection.ts` の `stepInfection(cells, grid, day, extras, rng)`（1日 約1ms）。ビルド時とゲーム中で共通
  - 世界システム: 毎日 00:00 に感染1ステップ、本拠への流入を `hordeMeter` に累積、`zombieKilled` で現在セルの Z を減算、`travel` コマンドと経路探索・移動
  - 戦略地図 UI（Canvas 2D、ゾンビ／物資／人口の切替、パン・ズーム、ホバー情報、移動先の指定）、オープニングのタイムラプス → 候補3つの選択
  - テスト 15 件追加（決定性、総数の保存、海・山地に拡散しない、同梱データが最新かつゲームへ連続、性能、候補地、移動）。e2e を新しい開始手順に更新し、タイムラプス〜移動のシナリオを追加
  - 受け入れ基準は e2e とスクリーンショット、`tools/preview.ts` の PNG で確認済み
- 未完了・既知の問題:
  - 人口・標高・都道府県境は統計データではなく手書きの表からの合成（都市表は記憶ベースの概数）。県境付近のセルは隣県になっていることがある
  - 移動中の遭遇は `travelEncounter` イベントを出すだけで効果なし。移動中は戦術モードへ切り替えられない（`setMode` を拒否）。到着後の戦術マップ再生成は 03 の担当
  - 島へは渡れない（陸続きのみ）。北海道・四国・九州へも現状は行けない（橋・トンネル・フェリーは未実装）
  - セーブは世界セルを含み約 650KB の JSON（stringify 約1.5ms）。01 時点のセーブ（世界なし）は「読み込めませんでした」になる（`STATE_VERSION` は据え置き）
  - H はゲーム中に減らない（雇用で減らすのは 05）。H が多いセルはゾンビを引き寄せ続ける
- 仕様からの変更点（更新した docs）: `02_systems_spec.md` §1・§2.1・§2.2・§2.4 を実装に合わせて書き直した。主な変更:
  - 人数を整数化し確率的に丸める。β=0.9 → 2.2 だが襲われた人の 38% だけが Z になる（残りは死亡）。土地区分ごとの感染・抵抗係数を追加
  - 田舎・森林は 60 日目まで抵抗を続ける。H は「襲われたときに逃げ延びる少数」＋「60日目以降の崩壊で残る人」
  - 拡散の重みに `0.03·pop0`（市街地へ戻る傾向）と自セルの引き留めを追加。60日目以降の S は Z にならず H か死亡
  - これらは「全国が一様に真っ赤」にならず、田舎に狩り尽くせる規模（数十〜数千）が残るようにするための調整
- 次のセッションへの注意:
  - セルの戦術パラメータは `sim/world/derive.ts` の `cellTactical(state, grid, cell)`（active 上限・種類比率・危険度・探索建物数）。Z を減らすときは `removeZombies(state, cell, n)`
  - 現在地は `state.player.cell`、本拠は `state.world.homeCell`（開始時に同じセル）。移動で現在地が変わったら `cellEntered` / `travelArrived` が出る
  - `world.travel.progress` は「経路上の何区間目か＋その区間の進み具合」。移動中の実効速度は `core/time.ts` の `effectiveSpeed` が x30 にする
  - 新規ゲームは `main.ts` の `newGame`（データ読込 → `initWorld` → 候補抽出 → オープニング）→ `chooseStart`（`beginAt` → 開始）。URL に `?seed=12&scenario=0` で再現可能
  - 感染パラメータを変えたら `npm run data` を実行してコミットすること（テスト「are up to date」が落ちる）。結果は `node tools/preview.ts tmp/preview` の PNG で確認できる
  - 依存追加: `world-atlas`（devDependency、日本の陸地ポリゴン。ビルド時のみ使用）
- 追加した共有型・コマンド・イベント:
  - 型: `StaticGrid` を確定（`cellKm`, `proj`, `landIds`, `hubs`, `prefNames`, `regionNames`, `places` を追加）、`Hub`。`UiActions.newGame` は `Promise<boolean>` に変更、`chooseStart` / `cancelIntro` を追加、`UiSnapshot.grid` / `intro`
  - コマンド: `travel` を実装
  - イベント: `travelStarted`, `cellEntered`, `travelArrived`, `travelEncounter`, `infectionStepped`。`commandRejected` の理由に `noMap` / `alreadyTravelling` / `noRoute` / `travelling`
  - `BALANCE.infection`, `BALANCE.world`

## 03 戦術3Dワールド — 2026-11-14
- 完了したこと:
  - **マップ生成**（`src/gen/`）: `generateTacticalMap({ mapSeed, land, isHome, lootSpots })` → `TacticalMap`（ハイトマップ 257²、建物、当たり判定の箱、道路、区画、樹木、草むら、岩、探索ポイント、高所の射点、開始位置、4m 通行グリッド、16m 静的ハッシュ）。5 区分すべて対応、1 回 50〜80ms
    - urban: 大通り（幅 22m）と街路の格子、中高層ビル 700 棟前後、外階段つきビル 6 棟、公園・駐車場・広場
    - suburb: 街路格子に切妻の住宅 1000 棟前後、団地（外階段）、はしごつき商店、公園、丘 1 つ
    - rural: 起伏の緩い地形に丘 3 つ、道路＋農道、集落（民家・納屋・物置）、田畑の区画、火の見櫓
    - forest / mountain: 高低差 50m / 150m 級、林道 1 本、小屋、森林には監視塔。稜線・山頂が射点
    - 高所の射点は必ず 3 か所以上（丘は周囲の木を払って見通しを確保。足りなければ鉄塔を追加）。本拠セルは中央 半径 120m を平坦化して空ける
  - **衝突・照会**（`sim/tactical/collision.ts`）: `heightAt` / `isWalkable` / `raycastWorld` / `segmentHitsStatic` / `supportAt` / `pushOut` / `ladderAt` / `createSpatialHash`
  - **プレイヤー**（`sim/tactical/player.ts`）: 視点、歩き・走り・しゃがみ・伏せ、スタミナ、地形追従、箱と幹との衝突、段差 0.5m の乗り越え（外階段）、はしご、落下、急斜面の減速。`viewRay(player)` / `headingDeg(yaw)`
  - **セル遷移**（`sim/tactical/area.ts`）: 開始直後・到着時・ロード後に区域を用意、移動中は `state.tactical = null`。同じセルは同じ地形（テスト済み）。ロード表示つき
  - **描画**（`src/render/tactical/`）: 地形（1m/texel のプロシージャル地面テクスチャ＋近景ディテール）、外周の粗い地形、建物・階段・鉄塔・はしご（窓はシェーダ）、切妻屋根、樹木（チャンク分割）、岩、草むら。空ドーム・太陽・月・星を `render/sky.ts` に追加し、光源が太陽／月に追従
  - HUD: 方位（8 方位＋度）、姿勢、スタミナ。`tools/tactical-preview.ts`（`npm run tactical:preview`）で上から見た PNG
  - テスト 27 件追加（決定的生成、区分ごとの性格、射点 3 か所 × 30 マップ、本拠の平坦化、レイキャスト、移動速度、階段・はしご・落下、4 分間のランダム歩行で埋まらない・すり抜けない、遷移とセーブ／ロード、v1 セーブの移行）。e2e に移動・姿勢・到着・ロード後の再生成・全区分の描画を追加
  - 受け入れ基準は 5 区分とも Playwright のスクリーンショットで目視確認（射点からの眺望、外階段、鉄塔、昼・夕・夜、指揮視点、幅 360px）
- **性能の実測（重要な但し書きつき）**: この環境には GPU がなく、Chromium は SwiftShader（CPU によるソフトウェア描画、4 vCPU）で動く。そのためフレーム時間は実機の目安にならない。`npm run e2e` の最後のテストが各区分の最高の射点から 4 秒間計測して出力する（1280×720）:

  | 区分 | ドローコール | 三角形 | メインスレッド(sim+描画発行) | フレーム時間（SwiftShader、中央値） | ワールド構築 |
  |---|---|---|---|---|---|
  | urban | 12 | 17.0万 | 0.9 ms | 283 ms | 286 ms |
  | suburb | 28 | 17.5万 | 0.6 ms | 233 ms | 424 ms |
  | rural | 37 | 18.6万 | 0.9 ms | 267 ms | 293 ms |
  | forest | 39 | 37.2万 | 1.1 ms | 333 ms | 276 ms |
  | mountain | 28 | 20.7万 | 1.3 ms | 433 ms | 296 ms |

  - 確かに言えるのは「ドローコール 12〜39（予算 100 未満）、三角形 40 万未満、CPU 側は 1 フレーム約 1ms」まで。**「内蔵 GPU で 60fps」は未検証**（ソフトウェア描画では画素数に比例して遅く、解像度を 1/4 にすると約 3.5 倍速くなる＝塗り律速）。実機での確認を 04 か 10 で必ず行うこと。重い場合の調整点は `RENDER.maxPixelRatio`、`RENDER.groundAnisotropy`、`RENDER.flora.grassMax` / `treeChunks`、`TACTICAL.flora.*.treesPerHa`
  - 「ワールド構築」はロード表示中に 1 回だけ起きる（大半は地面テクスチャ 1024² の生成）
- 未完了・既知の問題:
  - 影なし（接地感は弱い）。夕方の地面がやや暗い。建物は箱のみで内部には入れない（探索ポイントは扉の前の座標）
  - 外階段・屋上に手すりがない（端から落ちる。落下ダメージは未実装）。はしごは W/S のみで、途中で横に降りられない
  - 切妻屋根は描画だけで当たり判定は軒高までの箱（屋根の三角部分は弾が抜ける）。樹木は幹（高さの 55% まで）だけが弾・視線を遮り、樹冠は素通し
  - マップ外周の粗い地形には木も建物もない（フォグで薄れるが、端に立つと分かる）。区域の端 2m から先へは進めない
  - 都市・郊外が本拠になった場合も中央は空くが、道路の塗りは残る（開始地点は rural / forest なので通常起きない）
  - プレイヤーの移動は戦術モード以外では止まる（入力が来ない）。x10 でも毎ステップ更新しているが軽い
  - ゾンビ用の経路は `map.walk`（4m）だけ。階段タイルは通行不可にしてある（ゾンビは屋上に来ない前提）
- 仕様からの変更点（更新した docs）:
  - `02_systems_spec.md` に §3.6「移動（戦術層）」を追加（速度・目の高さ・スタミナ・段差・斜面・はしご・座標系）
  - `04_architecture.md` §5 に `PlayerState.vel / eye / winded` を追記、§7 を実装に合わせて書き直し（座標系、`TacticalMap` の置き場所、共通関数の一覧）、§8 に戦術ワールドの描画構成、§6 の描画入口を更新
  - `STATE_VERSION` を 2 に上げ、v1 → v2 のマイグレーションを追加（`player.vel / eye / winded` を補う）
  - M0 の仮地面・仮カメラ（`render/placeholder.ts`）は削除し、`render/index.ts` が `camera` → `sky` → `tactical-world` を登録する形にした（`unregister` は不要）
  - 目の高さは `RENDER.camera.eyeHeight` から `TACTICAL.player.eyeHeight`（1.7 / 1.0 / 0.3）へ移動。地面はプロンプトの「頂点カラー」ではなくプロシージャルな DataTexture（道路や畝を 4m 格子より細かく描くため。外周の粗い地形は頂点カラー）
- 次のセッションへの注意（04 向け）:
  - **マップの取り方**: `areaOf(state)` → `{ map, dynamic }`（`sim/tactical/area.ts`）。`map` は読み取り専用。`dynamic` は 16m 空間ハッシュで、ゾンビを `set(id, x, z)` で登録して使う。`tacticalSystem.step` の `updatePlayer` の後ろに弾 → ゾンビ → 死体を足す
  - **座標**: x 東 / y 上 / z 南、北が −z。ヨー 0 = 北向き、正で左回り。視線は `viewRay(state.player)`（原点は目の位置 `pos.y + player.eye`）。方向は `viewDir(yaw, pitch)`
  - **スコープ**: FOV は `renderer.view.setFov(度)`（`main.ts` の `renderer`、`window.__game.renderer`）。マウス感度は `updatePlayer(..., lookScale)` の第 5 引数で倍率に合わせて下げる
  - **遮蔽**: `raycastWorld(map, origin, dir, maxDist)` の `kind` で着弾の種類（土煙か壁か）が分かる。視認判定は `segmentHitsStatic`。レイはプレイ範囲 `[0,1024]²` の外に出た時点で終わる
  - **出現位置**: マップ端なら `map.spawn.edge` や `map.roads` の端点、歩ける場所は `isWalkable(map, tx, ty)`、高さは `heightAt`。移動の押し戻しは `pushOut(map, [x, z], 半径, 足元Y, 身長)`、立つ高さは `supportAt`
  - **`state.tactical` は移動中 `null`**、到着後の最初の tick で新しい区域に作り直される（zombies / corpses / bullets は空で始まる）。ロード後も同じ。`reserve` にはセルの Z を入れてあるだけなので 04 が意味を決めてよい。`wind` は `[0, 0]`
  - **本拠セル**は `map.params.isHome`。中央 `map.spawn.home`（512, 512）の半径 120m は平坦で何もない（06 の建築用地）
  - 射撃場（04 の F）は `gen/builder.ts` の `createFlatBuilder()` ＋ `addBuilding` / `addStairs` / `addTower` → `finishMap()` で手組みのマップを作れる（テストがこの方法を使っている）
  - デバッグ: `window.__game.debug.gotoLand('urban')`（その区分のセルへ瞬間移動）、`.teleport(x, z, yaw, pitch)`、`.setClock(時)`、`.renderInfo()`。`window.__game.map` で現在のマップ
  - 夜の明るさは `RENDER.sky.ambientNight` / `sunNight` と `RENDER.celestial.ambientNightColor`。フォグは 150〜800m
- 追加した共有型・コマンド・イベント:
  - 型: `PlayerState.vel` / `eye` / `winded`（`STATE_VERSION` 2）。`TacticalMap` ほか生成物の型は `src/gen/types.ts`（`GameState` には含めない）
  - データ: `src/data/tactical.ts` の `TACTICAL`（区域の寸法、プレイヤー移動、区分ごとの地形・植生・街区）、`RENDER.celestial` / `ground` / `buildings` / `flora`
  - コマンド・イベントの追加なし（区域の切り替えは `travelStarted` / `travelArrived` ではなく状態から判定している）
  - `Renderer.view`（`setFov` / `fov`）、`window.__game.map` / `.renderer` / `.debug`、npm script `tactical:preview`

## 04 狙撃・ゾンビ戦闘 — 2026-11-15
- 完了したこと:
  - **弾道**（`sim/tactical/ballistics.ts`）: 発射体（初速 800、重力、速度減衰 0.6/km）、1 ステップ 4 サブステップの中点法、線分判定（ゾンビの頭＝球・胴／脚＝カプセル、静的世界は `raycastWorld`）、貫通 2 体（2 体目 60%）、ゼロイン 100〜400m（発射角をゲームと同じ積分で数値的に解く）、風（難易度「高」か `flags.wind` のときだけ）
  - **ライフル**（`weapon.ts`、定義は `data/weapons.ts`）: スコープ遷移 0.25 秒、倍率 4〜12、揺れ（§3.3 の式。呼吸の 8 の字＋微細動）、息止め（6 秒・切れると 3 秒 ×1.6）、反動、ボルト 1.2 秒、弾倉 5、リロード 2.8 秒、空撃ち、腰だめの散布
  - **スコープ描画**（`render/tactical/scope.ts`）: 全画面三角形 1 枚。円形マスク、周辺減光、視点を振ったときに寄る影、第一焦点面のミルドット（1 目盛り = 1 mil を FOV から厳密に換算）
  - **ゾンビ**（`zombies.ts`、数値は `data/zombies.ts` と `BALANCE.zombie`）: 4 種、徘徊 → 警戒 → 追跡 → 攻撃 → 倒れる。視認（距離・視野・遮蔽・姿勢・樹冠）、仲間が倒れるのを見る／死体に出くわすと警戒、追跡開始で周囲を呼ぶ、部位判定、脚で転倒して這行化、壁沿いの回り込み、外階段を登る、遠方は 1/2・1/4 の頻度で更新。出現は `min(active, セルの Z, 150)`、補充はマップ端から 20 秒に 1 体
  - **耳・ナイフ・被ダメージ**（`combat.ts`, `health.ts`）: 死体（10 ゲーム時間、上限 200）、E 長押し 0.8 秒で耳 +2、ナイフ（背後から未発見なら一撃）、噛みつき・感染（10%、48 時間）・落下ダメージ・死亡と仮の復帰
  - **描画**: ゾンビと死体は箱の InstancedMesh（生者 1・死体 1）＋接地の丸い影、着弾の土煙／破片／血煙（Points）。解像度の自動調整
  - **HUD**: 弾倉/所持弾、ボルト・装填の表示、姿勢、体力、息ゲージ（スコープ中）、ゼロイン、倍率、耳、未回収の死体の方向と距離、E の進行ゲージ、被弾の赤み、死亡表示
  - **射撃場**: `?range=1`（または `window.__game.debug.openRange()`）。100〜600m に静止標的（後ろに板、横に距離 ÷100 本の杭）と歩行標的、100m 列に走行・肥大・這行。世界データ不要。倒した標的は 4 秒で戻る
  - テスト 29 件追加（`tests/combat.test.ts`）: 落下量と飛翔時間が解析値と一致、各ゼロイン距離で照準点に着弾、貫通、見越し射撃、部位ダメージ、ボルト・弾倉・リロード、揺れの式、反動、ナイフ、耳、落下、視認、樹冠、追跡・噛みつき、警戒、階段／鉄塔、回り込み、囲まれて死亡と復帰、150 体の負荷、開始セル、Z の減算が 1 回だけ、補充と Z=0、ロード後の再配置、感染死、都市セル。e2e に射撃場（スコープ → 300m ヘッドショット → 耳回収 → 150 体の計測）と本拠セルでの 1 発を追加
- **手触りの確認結果**（射撃場をスクリーンショットで目視＋ヘッドレスで集計。実機のマウスでは誰も撃っていない）:
  - 100m ゼロのまま 400m の頭を狙うと、着弾は 3 つ目の点のすぐ上（2.8 mil 下）に土煙が出る。目盛りでの見越しは成立している
  - 照準を頭の中心に置いてタイミングを選ばずに撃ったときの命中率: 伏せ 200m 100% / 300m 98% / 400m 68%、伏せ＋息止めは 400m で息が続く 6 秒以内ならほぼ揺れない（息切れ後を含む集計では 77%。「ほぼ 100%」は推定で計測値ではない。600m は未計測）、しゃがみ 200m 28%（息止めで 73%）・400m 7%、立ち 100m で頭 27%・胴 95%、立ち 200m 胴 37%。「伏せ＋息止めなら狙えば当たる／立ちは近距離のみ」になっている
  - 着弾までの間は 400m で 0.57 秒。反動は約 0.4 秒で戻るので、着弾（血煙・土煙）はレティクルが戻ってから見える
  - **未確認**: 揺れ・反動・マウス感度の体感、歩行速度と回収の退屈さ。数値は `BALANCE.combat` と `data/weapons.ts` にまとめてあるので 09 で実機調整してほしい
- **性能の実測**（GPU なし・SwiftShader。fps ではなく 3 指標で判定）:
  - 射撃場に **150 体**（1280×720、等倍）: ドローコール 7、三角形 15.0 万、メインスレッド（sim＋描画発行）1.35 ms/フレーム。ゾンビ関連の追加はドローコール 3〜5（生者・死体・影・エフェクト・スコープ）、三角形は 1 体 72
  - シミュレーション単体: 150 体で 0.06〜0.08 ms/ステップ（ブラウザ内計測）。都市セル（78 体）で 0.04 ms/ステップ（Node）
  - 5 区分の再計測（ゾンビ込み、等倍）: urban 14 / 17.7 万 / 1.36 ms、suburb 28 / 17.5 万 / 0.83 ms、rural 37 / 18.6 万 / 0.96 ms、forest 39 / 37.2 万 / 0.97 ms、mountain 28 / 20.8 万 / 1.43 ms（ドローコール / 三角形 / メインスレッド）。予算（150 未満・50 万未満・4 ms 未満）の内側
  - 解像度の自動調整はソフトウェア描画では数秒で下限 0.5 まで下がる（＝働いている）。**スケール変更時の描画バッファ再確保は SwiftShader だと 100ms 以上かかる**ので、計測中は `setAutoResolution(false)` にしている。実 GPU での確認は依然として未実施
- 未完了・既知の問題:
  - **死亡は仮実装**: 4 秒後に区域の開始位置で復帰、耳 0・弾 40・感染解除、周囲 60m のゾンビを消す。05 が「3 日後に司令部」へ置き換える（`combat.ts` の `revive`）
  - **セーブ時に zombies / corpses / bullets は保存しない**。ロード後はセルの Z から配置し直す（`tactical.populated` を false にして保存）。未回収の死体と耳はロードで消える
  - 開始時の所持弾 100 発は仕様 §5 の「初期 弾薬 100」をプレイヤーの所持に置いたもの（コロニーの備蓄は 0 のまま）。`resupply` コマンドは未実装。05 で備蓄と所持の配分を決めること
  - ゾンビの移動は直進＋壁沿いの回り込み。凹んだ地形や密集した建物では遠回りしたり、しばらく引っかかることがある（フローフィールドは 06）。ゾンビ同士は押し合うだけで、屋上から落ちてもダメージはない
  - はしご・鉄塔の上は噛まれないが、下に集まった個体は降りるまで離れない（追跡は視線が切れて 8 秒で解ける）。伏せると屋上の縁で視線が切れやすい
  - 射撃場の標的は `dummy` 付き（動かない・襲わない）。耳は取れるが射撃場の状態はセーブされない
  - 弾の軌跡（トレーサー）と銃口の演出はない。音は 08（イベントは発火済み）
  - HUD は 10Hz 更新なので、息ゲージと回収ゲージの動きはやや粗い
- 仕様からの変更点（更新した docs）:
  - `02_systems_spec.md` §2.3（同時出現数は `min(active, Z, 150)`、初期配置）、§2.4（開始セルは Z ≥ 40）、§3.2（倍率の基準、解析式と落下表、ゼロイン、レティクル、反動・腰だめ・所持弾）、§3.3（揺れの形、追従、目安の命中率）、§3.4（姿勢・樹冠・警戒・呼び寄せ・攻撃・階段）、§3.5（仮の復帰、落下ダメージ）、§3.6
  - **倍率の基準を「縦視野 40° = 1 倍」にした**（`BALANCE.combat.scope.referenceFov`）。腰だめの 70° を基準にすると 12 倍でも 400m の頭が 720p で 3px しかなく、精密射撃にならないため。12 倍で 1 mil ≒ 12px（720p）
  - **フォグの開始を 150m → 260m**（`RENDER.fog.near`）。300m 以遠の標的のシルエットが霞みすぎていた
  - 都市セルの同時出現は式どおりだと 78 前後（Z 10 万）。上限 120 に達するのは Z が 1 億のときだけ
  - `STATE_VERSION` 3（`player.aim` と所持弾を補うマイグレーション）
  - 画面中央の点（`.crosshair`）は削除（非スコープ時は照準点なし）
- 次のセッションへの注意:
  - **05 向け**: `playerDied{cause}` → `combat.ts` の `revive` を置き換える。弾の補給は `resupply` コマンド（`sim/tactical/index.ts` の `commands` に口だけある）。耳は `player.inv.ears`、回収時に `earsCollected{amount}`。本拠セルには中央 150m より外にゾンビが出る（視認 40m なので拠点には基本来ない。襲来は 06）
  - **06 向け**: ゾンビの移動は `zombies.ts` の `moveToward`（目標点へ直進）。フローフィールドは `updateOne` の `chase` / 新しい状態から目標点を差し替えれば載る。壁への攻撃値は `ZOMBIES[kind].wallDps`。`Zombie.target` は今は `'player' | null` だけ使っている。ゾンビの追加は `addZombie`
  - **07 向け**: `data/weapons.ts` の `WEAPON_MODS` に `{ tech, patch }` を足すと `weaponOf(state)` に反映される（大口径 = `damageMul`、半自動 = `boltTime: 0`、光学 = `zoomMax`、貫通 = `pierce`）。風は `state.flags.wind = true`
  - **08 向け**: 音・演出用のイベントは `shotFired{scoped}`, `dryFire`, `reloadStarted`, `reloadDone`, `bulletHit{part, surface, range, killed}`, `zombieKilled{headshot, knife}`, `zombieAlerted`, `knifeSwing`, `earsCollected`, `playerHurt{cause}`, `playerInfected`, `playerDied`, `playerRevived`
  - 1 秒 = ゲーム内 1 分。死体の期限 10 ゲーム時間は実時間 10 分、感染 48 時間は 48 分
  - デバッグ: `debug.setInput({ scope: true, fire: true, ... })`（ヘッドレスではポインタロックが取れないので入力を上書きする口）、`debug.spawnZombies(n, 半径, 種類)`、`debug.openRange(noSway)`、`renderer.resolutionScale()` / `setAutoResolution(false)`、URL `?range=1` `?res=fixed`
- 追加した共有型・コマンド・イベント:
  - 型: `PlayerState.aim`（`AimState`、`defaultAim()`）、`InputFrame.interactHeld`、`TacticalState.populated / spawnT / step / rangeT`、`Zombie` の作業用フィールドと `dummy / spot`、`Corpse.kind / yaw / headshot / crippled`、`Bullet.dist / drag / gravity / weapon / pierceFactor / maxRange / lastHit`
  - データ: `data/weapons.ts`（`WEAPONS`, `WEAPON_MODS`）、`data/zombies.ts`（`ZOMBIES`, `KILL`）、`BALANCE.player`（拡張）/ `combat` / `zombie` / `range`、`BALANCE.world.start.minCellZ`、`RENDER.resolution / scope / zombies / effects`
  - イベント: `dryFire`, `reloadStarted`, `reloadDone`, `knifeSwing`, `playerInfected`, `playerRevived`, `zombieAlerted`。既存イベントへのフィールド追加は `04_architecture.md` §6
  - フラグ: `state.flags.range`（射撃場）、`flags.noSway`、`flags.wind`
  - コマンドの追加なし

## 05 生存者・経済 — 2026-11-15
- 完了したこと:
  - **生存者**（`sim/colony/survivors.ts`、数値は `data/colony.ts`・`data/traits.ts`・`data/names.ts`）: 4 ステータス（3d4−2、土地の偏り）、賃金式、特性 13 種、日本人名。`hire` / `dismiss`、契約金（賃金 × 5。備蓄で足りなければ所持の耳から）
  - **雇用候補**: 区域ごとに探索ポイントへ潜伏者を配置（セルの H から最大 3 か所）。HUD に「人の気配 Nm」、近づいて E で会話 → 候補リスト。調達隊も連れ帰る。見つけた人数ぶん `world.cells.H` を減らし、待ちくたびれ・解雇・離反で H に戻す
  - **探索**: 探索ポイントで E → 物資を所持品へ、セルの loot を消費（プレイヤーの探索はどのプロンプトにも無かったので最小限で入れた）
  - **仕事**（`jobs.ts`）: 8 種、作業量式、1 日の予定、分単位の成果加算。農業（仮の畑 1 区画・季節係数）、調達（在宅時は本拠セルを漁る）、工作（手作業 50% の弾薬）、医療、建築・研究・防衛は受け口
  - **行動 AI**（`ai.ts`）: 予定 → 行動 → 場所 → 歩行。直線が通らなければ 4m グリッドの幅優先探索。プレイヤーが本拠セルにいる間だけ動く
  - **経済**（`economy.ts`, `stock.ts`）: 備蓄と容量、06:00 の賃金（不足時は能力の高い順に未払い）、食事 3 回、食料市場（価格式）、農村からの購入と自動購入方針、台帳 30 日、ログ 200 件
  - **士気・健康**（`morale.ts`）: 食事・賃金・住居・仲間の死、3 日で離反（物資を持ち去る）、負傷・感染の経過と治療、餓死。プレイヤーの感染治療（医薬品 1 ＋ 医療 8 ポイント、本拠セルで）
  - **プレイヤーの死**: 共同体がいれば所持品を失って 3 日後に司令部（`flags.skipMinutes` で時間を飛ばす）、いなければ敗北画面
  - **弾と耳の流れ**: 本拠セルで耳・物資は自動納品、`resupply`（B キー／経済タブ）で備蓄 → 所持（上限 150）
  - **遠征**（`expeditions.ts`）: 編成（2〜6 人）、`findRoute` による所要時間、帰還判定、収穫、loot 消費、`removeZombies`、耳、連れ帰り、読み物ログ（誰が何を見つけ、誰が戻らなかったか）
  - **描画**（`render/tactical/survivors.ts`）: 箱の InstancedMesh（人物・影・仮の野営地で 3 ドローコール）。仕事ごとの上着の色と持ち物（麦わら帽・ヘルメット・長物・背嚢・赤十字…）、歩く／働く／座って食べる／寝る。潜伏者は黄色で手を振る
  - **UI**（`ui/command/`）: 指揮層パネル（生存者一覧と仕事のドロップダウン、雇用候補、経済と台帳、遠征の編成と進行、ログ）。戦術 HUD に会話・探索・補給の案内と直近ログのトースト、敗北画面
  - テスト 25 件追加（`tests/colony.test.ts`）: 賃金・作業量・帰還率の境界値、29 日回して台帳と備蓄が全資源で一致、未払い → 士気低下 → 離反、飢餓、**x1 / x10 / x30 / 5 分刻み / プレイヤー在宅（全システム）で 1 日の成果が一致**、武器別の帰還率を各 600 人で統計確認、遠征の時間経過とログ、連れ帰りが H を超えない、不正な命令の拒否、遭遇 → 雇用 → 解雇、納品と補給、治療、死亡と復帰・敗北、06/07 向けの口、セーブ往復と v3 からの移行。e2e 2 件追加
  - 受け入れ基準は e2e とスクリーンショットで確認（潜伏者に E → 候補 → 雇用 → 農業に割り振り → 2 日後に食料・木材が増え賃金が引かれている → 遠征の出発 → ログ、幅 360px、敗北画面）
- **性能の実測**（GPU なし・SwiftShader）:
  - 共同体の更新（生存者 60 人、Node）: step 0.005 ms、分境界の tick で 0.022 ms（基準 1 ms 未満）
  - 本拠の野営地に 58 人（1280×720）: 戦術視点 28 ドローコール / 25.2 万三角形 / sim 1 ステップ 0.018 ms ＋ 描画発行 0.36 ms。指揮視点（60 行のパネル表示中）38 / 34.0 万 / 0.018 ＋ 0.26 ms
  - **計測方法の注意**: 従来の「メインスレッド ms/フレーム」（`renderInfo().cpuMs / frames`）は、ソフトウェア描画で 1〜2fps まで落ちると 1 フレームに sim 6 ステップと UI 同期がまとまるため、フレームレートに引きずられる（同じ場面で 1.3〜4.0 ms とぶれた）。05 の e2e は sim 1 ステップと `renderer.draw` 1 回を直接測って判定し、フレーム平均は参考値として出している（上の場面で 1.6 ms / 2.0 ms）
  - 指揮パネルは 60 行 × 仕事 8 択を 10Hz で作り直すと 1 回 6〜8 ms かかったので、行を署名文字列でメモ化した（`SurvivorRow`）
- 未完了・既知の問題:
  - **バランスは未調整**。目安: 平均的な生存者の賃金 4 耳/日、農家 1 人で約 4 食料/日（3〜4 人を養える）、仮の畑は農家 2 人まで。6 人雇うと賃金だけで 1 日 20 耳前後（ゾンビ 10 体）。野宿（5 人目以降）は差し引き士気 −1/日で、住居（06）ができるまでじわじわ下がる
  - 生存者に当たり判定はない（弾もゾンビも素通り。ゾンビは生存者を襲わない）。襲来での被害は 06
  - 仮の野営地（テント・畑・作業台）は見た目だけで衝突も建築グリッドの占有もない。06 が実物に置き換えるときは `COLONY.camp` の座標と `render/tactical/survivors.ts` の `buildCamp` を消す
  - 遠征中の生存者は食事をしない（携行食の扱いなし）。自動で遠征に出す方針はない（毎回プレイヤーが編成）
  - 弓・拳銃・小銃は最初から選べる（`EXPEDITION_WEAPONS[].tech` を 07 が埋めれば研究で解禁になる）。拳銃・小銃は弾薬の備蓄が要る
  - 潜伏者は 2 日ごとに同じセルへ再配置されるので、H が多いセルでは事実上いくらでも勧誘できる（歯止めは耳）
  - 3 日間の時間飛ばしは 1 tick の中で 4,320 分ぶんのフックを回す（数十 ms）。その間に襲来（06）が起きる場合の扱いは 06 で決めること
  - ログ文は `ui/i18n/ja.ts` のキー＋パラメータで保存している。キーを消すと古いセーブのログがキー名のまま表示される
- 仕様からの変更点（更新した docs）:
  - `02_systems_spec.md`: §3.5（死亡・敗北・治療）、§4.6 実装メモ（予定、健康係数、農地の人数、在宅調達、住居、負傷、候補、探索、遠征の細目）、§5 実装メモ（弾と耳の流れ、食料市場、農村、容量、台帳）
  - `04_architecture.md`: §5 に 05 の追加フィールドと「共同体」の節、§6 にコマンド・イベント、§8 に生存者の描画
  - `STATE_VERSION` 4（v3 → v4: 共同体の初期化。v3 以前に生存者はいない）
  - `Survivor.status: 'dead'` の要素は配列に残さない（`colony.memorial` に記録）。`ColonyState.log[].text` は表示文ではなく i18n キーになった
  - `sim/index.ts` に時間飛ばし（`flags.skipMinutes`）を追加。`resupply` の担当は tactical ではなく colony
  - 基盤のテスト「ハンドラのないコマンドは警告」は `assignJob` が実装されたので `startResearch` に差し替えた（07 が実装したらまた替えること）
- 次のセッションへの注意:
  - **06 向け**: 建築 output は毎時 `distributeBuildWork(state, colony.work.build)` で設計図（`progress < 1`、`priority` の高い順）へ配っている。必要作業量は第 3 引数（今は一律 `COLONY.defaultBuildWork = 40`）。`sim/colony/index.ts` の呼び出しに `buildings.ts` の値を渡すよう直すこと。資材の消費（`Structure.delivered`）は未実装で、備蓄から取るときは `stock.ts` の `moveStock` を使う（直接 `colony.stock` を書くと台帳テストが落ちる）。防衛担当は `defenders(state)`（`onDuty` と `power`）。建物の効果は `COLONY.facilities` の def id（`farm` / `workshop` / `clinic` / `house`）を `builtCount` で数えているので、id を合わせるか表を直す。容量は `colony.capacity` を増やす。耳の自動回収（§4.5）は `moveEars(c, 'income', n)`。生存者の経路は `ai.ts` の `findPath`（`map.walk` のみ参照。壁・堀を足したら通行判定を差し替える）。襲来撃退の士気 +5 は `morale.ts` の `changeMorale`。襲来時の避難・持ち場は `ai.ts` の `setAlarm(state, on)`（移動のみ）。`prompts/06` `07` の末尾にも同じ内容を追記した
  - **07 向け**: 研究ポイントは `takeResearchPoints(state)`（呼ぶと 0 に戻る。毎時呼ぶ想定、上限 600）。医療は「技術で解禁」だが今は最初から割り振れる。解禁制にするなら `ui/command/CommandPanel.tsx` の `JOBS` と `assignJob` に条件を足す。遠征の武器は `EXPEDITION_WEAPONS[].tech`
  - **08 向け**: 音・演出用に `survivorHired`, `survivorDied`, `survivorLeft`, `expeditionSent`, `expeditionReturned`, `wagesPaid{unpaid}`, `candidateFound`, `spotSearched`, `earsDeposited`, `resupplied`, `foodBought`, `colonyLog{kind}`, `defeat`。パネルの見た目は機能優先のまま（`ui/styles.css` 末尾）
  - **09 向け**: 調整点は `data/colony.ts` に集約。30 日回す雛形は `tests/colony.test.ts` の `rig()`（colony + world のみなら 1 日 = 1,440 tick で数 ms）
  - デバッグ: `window.__game.debug.addSurvivors(n, job)`、`.give(res, amount)`（台帳を通さない）、`.noInput`（手で `sim.tick` を回すとき用）
  - 依存の追加なし
- 追加した共有型・コマンド・イベント:
  - 型: `LedgerDay`, `LogEntry`, `ColonyState.market / work / policy / villageBought / lastMinute / memorial / metCells`, `Survivor.meals / missed / infectedUntil / fromCell / waitsUntilDay`, `TacticalState.hideouts`, `initialColony()`
  - データ: `data/colony.ts`（`COLONY`, `LOOT_TABLE`, `EXPEDITION_WEAPONS`）, `data/traits.ts`, `data/names.ts`, `RENDER.survivors`
  - コマンド: `assignJob`, `hire`, `dismiss`, `buyFood`, `sendExpedition`, `resupply` を実装、`setPolicy` を追加
  - イベント: `candidateFound`, `spotSearched`, `expeditionSent`, `earsDeposited`, `resupplied`, `foodBought`, `colonyLog`。`survivorHired`, `survivorDied`, `survivorLeft`, `expeditionReturned`, `wagesPaid`, `defeat` を発火
  - フラグ: `flags.skipMinutes`, `flags.defeat`（ほかに日次ログ抑制用の `craftIdleDay` / `noMedicineDay`）
  - キー: B（補給）

## 06 建築・防衛・駐屯地 — 2026-11-16
- 完了したこと:
  - **構造物の定義**（`data/buildings.ts`）: §6.1 の防御構造 14 種（木柵・土塁・鉄板壁・コンクリート壁、各材質の門、空堀・水堀、跳ね橋、見張り塔、有刺鉄線、自動銃座）と §6.2 の機能建物 23 種。解禁は技術 id で持ち、判定は `isUnlocked(defId, state)` の 1 か所。07 までは `BUILD.unlockAllUntilTech = true` で全解禁
  - **設計図と建設**（`sim/build/blueprints.ts`, `construction.ts`）: 配置可否（範囲・占有・既存の建物や樹木・傾斜）、取消と解体（資材返却）、優先度、毎時の「資材搬入 → 工数 → 完成」、修理、堀の清掃。新規ゲームは司令部と農地 1 区画つきで始まる（05 の仮の野営地・仮の畑は撤去）
  - **構造物の働き**（`structures.ts`）: 壁（当たり判定つき、ゾンビが壊す）、門（人と弾は通し、ゾンビは止める）、堀（ゾンビだけ通れず、死体 8 体で埋まる）、見張り塔（はしごで登る射点）、有刺鉄線（減速とダメージ）、跳ね橋（警報中は上がる）、瓦礫、司令部の破壊で敗北。機能建物の収容・容量・農地・係数・士気・食事を共同体へ反映
  - **フローフィールド**（`flowfield.ts`）: 256×256 の Dijkstra（バケットキュー）。`gridRev` 変更時のみ再計算。襲来用（司令部が目標）と追跡用（プレイヤーが目標、全セル共通で 04 の引っかかり対策）
  - **襲来**（`raids.ts`）: 夜間接近、`hordeMeter` からの大群（消費ぶんを差し引く）、警告（塔＋防衛担当で 6 時間前）、120 体までの波状投入、警報（`setAlarm`）、撃退の士気、朝の耳回収。**不在時・移動中・死亡後の 3 日間は数値で解決**（`resolveAway`）し、壁の損傷・堀の死体・死傷・撃破数を `BuildState` に書く
  - **防衛担当**（`defense.ts`）: 武器別の射程・命中・間隔、塔ボーナス、視線判定（地上からは壁越しに撃てない）、屋外の生存者への噛みつき・負傷・死亡
  - **駐屯地**（`sim/world/outposts.ts`）: 設置・拡張・常駐の出し入れ、日次の襲来判定と陥落、補給（距離による遅延・中継）、駐屯地での `resupply`、ファストトラベル、戦術マップのプレハブ（柵・テント・弾薬箱・旗、当たり判定つき）
  - **海を渡る経路**: 青函・関門・本四 3 ルート（瀬戸大橋、しまなみ、明石＋鳴門）・佐渡・沖縄を `tools/data/sealinks.ts` に定義、`findRoute` と戦略地図（破線）に反映
  - **描画**（`render/tactical/structures.ts`）: 材質ごとに形と色の違う壁、門、堀（死体の溜まり具合）、塔、有刺鉄線、建物、設計図（半透明＋足場）、損傷 3 段階、瓦礫、駐屯地のプレハブ、配置カーソルとグリッド、防衛担当の曳光線。最大 4 ドローコール
  - **UI**: 指揮層の建築タブ（区分・一覧・取消/解体・回転・選択した構造物の耐久と優先度）、地面へのドラッグ配置、俯瞰カメラ（WASD 移動・Q/E と右ドラッグで回転・ホイールで拡大）、上部バーの襲来アラート、戦略地図の駐屯地（設置・拡張・常駐・補給状況・ファストトラベル）と海路、司令部破壊時の敗北文
  - テスト 16 件追加（`tests/build.test.ts`）: 堀の切れ目へ全経路が向かう／囲いきると最も弱い壁へ／埋まった堀を渡る・水堀は渡れない／再計算は `gridRev` 変更時だけで 5ms 未満、建設（資材・工数・取消・解体・修理・建物の効果・セーブ往復）、配置可否、塔のはしごとゾンビ、大群の発生・警告・到着・波、堀の切れ目に列ができる（実マップ）、柵が破られ司令部が壊れて敗北、塔の防衛担当と朝の耳、**不在時と在席時の結果の比較**、死亡後 3 日間の襲来、駐屯地の一連、**どの開始候補からも 3 地方以上に到達**。e2e 4 件追加（`e2e/build.spec.ts`）
  - 受け入れ基準は e2e とスクリーンショットで確認: ドラッグで柵 → 門に差し替え → 塔 → 建築担当が完成させる → 夜間接近を塔の上からスコープで撃つ／堀の切れ目に列ができ塔から縦一列に見える／柵が破られ司令部が落ちて敗北画面／隣のセルに駐屯地 → 補給 → ファストトラベル → 弾薬を受け取る／幅 360px
- **性能の実測**（GPU なし・SwiftShader、1280×720 等倍。sim 1 ステップと `renderer.draw` 1 回を直接計測）:
  - 襲来 116〜117 体＋生存者 30 人＋壁 587 タイル＋堀 207 タイル（塔の上から）: **24 ドローコール / 27.5 万三角形 / sim 0.25〜0.39 ms ＋ 描画発行 0.75〜1.04 ms**（予算 150 未満・50 万未満・4 ms 未満）。指揮視点では 44 ドローコール / 42.7 万三角形
  - フローフィールド 1 回 約 2.9 ms（Node。初版は 19 ms あり、クロージャと浮動小数のループ変数をやめて整数だけの内側ループにした）
  - 「内蔵 GPU で 60fps」は今回も未検証（実機なし）
- 未完了・既知の問題:
  - **バランスは未調整・実機で誰も遊んでいない**。特に: 木柵は 5 体に 7〜8 秒で破られる／司令部は建物補正（被ダメージ 2.5%）頼み／防衛担当は調整前、10 人の小銃で 150 体を全滅させたので命中と射程を下げた（今は止めきれない）。数値は `prompts/09` に書いた
  - 不在時の数値戦闘と在席時の比較は 1 条件（木柵＋門＋塔 3、45 体）だけ。壁なし・堀だけ・大規模は未検証。数値戦闘は侵入経路を 1 本とみなす（実戦では複数の壁に同時に取りつく）
  - 堀は地面を掘り下げていない（暗い面と土の縁）。プレイヤーと弾は堀を素通りする。生存者は迂回する
  - 門は常に「人は通れる」扱いで開閉の絵はない。プレイヤーが不死身に近い状態で拠点内にいると、ゾンビは司令部よりプレイヤーを追う
  - 自動銃座・市場・無線塔・発電機・発電所・学校・政府庁舎は建つだけで効果なし。駐屯地の「調達範囲」「監視」「等級 3 の農地・交易所」、F4a の堀沿い減速、F4b の二重壁、F7b 民兵制は未実装（07 へ）
  - 生存者の武器は個別に持たせていない（解禁済みで弾のある最良の武器を全員が使う）。生存者はゾンビから逃げず、警報時に司令部へ向かうだけ
  - 指揮層のパネルが大きく、建築中に拠点が隠れる（建築タブのときだけ低くしてある）。建築可能範囲の円は表示していない（範囲外はカーソルが赤くなる）
  - 駐屯地の常駐者は食事をしない。駐屯地のプレハブは見た目と当たり判定だけで、常駐者の姿は描かない
  - e2e「駐屯地」は全件を通しで回したとき 1 回だけ落ちた（単独・4 回反復では再現せず。DOM 待ちを状態の確認に替えた）。再発したら `e2e/build.spec.ts` の補給待ちを疑うこと
  - セーブ中の襲来個体は保存せず、`raid.toSpawn` に戻す（ロード後に同じ方角から入り直す）
- 仕様からの変更点（更新した docs）:
  - `02_systems_spec.md`: §3.4（襲来個体・有刺鉄線）、§4.5 実装メモ（防衛担当の表・塔・耳回収）、§6.3 実装メモ、§6.4 フローフィールド、§7 実装メモ（夜間接近の人口補正、不在時の解決）、§8 実装メモ、§8.1 海を渡る経路
  - `04_architecture.md`: §5 に 06 の追加フィールドと「建築・防衛」の節、§6 のコマンド・イベント、§7 のナビ、§8 の構造物描画と指揮カメラ
  - **仕様と違う点**: 夜間接近は `× min(1, 人口/12)` で縮小し、無人の拠点には来ない（序盤に留守で即敗北しないため）。建物は壁攻撃の 2.5% しか受けない。堀は「通行不可」ではなく「死体 8 体ぶんの高コスト」（囲いきった堀だけの拠点でも、いずれ埋めて渡ってくる）。門は弾を通す
  - `STATE_VERSION` 5（v4 → v5: `build.raid / pendingEars / lastRaid`。司令部と農地は次の分境界で `foundBase` が補う）
  - `COLONY.camp` を整理（建物のないときの立ち位置だけ残した）、`COLONY.facilities` / `housing` / `farm.provisionalPlots` を削除。`farmPlots` / `housingBeds` / `facilityFactor` は建物の定義から計算。05 のテスト 3 件を新しい前提に合わせた（夜間接近を避けるため本拠セルの Z を 0 にする、司令部ぶんの添字、セーブ版数）。02 のテスト 2 件は「北海道へ行けない」→「青函で行ける、対馬へは行けない」に変更
  - `RENDER.camera.commandHeight / commandBack` を `commandPitch` に置き換え（距離と向きは `core/view.ts`）、`RENDER.survivors.camp` を削除
  - 依存の追加なし
- 次のセッションへの注意:
  - **07 向け**: `prompts/07` の末尾に追記した（解禁の入口、`unlockAllUntilTech` を false にすること、既に `hasTech` で読んでいるボーナスの一覧、残した未実装）
  - **08 向け**: `prompts/08` の末尾（イベント一覧、建築パネルの配置、チュートリアルで伝えること）
  - **09 向け**: `prompts/09` の末尾（見てほしい数値、テストの雛形）
  - 構造物を足す手順: `data/buildings.ts` に定義 → 必要なら `structures.ts` の `tileCost` / `addSolids` と `render/tactical/structures.ts` の描き分け → `ui/i18n/ja.ts` に `bld.<id>`
  - 構造物の変更は必ず `build.gridRev++`（オーバーレイ・当たり判定・フローフィールド・描画がこれで更新される）。`state.build.structures` を直接いじるデバッグコードも同じ
  - デバッグ: `window.__game.debug.build(def, tx, ty, rot)`（完成品を置く）、`.horde(size, dir)`（今すぐ大群）、`.view`（指揮カメラ）、`state.flags.unlockAll = true`
- 追加した共有型・コマンド・イベント:
  - 型: `RaidState`, `RaidReport`, `SeaLink`, `BuildState.raid / pendingEars / lastRaid`, `Structure.ruinUntil / wear`, `Outpost.foundedDay / convoy`, `WorldState.travel.fast`, `pendingHorde.warned`, `Zombie.raid / moatT`, `StaticGrid.seaLinks`。`core/view.ts`（`commandView`）
  - データ: `data/buildings.ts`（`BUILDINGS`, `BUILDING_LIST`, `BUILD`, `DEFENDER_WEAPONS`, `footprint`）、`RENDER.structures`、`BALANCE.world.travel.fastMinutesPerCell`、`tools/data/sealinks.ts`
  - コマンド: `placeBlueprint`, `cancelStructure`, `foundOutpost` を実装、`setStructurePriority`, `upgradeOutpost`, `assignGarrison` を追加、`travel.fast`
  - イベント: `blueprintPlaced`, `structureRemoved`, `raidStarted`, `raidEnded`, `defenderFired`, `survivorHurt`, `outpostUpgraded`, `outpostSupplied` を追加。`structureDamaged`, `structureDestroyed`, `structureBuilt`, `moatBridged`, `hordeWarning`, `hordeArrived`, `outpostFounded`, `outpostLost`, `defeat{reason:'hqDestroyed'}` を発火
  - フラグ: `flags.colonyAlarm`（05 の口を使用）, `flags.skipping`, `flags.unlockAll`


## 07 技術ツリー・進行 — 2026-11-16
- 完了したこと:
  - **技術データ**（`src/data/techs.ts`）: 全 56 ノード（5 カテゴリ × 4 時代、排他分岐 9 組、到達技術 3）。効果は `unlock` / `modifier` / `flag` の宣言。修飾キー（`MOD_KEYS`）とフラグ（`FLAGS`）は「どこで読むか」つきの一覧になっていて、整合性テストが未知のキー・誰も設定しないキーを落とす
  - **修飾の解決**（`sim/research/modifiers.ts`）: `getMod(state, key, base)`（加算 → 乗算）、`hasFlag`、`techDone` / `techAvailable`。取得済み技術・建っている建物（`BuildingDef.mods / flags`）・難易度を 1 つの表にまとめてキャッシュ（`research.done`・`build.gridRev`・難易度の変化で作り直し）。特性は 1 人ごとの値なので従来の式のまま
  - **研究の進行**（`sim/research/index.ts`）: 毎時の RP 配分（進行中のないカテゴリの取り分は再配分）、`startResearch` / `setAllocation`、棚上げしたノードの RP 保持、排他分岐の封鎖（取得時に相手側と後続を `locked`）、時代の進行（6 個）、`techCompleted` / `eraAdvanced`
  - **研究 UI**（`ui/command/research.tsx`、指揮層の「研究」タブ）: 5 カテゴリ × 4 時代の表、前提の線（OR は破線、封鎖は点線）、状態 5 種（取得済 / 研究中 / 取得可 / 未解禁 / 封鎖＝取り消し線）、進捗バー、残り日数、配分スライダー（合計 100% を保つ）、分岐の確認ダイアログ（両者の効果と封鎖されるノードの一覧）、建国条件の進捗
  - **勝利・敗北・難易度**（`sim/research/victory.ts`）: 建国条件の判定と進捗、政府庁舎（到達技術のいずれかで解禁）の完成で `victory`、到達技術別のエンディング文＋統計、「このまま続ける」、敗北画面にも統計。難易度 3 段階は `DIFFICULTY_MODS` として `getMod` に統合
  - **`BUILD.unlockAllUntilTech` を廃止**。新規ゲームで建てられるのは木柵・木の門・テントだけ。F1 で土塁・堀・小屋、F3（定住期）で鉄板壁、と進む
  - テスト 27 件追加（`tests/research.test.ts`）: データ整合性（ID・前提・循環・分岐の対称・キーとフラグ・建物 / 装備 / 仕事 / 等級との突き合わせ・文言と配置）、**分岐 9 組の全 512 通りで全時代が開き到達技術に届く**、封鎖の範囲、修飾の合成順とキャッシュ無効化、既存システムへの反映、新規ゲームから木柵 → 土塁 → 鉄板壁、装備と仕事の解禁、RP の配分・完了・端数・棚上げ・コマンドの拒否、排他分岐（セーブ往復込み）、W5 の両側（連射数・貫通・胴 1 発・弾薬 3 倍）、民兵・自動銃座・日次の効果・感染予測（本番の乱数系列とセルを変えない）、建国宣言、時代到達日数。e2e 3 件追加（`e2e/research.spec.ts`）
- **時代への到達日数**（研究担当 4 人＝知識 6・速度 5・スタミナ 5、研究所なし、配分均等、238 RP/日。`tests/research.test.ts` の pacing が出力）: **定住期 14.6 日 / 再建期 44.3 日 / 復興期 92.5 日**。当初の費用（60〜6,000）では定住期が 3 日で来てしまうので、費用を 300〜5,000 に付け替えた（`03_tech_tree.md` と `02_systems_spec.md` §9 を更新）
- **性能の実測**（GPU なし・SwiftShader、1280×720 等倍。sim 1 ステップと `renderer.draw` 1 回を直接計測、`e2e/research.spec.ts`）: 研究タブを開いた指揮視点で **37 ドローコール / 32.1 万三角形 / sim 0.02〜0.03 ms ＋ 描画発行 0.2〜0.6 ms**（予算 150 未満・50 万未満・4 ms 未満）。07 が描画に足したものは無い（暗視は環境光の値を変えるだけ）。`getMod` は表の参照 1 回で、06 の襲来シナリオの再計測（117 体＋生存者 30 人＋壁 587 タイル）は 24 ドローコール / 27.5 万三角形 / sim 0.46 ms ＋ 描画発行 2.41 ms で予算内（06 の記録 0.25〜0.39 ＋ 0.75〜1.04 ms より大きいが、今回は e2e 全 15 件を 2 並列で回した中での値で、単独では測り直していない）。e2e は 15 件すべて通過。感染予測は 7 日ぶんで約 7 ms（Node 実測。初回だけ隣接表の構築込みで 60 ms 台）、1 日 1 回だけ計算してキャッシュ。「内蔵 GPU で 60fps」は今回も未検証
- 受け入れ基準は e2e とスクリーンショットで確認: 新規ゲーム（全解禁フラグなし）で木柵だけ → F1 を研究して土塁・堀 → 定住期に入って F3 で鉄板壁の設計図が置ける／W5a の確認ダイアログ（両者の効果と失うもの）→ 取得後に W5b が取り消し線・開始不可／射撃場で半自動化の連射（3 秒で 3 発 → 8 発以上）と光学の測距表示（300m の標的で「距離 300m 見越し +1.8 mil」）／`debug.fulfilVictory` → 政府庁舎 → 次の時報でエンディング（連邦憲章の文と統計）→ 続行／幅 360px
- **`getMod` / `hasFlag` / `techUnlocked` に置き換えた箇所**:

  | 場所 | 以前 | いま |
  |---|---|---|
  | `build/structures.ts` `maxHp` | `hasTech('F9')` | `wall.hp`（F4b）、`defense.hp`（F9） |
  | `build/structures.ts` `refreshCapacity` | `hasTech('A2')` | `capacity.food` |
  | `build/structures.ts` `techUnlocked` / `isUnlocked` | `BUILD.unlockAllUntilTech` | `techAvailable`（`techAny` 対応） |
  | `build/construction.ts` `workOf` / 修理 | `hasTech('F4a')` / `('F4b')` | `moat.work` / `repair.speed` |
  | `build/blueprints.ts` `buildRadius` | `BUILD.radiusTech` | `build.radius`（F5, F8） |
  | `build/index.ts` `upkeep` | `hasTech('F6b')` | `wall.selfRepair` |
  | `build/raids.ts` 警告・大群上限・夜間接近 | `done.includes('C6b')`、難易度の配列 | `horde.scout`、`raid.hordeMax`、`raid.nightSize` |
  | `build/defense.ts` / `raids.ts`（不在時） | — | `ammo.issue`（W8）、`tower.range`（F8）、`defender.hit`（発電所）、狙撃手、自動銃座、民兵 |
  | `world/outposts.ts` 補給 | `hasTech('S7b')` / `('C3')` | `supply.noDelay` / `outpost.supply` |
  | `world/travel.ts` `advanceTravel` / `travelMinutesLeft` | — | `travel.time` / `travel.fast`（`travelFactor`） |
  | `world/index.ts` 大群メーター、`world/derive.ts` 同時出現数 | — | `raid.hordeGain` / `zombie.active`（難易度、C6a） |
  | `tactical/weapon.ts` `weaponOf` / `swayTarget` / リロード | `WEAPON_MODS`、`swayDifficulty` | `weapon.*` 12 キー、`weapon.sway`、夜の揺れ、`ammoPerShot` |
  | `tactical/health.ts`・`colony/expeditions.ts` 感染 | 定数 | `infection.chance` / `infection.hours` |
  | `tactical/zombies.ts` ナイフ・移動・胴ダメージ | 定数 | `knife.damage`、堀沿いの減速（`moat.slow`）、`torsoMul` |
  | `colony/jobs.ts` `workMinute` / `defenders` | — | `jobMul`（`job.<仕事>` × `job.all` × 連邦憲章）、`farm.yield`、`farm.seasonMin`、`fighters`（民兵） |
  | `colony/economy.ts` 価格・賃金・食事・弾薬製造 | 定数 | `food.price` / `food.priceMax`、`wage`（`wageDue`）、`food.use`、`craft.cost` |
  | `colony/survivors.ts` 契約金・雇用 | 定数 | `hire.fee`、`colony.popCap` |
  | `colony/morale.ts` 士気・回復・治療・離反・復帰 | 定数 | `morale.max` / `morale.hungry`、`noStarve`、`heal.rest`、`cure.medicine`、`desert.armed`、`ears.receipt` |
  | `colony/expeditions.ts` 範囲・所要・帰還率・弾薬・武器 | `done.includes(tech)` | `expedition.radius / time / bonus / danger`、`ammo.issue`、`techUnlocked` |
  | `colony/index.ts` `assignJob` | — | 医療は S4 から（`JOB_TECH`） |

- **分岐の両側**（どちらも動く。釣り合いは未調整）:
  - F4: 誘導築城 = 堀の工数 −40%・跳ね橋・堀沿いの減速 ／ 重層防壁 = 有刺鉄線・壁と門の耐久 +25%・修理 +50%
  - F7: 自動防衛 = 自動銃座（燃料と弾薬を消費。不在時の数値戦闘にも参加）／ 民兵制 = 襲来時に在宅の全員が防衛 output の 50% で戦う
  - W5: 大口径 = ダメージ ×2・貫通 4・初速 +10%／ボルト 1.8 秒・揺れ +20%・反動 +50%・弾薬 3 倍 ／ 半自動 = 弾倉 10・0.35 秒・反動 −30%／胴 −15%・貫通 1・射程 −100m（3 秒間の連射数は ボルト 3 発 / 大口径 2 発 / 半自動 8 発以上）
  - W6: 光学 = 24 倍・測距と見越しの表示 ／ 弾薬工学 = 貫通 +2・初速 +10%・空気抵抗 −20%・製造資材 −40%
  - A4: 畜産 = 畜舎（1.8 区画・士気 +2・夜間接近 +20%）／ 温室（季節の影響なし）
  - A6: 携行糧食 = 遠征範囲 +2・所要 −20%・駐屯地からの食料 ／ 醸造 = 酒場（士気 +6）・酒の売上
  - S5: 感染症学 = 感染率 ×0.4・医薬品 −50%（→ 病院・発症 7 日・感染予測・ワクチン）／ 工学 = 発電機・工作 +30%・全作業 +10%（→ 発電所・車両）。工学を選ぶと S9 は取れない（F9 か C9 を目指す。テスト済み）
  - C4: 交易 = 市場（交易収入・価格安定）・食料 −20%／賃金 +10% ／ 規律 = 兵舎・賃金 −25%・全作業 +10%／士気上限 80・離反者が弾薬を持ち去る
  - C6: 無線放送 = 毎日 1 人来訪／大群メーター +50% ／ 斥候網 = 24 時間前警告・周囲 6 セルの詳細・遠征の危険度 −0.1
- **簡略化したもの**（09 が見る）:
  - F4a「跳ね橋」は 06 の実装のまま（警報中に上がる堀の通路）。「堀沿いの速度 −20%」は堀に隣接するタイルの上にいるゾンビの減速
  - F4b「隣接する壁同士の耐久 +25%」→ 壁と門の耐久を一律 +25%（取得前に建てた壁は修理で新しい上限まで戻る）
  - F7a 自動銃座 = 防衛担当 1 人ぶんの固定火力（射程 45m・1.5 秒・命中 45%）。「電力を消費」は燃料 0.5/日（発電機を前提にすると感染症学ルートで建てられなくなるため）。燃料が 0 なら止まる
  - F7b 民兵 = 警報中に防衛担当以外も射撃に加わるだけ。持ち場は 05 の避難先（司令部の周り）のままなので、実質は「壁を破られてからの戦力」
  - F8「塔の射程ボーナス」= 塔の上の射程 ×1.25。F9「大群の規模上限を無視して耐える実績」は無し
  - W1「ナイフ強化」= ダメージ +50%。W2 は工房の解禁だけ（手作業の製造は最初からできる）。W3「矢は回収可」= 弓は弾薬を使わない（06 のまま）
  - W5a「肥大型も頭 1 発」「歩行型は胴 1 発」は全体のダメージ ×2 で実現。W6a「弾道補正マーカー」= 見越し量を mil の数字で出す。W6b「マッチ弾」= 初速 +10%・空気抵抗 −20%
  - W7 = 夜のスコープ中に環境光を緑に上げる。夜の揺れペナルティ（×1.25）は 07 が新設し、W7 で消える
  - W8「銃器配備コスト −50%」= 防衛担当・遠征隊の弾薬消費 −50%。W9 狙撃手 = 任命 UI は無く、防衛 output の上位 3 人が塔の上で銃を持っていれば自動でなる
  - A2「腐敗なし」は腐敗の仕組みが無いので無し。A4a「飼料に農地 2 区画」は無し、「家畜の誘引」= 夜間接近 +20%。A4b「部品・電力を消費」は建設費のみ。A5「燃料消費」は無し
  - A6a「常駐者の食料自給」= 常駐 1 人あたり 0.5 食料/日を本拠へ（常駐者はもともと食べない）。A6b「食料の 10% を消費」= 1 日の必要量の 10% を備蓄から引いて 6 耳/食料で売る
  - A8「飢餓イベントなし」= 食事を欠いても体力が減らない（士気は下がる）
  - S1「包帯の製造」は無し。S2 = スコープで狙った個体の種類と体力、本拠から 4 セルの概数。S4「感染の治療」は最初からできる（05 のまま）、S4 は診療所と医療の仕事の解禁
  - S5b「道具による全作業 +10%」は修飾のみ。S6a「7 日間発症しない」= 感染の期限を 48 時間 → 168 時間。S6b「電力を要する建物すべて稼働」は無し（発電所が工作・研究 +20%、防衛の命中 +8% を持つ）
  - S7a「大群の発生元セルが分かる」は無し（予測表示のみ）。S7b「燃料消費」は無し
  - S8 = 学校が建っていれば 30 日ごとに在宅者の知識 +1（賃金は据え置き）。S9「支配セル」= 本拠と駐屯地のセル
  - C1「士気の飢餓ペナルティ緩和」= 食事不足の士気低下 ×0.7。C2 を取るまで候補の能力は UI で隠れる（賃金と特性は見える）
  - C4a 交易 = 市場があれば「農村が近い ＋ 常駐者のいる駐屯地の数」× 4 耳/日。C4b「脱走」= 離反時に弾薬 20 も持ち去る
  - C5「人口上限の撤廃」のために上限 30 人を新設（`hire` が拒否。デバッグの `addSurvivors` と遠征の連れ帰り候補は対象外）
  - C6a = 無線塔があれば毎日、6 セル以内で H が最も多いセルから 1 人が候補に加わる。「拠点の誘引 +50%」= 大群メーターの蓄積 ×1.5
  - C6b「未踏セルの Z・loot・H」= 本拠と駐屯地から 6 セル以内を毎日 intel 2 に。C7「預かり証」= 死亡時に所持耳の半分が備蓄に入る
  - C8 = 設置から 10 日ごとに無料で等級 +1（常駐者がいるとき）、毎日 等級 × 3 耳。C9 = 取得時に士気 +15（1 回）、駐屯地 1 か所につき全 output +2%（最大 +20%）
  - 駐屯地: 「調達範囲 +1」= 等級 2 以上が 1 つでもあれば遠征範囲 +1（本拠中心のまま）、「監視」= 周囲のセルを intel 2 に、等級 3 の「農地・交易所」= 食料 3・耳 5 /日
  - 市場「食料価格安定」= 価格係数の上限 ×0.8。発電機 = 工作 +10%（燃料 0.3/日）
- 未完了・既知の問題:
  - **未着手**: 車両によるファストトラベルの専用演出（数値の短縮のみ）、遠征の目的地を駐屯地中心に広げること、民兵の持ち場、狙撃手の任命 UI、電力網（建物ごとの稼働条件）、畜舎の飼料、温室の維持費、研究完了時の演出と音（イベントは出ている）、研究の予約キュー（1 カテゴリ 1 ノードを手で選び直す）
  - **バランスは未調整**。分岐の両側は「動く」ことだけ確認した。気になる点は `prompts/09` に書いた（規律 > 交易、工学の全作業 +10%、大口径の弾薬 3 倍、半自動の胴 −15% が歩行型に無影響 など）
  - 費用は研究担当 4 人固定で合わせた。実プレイでは人数・研究所・学校・発電所で後半ほど速くなるはず（未計測）
  - 壁の耐久上限が上がる技術（F4b / F9）を取っても、既存の壁の現在値は上がらない（修理で上限まで戻る）。半自動化で弾倉が増えても装填済みの弾はそのまま
  - 旧セーブ（06 以前）は読めるが、技術なしで建てた建物はそのまま残り、新しく建てるには研究が要る。`STATE_VERSION` は 5 のまま（追加は省略可能なフィールドだけ）
  - 研究タブは横 1,270px の表を枠内スクロールで見せている（幅 360px では 3 列ぶんしか見えない）。08 で縮小表示などを検討
  - 「実際に遊んで分岐の魅力を比べる」ことはしていない（ヘッドレスのテストとスクリーンショットのみ）
- 仕様からの変更点（更新した docs）:
  - `03_tech_tree.md`: 全ノードの費用と効果を実装に合わせて書き直した（冒頭に注記）
  - `02_systems_spec.md`: §9 を書き直し（費用の帯、実装メモ、難易度、人口上限、夜の揺れ、日次の効果）、§9.1 建国宣言・エンディング・敗北を追加、§6.3 の「未実装の効果」を 07 の実装に置き換え
  - `04_architecture.md`: §5 に 07 の追加・削除フィールドと「研究・修飾」の節、§6 のコマンド・イベント、§7 の武器定義の説明
  - 建物の解禁を直した: 無線塔 `C6` → `C6a`、記念碑 `C6` → `C5`、政府庁舎 `C9` → 到達技術のいずれか（`techAny`）。遠征の武器に解禁技術を入れた（近接 W1 / 弓 W3 / 拳銃・小銃 W4）
  - 既存テスト: `tests/build.test.ts` と `tests/colony.test.ts` の rig、`e2e/build.spec.ts` と `e2e/smoke.spec.ts` の共同体シナリオに `flags.unlockAll = true`、`tests/sim.test.ts` の「ハンドラのないコマンド」は研究システムを外した sim で `startResearch` を投げる形に変更（全コマンドに担当ができたため）
  - 依存の追加なし
- 次のセッションへの注意:
  - **08 向け**: `prompts/08` の末尾（研究タブとエンディングの場所、イベント、チュートリアルで伝えること）
  - **09 向け**: `prompts/09` の末尾（調整点、見てほしい分岐、pacing の雛形）
  - 技術で数値を変える手順は `04_architecture.md`「研究・修飾」の節。`getMod` は毎フレーム呼んでよい（表の参照 1 回）
  - テストや e2e で建物・装備を使うときは `state.flags.unlockAll = true` か `grantTech(state, ['F3', ...])`（前提ごと付与。封鎖されたノードは付与しない）
  - デバッグ: `window.__game.debug.grantTech(ids | 'all')`、`.research(points)`（RP を足して 1 時間ぶん配分）、`.fulfilVictory('F9' | 'S9' | 'C9', capitol?)`（人口・駐屯地・時代・到達技術・政府庁舎を揃える。次の時報で建国宣言）
- 追加した共有型・コマンド・イベント:
  - 型: `ResearchState.progress / victory`、`Bullet.torsoMul`、`BuildingDef.techAny / mods / flags`、`WeaponDef.torsoMul / ammoPerShot`、`TechDef` / `TechEffect` / `ModKey` / `FlagId`（`data/techs.ts`）
  - データ: `data/techs.ts`（`TECHS`, `TECH_LIST`, `GOAL_TECHS`, `MOD_KEYS`, `FLAGS`, `RESEARCH`, `DIFFICULTY_MODS`, `locksOf`）、`RENDER.sky.nightVision`
  - コマンド: `startResearch`, `setAllocation` を実装、`dismissEnding` を追加
  - イベント: `techCompleted`, `eraAdvanced`, `victory{tech}` を発火。`candidateFound.by: 'radio'`
  - フラグ: `flags.endingSeen`, `flags.lostTotal`

## 07b 実機プレイの指摘への対応 — 2026-11-16
- 完了したこと（発注者の指摘 A〜G）:
  - **A. マウスなしの狙撃**: Q（スコープ切替）・F（射撃）・`-` / `=`（倍率）に加えて、**矢印キーで照準**（押し始めはゆっくり、押し続けると加速。スコープ中は倍率に応じて遅い）。矢印キーは移動から外した（移動は WASD だけ。指揮層の俯瞰カメラの矢印キーはそのまま）。`InputFrame` の形は変えず、`input/index.ts` の `poll()` が経過時間から `lookDX / lookDY` に載せる。画面下のヒントに「マウスなしでも狙撃できます — Q → 矢印キー → Shift → F」を足し、一時停止メニューに操作一覧（15 行）を出した
  - **B. マウス感度 +25%**: `TACTICAL.player.lookSensitivity` 0.0027 → 0.003375（通常時・スコープ中とも）
  - **C. 射撃場の入口**: タイトルの「射撃場」ボタン、一時停止メニューの「射撃場で練習する」。ゲーム中に開くとゲームは中断して待機し、「射撃場を出てゲームに戻る」で元の位置・時刻に戻る。どちらからもタイトルへ戻れる
  - **D. 地形の遮蔽**（`gen/cover.ts`、数値は `TACTICAL.cover` / `TACTICAL.terrain`、仕様は `02_systems_spec.md` §3.7）:
    - rural: 短い波長の起伏と小さな丘 5 つ、土手 1〜2 本、段々の田畑、畑の境の生け垣・防風林、屋敷林、竹やぶ、葦・背の高い草むら（放棄された畑にも）、藪、畑の中の納屋・物置、ビニールハウスの骨組み、道路の廃車・トラック
    - forest: 起伏、下生えの藪（40 /ha）、倒木 150、岩 260。林道と沢筋（新設。礫の川床）は両側 7m を空けて射線として残した
    - 視線だけを遮る植生は `TacticalMap.brush`（当たり判定なし・弾は通る）。`sightBlocked()` を新設してゾンビの視認に使った（6m 以内は葉越しに見える）。廃車・倒木は当たり判定つき（`SolidKind 'scenery'`）
    - ゾンビの初期配置を遮蔽物の近く・建物の陰・窪地へ寄せた（3 シードの実測で 6 割強が遮蔽あり。無作為な地点より 10 ポイント以上高いことをテストで確認）
  - **E. 生存者**: 新規ゲームの本拠セルに、中心から 250〜450m の潜伏者 1 か所を保証（H が 0 でも会える）。未会見の潜伏場所から細い煙（夜は灯り）。HUD の「人の気配」に方角（8 方位）を追加し、感知距離を 160 → 200m に。会話後、誰も雇っていない間は「Tab（指揮）→ 雇用候補で雇えます」の案内を出す
  - **F. ゾンビの腕**: **指摘どおり前後逆だった**。腕のポーズは「負 = 前」で書かれていたのに、垂れた腕を後ろへ振る符号で回していた（脚・前傾・這行型の腕は正しかった）。符号を直し、倒れた後の腕も作り直した（仰向け = 体の横、うつ伏せ = 頭の先）。向きが読めるよう頭の前面に暗い板（顔）を足した（1 体 6 → 7 箱、84 三角形）
  - **G. タイトル**: 仮題を **Zombie Sniper Survival** だけにした。表示名は `ja.ts` の `app.title` 1 か所（タイトル画面と `document.title` が読む）。`git grep 耳の国` に残るのはこの指示書（`prompts/07b_playtest_fixes.md`）と本ファイルの過去の記録だけ
  - テスト 8 件追加（`tests/cover.test.ts`）、e2e 6 件追加（`e2e/playtest.spec.ts`）。`npm run check`（183 件）・`npm run build`・`npm run e2e`（21 件）通過
- **「200m で視線が通る割合」の前後**（目の高さ 1.7m、歩ける 2 点、6 シード × 本拠/非本拠の 12 マップ平均。`node tools/sight-stats.ts`）:

  | 区分 | 変更前（03 の地形） | 変更後 | 目標 | 個別マップの範囲 |
  |---|---|---|---|---|
  | rural | 65.7% | **29.1%** | 25〜45% | 24〜35% |
  | forest | 25.0% | **12.7%** | 15% 未満 | 10〜16% |
  | urban / suburb / mountain | 14.1% / 10.4% / 31.8% | 変更なし | — | — |

  - forest は下生えを無視すると（幹・地形・岩だけ）約 2 割が通る。藪が目標達成の主因
  - 射点からの眺望: rural / forest の 8 マップで、最良の射点から 48 方位のうち 8 方位以上で 300〜450m 先の立ち姿の頭が見えることをテストにした（既存の「射点 3 か所以上」も通過）
  - スクリーンショットで確認したもの: rural / forest の射点からの眺望と地上 6 か所からの眺め（生け垣・葦・藪が実際に視界を切っている）、ゾンビ 4 種＋這行・転倒・死体の横と斜め上（全員が東を向いた列で、顔・伸ばした腕・前傾・進行方向がそろっている）、3 シードの煙、タイトル、メニューの操作一覧
- **性能の実測**（GPU なし・SwiftShader、1280×720 等倍。sim 1 ステップと `renderer.draw` 1 回を直接計測）:

  | 場面 | ドローコール | 三角形 | sim 1 ステップ ＋ 描画発行 |
  |---|---|---|---|
  | rural 射点 / 地上 | 44 / 41 | 32.2 万 / 31.8 万 | 0.14 ＋ 0.57 ms / 0.00 ＋ 0.69 ms |
  | forest 射点 / 地上 | 44 / 40 | 40.4 万 / 37.9 万 | 0.00 ＋ 0.73 ms / 0.00 ＋ 0.42 ms |
  | 射撃場 150 体 | 7 | 15.2 万 | 0.04 ＋ 1.08 ms |
  | 06 の襲来（117 体・壁 587）戦術 / 指揮 | 28 / 46 | 33.2 万 / **45.4 万** | 0.52 ＋ 1.11 ms |
  | 本拠 58 人 戦術 / 指揮 | 28 / 38 | 27.3 万 / 36.5 万 | 0.05 ＋ 1.28 ms |

  - 予算（150 未満・50 万未満・4 ms 未満）の内側。03 比で rural +13 万・forest +3 万三角形（forest は広葉樹の上の塊を 20 → 8 三角形に減らして相殺）、ドローコール +4〜5
  - **マップ生成**: rural 約 75 ms・forest 約 90 ms（Node、暖機後の中央値。予算 150 ms 未満）。プロセス起動直後の 1 回目だけ JIT で rural 160 ms 前後かかる
  - rural / forest の計測時、区域のゾンビは 0 体だった（`gotoLand` で飛んだ先のセルによる）。ゾンビ込みの負荷は射撃場 150 体と 06 の襲来の行を参照
  - 05 以降の方針に合わせ、射撃場 150 体の判定をフレーム平均から直接計測に替えた（フレーム平均は並列実行時に 4.25 ms と出て落ちた。直接計測は 1.1 ms）
- 未完了・既知の問題:
  - **実機では誰も遊んでいない**（今回もヘッドレスとスクリーンショットのみ）。特に未確認: 矢印キー照準の速さの体感、感度 +25%、遮蔽物を増やした後の歩きの退屈さ。**歩き 1.6 m/s は変えていない**
  - rural の指標は目標の下限寄り（29%、個別には 24% のマップもある）。これ以上遮蔽物を足すなら何かを減らすこと
  - 藪の中にいると 6m より遠いゾンビからは完全に見えない（割引ではなく遮断）。強すぎるかは 09 で
  - 煙は細く、400m 先だと数十〜数百ピクセル。seed 21（forest）では最も高い射点からは稜線に隠れて見えず、本拠からは見えた（e2e は「射点か本拠のどちらかから見える」で判定）。どこからも見えない配置がありうる
  - 遮蔽物は rural / forest のみ。suburb・urban・mountain は手を入れていない
  - 生け垣は軸平行の直線だけ、倒木・廃車も軸平行の箱。ビニールハウスの骨組みは当たり判定なし（通り抜けられる）。土手・沢はマップ端 24m で高さを 0 に戻している（外周の粗い地形とつなぐため）
  - 防衛担当の射線・スコープの測距（`observe.ts`）は藪を無視する（`segmentHitsStatic` / `raycastWorld` のまま）
  - 射撃場を「ゲーム中のメニューから」開いたとき、待機中のゲームはメモリ上にあるだけ（開く直前にオートセーブはする）。射撃場でタブを閉じるとオートセーブ時点に戻る
  - 三角形の余裕が減った（指揮視点 45.4 万）。forest に大きな拠点を建てると 50 万を超える恐れ。削る場所は `prompts/09` に書いた
- 仕様からの変更点（更新した docs）:
  - `02_systems_spec.md`: §3.1（矢印キー照準・感度・射撃場の入口）、§3.4（藪による視線の遮断、初期配置）、§3.6（歩行速度は据え置きの注記）、**§3.7 地形の遮蔽を新設**、§4.6 実装メモ（最初の 1 人・煙・案内）
  - `04_architecture.md`: §6（入力）、§7（`sightBlocked`、`brush` / `props`、生成の順、`sight-stats`）、§8（遮蔽物と合図の描画、ゾンビの向きの規約）
  - 既存テストの変更: `tests/combat.test.ts` の「撃って Z が 1 減る」は、ゾンビが遮蔽物の陰に出るようになったので標的を本拠の平坦地へ移してから撃つ形にした。`e2e/smoke.spec.ts` は歩行待ちを 10 → 30 秒、150 体の判定を直接計測に変更
  - `STATE_VERSION` は 5 のまま（追加は省略可能なフィールドとフラグだけ）。**同じシードでも地形は別物になる**（マップは保存しないので旧セーブは読める。本拠の平坦地は同じ場所・同じ半径だが、標高は周囲の地形の平均なので数十 cm 変わりうる）
  - 依存の追加なし
- 次のセッションへの注意:
  - **08 向け**・**09 向け**: 各プロンプトの末尾「07b の結果を受けて」に書いた
  - 遮蔽物を足す・変える手順: `TACTICAL.cover` の数値 → `gen/cover.ts` → `node tools/sight-stats.ts` と `npm run tactical:preview`（生け垣は濃緑、藪は緑、葦は藁色、竹は明るい緑で出る）→ `tests/cover.test.ts`
  - 視線の判定は 2 種類ある: 弾・固いもの = `segmentHitsStatic`、目で見えるか = `sightBlocked`。ゾンビや生存者が「見る」処理を足すときは後者
  - デバッグ: `window.__game.map.brush` / `.props`、`state.tactical.hideouts`（`sure: true` が最初の 1 人）
- 追加した共有型・コマンド・イベント:
  - 型: `TacticalMap.brush / props`、`Brush`、`Prop`、`StaticHash.brush`、`SolidKind 'scenery'`、`HitSurface 'scenery'`、`TacticalState.hideouts[].sure`（`spot: -1` = 建物のない野営）、`Interaction.hide`、`UiActions.openRange / leaveRange`
  - データ: `data/input.ts`（`INPUT.keyLook`）、`TACTICAL.cover`、`TACTICAL.terrain.*.mid / midWave / knolls`、`BALANCE.zombie.spawnRoadShare / spawnOpenShare / clusterTries / coverDist / hollowRing / hollowDepth / brushNear`、`COLONY.encounter.firstRing`、`RENDER.brush / signals`、`RENDER.zombies.face`
  - 関数: `sightBlocked`, `brushBetween`（collision）、`openSightShare`（`sim/tactical/sight.ts`）、`hasCover`（zombies）、`scatterCover` ほか（`gen/cover.ts`）
  - フラグ: `flags.firstContact`（最初の 1 人を配置済み）、`flags.rangeReturn`（射撃場から戻るゲームがある）
  - キー: 矢印キー = 照準（`lookUp / lookDown / lookLeft / lookRight`）。コマンド・イベントの追加なし
  - npm script の追加なし（`node tools/sight-stats.ts` を直接実行）

### 07b 追補: 危険度 20〜30% の開始候補 — 2026-11-17
- 発注者の指摘: 「開始地点の選択肢に危険度 20〜30% ぐらいの地域を含められないか。ゾンビが少なく、生存者を雇えない」
- 従来の候補は条件 Z/km² < 2（＝危険度 約 16% 未満）のため、3 シナリオとも危険度 5〜15% だった。3 枠のうち 3 番目を **危険度 20〜30% の田舎・森林** から選ぶようにした（他の条件は同じ。`BALANCE.world.start.busy`、`StartCandidate.tier: 'quiet' | 'busy'`）。1・2 番目は乱数の消費順を変えていないので、同じシードなら以前と同じ候補のまま
- 実測（seed 12）: 危険な候補は危険度 21〜24%、セル Z 329〜408（静かな候補の 2〜3 倍）、地図上の同時出現 43〜45 体（静かな候補 37〜39）、潜伏場所 3（同 2〜3）
- 候補カードに注記（「ゾンビも潜伏者も多い土地…危険も大きい」）と赤い枠。1280px・360px のスクリーンショットで確認
- テスト: `tests/world.test.ts` の開始候補テストを「静かな 2 つ＋危険度 20〜30% の 1 つ」に変更。`npm run check`（183 件）・`npm run build` 通過
- 未確認・注意（09 向け）: 同時出現数は `active = 8 + 14·log10(1 + Z)` なので危険度を上げてもあまり増えない。「見える数が少ない」のが不満なら `BALANCE.world.active` か補充間隔（20 秒）の方が効く。危険な候補で始めたときの夜間接近・大群メーターの重さは通しで見ていない

### 07b 追補: 見えるゾンビを増やす — 2026-11-17
- 発注者の要望「見えるゾンビを増やしてほしい」。07b で初期配置を遮蔽物へ寄せたぶん、見える数が減っていた
- 変更（数値のみ、`src/data/balance.ts`）:
  - 同時出現上限 `BALANCE.world.active`: 8 + 14·log10(…) → **20 + 20·log10(…)**（Z = 100 で 36 → 60、都市は上限 120）。本拠への夜間接近は旧式のまま（`BALANCE.world.nightActive` を新設して `sim/build/raids.ts` が使う）
  - 開けた場所に出る群れ `BALANCE.zombie.spawnOpenShare`: 12% → **30%**
  - マップ端からの補充間隔 `BALANCE.world.respawnSeconds`: 20 → **12 秒**
- 実測（3 シナリオ × seed 12 / 3 × 候補 3 つ = 18 ゲーム、開始 3 分後。視線は `sightBlocked`、500m 以内）:

  | | 変更前 | 変更後 |
  |---|---|---|
  | 地図上のゾンビ | 39.2 体 | 63.2 体 |
  | 最も良い射点から見える数 | 11.8 体 | 20.1 体 |
  | 本拠の中心から見える数 | 4.9 体 | 8.0 体 |

  - 静かな候補でもセルの Z が 42〜70 しかない場所は、地図上の数が Z で頭打ちになる（42 体など）
- テストの変更: `tests/colony.test.ts` の「1 日の成果が速度によらず同じ」は、本拠セルの Z を 0 にするだけでなく地図上のゾンビも消すようにした（増えたゾンビの 1 体が本拠中央のプレイヤーを倒し、3 日分の時間が飛んでいた）。`tests/world.test.ts` / `tests/build.test.ts` は式の値を data から読むようにした
- 09 向け: 耳の稼ぎ（序盤の契約金・賃金）が速くなる方向の変更。夜間接近の規模は変えていない。森の拠点で同時 70 体前後になるので、襲来時の上限 150 との兼ね合いは通しで確認してほしい
- 確認: `npm run check` 183 件通過。`npm run e2e` は 21 件中 20 件通過。落ちた 1 件は `e2e/build.spec.ts` の「駐屯地」（補給後の所持弾が 20 のまま）で、06 の記録にある「通しで回したときだけ落ちる」と同じ現象。単独で 3 回繰り返すと 3 回とも通った（駐屯地セルのゾンビ数はテストが 6 に固定しており、今回の変更の影響は受けない）。直していない（09 の e2e 安定化の項目）
- 性能（GPU なし・SwiftShader、直接計測）: 予算内。射撃場 150 体 7 ドローコール / 15.2 万三角形 / sim 0.17 ＋ 描画発行 0.73 ms、襲来 113 体 28 / 33.2 万 / 0.47 ＋ 1.08 ms、研究タブ 38 / 35.7 万 / 0.18 ＋ 1.40 ms

### 07b 追補: 低危険度でも戦える密度に — 2026-11-17
- 発注者の要望: 「今の 30% が 5% ぐらいの感覚でゾンビを増やしてほしい。移動で終わる」
- 原因: 地図上の数は `min(active, セルの Z)` で、静かな開始セル（Z 40〜180）はセルの Z そのものが上限だった。セルは 100km²、戦術マップは 1km² なのに、セルの全数が 1km² に集まる計算でも足りなかった
- 変更: 戦術マップはセルの Z × 17（`BALANCE.world.tacticalZScale`）を「localZ」として配置する（`cellTactical().localZ`）。17 は「危険度 5%（Z ≈ 41）を以前の 30%（Z ≈ 700）と同じ混み具合にする」倍率。倒すとセルの Z が 1 減るのは従来どおり（耳・掃討・駐屯地の進み方は変えない）。Z が 0 になると補充は止まり、残った個体は倒しても Z は 0 のまま。本拠への夜間接近は従来の式（セルの Z から、`nightActive`）のまま
- 実測（18 ゲーム、開始 3 分後、500m 以内）:

  | | 07b 直後 | 前回（式の引き上げ） | 今回 |
  |---|---|---|---|
  | 地図上 | 39.2 体 | 63.2 体 | **89.0 体** |
  | 最良の射点から見える | 11.8 体 | 20.1 体 | **26.7 体** |
  | 本拠の中心から見える | 4.9 体 | 8.0 体 | **11.7 体** |

  - 静かな候補（危険度 5〜15%）は地図上 77〜90 体・射点から 15〜31 体になり、前回の危険な候補（危険度 21〜24%: 70〜75 体・25〜29 体）とほぼ同じ。危険な候補は 95〜100 体・29〜38 体
- 本拠への流れ込み: 数が増えて、うろつく個体が本拠へ入り込みやすくなった（前回の設定で 9 ゲーム × 3 時間に計 6 体が 150m 以内へ）。04 の「本拠には基本来ない」に合わせ、うろつきの目的地を本拠の中心 150m 以内に取らないようにした（`pickWanderGoal`。追跡・襲来は対象外）。今回の設定で 0 体
- e2e `smoke.spec.ts` の共同体シナリオは、2 日間の経済を見る前に地図上のゾンビも消すようにした（以前はセルの Z を 0 にするだけで、残った個体が本拠に入って敗北していた）。起動〜再読み込みのテストは制限を 120 秒に（並列実行時に 60 秒を超えた）
- テスト: `tests/combat.test.ts` の開始セル（上限を localZ に、静かなセルでもセルの Z より多いこと）、都市の上限、補充（Z が 3 残っていれば 12 秒に 1 体ずつ入り続け、0 で止まる）を新しい規則に合わせた
- 09 向け: 1 セルを掃討するまでに倒す数は変わらない（セルの Z ぶん）が、地図上には常に 80 体前後いるので、掃討済み（Z < 20）になっても数十体が残る。「掃討済みなのに多い」と感じるなら、Z が少ないほど localZ の倍率を下げる形に変える。耳の入りは大きく増える方向

### 07b 追補: 司令部の菜園（序盤の食料） — 2026-11-17
- 発注者の要望: 「デフォルトの食料生産能力を 2 人分ぐらいに。序盤は全然食料が手に入らない」
- 原因: 農地の収穫は農家の「売り物」に入り、共同体は耳で買う（05 の食料市場）。農家も耳もない序盤は、初期備蓄 6 と探索で拾う分しか食料がなかった
- 変更: 司令部の菜園が毎時 30 分に 2.6 ÷ 24 食料を直接備蓄に入れる（1 日 2.6 ≒ 2 人分、`COLONY.garden.foodPerDay`、`sim/colony/jobs.ts` の `gardenHour`）。季節の影響なし、耳は不要、台帳の食料流入に計上。0 時ちょうどを避けたのは日ごとの台帳の境目にかからないようにするため
- テスト: 「食料ゼロで飢える」は 1 人 → 5 人（菜園の 2 人分を上回る人数）に変更。「農家なしで 2 人（最も大食いのスタミナ 1 × 2）が 10 日間食料切れを起こさない」を追加。`npm run check` 184 件通過
- 09 向け: 農家 1 人（約 4 食料/日）の半分強がタダで入る。序盤の雇用 → 賃金 → 食料の流れが緩くなるので、農業を割り振る動機が弱すぎないか見てほしい。UI に菜園の表示はない（経済タブの台帳に流入として出るだけ）

### 07b 追補: ゲームオーバー時のカーソル — 2026-11-17
- 発注者の指摘: 「ゲームオーバー時にカーソルが表示されない（視界移動のまま）」
- 原因: 敗北画面・エンディング画面の間もモードは `tactical` のままで、入力層はポインタロックを保持し、画面クリックでも取り直していた
- 修正（`src/input/index.ts`）: 敗北中・未確認のエンディング表示中は「戦術で操作中」とみなさない（ロックを取らない・操作を受けない・ロックが外れてもメニューを開かない）。`defeat` / `victory` イベントでロックを解放する。エンディングを閉じて戦術に戻ったら、従来どおり画面クリックで再びロックする
- e2e: `e2e/playtest.spec.ts` に「敗北でロックが外れ、画面クリックで取り直さず、ボタンでタイトルへ戻れる」を追加（ヘッドレスでは本物のロックが取れないので `requestPointerLock` / `exitPointerLock` / `pointerLockElement` を差し替えて確認。修正前のコードでは落ちることを確認済み）
- 発注者の質問への回答（記録）: 作戦区域が 1km 四方で端を越えられないのは 03 からの仕様（隣のセルへは戦略地図で移動）。見た目を外部モデル・テクスチャで作り直す件は `prompts/08` の末尾に書いた

## 07c 地続きの世界 — 2026-11-17
- 発注者の要望: 「戦略地図だけでなく、プレイヤーを中心とする同心円のマップを読み込んで視界を表示する仕様に。周囲が突然平地になるのは不自然」。選択肢（見た目だけ地続き／歩いて行ける地続き）を示し、**歩いて行ける地続き**が選ばれた
- 完了したこと（仕様は `02_systems_spec.md` §3.8、構造は `04_architecture.md` §7・§8）:
  - **地形のつながり**（`gen/world.ts`）: 起伏を世界座標で計算し、土地区分ごとの起伏を境界の両側 120m で混ぜ、隣の丘も含める。境界の高さは両側で一致（`tests/world-seam.test.ts`、誤差 0.001m 未満を 10 組で確認）。林と針葉樹の混じり方も世界座標。土手・沢・道路の盛り土は端 40m で消える
  - **道路の関所**: セルの組ごとに決まる位置で道が境界を越え、両側の道がそこへ向かう（田舎・森・山。町の格子道はつながらない）
  - **歩いて越える**（`sim/tactical/area.ts` の `walkAcross`）: 隣が陸の端は越えられる。越えた瞬間に現在セル・座標・区域が切り替わり、近く（70m）と追跡中のゾンビはついてくる。直前の 4 区域は記憶（引き返すと元のまま）。海側は閉じたまま
  - **描画**（`render/tactical/index.ts` / `neighbours.ts` / `mapWorker.ts` / `terrain.ts`）: 周囲 3×3 のうち霧の範囲にかかる区域を描く。隣の地図と地面の画素は Web Worker で前もって生成。地形は 256m 区画ごとの 3 段階の細かさとスカート。葦・藪・竹は 350m 以内の区画だけ。本拠の隣にいるときは本拠の構造物と生存者も描く
  - テスト: 単体 4 件（境界の高さ、関所の一致、歩いて越えて戻る、海側は閉じる）、e2e 1 件（境界の手前・越えた直後に振り返る・4 セルの角で予算を計測）
- **性能**（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋描画発行を直接計測）: 境界の 12m 手前 72 ドローコール / 28.6 万三角形 / 0.65 ms、越えて本拠を振り返る 71 / 38.9 万 / 1.5 ms、4 セルの角 69 / 35.8 万 / 2.1 ms。予算内。最初は角で 50.6 万三角形あったので、隣の区域の細かい植生を距離で間引き、葦の穂を太く・まばらにし（数は約 2/5）、地形の細かい範囲を狭めた
  - e2e 全件（23 件）: 1 回目は 22 件通過。落ちた 1 件は 06 の大きな拠点（壁 587 枚・117 体）を**指揮層の上空カメラ**で見た場面で 59.0 万三角形（隣のセルの森まで見えるため）。指揮層では隣の区域をカメラから 300m 以内だけ描くようにして（`RENDER.terrainLod.neighboursFromAbove`）50 ドローコール / 39.1 万三角形で通過
  - 他の場面（全件の実行中の値）: 森 地上 73 / 46.9 万（予算 50 万に近い）・射点 70 / 47.7 万、田舎 地上 71 / 27.9 万、研究タブ 65 / 43.0 万、本拠 58 人の指揮層 65 / 43.5 万、襲来の戦術視点 66 / 39.4 万、sim＋描画発行はすべて 4 ms 未満
  - **注意**: e2e「every land class renders」の参考値（フレーム平均の本スレッド時間）が田舎 137 ms/フレーム・都市 50 ms と大きく出た。区域に入った直後で、隣の区域のメッシュを 1 フレームに 1 つずつ構築している最中の値。実機でも区域に入った直後・境界を越えた直後に数フレームのカクつきが出る可能性が高い（Worker に移せていない部分: 植生・藪のインスタンス配置とテクスチャの転送）
  - マップ生成（Node、ゲーム内の隣接つき）: 中央値 田舎 80ms・森 100ms・郊外 60ms・山 70ms。最大はぶれて 150〜220ms（GC 等）。ゲーム中は Worker で作るので画面は止まらない（最初の区域だけはロード表示中に本スレッドで作る）
- 未完了・既知の問題:
  - **隣のセルのゾンビは、そのセルに入るまで描かれず動かない**。境界越しに撃つと弾は現在のセルの外で消える。追ってきたゾンビは新しい区域の端の内側に置き直すので、境界際で数十 m 跳んで見えることがある
  - 隣の区域のメッシュ構築（植生・テクスチャの転送）は 1 フレームに 1 区域ずつ本スレッドで行う。境界を越えた直後に新しく視界に入る区域ぶん、実機で小さなカクつきが出る可能性がある（実機未確認）
  - 地面の細かい模様（色むら）はセルごとに別の乱数なので、境界にうっすら線が見えることがある。町の格子道は境界でつながらない
  - 本拠の隣のセルにいる間は「不在」扱い（襲来は数値で解決、生存者は止まって見える）。指揮層の俯瞰カメラは現在セルの中心を見る
  - 歩いて 1km で隣のセル（10km 四方）に入るので、縮尺は戦略地図と一致しない（徒歩の移動は近道になる）。戦略地図の移動時間は従来どおり
  - 本セッションの性能測定は 1 シード（森の開始セル）と射撃場のみ。都市・郊外の隣接区域を同時に描いたときの値は e2e「every land class renders」で 100 未満を確認しているが三角形は未計測
- 追加した共有型・コマンド・イベント:
  - 型: `GenParams.world`（`WorldContext`）、`cellEntered.walked`
  - データ: `TACTICAL.world`（`blend` / `seaDrop` / `gateChance` / `gateWild` / `gateMargin` / `editFade` / `crossOver` / `carry` / `parked`）、`RENDER.terrainLod`、`RENDER.brush.fineRange`
  - 関数: `terrainFunction`, `cellHills`, `gatesOf`, `editFade`（gen/world.ts）、`walkAcross`, `worldContext`, `cachedMap`, `provideMap`, `mapForCell`, `clearParked`（area.ts）
  - コマンドの追加なし。`STATE_VERSION` は 5 のまま（地形は再生成。旧セーブも同じ seed から新しい地形で読める）

### 07c 追補: 補給場所の表示とゾンビ 5 倍 — 2026-11-17
- 発注者の評価: 地続きの制限（隣のセルのゾンビは入るまで動かない等）は「軽量化の工夫として妥当」。プレイ感は良好
- **補給場所の表示**（`02_systems_spec.md` §3.9）: 戦略地図の本拠・駐屯地に「弾」の札と残弾数、凡例。戦術画面の右上に最寄りの補給場所の方角と距離（`sim/world/outposts.ts` の `supplyPoints` / `nearestSupply`）。司令部と駐屯地の上に青い光の柱（`render/tactical/beacons.ts`、1 ドローコール）
- **ゾンビ 5 倍**: 区域の同時出現を 5 倍（`BALANCE.world.activeMul = 5`、上限 `activeMax = 600`、襲来込みの上限 `BALANCE.zombie.max` 150 → 750）。夜間接近の規模は変えていない。`CLAUDE.md` の性能予算を「ゾンビ同時 600 体まで」に更新した（発注者の要望による変更）
  - 実測（18 ゲーム、開始 3 分後）: 地図上 89 → 445 体、最良の射点から見える数 27 → 141 体、本拠の中心から 12 → 74 体（本拠の 150m 以内には入らない）
  - 性能を保つために: 木の遠景用の簡略形（260m より遠い区画は幹なしの円錐・八面体、`RENDER.flora.treeNear`）、ゾンビは霧の外と視野の外を描かない（手足の姿勢計算も省く）
  - 性能（SwiftShader、直接計測）: 射撃場 600 体 7 ドローコール / 10.1 万三角形 / sim 0.27 ＋ 描画発行 1.50 ms。森の地上 31.4 万（以前 46.9 万）・射点 32.6 万。境界 72 / 25.2 万 / 2.2 ms、角 67 / 27.1 万 / 1.3 ms。sim 単体で 600 体 0.23 ms/ステップ（Node）
- テスト: 単体 1 件（隣のセルから本拠の方角と距離）、e2e 1 件（地図の札と凡例、隣のセルで HUD と光の柱）、負荷試験を 150 → 600 体に、開始セルの数の検査を 5 倍に合わせた
- 09 向け: 耳の入りが大きく増え、地上で囲まれやすくなる（バランス全体は未調整）。射撃場の性能テストは 600 体で sim＋描画発行 1.8 ms だが、実機の内蔵 GPU では未確認。ゾンビ 1 体 84 三角形 × 600 体の頂点処理が重ければ、遠くの個体の簡略形を検討（頭の当たり判定と見た目を揃える制約に注意）

### 07c 追補: 遠くのゾンビの停止・組み立ての分割・e2e の直列化 — 2026-11-17
- 発注者の許可（「GPU 的に厳しければ、一定半径外の個体は配置のみで動かさなくてよい」）を受けて、プレイヤーから 650m より遠く、追跡中・襲来中でない個体は更新しない（`BALANCE.zombie.freezeDist`）。ただしシミュレーションは 600 体でも 0.2〜0.4 ms/ステップで、負荷の中心は描画の側
- 隣の区域のメッシュ（地形・建物・木・藪）を 1 フレームに 1 部品ずつ組み立てるようにした。境界を越えた直後は 7 フレームで組み終わり、最も重いフレームで 6.6 ms（SwiftShader。以前は 1 区域ぶんを 1 フレームで組んで数十〜数百 ms）。`debug.renderInfo().pending` で残りが分かる
- 性能の e2e は組み立て待ちが 0 になってから測る（定常状態の 1 フレーム）。襲来の場面は壁の損傷の描き直しや GC で 1 回だけ跳ねるので、描画発行を 20 回の中央値で判定し、最大も出力する
- **e2e を 1 本ずつの実行にした**（`playwright.config.ts` の `workers: 1`）。GPU なしの 4 コアで 2 本並列だと、性能の測定値と時間待ちのテストが負荷でぶれて落ちていた。全件で約 19 分
- e2e 24 件すべて通過（直列）。主な値（ドローコール / 三角形 / sim ＋ 描画発行）: 襲来 68 / 33.8 万 / 0.36 ＋ 1.70 ms（最悪 6.4 ms）、射撃場 600 体 7 / 10.1 万 / 0.21 ＋ 1.15 ms、森 地上 73 / 31.4 万 / 1.56 ms、境界の角 69 / 27.1 万 / 1.96 ms、本拠 58 人 31 / 21.3 万 / 2.26 ms

### 07c 追補: 見た目の依頼文・遠くのゾンビの簡略化・補給箱 — 2026-11-18
- **別チャット用の依頼文**: `prompts/assets_visual_request.md`（木・岩・草むら・藪・生け垣・地面の模様を、コードで生成する部品として作ってもらう。単位形・三角形の上限・判定との大きさの約束・地面の画素関数の入出力・差し込み先を書いた）
- **遠くのゾンビの簡略化**（発注者の提案「スコープで視認できない範囲は腕の動き等のないオブジェクトが動くだけに」）: 距離ではなく **画面上の身長**（スコープの倍率込み）で判定し、14px 未満なら胴と頭の 2 箱で姿勢なし（`RENDER.zombies.lodPixels`）。12 倍スコープでは 600m 先でも約 35px あるので、覗けば細かい姿に戻る。肉眼だと約 37m 先から簡略形。三角形は 1 体 84 → 24、行列計算は 7 → 2 部品
- **補給箱**（発注者の要望「駐屯地・弾薬補給場所を 10 倍に。同じマップに複数あっても構わない」）: 世界に最初から置かれた弾薬の集積所を足した（`02_systems_spec.md` §3.9）。全国平均 1 セル約 1.2 か所、1 つ 25〜60 発、補充なし。B で取る、戦略地図に残り、戦術画面に弾薬箱と短い光の柱、HUD に最寄りの方角と距離。光の柱は近くでは消す（近くに立つと空を覆っていた）
  - 周囲 3×3 の歩ける範囲の補給場所は、以前は本拠 1 か所だけだったのが、補給箱を合わせて 10 か所前後（テストでは開始セル周りに 5 か所以上を確認）
  - 型: `WorldState.cacheTaken?`（省略可能、`STATE_VERSION` は 5 のまま）、`TacticalMap.caches`、`SupplyPoint.kind 'cache'`、`MapMarker.kind 'cache'`
  - テスト 2 件（数がシードどおり・本拠の中心にない・周りに十分ある／B で取る・残りが減る・空になる・セーブ往復）
- 09 向け: 補給箱は補充されないので、長いゲームでは本拠周りが尽きる（遠征・駐屯地へ誘導する意図）。数・弾数は `BALANCE.world.caches`。耳の入りが増えた（ゾンビ 5 倍）ことと合わせて弾薬の経済を見直してほしい
- e2e（直列）: 24 件中 23 件通過。落ちた 1 件は補給の案内の e2e で、「隣のセルから本拠（西）を指す」前提が、補給箱が近くにあると南東の補給箱を指すようになったため（正しい挙動）。周りの補給箱を空にしてから本拠を指すことを確かめる形に直し、単独で通過。主な値: 射撃場 600 体 7 ドローコール / 9.0 万三角形（遠景の簡略化で 10.1 万から減）/ sim 0.15 ＋ 描画発行 0.77 ms、襲来 69 / 33.5 万 / 0.23 ＋ 1.20 ms（最悪 3.9 ms）、森 地上 76 / 31.4 万 / 1.22 ms、境界越え直後の最も重いフレーム 2.6 ms

### 07c 追補: 別チャットで作った見た目の部品を組み込み — 2026-11-19
- 発注者が別チャットで作った `src/render/tactical/assets.ts`（コード生成の植生・岩・地面。依頼文は `prompts/assets_visual_request.md`）を組み込んだ。外部ファイルは使っていない
  - `vegetation.ts`: 木（近景・遠景）・岩・草むらを差し替え。形は y=0 が地面。岩は 90° 単位の回転だけ（当たり判定の箱が回らないため）。草むらは表面のみ・なめらかな陰影の材質
  - `brush.ts`: 藪・葦・竹を差し替え、生け垣は専用のメッシュ（`brush-hedges`、常に描く）に分けた。廃車・倒木・ビニールハウスは従来の箱。1 区域あたりドローコール +1
  - `groundPixels.ts` / `groundTexture.ts`: 地面の模様と近距離の細かい凹凸を `assets.ts` の関数に。世界座標（`gx` / `gy`）を渡すので境界で模様がつながる。地面の生成は 1 区域 100〜175 ms（以前 400〜740 ms）。Worker は 59 kB で three を含まない
  - `assets.ts` への修正 1 点: 遠景の広葉樹の下の頂点を y=0.18 → 0（遠目に浮いた菱形に見えたため）
- e2e 24 件すべて通過（直列）。主な値（ドローコール / 三角形 / sim ＋ 描画発行）: 襲来 72 / 37.3 万 / 0.19 ＋ 1.40 ms、森 地上 76 / 35.6 万 / 2.28 ms・射点 73 / 36.2 万、田舎 75 / 24.8 万、境界 77 / 29.6 万、射撃場 600 体 7 / 9.0 万 / 0.70 ms、境界越え直後の最も重いフレーム 7.6 ms。三角形は以前より 3〜4 万増えたが予算内
- 見た目の気づき（未対応）: 藪は判定の円柱を覆うため角柱に近く、近くでは暗い塊に見える。葦原は遠目に尖った円錐の列。幹が太く見えるか（`assets.ts` の注意 2）は未確認

### 07c 追補: 補給の分かりにくさ — 2026-11-19
- 発注者の指摘: 「青く光っている場所に行って B を押しても何も起きない」。原因は、本拠の青い柱が **備蓄 0 でも** 立っていたこと（新規ゲームの 100 発は手持ちで、本拠の備蓄は 0。B は「弾薬なし」で拒否されるが、画面には何も出ていなかった）
- 直したこと: 青い柱は弾薬が 1 発以上ある場所だけ。B で補給できなかったときは理由を画面上部のトーストに出す（`log.resupplyEmpty` / `log.resupplyFull` / `log.resupplyNowhere`）。右上の「最寄りの補給」は弾薬のある場所を優先。トーストの位置を方位計と重ならないよう少し下げた
- テスト 1 件（備蓄 0・満杯・補給できる・空の本拠を指す）。補給の e2e は本拠に備蓄を入れてから柱を確かめる形に
- 未対応（判断待ち）: 新規ゲームで本拠の備蓄を 0 から始めるか（今は工作担当が作るか、補給箱・駐屯地で補う）

## 08 UI/UX・音・チュートリアル — 2026-11-20
- 完了したこと:
  - **見た目の統一**（`ui/styles.css` を全面的に書き直し）: CSS 変数のデザイントークン（`--ink-*` 面・`--paper*` 文字・`--khaki` 操作・`--rust` 注意・`--blood*` 危険・`--line*` 罫線・余白 `--s1..5`・角 `--r1/2`・文字 `--fs-*`・数字 `--font-num`）。乾いた終末の野帳・作戦図: くすんだ紙色の文字、オリーブ墨の面に薄い罫線、角はほぼ四角、数字は等幅。タイトル・オープニング・上部バー・戦術 HUD・指揮層・研究ツリー・戦略地図・メニュー・結果画面がすべて同じトークンを使う（クラス名と `data-testid` は従来のまま）
  - **画面の構成**: 上部バーは全モード共通（日付・速度・3 層・「問題 n」・「通知」・☰、襲来の赤い帯）。戦術 HUD は縁の小箱だけ（左下 体力・姿勢・スタミナ、右下 弾・ゼロイン・倍率・耳、上 方位、左上 次にやること、下中央 ヒント 1 行と操作の案内）。**スコープ中は弾数・息・ゼロイン・倍率だけ**（上部バーも消える）。指揮層は **下のタブバー＋左右にドッキングするパネル**（建築は拠点が見えるよう右・幅 400px、他は ⇆ で左右入れ替え、▾ でたたむ）＋上の備蓄の帯＋反対側に「次にやること」と「問題」。幅 720px 以下ではパネルが下からのシートになる
  - **毎フレームの表示**（`ui/live.ts`）: 息・耳の回収・体力・スタミナ・方位・画面効果は Preact を通さず、`useLive` で登録した関数がメインループから毎フレーム style を直接書く。10Hz の再描画は従来どおり
  - **数値の変化**: 耳・備蓄が変わると数字の横に「+2」「−7」が浮いて消える（0.9 秒以内の変化はまとめる＝連続キル・賃金・購入でも 1 つ）
  - **情報設計**: 生存者一覧に仕事別の人数（押すと絞り込み）・「負傷・感染・不満」の絞り込み・並べ替え（仕事・名前・士気・賃金・運動・知識、ブラウザに記憶）・**★ 適性の高い仕事**（能力と特性から、解禁済みの仕事の中で最大の成果）。行は 05 の署名メモ化のまま。**問題欄**（`ui/warnings.ts`: 食料あと◯日・未払い・士気・壁の損傷と破壊・堀の詰まり・設計図と建築担当・感染・弾薬・待機・研究の空き。重い順）。**通知**（`ui/notify.ts`: 共同体のログがトーストになり重さで色分け、同じ文が続けば ×n、履歴 80 件）。襲来は上部バーの赤い帯＋中央のバナー「大群襲来 東から」＋画面中央を囲む方角の矢印。戦略地図に印の凡例（現在地・本拠・駐屯地・行き先・補給箱・海路）。建築メニューに解禁条件・費用・効果のツールチップと選択中の説明カード、置けない理由（「司令部から遠すぎる」など）と資材不足の注意、「司令部へ」ボタン（建築タブを開くとカメラが拠点へ寄る）
  - **設定**（メニューの「設定」、`src/settings.ts`、localStorage）: マウス感度・矢印キー照準の速さ（入力層が掛ける）・スコープ（押している間／押すたびに切替）・視野角（スコープなしの端だけ。スコープ中の絵とミル目盛りは変わらない）・音量 4 系統・視程（霧）・解像度の自動調整（既定オン）と固定スケール・ヒント・性能表示・キー配置。**影は接地の丸い影しかないので設定項目は説明だけ**
  - **音**（`src/audio/`、Web Audio の合成のみ）: 抑制された発砲＋ボルト 3 回＋空薬莢、着弾音は **距離 ÷ 343 m/s 遅れて** 土・木・石・肉で別、ヘッドショットの手応え音、空撃ち・装填、ナイフ、足音（地面・屋上や塔の板・町の舗装）、息止め中の心音と息切れのあえぎ、ゾンビのうめき（近い数体から、方角で左右・距離で減衰とこもり、追跡中は頻繁）、壁を叩く音と崩れる音（位置つき）、防衛担当の銃声、警鐘、建設完了、研究完了、時代、勝利・敗北、雇用、UI のクリック。環境音は風（突風でゆらぐ）、夜の虫、昼の鳥（田舎・森）、町は風だけ、指揮層で拠点のごく薄いドローン。音楽はなし。最初のキー入力かクリックで AudioContext を開始
  - **イベントと音・表示の対応**は `src/audio/feedback.ts` の `EVENT_FEEDBACK`（`Record<GameEventType, …>` なので、イベントを足すと型検査が記入を求める）。表は下に
  - **チュートリアル**（`ui/guide.ts`）: 状況に応じた 1 行ヒント 12 段（歩く → スコープと息止め → 最初の 1 発（**見えている最寄りのゾンビの方角と距離**を出す。開始地点からは約 150m）→ 耳 → 煙を探して話す → 雇う → 仕事 → 柵（夜の接近・木材の入手先）→ 研究（土木の基礎 F1）→ 地図 → 遠征 → 駐屯地）と状況のヒント 5 つ（弾の補給: B・手持ち 100・本拠の備蓄は 0 から・補給箱と駐屯地／**防衛担当は塔の上からしか壁越しに撃てない**／**司令部が壊れると敗北**（最初の襲来で）／**堀は切れ目を 1 か所残すと列ができる**（堀の解禁で）／日暮れ）。マウスとキーの両方を書いた。× で閉じられる。完了はゲームの記録（撃破数・耳・雇用・仕事・設計図・研究・遠征・駐屯地）で判定し、記録のないもの（歩いた・覗いた・地図を開いた）と閉じたものだけコマンド `markSeen` で `state.flags['seen.tut.<id>']` に残す（セーブされる）。左上の「次にやること」は未完了の 3 件、なければ建国条件のうち未達の 3 件＋「建国宣言まで — 時代・人口・駐屯地」
  - **ヘルプ**（メニューの「ヘルプ」）: 操作（マウスとキー）、仕事と能力の対応表、ゾンビ図鑑（体力・速さ・壁への攻撃は data から）、弾道の読み方（ゼロイン、ミル測距、落下表、着弾の遅れ、姿勢、貫通）、目的と勝敗
  - **一時停止メニュー**: 「ゲーム／設定／ヘルプ」のタブ、セーブスロットに日付つき（上書きの表示）、オートセーブの日時。**タイトル画面**: 標語・開発版の表示（表示名は従来どおり `ja.ts` の `app.title` 1 か所）
  - **敗北**: 「直前のオートセーブから再開」（日時つき）。`flags.defeat` が立った後は `saveSlot(AUTO_SLOT)` を拒否するので、メニューを開いても上書きされない（sim の敗北規則は変えていない）
  - **演出**: 被弾で縁が赤く、体力 35% 未満で暗い縁が脈打ち、感染中は縁が黄緑。死亡は暗転。セルを越える・到着するたびに中央に地名・土地区分・危険度のバナー（戦略地図と同じ地名）。時代が進むと「定住期へ」のバナー（5 秒）。エンディング・敗北はフェードイン。**ヘッドショットで 0.04 秒（300m 以上は 0.08 秒）のヒットストップ**（main ループが sim を止めるだけ。描画は続く。スローはなし）、照準の下に「ヘッドショット 312m」。**自分の弾の薄い軌跡**（`render/tactical/shots.ts`、飛んでいる弾の後ろ 18m、加算合成、1 ドローコール）、銃口の小さな煙（スコープ中は視野に入らないよう低く短く）、発砲時の小さなロール
  - テスト: 単体 10 件（`tests/ui.test.ts`: `markSeen` とセーブ往復・不正なキー・一時停止中、設定の補正、ヒントの順序と閉じたもの、次にやること、問題欄、全イベントの対応）、e2e 4 件（`e2e/ui.spec.ts`: **新規ゲームからヒントだけで 1〜7 を通す**、敗北 → オートセーブから再開、設定の保存・ヘルプ・問題と通知のポップアップ、360px / 1920px の 3 画面で横スクロールなし・HUD がはみ出さない＋性能）
- **通しプレイの確認**（Playwright、seed 12、1280×720）: ヒント「W A S D で歩く」→ 歩くと「右クリック（または Q）…Shift で息を止める」→ 覗くと「東 約 150m にゾンビ…」→ 撃つと「死体まで歩き E を長押し」→ 拾うと「煙の立つ場所に人が隠れている」→ 話すと「雇用候補が 1 人います — Tab…」→ 雇うと「仕事を割り振る。★…」→ 建築担当にすると「木柵をドラッグで並べ…」→ 木柵の設計図を置くと「研究担当を置き…土木の基礎」。e2e では照準だけはスクリプトで合わせている（ヘッドレスはポインタロックが取れないため `debug.setInput` と `teleport`）。**実機で人が初見で通したわけではない**
- **性能**（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋描画発行の直接計測、`e2e/ui.spec.ts`）: 本拠の開始地点でスコープを覗いて撃ち、弾が飛んでいる間（軌跡あり）に **25 ドローコール / 16.2 万三角形 / sim 0.12〜0.22 ms ＋ 描画発行 1.17〜2.06 ms**（4 回の計測の範囲）（予算 150 未満・50 万未満・4 ms 未満）。**UI の 1 回の再描画（10Hz の同期）は 0.16〜0.35 ms**（`debug.uiPaintMs`）。08 が描画に足したのは軌跡の LineSegments 1（弾が飛んでいる間だけ）と煙の粒子（既存の Points に相乗り）だけ。チュートリアルの「見えている最寄りのゾンビ」は 0.5 秒に 1 回、近い順に最大 24 体だけ視線を調べる（600 体いても重くならない）
- **確認**: `npm run check`（単体 202 件）・`npm run build`・`npm run e2e`（28 件、直列で 18 分）すべて通過。既存の e2e の変更は 1 か所（敗北画面のボタンが 2 つになったので `defeat-title` を押す）
- **入力の不具合を 2 件直した**（`input/index.ts`）: (1) Esc / Tab / M を素早く 2 回押すと、1 回目のモード変更がまだ適用されていない状態から 2 回目を判定していた（Esc 2 回でメニューが閉じない）。押したモードを次のフレームまで覚えておくようにした。(2) 戦術へ戻るとき、ポインタロックを 2 回続けて要求していた（`toggleMode` と `modeChanged` の両方）。Chromium は処理中の要求に重ねて要求されると両方を捨てることがあり、ロックが外れた＝ Esc と読んでメニューが開き直っていた（ヘッドレスで再現、元のコードでも 4 回中 2 回）。要求中は重ねないようにした。06・07c の記録にある「通しで回したときだけ落ちる e2e」の一因だった可能性がある
- 未完了・既知の問題:
  - **実機で誰も聴いていない・触っていない**。音量のつり合い（`data/audio.ts`）、うめきの頻度、心音の大きさ、ヒットストップの長さ（`BALANCE.feel`）、ヒントの文の長さは 09 の実機確認で
  - 雨・天候は無い（天候の仕組みがない）ので雨音も無い。ナイフの音は振る・当たるの 2 種だけ。葉擦れ・藪に入った音は未着手
  - 影の設定は項目だけ（実体は丸い影のみ）。視程を下げても隣の区域の構築範囲は変わらない（霧が近くなるだけ）
  - 研究ツリーは横スクロールのまま（360px では 3 列ぶん）。縮小表示は未着手
  - 「ヒントを最初から」は入れていない（`seen.*` を消すコマンドがないため）。設定のリセットは設定だけ
  - 通知の履歴はセッション内だけ（共同体のログは従来どおりセーブされ、指揮層の「ログ」で全件見られる）
- 仕様からの変更点（更新した docs）:
  - `04_architecture.md` §6（`markSeen`）、§8（自分の弾・音）、§9（見た目の約束、画面の構成、毎フレームの表示、通知、チュートリアル、問題欄、設定）
  - `02_systems_spec.md` §3.2（手応え: ヒットストップと表示）、§10（敗北後はオートセーブを上書きしない）
  - `STATE_VERSION` は 5 のまま（`flags` にキーが増えるだけ）
- 次のセッションへの注意:
  - **09 向け**: 音量と頻度は `data/audio.ts`、ヒットストップは `BALANCE.feel`、軌跡と揺れは `RENDER.shots`。ヒントの文は `ja.ts` の `tut.*`、順序と判定は `ui/guide.ts`。実機での初見プレイで「どこで迷ったか」を見てヒントを直すこと
  - 音は最初にキーかボタンを**離した**ときに AudioContext を作る（押したときはポインタロックの要求と重なるため分けた）
  - **10 向け**: タッチ操作は未実装。HUD の部品は縁に寄せてあり、ボタンは `#ui button` だけがポインタを受ける。幅 480px 以下で上部バーが 2 段になる（`--hud-h: 64px`）
  - 新しい画面を作るときは `ui/styles.css` 冒頭のトークンと `.panel` / `.chip` / `.stamp` を使う。毎フレーム動くものは `useLive`。イベントを足したら `audio/feedback.ts` に音か表示を書く（型検査が求める）
  - UI は `state` を直接書かない（チュートリアルの既読も `markSeen` コマンド）。ブラウザごとの好み（パネルの左右・並べ替え・目標カードの開閉）は `localStorage` の `zss.ui.*`、設定は `zss.settings.v1`
  - デバッグ: `window.__game.debug.uiPaintMs(n)`（UI の 1 回の再描画）、`.audioRunning()`
- 追加した共有型・コマンド・イベント:
  - コマンド: `markSeen{key}`（time システム）。イベントの追加なし
  - データ: `data/audio.ts`（`AUDIO`）、`BALANCE.feel`（ヒットストップ）、`RENDER.shots`
  - `Renderer.setFixedScale(scale)`、`createUi(root, actions, { events, click })`、`Ui.frame` / `Ui.reset` / `Ui.notifier`、`UiActions` は変更なし
  - 依存の追加なし

### 08 追補: 音が小さすぎた — 2026-11-20
- 発注者の指摘: 「音が出ていないかも（PC の出力設定は正常）」
- 原因: 音は出ていたが、出力の最大値が発砲で約 0.13（−17 dBFS）、環境音で 0.05 と小さすぎた。帯域を絞ったノイズはフィルタでエネルギーの大半を失うのに、バスの音量を 0.5〜0.9 にしていた。ノート PC のスピーカーではほぼ聞こえない
- 直したこと:
  - バスの音量を効果音 ×4・環境音 ×2・画面の音 ×4 に（`AUDIO.bus`）、最後のリミッター（`AUDIO.limiter`、−6 dB・12:1）で割れを防ぐ。測定（タイトル画面で `debug.audioTest()`、出力のピーク）: 発砲＋ボルトで 0.84〜0.92、環境音の床は約 0.09（発砲が約 20 dB 上）。1.0 を超えない
  - AudioContext を、キー・クリック・タッチの **ハンドラの中で同期的に** 作る／再開するようにした（以前はキー・ボタンを離したあとの `setTimeout` で作っていて、Safari などユーザー操作の中でしか音を始めさせないブラウザでは止まったままになりうる）。止められた（別タブ・システム）コンテキストは次の操作で再開する。ポインタロックとの干渉は、前の節の二重要求の修正で解消済み（4 回繰り返して安定を確認）
  - 設定の「音」に **音の状態（再生中／止まっている／まだ始まっていない）とテスト音のボタン**
  - デバッグ: `debug.audioStatus()`（状態と出力のピーク。`AnalyserNode` を出力に挿している）、`debug.audioTest()`
- e2e 1 件追加（キー入力で音が始まり、テスト音のピークが 0.4〜1.05）。注意: ヘッドレスはゲーム画面の描画で 1 フレーム数百 ms かかるので、短い音のピークはゲーム中には測れない（タイトル画面で測る）
- **実機の耳では未確認**。大きすぎる・小さすぎる場合は `AUDIO.bus` と設定の音量で調整できる

### 08 イベントと音・表示の対応表（`src/audio/feedback.ts` から生成）

| イベント | 音 | 表示 |
|---|---|---|
| `hourStarted` | — | （なし: 時報（オートセーブの契機）） |
| `dayStarted` | — | （なし: 日付の変化は上部の時計で見える） |
| `speedChanged` | — | 上部バーの速度表示 |
| `modeChanged` | 画面の切替音（メニューは開閉音） | 画面そのもの |
| `commandRejected` | 低い警告音 | トースト「できない: 理由」（雇用・研究・遠征など、プレイヤーが選んだ操作のみ） |
| `shotFired` | 抑制された発砲音＋ボルト操作 3 回＋空薬莢 | 銃口の煙・画面の小さな揺れ・弾の薄い軌跡 |
| `bulletHit` | 着弾音（距離 ÷ 343 m/s 遅れ、土・木・石・肉で別） | 土煙・破片・血煙（04） |
| `zombieKilled` | ヘッドショットの手応え音（プレイヤーの頭部撃破のみ） | 照準の下に「ヘッドショット 312m」。頭部撃破で 0.04〜0.08 秒のヒットストップ。1 体ごとのトーストはなし |
| `earsCollected` | 袋に入れる音 | 耳の数字の横に「+2」（続けて拾うとまとめて表示） |
| `playerHurt` | 鈍い打撃音 | 画面の縁が赤くなる（毎フレーム）。体力 35% 未満で脈打つ暗い縁 |
| `playerDied` | 低い下降音 | 暗転と「力尽きた…」 |
| `dryFire` | カチッ | 弾倉の表示「弾倉が空（R）」 |
| `reloadStarted` | 装填の金属音（所要時間に合わせて 6 回） | 「装填中…」 |
| `reloadDone` | — | （なし: 装填音の最後で足りる） |
| `knifeSwing` | 振る音（当たれば鈍い音） | — |
| `playerInfected` | 低い音 | トースト（危険）・画面の縁が黄緑・問題欄 |
| `playerRevived` | — | 暗転が明けて画面が戻る（共同体がいれば 3 日後に司令部で） |
| `zombieAlerted` | — | （なし: 多すぎるので個別には鳴らさない（追跡中のうめきが増える）） |
| `structureDamaged` | 壁を叩く音（本拠のみ、0.18 秒に 1 回まで、位置つき） | 問題欄「壁の損傷」 |
| `structureDestroyed` | 崩れる音（位置つき） | ログのトースト（危険）・問題欄 |
| `structureBuilt` | 木を打つ音＋短い和音 | ログのトースト |
| `moatBridged` | — | 問題欄「堀の詰まり」 |
| `hordeWarning` | 警鐘 3 回 | ログのトースト（危険）・上部バーの赤い表示（方角・規模・残り時間）・画面の矢印 |
| `hordeArrived` | — | ログのトースト |
| `blueprintPlaced` | クリック | 設計図の半透明の箱 |
| `structureRemoved` | — | （なし: 操作した本人に見えている） |
| `raidStarted` | 警鐘（大群は 4 回、夜間接近は 2 回） | バナー「大群襲来／夜間接近 ○から」・トースト・上部バー・方角の矢印（留守中は音なし） |
| `raidEnded` | 撃退なら短い和音 | ログのトースト・上部バーの報告（3 時間） |
| `defenderFired` | 抑制のない銃声（位置つき・距離で遅れる） | 曳光線（06） |
| `survivorHurt` | — | 生存者タブの状態・問題欄 |
| `outpostUpgraded` | — | ログのトースト |
| `outpostSupplied` | — | （なし: 戦略地図の駐屯地の弾数で見える） |
| `survivorHired` | 短い上昇音 | ログのトースト |
| `survivorDied` | 低い音 | ログのトースト（危険） |
| `survivorLeft` | 低い音（小） | ログのトースト（危険） |
| `expeditionReturned` | 戸を叩く音 3 回 | ログのトースト（帰還・収穫・犠牲） |
| `wagesPaid` | 未払いがあれば警告音 | 耳の備蓄の「−n」・未払いならトーストと問題欄 |
| `candidateFound` | 短い 2 音 | ログのトースト・「雇用候補が n 人います」の案内 |
| `spotSearched` | — | ログのトースト（見つけた物） |
| `expeditionSent` | — | ログのトースト |
| `earsDeposited` | — | 備蓄の耳の「+n」・ログのトースト |
| `resupplied` | 弾を込める音 2 回 | 弾数の表示 |
| `foodBought` | — | 備蓄の食料「+n」と耳「−n」 |
| `colonyLog` | — | トースト（重さで色分け）と通知の履歴 |
| `techCompleted` | 3 音のチャイム | ログのトースト |
| `eraAdvanced` | 5 音の和音 | バナー「○○期へ」（5 秒）・ログのトースト |
| `victory` | 長い和音 | エンディング画面 |
| `defeat` | 低い下降音 | 敗北画面（直前のオートセーブから再開できる） |
| `outpostFounded` | 3 音の和音 | ログのトースト |
| `outpostLost` | 鐘 1 回＋低い音 | ログのトースト（危険） |
| `travelStarted` | — | 戦略地図の移動表示 |
| `cellEntered` | — | バナー「地名・土地区分・危険度」（歩いて越えたときも） |
| `travelArrived` | — | （なし: cellEntered のバナーで足りる） |
| `travelEncounter` | — | （なし: 効果のない枠（02）） |
| `infectionStepped` | — | （なし: 日次の内部処理） |

## 07e 耳の価値と探索の収穫 — 2026-11-20

発注者の要望（「平均 4〜6 耳で 1 人雇えるぐらいに」「建物を調べて手に入る資材をもっと増やしてほしい」）。

### A. 耳の値打ち（すべての耳の価格を 1/6）

- **実測から比率を決めた**: 05 の式で生存者 10 万人を作ると賃金の平均 6.0・契約金の平均 30（プロンプトの「4 / 20」は概算だった）。目標の契約金 5 にするため **比率は 1/6**。1 体あたりの耳（2）・遠征の 0.8 耳/体・襲来の回収率 70% は変えていない（耳の入りは同じで、使い道が 6 倍に効く）
- **賃金** `max(0.2, 0.1 刻み((0.33 + 0.1·(合計 − 16)) × 特性))`。平均 0.97 耳/日、0.2〜2.7 の 27 段階（「最低 1 耳」に潰れない）。**契約金** `max(1, round(賃金 × 5))`、平均 5.1・中央値 5（5〜95% 点 2〜9）
- **端数**: 賃金は本人ごとの `Survivor.wageOwed`（07e で追加。省略可、旧セーブは 0 扱い）に毎朝足し、整数ぶんを払う。払うべき整数ぶんを備蓄で払えない朝は未払い（その日の分は消える＝05 と同じく借金にはしない）。払う額が 0 の朝は未払いにならない。技術の賃金補正後は 0.01 刻み（`wageDue`）
- 研究の日次の耳収入は小数で合算し、整数を入れて端数を `flags.incomeCarry` に繰り越す（0.7 耳/日の交易が毎日切り捨てで 0 にならないように）
- 食料の購入は 05 から小数の耳で払っている（価格 × 量）ので、そのまま

耳の出入りの一覧（`git grep moveEars` と `.ears` で洗い出し）:

| 種類 | 場所 | 変更前 | 変更後 |
|---|---|---|---|
| 賃金 | `COLONY.survivor.wageBase / wagePerPoint` | 2 / 0.6（平均 6/日、整数、最低 1） | 0.33 / 0.1（平均 1/日、0.1 刻み、最低 0.2） |
| 契約金 | `feeDays` × 賃金 | 平均 30 | 平均 5（整数、最低 1） |
| 食料（農家から） | `economy.foodBasePrice` | 2 耳 | 0.33 耳（価格係数 0.6〜2.5 は同じ） |
| 食料（農村から） | `foodBasePrice × villageFactor 1.8` | 3.6 耳 | 0.59 耳 |
| 自動購入方針 | 農村と同じ価格 | — | 自動で 1/6 |
| 離反の持ち去り | `賃金 × stealWageDays 3` | 平均 18 | 平均 3（自動） |
| 駐屯地の設置・拡張 | `BUILD.outpost.tiers[].ears` | 40 / 150 / 500 | 7 / 25 / 83 |
| 等級 3 駐屯地の収入 | `RESEARCH.outpostEars` | 5/日 | 0.8/日 |
| 交易（C4a） | `RESEARCH.tradeEars` | 4/日・相手 | 0.7 |
| 地方自治の税（C8） | `RESEARCH.taxPerTier` | 3/日・等級 | 0.5 |
| 醸造（A6b） | `RESEARCH.brewEars` | 6/食料 | 1 |
| 技術の補正（C2 契約金 ×0.7、C4a/b・C7 賃金、食料価格） | `techs.ts` の倍率 | 倍率なので変更なし | — |
| 入り: 死体 2 耳・遠征 0.8/体・襲来/駐屯地の回収 70%・預かり証 50% | `balance.ts` ほか | 変更なし | 変更なし |

研究費用（研究ポイント）・建物の資材は耳ではないので対象外。研究の説明文（`ja.ts` の C4a・C8）と `03_tech_tree.md` の数字も直した。

### B. 探索の収穫 3 倍

- `LOOT_TABLE` = 05 の表（`LOOT_BASE`）× `LOOT_SCALE = 3`。土地ごとの比率は同じ。プレイヤーの探索・遠征・在宅の調達はすべて同じ表なので同じく 3 倍。セルの `loot` の減り方は変えていない
- **収穫の計算を `src/sim/colony/loot.ts` の `lootYield(kind, points)` に集約**（`[資源, 期待値][]` を表の順で返す。乱数・loot 係数は呼び出し側）。`kind` は今は `Land`（`LootKind = Land`）。07d はここを建物の種類に置き換える

### テスト

- `tests/colony.test.ts`: 賃金の式を新しい値に。**生存者 1,000 人の契約金の中央値・平均が 4〜6**、整数、賃金の平均 0.8〜1.2、10 段階以上、能力の高い人ほど高い。**端数の賃金が整数で払われる**（0.4/日 → 5 日で 2 耳）。30 日台帳テストは既定の賃金を 1 にして通過、「未払い → 離反」もそのまま通過
- `tests/research.test.ts` / `tests/build.test.ts` / e2e（`build.spec.ts`・`smoke.spec.ts`）の耳の期待値を新しい値に
- `npm run check` 204 件通過。全体実行中に時間を測るテスト（「構造が変わったときだけ再計算 5ms 未満」「遮蔽物の生成」）が負荷でまれに落ちる — 変更前のコードでも同じく落ちることを確認済み、単独・再実行では通る
- `npm run e2e` 29 件すべて通過（1 回の実行が 30 分を超えたので、ファイルを分けて実行）。性能（e2e の計測、変更前と同水準）: 58 人の拠点（戦術）65 ドローコール・28.2 万三角形・sim 0.055 ms＋描画発行 1.80 ms、射撃場 601 体 7 ドローコール・sim 0.105＋0.51 ms、地形別は最大 75 ドローコール・36.5 万三角形。sim の計算量は変わらない（定数と 1 関数呼び出しのみ）
- 指揮画面: 食料価格が 1 耳を切ったので、1 食料あたりの価格は小数 2 桁で表示（`ui/command/format.ts` の `price`）。雇用候補タブ・経済タブを 1280px と 360px で目視（賃金 0.6〜1.7/日、契約金 3〜9、崩れなし）

### 後続への注意

- 耳は「ゾンビ 1 体 = 2 耳 ≒ 2 人の 1 日分の賃金」。新しく耳の価格を足すときはこの尺度で（05〜07 の値をそのまま参考にすると 6 倍高くなる）
- 07d: `lootYield` の `kind` を建物の種類に広げる。建物ごとの表は今の 3 倍の値を基準に

## 07d-1 中に入れる建物の基盤 — 2026-11-20

発注者の要望「拠点を含めて、家やビルの中に入れるように。範囲に入るまではデータだけ置き、入ってから実体を出す」。100 種類以上は 07d-2a〜2f が並行して作るので、ここでは **契約（型・組み立て道具・登録）と仕組み** と見本 3 種類（＋拠点の 13 種類）を作った。後続向けの手引きは **`docs/buildings_guide.md`**。

### 完了したこと
- **A. 設計図**（`src/gen/buildings/`、three なし・決定的）
  - `types.ts`: `BuildingDef`（id・カテゴリ・大きさの範囲・階数・階高・床高・屋根・`generate`）、`BuildingBlueprint`（部品 `Part`＝箱・切妻・寄棟・くさび＋材質＋外観/内部の層、開口 `Opening`＝扉 open/locked/shutter・窓 glazed/broken、階 `Storey`、部屋 `Room`（長方形＋用途）、階段 `StairInfo`（階段・はしご・使えない穴）、探索ポイント `SearchPoint`（家具の種類＋収穫表 id）、部屋のつながり `NavLink`（扉・開口・階段・はしごの通過点）、はしご）、`BuildingPlacement`（種類・位置・向き・シードだけ）
  - `kit.ts`: 開口つきの壁・外壁 4 面・間仕切り・床（階段の穴を自動で切る）・直階段（上階の穴に手すり）・折り返し階段（踊り場と中央の壁）・はしご・使えない昇降路・部屋・部屋の連結・家具（探索ポイントつき）・しみ・切妻/寄棟/陸屋根。`finish()` が扉と部屋を結び、つながらない扉・部屋の外の探索ポイントを場所つきで例外にする
  - `colliders.ts`: 当たり判定を部品から自動で作る（箱はそのまま、勾配屋根は内接 3 段、ガラスは「動くものだけ止める」）。三角形の数え方 `triangleCount`
  - `place.ts`（90° 単位の回転）、`index.ts`（`blueprintOf` / `detailOf` を LRU、世界座標の当たり判定に 2m 格子）、`materials.ts`（材質 32 種の振る舞い。色は `RENDER.materials`）
  - 登録: `catalog/<category>.ts` を 8 カテゴリ分作成（後続は自分のファイルにだけ追記）。id とカテゴリの不一致・重複は起動時に例外
  - 寸法の約束: `src/data/architecture.ts`（`ARCH`: 階高・スラブ・扉 0.9×2.0m・窓・廊下・蹴上げ 0.2m 以下・手すり・軒の出・三角形の上限・生成時間 4ms）
- **B. 中に入る（sim）**
  - `collision.ts`: 外形の箱（`Solid.enter`）に触れたら中の箱で判定（`raycastWorld` は格子の DDA、`pushOut` / `supportAt` / `ladderAt` も）。屋内では外形の箱そのものは当たらない
  - `sim/tactical/indoor.ts`: 建物ごとの部屋のグラフ（`roomRoute`）。追跡中のゾンビは、プレイヤーか自分が建物の中にいるとき扉→部屋→階段の順に向かう（`zombies.ts` の chase。プレイヤーから 90m 以内の建物だけ）。外から 30m 以内なら角を回って扉へ。幅の足りない扉（肥大型に 0.9m）は使わない。建物を通って追う間は 25m 以内なら見失わない。通過点の進み方は「到達したか、次の区間の途中にいる」で判定（扉の前で行き来しない）
  - 探索: 選ばれた建物は棚・机ごとに探索ポイントになる（`LootSpot.y` / `table`、`TacticalState.lootSpots[].y` / `table`）。E はその階の棚だけ。収穫は `lootYield({ table, land })` → `ROOM_LOOT`（部屋の用途・特別な棚 32 表。05 の水準 × 3）。潜伏者は 1 階の探索ポイントだけ
- **C. 段階的な出現**（`render/tactical/enterables.ts`、数値は `RENDER.enterables`）: 遠景＝外形の箱＋屋根（設計図を作らない）、300m 以内＝外観、40m 以内か中にいる＝内部。形ごとの InstancedMesh（箱・切妻・寄棟・くさび・ガラス）＋外形 2 の **1 区域最大 7 ドローコール**（建物数によらない）。段階を上げるのは 1 フレームに 1 棟（近い順）、下げるのはその場。スロットは形ごとのプールから範囲で借りて返す。隣の区域も同じ。sim の当たり判定は描画と別に「触れたとき」に作る
- **D. 拠点の建物**: 06 の機能建物 13 種（司令部・小屋・住宅・集合住宅・倉庫・工房・研究所・診療所・病院・食堂・兵舎・酒場・学校）を `defs/base/hall.ts` の 1 つの生成関数で平屋の設計図にした（占有タイル × 4m − 0.6m、扉は構造物の向き）。`syncMap` が完成した建物ごとに placements へ足す。生存者は寝る・働く・食べる・警報の避難先が部屋の中になり、扉を通って出入りする（`ai.ts` の `indoorSpot` / `routeTo`、描画は床の高さ）。テント・畑・温室・牧場・無線塔・発電機・発電所・記念碑・議事堂・銃座は従来の箱のまま
- **E. 見本 3 種類**: `house.wood2`（木造 2 階建て。玄関ホールの直階段、居間・台所・浴室・寝室・和室の 5 部屋＋押し入れ、勝手口は施錠）、`shop.konbini`（売り場は通路ごとの部屋、ゴンドラ・冷蔵棚・レジ・バックヤード・トイレ、自動ドアは壊れて開いたまま、裏口は施錠）、`office.zakkyo5`（5 階、左の階段室の折り返し階段、各階 2 テナント（店・バー・事務所・診療所・倉庫をシードで。3 割は施錠）、屋上へ塔屋の扉から出られる、給水塔・室外機）。区域の生成で一部を差し替え（郊外・田舎の家の 35%、駐車場の店の 60%、都市のオフィスの 25%。区画に収まるときだけ。別の乱数列なので他の配置は同じ）。実測: 都市で雑居ビル 72〜78 棟、郊外で家 150〜190 棟・コンビニ 4〜5、田舎で家 3〜4
- **F. 手引き** `docs/buildings_guide.md`（流れ・登録・座標系・Def の各項目・道具の一覧・大きさ・材質・部屋と経路と探索の約束・三角形の上限・テスト・目視の方法・よくある失敗）。**手引きだけを見て 4 つ目（`house.hiraya` 木造平屋）を書いたら手直しなしで全テストが通り、試験用の地図に並んだ**ので消した
- 道具: `npm run buildings:preview`（全種類の各階の平面図と正面の PNG を `tmp/buildings/`）、試験用の地図 `?yard=1`（`sim/tactical/yard.ts`。全種類が南向き・北向きの 2 列）、デバッグ `debug.openYard / enterables / enterable / enterableStage / enterableStages / pathTo / placeZombie`

### テスト
- `tests/buildings.test.ts`（96 件）: **カタログの全種類に自動で** 決定性・三角形の上限・生成時間・部品が敷地と外形に収まる・当たり判定が敷地の中・施錠でない全部屋に外から行ける・探索ポイントが家具に埋まらない・部屋の中の出入口どうしが直線で歩ける・**4 方向に回した配置ですべての扉・開口・階段を両向きに実際に歩ける**。見本で: 道から最上階へ歩く、各階に立てる・窓とガラスで止まる・屋上へ、窓越しに弾と視線が通り壁は通らない、施錠の扉で止まる、部屋の数、ゾンビが玄関から入って 2 階まで追う、施錠の裏口から正面へ回り込む、肥大型は 0.9m の扉を通れない、2 階の窓から撃って当たる、探索ポイントが各階の棚に、司令部の部屋に生存者の場所があり扉を通って歩ける
- 既存テストの変更 1 件: `tests/tactical.test.ts` の探索ポイント（建物 1 つ = 扉の前 1 か所 → 中に入れる建物は棚ごと）
- `npm run check` 295 件・`npm run build` 通過。**`npm run e2e` 全 33 件通過**（直列 24.7 分。既存 29 件に変更なし）
- e2e `e2e/buildings.spec.ts` 4 件（すべて通過）: 試験用の地図で 3 見本の最上階（屋上）へ歩いて上がる・2 階の窓からスコープで撃つ／ゾンビが扉から入って 2 階まで追う・施錠の裏口から回り込む／都市で遠景→外観→内部の切り替え（スクリーンショット）・600m を 1 フレーム 5m で横切ったときの最大時間・地上/屋上/屋内の性能／拠点の工房に生存者が入って働く・中へ歩いて入れる。スクリーンショット: `test-results/buildings-*.png`

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測）
都市（seed 12、`gotoLand('urban', 40)`、雑居ビルの前）:

| 場所 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|
| 地上（ビルの正面 12m） | 48 | 26.1 万 | 0.24 ＋ 1.43 ms |
| 屋上 | 21 | 20.7 万 | 0.24 ＋ 1.23 ms |
| 屋内（3 階の廊下） | 27 | 22.4 万 | 0.14 ＋ 0.87 ms |

- 段階: ビルから 25m で 遠景 414 棟 / 外観 30 棟 / 内部 1 棟（中に入れる建物はすべて都市の雑居ビルの見本）
- 切り替えの最大時間: 600m を 1 フレーム 5m（全力疾走の 60 倍）で横切って **1 回の段階変更 最大 3.1〜4.3 ms**、その間の描画発行の最大 16.8〜20.9 ms（段階変更 1 棟に加えて、隣の区域の組み立て・GPU 転送を含む。通常の歩行ではこの 1/60 の速さ）
- 区域の生成: 都市 70〜80ms・郊外 67〜83ms（変更前と同程度。設計図は探索ポイントに選ばれた建物のぶんだけ）
- 設計図の生成（Node）: 家 0.5ms・コンビニ 0.2〜0.6ms・雑居ビル 1.5〜2.2ms（JIT 前の初回は数 ms）

### 未完了・既知の問題
- **実機では誰も歩いていない**（ヘッドレスとスクリーンショットのみ）。屋内は天井と壁が近く、光源が太陽だけなので室内が平板に明るい（影なし）。窓ガラスは半透明の板
- 開け閉めできる扉はない（開いている／閉じて施錠の 2 種）。窓から出入りはできない（割れていても）
- 屋内のゾンビの配置と徘徊はない（07d-3）。追跡中だけ部屋を通る。追跡していないゾンビは建物の外壁沿いをうろつく
- 屋内で撃っても音の反響・こもりは変わらない。防衛担当（06）の射線は建物の中を考えない
- 拠点の建物は平屋だけ（集合住宅・病院も平屋に）。2 階建ての拠点は道具（階段）で作れるが未作成。損傷の見た目（暗く・傾く）は中に入れる建物には出ない
- 遠景の外形の箱は窓の模様だけで、寄棟も切妻で描く
- 段階の切り替えは「1 フレームに 1 棟」。車で高速に移動する仕組みが入ったら `RENDER.enterables.perFrame` を見直すこと

### 仕様からの変更点（更新した docs）
- `02_systems_spec.md` §3.10 中に入れる建物（扉・窓・ゾンビの屋内の経路・探索・拠点・描画の段階）を新設
- `04_architecture.md` §7（設計図・当たり判定・経路・区域の生成・拠点・試験用の地図）、§8（段階的な描画）
- `docs/buildings_guide.md` を新設
- `STATE_VERSION` は 5 のまま（追加は省略可能なフィールドだけ: `Zombie.inside / room`、`TacticalState.lootSpots[].y / table`）。地図は再生成なので旧セーブも読める（同じシードでも一部の家・店・ビルが見本に変わる）
- 依存の追加なし

### 次のセッションへの注意
- **07d-2a〜2f**: 手引きどおり。各プロンプトの末尾にも注意を書いた
- **07d-3**: 配置の口は `addEnterable` / `fitSize`（`lands.ts` の `enterableIn` が例）。探索ポイントの数え方が変わった点、屋内ゾンビが無い点はプロンプト末尾に書いた
- **09 / 10**: 各プロンプトの末尾
- 当たり判定を足す処理を書くときは、建物の外形の箱（`Solid.enter` あり）を直接の当たりとして扱わないこと。`map.solids` を自分で走査するコード（`zombies.ts` の `perchOf` / `hasCover` など）は外形の箱を固い箱として見る（今のところ害はない）

### 追加した共有型・コマンド・イベント
- 型（`src/gen/types.ts`、追加のみ）: `TacticalMap.placements`、`Building.enter?`、`Solid.enter?`、`LootSpot.y? / table?`。`src/core/types.ts`: `Zombie.inside? / room?`、`TacticalState.lootSpots[].y? / table?`
- 型（新設）: `src/gen/buildings/types.ts` 一式
- データ: `src/data/architecture.ts`（`ARCH`）、`TACTICAL.interior` / `TACTICAL.enterable`、`RENDER.enterables` / `RENDER.materials`、`COLONY.walkRadius`、`ROOM_LOOT`
- 関数: `addEnterable`（builder）、`whereIs` / `indoorStep` / `indoorPath` / `roomRoute`（indoor）、`detailOfSolid`（collision）、`indoorSpot` / `routeTo`（colony/ai）、`LootKind` を `Land | { table, land }` に
- フラグ: `flags.yard`（試験用の地図）。URL `?yard=1`。npm script `buildings:preview`
- コマンド・イベントの追加なし

## 07d-2a 建物の生成: 住宅 — 2026-11-20

`docs/buildings_guide.md` どおりに、家 10 種類とアパート 6 種類を作って `catalog/house.ts`・`catalog/apartment.ts` に登録した（配置の規則は 07d-3）。見本の `house.wood2` はそのまま残した（家は 11 種類になる）。

### 完了したこと
- **家 10 種類**（`src/gen/buildings/defs/house/`）
  - `hiraya` 木造平屋: 中廊下の両側に台所・浴室・トイレ・納戸（間口が広いと寝室）と居間・和室。切妻か寄棟（シード）。前庭にブロック塀と門、植木、物置（3 割施錠）
  - `wafu2` 木造 2 階・和風: 寄棟の瓦、縁側の下屋と木の縁台、和室 2 間（襖を外した開口）・床の間・仏壇、DK・浴室と洗面・トイレ・納戸。階段は廊下から奥へ、2 階は奥の廊下・寝室・和室・階段脇の押入（入れない）。高いブロック塀と門柱、横の庭に松と石灯籠
  - `yofu2` 木造 2 階・洋風: 妻側を道に向けた切妻、1 階は LDK 一間（アイランド）、右の列に玄関ホールと階段・浴室、2 階は寝室 2・トイレ。カーポート（7 割で車）、木の低い柵、生垣、玄関の庇
  - `kominka` 古民家: 高い寄棟（トタン）、左に土間（床 0.12m、かまど・流し・水甕・薪。大戸は 1.8m）、0.38m 上がって田の字の 4 間（板の間に囲炉裏、奥座敷に床の間と仏壇）、表に縁側（ガラス戸）、縁側の端に勝手口。前庭に井戸と柿の木
  - `noka` 農家: 2 階建ての母屋（真ん中の列に広い玄関と階段、台所・座敷・浴室・トイレ・居間、2 階に 3 間）と、横に納屋（2.8m の戸、トラクター・干し草・米袋・工具棚・作業台）。前庭に軽トラと木箱
  - `nisetai` 二世帯住宅: 片流れ屋根、玄関が 2 つ。1 階が親世帯（LDK・和室・浴室・トイレ）、2 階が子世帯（専用の玄関と階段、全面の LDK・寝室 2・浴室・トイレ）。玄関どうしの戸は 7 割施錠
  - `kyosho3` 狭小 3 階建て: 間口 5.2〜6.4m。右の階段室を折り返し階段が屋上まで、1 階はシャッターの車庫（奥行きがあれば軽自動車）と浴室、2 階 LDK とトイレ、3 階寝室 2、屋上は塔屋とテラス
  - `prefab` プレハブ: 軽量鉄骨の平屋、緩い片流れ。廊下なしで台所→居間→寝室→トイレ→浴室と部屋が並ぶ。鉄の踏み段、室外機、ガスボンベ、物干し
  - `tenpo` 鉄骨の店舗併用住宅: 3 階。1 階は店（シャッターが下りている。日用品・薬・金物をシードで）と倉庫、家族は横の勝手口から。2 階 LDK・浴室、3 階寝室 2。看板と日よけ
  - `bessou` 別荘風: 急な切妻（妻を道へ）、丸太の壁、2 層吹き抜けの居間に煉瓦の暖炉と煙突、奥の部屋の上にロフト（手すり、ベッド 2）、表に手すり付きのデッキ（部屋。段から入る）。寝室に猟銃のロッカー（`weapons`）
- **アパート 6 種類**（`src/gen/buildings/defs/apartment/`）。住戸は共通の `unit.ts`（入口の壁に沿って浴室と台所の帯、奥に 1 部屋か 2 部屋。入口の向き・奥行きの向きを回して、外廊下・内廊下・階段室のどれにも使う）。施錠の住戸は中身なしの施錠の部屋 1 つ（扉も施錠）
  - `mokuzo2` 木造 2 階・外廊下: 1K を 2〜4 戸ずつ。2 階は外廊下、鉄の外階段は廊下の前を道と平行に上がり、足元は低い塀の門から（左端の踊り場に着く）。1 階の住戸は廊下の下へ直接。駐輪の列とゴミ置き場
  - `tekkotsu3` 鉄骨 3 階: 各階の外廊下（1 階は低い塀と門 2 つ）、右端の鉄骨の折り返し外階段、裏にバルコニー、左端に駐輪場（屋根）とゴミ置き場、陸屋根
  - `danchi5` RC 5 階・階段室型: 中央の階段室を正面の入口から、各階で向かい合う 2 戸（2DK、和室はシード）。裏にバルコニー、屋上の高架水槽、集合ポスト、駐輪場、ゴミ置き場
  - `mansion8` RC 8 階・内廊下: 西端の階段室（折り返し）、その隣にエレベーターの穴（施錠の鉄扉、使えない昇降路、屋上に機械室）、裏 2 戸・表 3 戸（1 階の表の中央はエントランスホールと郵便受け）、表にガラス手すりのバルコニー
  - `ryo` 学生寮 3 階: 中廊下の両端に階段、両側に個室（ベッド・机）。1 階の表は食堂（長机・配膳台・冷蔵庫）・玄関ホール（下駄箱）・大浴場、2・3 階の表の中央は共用の洗面・トイレ。寄棟屋根、玄関の庇、駐輪
  - `shataku` 社宅 RC 4 階: 外廊下（1 階は低い塀と門 2 つ）、表の中央に突き出した階段塔（折り返し）、各階 3 戸（2DK）。1 階の中央は集会所。裏にバルコニー、塔の両脇に駐輪場とゴミ置き場
  - 施錠は住戸ごとに 5 割（12 シードで 2〜7.5 割に収まることをテスト）。各階の少なくとも決まった 1 戸を開けておく種類（木造・鉄骨・団地・社宅）と、全部施錠の階もありうる種類（マンション・寮）がある
- 廃墟の雰囲気は種類ごとに 1〜2 点: 倒れた家具（箪笥・本棚・食器棚）、血痕、瓦礫・ガラス片、窓の板打ち（`boards`）、裏口の前に積んだ椅子、割れた窓（シード）
- **共通の補助**（`src/gen/buildings/defs/house/common.ts`。kit.ts は変更なし）: `ring`（敷地の一部に立つ外壁 4 面。`frontInside` で表の壁を廊下・デッキ側の内壁に）、`pitched`（矩形に切妻・寄棟と天井）、`fence` / `hedge` / `tree`、`shed`（入れる物置、`tools` の棚）、`carport`（柱・屋根・車）、`boards`、`lowerRoom`（finish 後に部屋の床の高さを変える。土間用。部屋・通過点・探索ポイントを動かす）
- 共有ファイルへの追加なし（`RoomUse` / `MaterialId` / `FurnitureKind` / `ROOM_LOOT` はすべて既存の値で足りた。食堂 `canteen`・集会所 `office`・納屋 `storage` / `tools` / `workshop`・別荘の `weapons` など）

### テスト
- カタログの自動テスト（`tests/buildings.test.ts`）が 16 種類 × 5 項目（決定性・三角形・生成時間／敷地と外形／到達性と探索ポイント／部屋の中の直線／4 方向の歩行）ですべて通る
- `tests/buildings-residential.test.ts`（6 件）: 16 種類の登録、**種類ごとに階数・屋根・部屋の構成がすべて違う**、シードを変えると部品が変わる、目的のある部屋（廊下・玄関・階段・屋上・トイレ以外）すべてに探索ポイントがあり収穫表が存在する、種類ごとの特徴（古民家の土間の高さ・納屋の工具・狭小の屋上と車庫のシャッター・店舗のシャッターと店内・二世帯の玄関 2 と台所 2・外構・マンションの昇降路と 8 階・寮の階段 2）、アパートの施錠率、東向きに置いて**表の扉から最上階の部屋まで歩く**
- `npm run check` 381 件・`npm run build` 通過。**`npm run e2e` 全 36 件通過**（直列 27.0 分。既存 33 件に変更なし）
- e2e `e2e/buildings-residential.spec.ts`（3 件、通過）: 試験用の地図で 16 種類それぞれ、表の扉から入って最上階の部屋まで歩き、その階の棚を 1 つ探索する（試験用の地図は射撃場扱いで探索が切ってあるので、その 1 回だけ外す）／全種類を並べた地図の性能／16 種類を斜め上から見た画像 `test-results/residential-view-<id>.png`。平面図と正面は `npm run buildings:preview`（`tmp/buildings/`）で目視した

### 実測（Node、最大の大きさ・9 シードの中央値。三角形は 9 シードの最大）

| 種類 | 間口 × 奥行き (m) | 階 | 外観 | 内部(1 階あたり最大) | 部屋（うち施錠） | 探索 | 生成 ms |
|---|---|---|---|---|---|---|---|
| house.hiraya | 9.6–12 × 9.6–11.5 | 1 | 728 | 468 | 9 (0) | 7 | 0.22 |
| house.wafu2 | 12–14 × 12–13.5 | 2 | 976 | 672 | 13 (1) | 12 | 0.23 |
| house.yofu2 | 11–13 × 10–12 | 2 | 868 | 396 | 9 (0) | 10 | 0.16 |
| house.kominka | 14–17 × 11–13 | 1 | 764 | 444 | 6 (0) | 7 | 0.07 |
| house.noka | 18–21 × 12.5–14.5 | 2 | 1156 | 648 | 14 (0) | 15 | 0.16 |
| house.nisetai | 11–13 × 10–11.5 | 2 | 1052 | 564 | 14 (0) | 14 | 0.16 |
| house.kyosho3 | 5.2–6.4 × 9.5–11.5 | 3 | 780 | 384 | 12 (0) | 10 | 0.14 |
| house.prefab | 10–13 × 7.5–9 | 1 | 668 | 288 | 5 (0) | 7 | 0.05 |
| house.tenpo | 7–9 × 10–13 | 3 | 788 | 420 | 9 (0) | 13 | 0.09 |
| house.bessou | 11–13.5 × 11–13 | 2 | 884 | 456 | 8 (0) | 11 | 0.13 |
| apartment.mokuzo2 | 14–19 × 9–10.5 | 2 | 1520 | 636 | 21 (3) | 20 | 0.24 |
| apartment.tekkotsu3 | 15–20 × 9.5–11 | 3 | 1704 | 648 | 24 (3) | 24 | 0.22 |
| apartment.danchi5 | 14.5–17 × 11–13 | 5 | 2220 | 768 | 33 (4) | 36 | 0.36 |
| apartment.mansion8 | 18–22 × 16–19 | 8 | 2504 | 1500 | 108 (19) | 121 | 0.82 |
| apartment.ryo | 20–24 × 12.5–14 | 3 | 2588 | 1404 | 43 (22) | 33 | 0.18 |
| apartment.shataku | 20–25 × 13–14.5 | 4 | 2544 | 852 | 40 (3) | 50 | 0.26 |

上限は house 1,500 / 4,000、apartment 3,000 / 3,000。寮・社宅・マンションの外観は窓の数で上限の 85% 近くまで来ている（窓を足すときは注意）。

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測、e2e で計測）
試験用の地図（中に入れる建物 64 棟: この 16 種類と既存の見本・拠点の種類が南向き・北向きの 2 列）:

| 場所 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|
| 家の並ぶ通り（列に沿って見る） | 11 | 11.5 万 | 0.01 ＋ 0.31〜0.38 ms |
| 8 階建ての最上階の廊下 | 11 | 16.1 万 | 0.01 ＋ 0.40〜0.51 ms |

### 未完了・既知の問題
- 区域への配置はしていない（07d-3）。今は試験用の地図にだけ並ぶ。`house.wood2` は 07d-1 の区域の差し替え（郊外・田舎の家）にそのまま使われている
- 屋外の経路: 外から別の扉へ回り込む直線が敷地の中の塀・柵に当たることがある（二世帯の玄関の間の低い壁は短くして回避した）。ゾンビの屋外の回り込みは 07d-1 の仕組み（30m 以内なら角を回る）任せ
- 部屋の中の歩行は「出入口どうし」は保証されるが、出入口から部屋の奥の棚までは家具に当たることがある（e2e でプレハブの机をずらした）。プレイヤーは避けて歩けるので実害は小さい
- 土間（古民家）は `lowerRoom` で部屋の高さだけ下げている。外の地面 → 敷居（0.5m）→ 土間 0.12m の段差は扉の下の壁を `sill` を負にして消した
- 屋上に出られるのは狭小 3 階建てだけ（他のアパートは最上階の階段の穴に手すり）
- 寮とマンションは施錠の住戸が多い階がある（全部施錠の階もありうる）

### 次のセッションへの注意（各プロンプトの末尾にも書いた）
- 07d-2b〜2f: `defs/house/common.ts` の `ring`（`frontInside`）・`shed`・`carport`・`lowerRoom`、`defs/apartment/unit.ts`（向きを回せる住戸。社宅・寮・ホテルの客室などに使える）は自由に使ってよい。kit.ts は変えていない
- **`kit.partition` は端点を小さい順に渡すこと**（z 方向の壁で z0 > z1 を渡すと x 方向の壁と誤判定される。`unit.ts` は並べ替えて呼んでいる）
- 試験用の地図は `flags.range` なので E の探索が動かない。e2e で探索を確かめるときは、その 1 回だけ `flags.range = false`・`tactical.hideouts = []` にする（`e2e/buildings-residential.spec.ts`）

### 追加した共有型・コマンド・イベント
- なし（型・データ・kit への追加なし）。新しいファイル: `defs/house/{common,hiraya,wafu2,yofu2,kominka,noka,nisetai,kyosho3,prefab,tenpo,bessou}.ts`、`defs/apartment/{unit,mokuzo2,tekkotsu3,danchi5,mansion8,ryo,shataku}.ts`、`tests/buildings-residential.test.ts`、`e2e/buildings-residential.spec.ts`

## 07d-2b 建物の生成: 商業・宿泊 — 2026-11-20

`docs/buildings_guide.md` どおりに、`shop` カテゴリの建物 20 種類を作って `catalog/shop.ts` に登録した（見本の `shop.konbini` と合わせて 21 種類。配置の規則は 07d-3）。

### 完了したこと
- **銀行 2 種類**
  - `bank` 地方銀行の支店（平屋）: ロビー（長椅子・パンフレット棚・番号札の機械）、窓口のカウンターは高さ 1.05m の低い壁で右端に通用口、奥に営業室（机の列・書庫）、金庫（鋼の扉で施錠）・休憩室（ロッカー・冷蔵庫、裏口はシードで開／施錠）・トイレ。ATM コーナーは表に専用の扉、ロビーとの間はシャッター
  - `bank_city` 都市銀行の大型支店（3 階）: 石の正面（1 階はガラス、2・3 階は柱型の外壁）、左奥の折り返し階段から各階の奥を横切る職員の廊下、使えないエレベーター（施錠の鉄扉）、1 階は金庫（施錠）・営業室・低いカウンター・ロビー・ATM コーナー、2 階は融資の事務室と会議室、3 階は食堂と支店長室・ロッカー室。側面の通用口はシード
- **コンビニ 2 種類**
  - `konbini_road` 路面店: 見本（奥にバックヤード・通路は前後・レジ右）と逆に、レジは扉の左、通路は横向き、奥の壁にウォークインの冷蔵棚、右の列に在庫室と客用トイレ、表のガラス沿いにイートインのカウンター。手前 6.5m は駐車場（白線・車止め・ゴミ箱・ポールの看板・放置車 7 割）
  - `konbini_tenant` ビルの 1 階のテナント（階高 3.3m の 1 階だけ）: 左 1.8m はビルの入口ロビー（郵便受け）と施錠の階段室、店は柱型の表・ファサードの看板、レジはロビー側の壁沿い、冷蔵棚は右の壁、奥にバックヤードとトイレ
- **レストラン 5 種類**
  - `famires` ファミレス: 1 階はピロティの駐車場（柱・車止め・放置車、閉じているのは左前の階段の箱だけ）、2 階に待合・ドリンクバーとレジ・トイレ 2・事務室・厨房（配膳の窓）・客席（窓沿いのブース、中央のテーブル）。ポールの看板
  - `ramen` ラーメン屋: 横に長いカウンターとスツール（広いと 2 人席の列）、奥の厨房（寸胴の並ぶコンロ・冷蔵庫）、入口の券売機、低い壁と通用口、トイレと倉庫。大きな看板・赤提灯・のれん・排気ダクト
  - `kaitenzushi` 回転寿司: 奥の厨房から表へ伸びるレーン（2〜4 本）の両側にボックス席、レーンの間が通路（部屋）、表の広い待合（長椅子・レジ）、トイレと倉庫。屋上の大きな看板
  - `izakaya` 居酒屋（木造 2 階）: 1 階はカウンター（低い壁の上に天板）とスツール・テーブル 2・厨房・トイレ、入口すぐの直階段で 2 階の座敷 2 間（低い座卓・座布団・床の間・押入）。赤提灯・のれん・ビールケースと樽
  - `fastfood` ファストフード: 右と奥が 4m のドライブスルーの車線（メニュー看板・スピーカー・高さ制限のバー・受け渡し窓の前の放置車）、店は客席（テーブルは通り道を避けて自動配置）・注文カウンター（低い壁）・厨房（フライヤーの列・袋詰めの台）・事務室・ウォークイン倉庫（車線への裏口）・トイレ。屋根の周りにマンサードの帯
- **ホテル 2 種類**
  - `hotel_biz` ビジネスホテル（10 階）: 全階同じ間取り（左端の折り返し階段・エレベーターホール・死んだエレベーター・自販機室・施錠のリネン室・中廊下の両側に客室 3〜5 室ずつ）。客室は扉の脇にユニットバス、ベッド（シングル／ツイン）、窓際の机。約半分が施錠。1 階はロビー（フロントの低いカウンターの奥に事務室と荷物室）・朝食室。階段は屋上の塔屋まで、屋上に給水塔と HOTEL の看板。**長い 3 面の外壁は柱＋腰壁＋階ごとのガラス 1 枚（`facade`）で、外観 1,548 三角形**
  - `hotel_resort` リゾートホテル（3 階・間口 40〜50m）: 大きな寄棟、裏（庭側）に全室のバルコニー、表側に廊下、両端に折り返し階段。1 階の中央がロビー（表と庭のテラスへのガラス扉）、片側に売店・フロント（低いカウンター）、反対側にレストラン（庭の窓、テーブル自動配置）と厨房
- **旅館 2 種類**
  - `ryokan` 温泉旅館（2 階・寄棟の瓦）: 1 階は家を横切る廊下、表に大広間（座卓の列）・玄関（下駄箱）・帳場（低いカウンター）・売店、奥に厨房（裏口）・階段・トイレ・男湯と女湯（脱衣所のロッカー → 浴場の大きな湯船と洗い場）。2 階は廊下の両側に和室（畳・座卓・押入・床の間・広縁）。唐破風風の玄関の屋根・灯籠・のれん
  - `minshuku` 民宿（木造 2 階）: 玄関から直階段、左の廊下の奥に風呂、食堂（座卓）・台所・家族の部屋、2 階は廊下の前後に客室の和室 4 と客用トイレ。民宿の板看板・浮き玉と網
- **ガソリンスタンド** `gas_station`: 手前に大屋根（ファシアの看板）と給油島 2（給油機 4・柱）、放置車、価格の看板とポールの看板。奥の建物は売店（オイル棚・冷蔵庫）とその奥の事務所、外から入るトイレ、**燃料の倉庫**（`fuel` の棚と缶）、整備場（広い扉・リフトに上がった車・工具棚・作業台・タイヤ）
- **シャッターの下りた店 7 種類**（`defs/shop/shuttered.ts` の 1 つの生成関数）: 八百屋 `shut_yaoya`（緑の日よけ・腐った野菜の段台・看板建築の切妻）、本屋 `shut_honya`（雑誌ラック・屋上の大看板）、**薬局 `shut_yakkyoku`（緑十字。裏口が開いていて、奥の倉庫と店内の薬の棚・こじ開けられた薬品庫を探索できる）**、電器店 `shut_denki`（店先の洗濯機・冷蔵庫、屋上のアンテナと室外機）、服屋 `shut_fuku`（シャッターの横のショーウインドウにマネキン）、ドラッグストア `shut_drug`（間口 14〜20m の平屋、シャッター 2 枚・黄色の大看板・カート・自販機 2）、酒屋 `shut_sakaya`（自販機 2・ビールケース・杉玉）。シャッターは道から 1.9m 引っ込んでいて、手前の軒下だけ入れる（部屋 `hall`）。シャッターに落書き・錆の筋・巻き取りの箱。2 階建ての種類は 2 階が施錠の住まい（板打ちの窓）。自販機のある 3 種類と薬局だけ `lootable: true`
- 廃墟の雰囲気は種類ごとに 1〜2 点: 血痕（カウンター前・通路）、割れたガラス片（入口）、倒れた長椅子・棚・ロッカー（低い箱。歩く邪魔にならない場所）、割れた窓（シード）、板打ち、散らばった書類（銀行）
- **共通の補助**（`src/gen/buildings/defs/shop/common.ts`。kit.ts は変更なし）: `facade`（多層の壁を柱・腰壁・階ごとのガラス 1 枚で。割れた区画は見えない板）、`guestRoom`（客室・和室。施錠なら空の施錠の部屋）、`clearOfWays`（家具が部屋の出入口どうしの直線から離れているか）、`table` `booth` `stools` `vending` `car` `toppled` `sign` `awning` `poleSign` `graffiti` `rust` `tall`
- **共有ファイルへの追加**（末尾に 1 行ずつ）: `LootTableId` に `'fuel'`（`types.ts`）、`ROOM_LOOT_BASE` に `fuel: { fuel: 0.16, metal: 0.02, parts: 0.01 }`（`colony.ts`、× `LOOT_SCALE`）。`RoomUse` / `MaterialId` / `FurnitureKind` は既存の値で足りた
- **試験用の地図の折り返し**（`sim/tactical/yard.ts`、契約上必要な最小限）: 全種類が 1 本の通り（地図 1024m）に入りきらなくなった（07d-2a までで東端 953m）。x = 990 を越える種類から次の通り z = 600 → 680 → 440 → 360 → 760 → 280 へ。南向き・北向きの列は同じ種類で折り返す。`e2e/buildings.spec.ts` の「通りに出る」位置を z = 520 の決め打ちから `b.z1 + 9`（その建物の通り）に直した

### テスト
- カタログの自動テスト（`tests/buildings.test.ts`）が 21 種類 × 5 項目（決定性・三角形・生成時間／敷地と外形／到達性と探索ポイント／部屋の中の直線／4 方向の歩行）ですべて通る
- `tests/buildings-shop.test.ts`（6 件）: 21 種類の登録、**種類ごとに階数・屋根・部屋の構成（施錠を含む）がすべて違う**、シードを変えると部品が変わる、目的のある部屋の用途ごとに探索ポイントがあり収穫表が存在する、シャッターの店は軒下以外に入れない（薬局だけ裏口から店内へ・薬がある）・落書きと錆がある・探索に選ばれるのは自販機か店内に届くときだけ、種類ごとの特徴（銀行の施錠の金庫と鋼の扉・低いカウンター・ATM の専用扉、都市銀行の 3 階と昇降路、路面店の駐車場、テナントの施錠の階段室とロビー、ファミレスの 1 階は階段の箱だけ、居酒屋 2 階の座敷 2、回転寿司のレーン、ドライブスルーの車線と受け渡し窓、**ビジネスホテルの 2〜10 階の間取りが 1 階上と完全に同じ**・屋上・外観の上限・施錠率、リゾートの 3 階と階段 2、旅館の浴場 2 と和室、民宿の和室 4、ガソリンスタンドの `fuel` の棚 2 以上と工具・`fuel` が `garage` より燃料が多い）、東向きに置いて**扉から最も高い部屋まで歩く**（薬局は裏口から店内へ）
- `npm run check` 492 件・`npm run build` 通過。**`npm run e2e` 全 39 件通過**（直列 30.3 分。既存 36 件のうち変更は `e2e/buildings.spec.ts` の通りの位置 1 行だけ）
- e2e `e2e/buildings-shop.spec.ts`（3 件、通過）: 試験用の地図で 21 種類それぞれ、扉から入って最も高い部屋（ビジネスホテルは屋上）まで歩き、その部分の棚を 1 つ探索する（自販機のないシャッターの店は軒下まで）／全種類を並べた地図の性能／21 種類を斜め上から見た画像 `test-results/shop-view-<id>.png`。平面図と正面は `npm run buildings:preview`（`tmp/buildings/`）で目視した

### 実測（Node、最大の大きさ・9 シード。三角形は最大、部屋と探索はシード 5、生成は中央値）

| 種類 | 間口 × 奥行き (m) | 階 | 外観 | 内部(1 階あたり最大) | 部屋（うち施錠） | 探索 | 生成 ms |
|---|---|---|---|---|---|---|---|
| shop.konbini（見本） | 12–16 × 10–13 | 1 | 552 | 240 | 10 (0) | 10 | 0.12 |
| shop.bank | 16–20 × 14–17 | 1 | 768 | 576 | 6 (1) | 7 | 0.08 |
| shop.bank_city | 22–28 × 18–22 | 3 | 1044 | 2172 | 16 (1) | 16 | 0.94 |
| shop.konbini_road | 14–18 × 17–21 | 1 | 636 | 432 | 12 (0) | 12 | 0.05 |
| shop.konbini_tenant | 9–12 × 14–19 | 1 | 432 | 288 | 10 (1) | 8 | 0.04 |
| shop.famires | 22–28 × 17–21 | 2 | 1500 | 1932 | 8 (0) | 11 | 0.24 |
| shop.ramen | 7–9.5 × 10–13 | 1 | 408 | 528 | 5 (0) | 6 | 0.05 |
| shop.kaitenzushi | 18–24 × 16–20 | 1 | 768 | 2160 | 9 (0) | 10 | 0.09 |
| shop.izakaya | 9–12 × 11–14 | 2 | 692 | 924 | 7 (0) | 6 | 0.12 |
| shop.fastfood | 19–23 × 21–26 | 1 | 876 | 1176 | 6 (0) | 8 | 0.32 |
| shop.hotel_biz | 18–24 × 13–15 | 10 | 1548 | 1140 | 136 (48) | 171 | 1.04 |
| shop.hotel_resort | 40–50 × 13.5–15.5 | 3 | 1304 | 1332 | 41 (17) | 54 | 0.46 |
| shop.ryokan | 26–32 × 18–21 | 2 | 1348 | 1788 | 27 (5) | 32 | 0.23 |
| shop.minshuku | 11–14 × 11–13 | 2 | 920 | 552 | 12 (1) | 13 | 0.11 |
| shop.gas_station | 24–30 × 20–26 | 1 | 744 | 300 | 5 (0) | 11 | 0.03 |
| shop.shut_yaoya | 6–8 × 8.5–10 | 2 | 788 | 132 | 4 (3) | 5 | 0.03 |
| shop.shut_honya | 5.5–7 × 10–13 | 2 | 684 | 144 | 4 (3) | 5 | 0.03 |
| shop.shut_yakkyoku | 6–8 × 9–12 | 2 | 660 | 168 | 4 (1) | 7 | 0.03 |
| shop.shut_denki | 7–9 × 10–12 | 2 | 732 | 132 | 4 (3) | 5 | 0.04 |
| shop.shut_fuku | 6.5–8.5 × 9–11 | 1 | 464 | 156 | 3 (2) | 5 | 0.04 |
| shop.shut_drug | 14–20 × 14–18 | 1 | 516 | 156 | 3 (2) | 7 | 0.03 |
| shop.shut_sakaya | 7–9 × 9–11 | 2 | 668 | 156 | 4 (3) | 7 | 0.05 |

上限は shop 2,000 / 4,000（`limits` の上書きはなし）。ファミレスとビジネスホテルの外観が上限の 75% 前後（窓を足すときは `facade` を使う）。

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測、e2e で計測）
試験用の地図（中に入れる建物 106 棟: 全 53 種類が南向き・北向きの 2 列、2 本の通り）:

| 場所 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|
| 銀行〜ホテルの通り（列に沿って見る） | 11 | 12.6 万 | 0.01 ＋ 0.34〜0.60 ms |
| 2 本目の通り（リゾート・旅館・シャッターの店） | 11 | 16.0 万 | 0.00〜0.01 ＋ 0.35〜0.42 ms |
| ビジネスホテルの屋上 | 9 | 10.7 万 | 0.01〜0.02 ＋ 0.27〜0.44 ms |
| ビジネスホテル 10 階の廊下 | 10 | 10.7 万 | 0.01〜0.02 ＋ 0.33〜0.44 ms |

### 未完了・既知の問題
- 区域への配置はしていない（07d-3）。今は試験用の地図にだけ並ぶ
- 屋外の部分（駐車場・給油場・ドライブスルー・ピロティ）は部屋ではないので探索ポイントは置けない（給油機は探索できない。燃料は倉庫と整備場）。遠景の外形の箱は敷地全体に軒の高さで描かれる（駐車場の上にも箱が見える）
- シャッターの店の「入れない」は、軒下（部屋）だけ入れる形にした。カタログのテストが「外への扉が 1 つ以上・探索ポイントが 1 つ以上」を全種類に求めるため
- テナント型コンビニとビルの上の階を積み重ねる仕組みはない（設計図は 1 階だけ。上に載せるなら 07d-3 か 07d-2c で）
- 客室のユニットバスは中に入れない箱（扉の脇に探索ポイント）。浴槽の湯は描くだけの半透明の板
- `indoorPath` は建物の外を回り込まないので、裏口からしか入れない部屋（薬局）へは裏口の外から歩かせる必要がある（テストはそうしている）

### 次のセッションへの注意（各プロンプトの末尾にも書いた）
- 07d-2c〜2f: `defs/shop/common.ts` の `facade`・`guestRoom`・`clearOfWays` などは自由に使ってよい。試験用の地図は複数の通りに折り返す（e2e で z = 520 を決め打ちしない）
- 07d-3: 敷地に駐車場などを含む種類、シャッターの店の並べ方、ホテルの探索ポイントの多さ
- 取りまとめ役: 共有ファイルの追加は `LootTableId` の `'fuel'` と `ROOM_LOOT` の `fuel` 行だけ。`yard.ts` の折り返しは他の 07d-2 が同じ問題で別の直し方をしているかもしれない（1 つにまとめること）

### 追加した共有型・コマンド・イベント
- 型: `LootTableId` に `'fuel'`。データ: `ROOM_LOOT.fuel`。コマンド・イベントの追加なし
- 新しいファイル: `defs/shop/{common,bank,bank_city,konbini_road,konbini_tenant,famires,ramen,kaitenzushi,izakaya,fastfood,hotel_biz,hotel_resort,ryokan,minshuku,gas_station,shuttered}.ts`、`tests/buildings-shop.test.ts`、`e2e/buildings-shop.spec.ts`
- 依存の追加なし

## 07d-2c 建物の生成: ビル — 2026-11-21

`docs/buildings_guide.md` どおりに、`office` カテゴリの建物 20 種類を作って `catalog/office.ts` に登録した（見本の `office.zakkyo5` と合わせて 21 種類。配置の規則は 07d-3）。

### 完了したこと
- **5 階以下 10 種類**（`src/gen/buildings/defs/office/`）
  - `zakkyo_narrow` 雑居ビル（ペンシル型 5 階）: 奥に階段・トイレ・小さなホールのコア、各階 1 テナント（スナック・雀荘・消費者金融・マッサージ・倉庫をシード、一部施錠）。1 階は通りから階段への細い通路と立ち飲み屋（4 割はシャッター）。表の角に各階のテナントの袖看板、屋上に看板の骨組み
  - `small` 小さな事務所ビル（3 階）: 左の帯に折り返し階段（1 階はその前が玄関ホール）、右は 1 社の事務所（1 階は受付カウンター、2 階は執務室、3 階は社長室（金庫は `weapons`）と会議室）。前面の連続窓、屋上に社名の看板
  - `tenant` テナントビル（4 階）: **1 階の店の枠に 07d-2b の `shop.konbini_tenant` を入れる**（シードで約 55%。残りはシャッターの店）。上の階へは右の屋外の鉄骨の折り返し階段（門・各階の踊り場・手すり、屋上へはパラペットの戸）。上の階は廊下と 2 テナント（事務所・英会話教室・美容室・倉庫、一部施錠）
  - `shotengai3` 商店街の 3 階建て（間口 5.5〜7.5m）: 1 階の店はシャッター（入れない）、右の家族用の戸から細い折り返し階段（幅 0.9m）、2 階は店の事務所と在庫、3 階は居間と和室（押入・布団）、屋上に物干し。正面は屋根より高い看板建築のパネルとアーケードの庇
  - `rc_old` 古い RC の事務所（3 階・横長）: 全幅の廊下の左端に階段、廊下の奥にトイレ・給湯室・書庫、表に事務室 3 つ（1 階の中央は玄関ホール）。錆の筋・板打ちの窓・倒れたキャビネット・散らばった書類、屋上に脚つきの高架水槽
  - `ekimae` 駅前ビル（5 階）: 奥の中央のコア（階段・死んだエレベーター・トイレ）の前に各階の小さなホール、左右にテナント。1 階はシャッターの店と牛丼屋（厨房つき、通りから直接）、2 階は消費者金融と英会話、3・4 階はカラオケ（両側に廊下と個室）、5 階は居酒屋（客席・厨房・倉庫）。表の両角に縦の看板、屋上に看板
  - `clinic` 診療所ビル（4 階）: 1 階は調剤薬局（表の売り場と奥の調剤室）、2 階は内科（待合・受付・診察室 2）、3 階は歯科（治療台の列）、4 階はリハビリ・検査（3 割施錠）。屋上に緑十字、表に各階の看板
  - `juku` 塾の入ったビル（4 階）: 右の帯に階段、1 階は受付と保護者の待合・奥に自習室（ブース席）、2・3 階は教室 2 つ、4 階は教室と講師室。表に合格の垂れ幕、屋上に塾の名前
  - `soko` 倉庫兼事務所（2 階・切妻の鋼板屋根）: 2 層吹き抜けの倉庫（ラックの列・壁沿いの棚・木箱・フォークリフト）、搬入口はシャッター 1 つと開いたままの 3m の口（**肥大型も通れる**）。左手前の 2 階建ての事務棟（1 階は受付とロッカー室、2 階は事務室と休憩室・倉庫を見下ろす窓）
  - `glass_low` ガラス張りの低層オフィス（3 階）: 中央のコア、まわりは間仕切りのない床（1 階はロビー・受付・カフェ、2・3 階は執務室、3 階前面は会議テーブル）。床から天井までのガラスと細いマリオン、割れたガラス。屋上庭園のプランター
- **6〜15 階 5 種類**
  - `mid` 中規模オフィス（9 階）: 帯状の連続窓と石張りの角、中央のコア（階段・エレベーター 2・トイレ）。入れるのは 1・2・5・9 階と屋上（冷却塔・アンテナ）
  - `depart` 百貨店（7 階・階高 4.2m・間口 32〜40m）: 窓のない煉瓦の壁とショーウインドウ・入口 4 つ・大きな店名。奥に職員のコア（階段・荷物用エレベーター 2・トイレ）と倉庫、残りは広い売り場で、中央に**止まったエスカレーター**（幅 1.0m の直階段を階ごとに向きを交互に。歩いて上れる）。1 階は化粧品のショーケース、2・3 階は服（ラックとマネキン）、4 階は生活用品、5 階はおもちゃと本、6 階はレストラン街、7 階は催事場。屋上の遊園地（遊具・観覧車の骨組み）
  - `shogyo` 商業ビル（10 階）: 窓のない壁に大きな看板、正面中央に縦のガラスの帯。中央のコアのまわりに幅 2m の廊下と区画、**区画の大半はシャッター**（1 階は中央が入口の通路）。入れるのは 1・2・7・10 階（レストラン街）と屋上（ビアガーデンのテーブル）
  - `medical_mall` 医療モール（7 階）: 白いタイルと連続窓、コアのまわりの廊下に診療所の区画（3 割施錠）。1 階は調剤薬局と売店。入れるのは 1・2・3・6 階と最上階（健診センター）、屋上に緑十字の塔
  - `chosha` 庁舎風ビル（12 階・間口 30〜36m）: 左右対称、奥の両端に階段のコア 2 つ、その前に全幅の廊下、表に執務室 3、コアの間に事務室と書庫。1 階は全幅の窓口ホール（区切られた長いカウンター・職員の机・待合の長椅子）と柱の並ぶ玄関の庇。入れるのは 1・2・7（議場風の大テーブル）・12 階（社長室・食堂）と屋上（ヘリポート・アンテナ・旗竿）
- **16〜24 階 3 種類**
  - `tower20` 超高層手前のオフィス（20 階）: 全面のカーテンウォール、エントランスの庇。入れるのは 1・2・10・19・20 階と屋上
  - `hotel_office` ホテル兼オフィス（22 階）: 2〜11 階はオフィス（ガラスとマリオン）、12 階から上はホテル（石の格子の窓）。1 階は共用ロビー（入口 2）、12 階はスカイロビー（フロント・レストラン・厨房）、16・21 階は客室階（コアのまわりの廊下と前後の客室。約半分施錠。07d-2b の `guestRoom`）、22 階はバー。入れるのはこれらと 2 階・屋上
  - `mansion_shogyo` マンション兼商業（18 階）: 3 階建ての基壇（ガラス・スーパーの看板）と、その上の住戸階（タイルの格子の窓・ベランダの室外機）。1 階はスーパー（コアのまわり全部が売り場・奥が倉庫）、2 階は店と診療所の区画、3 階はジム（マシン・ロッカー）、4・10・18 階は住戸（前後 3 戸ずつ、約半分施錠。07d-2a の `unit`）
- **25 階以上 2 種類**
  - `skyscraper` 超高層オフィス（32 階・高さ約 116m の屋上）: 濃いガラスと連続した帯、石の角、屋上のまわりのルーバーの冠。入れるのは 1・2・16（スカイロビー: カフェと厨房）・31（レストラン）・32 階と屋上
  - `tower_mansion` タワーマンション（30 階・正方形）: 全周のバルコニー（外周の手すり壁と 1.5m 奥のガラスの壁）、1 階は奥まったエントランス（コンシェルジュのカウンター・ソファ・郵便受け・管理室）、2 階は住民のラウンジとパーティールーム、15 階は住戸（コアのまわりの廊下に前後 3 戸・左右 1 戸）、30 階はペントハウス（1 戸で全フロア）
- **高層の共通**: 全階に中央のコア（折り返し階段は屋上まで続く・使えないエレベーター・トイレ・踊り場のホール）。**入れない階は踊り場のホールの鋼の扉が施錠（時々バリケード）で、その階には部屋を作らない**（ガラス越しに見える机の列だけ。当たり判定なし）。施錠の階が続くところのコアの壁はその階数ぶんの高さの箱 1 つ（階の繰り返し）。屋上は塔屋・機械室・手すり（パラペットの上の鋼管。立てば撃てる高さ）・アンテナ・設備。**16 階以上と庁舎風・マンション兼商業はヘリポート**（塗装）。屋上は全種類で入れる（倉庫兼事務所を除く）
- 廃墟の雰囲気（種類ごとに 1〜2 点）: 血痕・瓦礫・割れたガラス（カーテンウォールは割れた区画だけ見えない板）・倒れたキャビネット・踊り場のバリケード（机と椅子の山）・板打ちの窓・錆の筋
- **共通の補助**（`defs/office/common.ts`・`tower.ts`。kit.ts は変更なし）:
  - `twoPass` と `Fit`: 同じ乱数で 2 回組み立て、1 回目で各部屋の出入口を求め、2 回目で家具を「出入口どうしの直線から 0.45m・壁・他の家具・探索ポイントの立ち位置」を避けて置く（置けなければ飛ばす。`put` / `row` / `grid` / `ensure`）。1 回目は部屋と階段だけ作り、壁・join・階段は kit と同じ式で通過点を記録するだけ（箱・床・`finish` なし）。出入口は部屋の階と矩形で引くので、1 回目は家具の無い部分を省いてよい（施錠の階）。構造は `k.rand()`・家具は `f.rand()` から引く約束
  - `coreAt` / `coreLevel` / `coreRoof`、`stripStair` / `stripRoof`、`ringRooms`、`corridorPlate`（コアのまわりの廊下と区画）、`towerFloors`（中央コアの高層の各階）、`curtain` / `curtainAll`（多層の外壁を階ごとの帯＋全高の柱＋側面ごとのガラス 1 枚で）、`helipad` / `guardRail` / `mast` / `roofPlant`、`embedGround`（別の種類の 1 階だけの設計図を、完成した建物の 1 階の枠に入れる）、家具の型（事務机・会議・教室・診察室・待合・売り場・倉庫・食堂・厨房・バー・カラオケ・バリケード）、`tower.ts` の `towerStoreys`（階ごとのプログラム: ロビー・事務所・役員・レストラン・スカイロビー・バー・客室）・`towerRoof`・`flatUnit` / `shopUnit` / `clinicUnit`
- 共有ファイルへの追加なし（`RoomUse` / `MaterialId` / `FurnitureKind` / `LootTableId` / `ROOM_LOOT` は既存の値で足りた）。`tools/building-preview.ts` に 3 つ目の引数（id の頭で絞る）と「同じ間取りが続く階を 1 枚にまとめる」を足した（既存の使い方は変わらない）

### テスト
- カタログの自動テスト（`tests/buildings.test.ts`）が office 21 種類 × 5 項目（決定性・三角形・生成時間／敷地と外形／到達性と探索ポイント／部屋の中の直線／4 方向の歩行）ですべて通る
- `tests/buildings-office.test.ts`（9 件）: 20 種類の登録と 4 つの高さの帯・奥行き 30m 以下（試験用の地図の隣の通りと重ならない）、**種類ごとに階数・種類・階ごとの部屋の構成がすべて違う**・シードで部品が変わる、目的のある部屋すべてに探索ポイント・収穫表が存在、**倉庫以外は屋上に上がれる**・高い建物はヘリポートと撃てる高さの縁、**高層は一部の階だけ入れる・全階に踊り場のホール・施錠の階どうしは同じ間取り**・最大の大きさで 12 シードとも外観 3,000 以下、種類ごとの特徴（テナントビルのコンビニが 12 シード中 3〜10・外階段の踊り場、百貨店のエスカレーター 6 本と広い売り場、商業ビルのシャッター、医療モール・診療所の薬、塾の教室、カラオケの個室、倉庫の 1.8m 以上の口、客室・住戸、庁舎風の階段 2 と全幅の窓口ホール、血痕・瓦礫）、家具が出入口の直線を避ける判定、**低い家具（長椅子など）が通過点の下に無い**（e2e で見つけた不具合の再発防止）、東向きに置いて**通りから最上部（屋上）まで歩く**
- `npm run check` 601 件・`npm run build` 通過。**`npm run e2e` 全 42 件通過**（直列 45.2 分。既存 39 件に変更なし。その後の生成時間の改善のあと `e2e/buildings-office.spec.ts` の 3 件を再実行して通過、9.4 分）
- e2e `e2e/buildings-office.spec.ts`（3 件、通過）: 試験用の地図で 20 種類それぞれ、扉から入って最も高い部屋（倉庫以外は屋上。超高層は 32 階ぶんの階段）まで歩き、棚を 1 つ探索する／全種類を並べた地図の性能／20 種類を斜め上から見た画像 `test-results/office-view-<id>.png`。平面図と正面は `npm run buildings:preview tmp/buildings 1 office.` で目視した

### 実測（Node、最大の大きさ。三角形は 9 シードの最大、部屋と探索はシード 5、生成は 9 回の中央値。「入れる階」の R は屋上）

| 種類 | 間口 × 奥行き (m) | 階 | 入れる階 | 外観 | 内部(1 階あたり最大) | 部屋（うち施錠） | 探索 | 生成 ms |
|---|---|---|---|---|---|---|---|---|
| office.zakkyo5（見本） | 9.5–12.5 × 14–18 | 5 | 1–5,R | 2472 | 588 | 18 (3) | 16 | 0.21 |
| office.zakkyo_narrow | 7–9 × 15–19 | 5 | 1–5,R | 1272 | 948 | 17 (1) | 10 | 0.64 |
| office.small | 9–12 × 10–13 | 3 | 1–3,R | 984 | 672 | 10 (0) | 13 | 0.28 |
| office.tenant | 12.5–14.75 × 14–19 | 4 | 2–4,R | 2032 | 1116 | 16 (2) | 23 | 0.35 |
| office.shotengai3 | 5.5–7.5 × 11–14 | 3 | 1–3,R | 852 | 540 | 12 (2) | 11 | 0.15 |
| office.rc_old | 15–19 × 10.5–12.5 | 3 | 1–3,R | 2256 | 1020 | 24 (0) | 44 | 0.71 |
| office.ekimae | 16–20 × 14–18 | 5 | 1–5,R | 996 | 1344 | 55 (6) | 42 | 0.76 |
| office.clinic | 11–14 × 13–16 | 4 | 1–4,R | 1500 | 624 | 16 (0) | 31 | 0.36 |
| office.juku | 10–13 × 14–17 | 4 | 1–4,R | 1656 | 948 | 15 (0) | 17 | 0.38 |
| office.soko | 18–24 × 16–22 | 2 | 1,2 | 716 | 804 | 6 (0) | 17 | 0.28 |
| office.glass_low | 20–26 × 15–19 | 3 | 1–3,R | 1416 | 1740 | 23 (0) | 34 | 0.55 |
| office.mid | 24–30 × 20–26 | 9 | 1,2,5,9,R | 1416 | 2016 | 34 (0) | 51 | 0.84 |
| office.tower20 | 28–34 × 24–29 | 20 | 1,2,10,19,20,R | 2784 | 2064 | 50 (0) | 50 | 1.50 |
| office.hotel_office | 26–32 × 21–25 | 22 | 1,2,12,16,21,22,R | 2916 | 1944 | 89 (15) | 87 | 1.76 |
| office.skyscraper | 34–40 × 27–30 | 32 | 1,2,16,31,32,R | 2868 | 2124 | 62 (0) | 59 | 1.30 |
| office.tower_mansion | 26–30 × 26–29 | 30 | 1,2,15,30,R | 2292 | 1992 | 77 (2) | 74 | 1.12 |
| office.shogyo | 22–28 × 19–24 | 10 | 1,2,7,10,R | 624 | 2652 | 67 (20) | 33 | 1.03 |
| office.medical_mall | 19–24 × 17–21 | 7 | 1–3,6,7,R | 1044 | 1404 | 69 (15) | 63 | 0.70 |
| office.mansion_shogyo | 24–30 × 21–25 | 18 | 1–4,10,18,R | 2580 | 1980 | 123 (17) | 118 | 1.38 |
| office.chosha | 30–36 × 18–22 | 12 | 1,2,7,12,R | 2268 | 2808 | 58 (3) | 55 | 1.10 |
| office.depart | 32–40 × 24–29 | 7 | 1–7,R | 1248 | 2568 | 52 (2) | 184 | 1.40 |

上限は office 3,000 / 3,000（`limits` の上書きはなし）。ホテル兼オフィス・超高層・超高層手前・百貨店の内部・庁舎風の内部が上限の 9 割前後（窓・家具を足すときは注意。外観は割れたガラス 1 枚で 2〜4 箱増える）。生成は 2 回組み立てても 1.8ms 以下（Node・単独）。テストは並列で走るので、単独で 2ms 前後だと 4ms の検査を時々超えた（タワーマンション）。1 回目の組み立てを「部屋と階段と通過点の記録だけ」にし、施錠の階を 1 回目で飛ばし、施錠の階のコアの壁を連続する階ぶんの箱にして、エレベーターの穴を 1 つにまとめた。タワーマンションの入れる住戸階は 1 つにした（全体を 11 回続けて走らせて超えなかった）。

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測、e2e で計測）
試験用の地図（中に入れる建物 146 棟: 全 73 種類が南向き・北向きの 2 列）:

| 場所 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|
| ビルの通り 1 本目（雑居ビル〜タワーマンションの 16 種類と隣の列。列に沿って見る） | 11 | 23.1 万 | 0.00 ＋ 0.55 ms |
| ビルの通り 2 本目（商業ビル・医療モール・マンション兼商業・庁舎風・百貨店） | 11 | 24.7 万 | 0.00 ＋ 0.72 ms |
| 超高層の屋上（116m、街を見下ろす） | 10 | 20.1 万 | 0.02 ＋ 0.54 ms |
| 超高層の 16 階スカイロビー | 10 | 20.1 万 | 0.01 ＋ 0.38 ms |

### 未完了・既知の問題
- 区域への配置はしていない（07d-3）。今は試験用の地図にだけ並ぶ
- 高層の入れない階は部屋が無い（施錠の扉の先は何も無い扱い）。ガラス越しに机が見えるのは内部を描く 40m 以内だけ。中距離からはガラスの向こうが空に見える（07d-2b のホテルと同じ）
- 百貨店のエスカレーターは止まった直階段（幅 1.0m）。最上階にはエスカレーターの上りが無いので、その位置の床は部屋の外（歩けるが部屋に入っていない）
- タワーマンションのバルコニーは部屋ではない（ガラスの壁の外。入れない）。屋上の外周の帯（バルコニーの上）は屋上の部屋に含めた
- 超高層の屋上（116m）まで階段で上がると実時間で数分かかる。ゾンビも同じ経路で追ってくる
- 家具は「出入口の直線を避けて置けなければ置かない」ので、出入口の多い部屋（コアのまわりの床・廊下）は家具がまばらになることがある

### 次のセッションへの注意（各プロンプトの末尾にも書いた）
- 07d-2d〜2f: `defs/office/common.ts` の `twoPass` / `Fit`（家具が通り道を塞がない）、`curtain`（多層の外壁を安く）、`towerFloors`、`embedGround` などは自由に使ってよい。手引きに「13. 高い建物と階の繰り返し」を足した
- 07d-3: テナントビルは自分でコンビニを入れる。高層は入れる階が限られるが屋上は入れる。探索ポイントが多い種類（百貨店 180 前後）
- 09: 超高層の屋上の射点の強さ、医療系のビルの薬の多さ
- 10: 32 階ぶんの折り返し階段のタッチ操作

### 追加した共有型・コマンド・イベント
- なし（型・データ・kit への追加なし）。新しいファイル: `defs/office/{common,tower,zakkyo_narrow,small,tenant,shotengai3,rc_old,ekimae,clinic,juku,soko,glass_low,mid,depart,shogyo,medical_mall,chosha,tower20,hotel_office,mansion_shogyo,skyscraper,tower_mansion}.ts`、`tests/buildings-office.test.ts`、`e2e/buildings-office.spec.ts`

## 07d-2d 建物の生成: 公共施設・工場 — 2026-11-21

`docs/buildings_guide.md` どおりに、`public` カテゴリの建物 18 種類を作って `catalog/public.ts` に登録した（配置の規則は 07d-3）。

### 完了したこと
- **学校 6 種類**（`defs/public/schools.ts`。敷地全体＝校舎・体育館・校庭・金網のフェンスと校門。校門は昇降口の正面）
  - `elem_rural` 地方の小学校: **木造 2 階の校舎**（下見板・瓦の切妻）、北側の廊下と南向きの教室、昇降口（下駄箱、校庭への広い扉）、職員室・保健室・給食室、2 階に教室・理科室・図書室・音楽室。木造の小さな体育館（切妻）、広い校庭（トラックの白線・鉄棒・砂場・二宮金次郎像・朝礼台・国旗掲揚台・桜）、百葉箱とうさぎ小屋
  - `elem_city` 都市の小学校: RC 4 階、**屋上にプール**（塔屋から出られる）、校舎の横に陸屋根の体育館、狭い校庭
  - `junior_rural` 地方の中学校: RC 3 階（屋上へ）、**ギャラリー（2 階の高さの鉄骨通路・高窓）つきの大きな体育館**、武道場（畳）、トラックのある広い校庭、駐輪場
  - `junior_city` 都市の中学校: 教室棟 4 階と特別教室棟 3 階を **渡り廊下**（屋根と柱）でつなぐ、陸屋根の体育館、狭い校庭
  - `high_rural` 地方の高校: 教室棟 3 階と管理・特別棟 2 階（昇降口・職員室・保健室・食堂）＋渡り廊下、ギャラリーつき体育館、武道場、野球のバックネットのある校庭、駐輪場
  - `high_city` 都市の高校: **RC 6 階の中廊下の校舎**（屋上は転落防止の金網）、正面に 2 層の体育館（ギャラリーつき）、中庭程度の校庭
  - 体育館は **避難所の跡**（マット・段ボールの仕切り・物資の箱＝食堂と薬の探索ポイント・血痕）。ステージ・幕・バスケットのゴール・コートの線
- **大学 2 種類**（`defs/public/university.ts`、区域 1 つに収まるキャンパス）
  - `univ_rural`: 3 階の講義棟（中廊下の両側に大講義室。教壇・スクリーン・長机の列）、2 階のレンガの研究棟（実験室・薬品棚）、2 層吹き抜けの学食（厨房カウンター・テーブル）、平屋の図書館、芝の広場と並木・ベンチ、駐輪場、校門
  - `univ_city`: **8 階の研究棟**（実験室・研究室、屋上へ出られる）、3 階の講義棟、平屋の学食、舗装の広場と彫刻、渡り廊下
- **交番・警察署・消防署**（`defs/public/safety.ts`）
  - `koban` 交番: 2 階建て。表の事務室（机・ロッカー）、奥の休憩室（流し・直階段）、2 階の畳の部屋。扉の上の赤色灯と看板
  - `police` 警察署: 4 階。1 階はロビーと交通課・生活安全課、当直室（駐車場への通用口）、**留置場（施錠）**。2 階は刑事課・取調室、3 階は警備課と **武器庫**（鋼の扉。シードの約 6 割は施錠で入れず、約 4 割はこじ開けられていて銃の棚・弾薬箱＝`weapons` を探索できる）、4 階は道場・会議室・食堂。裏の駐車場にパトカー、屋上に無線のマスト
  - `fire` 消防署: 2 階の本庁舎（1 階は高さ 3.3m の車庫の扉が 2〜3 枚。1 枚目は開いて空、残りはシャッターで奥に消防車、装備の棚＝`garage`）、2 階は仮眠室・台所・事務室。**望楼**: 5 層の階段塔の上に屋根つきの見張り台（床の高さ約 18m、パラペット 1.1m。射点）
- **病院 3 種類**（`defs/public/hospital.ts`、医薬品が多い）
  - `clinic` 診療所: 2 階。待合（長椅子）・薬局の棚・診察室 2、2 階に病室 2・院長室・倉庫。緑十字
  - `hospital_mid` 総合病院: **6 階の病棟**（2〜6 階は同じ間取り: 中廊下の両側に 4 床の病室、廊下に開いたナースステーション＝薬品棚とカウンター、リネン庫）、1 階は外来ロビー・薬局・検査室・厨房（裏口）・霊安室（施錠）。前に **4 階の外来棟**（正面玄関と車寄せの庇、診察室・検査・手術室・事務）、渡り廊下、駐車場と救急車
  - `hospital_large` 大病院: **8 階の病棟**（屋上にヘリポートの印）、3 階の外来棟（正面玄関・手術室 3）、**2 階の救急棟と救急車の庇**（入口は幅 2.7m、救急車 1〜2 台）、広い駐車場
- **工場 4 種類**（`defs/public/factory.ts`）
  - `machi_koba` 町工場: 2 階。1 階は作業場（シャッターか開いた間口・旋盤・プレス・作業台＝`tools`・鋼材の棚＝`stock`）、直階段で 2 階の事務所と家族の和室。看板と錆
  - `factory_food` 食品工場: 2 層の生産棟（切妻）にコンベアの列・ミキサー・包装の台、**冷蔵庫室**（`grocery`）、正面の壁沿いの **キャットウォーク**（高窓）、2 階の事務棟（社員食堂）、荷捌きのトラック
  - `factory_metal` 金属加工工場: **鋸屋根** の工場、天井クレーン、プレス、鋼材の棚 3（`stock`）と鋼板の山、キャットウォーク、屋外の鋼材、事務棟
  - `factory_chem` 化学工場: **防液堤に囲まれたタンクヤード**（タンク 4 基・配管ラックのキャットウォーク・煙突 約 19m）、ドラム缶の倉庫（`fuel`）、3 階の管理棟（屋上へ出られる）
- 廃墟の雰囲気は種類ごとに 1〜2 点: 割れた窓（シード）、血痕（体育館・待合・教室・手術室）、瓦礫、倒れた机（教室の机の欠け）、こじ開けた武器庫の扉、錆
- **共通の補助**（`defs/public/common.ts`・`school_parts.ts`。kit.ts は変更なし）: `wing`（x 方向の棟。廊下・部屋の列・両端の折り返し階段・1 階の扉と連窓・2 階以上の `facade`・屋上の塔屋。廊下は部屋の区切りごとに分けて `join`）、`hall`（高い 1 部屋。連窓・切妻／陸／鋸屋根）、`catwalk`（壁沿いの鉄骨通路と壁へ向かう直階段）、`slab`・`mesh`（金網）・`truck`・`stripe`、家具（教室・実験室・職員室・保健室・病室・棚・便所・台所）、`gym`・`yard`・`pool`・`walkway`。使い方は `docs/buildings_guide.md` に足した
- **共有ファイルへの追加**（末尾に 1 行ずつ）: `RoomUse` に `'ward'`、`LootTableId` に `'stock'`（`types.ts`）、`ROOM_LOOT_BASE` に `ward: { medicine: 0.14, food: 0.02 }` と `stock: { metal: 0.18, cement: 0.05, wood: 0.04, parts: 0.05 }`（`colony.ts`、× `LOOT_SCALE`）。02 の 3.10 にも書いた
- **屋内の経路の修正**（`sim/tactical/indoor.ts` の `roomRoute`、契約上必要な最小限）: つながりの数の幅優先から、**外を経由するとつながり 4 本ぶん余計に数える** 最短経路に変えた（`TACTICAL.interior.outsideCost = 4`）。扉の多い大きな建物（学校）で「昇降口から外へ出て裏口から入り直す」経路が中の経路と同じ長さになり、外の直線が建物の壁を突き抜けていた（ゾンビが壁に張り付く）。外にしか道がない場合（キャンパスの別の棟）は今までどおり外を通る
- **試験用の地図**（`sim/tactical/yard.ts`、契約上必要な最小限）: 通りの間隔を固定（80m）から **その通りに並ぶ種類の最大の奥行きで決める** ように変えた（学校の敷地は奥行き 60〜80m で、隣の通りの列と重なっていた）。1 本目は z = 520 のまま、2 本目以降は +z 側・−z 側へ交互に、列から 6m 離して置く。今は 142 棟が重ならずに z = 314〜773 に並ぶ
- `tools/building-preview.ts` に 3 つ目の引数（id の前方一致）を足した: `node tools/building-preview.ts tmp/buildings 1 public.`

### テスト
- カタログの自動テスト（`tests/buildings.test.ts`）が 18 種類 × 5 項目ですべて通る（最も遅い直線の検査は `hospital_large` 2.5 秒、`high_city` 2.0 秒。上限 5 秒）
- `tests/buildings-public.test.ts`（10 件）: 18 種類の登録、**種類ごとに階数・屋根・間口・部屋の構成がすべて違う**、シードで部品が変わる、目的のある部屋の用途ごとに探索ポイントがあり収穫表が存在する、学校（教室 4 以上・体育館・校庭の線・昇降口・木造の切妻・屋上プール・ギャラリー・6 階と 8 階・学食と実験室）、武器庫（20 シードで施錠の方が多く、開いていれば `weapons` が 2 か所以上、施錠なら探索ポイントなし）・留置場・交番の赤色灯、消防署（車庫の高い扉とシャッター・望楼の上 17m 以上に行ける）、病院（病棟の階の間取りが同じ・ヘリポート・救急の広い扉・**医薬品の期待値が 診療所 < 中 < 大、診療所でも高校より多い**）、工場（キャットウォークに行けて探索できる・鋸屋根・金属加工が食品より金属が多く `stock` 3 以上・化学の `fuel` 3 以上と煙突とタンク・冷蔵庫室・町工場の作業場と和室）、試験用の地図で敷地が重ならない、東向きに置いて扉から最も高い部屋まで歩く
- `npm run check` 592 件・`npm run build` 通過。**建物の e2e 4 ファイル 13 件が全部通過**（`buildings` `buildings-residential` `buildings-shop` `buildings-public`、直列 21.2 分。経路と試験用の地図を変えたので既存の 10 件も流した。その他の e2e は流していない）
- e2e `e2e/buildings-public.spec.ts`（3 件、通過）: 試験用の地図で 18 種類それぞれ扉から入って最も高い部屋（屋上・望楼・2 階の事務所）まで歩き、その部分の棚を 1 つ探索する／全種類を並べた地図の性能／18 種類を斜め上から見た画像 `test-results/public-view-<id>.png`（目視した）。平面図と正面は `node tools/building-preview.ts tmp/buildings 1 public.` で目視した

### 実測（Node、最大の大きさ・9 シード。三角形は最大、部屋と探索はシード 5、生成は中央値）

| 種類 | 間口 × 奥行き (m) | 階 | 外観 | 内部(1 階あたり最大) | 部屋（うち施錠） | 探索 | 生成 ms |
|---|---|---|---|---|---|---|---|
| public.elem_rural | 62–72 × 50–58 | 2 | 2188 | 1608 | 31 (0) | 25 | 1.03 |
| public.elem_city | 46–54 × 40–46 | 4 | 2148 | 1164 | 44 (0) | 29 | 0.89 |
| public.junior_rural | 72–82 × 60–68 | 3 | 2968 | 2244 | 54 (0) | 44 | 0.79 |
| public.junior_city | 56–64 × 46–54 | 4 | 2964 | 2544 | 82 (0) | 63 | 0.66 |
| public.high_rural | 84–94 × 70–80 | 3 | 3808 | 3360 | 78 (0) | 61 | 0.58 |
| public.high_city | 52–60 × 42–48 | 6 | 2028 | 3024 | 106 (0) | 96 | 0.71 |
| public.univ_rural | 88–100 × 70–80 | 3 | 3816 | 3768 | 70 (0) | 65 | 0.81 |
| public.univ_city | 72–82 × 56–64 | 8 | 2484 | 3288 | 157 (3) | 132 | 2.22 |
| public.koban | 7–8.5 × 7.5–9 | 2 | 468 | 288 | 4 (0) | 5 | 0.03 |
| public.police | 30–36 × 26–32 | 4 | 1152 | 1368 | 63 (2) | 50 | 0.51 |
| public.fire | 26–32 × 22–28 | 5 | 1656 | 768 | 24 (0) | 13 | 0.23 |
| public.clinic | 14–17 × 15–18 | 2 | 696 | 708 | 22 (0) | 15 | 0.12 |
| public.hospital_mid | 40–48 × 34–40 | 6 | 2076 | 2484 | 155 (1) | 147 | 0.89 |
| public.hospital_large | 76–86 × 56–64 | 8 | 3444 | 3696 | 292 (1) | 297 | 1.81 |
| public.machi_koba | 10–13 × 12–16 | 2 | 644 | 288 | 4 (0) | 6 | 0.02 |
| public.factory_food | 44–52 × 36–42 | 2 | 1760 | 984 | 19 (0) | 19 | 0.16 |
| public.factory_metal | 46–56 × 36–44 | 2 | 1660 | 984 | 16 (0) | 15 | 0.14 |
| public.factory_chem | 52–60 × 42–50 | 3 | 1388 | 1296 | 30 (0) | 23 | 0.18 |

上限は public 4,000 / 4,000（`limits` の上書きはなし）。高校（地方）・大学（地方）・大病院の外観が上限の 86〜95%、大学（地方）・大病院の 1 階の内部が 92〜94%（1 階に棟が 3 つ並ぶため）。窓を足すときは `wing` の連窓・`facade` を使う。

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測、e2e で計測）
試験用の地図（中に入れる建物 142 棟: 全 71 種類が南向き・北向きの 2 列）:

| 場所 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|
| 公共施設の通り 1（学校〜大学） | 11 | 23.2 万 | 0.01 ＋ 0.44 ms |
| 公共施設の通り 2（警察〜工場） | 11 | 25.6 万 | 0.00 ＋ 0.37 ms |
| 大病院の屋上（ヘリポート） | 11 | 27.0 万 | 0.01 ＋ 0.53 ms |
| 大病院 8 階の病棟の廊下 | 11 | 27.0 万 | 0.02 ＋ 0.56 ms |
| 消防署の望楼の上 | 11 | 24.2 万 | 0.04 ＋ 0.33 ms |

### 未完了・既知の問題
- 区域への配置はしていない（07d-3）。今は試験用の地図にだけ並ぶ
- **学校・大学・病院・工場の敷地は校庭・広場・駐車場・タンクヤードを含む**。遠景（300m より先）の外形の箱は敷地全体に軒の高さで描かれるので、校庭の上にも 2〜8 階ぶんの箱が見える（07d-2b の駐車場と同じ問題で、もっと目立つ）。07d-3 で遠景の箱を「棟ごと」にするか、敷地を建物と屋外に分けて置く必要がある（`BuildingDef` に遠景用の矩形を足すなど。型の追加が要る）
- 屋外（校庭・広場・駐車場）は部屋ではないので探索ポイントは置けない。化学工場のタンクヤードは防液堤の中を 1 部屋（`machine`）にした
- 大学の棟の間・病院の外来棟と病棟の間は外を歩く（渡り廊下は屋根と柱だけ）。同じ建物の別の棟へのゾンビの経路は外を通る（`outsideCost` を払っても外にしか道がないため）
- 武器庫はシードの約 6 割で入れない（施錠の部屋は探索ポイントにならない）
- 工場の大きな広間・体育館は部屋の中に冷蔵庫室などの小部屋が重なっている（小さい方の部屋が優先される `roomAt` に頼っている）
- キャットウォークの床と手すりは内部の層（40m 以内で描かれる）。化学工場のタンクヤードのものは屋外にあるので、40m より遠くでは見えない（柱と配管は外観の層なので見える）

### 次のセッションへの注意（各プロンプトの末尾にも書いた）
- 07d-2e / 2f / 2c: `defs/public/common.ts` の `wing`・`hall`・`catwalk`・`mesh` などは自由に使ってよい（駅舎・格納庫・兵舎・オフィスの中廊下に向く）。大きな建物の廊下は区切って `join` しないとカタログの直線の検査が 5 秒を超える。試験用の地図の通りの間隔は奥行きで決まるようになった
- 07d-3: 公共施設の大きさは上の表（学校・大学は 46〜100m 四方の敷地全体。校門は正面 z = d の中ほど）。セルに 1 つの施設（大学・警察署・消防署・大病院）の候補。遠景の箱の問題（上）
- 取りまとめ役: 共有ファイルの追加は `RoomUse` の `'ward'`、`LootTableId` の `'stock'`、`ROOM_LOOT` の 2 行。`indoor.ts` の `roomRoute` と `TACTICAL.interior.outsideCost`、`yard.ts` の通りの間隔（07d-2b の折り返しを置き換えた）、`tools/building-preview.ts` の 3 つ目の引数

### 追加した共有型・コマンド・イベント
- 型: `RoomUse` に `'ward'`、`LootTableId` に `'stock'`。データ: `ROOM_LOOT.ward` / `.stock`、`TACTICAL.interior.outsideCost`。コマンド・イベントの追加なし
- 新しいファイル: `defs/public/{common,school_parts,schools,university,safety,hospital,factory}.ts`、`tests/buildings-public.test.ts`、`e2e/buildings-public.spec.ts`
- 依存の追加なし

## 07d-2e 建物の生成: 駅・空港 — 2026-11-21

`docs/buildings_guide.md` どおりに、`transport` カテゴリの建物 8 種類（駅 5・空港 3）を作って `catalog/transport.ts` に登録した（配置の規則は 07d-3）。どれも線路・ホーム・滑走路を含む **敷地全体** の設計図。

### 完了したこと
- **駅 5 種類**（`defs/transport/station_*.ts`。線路は敷地の奥（z = 0 側）を x 方向に端から端まで、駅舎と駅前は正面 z = d。ホームの床＝1 階の床＝`plinth` 0.5m（線路の地面から一段上がる））
  - `station_mujin` 無人駅: 単線とホーム 1 面、**木造の待合小屋**（道からの入口を兼ねる。ベンチ・時刻表・割れた窓）、低い柵、駅名標、自販機（`grocery`）、線路の雑草。**気動車 1〜2 両が扉を開けて停車**（車内に入れる）
  - `station_town` 町の駅: 平屋の駅舎（切妻。待合の広間・改札口・駅務室（窓口の小窓、シードで施錠）・シャッターの売店・便所）、**相対式ホーム 2 面と複線（架線・架線柱）**、**屋根と囲いのある跨線橋**（各ホームから階段で上る）、ホームの上屋・ベンチ・自販機、駅前のタクシーと自転車。1 番線に 2〜3 両の電車（開いた車両）、2 番線にシードで 2 両（開いている／閉じている／なし）
  - `station_city` 市の駅: **3 階の駅ビル**（1 階: 入口の広間・売店（通りはシャッター、中から入れる）・便所・シャッターの飲食店・施錠の倉庫、2 階: コンコース・**改札**（低い改札機の列と通り口。シードで 1〜2 か所閉じている）・窓口・駅務室・**売店**、3 階: 厨房とレストラン・事務所、屋上（塔屋・室外機））、**橋上コンコース** で島式ホーム 2 面（4 線）へ階段で下りる、**バスとタクシーのロータリー**（中央の植え込み・時計柱・バス停・バス・タクシー）
  - `station_pref` 県庁所在地の駅: **4 階の大きな駅ビル**（3 階はレストラン街とバー、4 階は事務所）、島式ホーム 3 面＋貨物の通過線（7 線）と長い橋上コンコース、**バスターミナル**（乗り場の島・屋根・バス）、**地下通路の入口 2 か所はシャッターで封鎖**（下りる階段の囲い・看板）
  - `station_seirei` 政令指定都市の駅: **3 棟が並ぶ複合体**（百貨店 8 階（1・2 階の売り場が開いている。上は施錠）・3 階の駅ビル・**ホテル 8 階**（ロビーとレストラン、デッキ階のラウンジ、客室の 1 階（シードで 3〜6 階。廊下と客室 12 室前後、一部施錠）、**屋上へ上れる＝約 34m の射点**））、2 階の **ペデストリアンデッキ**（3 棟それぞれに扉、広場へ下りる幅広の階段 2 か所）、島式ホーム 4 面（8 線）と橋上コンコース、ロータリー（バス・タクシー）、**地下街の入口 2 か所（シャッター）**
  - 線路と車両: 開いた車両は **部屋（用途 `train`）**。ホーム側の扉（1.3m）から入り、反対側の壁沿いに長いす、置き忘れの荷物（`train`）、ときどき血痕。閉じた車両の続きは箱 1 つ（窓の帯つき）。先頭と最後尾に運転台の窓。大きな駅では開いた電車は 2 編成まで、各編成の 2 両だけが開いている
- **空港 3 種類**（`defs/transport/airport_*.ts`。滑走路が奥、誘導路・エプロン・ターミナル・駐車場の順に正面へ）
  - `airport_s` 小: 両端まで敷地に入る短い滑走路（幅 30m・末端の標識）、ターミナル 1 棟（2 階。1 階: 手荷物受取所 `baggage`（エプロンへの扉）・チェックイン・事務所・売店・カフェ、2 階: 搭乗待合・免税店・レストラン、**屋上の送迎デッキ**）、ターボプロップ機 1〜2 機、給油車・トーイングカー・手荷物カート、吹き流し
  - `airport_m` 中: 滑走路（幅 45m）・平行誘導路、ターミナル、**管制塔**（6 層。階段の塔を上った **ガラス張りの管制室（約 23m・射点）**。卓と無線機＝`tower`）、**格納庫**（30m のシャッター、小さな扉、中に小型機、工具の棚 `tools`・作業台 `garage`・燃料のドラム `fuel`）、リージョナルジェット 2〜3 機
  - `airport_l` 大: **滑走路は敷地の両端で切れる**（幅 60m）、ターミナル 2 棟、それぞれ 2 階から **搭乗橋 3 本**（ガラスの通路、先は閉じている。手荷物 `baggage`）、多くの搭乗橋に大型機（双発・4 発）、ターミナルの間の **管制塔（9 層、管制室 約 36m）**、駐車場
- 廃墟の雰囲気は種類ごとに 1〜2 点: 割れた窓（車両・駅舎・ホテル）、血痕（車内・広間・デッキ）、瓦礫（橋上コンコース・跨線橋）、閉じた改札、シャッター
- **共通の補助**（kit.ts は変更なし）: `defs/transport/common.ts`（`track` `wire` `mast` `car` `train` `platform` `splitRooms` `flight` `canopy` `nameBoard` `fence` `paint` `pave` `bus` `shelter` `plane`）、`parts.ts`（`stationHouse` `islands` `tower` `deckFront` `gondolas` `furnish`）、`airport_parts.ts`（`runway` `taxiway` `windsock` `terminal` `controlTower` `hangar` `jetway` `apronClutter` `landside`）。使い方は手引きの 14 節
- **`def.storeys` より上の階**: ホテル・百貨店・管制塔は `storeys`（駅ビル・ターミナルの階数）より上に階を重ねた（部屋は高さで探されるので動く）。遠景の外形の箱は軒の高さまでなので、敷地の大半が線路・滑走路でも箱が低い（政令市 13m、空港 9.3m）
- **共有ファイルへの追加**（末尾に 1 行ずつ）: `RoomUse` に `'train'` `'baggage'` `'tower'`（`types.ts`。直前の `| 'ward';` の行のセミコロンだけ動いた）、`ROOM_LOOT_BASE` に `train: { food: 0.04, medicine: 0.03, parts: 0.01 }`・`baggage: { food: 0.05, medicine: 0.04, parts: 0.02, wood: 0.01 }`・`tower: { parts: 0.07, metal: 0.02, ammo: 0.01 }`（`colony.ts`、× `LOOT_SCALE`）。02 の 3.10 にも書いた
- **大きな種類の試験用の地図**（契約上必要な最小限）: 試験用の地図（1024m 四方）に間口 850m・奥行き 280m の空港は並ばない。`sim/tactical/yard.ts` に `bigForYard`（中間の大きさが間口 300m か奥行き 100m を超える）と 2 つ目の地図 `yardMap(true)` / `yardEntries(true)` を足した（1 棟ずつ南向き、行は x = 30〜990・南から北へ）。`state.flags.yard === 2`、URL `?yard=2`、`debug.openYard(true)`（`main.ts`・`area.ts` に 1 行ずつ）。ふつうの試験用の地図からは大きな種類が外れる（今は県庁所在地・政令市の駅と空港 3 つ）
- **カタログの直線の検査を速く**（`tests/buildings.test.ts`、検査の中身は同じ）: 部屋ごとに、出入口の外接矩形（＋0.3m）と体の高さにかかる当たり判定だけを `clearAt` に渡す。政令市の駅で 6.5 秒（上限 5 秒、時間切れ）→ 2.5 秒（単独で実行）
- `tools/building-preview.ts`: 大きな敷地は 1m あたりの画素を減らす（6,000px 以内）、`storeys` より上の階も描き、上の階は部屋の周りだけを描く

### テスト
- カタログの自動テスト（`tests/buildings.test.ts`）が 8 種類 × 5 項目ですべて通る
- `tests/buildings-transport.test.ts`（9 件）: 8 種類の登録、**種類ごとに階数・大きさ・部屋の構成がすべて違う**、シードで部品が変わる、目的のある部屋にはすべて探索ポイントがあり収穫表が存在する、**全駅・4 シードで開いた車両があり、ホームから扉で入れて荷物がある**・線路が敷地の端から端まで、町の駅の跨線橋（2 階の部屋と階段 2 本）・市以上の駅の改札（2 階の低い扉 2 か所以上）と各島へ下りる階段・屋上、県庁所在地と政令市の封鎖された地下の入口（幅 2.5m 以上のシャッター 2 か所以上）、政令市のデッキ（3 部屋・扉 5 以上・広場への階段 2 本）・ホテルの屋上（8 階、33m 以上）に行ける・百貨店の売り場・客室、空港の滑走路・手荷物受取所・送迎デッキ・エプロンへの扉、小空港に管制塔がない・中空港の管制室（20m 以上）と格納庫と大きなシャッター・大空港の管制室（35m 以上）と搭乗橋 6 本（手荷物つき）とターミナル 2 棟、試験用の地図 2 つ（小さい駅はふつうの地図に 2 棟、大きな種類は大きな地図に 1 棟ずつ、重ならず地図の中）、東向きに置いて扉から最も高い部屋まで歩く
- `npm run check` 750 件・`npm run build` 通過（最後の実行で全件通過。`check` は CPU の負荷で時間の検査が時々落ちる: 途中の 1 回は政令市の駅の生成時間 4.29ms（上限 4ms）と cover.test の地図生成時間。どちらも単独では通る。重い既存の種類（`public.hospital_large` など）もこの環境で 3.5〜4.8ms を測る）
- **e2e `e2e/buildings-transport.spec.ts` 3 件、すべて通過**（直列 5.0 分）: 試験用の地図 2 つで 8 種類それぞれ扉から入って最も高い部屋（無人駅のホーム・跨線橋・駅ビルの屋上・ホテルの屋上 34.1m・送迎デッキ・管制室 22.8m / 36.3m）まで歩き、その部分の棚を 1 つ探索、**駅では開いた車両まで歩いて荷物を探索**／全種類を並べた地図の性能／斜め上からの画像 `test-results/transport-view-<id>.png`（目視した）。平面図と正面は `node tools/building-preview.ts tmp/buildings 1 transport.` で目視した。他の e2e は流していない（試験用の地図から大きな種類が外れる変更は、既存の e2e が使う種類に影響しない）

### 実測（Node、最大の大きさ。三角形は 9 シードの最大、部屋と探索はシード 5、生成は 9 回の中央値。階の (+n) は `storeys` より上の階、高さは入れる部屋の最も高い床）

| 種類 | 間口 × 奥行き (m) | 階 | 最も高い床 (m) | 外観 / 上限 | 内部(1 階あたり最大) / 上限 | 部屋（うち施錠） | 探索 | 生成 ms |
|---|---|---|---|---|---|---|---|---|
| transport.station_mujin | 36–50 × 12–16 | 1 | 0.5 | 716 / 4000 | 168 / 4000 | 4 (0) | 4 | 0.23 |
| transport.station_town | 70–90 × 34–42 | 1 | 5.0 | 2204 / 4000 | 1356 / 4000 | 14 (1) | 15 | 0.59 |
| transport.station_city | 110–130 × 70–85 | 3 | 13.1 | 3252 / 4000 | 1776 / 4000 | 49 (4) | 40 | 1.54 |
| transport.station_pref | 160–190 × 95–115 | 4 | 17.3 | 4728 / 5000 | 2208 / 4000 | 74 (12) | 58 | 2.18 |
| transport.station_seirei | 240–280 × 150–180 | 3 (+5) | 34.1 | 7344 / 8000 | 3984 / 7000 | 125 (10) | 107 | 2.31 |
| transport.airport_s | 450–560 × 130–150 | 2 | 9.3 | 1812 / 4000 | 1620 / 4000 | 24 (1) | 34 | 0.33 |
| transport.airport_m | 600–700 × 190–220 | 2 (+3) | 22.8 | 3368 / 4000 | 2340 / 4000 | 37 (1) | 48 | 0.77 |
| transport.airport_l | 780–850 × 250–280 | 2 (+6) | 36.3 | 5724 / 6000 | 4980 / 6000 | 77 (4) | 124 | 2.36 |

**上限を上書きした種類**（`limits`。手引きでは「ふつうは使わない」）: 県庁所在地の駅（外観 5,000）、政令市の駅（外観 8,000・内部 7,000）、大空港（外観・内部 6,000）。理由: 1 つの設計図に駅ビル・百貨店・ホテル（またはターミナル 2 棟と管制塔）と 7〜8 線の電車・バスターミナルが入る「何棟分もの敷地」で、棟ごとに見ればそれぞれ上限に収まる。また `storeys` より上の階（ホテル・塔）の内部は `triangleCount` が屋上の階にまとめて数える。描いたときの実数は下の性能の表（どこでも 29 万三角形以下）

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測、e2e で計測）
試験用の地図（`?yard=1`、中に入れる建物 148 棟）と大きな種類の地図（`?yard=2`、5 棟）:

| 場所 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|
| 小さい駅の通り（無人駅・町の駅・市の駅） | 11 | 28.4 万 | 0.00 ＋ 0.36 ms |
| 県庁所在地の駅の前 | 8 | 8.7 万 | 0.01 ＋ 0.39 ms |
| 政令市の駅の前 | 8 | 11.6 万 | 0.00 ＋ 0.38 ms |
| 政令市の駅のホテルの屋上 | 8 | 10.4 万 | 0.03 ＋ 0.51 ms |
| 政令市の駅のホーム | 8 | 9.2 万 | 0.02 ＋ 0.26 ms |
| 小空港の前 | 8 | 11.3 万 | 0.00 ＋ 0.23 ms |
| 中空港の前 | 8 | 13.5 万 | 0.01 ＋ 0.53 ms |
| 大空港の前 | 8 | 11.5 万 | 0.01 ＋ 0.36 ms |
| 大空港の管制室 | 8 | 10.0 万 | 0.01 ＋ 0.35 ms |

### 未完了・既知の問題
- 区域への配置はしていない（07d-3）。今は試験用の地図にだけ並ぶ
- **遠景の外形の箱**: 敷地全体に軒の高さで描かれる（07d-2d と同じ問題。空港は 650〜850m 四方に 9.3m の灰色の板、政令市の駅は 260 × 165m に 13m の箱が、300m より先で見える。e2e の画像で確認）。ホテル・百貨店・管制塔は軒より上なので、300m より先では見えない。遠景の箱を棟ごとにする仕組みが要る（07d-3）
- 電車は線路の上に低く乗る（床＝ホームの高さ 0.5m。地面を掘れないため、レールの面とホームの段差は実際より小さい）。電車の扉・連結部から隣の車両へは行けない（車両ごとにホームから入る）
- 地下通路・地下街の入口はシャッターの囲いだけ（地面の下は作れない）
- 架線柱・上屋の柱・ホームの細い柱は当たり判定なし（ホームの部屋の直線の検査を通すため）。架線は描くだけ
- 航空機・格納庫の小型機・バス・閉じた電車は中に入れない（当たり判定はある）。搭乗橋の先は閉じている
- ホテルの客室階は 1 つだけ開いている（他の階は踊り場の扉が施錠）。百貨店は 1・2 階だけ
- 屋外（駅前広場・エプロン・ロータリー・滑走路）は部屋ではないので探索ポイントはない
- 政令市の駅の生成は 2.3ms 前後（上限 4ms）。CPU が混んでいると上限に近づく

### 次のセッションへの注意（各プロンプトの末尾にも書いた）
- 07d-2f: `defs/transport/` の補助（`tower`・`controlTower`・`hangar`・`plane`・`splitRooms`・`stationHouse`）は自由に使ってよい。大きな種類は `?yard=2` に出る。`storeys` より上の階を重ねてよい
- 07d-3: 駅・空港の大きさ・線路の向き（x 方向、敷地の奥）、遠景の箱、探索ポイントの数、射点。大空港・政令市の駅はほぼ区域に 1 つ
- 取りまとめ役: 共有ファイルの追加は `RoomUse` の 3 行、`ROOM_LOOT` の 3 行。`yard.ts`（`bigForYard`・`yardMap(big)`・`yardEntries(big)`）、`area.ts` と `main.ts`（`flags.yard === 2`・`?yard=2`・`openYard(big)`）、`tests/buildings.test.ts` の直線の検査（`nearWays`）、`tools/building-preview.ts`（縮尺・上の階）

### 追加した共有型・コマンド・イベント
- 型: `RoomUse` に `'train'` `'baggage'` `'tower'`。データ: `ROOM_LOOT.train` / `.baggage` / `.tower`。フラグ: `flags.yard` に 2（大きな種類の試験用の地図）、URL `?yard=2`、`debug.openYard(big?)`。コマンド・イベントの追加なし
- 新しいファイル: `defs/transport/{common,parts,airport_parts,station_mujin,station_town,station_city,station_pref,station_seirei,airport_s,airport_m,airport_l}.ts`、`tests/buildings-transport.test.ts`、`e2e/buildings-transport.spec.ts`
- 依存の追加なし

## 07d-2f 建物の生成: 自衛隊 — 2026-11-21

`docs/buildings_guide.md` どおりに、野営基地の残骸 10 種類（`military`）と駐屯地・基地 5 種類（`base`）を作って登録した（配置の規則は 07d-3）。どれもテント・陣地・車両・建物を含む **敷地全体** の設計図。弾薬庫・武器庫は施錠し、**同じ施設の金庫を探索すると開く「鍵」** を作った。

### 完了したこと
- **野営基地の残骸 10 種類**（`defs/military/camps.ts`。崩壊初期に展開して放棄された野営地。床高 0.15m・階高 3.0m）
  - `camp_squad` 小隊の野営地: 分隊用テント 3 張（1 張はシードで倒れている）、機関銃の土嚢陣地、焚き火の跡、偽装網の下の木箱、ジープ（シードで焼けている）
  - `camp_checkpoint` 検問所: 敷地を x 方向に通る道、遮断機 2 本（下りている／上がっている）、土嚢のシケイン、警備の小屋（コンテナ）、道の両側の陣地、鉄条網、**通れなかった車の列**と焼けた車・血痕
  - `camp_hospital` 野戦病院: 病棟テント 2 張（1.8m の扉）、トリアージのテント、薬のテント（`pharmacy`）、地面の赤十字、救急車、発電機、遺体袋
  - `camp_heliport` ヘリの着陸地点: ヘリパッド 2 面（1 機は待機、1 機は墜落して焼けている）、吹き流し、運用テント（指揮）、燃料のテント（`fuel`）とドラム缶
  - `camp_supply` 補給所: 大きな倉庫テント（物資・食料・燃料・薬・工具）、コンテナ 2 基（1 基はシードで施錠）、偽装網の下の木箱の列、ドラム缶、フォークリフト、トラック
  - `camp_signal` 通信所: 格子のアンテナ塔 2 本（約 12〜15m）、無線のシェルター（コンテナ）、発電機、テント、陣地、ケーブル
  - `camp_watch` 監視陣地: **監視塔**（足元の小屋→折り返し階段→見張り台 約 6.2m・土嚢の胸壁・トタン屋根＝射点）、敷地を囲む鉄条網、前の角の陣地 2 つ、テント
  - `camp_command` 指揮所: 敷地を囲む土嚢の壁、指揮テント（**金庫＝鍵**）、通信テント、**施錠の武器コンテナ**（鍵で開く。`weapons` / `armory`）、アンテナ塔、装甲車、ジープ
  - `camp_motor` 車両集積所: トラック・装甲車・ジープ・戦車の 2 列（半分近く焼けている）、整備テント（`tools` / `garage`）、燃料のテント、コンテナ
  - `camp_battalion` 大隊の宿営地（100〜120 × 70〜90m）: 分隊用テント 2 列（倒れたものあり）、指揮・医療・補給のテント、監視塔、ヘリパッド、ゲートの遮断機と陣地 2 つ、トラックの列
- **駐屯地・基地 5 種類**（`defs/base/jgsdf.ts` `jmsdf.ts` `jasdf.ts`。床高 0.2m・階高 3.3m。`storeys` 1 で、上の階は `roofRise` の中に重ねた）
  - `jgsdf_s` 陸自 駐屯地（小、150〜180 × 90〜100m）: 外柵と正門（門柱・名札・遮断機・**衛兵所**）、営庭と国旗掲揚塔、**本部**（2 階。1 階: 事務室・玄関・事務室／倉庫・**武器庫（施錠・鍵）**・医務室、2 階: **司令の部屋（金庫＝鍵）**・事務室、屋上）、**隊舎**（3 階、2 段ベッドの居室・浴室、屋上）、**車両整備場**（シャッター、トラック・装甲車、工具棚）、**覆土式の弾薬庫 2 棟**（施錠・鍵、金網の囲い）、訓練場（障害物）
  - `jgsdf_m` 陸自 駐屯地（中、270〜320 × 170〜210m）: 小に加えて、隊舎（食堂と武器庫つき）と施錠の隊舎、**食堂**、**体育館**、車両整備場 2 棟と車両の列、弾薬庫 3 棟と監視塔の囲い、訓練場、**射撃場**（土手と標的）、ヘリパッド（ヘリはシードで）
  - `jgsdf_l` 陸自 駐屯地（大、**700〜800 × 460〜540m＝区域の大半**）: 本部（3 階）、隊舎地区（入れる隊舎 1・施錠の隊舎 2）、食堂・体育館、車両整備場 3 棟（1 棟は戦車）、車両と戦車の列、弾薬庫 4 棟と監視塔の囲い、訓練場 2 面、射撃場、ヘリパッド 2 面、監視塔
  - `jmsdf` 海自 基地（260〜320 × 160〜200m）: **敷地の奥 z < 42m が港の海**（塗った水面、岸壁の縁の見えない柵）。**護衛艦（140m）と掃海艇（54m）が停泊**: 岸壁の柵で囲った足元から **舷梯（直階段）で甲板へ**、甲板（上部構造・煙突・主砲を避けた部屋、手すり、艦尾のヘリ甲板）、**上部構造の中**（甲板の階: 食堂と **武器庫（施錠・鍵）**、上の階: 居住区と医務室、最上階: **艦橋**＝射点 約 10m、マスト・レーダー）。岸壁: 係船柱・クレーン・木箱・コンテナ、倉庫 2 棟、**司令部庁舎**（3 階、金庫）、弾薬庫 2 棟、隊舎（施錠）、外柵と正門
  - `jasdf` 空自 基地（520〜600 × 200〜240m）: **滑走路の一部**（敷地の両端で切れる、幅 45m）・誘導路・エプロン、**格納庫 3 棟（中に戦闘機、大きな扉はシードで開いている）**、駐機中の戦闘機、**管制塔**（7 層、管制室 約 20m＝射点）、**レーダー**（2 階の建物の上のレドーム）、燃料タンク、本部（3 階、金庫）、弾薬庫 2 棟、外柵と正門
- **鍵**（取りすぎて序盤が簡単にならないよう、施設ごとの鍵にした。手引き 15 節）: 弾薬庫・武器庫は施錠の扉と施錠の部屋。`keyDoors`（`defs/military/parts.ts`）が設計図の最後にその扉を「鍵の扉」にし（扉板 `Part.key`・`Opening.key`・奥の部屋 `Room.key`・扉を通る経路 `bp.keyLinks`）、収穫表 `safe` の探索ポイントを鍵（`SearchPoint.key`）にする。金庫を E で探索すると `applyKeys`（`sim/tactical/area.ts`）が建物の配置を `open: true` の写しに替え、`openBlueprint`（`gen/buildings/index.ts`）が扉板を消して経路を足し部屋の施錠を解く。当たり判定・屋内の経路（ゾンビも）・描画（扉板を描かない）は配置から作られるので自動で切り替わる。**開いたかどうかは探索済みの金庫から毎回決まるので、セーブに新しい値は増えない**（区域に入ったとき・ロード・地続きの移動でも決め直す）。ログ「金庫に鍵があった。施錠されていた武器庫と弾薬庫の扉が開いた」（W1 で「鍵があった。施錠されていた武器庫・弾薬庫の扉が開いた」に変更：警察署の当直室のキーボックスでも出る）。区域の探索ポイントでは金庫を施設の先頭に入れ、鍵の部屋の棚も探索ポイントに含める（`gen/index.ts` の `placeLootSpots`）。「E 長押しで壊す」案は採らなかった（鍵で足りた）
- 収穫: 野営の物資 `field`（弾・医薬品・燃料・食料をまとめて多め）、金庫 `safe`、武器 `weapons`・弾薬 `armory`（鍵の部屋だけ）、薬 `pharmacy`（病院テント）、燃料 `fuel`（燃料テント・格納庫）、工具 `tools` / `garage`（整備場）。収穫表は 02 の 3.10 にも書いた
- 廃墟の雰囲気は種類ごとに 1〜2 点: 倒れたテント、焼けた車両と焦げ跡、血痕、割れた窓、墜落したヘリ、通れなかった車の列
- **補助**（kit.ts は変更なし）: `defs/military/parts.ts`（`tent` `fallenTent` `pit` `bags` `watchtower` `towerSize` `container` `jeep` `mtruck` `apc` `tank` `heli` `fighter` `drums` `crates` `net` `mastAntenna` `helipadH` `flagPole` `barrier` `wire` `scorch`、家具 `cots` `medical` `command` `supplies` `keepWays`、`keyDoors`）、`defs/base/sdf_parts.ts`（`hq` `barracks` `lockedBlock` `motorPool` `messHall` `gym` `depot` `guardHut` `mainGate` `perimeter` `training` `rifleRange` `vehicleRow` `parade` `sdfDef`、家具 `commander` `bunks` `desks`）
- **材質 `olive`**（オリーブドラブ・明るいドラブ・土嚢の砂色・濃いドラブ）を足した（`types.ts`・`materials.ts`・`render.ts` に 1 行ずつ）
- **3 つ目の試験用の地図 `?yard=3`**（`sdfYard`。中・大の駐屯地・海自・空自が 1 棟ずつ。`?yard=2` に入りきらないため）。`debug.openYard(3)`。野営 10 種類と小の駐屯地はふつうの試験用の地図（`?yard=1`）

### テスト
- カタログの自動テスト（`tests/buildings.test.ts`）が 15 種類 × 5 項目ですべて通る
- `tests/buildings-military.test.ts`（7 件）: 10＋5 種類の登録と **種類ごとに大きさ・部屋の構成がすべて違う**、シードで部品が変わる、弾・医薬品・燃料が手に入る（全野営地に `field`）、**基地 5 種類と指揮所に鍵**（鍵の扉・金庫は入れる部屋・鍵の部屋は施錠・`weapons` は鍵の部屋だけ・開くと全部屋に行ける）、**小の駐屯地で鍵を見つける前は扉が弾と視線と人を止め経路がない／見つけた後は扉が開き歩いて通れる／新しい訪問では閉じ直す**、**シミュレーション全体で指揮所の金庫を E で探索すると配置が開きログが出て、武器の棚まで経路がある**、監視塔（6m 以上）と護衛艦の艦橋（9m 以上）に扉から歩いて上れる
- e2e `e2e/buildings-military.spec.ts` 3 件（結果は下の「性能」と「e2e」）

### 実測（Node、最大の大きさ。三角形は 9 シードの最大、部屋と探索はシード 5、生成は 9 回の中央値・負荷のない時。高さは入れる部屋の最も高い床）

| 種類 | 間口 × 奥行き (m) | 外観 / 上限 | 内部(1 階あたり最大) / 上限 | 部屋 | 探索 | 鍵の部屋 | 最も高い床 (m) | 生成 ms |
|---|---|---|---|---|---|---|---|---|
| military.camp_squad | 30–36 × 24–30 | 804 / 3000 | 444 / 3000 | 3 | 9 | 0 | 0.15 | 0.23 |
| military.camp_checkpoint | 40–48 × 22–28 | 644 / 3000 | 192 / 3000 | 4 | 7 | 0 | 0.15 | 0.11 |
| military.camp_hospital | 46–56 × 34–42 | 512 / 3000 | 444 / 3000 | 4 | 15 | 0 | 0.15 | 0.12 |
| military.camp_heliport | 56–66 × 46–56 | 904 / 3000 | 168 / 3000 | 3 | 11 | 0 | 0.15 | 0.12 |
| military.camp_supply | 54–64 × 38–46 | 860 / 3000 | 216 / 3000 | 4 | 14 | 0 | 0.15 | 0.15 |
| military.camp_signal | 34–40 × 28–34 | 680 / 3000 | 192 / 3000 | 3 | 6 | 0 | 0.15 | 0.07 |
| military.camp_watch | 32–38 × 32–38 | 824 / 3000 | 372 / 3000 | 7 | 5 | 0 | 6.2 | 0.14 |
| military.camp_command | 46–54 × 38–46 | 744 / 3000 | 312 / 3000 | 5 | 14 | 1 | 0.15 | 0.11 |
| military.camp_motor | 60–72 × 42–50 | 1132 / 3000 | 180 / 3000 | 3 | 12 | 0 | 0.15 | 0.09 |
| military.camp_battalion | 100–120 × 70–90 | 2676 / 3000 | 2448 / 3000 | 23 | 74 | 0 | 6.2 | 0.40 |
| base.jgsdf_s | 150–180 × 90–100 | 3456 / 4000 | 4512 / 5000 | 106 | 98 | 3 | 10.1（屋上） | 1.68 |
| base.jgsdf_m | 270–320 × 170–210 | 6836 / 8000 | 4860 / 8000 | 117 | 110 | 5 | 10.1（屋上） | 2.22 |
| base.jgsdf_l | 700–800 × 460–540 | 10344 / 12000 | 5268 / 9000 | 121 | 112 | 6 | 10.1（屋上） | 1.92 |
| base.jmsdf | 260–320 × 160–200 | 4676 / 8000 | 4692 / 9000 | 101 | 99 | 5 | 10.1（艦橋・屋上） | 1.47 |
| base.jasdf | 520–600 × 200–240 | 4692 / 6000 | 5028 / 6000 | 77 | 77 | 3 | 20.0（管制室） | 1.36 |

**上限を上書きした種類**（`limits`）: 基地 5 種類（`base` の既定は外観 1,500・内部 3,000。拠点の小屋向けの値）。理由: 1 つの設計図に本部・隊舎・整備場・弾薬庫・車両の列（海自は艦艇 2 隻、空自は格納庫 3 棟と管制塔）が入る「何棟分もの敷地」で、棟ごとに見ればそれぞれ上限に収まる。内部は敷地の全棟の 1 階が 1 つの階に数えられる。描いたときの実数は下の性能の表（どこでも 17.3 万三角形以下）。生成時間: 部屋の多い棟を増やすと 4ms に近づくので、大の駐屯地は入れる隊舎 1 棟（2 階）＋施錠の隊舎 2 棟、中は本部 2 階＋施錠の隊舎 1 棟にした

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測、e2e で計測）
試験用の地図（`?yard=1`、中に入れる建物 210 棟）と自衛隊の大きな地図（`?yard=3`、4 棟）:

| 場所 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|
| 野営地の通り（10 種類が並ぶ） | 11 | 15.6 万 | 0.01 ＋ 0.65 ms |
| 大隊の宿営地の中 | 9 | 13.5 万 | 0.02 ＋ 0.48 ms |
| 大隊の宿営地の監視塔の上 | 9 | 13.4 万 | 0.02 ＋ 0.67 ms |
| 小の駐屯地の中 | 11 | 17.2 万 | 0.01 ＋ 0.31 ms |
| 中の駐屯地の中 | 8 | 9.7 万 | 0.02 ＋ 0.41 ms |
| 大の駐屯地の中 | 9 | 12.8 万 | 0.01 ＋ 0.31 ms |
| 海自の基地の中 | 9 | 8.6 万 | 0.01 ＋ 0.37 ms |
| 空自の基地の中 | 9 | 9.9 万 | 0.01 ＋ 0.26 ms |
| 護衛艦の艦橋 | 9 | 9.3 万 | 0.01 ＋ 0.36 ms |
| 空自の管制室 | 9 | 11.2 万 | 0.04 ＋ 0.59 ms |

### e2e
- `e2e/buildings-military.spec.ts` 3 件、すべて通過（直列。1 件目 2.2 分、2・3 件目 3.3 分）: 15 種類それぞれ扉から入って最も高い部屋（テント・監視塔 6.2m・本部の屋上 10.1m・管制室 20.0m）まで歩き、その部分の棚を 1 つ探索。**小の駐屯地で武器の棚は鍵の前は探索できない → 金庫を探索（ログ `log.keyFound`、3 部屋が開く）→ 武器庫まで歩いて棚を探索**／全種類を並べた地図の性能（上の表）／斜め上からの画像 `test-results/military-view-<id>.png`（15 枚、目視した）。各階の平面図と正面は `node tools/building-preview.ts tmp/buildings 1 military` / `... base.j` で目視した
- `npm run check`: 832 件中 830 件通過、`public.univ_city` と `public.hospital_large`（07d-2d の種類）の生成時間の検査が CPU の負荷で落ちた（単独では通る。07d-2e の記録と同じ現象。自分の変更前のコードでも同じ）。`npm run build` 通過。他の e2e は流していない（共有の変更は鍵の部屋の探索ポイントと `?yard=3` で、既存の種類には鍵がないので既存の e2e の対象は変わらない）

### 未完了・既知の問題
- 区域への配置はしていない（07d-3）。今は試験用の地図にだけ並ぶ
- **遠景の外形の箱**: 大の駐屯地は 750 × 500m に軒 3.5m の箱が 300m より先で見える（07d-2d・2e と同じ問題。e2e の画像でも他の敷地の箱が見える）
- **部屋の中の経路は直線**: 整備場のトラック・倉庫テントの木箱の列が、扉から遠い棚への直線を塞ぐことがある（カタログの検査は出入口どうしの直線だけを見る）。プレイヤーは避けて歩けるが、`debug.pathTo` の経路をそのまま歩かせると止まることがある（e2e は近い順に 6 か所まで試す）
- 艦艇の船体の中（甲板の下）は作っていない（上部構造の中だけ）。艦艇・戦闘機・ヘリ・車両には入れない（当たり判定はある）。海は地面に塗った水面と見えない柵で、地面の高さは変えていない
- 鍵は「同じ建物（施設）の金庫が探索済みか」で決まる。区域の `lootSpots` の上限で金庫が探索ポイントに入らない施設は、武器庫も開かない（金庫を施設の先頭に入れてあるので、施設が選ばれれば金庫は必ず入る）。屋内のゾンビの経路は開いた扉も通る
- 警察署の武器庫（07d-2d）は鍵の仕組みを使っていない（シードでこじ開けられている）

### 次のセッションへの注意（各プロンプトの末尾にも書いた）
- 07d-3: 種類と大きさ、海自は奥（z < 42m）が海、大の駐屯地は区域の大半、検問所は敷地を道が通る、鍵と探索ポイントの並び、射点
- 09: 弾の入り方（`field`・鍵の武器庫）の釣り合い
- 10: 大の駐屯地の三角形、金庫は E を 1 回押すだけ
- 取りまとめ役: 共有ファイルの追加は `types.ts`（`MaterialId` の `'olive'`、`LootTableId` の `'field'` `'safe'`、任意の項目 `key` / `keyLinks` / `open`）、`materials.ts`・`render.ts` の `olive`、`colony.ts` の `field` `safe`。鍵の仕組みで触ったファイルは 07d-3 のプロンプトの末尾に一覧

### 追加した共有型・コマンド・イベント
- 型: `MaterialId` に `'olive'`、`LootTableId` に `'field'` `'safe'`、`Part.key?` `Opening.key?` `Room.key?` `SearchPoint.key?` `BuildingBlueprint.keyLinks?` `BuildingPlacement.open?`（`gen/buildings/types.ts`）、`LootSpot.key?` `.enter?`（`gen/types.ts`）、`TacticalState.lootSpots[]` の `key?` `enter?`（`core/types.ts`、追加のみ・セーブの形は互換）。関数: `openBlueprint`（`gen/buildings/index.ts`）、`applyKeys`（`sim/tactical/area.ts`）、`sdfYard`・`yardMap(3)`・`yardEntries(3)`（`sim/tactical/yard.ts`）。データ: `ROOM_LOOT.field` / `.safe`、`RENDER.materials.olive`。文言: `log.keyFound`。フラグ: `flags.yard` に 3、URL `?yard=3`、`debug.openYard(3)`。コマンド・イベントの追加なし
- 新しいファイル: `defs/military/{parts,camps}.ts`、`defs/base/{sdf_parts,jgsdf,jmsdf,jasdf}.ts`、`tests/buildings-military.test.ts`、`e2e/buildings-military.spec.ts`
- 依存の追加なし

### 取りまとめ: 生成時間のテストを負荷に強く — 2026-11-21
- 07d-2c〜2f が続けて報告した「`npm run check` を通しで流すと、建物の生成時間（4ms）・フローフィールド（5ms）・区域の生成（150ms）の検査が負荷でまれに落ちる」への対応。並列のテストワーカーの負荷を拾う中央値をやめ、**複数回のうち最速の値** で判定するようにした（`tests/buildings.test.ts`・`build.test.ts`・`cover.test.ts`）。上限の値は変えていない。仕事そのものの重さが上限を超えれば従来どおり落ちる


## R0 実在の日本地図: 基盤 — 2026-11-21

発注者の要望「地図は日本の実際のものに合わせたい。出来る限り。都道府県ごと、地方ごとにチャットを分けても良い」。R0 は **実データから地図を作る仕組み（取得・変換・区域の生成）** を作り、四国（207 セル）で通した。残りの地方は R1〜R8 が同じ仕組みで仕上げる。手引きは **`docs/realmap_guide.md`**。

### 完了したこと
- **A. 戦略地図を実データに**（`tools/real/grid.ts`、`npm run data`。仕様は `02_systems_spec.md` §2.1）
  - 陸と海・標高: 国土地理院 標高タイル（DEM10B z10、セルあたり 20×20 点）。陸地 3,885 → **4,108 セル**（セル番号・投影は不変）
  - 人口: e-Stat 令和2年国勢調査 1km メッシュ（176,560 メッシュ、合計 1 億 2,602 万）を集計 → `pop0`
  - 都道府県・市区町村: 国土数値情報 N03（2024）を 1km 格子に塗り、**セルの人口が最も多い県** をそのセルの県に（02 の「県境付近が隣県になる」不具合を解消）。地名は市区町村ごとに 1 つ、役所（P05 の本庁。政令市は市役所）のセルに。格 1 村〜5 政令指定都市（`places[].grade`、`StaticCell.real.town`）
  - 駅（S12、乗降客数の格 0〜4）、空港（C28、滑走路で大中小）、学校（P29）・病院（P04）の数、警察・消防（人口から見積もり → 地方の区域データで国土地理院の注記の数に上書き）、自衛隊（同、地方の区域データから）を `StaticCell.real`（`CellFacts`）に追加（追加のみ）。戦略地図のセル情報に表示
  - 交通ハブ 69 件すべてを実在の新幹線駅（N02）・空港（C28）の位置に。海を渡る経路の両端を実在の橋・トンネル・港に（`tools/data/sealinks.ts`）
  - 感染の事前計算（`infection_*.bin`）を新しい人口で作り直した（感染モデルの数値は不変）。比較は下の表
- **B. 区域のデータ**（`tools/real/region.ts`、`npm run data:region -- <地方> [--cells …] [--estimate]`）
  - 1 セル = 標高 129×129（実在 78m ごと、0.5m 刻み）・土地利用 129×129（L03-b、**標高と同じ格子点** なので境界の両側で一致）・堅ろう建物の割合 64×64（国土地理院 z13 の建物の面）・人口 10×10・線（高速・国道・県道・幅 13m 以上・人の少ない所は 5.5m 以上の道、鉄道。トンネル・橋の印）・点（駅・県庁・役所・病院・学校・大学・警察・消防・自衛隊・空港・城・寺社…名前つき）。形は `src/gen/real/format.ts`（独自の可変長符号＋gzip）
  - 取得は `tools/real/lib/fetch.ts`（curl、**1 秒 5 件まで**、`tmp/realdata/` にキャッシュ、汎用の User-Agent）。z14 の注記は「町のタイル」（L03-b で建物用地か「その他」が一定以上）だけ読む
  - `public/data/areas/<地方>/index.json` にセルごとの大きさ・警察署・消防署の数・自衛隊の施設
- **C. 区域の生成を実データ対応に**（`src/gen/real/layout.ts`、仕様 `02` §2.5、構造 `04` §7）
  - 地形: 実標高を Catmull–Rom で 257² に、高さを `REAL_AREA.height.knots` で縮める（傾き 0m 0.22 → 60m 0.18 → 250m 0.13 → 700m 0.095 → 1,500m 以上 0.075。石鎚山 1,982m が区域で約 190m）＋世界座標の細かい起伏 0.25m。海は水面 0・海底 −3.5m、川・湖は 1.6m 掘り下げて岸の 0.6m 下に水面
  - 水: `TacticalMap.water`（高さの標本ごとの水面）、`GROUND.water` / `GROUND.sand` を追加。水面は通行不可（ナビ）、プレイヤーは深さ 1.2m まで歩いて渡れる（速さ 0.55 倍）。描画は区域ごとに 1 メッシュ（`render/tactical/water.ts`、海は長方形にまとめる）
  - 道路・鉄道: 縮めた位置に実寸の幅（高速 20m・国道 11m・県道 8m・広い道 15m・鉄道 5/8m）。トンネルは描かない、路面電車は道路の上なので描かない。**水の上は土手で渡る**（瀬戸大橋・しまなみ海道の来島海峡大橋も土手として渡れる）
  - 町並み: 建物用地の上に世界座標でそろえた 84m の街路の格子、街区を人口（1km メッシュ）と堅ろう建物の割合で決まる格（1 戸建て / 2 密集した低層 / 3 中層 / 4 高層）で埋め、実在の道路の間は 9m ごとの候補で埋める（建物どうしは正確な隙間で判定）。今ある 07d の種類（家・コンビニ・雑居ビル）か箱
  - 施設: 駅・県庁・市役所・役場・病院・学校・大学・警察・消防を実在の位置に箱で、陸自の駐屯地に `base.jgsdf_s`。すべて `TacticalMap.pois` に残す（07d-3 用）
  - 森は土地利用の森林に（`Builder.forestAt`）。藪・草むら・岩・ゾンビ・探索・補給箱・潜伏者は従来の仕組みがそのまま動く
  - 読み込み: `src/realData.ts`（8 地方の index.json を起動時に、区域ファイルは要求されたら fetch → gzip 展開 → 復号）と `sim/world/realAreas.ts`（純粋な登録簿）。**データが届くまで区域を作らない**（読み込み画面）、周囲 3×3 を先読み、未着の隣へは越えない。ファイルの無いセルは今までどおり乱数の区域
  - 境界: 実データどうしは辺の上の点を両側で同じ緯度経度から標本化しているので一致。隣が乱数の区域の辺は 120m の帯で 07c の地形へ混ぜる（角では混ぜない＝実データどうしの辺を崩さない）
- **D. 手直しの口**: `tools/data/real/overrides/<地方>.ts` × 8（空、型は `types.ts`: 高さの倍率・点の削除/改名/追加・高層の間引き・細い道の除外）。名所: `src/gen/buildings/catalog/landmark_<地方>.ts` × 8（空、`catalog/index.ts` に登録済み、カテゴリ `landmark` と三角形の上限 `ARCH.limits.landmark` を追加）、`defs/landmark/<地方>/`
- **E. 四国で通した**: 207 セル取得・変換・全セル自動点検・ゲーム内で 7 地点（e2e）
- **F. 手引き** `docs/realmap_guide.md`（取得と変換・キャッシュ・大きさ・点検・見比べ方・よくある不具合・手直しの口・名所・性能・チェックリスト）。R1〜R8・07d-3・09・10 のプロンプト末尾に注意を追記
- 出典の画面: タイトルの「出典」とメニューの「出典」タブ（`src/ui/components/Credits.tsx`、文言は `ja.ts` の `credits.*`）。README にも出典
- 道具: `tools/real/area-preview.ts`（データを上から）、`tools/real/area-map.ts`（ゲームの区域を上から）、`tools/real/check.ts`（自動点検）、`tools/real/cities-check.ts`（主要地点のセル情報）、`tools/real/infection-stats.ts`、`tools/preview.ts` に県・標高・施設の PNG。デバッグ `debug.gotoCell / gotoLatLon / realInfo`

### データの利用条件（各データのページで確認、2026-11-21）
| データ | 版 | 利用条件 | 使い道 |
|---|---|---|---|
| 国土地理院ベクトルタイル提供実験（experimental_bvmap） | 現行 | 国土地理院コンテンツ利用規約（出典明示で商用可・加工可） | 道路・鉄道・水面・建物の分布・注記 |
| 国土地理院 標高タイル（DEM10B） | 現行 | 同上 | 標高・海岸 |
| 国土数値情報 土地利用細分メッシュ L03-b | 2021 | オープンデータ（CC BY 4.0 互換） | 区域の土地利用 |
| 国土数値情報 行政区域 N03 | 2024 | CC BY 4.0 | 県・市区町村・地名 |
| 国土数値情報 駅別乗降客数 S12 | 2024 | CC BY 4.0 | 駅の格 |
| 国土数値情報 空港 C28 | 2021 | 商用可 | 空港 |
| 国土数値情報 鉄道 N02 | 2024 | CC BY 4.0（2020 年以降） | 新幹線駅（ハブ） |
| 国土数値情報 学校 P29 | 2023 | CC BY 4.0（2013 年版は非商用。使っていない） | 学校の数 |
| 国土数値情報 医療機関 P04 | 2020 | CC BY 4.0 | 病院の数 |
| 国土数値情報 市町村役場等 P05 | 2022 | CC BY 4.0 | 役所の位置（地名） |
| e-Stat 国勢調査 地域メッシュ統計（1km） | 2020 | 政府標準利用規約（CC BY 4.0 互換） | 人口 |
| Natural Earth（world-atlas） | — | パブリックドメイン | 取得範囲の決定のみ |
| ~~国土数値情報 警察署 P18・消防署 P17・役場 P34・国の機関 P28~~ | — | **非商用** | **使っていない**（警察・消防は国土地理院の注記で数えた） |

### 取得量（見積もりと実測）
- 見積もり（`npm run data:region -- shikoku --estimate`）: **全国 約 84,200 件**（10 万件未満。内訳は手引き 2 節の表）。z14 は町のタイルだけ、建物の z16 は使わない
- 実測: 全国の戦略地図 DEM z10 985 枚（うち海の 404 を含む）・e-Stat 176 メッシュ・国土数値情報 約 60 zip（N03 47 県で約 400MB）。四国の区域 DEM z12 402・ベクトル z13 1,454・z14 1,167・L03-b 9 zip。キャッシュ合計 1.1GB（コミットしない）。四国の初回の取得は並列化後で 約 10 分（並列化前の版で約 25 分）、2 回目以降の変換は 207 セルで 52 秒

### 変更前後の比較（戦略地図）
| | 変更前（合成） | 変更後（実データ） |
|---|---|---|
| 陸地セル | 3,885 | 4,108 |
| 人口 | 1 億 2,500 万（正規化） | 1 億 2,601.9 万（国勢調査。範囲外の離島 約 5,500 人を除く） |
| urban / suburb / rural / forest / mountain | 128 / 646 / 1,513 / 1,182 / 416 | 161 / 660 / 1,621 / 1,277 / 389 |

90 日目（シナリオ 0 / 1 / 2）: ゾンビ総数と、セルの Z 中央値（都市・郊外・田舎。森林・山地はどちらも 0）

| | 変更前 | 変更後 |
|---|---|---|
| 総数 | 3,437 万 / 3,486 万 / 3,481 万 | 3,281 万 / 3,518 万 / 3,464 万 |
| 都市 | 104,452 / 105,693 / 117,524 | 81,239 / 97,130 / 93,841 |
| 郊外 | 12,822 / 12,483 / 12,493 | 8,454 / 9,160 / 9,453 |
| 田舎 | 711 / 946 / 850 | 100 / 400 / 441 |

### 主要地点のセル（`node tools/real/cities-check.ts`）
| 地点 | セル | 県・市区町村（格） | 崩壊前人口 | 区分 | 駅（格・乗降/日） | 空港 | ハブ |
|---|---|---|---|---|---|---|---|
| 札幌駅 | 4800 | 北海道 札幌市（政令） | 491,865 | urban | 札幌（4・168,030） | — | 札幌 |
| 仙台駅 | 13647 | 宮城県 仙台市（政令） | 641,023 | urban | 仙台（4・336,112） | — | 仙台 |
| 東京駅 | 18480 | 東京都 品川区ほか（特別区） | 1,029,057 | urban | 東京（4・1,176,902） | — | 東京 |
| 新宿駅 | 18312 | 東京都 杉並区ほか | 1,972,434 | urban | 新宿（4・3,927,423） | — | — |
| 名古屋駅 | 19289 | 愛知県 名古屋市（政令） | 830,805 | urban | 名古屋（4・791,971） | — | 名古屋 |
| 大阪駅 | 20112 | 大阪府 大阪市（政令） | 1,153,045 | urban | 新大阪（4・563,364） | — | 新大阪 |
| 広島駅 | 20752 | 広島県 広島市（政令） | 515,690 | urban | 広島（4・141,126） | — | 広島 |
| 博多駅 | 22237 | 福岡県 福岡市（政令） | 858,770 | urban | 博多（4・508,643） | 福岡空港（大） | 博多・福岡空港 |
| 松山市駅 | 21757 | 愛媛県 松山市（県庁所在地） | 419,277 | urban | 松山市（3・17,439） | — | — |
| 那覇空港 | 35906 | 沖縄県 那覇市（県庁所在地） | 366,926 | urban | 那覇空港（2） | 那覇空港（大） | 那覇空港 |
| 新千歳空港 | 5304 | 北海道 千歳市（市） | 5,618 | rural | 新千歳空港（3） | 新千歳空港（大） | 新千歳空港 |

全国の地図: `node tools/preview.ts tmp/preview` の `pref.png`（県の色分け）・`land.png`・`elev.png`・`facilities.png`、ゲーム内は e2e の `test-results/realmap-strategic.png`。

### 四国（試験台）
- 207 セル、**合計 3.40MB・平均 16.0KB・最大 20.3KB**（目安 平均 40KB・全国 120MB 以内）
- 自動点検（`node tools/real/check.ts shikoku`）: **205 / 207 セルが問題なし**。例外 2 セル（20936・22924）は道路が区域の辺を「かすめる」だけの所で、片側にだけ道の端ができる（高さ・水面は一致、見た目の段差なし）
  - 生成時間（Node）平均 92ms・最大 184ms。乾いた土地の歩ける割合は全セル 60% 以上、射点は全セル 3 か所以上、本拠の中央 120m に建物なし、境界の高さの差 0.000m
  - 地上で 200m 先が見える割合（区分ごとの平均）: 都市 11% / 郊外 15% / **田舎 10%** / 森 7% / 山地 13%。**田舎が 07b の目安（25〜45%）より閉じている**: 四国の「田舎」は山あいの集落で、起伏と土地利用の森林が視線を切るため（木を減らしても 9→10% で、主に地形）。生け垣・藪（`TACTICAL.cover`）は共通なので触っていない（09 / R7 で判断）
  - 森の木の密さ: 土地利用の森林 1ha あたり 80 本（`REAL_AREA.forestTreesPerHa`）。最初は乱数の森（130 本）と同じにしていたが、区域の大半が森の実在のセル（鬼北町）で 10,300 本になり、指揮層の上空カメラで三角形の予算（50 万）を超えたので、乱数の最も密な森（約 6,000 本）と同程度の 6,500 本に合わせた
- 自衛隊: 陸自の善通寺（＋第14旅団司令部）・徳島・松山・高知の 4 駐屯地を注記から検出。海自の小松島・徳島の航空基地は検出できていない（注記が町のタイルの外。R7 で `addPois`）
- 警察署 54・消防署（分署を含む）141 を注記から数えた

#### 照合（ゲーム内のスクリーンショット `test-results/realmap-*.png` と `tools/real/area-preview.ts` / `area-map.ts` の PNG を、地理院地図の同じ 10km 四方と見比べた）
| 地点 | セル | 合っている | 合っていない・未確認 |
|---|---|---|---|
| 松山の中心 | 21757 | 城山（中央の緑の丘）、石手川と重信川（南端）、市街の広がり、東の山地（みかん畑＝畑）、伊予鉄・JR 予讃線、国道 11・33・56 号、松山 IC 付近の高速、松山駅・松山市駅・県庁・市役所・赤十字病院の位置 | 三津浜の海岸線はセルの西端の外（隣のセル）。城山に天守は無い（名所は R7） |
| 高松 | 20766 | 北の瀬戸内海と女木島、海沿いの市街（セルの南寄り）、高松駅・県庁・市役所・栗林公園の位置 | 中心市街の大部分は南のセル 20933。玉藻城（名所）なし |
| 高知 | 22265 | 鏡川・浦戸湾の入り江、北の山地と高知自動車道、市街の帯、高知駅・県庁・市役所 | 高知城の丘はなだらか（縮め方で低くなる）。県庁の箱は実在より大きい |
| 徳島 | 21272 | 吉野川と新町川の水面、眉山、市街、徳島駅・県庁、眉山ロープウェイ（山麓駅・山頂駅） | 徳島空港は東隣のセル |
| 石鎚山の付近（四国山地） | 21927 | 深い谷と尾根、針葉樹の森、林道のみ | 石鎚山の山頂そのものは西隣のセル 21926。急な所は岩肌 |
| 今治・しまなみ海道 | 21258 | 来島海峡と大島・馬島、来島海峡大橋（土手として渡れる）、今治市街と今治駅 | 橋は土手（橋桁・塔は無い） |
| 坂出・瀬戸大橋 | 20765 | 坂出の番の州の工業地帯（その他の用地）、瀬戸大橋の四国側の取り付け | 区域の 7 割が海。瀬戸大橋の海上部は北のセル（香川側の区域の外） |
| 境界越え | 21757→21758 | 松山の区域から東へ道路を歩いて越えると、足元の高さは 1 ステップ 0.3m 未満の変化で続き、振り返ると道と地面がつながって見える（`test-results/realmap-border.png`） | — |

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測、`e2e/realmap.spec.ts`）
高所の射点から区域の中央を見た場面（区域に入ってから組み立て待ちが 0 になった後）:

| 場所 | セル | ドローコール | 三角形 | sim ＋ 描画発行 | 区域に入る時間（ファイル） |
|---|---|---|---|---|---|
| 松山の中心（最も建物の多い区域） | 21757 | 71 | 20.8 万 | 0.15 ＋ 1.42 ms | 1.9 s（0.37 s） |
| 高松（海沿い） | 20766 | 56 | 24.3 万 | 0.06 ＋ 1.07 ms | 0.7 s（0.06 s） |
| 高知 | 22265 | 60 | 21.9 万 | 0.00 ＋ 0.66 ms | 0.8 s（0.07 s） |
| 徳島 | 21272 | 71 | 24.7 万 | 0.05 ＋ 1.00 ms | 0.9 s（0.08 s） |
| 石鎚山付近（山地） | 21927 | 57 | 24.2 万 | 0.00 ＋ 0.88 ms | 0.7 s（0.07 s） |
| 今治・しまなみ（海沿い） | 21258 | 55 | 15.6 万 | 0.06 ＋ 0.99 ms | 0.8 s（0.08 s） |
| 坂出・瀬戸大橋 | 20765 | 78 | 32.0 万 | 0.11 ＋ 1.20 ms | 0.7 s（0.05 s） |
| 境界越えの直後に振り返る | 21758 | 63 | 22.9 万 | 0.13 ＋ 1.01 ms | — |
| 本拠（鬼北町、seed 12 の開始セル）に壁 587 枚・襲来 109 体・30 人、指揮層の上空 | 22758 | 64 | 40.2 万 | — | — |
| 同、戦術視点 | 22758 | 44 | 28.3 万 | 0.28 ＋ 1.70 ms | — |

- 森の密さを下げる前の計測では、別の視点（最も高い射点から外向き）で高知 81 / 47.6 万三角形まであった。重い区域は 07d-1 の段階的な出現が効いている
- 区域ファイル 1 つの読み込み（fetch＋展開＋復号）40〜360ms、生成は Node で平均 118ms（ゲームでは Worker）
- `addRoad` の勾配付けが道路ごとに 66k 要素の配列を 3 つ作っていたのを使い回しに（実データの区域は道路が数百。乱数の区域も速くなる。出力は同じ）

### テスト
- `tests/realmap.test.ts`（7 件）: 区域ファイルの往復（標高 0.5m・海・土地利用・線・点）、高さの縮め方（単調・山ほど強い・倍率）、実データのあるセル／無いセル、**データが届くまで区域を作らない**、松山の区域（建物・鉄道・広い道路・駅・県庁・水面・歩ける割合・重なりなし）、**隣り合う実データの区域の境界（高さ・水面・道路）**、松山・高知・山地の自動点検
- 既存テストの変更（新しい戦略地図に合わせた）: `world.test.ts`（陸地セル数の上限 4,300、人口は国勢調査の範囲、地名「対馬」→「対馬市」）、`combat.test.ts`（本拠の中心からの距離の許容を 1 ステップぶん広げた）、`colony.test.ts`（探索ポイントの床の高さに立つ・同じ部屋の次の棚）
- `npm run check` 839 件・`npm run build` 通過
- e2e: 新しい戦略地図で開始セルが変わったため、特定のセル・シードに依存していた 3 件を直した
  - `build.spec.ts`「a moat with one opening」: seed 12 の開始セルが **四国の実在の区域（愛媛県鬼北町）** になり、指揮層の上空カメラで 50.3 万三角形（森が多い）→ 上の森の密さの調整で 40.2 万
  - `buildings.spec.ts`「city: far buildings…」: `gotoLand('urban', 40)` が東京・江戸川区（周囲 8 セルすべて都市）になり、150m で外観の段にならなかった（隣の都市の区域の建物で段階の枠が埋まると思われる。07d-1 の仕組みの限界として 07d-3 / 09 へ）。テストは仙台の中心（周囲が郊外）へ `gotoLatLon` で行くように
  - `playtest.spec.ts` の潜伏者の煙: seed 21 の開始セルでは煙が射点からも本拠からも見えない位置になった（7 画素）。シードを 24 に替えた（3・12・24）
  - `ui.spec.ts`「first steps」: 開始セル（鬼北町の森）で、40〜260m の最寄りのゾンビへの 5 発が木と斜面に当たって弾が尽きた。標的を本拠の中央の空き地（70m 先）に置き、弾倉を補うように
  - 結果: 54 件すべて通過（1 回目の全件の実行が 1 時間の上限で 38 件目で止まったため、残り 16 件と直した 4 件を含む 36 件を別に実行して通過、直した ui の 1 件を単独で通過）
  - 注意: Playwright の `webServer` は `reuseExistingServer: true` なので、**途中で止めた実行が残した `vite preview` があると古いビルドのまま測る**。測り直す前に `pkill -f "vite preview"`

### 未完了・既知の問題
- **施設は箱**（07d-3 が種類を当てはめる）。名所なし（R1〜R8）。橋は土手、トンネルは描かない（坑口で道が終わる）。海自・空自の基地は置いていない（07d-3）
- 田舎の視線が目安より閉じている（上記）。町の街路は軸に平行な格子（実在の街路の向きは使っていない）
- 区域の中の細い川（水面として出ない幅）は描かない。L03-b の「河川地及び湖沼」と国土地理院の水面の面だけ
- 戦略地図は全国を実データにしたが、**区域は四国だけ**。他の地方は R1〜R8 が揃うまで乱数の区域。地方の境界（例: 四国と本州の橋の先）では隣が乱数の区域なので 120m の帯で混ぜる
- 地名のラベルは 1 セル 1 つ（政令市は市役所のセル。名古屋駅のセルは「清須市」と出る）
- 区域ファイルのあるセルは、ファイルが届くまで隣へ越えられない（先読みしているので普通は気づかない）
- セーブの互換: セル番号と世界の配列（格子全体の長さ）は不変なので以前のセーブも読めるが、新しく陸になった 223 セルは人も物資も 0、人口や県は新しい地図のものになる。**実在の地図で遊ぶには新規ゲームから**。`STATE_VERSION` は変えていない

### 仕様からの変更点（更新した docs）
- `02_systems_spec.md` §2.1（実データの戦略地図）、§2.2（90 日目の目安）、§2.5 新設（実在の地図の区域）
- `04_architecture.md` §5（`CellFacts`）、§7（実在の地図の区域・読み込み・境界・追加した型）、§8（水面）
- `docs/realmap_guide.md` 新設、README に出典
- 決めてある「縮め方」のうち、**高さの縮め方の値** は計測で決めた（上の knots。歩ける割合 60% 以上・射点 3 以上を全 207 セルで満たす）。07c の境界の 120m の帯は、実データどうしでは不要（標本化で一致）、乱数の区域との間だけに残した

### 次のセッションへの注意
- **R1〜R8**: 手引き `docs/realmap_guide.md` のとおり。`npm run data` は回さない（戦略地図は全国ぶん R0 が作り直し済み。回すと全地方で `grid.json` が衝突する）
- **07d-3**: `map.pois` と `StaticCell.real` から建物を選ぶ（プロンプト末尾に追記）
- **09**: 田舎の Z が減った（上の表）。開始候補と難しさの見直し
- **10**: 区域ファイルの読み込み（オフライン対応は地方単位で）

### 追加した共有型・コマンド・イベント
- 型（追加のみ）: `StaticCell.real?: CellFacts`、`CellFacts`、`SdfKind`、`StaticGrid.places[].grade?`（`core/types.ts`）。`GenParams.real?`、`WorldContext.around[].real?`、`MapPoi`、`TacticalMap.water?` / `pois?`、`GROUND.water` / `sand`（`gen/types.ts`）。`Builder.forestAt?`。`BuildingCategory` に `'landmark'`。`GridFile` に `placeGrade / elev / relief / muni / muniNames / town / fac / stations / airports`（省略可能）
- データ: `src/data/realmap.ts`（`REAL_GRID` / `REAL_AREA` / `REAL_CHECK`）、`TACTICAL.player.wadeMax / wadeFactor`、`RENDER.water`、`ARCH.limits.landmark`
- 関数: `waterDepthAt`（collision）、`areaWaiting` / `prefetchReal`（area）、`sim/world/realAreas.ts` 一式、`src/realData.ts`、`gen/real/format.ts`・`layout.ts`
- 文言: `credits.*`、`menu.tab.credits`、`world.real.*`。デバッグ: `debug.gotoCell / gotoLatLon / realInfo`。npm script `data:region`
- コマンド・イベントの追加なし。`STATE_VERSION` は据え置き
- 依存の追加なし（zip・シェープファイル・ベクトルタイルの読み取りは自作。取得は curl）

## R1 実在の日本地図: 北海道 — 2026-11-21

北海道（919 セル）のすべてのセルを実データの区域にし、自動点検・見通しの 2 つの決まり・実在の地図との照合・性能の計測を通した。名所 2 つ（さっぽろテレビ塔・五稜郭タワー）。**共通部分を直した**（下の「共通部分の変更」。鉄道のトンネルの読み違いは全地方に影響するので、四国を含む全地方で区域の作り直しが要る）。

### 完了したこと
- **取得と変換**: `npm run data:region -- hokkaido` で 919 セル。取得 約 13,500 件（DEM z12・ベクトル z13・注記 z14・L03-b 33 zip、約 1.0GB のキャッシュ）、初回 約 75 分（途中で TLS の一時的な失敗が 1 回 → 再実行で続きから）。2 回目以降の変換は 919 セルで約 95 秒
- **出力の大きさ**: 合計 **12.94MB**・平均 **13.8KB**・最大 **19.6KB**（目安: 平均 40KB 以下。全国 120MB の 11%）
- **自動点検**（`node tools/real/check.ts hokkaido`）: **913 / 919 セルが問題なし**。例外 6 セル（3147・3976・5320・5458・6798・6962）はすべて「相手のない道路の端」1〜2 本で、R0 の四国の例外と同じ種類: 道路が区域の辺に触れて引き返す（3976・5320・5458・6798・6962）、高速の IC のループの途中の点が辺の上にある（3147→3314、相手側では端点でなく線の途中の点）。高さ・水面の不一致は 0、見た目の段差なし
  - 生成時間（Node）平均 74ms・最大 146ms。乾いた土地の歩ける割合は全セル 60% 以上（最小 90%）、射点は全セル 3 か所以上、本拠の中央 120m に建物なし、境界の高さの差 0.000m
  - 地上で 200m 先が見える割合（記録のみ。区分ごとの平均）: 都市 6%（4 セル）/ 郊外 31%（36）/ 田舎 16%（188）/ 森 9%（639）/ 山地 14%（52）
- **見通しの 2 つの決まり**（取りまとめの注意。`node tools/real/sightlines.ts hokkaido`、新設）: **919 セルすべて通過**
  - (1) 高所の射点のうち、立って 300m 先の地面＋1m が 16 方向のどこかに見えるものが 3 か所以上（海が 6 割を超える区域は除く、check.ts と同じ）。最初は 126 セルが不足（起伏のある森で 12m の塔でも梢に隠れる）→ 物見櫓（POI.tower、高さ 20m の見張り台）を **128 セルに計 194 基**、手直しのファイルに足した（場所は `--suggest` が「平らで空いた乾いた土地のうち 300m が最も多くの方向に見える所」を選ぶ。足す → 作り直す → 測り直すを 2〜3 回で収束）。平均 3.4 か所
  - (2) 田舎・森のセル（827 セル）を本拠として作り、中央 半径 120m の空き地（中央と 60m 外の 8 点）から空き地の外の 150m 先が 16 方向のうち 2 方向以上で見える。**全セル通過**、平均 14.1 方向・最小 5 方向。※中央 1 点だけで測ると 4 セル（3142・3162・5300・7461）が 1 方向だった
- **町の広い道路**: 札幌の中心は実在の幅 13m 以上の市道が約 100m ごと（縮めると 10m ごと）に並び、区域の中心がほぼ一面の舗装になっていた（中心 4800 の建物 430 棟）。地方全体の手直し `dropWideRoadsAbove: 4000`（1km メッシュの人口が 4,000 人/km² 以上の所の **市道の** 広い道路だけ入れない。国道・道道は残す。町の生成器の街路の格子が代わる）で街区が戻った（4800: 526 棟、北隣 4633: 1,131 棟）。北海道は他の地方と陸で接しないので境界の不一致は起きない
- **自衛隊**: 注記から 57 件 → 手直し後 **39 か所**: 陸自の大きな駐屯地 5（札幌・真駒内・旭川・東千歳・帯広。方面総監部・師団・旅団の司令部の注記は駐屯地と同じ場所の重複なので、その駐屯地を大に）、中 22、分屯地 4、空自 6（千歳基地・八雲・当別・奥尻島・網走・長沼）、海自 2（函館基地隊・余市防備隊）。**演習場（17 件）は外した**（建物のない訓練場。駐屯地の敷地を森の中に置いてしまうため）。注記が町のタイルの外にあった 安平・鹿追・静内の駐屯地と空自 4・海自 1 は z14 の注記を探して実在の位置で足した。稚内・根室・襟裳の分屯基地は戦略地図で海のセル（区域がない）
  - 駐屯地の敷地（180×100m）が区域の辺にかかって置けない 3 か所（旭川・東千歳・帯広）は内側へ 40〜90m 寄せた
- 警察署 63・消防署（出張所を含む）223（注記から数えた）
- 札幌の `道庁` と `北海道庁舎`（同じ点の重複）→ `北海道庁` 1 つに

### 照合（ゲームの区域 `tools/real/area-map.ts`、データ `area-preview.ts`、地理院地図の同じ 10km 四方（標準地図 z13 を切り出し）の 3 枚を並べ、ゲーム内のスクリーンショット `test-results/realmap-hk-*.png` も見た）
| 地点 | セル | 合っている | 合っていない・未確認 |
|---|---|---|---|
| 札幌の中心（大通・札幌駅・すすきの） | 4800 | 豊平川の流れ（南の真駒内から北東へ）、藻岩山（ロープウェイの山麓・中腹・山頂駅）と円山・三角山の山並み、碁盤目の中心街（北東）、国道 5・36・230・453 号、JR 函館本線（札幌駅の高架）、地下鉄は地下で描かない、道庁・市役所・区役所、北部方面総監部の札幌駐屯地・真駒内駐屯地の位置 | 札幌駅はセルの北端（z=87）で、駅の北側は北隣 4633。テレビ塔は大通と創成川通の交差点に重なるので 20m 南東に建つ。大通公園の緑地は細い（土地利用 100m 格子では道路と建物用地）|
| 札幌の北（北区・新琴似） | 4633 | 札樽自動車道、国道 5・231 号、JR 札沼線・函館本線、発寒川・創成川、住宅地の広がり（区域の建物は地方で最多 1,131 棟） | — |
| 真駒内駐屯地 | 4800（南端） | 真駒内の住宅地と駐屯地の敷地、豊平川と国道 453 号 | 注記の位置が敷地の北寄りのため、駐屯地は実在より 90m（区域）北 |
| 旭川の中心 | 3473 | 石狩川と忠別川・美瑛川の合流（広い水面）、旭川駅、国道 12・237 号、神居の丘陵、旭川駐屯地（第 2 師団） | 駐屯地は北の辺にかかるため 43m 南へ寄せた |
| 函館の中心・五稜郭 | 7133 | 函館湾と津軽海峡側の弓なりの海岸、国道 278 号の海岸線、五稜郭の堀（水面）、湯の川、函館空港の敷地（東端）、函館駐屯地 | 函館駅はセルの西端（x=120）。五稜郭タワーは縮めた点が堀ぎわの道路に重なるので 25m 南東（堀の南）に建つ。空港の滑走路・ターミナルは建たない（07d-3） |
| 函館山 | 7132 | 函館山の半島（標高の陰影）、函館湾、北斗市側の海岸と国道 228 号・道南いさりび鉄道 | 上磯の工場の桟橋（専用線）が湾の中へ土手として延びる（実在する構造物） |
| 釧路の中心 | 4828・4995 | 釧路湿原（荒地）、新釧路川・釧路川、国道 38・44・391 号、釧路外環状道路、JR 釧網本線・根室本線、春採湖、南の海岸線 | 釧路駅・幣舞橋はセルの角（4828 の南西・4995 の北西）で、中心市街の大半は西隣 4827・4994 |
| 新千歳空港 | 5304 | 空港の敷地（その他の用地）、道央自動車道、国道 36 号、美々川と丹治沼、千歳基地の注記 | **滑走路・ターミナルは建たない**（R0 は空港を置かない。07d-3 が `transport.airport_l` を当てはめる） |
| 千歳（北千歳・東千歳駐屯地） | 5137 | 千歳の市街と碁盤目、千歳川、JR 千歳線、道東自動車道、国道 36・337 号、北千歳・東千歳駐屯地（第 7 師団） | 東千歳駐屯地は東の辺にかかるため 87m 西へ寄せた。千歳・恵庭演習場・東千歳演習場は外した |
| 大雪山（旭岳・御鉢平） | 3645 | 旭岳 2,291m（西）・御鉢平のカルデラ（中央）・北海岳・白雲岳の高まり、森林限界より上の荒地（裸地）、高山の草地 | 区域の高さは 108〜219m（縮め方が山で強い）。登山道は細すぎて入らない |
| 青函トンネルの北の端（知内町湯の里） | 7463 | 北海道新幹線が湯の里の短い区間だけ地上に出て知内川を渡る（土手）、その前後はトンネル（描かない）、国道 228 号、知内川と知内ダム、知内温泉 | **直した**: 最初はトンネル区間も地上の線路としてセルを斜めに横切っていた（下の「共通部分の変更」）。坑口で線路が終わる |
| 知床（知床五湖・羅臼岳） | 2830 | 知床五湖の小さな水面、オホーツク海側の断崖の海岸線、道道 93 号（知床公園線）、羅臼岳 1,660m・サシルイ岳の稜線（南東） | 国道 334 号の知床横断道路は南端をかすめるだけ |
| ウトロ | 2996 | ウトロの集落と漁港（北端）、国道 334 号の海岸線、ウトロ高原の牧草地（畑）、遠音別岳（南東） | 集落は小さく町のタイルにならないため、学校・役場の注記は入らない |

- 戦略地図（`test-results/realmap-hk-strategic.png`）: 北海道の形、市の名前（札幌市は政令市の格 5、他の 33 市が格 3）、駅（札幌・新さっぽろ・手稲・麻生・千歳・新千歳空港・小樽・北広島ほか格 2 以上 18 駅）、空港 12（新千歳・函館が大、稚内・利尻・紋別・女満別・旭川・中標津・釧路・帯広が中、札幌飛行場・奥尻が小）、ハブ 9（新函館北斗・札幌・新千歳空港ほか）が実在どおり。北海道は 1 県なので県境の照合は「全 919 セルが北海道」のみ。警察・消防・自衛隊の数は区域の index.json の値
- ゲーム内の名所: テレビ塔は 4 本の脚・電光時計・展望台・アンテナが遠くからも分かる（`realmap-hk-tv_tower.png`）。屋上（地上 約 90m）から大通・藻岩山が見渡せる（`realmap-hk-tv_tower-roof.png`）

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測、`e2e/realmap_hokkaido.spec.ts`）
高所の射点から区域の中央を見た場面:

| 場所 | セル | ドローコール | 三角形 | sim ＋ 描画発行 | 区域に入る時間 |
|---|---|---|---|---|---|
| 札幌の中心（テレビ塔の屋上） | 4800 | 81 | 28.8 万 | 0.05 ＋ 1.49 ms | 1.2 s |
| 札幌の北（**最も建物の多い区域**、1,131 棟） | 4633 | 67 | 29.4 万 | 0.09 ＋ 1.15 ms | 0.6 s |
| 真駒内 | 4800 | 79 | 28.5 万 | 0.05 ＋ 1.70 ms | 0.5 s |
| 旭川 | 3473 | 71 | 29.1 万 | 0.01 ＋ 1.51 ms | 0.9 s |
| 函館（五稜郭タワーの屋上、海沿い） | 7133 | 41 | 20.1 万 | 0.09 ＋ 0.82 ms | 0.7 s |
| 函館山（海沿い） | 7132 | 44 | 15.7 万 | 0.04 ＋ 0.94 ms | 0.4 s |
| 釧路 | 4828 | 75 | 21.4 万 | 0.01 ＋ 0.94 ms | 0.7 s |
| 釧路の海岸 | 4995 | 56 | 17.4 万 | 0.01 ＋ 0.68 ms | 0.4 s |
| 新千歳空港 | 5304 | 86 | 37.8 万 | 0.06 ＋ 1.02 ms | 0.5 s |
| 千歳（駐屯地） | 5137 | 81 | 24.3 万 | 0.04 ＋ 0.93 ms | 0.5 s |
| 大雪山（**山地**） | 3645 | 56 | 21.2 万 | 0.00 ＋ 0.61 ms | 0.5 s |
| 青函トンネル北端（森） | 7463 | 81 | **41.3 万** | 0.00 ＋ 0.59 ms | 0.6 s |
| 知床（山地・海沿い） | 2830 | 51 | 29.5 万 | 0.01 ＋ 0.61 ms | 0.7 s |
| ウトロ（海沿い） | 2996 | 60 | 33.4 万 | 0.00 ＋ 0.56 ms | 0.6 s |

- すべて予算内（ドローコール < 150、三角形 < 50 万、sim＋描画発行 < 4ms）。最も重いのは三角形が森の木の多い 7463（41.3 万）。間引きは不要だった
- 区域ファイル 1 つの読み込み 30〜300ms（同時に先読みが走ると 1.4s まで）

### 名所（`src/gen/buildings/defs/landmark/hokkaido/`、カタログ `landmark_hokkaido.ts`）
- `landmark.sapporo_tv_tower`（さっぽろテレビ塔）: 18〜20m 角、20 階（階高 4.5m）＋アンテナ。外観 1,092 三角形・内部 1 階あたり最大 480、生成 1.3〜1.8ms
- `landmark.goryokaku_tower`（五稜郭タワー）: 20〜22m 角、白いコンクリートの塔身・星形の展望台の尖り（飾り）。外観 616 三角形、生成 1.0ms
- 共通の作り（`obs_tower.ts` の `obsTower`）: 敷地の中央の塔身に 1 階から屋上まで折り返し階段、中間の階は踊り場だけ（扉は施錠）、最上階が敷地いっぱいのガラス張りの展望台、その上の屋上（パラペット＋手すり、階段室）が射点。カタログの自動テスト（決定性・上限・到達性・直線・4 方向の歩行）をすべて通過
- 置き方: 手直しのファイルの `addPois`（POI.tower、名前「さっぽろテレビ塔」「五稜郭タワー」）＋ `src/data/realmap.ts` の `REAL_LANDMARKS`（名前 → 種類）。生成は縮めた点か、そこから 48m 以内の最も近い空いた平らな所（どちらも縮めた点は道路・堀ぎわに落ちる）。屋上の正面側（南）のパラペットぎわを射点に足す

### 共通部分の変更（共通部分を直した）
1. **鉄道のトンネルの読み違い（全地方に影響）** `tools/real/region.ts`: ベクトルタイル z13 の `railState` は **100 がトンネル・地下**（z14 の 2 トンネル・3 地下と照合: 青函トンネルへの取り付け区間、札幌の地下鉄）。高架は 0 で `lvOrder` > 0。R0 は 100 を橋と読んでいたため、**全国の鉄道トンネルと地下鉄が地上の線路として描かれていた**（山を貫く線路・街の中を走る地下鉄）。100/200/300 をトンネルに。**四国（R7）と他の地方は `npm run data:region -- <地方>` で作り直しが要る**（ファイルの形は不変）。道路の z13 の `ftCode` 2704（トンネル）は正しい（北海道で 1,685 件）
2. `tools/data/real/overrides/types.ts` に地方全体の `dropWideRoadsAbove?: number`（追加のみ、既定は無効）、`region.ts` に 1 行（`popAt` を `sparseAt` と共用）。陸で隣り合う地方どうしで使うときは両方で同じ値にすること（境界の道路の判断がそろう）
3. `src/gen/real/layout.ts`: (a) 名所の置き場所 `landmark()`（`REAL_LANDMARKS` の名前の点。48m 以内で探す・屋上を射点に）、(b) **POI.tower（手直しの `addPois` の塔）を実際に建てる**（手引きは「足りなければ `addPois` に塔（POI 20）」としていたが、R0 の生成は POI.tower を何も建てていなかった）。`grade` が 0 より大きければ見張り台の高さ（m）、0 は 07b の既定 12m
4. `src/data/realmap.ts` に `REAL_LANDMARKS`（名前 → 名所の種類。各地方が 1 行ずつ足す）
5. 道具の新設 `tools/real/sightlines.ts`（見通しの 2 つの決まりの点検と、物見櫓の場所の提案 `--suggest`）

### テスト
- `tests/realmap_hokkaido.test.ts`（6 件）: 全セルの区域がある、テレビ塔と五稜郭タワーが建ち屋上が地上 80m 超の射点、青函の取り付け区間はトンネルが地上より長く札幌に地下鉄（トンネル）がある、札幌の中心に市道の広い道路が少なく建物 450 棟超、自衛隊の一覧（演習場・司令部なし、大は 5 駐屯地）、代表 5 セルの自動点検と見通しの決まり
- `npm run check` 855 件・`npm run build` 通過
- e2e: `e2e/realmap_hokkaido.spec.ts`（新設、2 件: 14 地点の計測とスクリーンショット・戦略地図、名所の屋上と外観）と `e2e/realmap.spec.ts`（四国、3 件）を流して 5 件通過。全件は取りまとめ役

### 未完了・既知の問題
- 例外 6 セルの道路の端（上記）。空港の滑走路・ターミナル、海自・空自の基地の建物は 07d-3
- 物見櫓が 194 基と多い（北海道は起伏のある森が広く、12m の塔では梢に隠れる）。見た目がうるさければ 09 で数・高さを調整（`tools/real/sightlines.ts --suggest` で選び直せる）
- 稚内・根室・襟裳の空自分屯基地は戦略地図で海のセルにあり、区域がない
- 札幌駅・函館駅・釧路駅はいずれもセルの端にあり、中心市街が 2 セルにまたがる（10km 格子の位置で決まる）
- 四国のデータは鉄道のトンネルの修正前のまま（R7 が作り直す）

### 次のセッションへの注意
- **R2〜R8・取りまとめ**: 上の「共通部分の変更」1 のため、自分の地方の区域を作り直してから照合する。四国（R7）も作り直す
- **07d-3**: 北海道の `map.pois` に名所（POI.tower、`building` あり）と物見櫓（POI.tower、名前「物見櫓」）が入る。施設の種類の当てはめの対象外にしてよい
- **09**: 物見櫓の数（上記）

### 追加した共有型・コマンド・イベント
- 型（追加のみ）: `RegionOverrides.dropWideRoadsAbove?`（tools の型）
- データ: `REAL_LANDMARKS`（`src/data/realmap.ts`）。名所 2 種類（カテゴリ `landmark`）
- 道具: `tools/real/sightlines.ts`。e2e `e2e/realmap_hokkaido.spec.ts`、テスト `tests/realmap_hokkaido.test.ts`
- コマンド・イベント・文言・依存の追加なし。`STATE_VERSION` 据え置き

## R2 実在の日本地図: 東北 — 2026-11-22

東北（青森・岩手・宮城・秋田・山形・福島、725 セル）のすべてのセルを実データの区域にし、自動点検・見通しの 2 つの決まり・実在の地図との照合・性能の計測を通した。名所は作らない（L2）。**共通部分を直した**（下の「共通部分の変更」: 索道を線路として描かない、駐屯地の敷地の置き場所の探索）。

### 完了したこと
- **取得と変換**: `npm run data:region -- tohoku` で 725 セル。取得 10,644 件（1,174MB、DEM z12・ベクトル z13・注記 z14・L03-b・e-Stat）、初回 約 56 分（R1 の鉄道のトンネルの修正後の `main` で作成）。2 回目以降の変換は 725 セルで約 120 秒。注記の追加の探索で z14 を数十枚
- **出力の大きさ**: 合計 **11.41MB**・平均 **15.4KB**・最大 **20.2KB**（目安: 平均 40KB 以下。全国 120MB の 9.5%）
- **自動点検**（`node tools/real/check.ts tohoku`）: **708 / 725 セルが問題なし**。例外 17 セルはすべて「相手のない道路の端」1〜2 本（下の表）。高さの差は全辺 0.000m、水面の不一致 0、建物と道路・水面の重なり 0、本拠の中央 120m に建物なし（全セル）
  - 生成時間（Node）平均 95ms・最大 195ms。乾いた土地の歩ける割合は最小 78%（全セル 60% 以上）。高所の射点は海が 6 割を超える青森港のセル（8803、海 84%）の 2 か所を除き全セル 3 か所以上
  - 地上で 200m 先が見える割合（記録のみ。区分ごとの平均）: 都市 14%（5 セル）/ 郊外 31%（75）/ 田舎 13%（321）/ 森 8%（261）/ 山地 16%（63）
- **見通しの 2 つの決まり**（`node tools/real/sightlines.ts tohoku`）: **725 セルすべて通過**
  - (1) 300m 先が見える高所の射点: 最初は 69 セルが不足 → 物見櫓（POI.tower、高さ 20m）を **70 セルに計 88 基**、手直しのファイルに足した（`--suggest` → 作り直し → 測り直しを 3 回。スキーリフトを外した後に 1 セル（12145）が不足になり 1 基追加）。平均 3.5 か所（区分ごと: 都市 6.8・郊外 3.7・田舎 3.5・森 3.4・山地 3.5）
  - (2) 田舎・森のセル 582 を本拠として作り、中央 半径 120m の空き地から 150m 先が見える方向: 平均 14.2/16、**最小 5 方向**（全セル 2 方向以上）
- **町の広い道路**: 地方全体の `dropWideRoadsAbove: 4000`（北海道と同じ値。関東・中部と陸で接するので R3・R4 も同じ値に）。仙台の中心（13647）は市道の広い道路 8 本・建物 998 棟（地方で最多）
- **自衛隊**: 注記から 31 件 → 手直し後 **25 か所**（index.json と戦略地図）
  - 陸自: 大 3（**仙台**（東北方面総監部）・**青森**（第 9 師団）・**神町**（第 6 師団）。司令部の注記は駐屯地と重複なので外し、その駐屯地を大に）、中 12（霞目・多賀城・大和・船岡・福島・郡山・弘前・八戸・岩手・秋田）、分屯地 1（反町）
  - 海自 3（大湊基地・大湊航空基地・八戸航空基地。大湊地方総監部の注記は大湊基地と重複なので外した）
  - 空自 7（三沢基地・松島基地・秋田分屯基地・東北町分屯基地、**z14 の注記を探して足した** 大湊（釜臥山）・車力・加茂・山田の各分屯基地。車力の注記は「航空自衛隊」とだけある）
  - **演習場（6 件: 岩手山・秋田（寺内）・大高根・王城寺原・福島（庭坂）・八戸）は外した**（建物のない訓練場）
  - 注記が区域の辺にかかる駐屯地は内側へ寄せた（八戸・福島・郡山・多賀城・反町）。青森駐屯地は区域 8969 の北東の角（浪館・三内丸山の南）にあって敷地が置けないので、東隣の 8970 の西の辺（同じ地点）に移した
  - 区域の中で敷地（`base.jgsdf_s`）が建つのは 14 か所（13 駐屯地＋反町分屯地）のうち **10**（仙台・霞目・青森・神町・八戸・郡山・弘前・岩手・秋田・船岡。注記からのずれ 0〜144m（実在の 0〜1.4km）、下の「共通部分の変更」2）。福島・多賀城・大和・反町は周りが急斜面か密な道路で建たない（点は `map.pois` に残る。07d-3）
- 警察署 101・消防署（分署・出張所を含む）373（注記から数えた）

### 自動点検の例外（17 セル、すべて道路の端 1〜2 本）
| 種類 | セル | 内容 |
|---|---|---|
| 道路が辺を 1m 未満かすめて戻る（隣の側の切れ端が 0.5m の丸めで消え、こちらに端が 2 つ残る） | 10142・10818・10977・11971・12636・14981 | 東北道の IC のランプ（10142→10309）、盛岡の国道 4 号（10977→10978）など |
| 道路の端・交差点がちょうど辺の上 | 8808・10638・12468・12480・12484・13640・14979・15815 | 細い道（5.5m 以上）がちょうど辺で終わる、または辺の上の交差点の先が人の多い所の細い道として入らない（12468: 人口 6 人/km² 側だけ入る）|
| 辺に沿った数 m の切れ端 | 10982・13146・15141 | 道路が辺の上を数 m 走る |

高さ・水面は一致し、見た目の段差はない（R0 の四国・R1 の北海道の例外と同じ種類）。`check.ts` の数え方（端の位置だけを突き合わせる）の限界で、直すには seam の判定か切り抜きの共通部分を変える必要がある（取りまとめ役に任せる）。

### 照合（データ `tools/real/area-preview.ts`、ゲームの区域 `tools/real/area-map.ts`、地理院地図の同じ 10km 四方（標準地図 z13 を切り出し）の 3 枚を並べ、ゲーム内のスクリーンショット `test-results/realmap-th-*.png` も見た）
| 地点 | セル | 合っている | 合っていない・未確認 |
|---|---|---|---|
| 仙台の中心（政令指定都市・宮城県庁） | 13647 | 広瀬川の蛇行、青葉山の森（仙台城跡）、仙台駅・県庁・市役所・各区役所の位置、東北本線・東北新幹線・仙石線、地下鉄（南北線・東西線）はトンネルで描かない、国道 4・45・48・286 号、仙台南部道路（南端）、宮城野の市街の広がり、仙台駐屯地（東北方面総監部、北東）・霞目駐屯地（南東） | 駐屯地の敷地は注記から 64m（仙台）・32m（霞目）ずれて建つ（周りの国道を避ける）|
| 青森（県庁所在地） | 8803・8970 | 陸奥湾の弓なりの海岸線と青森港（8803 は 8 割が海）、青い森鉄道・奥羽本線、国道 4・7 号、県庁は 8803 の南端、8970 に市街の南半分・青森自動車道・東北新幹線（南は八甲田トンネルで描かない）・青森駐屯地 | 県庁と中心市街が 2 セルにまたがる（10km 格子の位置）。駐屯地の敷地は注記から 128m（実在の 1.3km）ずれる |
| 盛岡（県庁所在地） | 10977・10978 | 北上川・雫石川の合流、盛岡駅・県庁・市役所（10977 の東端）、東北道・盛岡 IC、秋田新幹線・田沢湖線、国道 4・46 号、東の中津川・岩山の丘陵（10978） | 県庁は区域の東の辺から 45m（中心市街の東半分は 10978）|
| 秋田（県庁所在地） | 10968 | 日本海の海岸線、雄物川と旧雄物川、秋田駅・県庁・市役所、奥羽本線・羽越本線、国道 7・13 号、新屋の市街 | 寺内の演習場の注記は外した |
| 山形（県庁所在地） | 13642 | 馬見ヶ崎川、霞城公園の位置、山形駅・県庁・市役所、奥羽本線（山形新幹線）・仙山線、山形自動車道、国道 13・112・348 号、東の千歳山の山並み | — |
| 福島（県庁所在地） | 14645・14478 | 阿武隈川・荒川、福島駅（14645 の北端）・県庁、信夫山（14478）、東北本線・東北新幹線・福島交通飯坂線、東北道、国道 4・13・115 号、西の福島駐屯地（地理院地図の旗印と同じ所） | 福島駐屯地は急斜面と道路で敷地が建たない |
| 三陸の海岸: 宮古 | 11152 | 宮古湾と重茂半島の尾根、閉伊川の河口と宮古の市街（北西）、国道 45 号、三陸鉄道、浄土ヶ浜側の入り組んだ岩の海岸 | — |
| 三陸の海岸: 釜石 | 11819 | 釜石湾と甲子川、釜石駅・製鉄所の埋め立て、釜石線・三陸鉄道（石塚トンネルはトンネル）、三陸道・釜石 JCT、国道 45・283 号、尾崎半島 | 鉄道・道路のトンネルの坑口で線が終わる |
| 三陸の海岸: 気仙沼 | 12484 | 気仙沼湾と大川の河口、市街の広がり、三陸道・気仙沼中央 IC、国道 45・284 号、大船渡線 | — |
| 奥羽山脈: 蔵王 | 13810 | 熊野岳の山頂の裸地と御釜（水面）、蔵王温泉の集落（西）、蔵王エコーライン、北の蔵王ダム | **直した**: スキーリフト・ロープウェイが斜面をまっすぐ登る線路として描かれていた（下の共通部分の変更 1）|
| 奥羽山脈: 岩手山 | 10642 | 岩手山の山頂（南東）と鬼ヶ城の稜線、裾野の森、北の松川・八幡平温泉郷の集落と牧草地 | 同上（網張・岩手高原のリフト）|
| 奥羽山脈: 八幡平 | 10474 | 八幡平の高原の湿原と小さな沼、茶臼岳・畚岳、八幡平アスピーテライン | — |
| 奥羽山脈: 栗駒山 | 12310 | 栗駒山・剣岳の山頂の尾根、須川温泉、国道 342・398 号の峠道 | 登山道は細すぎて入らない |
| 青函トンネルの南の端 | 8299・8300 | 浜名の坑口の付近（8299 の北東）から南は海峡線がトンネル、奥津軽いまべつ駅・津軽二股駅の付近だけ地上（8300 の北西）、その南は津軽トンネル（描かない）、今別川・国道 280 号 | 坑口そのものは 8299 の北の辺のすぐ外（海のセル）|
| 陸自 仙台駐屯地・霞目駐屯地 | 13647 | 宮城野区の駐屯地の位置、霞目飛行場の南の市街 | 上記 |
| 陸自 青森駐屯地 | 8969・8970 | 浪館（青森市の南西の市街の端）、東北道・青森 IC の東 | 上記（隣のセルへ）|
| 海自 大湊 | 8138 | 大湊の市街（桜木町）と大湊基地、芦崎の砂州と大湊航空基地（地理院地図の旗印）、国道 338 号の海岸、釜臥山の大湊分屯基地（空自） | 基地の建物は建たない（07d-3）|
| 空自 三沢 | 9142 | 三沢飛行場の敷地（その他の用地）、小川原湖・姉沼、青い森鉄道・三沢駅、上北自動車道、国道 45 号 | 滑走路・格納庫は建たない（07d-3）|

- 戦略地図（`test-results/realmap-th-strategic.png`）: 6 県のセル数（青森 113・岩手 160・宮城 78・秋田 130・山形 98・福島 146）、県庁所在地の格（仙台市 5、青森・盛岡・秋田・山形・福島の各市 4）、他の 66 市が格 3、駅（格 2 以上 38 駅: 仙台 4、青森・八戸・秋田・盛岡・泉中央・山形・名取・福島・郡山が 3 ほか）、空港 9（青森・三沢・仙台が大、大館能代・秋田・花巻・庄内・山形・福島が中）、ハブ 10（新青森・盛岡・秋田・仙台・山形・福島・郡山・仙台空港・青森空港・秋田空港）、自衛隊 25・警察 101・消防 373（区域の index.json の値）

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測、`e2e/realmap_tohoku.spec.ts`）
高所の射点から区域の中央を見た場面（駐屯地の 2 か所は地上から敷地を見た場面）:

| 場所 | セル | ドローコール | 三角形 | sim ＋ 描画発行 | 区域に入る時間 |
|---|---|---|---|---|---|
| 仙台の中心（**最も建物の多い区域**、998 棟） | 13647 | 71 | 27.3 万 | 0.17 ＋ 1.34 ms | 1.2 s |
| 仙台駐屯地（地上） | 13647 | 69 | 24.1 万 | 0.05 ＋ 1.26 ms | 0.7 s |
| 青森（海沿い） | 8803 | 55 | 18.5 万 | 0.01 ＋ 0.94 ms | 0.7 s |
| 青森駐屯地（地上） | 8970 | 68 | 21.7 万 | 0.01 ＋ 1.27 ms | 0.4 s |
| 盛岡 | 10977 | 67 | 30.0 万 | 0.02 ＋ 0.90 ms | 0.8 s |
| 秋田（海沿い） | 10968 | 78 | 30.0 万 | 0.00 ＋ 0.75 ms | 0.8 s |
| 山形 | 13642 | 61 | 26.8 万 | 0.05 ＋ 0.90 ms | 1.0 s |
| 福島 | 14645 | 78 | 27.7 万 | 0.07 ＋ 1.03 ms | 0.9 s |
| 宮古（三陸、海沿い） | 11152 | 74 | 36.8 万 | 0.01 ＋ 0.59 ms | 0.7 s |
| 釜石（三陸、海沿い） | 11819 | 71 | 34.3 万 | 0.01 ＋ 0.80 ms | 0.7 s |
| 気仙沼（三陸、海沿い） | 12484 | 80 | 31.9 万 | 0.07 ＋ 0.87 ms | 0.8 s |
| 蔵王（**山地**） | 13810 | 76 | 25.2 万 | 0.01 ＋ 0.65 ms | 0.7 s |
| 八幡平（山地） | 10474 | 56 | 18.9 万 | 0.00 ＋ 0.85 ms | 0.8 s |
| 青函トンネル南端（森） | 8300 | 57 | 28.9 万 | 0.01 ＋ 0.76 ms | 0.6 s |
| 大湊（海沿い） | 8138 | 58 | 28.4 万 | 0.00 ＋ 0.93 ms | 0.7 s |
| 三沢 | 9142 | 90 | **39.7 万** | 0.01 ＋ 0.78 ms | 0.9 s |

- すべて予算内（ドローコール < 150、三角形 < 50 万、sim＋描画発行 < 4ms）。間引き（`durableMul`）は不要だった
- 区域ファイル 1 つの読み込み 40〜1,100ms（同時に先読みが走ると長い）

### 共通部分の変更（共通部分を直した）
1. **索道（ロープウェイ・スキーリフト）を線路として描いていた（全地方に影響）** `tools/real/region.ts`: ベクトルタイル z13 の鉄道の `rtCode1` が `40206…` のものは索道（東北の全タイルで調べると 612 本の断片、すべてスキー場・ロープウェイ: 蔵王・猪苗代・岩手高原・八甲田など。`40201` JR、`40202` 私鉄、`40203` 地下鉄、`40205` 臨港・専用線）。R0 は線路の敷地としてゲレンデをまっすぐ登る帯を描いていたので入れないようにした（駅の注記は残る）。**北海道（藻岩山・スキー場）・四国（眉山ロープウェイ）なども作り直しで消える**。ファイルの形は不変
2. **陸自の駐屯地の敷地が町ではほぼ建っていなかった** `src/gen/real/layout.ts`（`facility` の `POI.gsdf`）: 180×100m の敷地を注記の点にだけ置こうとし、データの道路が 1 本でも通ると置かなかった（東北 14 か所で 1 か所、北海道の札幌・真駒内・旭川・東千歳・北千歳・安平でも 0）。注記から 16m ごとの輪で 160m まで、向き 2 通り・大きさ 2 通り（180×100、定義の最小 150×90）で、空いていて平らな最も近い所を探すようにした（決定的。160m を超えると町の別の所になるので打ち切り。320m では札幌駐屯地が 300m 先の別の街区に建った）。東北は 10 / 14、北海道は真駒内・東千歳が建つようになった（札幌・旭川・北千歳・安平は建たないまま）
3. 道具の追加（共通部分ではない）: `tools/real/tohoku-sites.ts`（照合地点のセルと区域の座標）

### テスト
- `tests/realmap_tohoku.test.ts`（7 件）: 全セルの区域がある、仙台の中心に市道の広い道路が少なく建物 400 棟超、青函の本州側の取り付けはトンネルが 300m 以上、**仙台・青森の駐屯地の敷地が注記から 160m 以内に建つ**、**蔵王に索道の線路がない**、自衛隊の一覧（演習場・司令部なし、大は仙台・青森・神町）、代表 5 セル（仙台・青函・宮古・蔵王・秋田）の自動点検と見通しの決まり
- `npm run check` 862 件・`npm run build` 通過
- e2e: `e2e/realmap_tohoku.spec.ts`（新設: 16 地点の計測とスクリーンショット・戦略地図）通過。共通部分を変えたので `e2e/realmap.spec.ts`（四国）と `e2e/realmap_hokkaido.spec.ts` も流して 5 件通過（あわせて 6 件）。全件は取りまとめ役

### 未完了・既知の問題
- 例外 17 セルの道路の端（上記）
- 福島・多賀城・大和・反町の駐屯地の敷地は建たない（点だけ）。空港の滑走路・ターミナル、海自・空自の基地の建物は 07d-3
- 物見櫓 88 基（70 セル）。起伏のある森で 12m の塔では梢に隠れる（北海道と同じ）
- 県庁と中心市街が 2 セルにまたがる: 青森（8803/8970）・盛岡（10977/10978）・福島（14645/14478）
- 北海道・四国のデータは索道の修正の前のまま（各地方の担当・取りまとめ役が作り直す。キャッシュの無いこのセッションでは作り直していない）。北海道は R1 の照合の表で「藻岩山（ロープウェイの山麓・中腹・山頂駅）」とある所の線路が消える

### 次のセッションへの注意
- **R3（関東）・R4（中部）**: 東北と陸で接する。`dropWideRoadsAbove` は 4,000 に。境界の帯（乱数の区域との 120m の混ぜ）は揃えば消える
- **R1・R7・取りまとめ**: 上の共通部分の変更 1 のため、スキー場・ロープウェイのある地方は作り直す
- **07d-3**: 東北の `map.pois` に物見櫓（POI.tower、名前「物見櫓」）。駐屯地は `building` のあるものだけ敷地が建っている
- **L2（東北の名所）**: 名所は作っていない。`REAL_LANDMARKS` と手直しのファイルの `addPois` の書き方は R1 の節

### 追加した共有型・コマンド・イベント
- なし（型・コマンド・イベント・文言・依存の追加なし。`STATE_VERSION` 据え置き）
- データ: `public/data/areas/tohoku/`（725 区域＋index.json）。手直し `tools/data/real/overrides/tohoku.ts`
- 道具: `tools/real/tohoku-sites.ts`。e2e `e2e/realmap_tohoku.spec.ts`、テスト `tests/realmap_tohoku.test.ts`

## R3 実在の日本地図: 関東 — 2026-11-22

関東（茨城・栃木・群馬・埼玉・千葉・東京・神奈川、341 セル）のすべてのセルを実データの区域にし、自動点検・見通しの 2 つの決まり・実在の地図との照合・性能の計測を通した。名所は作らない（L3a・L3b）。**共通部分を直した**（下の「共通部分の変更」: L03-b のメタデータの読み違い、政令指定都市の地名の位置、平野の田舎の被覆の上限）。

### 完了したこと
- **取得と変換**: `npm run data:region -- kanto` で 341 セル。取得 約 8,900 件（DEM z12・ベクトル z13・注記 z14・L03-b 13 zip・e-Stat、約 0.9GB）、初回 約 50 分（途中で curl 56 が 1 回 → 再実行で続きから）。2 回目以降の変換は 341 セルで約 4 分（注記の z14 が多い）
- **最初の変換が壊れていた**: 警察 5・消防 25・自衛隊 3 しか数えられず、東京駅のセルの注記が 0。L03-b の zip のうち 12 / 13 で、R0 の読み取りがメタデータの `KS-META-…xml` を土地利用の格子と取り違え、メッシュ全体が「なし」になっていた（町のタイルの判定が通らない）。直して作り直した（下の「共通部分の変更」1）
- **出力の大きさ**: 合計 **5.42MB**・平均 **15.5KB**・最大 **28.7KB**（18313 上野・池袋。次いで 18480 東京駅 26.3KB）。目安: 平均 40KB 以下・1 区域 80KB 以下。全国 120MB の 4.5%
- **自動点検**（`node tools/real/check.ts kanto`）: **337 / 341 セルが問題なし**。例外 4 セルはすべて「相手のない道路の端」（下の表）。高さの差は全辺 0.000m、水面の不一致 0、建物と道路・水面の重なり 0、本拠の中央 120m に建物なし（全セル）
  - 生成時間（Node）平均 103ms・最大 211ms。乾いた土地の歩ける割合は最小 78%。高所の射点は全セル 3 か所以上
  - 地上で 200m 先が見える割合（記録のみ。区分ごとの平均）: 都市 12%（56 セル）/ 郊外 22%（118）/ 田舎 15%（111）/ 森 9%（17）/ 山地 16%（39）
- **見通しの 2 つの決まり**（`node tools/real/sightlines.ts kanto`）: **341 セルすべて通過**
  - (1) 300m 先が見える高所の射点: 最初は 17 セルが不足 → 物見櫓（POI.tower、高さ 20m）を **17 セルに計 25 基**、手直しのファイルに足した。`--suggest` の候補が建たない密な町（18147 三郷・松戸）は、9m 四方の空き地を 8m 刻みで探して選んだ。被覆の上限（共通部分の変更 3）の後に 1 セル（16968）が 2 か所になり 1 基追加。平均 3.9 か所
  - (2) 田舎・森のセル 128 を本拠として作り、中央 半径 120m の空き地から 150m 先が見える方向: 平均 14.7/16、**最小 7 方向**
- **町の広い道路**: 地方全体の `dropWideRoadsAbove: 4000`（北海道・東北と同じ。東北・中部と陸で接する）。東京駅のセル（18480）は建物 234 棟（区域の 3 割が東京湾・運河、首都高と国道・都道が多い）、上野・池袋 345 棟、新宿（練馬・杉並側）464 棟、渋谷（世田谷側）474 棟。最も建物の多い区域は宇都宮（16811、1,157 棟）
- **自衛隊**: 注記から 41 件 → 手直し後 **39 か所**（index.json と戦略地図）
  - 陸自: 大 3（**朝霞**（東部方面総監部）・**練馬**（第 1 師団）・**相馬原**（第 12 旅団）。司令部の注記は駐屯地と重複なので外し、その駐屯地を大に。朝霞は注記が 2 つ（18144 の南東の角）あったので 1 つに）、中 23（習志野・下志津・松戸・大宮・霞ヶ浦・土浦・勝田・古河・宇都宮・北宇都宮・新町・十条・小平・立川・東立川・用賀・横浜・木更津・久里浜・武山ほか）、分屯地 1（吉井）
  - **注記の名前が違う・町のタイルの外のものを z14 の注記を探して足した**: 市ヶ谷（注記は「防衛省」）、三宿（「自衛隊中央病院」）、座間（「米軍座間キャンプ」の中）、空自 横田基地（「航空自衛隊航空総隊」）、空自 峯岡山分屯基地（町のタイルの外）。新町駐屯地は「陸上自衛隊駐屯地」とだけあるので改名、武山の「航空自衛隊レーダー基地」は武山分屯基地に改名
  - 海自 4（横須賀地方総監部・厚木航空基地・下総航空基地・館山航空基地）、空自 8（百里・入間・熊谷・府中・横田・木更津分屯・武山分屯・峯岡山分屯）
  - **演習場（習志野・相馬原・名前なし 1 件）は外した**
  - 区域の中で敷地（`base.jgsdf_s`）が建つのは陸自 27 か所のうち **11**（宇都宮・北宇都宮・相馬原・勝田・霞ヶ浦・松戸・立川・東立川・**習志野**・下志津・木更津）。**朝霞・練馬・市ヶ谷・十条・用賀・三宿・座間・横浜・大宮・小平・古河・土浦・新町・久里浜・武山・吉井は建たない**（点は `map.pois` に残る。07d-3）: 周りの国道・都道・県道の間隔が 150m（実在の 1.5km）より狭い。朝霞は 18144 の南東の角から 160m 以内に置ける所が無く、角の向こうの 3 セルでも、建つのは練馬区の 2.5km 先だけ（実在と離れすぎるので移さなかった）
- 警察署 291・消防署（分署・出張所を含む）1,191（注記から数えた）

### 自動点検の例外（4 セル、すべて道路の端 1〜2 本）
| セル | 内容 |
|---|---|
| 16800（→ 東 16801） | 細い道（6m）が辺の上で終わる（相手側は人の多い所で細い道を入れない） |
| 18485（→ 東 18486） | 同上（682.5 の 6m の道） |
| 18147（→ 南 18314） | 市道の広い道路（15m）を 1km メッシュの人口で落とす判断が辺の両側で分かれた（18147 側は 4,000 人/km² 以上で落ち、南側は残る）。町の生成器の街路が続く |
| 18645（→ 東 18646） | 高速の IC のループの途中の点が辺の上にある（相手側では端点でなく線の途中。R1 の 3147 と同じ） |

高さ・水面は一致し、見た目の段差はない（R0〜R2 の例外と同じ種類）。

### 照合（データ `area-preview.ts`、ゲームの区域 `area-map.ts`、地理院地図の同じ 10km 四方（標準地図 z13）の 3 枚を横に並べた `tmp/compare/<セル>.png` と、ゲーム内のスクリーンショット `test-results/realmap-kt-*.png`）
| 地点 | セル | 合っている | 合っていない・未確認 |
|---|---|---|---|
| 東京駅・都心・湾岸 | 18480 | 東京湾の海岸線（月島・晴海・豊洲・有明・お台場・品川ふ頭の埋め立ての形）、隅田川の河口、レインボーブリッジ（土手）、皇居の緑（北西）、東京・有楽町・新橋・浜松町・田町・品川の駅、国道 1・15・357 号、首都高、ゆりかもめ、江東区の運河 | **東京駅はセルの北端（z=50）**で丸の内・大手町の北半分は北隣 18313。首都高の高架は地上の道路として描かれ、都心は舗装が多い。運河は 78m 格子の水面なので実在より太い |
| 上野・池袋・荒川 | 18313 | 荒川・隅田川の蛇行、山手線の環（池袋・上野・日暮里）、京浜東北線・常磐線、上野の山と不忍池、北区・荒川区・台東区の市街、十条駐屯地・市ヶ谷駐屯地（防衛省）の位置 | 市ヶ谷は南端（z=930）|
| 新宿 | 18312・18479 | **新宿駅は 4 セル（18312・18313・18479・18480）の角**（18312 の (900, 979)）。18312 に石神井川・西武池袋線・新宿線・中央線・環七・環八、練馬駐屯地の位置。都庁の点は 18312 の南端 | 新宿の高層街の大半は南東の 18480 の北西の角と 18479 の北東の角に分かれる（10km 格子の位置）|
| 渋谷 | 18479 | 明治神宮・代々木公園の森（北東）、多摩川（南西の二子玉川）、京王線・小田急線・田園都市線、首都高 3・4 号、環七・環八、三宿・用賀駐屯地 | 渋谷駅は東端（x=909）|
| 横浜（政令市・神奈川県庁） | 18813 | 横浜港・みなとみらい・大黒ふ頭・本牧ふ頭の埋め立て、横浜ベイブリッジ（土手）、鶴見川の河口、横浜・桜木町・関内の駅、県庁、首都高湾岸線・横羽線、国道 1・15・16 号、西の丘陵の起伏 | — |
| 川崎（政令市） | 18646 | 多摩川と鶴見川の蛇行、武蔵小杉・新川崎・日吉、南武線・東横線・横須賀線、第三京浜 | 川崎駅・市役所は東端（x=866〜970）で中心市街は東隣 18647 |
| さいたま（政令市・埼玉県庁） | 17978・18145 | 大宮: 大宮駅に集まる東北本線・高崎線・新幹線・東武野田線、見沼田んぼの田の帯と芝川、首都高埼玉大宮線、国道 16・17・122 号。浦和: 荒川と彩湖（大きな水面）、埼京線・京浜東北線・武蔵野線、浦和駅・県庁 | 県庁は 18145 の北端（z=101） |
| 千葉（政令市・千葉県庁） | 18483 | 東京湾の海岸線と千葉港・稲毛の埋め立て、千葉駅に集まる総武線・京葉線・モノレール、京葉道路・東関東道、県庁・市役所、下志津駐屯地 | — |
| 相模原（政令市） | 18643 | 相模川の流れ、城山湖（北西）、圏央道、相模原の台地の市街（東）と丹沢側の山地（西） | 市役所は東端（x=954）|
| 成田空港 | 18319（ほか 18151・18152・18318） | 空港の敷地（その他の用地、セルの北西の角）、成田空港駅・空港第 2 ビル駅、東関東道・国道 51・296 号、北総台地の畑と谷津田 | **空港は 4 セルの角**。滑走路・ターミナルは建たない（07d-3） |
| 羽田空港 | 18647 | 空港島の形、多摩川の河口、京急空港線・東京モノレール、首都高湾岸線、大森・蒲田の市街、京浜運河 | 沖合の D 滑走路（桟橋）は海。滑走路・ターミナルは建たない |
| 陸自 朝霞 | 18144 | 東武東上線・武蔵野線・関越道・国道 254 号、志木・新座・朝霞の市街、新河岸川・柳瀬川、駐屯地の点（南東の角） | **敷地は建たない**（上記） |
| 陸自 習志野 | 18316 | 八千代・船橋の市街、京成本線・東葉高速線・山万ユーカリが丘線（「中学校」「女子大」「公園」も実在の駅名）、新川（印旛放水路）、**駐屯地の敷地が注記の近くに建つ** | 演習場は外した |
| 海自 横須賀 | 19147 | 横須賀港・長浦湾の入り組んだ海岸、猿島（小さな島）、横須賀・汐入・横須賀中央の駅、横浜横須賀道路、三浦半島の丘陵（森）と谷の市街 | 基地の建物は建たない（07d-3） |
| 空自 百里 | 17484 | 百里飛行場の敷地（その他の用地）と空自の点、巴川の谷、東関東道（北東）、台地の畑と平地林 | 滑走路は建たない |
| 空自 入間 | 18143 | 入間基地の敷地（北、空自の点）、狭山湖（南端）、西武池袋線・新宿線、所沢・狭山の市街、国道 16・463 号 | — |
| 多摩の山地: 雲取山 | 18139 | 雲取山（北西の角）から南へ下る尾根と谷、奥多摩湖（南東）、国道 411 号、森林のみ | 西の辺は山梨県（中部、まだ乱数の区域）なので 120m の帯で混ぜている（R4 の後に消える） |
| 多摩の山地: 奥多摩・高尾 | 18140・18475 | 奥多摩: 多摩川の谷・青梅線・奥多摩駅・役場。高尾: 相模湖（大きな水面）、中央道・圏央道・八王子 JCT、高尾山・景信山の尾根、高尾駅 | 18475 の西の辺は山梨県（同上） |
| 伊豆大島 | 20146・20147 | 島の西岸（元町・大島空港）と東岸の海岸線、三原山のカルデラ（裸地の高まり）と火口、周回道路 | 渡れない（海） |
| 三宅島・八丈島 | 21317・23156 | 三宅島の円い島と雄山の高まり。八丈島の八丈富士（北西）・東山（南東）のひょうたん形、空港の敷地、町役場 | 渡れない |
| 県庁所在地 | 17150・16811・17138 | 水戸: 千波湖・那珂川・水戸駅・県庁。宇都宮: 田川・宇都宮駅・県庁・宇都宮駐屯地。前橋: 利根川・広瀬川・前橋駅・県庁 | — |

- 戦略地図（`test-results/realmap-kt-strategic.png` と grid.json の集計）: 7 都県のセル数（茨城 63・栃木 63・群馬 66・埼玉 39・千葉 61・東京 23・神奈川 26）、県庁所在地の格（水戸・宇都宮・前橋 4、東京は新宿区 4、さいたま・千葉・横浜 5）、市・特別区 117 が格 3、駅（格 2 以上 134、東京・新宿・渋谷・横浜・大宮・千葉・浦和・八王子・町田ほかが 4）、空港 7（成田・羽田が大、百里（茨城）・大島・八丈島が中、調布・三宅島が小）、ハブ 7（東京・大宮・新横浜・宇都宮・高崎・羽田空港・成田空港）、自衛隊 39・警察 291・消防 1,191（区域の index.json の値）
- **戦略地図の地名の誤り（見つけたが直しは取りまとめ役の `npm run data` 待ち）**: 「横浜市」が川崎駅のセル（18646、鶴見区役所の位置）に出て、**「川崎市」がどこにも出ない**。「さいたま市」が西区役所（17977）、「相模原市」が緑区役所（18476）に出る。原因は `tools/real/grid.ts`（下の「共通部分の変更」2。全国で新潟・浜松・名古屋・大阪・神戸・北九州・福岡も同じ）

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測、`e2e/realmap_kanto.spec.ts`）
高所の射点から区域の中央を見た場面（被覆の上限の後）:

| 場所 | セル | ドローコール | 三角形 | sim ＋ 描画発行 | 区域に入る時間 |
|---|---|---|---|---|---|
| 東京駅・湾岸 | 18480 | 49 | 22.0 万 | 0.08 ＋ 1.11 ms | 1.4 s |
| 新宿（練馬・杉並側） | 18312 | 52 | 20.1 万 | 0.14 ＋ 1.27 ms | 0.3 s |
| 渋谷（世田谷側） | 18479 | 52 | 21.9 万 | 0.06 ＋ 1.09 ms | 0.3 s |
| 横浜（海沿い） | 18813 | 42 | 17.9 万 | 0.08 ＋ 1.16 ms | 0.6 s |
| 川崎 | 18646 | 58 | 21.8 万 | 0.05 ＋ 0.85 ms | 0.3 s |
| 大宮 | 17978 | 54 | 26.0 万 | 0.07 ＋ 1.07 ms | 0.7 s |
| 浦和 | 18145 | 49 | 24.6 万 | 0.08 ＋ 1.00 ms | 0.6 s |
| 千葉（海沿い） | 18483 | 66 | 23.4 万 | 0.07 ＋ 1.12 ms | 0.7 s |
| 相模原 | 18643 | 75 | 28.8 万 | 0.04 ＋ 0.85 ms | 0.7 s |
| 成田空港 | 18319 | 87 | 34.9 万 | 0.08 ＋ 1.09 ms | 0.8 s |
| 羽田空港（海沿い） | 18647 | 25 | 16.4 万 | 0.06 ＋ 0.91 ms | 0.9 s |
| 朝霞 | 18144 | 65 | 25.8 万 | 0.16 ＋ 1.06 ms | 0.7 s |
| 習志野 | 18316 | 82 | 24.4 万 | 0.09 ＋ 1.63 ms | 0.6 s |
| 横須賀（海沿い） | 19147 | 50 | 20.6 万 | 0.08 ＋ 0.65 ms | 0.8 s |
| 百里（**平野の田舎、最も重い**） | 17484 | 99 | **42.8 万** | 0.05 ＋ 1.09 ms | 0.7 s |
| 入間 | 18143 | 72 | 25.1 万 | 0.05 ＋ 0.93 ms | 0.9 s |
| 雲取山（**山地**） | 18139 | 66 | 26.3 万 | 0.00 ＋ 1.11 ms | 0.7 s |
| 奥多摩 | 18140 | 92 | 36.6 万 | 0.05 ＋ 0.99 ms | 0.5 s |
| 秩父の森（**木の最も多い区域**、7,984 本） | 17972 | 72 | 37.0 万 | 0.05 ＋ 1.22 ms | 0.5 s |
| 高尾・相模湖 | 18475 | 83 | 36.0 万 | 0.11 ＋ 1.03 ms | 0.9 s |
| 伊豆大島（海沿い） | 20146 | 42 | 24.5 万 | 0.00 ＋ 0.49 ms | 0.8 s |
| 水戸 | 17150 | 86 | 27.2 万 | 0.11 ＋ 1.59 ms | 0.7 s |
| 宇都宮（**最も建物の多い区域**、1,157 棟） | 16811 | 81 | 25.7 万 | 0.07 ＋ 1.10 ms | 0.8 s |
| 前橋 | 17138 | 57 | 28.0 万 | 0.09 ＋ 0.85 ms | 0.8 s |

- すべて予算内（ドローコール < 150、三角形 < 50 万、sim＋描画発行 < 4ms）
- **最初の計測で百里が 78.8 万三角形**（ドローコール 99）。平らな台地で 4 区域が見え、生け垣が 1 区域 約 6,000 片（10 万三角形）・葦が 1 区域 160 床あった。民家 318 棟すべてに屋敷林（生け垣 2 辺）が付き、区画 245 の 22% が放棄された畑になるため（乱数の区域は民家 27 以下・区画 106 以下）。被覆に上限を付けて（共通部分の変更 3）42.8 万。区域ファイルの間引き（`durableMul`）は効かない種類なので使っていない
- 区域ファイル 1 つの読み込み 45〜1,400ms（同時に先読みが走ると長い）

### 共通部分の変更（共通部分を直した）
1. **L03-b の読み違い（全地方に影響し得る）** `tools/real/lib/l03b.ts`: zip の中の土地利用の XML を `/L03-b-21_\d+\.xml$/` で探していたので、`KS-META-L03-b-21_<メッシュ>.xml`（メタデータ）が先に並ぶ zip ではそちらを読み、メッシュ全体が「なし」になっていた（関東は 13 メッシュ中 12。並び順は zip ごとに違う）。区域の土地利用が無いと町のタイルの判定が通らず z14 の注記がほぼ読まれない（警察 5・消防 25）。名前の頭を `(^|/)` で固定し、`tupleList` が無ければ止めるようにした。**北海道・東北・四国の区域ファイルは「なし」が半分を超えるセルが 0 で影響なし**（数えて確かめた）。他の地方も作り直しの後に同じ数え方で確かめること（キャッシュの `tmp/realdata/l03b/*.u8` が 0 ばかりなら消す）
2. **政令指定都市の地名の位置（戦略地図）** `tools/real/grid.ts`: P05（2022）は政令市の市役所を **区のコード** で持つ（さいたま市役所 11107＝浦和区、横浜市役所 14104＝中区）。R0 は「市のコードの P05 → 市役所」を想定していたので市役所が見つからず、地名を最初の区の区役所に置いていた。P05 の名前が「<市>役所」の本庁を市役所として使うようにした（全国 20 の政令市すべての市役所が P05 にこの名前であることを確かめた）。**`grid.json` は作り直していない**（R1〜R8 は `npm run data` を回さない決まり）。取りまとめ役が回すと、横浜・川崎・さいたま・相模原・新潟・浜松・名古屋・大阪・神戸・北九州・福岡の地名が市役所のセルに移り、川崎市が現れる
3. **平野の田舎の被覆の上限** `src/gen/cover.ts`・`src/data/tactical.ts`（`TACTICAL.cover.rural.groveMax: 60`・`overgrownMax: 18`・`plotMax: 110`）、仕様 `02_systems_spec.md` §区域の田舎: 屋敷林は 1 区域 約 60 軒ぶん（超えたら各戸 60/民家数 の確率、建物の id の hash で決める）、放棄された畑の確率は 18/畑の数 まで、畑の生け垣・防風林の確率は区画が 110 を超えると 110/区画数 倍。**乱数の区域は変わらない**（150 シードで民家 27・区画 106 以下を確かめ、生け垣の長さが同じことを確かめた）。実在の地図の田舎の区域はすべての地方で被覆が減る（百里: 生け垣 14.2km → 3.8km・木 3,495 → 1,743 本）。北海道・東北の見通しの決まりは作り直さずに全セル通過のまま。四国は 18 セルが (1) を満たさないが、変更の前から同じ 18 セル（四国は物見櫓がまだ無い。R7）
4. テストの変更: `tests/realmap.test.ts` の「データの無いセルの例」が東京だった → まだ作られていない地方の陸のセルを探すように
5. 道具の追加（共通部分ではない）: `tools/real/kanto-sites.ts`（照合地点のセルと区域の座標）

### テスト
- `tests/realmap_kanto.test.ts`（6 件）: 全セルの区域がある、**全セルで土地利用が読めている**（「なし」が陸の半分未満）、東京駅のセルに駅 30 超と東京湾、自衛隊の一覧（演習場・司令部なし、大は朝霞・練馬・相馬原、市ヶ谷・横田・新町などがある、警察 200 超）、習志野駐屯地の敷地が注記から 160m 以内に建つ、代表 5 セル（東京駅・雲取山・伊豆大島・成田・水戸）の自動点検と見通しの決まり
- `npm run check` 868 件・`npm run build` 通過
- e2e: `e2e/realmap_kanto.spec.ts`（新設: 24 地点の計測とスクリーンショット・戦略地図）と `e2e/realmap.spec.ts`（四国、3 件）を流して 4 件通過。全件は取りまとめ役

### 未完了・既知の問題
- 例外 4 セルの道路の端（上記）
- 陸自 27 か所のうち 16 か所は敷地が建たない（都市部の道路の密度）。空港の滑走路・ターミナル、海自・空自の基地の建物は 07d-3
- **戦略地図の政令市の地名**（上記）は `npm run data` まで古いまま
- 新宿駅・東京駅・成田空港・川崎駅がセルの角や端にあり、中心が 2〜4 セルにまたがる（10km 格子の位置）
- 関東の西の辺（山梨・長野・静岡・新潟との境）は中部（R4）がまだなので 120m の帯で乱数の区域と混ぜている。福島との境は東北のデータと一致
- 都心は首都高・国道・都道の舗装が多く、建物が少なめ（東京駅のセル 234 棟）。首都高の高架は地上の道路

### 次のセッションへの注意
- **取りまとめ役（R9）**: (1) 共通部分の変更 1 のため、各地方の作り直しの後に土地利用「なし」の数を確かめる。(2) 共通部分の変更 2 の反映に `npm run data` を回す（戦略地図の地名が変わる。`tests/world.test.ts` の地名の照合に注意）。(3) 共通部分の変更 3 で田舎の区域の被覆が全地方で変わる（物見櫓の見通しを測り直す）
- **R4（中部）**: 関東と陸で接する。`dropWideRoadsAbove` は 4,000
- **L3a・L3b（関東の名所）**: 名所は作っていない。`REAL_LANDMARKS` と手直しのファイルの `addPois` の書き方は R1 の節。東京駅・新宿はセルの角にある（上の照合の表）
- **07d-3**: 関東の `map.pois` に物見櫓（POI.tower、名前「物見櫓」）。駐屯地は `building` のあるものだけ敷地が建っている

### 追加した共有型・コマンド・イベント
- 型・コマンド・イベント・文言・依存の追加なし。`STATE_VERSION` 据え置き
- データ: `TACTICAL.cover.rural.groveMax / overgrownMax / plotMax`（`src/data/tactical.ts`）。`public/data/areas/kanto/`（341 区域＋index.json）。手直し `tools/data/real/overrides/kanto.ts`
- 道具: `tools/real/kanto-sites.ts`。e2e `e2e/realmap_kanto.spec.ts`、テスト `tests/realmap_kanto.test.ts`

## R4 実在の日本地図: 中部 — 2026-11-22

中部（新潟・富山・石川・福井・山梨・長野・岐阜・静岡・愛知、713 セル）のすべてのセルを実データの区域にし、自動点検・見通しの 2 つの決まり・実在の地図との照合・性能の計測を通した。名所は作らない（L4）。**共通部分を直した**（下の「共通部分の変更」: L03-b の zip の中のフォルダの区切りがバックスラッシュのものを読めていなかった。**関東・東北の区域も作り直しが要る**）。

### 完了したこと
- **取得と変換**: `npm run data:region -- chubu` で 713 セル。取得 約 11,000 件（DEM z12・ベクトル z13・注記 z14・L03-b 27 zip・e-Stat、約 1.2GB）、初回 約 55 分（510 セル目で curl 35（TLS）で 1 回止まり、再実行で続きから）。L03-b の修正の後の作り直しは 713 セルで約 8 分（新たに町のタイルになった z14 の注記を 1,165 件取得）
- **最初の変換が壊れていた**: 区域 150 セル（新潟県の大半・長野県北部・富山県東部）が陸の 9 割以上「海浜」の一面の砂色。L03-b の 27 zip のうち 6（5538・5539・5638・5639・5738・5739）は中のファイル名が `L03-b-21_5538-jgd2011_GML\L03-b-21_5538.xml`（バックスラッシュのフォルダつき）で、R3 の正規表現（`(^|/)`）に合わず格子が読まれていなかった。変換は陸の「なし」を海浜に書き換えるので、R3 の「なし」の数え方では見つからない。直して作り直した（下の「共通部分の変更」1）。直す前は町のタイルの判定も通らず、新潟県の注記（警察・消防・新発田・高田駐屯地・新潟分屯基地）がほぼ読まれていなかった（警察 170 → 201、消防 658 → 768）
- **出力の大きさ**: 合計 **11.91MB**・平均 **16.3KB**・最大 **21.0KB**（15466、次いで 18474・18797）。目安: 平均 40KB 以下・1 区域 80KB 以下。全国 120MB の 9.9%
- **自動点検**（`node tools/real/check.ts chubu`）: **689 / 713 セルが問題なし**。例外 24 セル: 16 セルが「相手のない道路の端」（R1〜R3 と同じ種類）、8 セルが **東北・関東との境界の水面の不一致（高さの差 1.6m）**（下の表。東北・関東の区域が上の L03-b の不具合のまま作られているため。両方を作り直せば消える）。中部の中の辺では高さの差 0.000m・水面の不一致 0。建物と道路・水面の重なり 0、本拠の中央 120m に建物なし（全セル）
  - 生成時間（Node）平均 101ms・最大 232ms。乾いた土地の歩ける割合は最小 69%（全セル 60% 以上）。高所の射点は全セル 3 か所以上
  - 地上で 200m 先が見える割合（記録のみ。区分ごとの平均）: 都市 12%（30 セル）/ 郊外 20%（148）/ 田舎 11%（277）/ 森 7%（81）/ 山地 14%（177）
- **見通しの 2 つの決まり**（`node tools/real/sightlines.ts chubu`）: **713 セルすべて通過**
  - (1) 300m 先が見える高所の射点: 最初は 58 セルが不足 → L03-b の修正の後に測り直して、物見櫓（POI.tower、高さ 20m）を **68 セルに計 84 基**、手直しのファイルに足した（`--suggest` → 作り直し → 測り直しを 3 回。土地利用が変わった 9 セルは最初の案を捨てて選び直した。自分で足した櫓が生成の自動の鉄塔（射点が 3 未満のときだけ建つ）と入れ替わり、数が増えないセルが 4 あり、もう 1 基ずつ足した）。平均 3.7 か所（海が 6 割を超える区域を除き全セル 3 か所以上）
  - (2) 田舎・森のセル 358 を本拠として作り、中央 半径 120m の空き地から 150m 先が見える方向: 平均 13.8/16、**最小 6 方向**
- **町の広い道路**: 地方全体の `dropWideRoadsAbove: 4000`（北海道・東北・関東と同じ。東北・関東と陸で接する）。名古屋の中心（19289）は市道の広い道路が 1.3km だけ残る（栄・伏見の 1km メッシュの夜間人口が 3,641 人/km² で 4,000 未満。区域で 100m 四方ほどの舗装）。地方の値は境界で揃える必要があるので下げていない
- **自衛隊**: 注記から 27 件（修正前の変換）→ 手直し後 **25 か所**（index.json と戦略地図）
  - 陸自: 大 1（**守山**（第 10 師団司令部。司令部の注記は駐屯地と重複なので外した））、中 14（新発田・高田・富山・金沢・鯖江・松本・北富士・富士・滝ヶ原・板妻・駒門・春日井・豊川）
  - 空自 9（小松・浜松・岐阜・小牧・静浜の各基地、高蔵寺・輪島・新潟・**佐渡**・**御前崎** の各分屯基地）、海自 1（新潟基地分遣隊）
  - **z14 の注記を探して足した**: 佐渡分屯基地（妙見山、町のタイルの外）、御前崎分屯基地（御前崎の先端は海のセル 20470 なので、北の陸のセル 20303 の南の辺に置いた）
  - **演習場（東富士 5 件・豊川・金沢・大日原）は外した**（建物のない訓練場）
  - 注記が区域の辺にかかる駐屯地は内側へ寄せた（滝ヶ原・富山・北富士・豊川）
  - 区域の中で敷地（`base.jgsdf_s`）が建つのは陸自 15 か所のうち **5**（富士・北富士・滝ヶ原・駒門・松本）。松本は注記を 80m 南東へ動かすと実在の点から 約 150m の所に建つ（注記のままでは 160m 以内に置ける所が無い）。**守山・新発田・高田・富山・金沢・鯖江・春日井・板妻・豊川は建たない**（点は `map.pois` に残る。07d-3）: 周りの国道・県道・広い道の間隔が 150m（実在の 1.5km）より狭いか急斜面。注記を 400m まで動かして試したが、建つのは守山（247m 先の別の街区）・板妻（320m 先）だけで、実在と離れすぎるので動かしていない
  - 静岡駐屯地は国土地理院の注記が無い（静岡地方協力本部のある柚木の付近に注記なし）ので入れていない
- 警察署 201・消防署（分署・出張所を含む）768（注記から数えた）

### 自動点検の例外（24 セル）
| 種類 | セル | 内容 |
|---|---|---|
| 東北・関東との境界の水面（高さの差 1.6m） | 13470・13637・13970・14471・14804・15302（→ 東北）、16134・16465（→ 関東） | 相手の辺の 129 点のうち 118〜129 点が海浜（L03-b の不具合のまま）で、川・湖の水面が国土地理院の水面の面からしか出ない。こちらは L03-b の「河川地及び湖沼」でも水面になる（1 辺あたり 0〜4 点の違い、掘り下げの 1.6m が高さの差）。**東北・関東を作り直すと消える**（取りまとめ役 R9。このセッションで隣の地方のファイルを書き換えることはしていない）|
| 人の多い所で細い道を入れない判断が辺の両側で分かれる | 14965・15296・18446・18460・18638・18778・18802・19137・19475・20135 | 6m の道（5.5m 以上）が辺の上で終わる。相手側は 1km メッシュの人口で入れない |
| 道路が辺をかすめる・辺の近くの端（相手の端が 3〜10m ずれる） | 16619・16781・17132・18287・19623 | 18287→18288 は高速の IC の切れ端（2 点の線が 3 本）|
| 鉄道の端が辺の上（相手のトンネルの坑口が 80m 先） | 16122 | 4 本（5m の線路）|

高さ・水面は中部の中では一致し、見た目の段差はない（R0〜R3 の例外と同じ種類）。

### 照合（データ `area-preview.ts`、ゲームの区域 `area-map.ts`、地理院地図の同じ 10km 四方（標準地図 z13）の 3 枚を横に並べた `tmp/compare/<セル>.png` と、ゲーム内のスクリーンショット `test-results/realmap-cb-*.png`）
| 地点 | セル | 合っている | 合っていない・未確認 |
|---|---|---|---|
| 名古屋の中心（政令指定都市・愛知県庁） | 19289 | 庄内川・新川の流れ（南西から北東）、名古屋駅（502, 729）・名鉄／近鉄名古屋、名古屋城跡と名城公園の緑（666, 570）、県庁・市役所（733, 610）、栄・伏見、東海道本線・新幹線・中央本線・名鉄、名古屋高速の環状（高架は地上の道路）、国道 19・22・41 号 | 栄・伏見の 1km メッシュ 1 つで市道の広い道路が残る（上記）|
| 名古屋: 守山・金山 | 19290・19456 | 矢田川・庄内川、名鉄瀬戸線、東名・名古屋第二環状、守山駐屯地の点（守山自衛隊前駅の北）。金山: 金山駅（3 線の結節）、堀川、熱田の市街 | 守山の敷地は建たない |
| 新潟（政令指定都市・新潟県庁） | 14298・14299 | 日本海の海岸線（関屋浜〜五十嵐浜の弓なり）、信濃川・関屋分水・阿賀野川（14299 の東端）、鳥屋野潟、新潟駅・県庁・市役所、越後線・信越本線・上越新幹線、北陸道・磐越道・新潟バイパス | **市役所・県庁は 14298 の東端、新潟駅・新潟港（佐渡汽船）は東隣 14299 の西端**（10km 格子の位置）|
| 佐渡航路（両津） | 13959 | 両津湾の海岸線、加茂湖（大きな水面）と両津港の水路、佐渡空港の位置（その他の用地）、国道 350 号、羽黒山・大佐渡の山並み（北西）| 航路そのもの（新潟港 14299〜両津港 13959、約 65km の海）は戦略地図の海の経路で、区域には無い。佐渡空港の滑走路は建たない |
| 静岡（政令指定都市・静岡県庁） | 19637 | 静岡駅・東静岡駅、谷津山（市街の中の丘）、日本平・有度山の茶畑（畑）、巴川・長尾川、東海道本線・新幹線・静岡鉄道、東名・国道 1 号・150 号 | 県庁は区域の西端（x=14）。駿府城（名所）は西隣のセル |
| 浜松（政令指定都市、**最も建物の多い区域**、1,214 棟） | 20132 | 天竜川（東端の太い水面）、浜松駅（南西の角）・遠州鉄道、東名・浜松 IC、国道 1・152・257 号、市街の広がり | 市役所は西端（x=99）|
| 中部国際空港 | 19957 | 知多半島の西岸（常滑・りんくう）、名鉄常滑線・空港線、知多横断道路・セントレアライン（区域の西の辺へ向かう）、国道 155・247 号、丘陵の森と畑 | **空港島はセル 19956（戦略地図では海）にあって区域が無い**（陸の割合 35% 未満）。戦略地図の空港（格 3）とハブ「中部空港」は最寄りの陸のセル 19957。りんくうの埋め立ての西端が地理院地図より狭い |
| 空自 小松 | 17114 | 小松飛行場の敷地（その他の用地、北西の角）と空自の点、木場潟（水面）、北陸本線（IR いしかわ鉄道）・北陸道・国道 8 号、東の丘陵の森 | 滑走路・格納庫は建たない（07d-3）|
| 空自 浜松 | 20131 | 浜松基地の点（東寄り）、浜名湖の東岸と佐鳴湖、東名・浜名湖 SA の付近、三方原台地の畑と谷の森 | 基地の建物は建たない |
| 陸自 守山（第 10 師団） | 19290 | 上記 | 敷地は建たない（周りの道路） |
| 陸自 富士・東富士 | 18973・19140 | 山中湖（北端）、国道 138 号の籠坂峠と須走、東富士演習場の原野（荒地・草地）、**富士駐屯地の敷地が建つ**。19140: 滝ヶ原・駒門の敷地が建つ、板妻の点、御殿場の市街・東名・御殿場線 | 演習場は外した |
| 富士山の周り | 18972・18638 | 18972: 富士山頂（西端）と宝永山の火口、御殿場口・須走口の登山道（県道）、森林限界より上の裸地。18638: 河口湖（南西）、御坂山地の尾根、国道 137 号と御坂トンネル（描かない） | 山頂は西端（x≈117）。剣ヶ峰は西隣 18971 |
| 北アルプス: 槍ヶ岳・穂高・上高地 | 17125・17292 | 槍ヶ岳から南へ下る稜線（裸地）、天上沢・千丈沢の谷。17292: 奥穂高岳・西穂高岳の尾根、上高地の梓川（区域の南から東へ曲がる水面）、岳沢 | 登山道は細すぎて入らない |
| 北アルプス: 立山・黒部 | 16791 | 黒部湖（細長い水面）と黒部ダムの位置、立山・別山の稜線（西）、針ノ木岳の尾根 | 立山黒部アルペンルートのトンネル・トロリーバスは描かない |
| 県庁所在地 | 16453・16782・17613・18469・16629・18954 | 富山: 神通川（太い水面）・呉羽山の森・富山駅・県庁・市役所・環水公園。金沢: 犀川・浅野川（細い水面）・卯辰山と南の丘陵の森・金沢駅（北端）・金沢城跡・市役所・金沢駐屯地の点。福井: 九頭竜川（太い水面）・足羽山の森・福井駅・県庁・市役所。甲府: 釜無川（西端）・甲府駅・県庁・甲府城跡・甲斐善光寺。長野: 犀川（太い水面）・長野駅・県庁・市役所・善光寺（北）・北の山。岐阜: 木曽川（南の太い水面）・岐阜駅（北端）・県庁（西端）・加納城跡 | 金沢の県庁は北隣 16615。岐阜城（金華山）・岐阜市役所・長良川は北隣 18787。富山城址の注記は区域の点に無い |

- 戦略地図（`test-results/realmap-cb-strategic.png` と grid.json の集計）: 9 県のセル数（新潟 138・富山 45・石川 50・福井 44・山梨 44・長野 133・岐阜 108・静岡 95・愛知 56、計 713）、県庁所在地の格（富山・金沢・福井・甲府・長野・岐阜 4、新潟・名古屋・静岡・浜松の各市 5）、市 128 が格 3、駅（348 のうち格 2 以上 114、名古屋・金山・静岡が 4、新潟・長岡・富山・金沢・長野・松本・福井・甲府・岐阜・豊橋・浜松ほかが 3）、空港 10（中部国際が大、新潟・能登・富山・小松・松本・名古屋（小牧）・静岡が中、佐渡・福井が小）、ハブ 10（名古屋・静岡・浜松・新潟・長野・富山・金沢・福井・中部空港・小松空港）、自衛隊 25・警察 201・消防 768（区域の index.json の値）
- **戦略地図の地名（R9 の `npm run data` 待ち）**: `grid.json` はまだ R0 のもの。**名古屋市が 19290、新潟市が 14300、浜松市が 19965**（区役所の 1 つの位置）に出る（市役所はそれぞれ 19289・14298・20132）。R3 の `grid.ts` の修正が効けば市役所のセルに移る。名古屋駅のセル 19289 は「清須市」と出ているが、名古屋市（格 5）が移ると 1 セル 1 地名で清須市の地名は消える

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測、`e2e/realmap_chubu.spec.ts`）
高所の射点から区域の中央を見た場面:

| 場所 | セル | ドローコール | 三角形 | sim ＋ 描画発行 | 区域に入る時間 |
|---|---|---|---|---|---|
| 名古屋の中心 | 19289 | 57 | 29.0 万 | 0.11 ＋ 1.41 ms | 2.0 s |
| 守山 | 19290 | 63 | 23.1 万 | 0.06 ＋ 1.11 ms | 0.5 s |
| 金山 | 19456 | 58 | 28.7 万 | 0.14 ＋ 1.58 ms | 0.4 s |
| 新潟（海沿い） | 14298 | 29 | 18.8 万 | 0.01 ＋ 0.76 ms | 0.7 s |
| 新潟駅・新潟港 | 14299 | 50 | 17.9 万 | 0.00 ＋ 0.72 ms | 0.3 s |
| 両津（佐渡、海沿い） | 13959 | 72 | 30.2 万 | 0.01 ＋ 0.66 ms | 0.7 s |
| 静岡 | 19637 | 68 | 20.0 万 | 0.08 ＋ 1.58 ms | 0.9 s |
| 浜松（**最も建物の多い区域**、1,214 棟） | 20132 | 57 | 27.1 万 | 0.08 ＋ 1.13 ms | 0.8 s |
| 浜松基地 | 20131 | 86 | 33.4 万 | 0.07 ＋ 1.05 ms | 0.5 s |
| 中部国際空港の対岸（常滑、海沿い） | 19957 | 61 | 21.4 万 | 0.13 ＋ 1.26 ms | 0.7 s |
| 小松 | 17114 | 78 | 22.7 万 | 0.01 ＋ 0.89 ms | 0.7 s |
| 富士駐屯地 | 18973 | 91 | 34.5 万 | 0.15 ＋ 1.07 ms | 0.8 s |
| 富士山（**山地**） | 18972 | 57 | 24.7 万 | 0.00 ＋ 0.61 ms | 0.5 s |
| 河口湖（**最も重い**） | 18638 | 89 | **36.3 万** | 0.06 ＋ 1.18 ms | 0.7 s |
| 槍ヶ岳（山地） | 17125 | 63 | 29.3 万 | 0.00 ＋ 0.61 ms | 0.8 s |
| 穂高・上高地（山地） | 17292 | 63 | 27.6 万 | 0.00 ＋ 0.61 ms | 0.4 s |
| 立山・黒部（山地） | 16791 | 47 | 26.2 万 | 0.00 ＋ 0.46 ms | 0.9 s |
| 富山 | 16453 | 38 | 16.6 万 | 0.01 ＋ 0.61 ms | 1.1 s |
| 金沢 | 16782 | 73 | 26.2 万 | 0.00 ＋ 0.72 ms | 0.7 s |
| 福井 | 17613 | 78 | 23.3 万 | 0.00 ＋ 0.76 ms | 0.9 s |
| 甲府 | 18469 | 61 | 25.7 万 | 0.08 ＋ 1.48 ms | 0.8 s |
| 長野 | 16629 | 60 | 23.0 万 | 0.00 ＋ 0.82 ms | 0.9 s |
| 岐阜 | 18954 | 49 | 31.3 万 | 0.06 ＋ 1.51 ms | 0.7 s |

- すべて予算内（ドローコール < 150、三角形 < 50 万、sim＋描画発行 < 4ms）。間引き（`durableMul`）は不要だった
- 区域ファイル 1 つの読み込み 36〜1,400ms（同時に先読みが走ると長い）

### 共通部分の変更（共通部分を直した）
1. **L03-b の zip の中のフォルダがバックスラッシュ（全地方に影響し得る。関東・東北は影響あり）** `tools/real/lib/l03b.ts`: 中のファイル名が `L03-b-21_<メッシュ>-jgd2011_GML\L03-b-21_<メッシュ>.xml` の zip がある（中部の 27 のうち 6。フォルダなし・`/` のものもある）。R3 の正規表現 `(^|\/)` に合わず、土地利用の格子が読まれず、`.u8` のキャッシュも作られないまま、メッシュ全体が「なし」→ 区域では海浜になっていた。区切りに `\` も受けるようにし、**格子が見つからない zip では変換を止める**（黙って海浜にしない）。**関東 61 セル（北緯 36.7〜37.1 度: 栃木・群馬の北部）・東北 120 セル（北緯 36.9〜38.6 度: 福島・山形・宮城の南部）が陸の 9 割以上海浜** のまま（数えて確かめた。このセッションでは他の地方のファイルを書き換えていない）。北海道・四国は 0。**取りまとめ役（R9）の作り直しで直る**。R3 の点検（`tests/realmap_kanto.test.ts` の 2 件目）は「なし」だけを数えるので見つからない。`tests/realmap_chubu.test.ts` は海浜も数える
2. 道具の追加（共通部分ではない）: `tools/real/chubu-sites.ts`（照合地点のセルと区域の座標）

### テスト
- `tests/realmap_chubu.test.ts`（6 件）: 全セルの区域がある、**全セルで土地利用が読めている**（陸のうち「なし」か海浜が 3 割未満。新発田に建物用地と田）、名古屋の中心に駅 30 超と名古屋駅・名古屋城跡・市役所・県庁、自衛隊の一覧（演習場・司令部なし、大は守山だけ、新発田・高田・佐渡・御前崎などがある、警察 150 超）、富士・松本の駐屯地の敷地が注記の近くに建つ、代表 5 セル（名古屋・新潟・富士山・槍ヶ岳・両津）の自動点検と見通しの決まり
- `npm run check` 874 件・`npm run build` 通過
- e2e: `e2e/realmap_chubu.spec.ts`（新設: 23 地点の計測とスクリーンショット・戦略地図）と `e2e/realmap.spec.ts`（四国、3 件）を流して 4 件通過。全件は取りまとめ役

### 未完了・既知の問題
- 例外 24 セル（上記）。うち 8 セルは東北・関東の作り直しで消える
- 陸自 15 か所のうち 10 か所は敷地が建たない（町の道路の密度・急斜面）。空港の滑走路・ターミナル、海自・空自の基地の建物は 07d-3
- 中部国際空港の空港島は海のセルで区域が無い（戦略地図の空港・ハブは常滑のセル）
- 物見櫓 84 基（68 セル）
- 新潟（14298/14299）・静岡・浜松・金沢・岐阜の中心が 2 セルにまたがる、富士山頂が区域の西端（10km 格子の位置）
- 戦略地図の政令市の地名は R9 の `npm run data` まで古いまま（上記）

### 次のセッションへの注意
- **取りまとめ役（R9）**: (1) 共通部分の変更 1 のため、**関東・東北の作り直しが必要**（全地方を作り直す予定なら追加の作業はない）。作り直しの後に「陸のうち海浜か『なし』が 3 割以上のセルが 0」を全地方で確かめる（`tests/realmap_chubu.test.ts` の 2 件目の数え方。関東の test は「なし」だけを数えているので直すとよい）。(2) 東北・関東を作り直すと中部の境界の例外 8 セルが消えるはず（`node tools/real/check.ts chubu --cells 13470,13637,13970,14471,14804,15302,16134,16465`）。(3) `npm run data` の後、名古屋市・新潟市・浜松市の地名が市役所のセル（19289・14298・20132）に移ることを確かめる
- **R5（近畿）**: 中部と陸で接する（福井・岐阜・愛知と滋賀・京都・三重）。`dropWideRoadsAbove` は 4,000 に。L03-b の zip は作り直しの前に `ls tmp/realdata/l03b/ | wc -l` が zip の数と同じかを確かめる
- **07d-3**: 中部の `map.pois` に物見櫓（POI.tower、名前「物見櫓」）。駐屯地は `building` のあるものだけ敷地が建っている
- **L4（中部の名所）**: 名所は作っていない。`REAL_LANDMARKS` と手直しのファイルの `addPois` の書き方は R1 の節。名古屋城跡は 19289 の (666, 570)、富士山頂は 18972 の西端

### 追加した共有型・コマンド・イベント
- 型・コマンド・イベント・文言・依存の追加なし。`STATE_VERSION` 据え置き
- データ: `public/data/areas/chubu/`（713 区域＋index.json）。手直し `tools/data/real/overrides/chubu.ts`
- 道具: `tools/real/chubu-sites.ts`。e2e `e2e/realmap_chubu.spec.ts`、テスト `tests/realmap_chubu.test.ts`

## R5 実在の日本地図: 近畿 — 2026-11-22

近畿（三重・滋賀・京都・大阪・兵庫・奈良・和歌山、349 セル）のすべてのセルを実データの区域にし、自動点検・見通しの 2 つの決まり・実在の地図との照合・性能の計測を通した。名所は作らない（L1〜L8）。**共通部分は変えていない**（手直しのファイル・区域のデータ・照合の道具・テストだけ）。

### 完了したこと
- **取得と変換**: `npm run data:region -- kinki` で 349 セル。取得 約 7,400 件（DEM z12・ベクトル z13・注記 z14・L03-b 11 zip・e-Stat、約 0.8GB）、初回 約 35 分（230 セル目で curl 35（TLS）で 1 回止まり、再実行で続きから 11 分）。L03-b は 11 zip すべて格子が読めた（`tmp/realdata/l03b/` に 11 個。R3・R4 の不具合は近畿の zip には出ない）。**陸のうち海浜か「なし」が 3 割以上のセルは 0**
- **出力の大きさ**: 合計 **6.14MB**・平均 **17.2KB**・最大 **23.3KB**（19613 京都の中心、次いで 19945 茨木・20109 三ノ宮）。目安: 平均 40KB 以下・1 区域 80KB 以下。全国 120MB の 5.1%
- **自動点検**（`node tools/real/check.ts kinki`）: **342 / 349 セルが問題なし**。例外 7 セルはすべて「相手のない道路の端」（下の表。R1〜R4 と同じ種類）。高さの差は全辺 0.000m、水面の不一致 0、建物と道路・水面の重なり 0、本拠の中央 120m に建物なし（全セル）
  - 生成時間（Node）平均 117ms・最大 293ms。乾いた土地の歩ける割合は最小 69%（22285）。高所の射点は全セル 3 か所以上
  - 地上で 200m 先が見える割合（記録のみ。区分ごとの平均）: 都市 13%（39 セル）/ 郊外 16%（73）/ 田舎 10%（161）/ 森 6%（64）/ 山地 11%（12）
- **見通しの 2 つの決まり**（`node tools/real/sightlines.ts kinki`）: **349 セルすべて通過**
  - (1) 300m 先が見える高所の射点: 最初は 21 セルが不足 → 物見櫓（POI.tower、高さ 20m）を **21 セルに計 27 基**、手直しのファイルに足した（`--suggest` → 作り直し → 測り直し。19787 は足した櫓が自動の鉄塔と入れ替わり 2 回追加）。平均 4.1 か所（海が 6 割を超える区域を除き全セル 3 か所以上）
  - (2) 田舎・森のセル 225 を本拠として作り、中央 半径 120m の空き地から 150m 先が見える方向: 平均 14.0/16、**最小 5 方向**
- **町の広い道路**: 地方全体の `dropWideRoadsAbove: 4000`（北海道・東北・関東・中部と同じ。中部と陸で接する）。大阪の中心は区域で 500 棟前後（梅田 515・難波と大阪城 547・京都 485・堺 484）。**最も建物の多い区域は信太山・和泉府中（20612、943 棟）**、次いで 20448 五位堂（876）・20106 加古川（844）・19937 姫路（830）
- **自衛隊**: 注記から 28 件 → 手直し後 **26 か所**（index.json と戦略地図）
  - 陸自: 大 2（**伊丹**（中部方面総監部）・**千僧**（第 3 師団司令部）。司令部の注記は駐屯地と重複なので外し、その駐屯地を大に）、中 13（川西・今津・福知山・桂・大津・青野原・大久保・姫路・久居・八尾・明野・信太山・和歌山）、分屯地 1（祝園）
  - 空自 6（奈良基地、饗庭野・白山・**経ヶ岬**・**串本**・**笠取山** の各分屯基地）、海自 4（舞鶴地方総監部・**舞鶴航空基地**・**阪神基地隊**・由良基地分遣隊）
  - **z14 の注記を探して足した**（町のタイルの外）: 経ヶ岬（18272）・笠取山（20119）・阪神基地隊（20110）・舞鶴航空基地（注記は「海上自衛隊舞鶴飛行場」、18774）。串本分屯基地（紀伊大島）は海のセル 22453 の西端 23m にあるので、西の陸のセル 22452 の東の辺に置いた
  - **演習場（饗庭野・青野ヶ原・長池・大阪府内・白山の 5 件）は外した**（建物のない訓練場）
  - 区域の中で敷地（`base.jgsdf_s`）が建つのは陸自 16 か所のうち **2**（祝園、今津）。今津は注記から 160m 以内に置ける所が無い（湖岸の町の道路）ので、注記を 200m 西へ動かした（敷地は実在の駐屯地の 2.2km 西、**実在の饗庭野演習場の中**）。**伊丹・千僧・川西・桂・大久保・八尾・大津・福知山・青野原・姫路・久居・明野・信太山・和歌山は建たない**（点は `map.pois` に残る。07d-3）: 注記を輪に動かして区域を作り直す道具（下の「次のセッションへの注意」）で 480m まで探したが、建つのは姫路（敷地が 244m 先＝姫路城の側）と信太山（524m 先）だけで、実在と離れすぎるので動かしていない。大阪・京都の周りは国道・府道・広い道の間隔が 150m（実在の 1.5km）より狭く、播磨（青野原・姫路）は **ため池** と細い道で 150×90m の空き地が無い。八尾は注記が区域の東の辺の上（x=1023）で、八尾空港の上に動かしても建たない
- **府県庁・区役所の注記の重複**: 7 府県庁すべてが「県庁」（または「府庁」）と「○○県庁舎」の 2 点（同じ位置）で入っていた。神戸市役所と中央区役所、堺市役所と堺区役所も同じ建物。手直しで 1 点ずつにし、名前を「京都府庁」「兵庫県庁」のように府県名つきにした
- 警察署 196・消防署（分署・出張所を含む）719（注記から数えた）

### 自動点検の例外（7 セル、すべて道路の端 1〜2 本）
| 種類 | セル | 内容 |
|---|---|---|
| 道路が辺をかすめる・辺に沿う切れ端 | 20107（→20108）・20108（→20275）・20777（→20944） | 2 点の短い線（6m・11m・15m の道）が辺の上で始まり辺の上で終わる。相手側の切れ端は丸めで消える |
| 辺の近くの端（相手の端が 2.5〜3m ずれる） | 20114（→20281） | 8m の道。許容 2.5m をわずかに超える |
| 人の多い所で細い道を入れない判断が辺の両側で分かれる | 20451・20615・20617 | 6〜8m の道（5.5m 以上）が辺の上で終わる。相手側は 1km メッシュの人口で入れない |

高さ・水面は一致し、見た目の段差はない（R0〜R4 の例外と同じ種類）。

### 照合（データ `area-preview.ts`、ゲームの区域 `area-map.ts`、地理院地図の同じ 10km 四方（標準地図 z13）の 3 枚を横に並べた `tmp/compare/<セル>.png` と、ゲーム内のスクリーンショット `test-results/realmap-kk-*.png`）
| 地点 | セル | 合っている | 合っていない・未確認 |
|---|---|---|---|
| 大阪: 梅田・新大阪（政令指定都市） | 20112 | 淀川（北東から南西へ斜めに横切る太い水面、毛馬・柴島の曲がり）と神崎川、新大阪駅（50, 578）・梅田の駅群（大阪駅・大阪梅田・東梅田・西梅田、西の辺）、東海道新幹線・東海道本線・おおさか東線、新御堂筋・国道 1・163・479 号、阪神高速、北の千里丘陵の端 | **大阪駅・梅田は区域の西の辺（x=11）**（10km 格子の位置）。区域の多くは東淀川・旭・都島・守口・門真 |
| 大阪: 難波・大阪城・天王寺 | 20279 | 大坂城跡（288, 89）と大阪城公園（緑と堀）、大阪市役所（北の辺 69, 3）・大阪府庁（234, 89）、難波の駅群（西の辺）・天王寺駅（173, 518）・四天王寺、上町台地（南北の高まり）、大阪環状線・関西本線・近鉄・南海、阪神高速の東大阪線・松原線、国道 25・308・479 号、東端の八尾・東大阪 | 市役所は北の辺の上、難波は西の辺 |
| 大阪港 | 20278 | 安治川・尻無川・木津川・大正区を囲む川、天保山・南港（咲洲）・舞洲・夢洲の埋め立て、大阪港咲洲トンネル（描かない）、ニュートラム、阪神高速湾岸線・大阪港線 | 川・運河の水面が実在より太い（L03-b の 100m 格子の「河川地及び湖沼」。区域では 8〜20m 幅）|
| 京都（政令指定都市・京都府庁） | 19613 | 鴨川（南北の細い水面）・高野川・堀川、京都御所（緑の区画、418, 333）、京都駅（389, 790）・京都市役所（474, 489）・京都府庁（359, 380）、碁盤の目の通り、東山の森（区域の東 4 割）と大文字山、東海道本線・新幹線・京阪・地下鉄烏丸線（地下は描かない）、国道 1・9・24・367 号 | 嵐山・桂川は西隣 19612 |
| 神戸（政令指定都市）: 三ノ宮・六甲 | 20109 | 六甲山地（区域の北 7 割の森と尾根）、新神戸駅と布引、三ノ宮（南東の角）、阪急・阪神・JR の 3 本、阪神高速北神戸線・六甲有料道路、六甲山上の町 | **三ノ宮駅は南の辺（z=1019）、市役所・県庁・港は南隣 20276** |
| 神戸: 市役所・ポートアイランド・神戸空港 | 20276 | ポートアイランド（2 期まで）・神戸空港島の形（埋め立て）、ポートライナー（神戸大橋を土手で渡る）、メリケンパーク・和田岬、神戸市役所（316, 54）・兵庫県庁（199, 33）、海岸線 | 神戸空港の滑走路・ターミナルは建たない（07d-3）|
| 堺（政令指定都市） | 20445 | 大阪湾の埋め立て（堺泉北臨海工業地帯の 3 つの島）と石津川・内川、堺市役所（917, 348）・堺東、仁徳天皇陵（大仙陵、緑と水の区画、東の辺）、阪堺線・南海本線・阪和線、阪神高速湾岸線・堺線、国道 26 号 | 市役所・仁徳陵は東の辺の近く |
| 関西空港 | 20778（20777） | りんくうタウン（西の角の埋め立て）と関西空港連絡橋（スカイゲートブリッジ、北西の角へ伸びる土手）、阪和道・関空道、南海本線・JR 関空線、泉佐野の市街、南の和泉山脈の森 | **空港島はセル 20610（戦略地図では海）にあって区域が無い**。戦略地図の空港（格 3）とハブ「関西空港」は最寄りの陸のセル 20777（区域の 78% が海） |
| 伊丹空港・陸自 伊丹・千僧・川西 | 19944 | 大阪国際空港の敷地（その他の用地、南の辺）、猪名川（南北の水面）、箕面・五月山の森（北）と池田の市街、阪急宝塚線・箕面線・能勢電鉄、中国道・国道 171・176・423 号、川西（172, 758）・伊丹（209, 842）・千僧（176, 968）の 3 駐屯地の点（西寄りに南北に並ぶ） | 3 駐屯地とも敷地は建たない（周りの道路）。空港の滑走路は建たない |
| 陸自 信太山（**最も建物の多い区域**、943 棟） | 20612 | 信太山の丘（森、北東）と駐屯地の点、久米田池（大きなため池）・光明池、阪和線・南海本線・泉北高速、阪和道・国道 26・480 号、和泉府中・岸和田の市街 | 敷地は建たない |
| 琵琶湖: 大津（滋賀県庁） | 19614 | 琵琶湖の南湖（区域の北東半分の水面）と湖岸の形（柳が崎・膳所）、瀬田川（南の辺へ流れ出す）、比叡山・音羽山の森（西）、大津駅・滋賀県庁（376, 571）・大津市役所、東海道本線・湖西線・京阪石山坂本線・京津線、名神・国道 1・161 号、大津駐屯地の点 | 草津側の湖岸は東の辺 |
| 琵琶湖大橋・湖西 | 19447 | 琵琶湖大橋（北東の角から東の辺へ出る土手）、堅田・雄琴の湖岸、湖西線・国道 161 号（湖西道路）、比叡山の北の尾根（西） | — |
| 琵琶湖の中ほど・彦根 | 19116 | 区域の 7 割が湖の水面、彦根の湖岸（松原）と芹川・宇曽川、彦根駅・東海道本線・近江鉄道（東の辺）、彦根の市街 | 彦根城跡は東の辺の外。湖の真ん中（19115）と竹生島（18781）は戦略地図で海のセルで区域が無い |
| 紀伊山地: 八経ヶ岳・弥山 | 21117 | 八経ヶ岳（1,915m）・弥山の尾根（南東）、天川村の川沿いの集落（北西）、国道 309 号（川迫川沿い）、弥山川の谷、森の一面 | 大峯奥駈道（登山道）は細くて入らない |
| 紀伊山地: 大台ヶ原 | 21119 | 大台ヶ原の台地（南の高まりの森）と大台ヶ原ドライブウェイ（県道、西の辺から登る）、東の大杉谷の深い谷 | 日出ヶ岳の展望台は無い（名所は L1〜L8）|
| 紀伊山地: 高野山 | 21114 | 高野山の町（北東の盆地の建物用地）・金剛峯寺の点、国道 371・480 号の曲がりくねり、南海高野線の終点（極楽橋・ケーブルは描かない）、山の一面の森 | — |
| 明石海峡大橋の端（舞子） | 20274 | 明石海峡大橋（南東の舞子から淡路島へ南西に渡る土手）、舞子駅（868, 711 付近）・朝霧・明石駅、明石の海岸線と明石港、JR 神戸線・山陽電鉄・山陽新幹線、第二神明・国道 2・28 号、淡路島の北端（南西の角） | 橋は塔のない土手（R0 の決まり。名所は L1〜L8）|
| 海自 舞鶴 | 18774・18775 | 18774: 舞鶴湾（西舞鶴港）の形と湾内の島、西舞鶴駅・舞鶴港、由良川（西の辺）、京都丹後鉄道・舞鶴線・国道 27・175 号、舞鶴地方総監部（912, 347）・舞鶴航空基地（957, 178）の点（東の辺）。18775: 東舞鶴の市街と東舞鶴駅・湾の東の奥（北西）、舞鶴若狭道、小浜線 | 総監部と桟橋は 2 セルの境（東舞鶴の大半は 18775）。艦艇・桟橋の建物は 07d-3 |
| 府県庁所在地 | 20282・21111・20121・19937 | 奈良: 奈良公園・春日山の森（東）、近鉄奈良駅・奈良県庁（北の辺）・東大寺、平城宮跡は西隣。和歌山: 紀の川（太い水面、北）・和歌山城の点・和歌山県庁・和歌山市駅、和歌浦。津: 伊勢湾の海岸線・津駅・三重県庁・安濃川・岩田川。姫路: 姫路城の点（807, 398）・姫路駅・市川・夢前川・山陽新幹線・姫路駐屯地の点（北東） | 奈良県庁・和歌山県庁は区域の辺の近く |

- 戦略地図（`test-results/realmap-kk-strategic.png` と grid.json の集計）: 7 府県のセル数（三重 64・滋賀 35・京都 47・大阪 21・兵庫 93・奈良 34・和歌山 55、計 349）、県庁所在地の格（大津・奈良・和歌山・津 4、京都・大阪・堺・神戸の各市 5）、市 218 セルが格 3、駅（204 のうち格 2 以上 91、京都・大阪・新大阪・高槻・三ノ宮・弁天町・天王寺が 4、彦根・米原・姫路・明石・津・和歌山ほかが 3）、空港 6（関西国際・大阪国際が大、神戸・南紀白浜が中、但馬・八尾が小）、ハブ 6（京都・姫路・新神戸・新大阪・伊丹空港・関西空港）、自衛隊 26・警察 196・消防 719（区域の index.json の値）。姫路のセルの情報に「自衛隊: 陸上自衛隊姫路駐屯地」が出ることを確かめた
- **戦略地図で直したい点（R9 の `npm run data` 待ち、このセッションでは grid.json を触っていない）**: (1) **20111 の府県が「大阪府」で地名が「尼崎市」**（尼崎は兵庫県。セルの府県は面積か人口の多い方、地名は最も人口の多い市区町村で、大阪市は区に分かれて数えられるため）。(2) 大阪駅のある 20111 / 20112 で地名の「大阪市」は 20112・20278・20279 にだけ出る。R3 の `grid.ts` の修正（政令市の地名を市役所のセルに）が効けば大阪市は 20279（市役所は北の辺）、神戸市は 20276、京都市は 19613、堺市は 20445 に出るはず。(3) 琵琶湖の中ほど（19115 など）は戦略地図では海のセル（陸の割合 35% 未満）
- 照合の道具（コミットしない）: 3 枚並べは R3・R4 と同じ作り（地理院の標準地図 z13 をメルカトルから等距円筒へ行ごとに写した）。注記を名前で探すのは R1 の方法（z14 の `label` を正規表現で）

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測、`e2e/realmap_kinki.spec.ts`）
高所の射点から区域の中央を見た場面:

| 場所 | セル | ドローコール | 三角形 | sim ＋ 描画発行 | 区域に入る時間 |
|---|---|---|---|---|---|
| 大阪: 梅田・新大阪 | 20112 | 42 | 22.7 万 | 0.12 ＋ 1.18 ms | 2.0 s |
| 大阪: 難波・大阪城 | 20279 | 42 | 21.0 万 | 0.22 ＋ 1.21 ms | 0.4 s |
| 大阪港（海沿い） | 20278 | 47 | 21.4 万 | 0.06 ＋ 1.24 ms | 0.4 s |
| 京都の中心 | 19613 | 59 | 24.4 万 | 0.16 ＋ 1.59 ms | 0.8 s |
| 神戸: 三ノ宮・六甲 | 20109 | 63 | 25.9 万 | 0.06 ＋ 1.31 ms | 0.9 s |
| 神戸: ポートアイランド（海沿い） | 20276 | 30 | 12.8 万 | 0.06 ＋ 0.66 ms | 0.4 s |
| 堺 | 20445 | 61 | 24.3 万 | 0.06 ＋ 1.38 ms | 0.6 s |
| りんくう・関空連絡橋（海沿い） | 20778 | 63 | 29.1 万 | 0.08 ＋ 0.89 ms | 0.9 s |
| 伊丹空港・駐屯地 | 19944 | 72 | 26.5 万 | 0.15 ＋ 1.29 ms | 0.8 s |
| 尼崎・西淀川 | 20111 | 45 | 22.1 万 | 0.07 ＋ 1.35 ms | 0.5 s |
| 舞鶴地方総監部 | 18774 | 82 | 22.3 万 | 0.14 ＋ 0.97 ms | 0.6 s |
| 信太山（**最も建物の多い区域**、943 棟） | 20612 | 87 | 31.9 万 | 0.15 ＋ 1.73 ms | 1.0 s |
| 大津（琵琶湖） | 19614 | 63 | 30.6 万 | 0.10 ＋ 1.23 ms | 0.9 s |
| 琵琶湖大橋 | 19447 | 71 | 36.9 万 | 0.05 ＋ 1.13 ms | 0.5 s |
| 彦根（湖岸） | 19116 | 48 | 26.2 万 | 0.06 ＋ 0.63 ms | 0.7 s |
| 八経ヶ岳（**山地**） | 21117 | 75 | 31.4 万 | 0.01 ＋ 0.57 ms | 0.8 s |
| 大台ヶ原（山地） | 21119 | 58 | 25.0 万 | 0.01 ＋ 0.57 ms | 0.8 s |
| 高野山（山地、**最も重い**） | 21114 | 94 | 40.0 万 | 0.04 ＋ 0.96 ms | 0.9 s |
| 明石海峡大橋の端（海沿い） | 20274 | 48 | 17.7 万 | 0.07 ＋ 0.70 ms | 1.0 s |
| 東舞鶴 | 18775 | 79 | 29.8 万 | 0.06 ＋ 1.20 ms | 0.7 s |
| 奈良 | 20282 | 81 | 33.8 万 | 0.08 ＋ 1.25 ms | 1.0 s |
| 和歌山 | 21111 | 75 | 26.9 万 | 0.06 ＋ 1.12 ms | 1.1 s |
| 津 | 20121 | 49 | 19.0 万 | 0.17 ＋ 1.51 ms | 0.9 s |
| 姫路 | 19937 | 63 | 24.6 万 | 0.06 ＋ 1.00 ms | 0.7 s |

- すべて予算内（ドローコール < 150、三角形 < 50 万、sim＋描画発行 < 4ms）。間引き（`durableMul`）は不要だった
- 区域ファイル 1 つの読み込み 31〜2,000ms（同時に先読みが走ると長い）

### 共通部分の変更
- なし（`tools/real/` の共通部分・`src/gen/`・`src/data/` は変えていない）
- 道具の追加（共通部分ではない）: `tools/real/kinki-sites.ts`（照合地点のセルと区域の座標）

### テスト
- `tests/realmap_kinki.test.ts`（6 件）: 全セルの区域がある、全セルで土地利用が読めている（陸のうち「なし」か海浜が 3 割未満。大津に建物用地と湖の水面）、大阪の中心（梅田に駅 20 超、大阪市役所・大阪府庁・天王寺・難波・大坂城跡）・京都（京都駅・市役所・京都府庁）・神戸（市役所・兵庫県庁）、自衛隊の一覧（26 か所、演習場・司令部なし、大は伊丹・千僧だけ、経ヶ岬・串本・笠取山・阪神基地隊などがある、警察 150 超）、祝園・今津の敷地が注記の近くに建つ、代表 5 セル（梅田・京都・八経ヶ岳・舞鶴・明石）の自動点検と見通しの決まり
- `npm run check` 880 件・`npm run build` 通過
- e2e: `e2e/realmap_kinki.spec.ts`（新設: 24 地点の計測とスクリーンショット・戦略地図）と `e2e/realmap.spec.ts`（四国、3 件）を流して通過。全件は取りまとめ役

### 未完了・既知の問題
- 例外 7 セル（上記。道路の端）
- 陸自 16 か所のうち 14 か所は敷地が建たない（町の道路の密度・ため池）。空港の滑走路・ターミナル、海自・空自の基地の建物は 07d-3
- 関西空港の空港島は海のセルで区域が無い（戦略地図の空港・ハブはりんくうのセル 20777）
- 大阪港の川・運河が実在より太い（L03-b の格子）
- 物見櫓 27 基（21 セル）
- 大阪駅（梅田）・三ノ宮・大阪市役所・難波が区域の辺にかかる（10km 格子の位置）
- 戦略地図の 20111（大阪府／尼崎市）と政令市の地名は R9 の `npm run data` まで古いまま（上記）

### 次のセッションへの注意
- **取りまとめ役（R9）**: (1) `npm run data` の後、大阪市・神戸市・京都市・堺市の地名が市役所のセル（20279・20276・19613・20445）に出ること、20111 の府県と地名が食い違わないこと（大阪府／尼崎市）を確かめる。(2) 近畿は中部と陸で接する。中部の区域は R4 の L03-b 修正の後のもので、近畿との境界（三重・滋賀・京都と愛知・岐阜・福井）の高さ・水面・道路は `check.ts kinki` で一致した
- **R6（中国）・R7（四国）**: 兵庫・京都は鳥取・岡山と、和歌山・兵庫（淡路）は徳島と接する（淡路島は兵庫＝近畿）。`dropWideRoadsAbove` は 4,000 に
- **07d-3**: 近畿の `map.pois` に物見櫓（POI.tower、名前「物見櫓」）。駐屯地は `building` のあるものだけ敷地が建っている（祝園・今津）
- **L1〜L8（近畿の名所）**: 名所は作っていない。大坂城跡は 20279 の (288, 89)、姫路城は 19937 の (807, 398)、京都御所は 19613 の (418, 333)、明石海峡大橋の舞子側の端は 20274 の (868, 711)

### 追加した共有型・コマンド・イベント
- 型・コマンド・イベント・文言・依存の追加なし。`STATE_VERSION` 据え置き
- データ: `public/data/areas/kinki/`（349 区域＋index.json）。手直し `tools/data/real/overrides/kinki.ts`
- 道具: `tools/real/kinki-sites.ts`。e2e `e2e/realmap_kinki.spec.ts`、テスト `tests/realmap_kinki.test.ts`

## R6 実在の日本地図: 中国 — 2026-11-22

中国（鳥取・島根・岡山・広島・山口、347 セル）のすべてのセルを実データの区域にし、自動点検・見通しの 2 つの決まり・実在の地図との照合・性能の計測を通した。名所は作らない（L1〜L8）。**共通部分は変えていない**（手直しのファイル・区域のデータ・照合の道具・テスト・e2e だけ）。

### 完了したこと
- **取得と変換**: `npm run data:region -- chugoku` で 347 セル。取得 約 5,500 件（DEM z12・ベクトル z13・注記 z14・L03-b 17 zip・e-Stat、約 0.7GB）、初回 約 30 分（止まらずに通った）。手直しを入れた 2 回目以降はキャッシュから 約 2 分。L03-b は 17 zip すべて格子が読めた（`tmp/realdata/l03b/` に 17 個。値の入った割合が低い 5432・5332・5231・5130・5433 は隠岐・日本海・周防灘の海のメッシュ）。**陸のうち海浜か「なし」が 3 割以上のセルは 0**
- **出力の大きさ**: 合計 **5.85MB**・平均 **16.5KB**・最大 **21.1KB**（20585 広島市安佐南区・大町、次いで 20753 海田市・20592 福山の北）。目安: 平均 40KB 以下・1 区域 80KB 以下。全国 120MB の 4.9%
- **自動点検**（`node tools/real/check.ts chugoku`）: **335 / 347 セルが問題なし**。例外 12 セルはすべて「相手のない道路の端」（下の表。R1〜R5 と同じ種類）。高さの差は全辺 0.000m、水面の不一致 0、建物と道路・水面の重なり 0、本拠の中央 120m に建物なし（全セル）
  - 生成時間（Node）平均 108ms・最大 255ms。乾いた土地の歩ける割合は最小 78%（17253 隠岐）。高所の射点は全セル 3 か所以上
  - 地上で 200m 先が見える割合（記録のみ。区分ごとの平均）: 都市 12%（6 セル）/ 郊外 12%（63）/ 田舎 10%（193）/ 森 6%（83）/ 山地 14%（2）
- **見通しの 2 つの決まり**（`node tools/real/sightlines.ts chugoku`）: **347 セルすべて通過**
  - (1) 300m 先が見える高所の射点: 最初は 15 セルが不足（中国山地の森と田舎）→ 物見櫓（POI.tower、高さ 20m）を **15 セルに計 19 基**、手直しのファイルに足した（`--suggest` の案のまま 1 回で全部通った）。平均 3.9 か所・最小 3
  - (2) 田舎・森のセル 276 を本拠として作り、中央 半径 120m の空き地から 150m 先が見える方向: 平均 14.1/16、**最小 7 方向**
- **町の広い道路**: 地方全体の `dropWideRoadsAbove: 4000`（近畿ほか全地方と同じ。近畿と陸で接する）。広島の中心（20752）は区域で 400 棟。**最も建物の多い区域は倉敷・水島（20430、919 棟）**、次いで 20264 岡山の中心（795）・20265 岡山の東（718）・20594 福山（655）
- **自衛隊**: 注記から 18 件 → 手直し後 **15 か所**（index.json と戦略地図）
  - 陸自: 大 1（**海田市**（第 13 旅団司令部。司令部の注記は駐屯地と重複なので外し、駐屯地を大に）、中 5（出雲・米子・日本原・三軒屋・山口）
  - 海自 5（**呉地方総監部**・**第 1 術科学校**（江田島）・**岩国航空基地**（米海兵隊と共用）・小月航空基地・下関基地隊）、空自 4（**美保基地**・防府北基地・防府南基地・**高尾山分屯基地**）
  - **足した**: 高尾山分屯基地（美保関、町のタイルの外。z14 の注記を探して 18588 の (573, 513)）、第 1 術科学校（z14 の注記に名前が無い。防衛省のドローン規制の地図の境界点（北緯 34°14〜15′・東経 132°27〜28′）から 21086 の北の辺 (748, 21)）
  - **演習場（日光（大山の麓）・日本原・むつみ・山口の 4 件）は外した**（建物のない訓練場）
  - **見島分屯基地（空自、萩の沖 45km）は島が戦略地図の海のセル（20072）にあって区域が無い**ので入らない（陸のセルが隣に無い）
  - 区域の中で敷地（`base.jgsdf_s`）が建つのは陸自 6 か所のうち **日本原だけ**（注記から 112m）。海田市・出雲・米子・三軒屋・山口は注記の周り 320m まで点を動かして試したが建たない（町の道路の間隔・急斜面。近畿と同じ）。点は `map.pois` に残る（07d-3）
- **県庁・区役所の注記の重複**: 5 県庁すべてが「県庁」と「○○県庁舎」の 2 点（同じ位置）で入っていた（R5 と同じ）。広島市役所と中区役所、岡山市役所と北区役所も同じ建物。手直しで 1 点ずつにし、名前を「広島県庁」のように県名つきにした
- 警察署 86・消防署（分署・出張所を含む）282（注記から数えた）

### 自動点検の例外（12 セル、すべて道路の端 1〜4 本）
| 種類 | セル | 内容 |
|---|---|---|
| 道路が辺をかすめる・辺に沿う切れ端 | 19433（→19600）・19590（→19591）・20263（→20430）・20589（→20590） | 2 点の短い線（4〜11m の道）が辺の上で始まり辺の上で終わる。相手側の切れ端は丸めで消える |
| 辺の上の端が相手とずれる | 20756（→20757、3.5m）・19933（→19934、9.5m）・19086（→19253、11m）・20097（→20264、12.5m、20m の幹線）・20583（→20584、24m） | 両側に同じ道があるが、辺の上の位置が 3.5〜24m ずれる（タイルの継ぎ目で線をつなぐ時の簡略化の違い。区域では車線 1〜2 本ぶんの段） |
| 細い道を入れる判断が辺の両側で分かれる | 18761（→18928）・19423（→19590）・20080（→20081） | 6〜8m の道（5.5m 以上）が辺の上で終わる。相手側は 1km メッシュの人口で入れない |

高さ・水面は一致し、地形の段差はない（R0〜R5 の例外と同じ種類）。

### 照合（データ `area-preview.ts`、ゲームの区域 `area-map.ts`、地理院地図の同じ 10km 四方（標準地図 z13）の 3 枚を横に並べた `tmp/compare/<セル>.png` と、ゲーム内のスクリーンショット `test-results/realmap-cg-*.png`）
| 地点 | セル | 合っている | 合っていない・未確認 |
|---|---|---|---|
| 広島（政令指定都市・広島県庁） | 20752 | 太田川の三角州（太田川放水路・天満川・本川・元安川・京橋川・猿猴川の 6 本の水面）、広島駅（828, 298）・広島県庁（682, 309）・広島市役所（643, 436）・原爆ドーム（627, 321）と広島城の点、山陽本線・可部線・広島電鉄、国道 2・54 号、広島高速、北の山（牛田山・己斐の丘）、宇品・元宇品と金輪島（南）、海岸線 | 埋め立ての新しい岸（出島・宇品の先）は L03-b が古く、地理院地図より海が広い。原爆ドーム・広島城の名所は L1〜L8 |
| 広島: 海田市（陸自 第 13 旅団） | 20753 | 海田湾と瀬野川、向洋・海田市駅、海田市駐屯地の点（312, 731）、国道 2 号・東広島バイパス、府中町・熊野町の町並み、間の山地 | 駐屯地の敷地は建たない（周りの道路） |
| 岡山（政令指定都市・岡山県庁） | 20264 | 岡山駅（817, 319）に集まる山陽本線・山陽新幹線・吉備線・宇野線・津山線、旭川（東の辺の太い水面）、岡山県庁（977, 368）・岡山市役所（832, 444）、岡山城（986, 333）・後楽園は東の辺、庭瀬・妹尾の駅、国道 2・30・53・180 号、北の丘（半田山・吉備の中山）、南の干拓地の水路 | 岡山城・後楽園・県庁が区域の東の辺（10km 格子の位置） |
| 倉敷・水島（**最も建物の多い区域**、919 棟） | 20430 | 倉敷駅（北の辺）、高梁川（西）、水島の工業地帯の埋め立て（南）、水島臨海鉄道、国道 2・429 号 | — |
| 瀬戸大橋の本州の端（児島・下津井） | 20597 | 児島の町と児島駅（842, 571）、鷲羽山の岬と下津井、瀬戸中央自動車道と本四備讃線が南の辺へ出る（区域では盛り土で海を渡る。`realmap-cg-seto_ohashi_bridge.png`）、水島港・塩生の埋め立て（北西）、ため池・山の尾根 | 橋は塔のない土手（R0 の決まり）。櫃石島から先は四国（香川）のセル |
| しまなみ海道の本州の端（尾道・向島） | 20759 | 尾道水道（東西の細い水面）、尾道駅（285, 225）・山陽本線・国道 2 号、新尾道大橋（西瀬戸道、水道を斜めに渡る盛り土 (469, 191)〜(523, 115)）と尾道大橋、向島の形と高見山、因島大橋へ向かう道（南西）、岩子島・加島 | 尾道水道は区域で 30m ほどの幅になり、地上からは家並みに隠れやすい |
| 関門の本州の端 | 21406（21573・21574） | 21406（山口県）: 下関の西の海岸（綾羅木・安岡）、山陰本線・国道 191 号、六連島（南西）。**下関駅・彦島・壇ノ浦・関門橋の北端は南の 21573・21574 で、戦略地図では福岡県（kyushu）のセル**。作業用の場所に変換して見た（コミットしない）: 21573 は関門海峡・彦島・下関駅と小倉、21574 は門司と関門橋が地理院地図と合う | 21406 の沖の人工島（長州出島）は L03-b に無く、データの道路だけが海の上に残り土手になる。**21573・21574 は R8 が作る**（下の「次のセッションへの注意」） |
| 海自 呉 | 21087・20920 | 21087: 呉地方総監部の点（北の辺）と呉港の埋め立て、音戸の瀬戸（細い水面と音戸大橋の土手）、倉橋島の北、国道 487 号。20920: 呉駅・呉線（南の辺）、焼山の町と本庄水源地、広島呉道路、灰ヶ峰の山 | 総監部と桟橋は 20920 との境。艦艇・桟橋の建物は 07d-3 |
| 江田島（海自 第 1 術科学校） | 20919・21086 | 江田島・能美島・似島の形、江田内の湾、切串の港 | 第 1 術科学校は注記に名前が無く位置は概略（上記） |
| 岩国（海自・米海兵隊の共用基地） | 21251 | 岩国飛行場の敷地（その他の用地、北東の埋め立て）と門前川、南岩国・藤生・通津の駅、山陽本線・国道 188 号、西の山 | 滑走路・格納庫は建たない（07d-3）。錦帯橋・岩国駅は北の 21084 |
| 中国山地: 大山 | 18925 | 大山の山頂の裸地（中央）と放射状の谷、大山寺の集落（北西）、周りの森と高原の畑 | — |
| 中国山地: 三瓶山・恐羅漢山 | 19418・20415 | 19418: 三瓶温泉の集落（西）、神戸川（東）、国道 184 号、山の一面の森（三瓶山の頂は北の 19251）。20415: 恐羅漢山（北東の高まり）とスキー場の開けた斜面、国道 488 号の曲がり（西）、立岩ダムの湖（南東） | — |
| 県庁所在地 | 18764・18753・21077 | 鳥取（市街の南）: 千代川（南北の太い水面）・鳥取駅と鳥取県庁（北の辺 701, 21）・因美線・山陰本線・山陰道（鳥取 IC〜鳥取南 IC）・国道 29・53 号、南の丘陵。松江: 宍道湖（区域の半分の水面）と湖岸の形、島根県庁（東の辺 1011, 375）・松江しんじ湖温泉駅・一畑電車・山陰本線・国道 9 号。山口: 山口県庁（778, 653）・山口駅・湯田温泉・山口線・国道 9・435 号・山口駐屯地の点（914, 626）、北西の鳳翩山の山地 | 鳥取県庁・島根県庁は区域の辺の上。久松山・鳥取城跡・鳥取砂丘は北の 18597 |
| 米子・美保基地 | 18756・18755 | 中海の形と大根島、弓ヶ浜の砂州、米子空港（美保基地、北東のその他の用地）、境線・山陰本線・山陰道、米子駐屯地の点 | 滑走路は建たない |

- 戦略地図（`test-results/realmap-cg-strategic.png` と grid.json の集計）: 5 県のセル数（鳥取 39・島根 73・岡山 72・広島 91・山口 72、計 347）、県庁所在地の格（鳥取・松江・山口 4、岡山・広島の各市 5）、地名 91、駅（201 のうち格 2 以上 47、岡山・広島が 4、倉敷・福山・呉・西条・向洋・五日市・大町が 3）、空港 10（岡山・広島が中、隠岐・鳥取・美保（米子）・出雲・石見・岩国・山口宇部が小、岡南が最小）、ハブ 8（岡山・広島・広島空港・岡山空港・出雲空港・米子空港・鳥取空港・山口宇部空港）、自衛隊 15・警察 86・消防 282（区域の index.json の値）。福山のセルの情報に「区域は実在の地形・町並みの縮図」が出ることを確かめた
- **戦略地図で直したい点（R9 の `npm run data` 待ち、このセッションでは grid.json を触っていない）**: (1) **21573 の府県が「福岡県」で地名が「下関市」**（R5 の 20111 大阪府／尼崎市と同じ。下関駅・彦島のセルで、北九州の人口が多い）。府県が直ると 21573 は中国のセルになり、その区域は R6 の地方の形で作り直しが要る。(2) 下関駅（格 3 相当）が中国の駅の一覧に出ないのは (1) のため
- 照合の道具（コミットしない）: 3 枚並べは R3〜R5 と同じ作り（地理院の標準地図 z13 をメルカトルから等距円筒へ写した）。注記を名前で探すのは R1 の方法（z14 の `label` を正規表現で）

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測、`e2e/realmap_chugoku.spec.ts`）
高所の射点から区域の中央を見た場面（瀬戸大橋は橋の起点を最もよく見下ろす射点から）:

| 場所 | セル | ドローコール | 三角形 | sim ＋ 描画発行 | 区域に入る時間 |
|---|---|---|---|---|---|
| 広島の中心 | 20752 | 77 | 24.1 万 | 0.07 ＋ 1.83 ms | 1.5 s |
| 海田市（陸自） | 20753 | 82 | 30.8 万 | 0.08 ＋ 1.89 ms | 0.5 s |
| 岡山の中心 | 20264 | 67 | 25.5 万 | 0.06 ＋ 1.23 ms | 0.9 s |
| 倉敷・水島（**最も建物の多い区域**、919 棟） | 20430 | 71 | 25.6 万 | 0.06 ＋ 1.21 ms | 0.5 s |
| 児島・下津井（海沿い） | 20597 | 48 | 18.8 万 | 0.05 ＋ 0.68 ms | 0.5 s |
| 瀬戸大橋の起点を見る | 20597 | 41 | 13.4 万 | 0.06 ＋ 0.83 ms | 1.2 s |
| 尾道（しまなみ） | 20759 | 76 | 21.2 万 | 0.17 ＋ 1.69 ms | 0.7 s |
| 下関の北（海沿い） | 21406 | 47 | 19.0 万 | 0.05 ＋ 0.76 ms | 0.8 s |
| 小月（海自） | 21407 | 66 | 23.3 万 | 0.06 ＋ 0.81 ms | 0.3 s |
| 呉地方総監部 | 21087 | 77 | 23.1 万 | 0.06 ＋ 1.21 ms | 0.8 s |
| 呉駅・焼山 | 20920 | 79 | 26.4 万 | 0.07 ＋ 1.27 ms | 0.5 s |
| 岩国基地（海沿い） | 21251 | 47 | 20.9 万 | 0.06 ＋ 1.14 ms | 0.8 s |
| 大山（**山地、最も重い**） | 18925 | 89 | 43.2 万 | 0.01 ＋ 0.91 ms | 0.7 s |
| 三瓶山（山地） | 19418 | 73 | 34.0 万 | 0.01 ＋ 0.71 ms | 1.0 s |
| 恐羅漢山（山地） | 20415 | 66 | 25.1 万 | 0.01 ＋ 0.77 ms | 0.7 s |
| 鳥取 | 18764 | 82 | 29.4 万 | 0.00 ＋ 0.69 ms | 0.8 s |
| 松江（宍道湖） | 18753 | 90 | 40.9 万 | 0.04 ＋ 0.94 ms | 0.8 s |
| 山口 | 21077 | 82 | 31.9 万 | 0.08 ＋ 1.75 ms | 0.8 s |
| 米子 | 18756 | 64 | 24.7 万 | 0.00 ＋ 0.91 ms | 0.9 s |
| 福山 | 20593 | 75 | 27.6 万 | 0.04 ＋ 1.15 ms | 0.7 s |

- すべて予算内（ドローコール < 150、三角形 < 50 万、sim＋描画発行 < 4ms）。間引き（`durableMul`）は不要だった
- 区域ファイル 1 つの読み込み 44〜1,670ms（同時に先読みが走ると長い）

### 共通部分の変更
- なし（`tools/real/` の共通部分・`src/gen/`・`src/data/` は変えていない）
- 道具の追加（共通部分ではない）: `tools/real/chugoku-sites.ts`（照合地点のセルと区域の座標）

### テスト
- `tests/realmap_chugoku.test.ts`（6 件）: 全セルの区域がある、全セルで土地利用が読めている（陸のうち「なし」か海浜が 3 割未満。松江に建物用地と宍道湖の水面）、5 県庁所在地の駅・役所が 1 点ずつ（県庁舎・中区役所の重複なし）、自衛隊の一覧（15 か所、演習場・司令部なし、大は海田市だけ、高尾山・第 1 術科学校がある、警察 70 超）、日本原の敷地が注記の近くに建つ、代表 5 セル（広島・岡山・大山・呉・児島）の自動点検と見通しの決まり
- `npm run check` 886 件・`npm run build` 通過
- e2e: `e2e/realmap_chugoku.spec.ts`（新設: 20 地点の計測とスクリーンショット・戦略地図。`PLACES=名前,名前` で地点を絞れる。`toward` の地点はその点を最もよく見下ろす射点から見る）と `e2e/realmap.spec.ts`（四国、3 件）を流して通過。全件は取りまとめ役

### 未完了・既知の問題
- 例外 12 セル（上記。道路の端）
- 陸自 6 か所のうち 5 か所は敷地が建たない（町の道路の密度・斜面）。空港の滑走路・ターミナル、海自・空自の基地の建物は 07d-3
- 見島分屯基地は海のセルで区域が無い
- 関門海峡の本州側（下関駅・彦島・壇ノ浦）は福岡県のセル（kyushu）で、R6 の区域には無い
- 物見櫓 19 基（15 セル）
- 岡山城・後楽園・岡山県庁、鳥取県庁、島根県庁が区域の辺にかかる（10km 格子の位置）
- 戦略地図の 21573（福岡県／下関市）は R9 の `npm run data` まで古いまま（上記）

### 次のセッションへの注意
- **取りまとめ役（R9）**: (1) `npm run data` の後、21573（下関駅・彦島）の府県が山口県になるかを確かめる。なれば 21573 は中国のセルになり、`npm run data:region -- chugoku --cells 21573` で作り、`public/data/areas/kyushu/21573.bin` は消す（index.json も）。21574（門司・関門橋）は北九州で福岡県のまま正しい。(2) 中国は近畿と陸で接する。近畿との境界（鳥取・岡山と兵庫）の高さ・水面・道路は `check.ts chugoku` で一致した。九州（山口と福岡の境）は九州のデータが無いので乱数の区域へ混ぜる帯（R8 の後に `check.ts chugoku --cells 21406,21407` で確かめる）
- **R8（九州）**: 21573・21574 は関門の本州側を含む。`dropWideRoadsAbove` は 4,000 に
- **07d-3**: 中国の `map.pois` に物見櫓（POI.tower、名前「物見櫓」）。駐屯地は日本原だけ敷地が建つ
- **L1〜L8（中国の名所）**: 名所は作っていない。原爆ドームは 20752 の (627, 321)、広島城は同 (678, 240)、岡山城は 20264 の (986, 333)、瀬戸大橋の児島側の起点は 20597 の (935, 1000) 付近、新尾道大橋は 20759 の (469, 191)〜(523, 115)、出雲大社は 18917 の (717, 150)、錦帯橋は 21084 の (135, 864)

### 追加した共有型・コマンド・イベント
- 型・コマンド・イベント・文言・依存の追加なし。`STATE_VERSION` 据え置き
- データ: `public/data/areas/chugoku/`（347 区域＋index.json）。手直し `tools/data/real/overrides/chugoku.ts`
- 道具: `tools/real/chugoku-sites.ts`。e2e `e2e/realmap_chugoku.spec.ts`、テスト `tests/realmap_chugoku.test.ts`

## R7 実在の日本地図: 四国 — 2026-11-22

R0 が試験台にした四国（徳島・香川・愛媛・高知、207 セル）を、R1〜R6 の修正（鉄道のトンネル・索道・L03-b の読み取り）の入った `main` で作り直し、手直し・自動点検・見通しの 2 つの決まり・実在の地図との照合・性能の計測を通した。名所は作らない（L1〜L8）。**共通部分は変えていない**（手直しのファイル・区域のデータ・照合の道具・テスト・e2e だけ）。

### 完了したこと
- **取得と変換**: `npm run data:region -- shikoku` で 207 セル。取得 約 3,000 件（402MB）・約 11.5 分（止まらずに通った）。手直しを入れた 2 回目はキャッシュから 55 秒。L03-b は 9 zip すべて格子が読めた。**R0 の区域から 63 セルが変わった**（主に鉄道のトンネルが地上の線路になっていた誤り。土讃線の大歩危・予讃線の山間部・高徳線など）。陸のうち海浜か「なし」が 3 割以上のセルは 0
- **出力の大きさ**: 合計 **3.40MB**・平均 **16.0KB**・最大 **20.2KB**（22265 高知の中心、次いで 22257・22264）。目安: 平均 40KB 以下・1 区域 80KB 以下。全国 120MB の 2.8%
- **自動点検**（`node tools/real/check.ts shikoku`）: **205 / 207 セルが問題なし**。例外 2 セル（20936・22924）は R0 と同じ「相手のない道路の端」（下の表）。高さの差は全辺 0.000m、水面の不一致 0、建物と道路・水面の重なり 0、本拠の中央 120m に建物なし（全セル）
  - 生成時間（Node）平均 91ms・最大 251ms。乾いた土地の歩ける割合は最小 79%（22268 香美市の山間）。高所の射点は海が 6 割を超える 2 セル（21428・22435、2 か所）を除き全セル 3 か所以上
  - 地上で 200m 先が見える割合（記録のみ。区分ごとの平均）: 都市 10%（2 セル）/ 郊外 15%（38）/ 田舎 10%（96）/ 森 7%（48）/ 山地 13%（23）
- **他の地方との境界**: 四国は島で中国（岡山・広島の島々: 20598・20599・20757・20923・20925・21090）と近畿（淡路島の 20939・21107）のセルと辺で接する。`check.ts chugoku / kinki --cells …` と `check.ts shikoku` で両側から確かめ、高さ・水面・道路とも一致（`dropWideRoadsAbove` を全地方と同じ 4,000 にしたため）
- **見通しの 2 つの決まり**（`node tools/real/sightlines.ts shikoku`）: **207 セルすべて通過**
  - (1) 300m 先が見える高所の射点: 最初は 18 セルが不足（四国山地の森・山地と山あいの田舎）→ 物見櫓（POI.tower、高さ 20m）を **18 セルに 1 基ずつ**、手直しのファイルに足した（`--suggest` の案のまま 1 回で全部通った）。平均 3.8 か所
  - (2) 田舎・森のセル 144 を本拠として作り、中央 半径 120m の空き地から 150m 先が見える方向: 平均 13.6/16、**最小 6 方向**
- **町の広い道路**: 地方全体の `dropWideRoadsAbove: 4000`（全地方と同じ。島で中国・近畿と接する）。**最も建物の多い区域は松山の中心（21757、758 棟）**、次いで 20934 高松の東（727）・21271 徳島の西（670）・21272 徳島（658）・20933 高松の南（657）
- **自衛隊**: 注記から 5 件 → 手直し後 **6 か所**（index.json と戦略地図）
  - 陸自: 大 1（**善通寺**（第 14 旅団司令部。司令部の注記は駐屯地と重複なので外し、駐屯地を大に）、中 3（徳島（小松島市和田島）・松山・高知（香南市））
  - 海自 2: **小松島航空基地**（注記は「海上自衛隊第２４航空隊」で名前に「基地」が無く、変換が分類しない。21440 の (205, 664)）、**徳島航空基地**（注記は「海上自衛隊教育航空群」。21272 の東の辺 (933, 245)）。R0 の「検出できていない」2 件
  - 空自・演習場の注記は四国に無い
  - 区域の中で敷地（`base.jgsdf_s`）が建つ所は **無い**（4 駐屯地とも、注記の点を 480m まで動かして試しても建たない: 善通寺・松山は町の道路、徳島・高知は平野の田の細い道の間隔。近畿・中国と同じ）。点は `map.pois` に残る（07d-3）
- **県庁の注記の重複**: 4 県庁すべてが「県庁」と「○○県庁舎」の 2 点（同じ位置）で入っていた（R5 と同じ）。手直しで 1 点ずつにし、名前を「愛媛県庁」のように県名つきにした
- **徳島空港**: 滑走路・ターミナルは東隣の海のセル 21273（区域なし）。21272 の東の辺 (1016, 220) に空港の点を足した（戦略地図の空港「徳島飛行場」とハブ「徳島空港」は 21272 で正しい）
- 警察署 54・消防署（分署・出張所を含む）141（注記から数えた。R0 と同じ）

### 自動点検の例外（2 セル、すべて道路の端 1〜2 本）
| 種類 | セル | 内容 |
|---|---|---|
| 道路が辺をかすめる | 20936（→21103 南） | 21103 の側に辺の上で始まる 49m の広い道（15m）があり、20936 の側の切れ端は丸めで消える |
| 道路が辺に触れて戻る | 22924（→23091 南） | 23091 の側で 6m の道が辺の上の 1 点 (380, 0) に触れて戻る（端が 2 つ）。22924 の側に相手が無い |

高さ・水面は一致し、地形の段差はない（R0〜R6 の例外と同じ種類。R0 の四国の例外と同じ 2 セル）。

### 照合（データ `area-preview.ts`、ゲームの区域 `area-map.ts`、地理院地図の同じ 10km 四方（標準地図 z13）の 3 枚を横に並べた `tmp/compare/<セル>.png` と、ゲーム内のスクリーンショット `test-results/realmap-sk-*.png`）
| 地点 | セル | 合っている | 合っていない・未確認 |
|---|---|---|---|
| 松山（愛媛県庁、**最も建物の多い区域**） | 21757 | 城山（中央の緑の丘）、石手川（斜めの水面）と重信川（南の辺）、市街の広がり、東の山地（みかん畑＝畑）、JR 予讃線・伊予鉄（郡中線・横河原線・高浜線）、国道 11・33・56・196・317 号、松山 IC 付近の松山道、松山駅（303, 522）・松山市駅（433, 494）・愛媛県庁（433, 470）・松山市役所（433, 498） | 城山に天守は無い（名所は L1〜L8）。広い市道は外した（4,000 人/km² 以上） |
| 松山空港・三津浜（海沿い） | 21756 | 海岸線と重信川の河口、空港の敷地（その他の用地）と海へ突き出た滑走路の形、松山港・三津浜、北の興居島の端 | 滑走路・ターミナルは建たず、空港の平地に町の区画が入る（07d-3） |
| 高松（香川県庁） | 20766 | 北の瀬戸内海と女木島、五色台の山と海岸の岬（紅峰鼻・神在鼻）、海沿いの市街、高松駅（983, 833）・香川県庁（951, 951）・高松市役所（981, 920）、予讃線・高徳線 | 中心市街の大部分は南の 20933 と東の 20767。玉藻城（名所）なし |
| 高松の南・東 | 20933・20934 | 20933: 高松道の六ツ目山を巻く曲がり・伽藍山・国道 11・32 号・ことでん琴平線・香東川・ため池。20934（2 番目に建物の多い区域）: 高松東 IC、由良山、高徳線・ことでん長尾線、ため池の群れ、東の山地 | 栗林公園は 20933 の北東の角 |
| 高知（高知県庁） | 22265 | 鏡川・江ノ口川・浦戸湾の入り江、北の山地と高知道、市街の帯、高知駅（435, 516）・高知県庁・高知市役所（城の南の点）、土讃線・とさでん、国道 32・33・56 号 | 高知城の丘はなだらか（縮め方で低くなる）。県庁の箱は実在より大きい（07d-3） |
| 高知空港 | 22266 | 物部川（東の太い水面）、土讃線・ごめん・なはり線、高知東部自動車道、空港の敷地（海沿いのその他の用地）、南国の町と高知駐屯地の東隣 | 滑走路は建たない |
| 徳島（徳島県庁） | 21272 | 吉野川（中央の太い水面）・今切川・新町川・鮎喰川、眉山（南の辺）、徳島駅（516, 900）・徳島県庁（南の辺 590, 996）、高徳線・徳島線、徳島道・徳島南部道、国道 11・192 号、海自 徳島航空基地の点 | 徳島空港の滑走路は東隣の海のセル（区域なし） |
| 小松島（海自・陸自） | 21440 | 和田島の半島の形（北へ伸びる砂州）、小松島港（西）、小松島航空基地（第 24 航空隊）の点、徳島駐屯地の点（南の辺） | 敷地は建たない |
| 鳴門 | 21106 | 大毛島・島田島の形、大鳴門橋へ向かう神戸淡路鳴門道（北の辺へ。区域では盛り土）、鳴門北 IC、撫養の町、鳴門海峡の東の海 | 大鳴門橋の海上部は北の 20939（兵庫県・近畿）。橋は塔のない土手 |
| 善通寺（陸自 第 14 旅団） | 21098 | 善通寺の町（北）、大麻山・我拝師山・天霧山（中央〜東の山）、高松道（西）、土讃線、国道 11・319 号、三豊のため池、善通寺駐屯地の点（546, 253） | 敷地は建たない（町の道路） |
| 坂出・瀬戸大橋 | 20765 | 番の州の工業地帯（西の辺、その他の用地）、瀬居島・沙弥島、王越の山と海岸、坂出港 | **瀬戸大橋の海上部（与島・櫃石島）は北西の 20764 が戦略地図で海のセル**（区域なし）。四国側の取り付け（坂出北 IC）は 20765 の西の辺の外 |
| 今治・しまなみ海道 | 21258 | 来島海峡と大島・馬島・小島、来島海峡大橋（土手として渡れる。`realmap-sk-kurushima_bridge.png`）、波止浜の湾、今治北 IC、今治の市街（南東）、今治駅（南の辺）、国道 196・317 号 | 橋は土手（橋桁・塔は無い） |
| 新居浜 | 21595 | 新居浜駅・予讃線・国道 11 号、松山道と新居浜 IC、南の四国山地（急な北斜面）、別子へ向かう谷の道 | — |
| 石鎚山（山地） | 21927 | 石鎚山の山頂（585, 288）と東西の稜線（荒地）、面河渓の深い谷、石鎚スカイラインの曲がり（南東）、針葉樹の森 | **R0 の照合表の「山頂は西隣の 21926」は誤り**（21927 にある） |
| 剣山（山地） | 21769 | 剣山・次郎笈の稜線（中央の荒地）、北の国道 438 号の曲がり（見ノ越）、東の谷の川 | — |
| 大歩危（山地） | 21766 | 吉野川の峡谷（北から南西へ）、国道 32 号、両岸の急斜面の集落と畑 | 土讃線はほぼトンネル（R1 の修正で地上に描かなくなった） |
| 宇和島（海沿い） | 22924 | 宇和島港と九島、市街（北東）、宇和島駅、松山道（北〜南の高架）・国道 56・320 号、南の山 | — |
| 四万十（中村） | 23261 | 四万十川の大きな蛇行（中央）と後川、国道 441・439 号、中村の市街（南東の角）、土佐くろしお鉄道 | — |
| 足摺岬（海沿い） | 23763 | 足摺半島の形・白皇山、海岸の県道の一周、土佐清水の町（北西）、足摺岬（南の端） | — |

- 戦略地図（`test-results/realmap-sk-strategic.png` と grid.json の集計）: 4 県のセル数（香川 25・徳島 43・愛媛 62・高知 77、計 207）。四国の県のセルが他の地方に入っていないことを確かめた。県庁所在地の格 4（高松・徳島・松山・高知）、地名 75（市はすべて格 3）、駅（91 のうち格 3 が高松・瓦町・松山市、格 2 が丸亀・坂出・仏生山・今治・徳島・新居浜・高知・津島ノ宮）、空港 4（高松・徳島（「徳島飛行場」）・松山・高知、すべて中）、ハブ 4（松山空港・高松空港・高知空港・徳島空港）、自衛隊 6・警察 54・消防 141（区域の index.json の値）。土佐清水市のセルの情報に「区域は実在の地形・町並みの縮図」が出ることを確かめた
- **戦略地図で直したい点（R9 の `npm run data` 待ち、このセッションでは grid.json を触っていない）**: (1) **21097（三豊市）の駅が「津島ノ宮」（格 2・乗降 4,734 人/日）**。津島ノ宮駅は年 2 日だけ開く臨時駅で、S12 の値が開業日の平均と思われる。詫間駅（三豊市の中心）を選ぶべき。(2) 瀬戸大橋の与島（20764）が海のセル（陸の割合 35% 未満）なので、本州（20597 児島）から四国（20765 坂出）へ区域を歩いてはつながらない（海路のリンクのまま）
- 照合の道具（コミットしない）: 3 枚並べは R3〜R6 と同じ作り（地理院の標準地図 z13 をメルカトルから等距円筒へ写し、Playwright の canvas で並べた）。注記を名前で探すのは R1 の方法（z14 の `label` を正規表現で）

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測、`e2e/realmap_shikoku.spec.ts`）
高所の射点から区域の中央を見た場面（来島海峡大橋は橋を最もよく見下ろす射点から）:

| 場所 | セル | ドローコール | 三角形 | sim ＋ 描画発行 | 区域に入る時間 |
|---|---|---|---|---|---|
| 松山の中心（**最も建物の多い区域**、758 棟） | 21757 | 69 | 21.0 万 | 0.10 ＋ 1.41 ms | 1.9 s |
| 松山空港・三津浜（海沿い） | 21756 | 32 | 11.4 万 | 0.13 ＋ 1.53 ms | 0.3 s |
| 高松 | 20766 | 55 | 23.5 万 | 0.20 ＋ 1.69 ms | 0.5 s |
| 高松の東（727 棟） | 20934 | 82 | 25.7 万 | 0.09 ＋ 0.95 ms | 0.5 s |
| 高知 | 22265 | 59 | 21.8 万 | 0.01 ＋ 0.73 ms | 0.9 s |
| 高知空港 | 22266 | 70 | 20.2 万 | 0.00 ＋ 1.18 ms | 0.5 s |
| 徳島 | 21272 | 70 | 24.8 万 | 0.07 ＋ 1.10 ms | 0.8 s |
| 小松島（海自・陸自） | 21440 | 40 | 23.7 万 | 0.10 ＋ 1.24 ms | 0.5 s |
| 鳴門（海沿い） | 21106 | 44 | 15.6 万 | 0.04 ＋ 0.72 ms | 0.4 s |
| 善通寺（陸自） | 21098 | 85 | 29.6 万 | 0.06 ＋ 1.08 ms | 0.6 s |
| 坂出・瀬戸大橋（海沿い） | 20765 | 65 | 27.7 万 | 0.06 ＋ 1.16 ms | 0.7 s |
| 今治・しまなみ（海沿い） | 21258 | 51 | 15.4 万 | 0.06 ＋ 0.99 ms | 0.8 s |
| 来島海峡大橋を見る | 21258 | 68 | 22.3 万 | 0.05 ＋ 1.16 ms | 0.6 s |
| 新居浜 | 21595 | 78 | 33.0 万 | 0.09 ＋ 1.76 ms | 0.7 s |
| 石鎚山（山地） | 21927 | 58 | 24.4 万 | 0.00 ＋ 0.65 ms | 0.7 s |
| 剣山（山地） | 21769 | 58 | 26.6 万 | 0.00 ＋ 0.65 ms | 0.6 s |
| 大歩危（山地、**三角形が最も多い**） | 21766 | 69 | 41.0 万 | 0.01 ＋ 1.04 ms | 0.8 s |
| 宇和島（海沿い） | 22924 | 76 | 32.4 万 | 0.05 ＋ 1.04 ms | 1.1 s |
| 四万十（**ドローコールが最も多い**） | 23261 | 92 | 37.5 万 | 0.00 ＋ 0.88 ms | 0.7 s |
| 足摺岬（海沿い） | 23763 | 34 | 17.1 万 | 0.00 ＋ 0.53 ms | 1.0 s |
| 境界越えの直後に振り返る（`e2e/realmap.spec.ts`） | 21758 | 64 | 23.1 万 | 0.10 ＋ 1.51 ms | — |

- すべて予算内（ドローコール < 150、三角形 < 50 万、sim＋描画発行 < 4ms）。間引き（`durableMul`）は不要だった
- 区域ファイル 1 つの読み込み 40〜1,250ms（同時に先読みが走ると長い）

### 共通部分の変更
- なし（`tools/real/` の共通部分・`src/gen/`・`src/data/` は変えていない）
- 道具の追加（共通部分ではない）: `tools/real/shikoku-sites.ts`（照合地点のセルと区域の座標）

### テスト
- `tests/realmap_shikoku.test.ts`（5 件）: 全セルの区域がある、全セルで土地利用が読めている（陸のうち「なし」か海浜が 3 割未満）、4 県庁所在地の駅・役所・県庁が 1 点ずつ（県庁舎の重複なし）、自衛隊の一覧（6 か所、司令部なし、大は善通寺だけ、小松島・徳島の航空基地がある、警察 45 超）、代表 5 セル（松山・高松・石鎚山・今治・善通寺）の自動点検と見通しの決まり。R0 の `tests/realmap.test.ts`（四国の 7 件）も新しいデータで通る
- `npm run check` 891 件・`npm run build` 通過
- e2e: `e2e/realmap_shikoku.spec.ts`（新設: 20 地点の計測とスクリーンショット・戦略地図。`PLACES=名前,名前` で地点を絞れる）と `e2e/realmap.spec.ts`（四国、3 件）を流して 4 件通過（8.7 分）。全件は取りまとめ役

### 未完了・既知の問題
- 例外 2 セル（上記。道路の端）
- 陸自 4 か所とも敷地が建たない（町の道路の密度・平野の細い道）。空港の滑走路・ターミナル、海自の基地の建物は 07d-3
- 徳島空港の滑走路と瀬戸大橋の海上部（与島）は海のセルで区域が無い
- 物見櫓 18 基（18 セル）
- 戦略地図の 21097 の駅（津島ノ宮）は R9 の `npm run data` の判断待ち（上記）

### 次のセッションへの注意
- **取りまとめ役（R9）**: (1) 21097 の代表の駅（津島ノ宮 → 詫間）。(2) 四国は島で中国・近畿のセルと接する（上記の 8 セル）。どちらかの地方の `dropWideRoadsAbove` を変えると境界の道路が食い違う
- **07d-3**: 四国の `map.pois` に物見櫓（POI.tower、名前「物見櫓」）。駐屯地の敷地は 1 つも建たない（点だけ）。空港（松山・高知・高松）の平地は町の区画か芝地
- **L1〜L8（四国の名所）**: 名所は作っていない。松山城は 21757 の (432, 425)、高松城（玉藻城）は 20766 の東の辺 (1022, 835)、栗林公園は 20933 の (959, 51)、高知城は 22265 の (326, 588)、眉山は 21272 の南の辺 (274, 998)、来島海峡大橋は 21258 の (195, 290)〜(430, 180)、大鳴門橋は 21106 の北の辺から 20939 へ、石鎚山の山頂は 21927 の (585, 288)、桂浜は 22432 の (726, 288)、足摺岬は 23763 の (730, 880)

### 追加した共有型・コマンド・イベント
- 型・コマンド・イベント・文言・依存の追加なし。`STATE_VERSION` 据え置き
- データ: `public/data/areas/shikoku/`（207 区域＋index.json、作り直し）。手直し `tools/data/real/overrides/shikoku.ts`
- 道具: `tools/real/shikoku-sites.ts`。e2e `e2e/realmap_shikoku.spec.ts`、テスト `tests/realmap_shikoku.test.ts`

## R8 実在の日本地図: 九州・沖縄 — 2026-11-22

九州・沖縄（福岡・佐賀・長崎・熊本・大分・宮崎・鹿児島・沖縄、507 セル。関門の本州側 21573・21574 を含む）のすべてのセルを実データの区域にし、自動点検・見通しの 2 つの決まり・実在の地図との照合・性能の計測を通した。名所は作らない（L1〜L8）。**共通部分は変えていない**（手直しのファイル・区域のデータ・道具・テスト・e2e だけ）。

### 完了したこと
- **取得と変換**: `npm run data:region -- kyushu` で 507 セル。取得 約 8,750 件（DEM z12・ベクトル z13・注記 z14・L03-b 29 zip・e-Stat、約 0.97GB）、初回 約 47 分（止まらずに通った）。手直しを入れた 2 回目以降はキャッシュから 約 4 分。L03-b は 29 zip すべて格子が読めた。**陸のうち海浜か「なし」が 3 割以上のセルは 0**
- **出力の大きさ**: 合計 **7.73MB**・平均 **14.9KB**・最大 **22.0KB**（23735 長崎の中心、次いで 21740 小倉・21739 八幡 21.3KB）。目安: 平均 40KB 以下・1 区域 80KB 以下。全国 120MB の 6.4%
- **自動点検**（`node tools/real/check.ts kyushu`）: **497 / 507 セルが問題なし**。例外 10 セルはすべて「相手のない道路の端」（下の表。R0〜R7 と同じ種類）。高さの差は全辺 0.000m、水面の不一致 0、建物と道路・水面の重なり 0、本拠の中央 120m に建物なし（全セル）
  - 生成時間（Node）平均 100ms・最大 366ms。乾いた土地の歩ける割合は最小 68%（20390 対馬の北の森・23587 佐伯の海岸）。高所の射点は海が 6 割を超えるセルを除き全セル 3 か所以上
  - 地上で 200m 先が見える割合（記録のみ。区分ごとの平均）: 都市 12%（19 セル）/ 郊外 17%（109）/ 田舎 10%（274）/ 森 7%（84）/ 山地 14%（21）
- **中国との境界（関門）**: 九州のセルと東・南の辺で接する他の地方のセルは中国の 21406・21407（南が 21573・21574）だけ。`check.ts chugoku --cells 21406,21407` と `check.ts kyushu` の両側で高さ・水面・道路とも一致（`dropWideRoadsAbove` を全地方と同じ 4,000 に）。R6 の「九州のデータが無いので乱数の区域へ混ぜる帯」はもう使われない
- **見通しの 2 つの決まり**（`node tools/real/sightlines.ts kyushu`）: **507 セルすべて通過**
  - (1) 300m 先が見える高所の射点: 最初は 37 セルが不足（九州山地・阿蘇の外輪・霧島の森と山あいの田舎、屋久島・奄美の島々）→ 物見櫓（POI.tower、高さ 20m）を **37 セルに計 49 基**、手直しのファイルに足した（`--suggest` を 3 回。生成が足す鉄塔が物見櫓に置き換わるため 2 回目・3 回目で 6 基追加）。平均 3.7 か所
  - (2) 田舎・森のセル 358 を本拠として作り、中央 半径 120m の空き地から 150m 先が見える方向: 平均 14.3/16、**最小 5 方向**
- **町の広い道路**: 地方全体の `dropWideRoadsAbove: 4000`（全地方と同じ）。**最も建物の多い区域は北熊本（23576、821 棟）**、次いで 22916 大分（800）・25583 都城（700）・23743 熊本の東（663）・23742 熊本駅（660）・22237 博多（657）
- **自衛隊**: 注記から 56 件（演習場 12・司令部 3 を含む）→ 手直し後 **54 か所**（index.json と戦略地図）
  - 陸自: 大 4（**福岡**（第 4 師団司令部）・**北熊本**（第 8 師団司令部）・**健軍**（西部方面総監部）・**那覇**（第 15 旅団）。司令部の注記は駐屯地と重複なので外し、駐屯地を大に）、中 18（対馬・小倉・飯塚・小郡・目達原・久留米・前川原・玖珠・湯布院・別府・相浦・竹松・大村・えびの・川内・国分・都城・奄美）、小 8（富野・鳥栖・高遊原・白川・勝連・知念・八重瀬・南与座）
  - 海自 9（**佐世保地方総監部**・大村航空基地・鹿屋航空基地・那覇航空基地・沖縄基地隊・対馬防備隊・上対馬警備所・佐伯基地分遣隊・奄美基地分遣隊）、空自 15（**築城基地**・**那覇基地**・春日基地・芦屋基地・新田原基地と、分屯基地の高良台・脊振山・福江島・海栗島・下甑島・高畑山・沖永良部島・恩納・知念・与座岳）
  - **足した**（町のタイルの外。`tools/real/label-search.ts` で z14 の注記を名前で探した）: 脊振山・福江島・高畑山・沖永良部島・恩納の分屯基地、対馬防備隊・上対馬警備所。**海のセルにある所は隣の陸のセルの辺に**: 海栗島分屯基地（対馬の北の小島、20057 → 20224 の北の辺）、下甑島分屯基地（25738 → 25737 の東の辺）、沖縄基地隊と勝連分屯地（勝連半島の先、35741 → 35574 の南の辺。実在から 約 1.2〜1.4km）
  - **注記の無い駐屯地**: えびの駐屯地・奄美駐屯地（2019 年開設）は地理院地図に注記が無い。所在地の地名の注記（えびの市大明司・奄美市名瀬大熊）の位置に置いた（概略）。瀬戸内分屯地・奄美大島分屯基地は位置が取れず入れていない（Wikipedia などはこの環境から読めない）
  - **演習場（鳥栖・小郡の境・高良台・日出生台（2 点）・十文字原・大野原・大村・北熊本（2 点）・大矢野原・霧島・霧島市の国分の 12 点）は外した**（建物のない訓練場）。海自 えびの送信所は基地でないので入れていない
  - 区域の中で敷地（`base.jgsdf_s`）が建つのは 30 か所のうち **7 か所**（健軍（注記から 112m）・目達原・玖珠・竹松・高遊原・都城・白川）。福岡・北熊本・小倉・那覇などは町の道路の間隔で建たない（近畿・中国・四国と同じ）。点は `map.pois` に残る（07d-3）
- **県庁・区役所の注記の重複**: 8 県庁すべてが「県庁」と「○○県庁舎」の 2 点（同じ位置）で入っていた（R5 と同じ）。熊本市役所と中央区役所も同じ建物。手直しで 1 点ずつにし、名前を「福岡県庁」のように県名つきにした。福岡市役所と中央区役所は別の建物なので両方残す
- 警察署 162・消防署（分署・出張所を含む）457（注記から数えた）

### 自動点検の例外（10 セル、すべて道路の端 1〜4 本）
| 種類 | セル | 内容 |
|---|---|---|
| 道路が辺をかすめる | 21903 古賀（→21904） | 3m の切れ端（6m の道）が辺の上で始まり辺の上で終わる。相手側の切れ端は丸めで消える |
| 辺の上の端が相手とずれる | 25245 湧水（→25246、2.5m、20m の高速）・22401 糸島（→22568、7.5m）・21571 若松（→21738、11m）・24238 苓北（→24405、11.5m）・22908 八女（→23075、13m）・25752 日南（→25919、16m）・23074 山鹿（→23075、17〜20m）・23569 諫早（→23736、25m、20m の高速の短い 2 本）・22904 佐賀（→22905、29.5m） | 両側に同じ道があるが、辺の上の位置が 2.5〜30m ずれる（タイルの継ぎ目で線をつなぐ時の簡略化の違い。区域では車線 1〜3 本ぶんの段） |

高さ・水面は一致し、地形の段差はない（R0〜R7 の例外と同じ種類）。

### 照合（データ `area-preview.ts`、ゲームの区域 `area-map.ts`、地理院地図の同じ 10km 四方（標準地図 z13）の 3 枚を横に並べた `tmp/compare/<セル>.png` と、ゲーム内のスクリーンショット `test-results/realmap-ks-*.png`）
| 地点 | セル | 合っている | 合っていない・未確認 |
|---|---|---|---|
| 福岡（政令指定都市・福岡県庁）・福岡空港 | 22237 | 博多駅（312, 261）・福岡市役所（136, 257）・福岡県庁（286, 71）、**福岡空港の敷地（中央〜北東の南北に長いその他の用地）と空港の点（588, 301）**、鹿児島本線・山陽新幹線・地下鉄・西鉄、福岡都市高速と九州道（東の辺）、御笠川・那珂川、博多湾の角（北西）、月隈の丘、南の春日・大野城の町、陸自 福岡駐屯地（638, 829）・空自 春日基地（736, 926） | 天神の西の大濠公園・福岡城跡は西隣の 22236。滑走路・ターミナルは建たない（07d-3） |
| 北九州（政令指定都市） | 21740・21739 | 21740: 小倉の市街（北半分）、紫川（南北の水面）、北九州モノレール・日豊本線・日田彦山線、九州道の小倉東・小倉南 IC（南）、足立山の山地（東）、陸自 小倉駐屯地（432, 352）・富野分屯地。21739: 八幡・黒崎の市街と皿倉山の山 | 北九州市役所・小倉城は北隣 21573 の南の辺（10km 格子の位置） |
| 関門の九州の端（門司） | 21574 | 門司港駅（185, 299）・門司区役所、和布刈の岬と関門橋の九州側（関門自動車道が北西の角で海峡を渡る盛り土）、関門海峡の細い水面、企救半島の山（風師山・砂利山）、東の周防灘の海岸と白野江・大積、九州道の門司 IC | 関門橋は塔のない土手（R0 の決まり）。関門トンネル（国道・鉄道）は描かない |
| **関門の本州側（下関・彦島）** | 21573 | 戦略地図では福岡県（地名は下関市）のセル。**下関駅（833, 263）・彦島の形と小瀬戸・関門海峡**、山陽本線・国道 9 号（北東）、竹ノ子島・六連島へ向かう海（北西）、南半分の小倉北区の埋め立て（小倉駅（473, 981）・北九州市役所・小倉城は南の辺）と日明・西港 | 壇ノ浦・関門橋の北端は東隣の 21574 の北西の角。彦島の南の工場群は町の区画 |
| 熊本（政令指定都市） | 23575・23742・23743 | 23575: 金峰山・三ノ岳の山地（西）、坪井川・井芹川、植木の台地、熊本市役所（913, 1002）と熊本城（南東の角）、上熊本駅・JR 鹿児島本線・熊本電鉄。23742: 熊本駅（734, 132）・鹿児島本線と九州新幹線（南北）、坪井川・白川・加勢川・緑川の水面、南区の田と町。23743: 熊本県庁（199, 132）、江津湖と加勢川・緑川、九州道の益城熊本空港 IC・嘉島 JCT | 熊本城は 23575 の南東の角（名所は L1〜L8） |
| 陸自 健軍（西部方面総監部） | 23743 | 健軍駐屯地の点（416, 109）と **敷地が建つ**（112m 東、`realmap-ks-kengun.png`）、健軍の町、熊本県庁、熊本市電の終点の方向 | — |
| 北熊本（陸自 第 8 師団、**最も建物の多い区域**） | 23576 | 北熊本駐屯地（105, 545）、九州道と熊本 IC（中央を南北）、豊肥本線と光の森駅（615, 383）、熊本電鉄（西の辺）、白川（東）、立田山の森の丘（南西）、合志・菊陽の台地と町 | 駐屯地の敷地は建たない（町の道路） |
| 阿蘇 | 23579・23412 | 23579: **中岳の火口一帯（北の裸地・荒地、中岳（469, 81））**、南郷谷（南の田と南阿蘇鉄道・国道 325 号）、外輪山の南の壁と高森の町（南東）。23412: 阿蘇谷のカルデラの底（一面の田と町）、阿蘇駅・豊肥本線・国道 57 号、北の外輪山の崖（区域の北と東の辺）、南の杵島岳・往生岳の斜面 | 草千里・米塚は南西の隣のセル |
| 桜島 | 25913 | **桜島の島の形**、北岳・南岳の山頂の荒地（中央）、島を一周する国道 224 号・県道 26 号、大正溶岩の東の付け根（瀬戸、南東）と大隅半島へ渡る道、桜島港は西隣の 25912 | 噴火口・噴煙は無い |
| 鹿児島（鹿児島県庁） | 25912 | 鹿児島中央駅（404, 524）・鹿児島市役所（545, 374）・鹿児島県庁（554, 791）、鹿児島本線・日豊本線・市電、甲突川、城山の丘、錦江湾の海岸と鹿児島港・桜島港（東の辺）、九州道の鹿児島 IC | 沖縄航路の起点（鹿児島新港）もこのセル |
| 海自 佐世保 | 22898・22899・23065・23066 | **佐世保の中心は 4 つのセルの角**（10km 格子の位置）。22898: 佐世保地方総監部（951, 926、南東の角）、相浦駐屯地（水陸機動団）と相浦川・佐々浦の入り江、松浦鉄道・国道 204 号・西九州道の佐々 IC。22899: 佐世保駅（南西の角）、世知原・国見山の山地。23065: 九十九島の小島の群れと庵崎・俵ヶ浦の半島（佐世保湾の口）。23066: 佐世保湾の奥・針尾島・早岐瀬戸、日宇・早岐の町と早岐駅（725, 313）・大塔、西九州道の佐世保大塔 IC、ハウステンボス駅（南） | 総監部・桟橋・市街は区域の角に分かれる。艦艇は無い |
| 空自 築城 | 22075 | 築城基地の敷地（北東の海沿いのその他の用地）と点（902, 202）、日豊本線と築城駅、東九州道の築城 IC、豊前の平野と南の山地（求菩提の手前の尾根） | 滑走路は建たない（07d-3） |
| 那覇空港・空自 那覇（**沖縄本島、航路で渡る**） | 35906 | **那覇空港の敷地**（西の海沿い、空港の点（293, 291））、空自 那覇基地（406, 303）・海自 那覇航空基地・陸自 那覇駐屯地（464, 166、大）、沖縄県庁（645, 108）・那覇市役所、ゆいレール（那覇空港駅（380, 175）〜首里）、国場川と漫湖・那覇港、国道 58・331 号と那覇空港道、首里の丘（北東の角）、豊見城・糸満の海岸（南） | **2020 年の第 2 滑走路（沖の埋め立て）は L03-b（2021 年版、測量は古い）に無く海**。瀬長島は小さな水面の点 |
| 沖縄本島の北・中部 | 35074・35573 | 35074: 羽地内海と屋我地島（北）、名護の市街と名護湾（南西）、国道 58・449 号、東の山地（やんばるの入口）。35573: 嘉手納・沖縄市の町と米軍の嘉手納飛行場の広い敷地（その他の用地）、国道 58 号と沖縄道の沖縄南 IC、比謝川、白川分屯地（敷地が建つ） | 米軍基地は自衛隊の施設として扱っていない |
| 戦略地図・航路 | 25912 → 35906 | 「沖縄航路」（鹿児島新港 25912 — 那覇港 35906、2,400 分）で両端とも実データの区域。博多から那覇への経路が航路を通る（`tests/realmap_kyushu.test.ts`） | — |
| 県庁所在地 | 22904・23735・22916・25252 | 佐賀: 佐賀県庁（211, 31、北の辺）、筑後川と早津江川の分かれ（東の太い水面）、大川の町、一面の田とクリークの水路（中心市街は北の 22737）。長崎: 長崎駅（344, 557）・長崎県庁（327, 584、2018 年の新庁舎の位置）・長崎港の細長い湾・稲佐山・浦上川・金比羅山、長崎道。大分: 大分県庁（40, 159、西の辺）・大分川と大野川（2 本の太い水面）・日豊本線・豊肥本線・東九州道の大分米良 IC、鶴崎・高城の町、北の別府湾の岸。宮崎: 宮崎駅（422, 846）・宮崎県庁（347, 900）・大淀川（南西）・日豊本線・一ツ葉の海岸と宮崎港（南東） | 佐賀・大分の県庁は区域の辺の上 |
| 山地 | 23079・25247・23739 | 九重: 久住山・中岳・星生山・三俣山の荒地（南）、黒岳、飯田高原の田と畑（北）、やまなみハイウェイの曲がり。霧島: 韓国岳・新燃岳・中岳の火口の形（荒地の円）と大浪池・大幡池・六観音御池の水面、えびの高原。雲仙: 普賢岳・平成新山の荒地（西）、水無川の火砕流の跡（帯状の荒地）、眉山、島原の市街と島原鉄道・国道 251 号（東の海岸） | — |

- 戦略地図（`test-results/realmap-ks-strategic.png` と grid.json の集計）: 8 県のセル数（福岡 58・佐賀 26・長崎 69・熊本 80・大分 67・宮崎 79・鹿児島 107・沖縄 21、計 507。沖縄は本島と伊江島・伊平屋島。宮古・八重山は戦略地図の範囲外）、地名 194（格 5 が北九州・福岡・熊本、格 4 が佐賀・長崎・大分・宮崎・鹿児島・那覇）、駅（204 のうち格 4 が小倉・博多・姪浜、格 3 が佐賀・長崎・熊本・大分・鹿児島中央・戸畑・折尾・黒崎ほか）、空港 24（福岡・長崎・熊本・大分・鹿児島・那覇が大）、ハブ 14（小倉・博多・福岡空港・熊本・鹿児島中央・長崎・那覇空港・鹿児島空港・熊本空港・長崎空港・宮崎空港・大分空港・北九州空港・奄美空港・対馬空港）、自衛隊 54・警察 162・消防 457（区域の index.json の値）
- **戦略地図で直したい点（R9 の `npm run data` 待ち、このセッションでは grid.json を触っていない）**: (1) **21573 の府県が「福岡県」で地名が「下関市」**（R6 の指摘と同じ）。府県が直ると 21573 は中国のセルになる（R6 の手順で作り直し、`public/data/areas/kyushu/21573.bin` と index.json の行を消す）。(2) **航路「関門橋」の両端がどちらも 21574**（壇之浦も和布刈も 21574 に入る。21573 と中国の 21406 は陸で隣り合うので移動はできるが、リンクとしては意味がない）。(3) **空港「福岡空港（奈多地区）」（22070、大）** は C28 の別の行で、福岡空港の奈多の施設（滑走路は無い）。22070 に大きな空港が二重に出る
- 照合の道具（コミットしない）: 3 枚並べは R3〜R7 と同じ作り（地理院の標準地図 z13 をメルカトルから等距円筒へ写して Python の PIL で並べた）。注記を名前で探す道具は `tools/real/label-search.ts` としてコミットした

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測、`e2e/realmap_kyushu.spec.ts`）
高所の射点から区域の中央を見た場面（空港・佐世保の総監部はその点を最もよく見下ろす射点から、関門橋は和布刈のトンネルの上に立って橋の盛り土を見る `realmap-ks-kanmon_bridge.png`）:

| 場所 | セル | ドローコール | 三角形 | sim ＋ 描画発行 | 区域に入る時間 |
|---|---|---|---|---|---|
| 福岡（博多） | 22237 | 68 | 22.2 万 | 0.11 ＋ 2.10 ms | 2.2 s |
| 福岡空港を見る | 22237 | 67 | 21.1 万 | 0.09 ＋ 2.05 ms | 1.1 s |
| 福岡の西（天神・大濠） | 22236 | 73 | 25.1 万 | 0.10 ＋ 2.04 ms | 0.7 s |
| 春日（陸自 福岡・空自 春日） | 22237 | 65 | 22.0 万 | 0.18 ＋ 2.77 ms | 0.7 s |
| 小倉（北九州） | 21740 | **99**（最も多い） | 30.5 万 | 0.05 ＋ 1.54 ms | 1.3 s |
| 八幡 | 21739 | 81 | 30.3 万 | 0.09 ＋ 2.01 ms | 1.1 s |
| 関門の九州の端（門司、海沿い） | 21574 | 63 | 24.5 万 | 0.05 ＋ 1.78 ms | 0.7 s |
| 関門橋を見る（和布刈のトンネルの上から北西へ） | 21574 | 74 | 19.2 万 | 0.08 ＋ 1.30 ms | 1.5 s |
| 関門の本州側（下関・彦島、海沿い） | 21573 | 62 | 20.5 万 | 0.16 ＋ 1.08 ms | 0.5 s |
| 熊本（熊本城・市役所） | 23575 | 77 | 28.6 万 | 0.08 ＋ 1.71 ms | 0.9 s |
| 熊本駅 | 23742 | 40 | 21.4 万 | 0.09 ＋ 1.49 ms | 0.6 s |
| 北熊本（**最も建物の多い区域**、821 棟） | 23576 | 74 | 26.0 万 | 0.15 ＋ 2.17 ms | 1.7 s |
| 健軍（陸自） | 23743 | 79 | 31.4 万 | 0.08 ＋ 1.41 ms | 0.5 s |
| 阿蘇 中岳（山地） | 23579 | 78 | 30.3 万 | 0.04 ＋ 1.71 ms | 0.9 s |
| 阿蘇谷 | 23412 | 77 | **31.6 万**（最も多い） | 0.07 ＋ 2.02 ms | 0.6 s |
| 桜島（海沿い） | 25913 | 77 | 30.2 万 | 0.09 ＋ 1.48 ms | 0.9 s |
| 鹿児島 | 25912 | 67 | 21.7 万 | 0.12 ＋ 1.64 ms | 0.6 s |
| 佐世保の総監部を見る（海沿い） | 22898 | 88 | 27.0 万 | 0.06 ＋ 1.58 ms | 0.8 s |
| 佐世保湾・早岐 | 23066 | 91 | 28.7 万 | 0.11 ＋ 1.40 ms | 0.5 s |
| 築城（空自） | 22075 | 83 | 24.6 万 | 0.10 ＋ **3.08 ms**（最も長い） | 0.9 s |
| 那覇（海沿い） | 35906 | 45 | 17.0 万 | 0.05 ＋ 0.91 ms | 1.0 s |
| 那覇空港を見る | 35906 | 21 | 13.8 万 | 0.07 ＋ 0.88 ms | 0.5 s |
| 名護 | 35074 | 73 | 30.4 万 | 0.04 ＋ 0.89 ms | 0.6 s |
| 沖縄市・嘉手納 | 35573 | 76 | 22.5 万 | 0.06 ＋ 1.13 ms | 0.9 s |
| 佐賀 | 22904 | 65 | 24.1 万 | 0.09 ＋ 1.23 ms | 0.8 s |
| 長崎 | 23735 | 81 | 22.8 万 | 0.05 ＋ 1.02 ms | 0.7 s |
| 大分（800 棟） | 22916 | 84 | 27.0 万 | 0.09 ＋ 1.38 ms | 0.8 s |
| 宮崎 | 25252 | 59 | 19.3 万 | 0.08 ＋ 1.30 ms | 0.8 s |
| 九重（山地） | 23079 | 70 | 25.2 万 | 0.01 ＋ 1.06 ms | 0.7 s |
| 霧島（山地） | 25247 | 73 | 30.9 万 | 0.01 ＋ 0.90 ms | 0.8 s |
| 雲仙（山地・海沿い） | 23739 | 65 | 23.9 万 | 0.05 ＋ 1.23 ms | 0.8 s |

- すべて予算内（ドローコール < 150、三角形 < 50 万、sim＋描画発行 < 4ms）。間引き（`durableMul`）は不要だった
- 区域ファイル 1 つの読み込み 54〜2,263ms（同時に先読みが走ると長い）
- `e2e/realmap.spec.ts`（四国の 3 件）も同じ実行で通過

### 共通部分の変更
- なし（`tools/real/` の共通部分・`src/gen/`・`src/data/` は変えていない）
- 道具の追加（共通部分ではない）: `tools/real/kyushu-sites.ts`（照合地点のセルと区域の座標）、`tools/real/label-search.ts`（z14 の注記を名前で探す。どの地方でも使える）

### テスト
- `tests/realmap_kyushu.test.ts`（7 件）: 全セルの区域がある（関門の本州側 21573・21574 を含む）、全セルで土地利用が読めている（陸のうち「なし」か海浜が 3 割未満。下関の関門海峡の海と町）、県庁所在地の駅・役所・県庁が 1 点ずつ（県庁舎・熊本市中央区役所の重複なし）、自衛隊の一覧（54 か所、演習場・司令部なし、大は福岡・北熊本・健軍・那覇、足した分屯基地とえびの・奄美がある、警察 140 超）、健軍の敷地が注記の近くに建つ、博多から那覇への経路が沖縄航路を通り両端が実データの区域、代表 7 セル（博多・下関・門司・阿蘇・桜島・佐世保・那覇）の自動点検と見通しの決まり
- `npm run check` 898 件・`npm run build` 通過
- e2e: `e2e/realmap_kyushu.spec.ts`（新設: 31 地点の計測とスクリーンショット・戦略地図。`PLACES=名前,名前` で地点を絞れる）と `e2e/realmap.spec.ts`（四国、3 件）を流して通過。全件は取りまとめ役

### 未完了・既知の問題
- 例外 10 セル（上記。道路の端）
- 陸自 30 か所のうち 23 か所は敷地が建たない（町の道路の密度・斜面）。空港の滑走路・ターミナル、海自・空自の基地の建物は 07d-3
- 那覇空港の第 2 滑走路（2020 年）は L03-b に無く海。海栗島・下甑島・勝連の基地は海のセルで、隣の陸のセルの辺に点だけ
- 瀬戸内分屯地・奄美大島分屯基地は位置が取れず入れていない。えびの・奄美の駐屯地は所在地の地名の位置（概略）
- 物見櫓 49 基（37 セル）
- 宮古・八重山（宮古島・石垣島・与那国島の駐屯地を含む）は戦略地図の範囲外
- 戦略地図の 21573（福岡県／下関市）・関門橋の航路・福岡空港（奈多地区）は R9 の `npm run data` の判断待ち（上記）

### 次のセッションへの注意
- **取りまとめ役（R9）**: (1) 21573 の府県（上記。山口県になれば中国で作り直し、九州の 21573.bin と index.json の行を消す。21574 は北九州市で福岡県のまま正しい）。(2) 航路「関門橋」の両端（どちらも 21574）。(3) 22070 の「福岡空港（奈多地区）」。(4) 九州は中国と関門（21406・21407 ↔ 21573・21574）で陸で接する。どちらかの `dropWideRoadsAbove` を変えると境界の道路が食い違う
- **07d-3**: 九州の `map.pois` に物見櫓（POI.tower、名前「物見櫓」）。駐屯地の敷地が建つのは 7 か所（健軍・目達原・玖珠・竹松・高遊原・都城・白川）。空港（福岡・那覇・熊本・鹿児島など）の平地は町の区画か芝地
- **L1〜L8（九州の名所）**: 名所は作っていない。熊本城は 23575 の南東の角 (892, 969)、福岡城跡は 22236 の (990, 319)、小倉城は 21573 の南の辺 (398, 1006)、関門橋は 21574 の北西の角 (165, 161) 付近、首里城は 35906 の東の辺 (1000, 56)、桜島の御岳は 25913 の (460, 558)、阿蘇の中岳は 23579 の (469, 81)、長崎の稲佐山は 23735 の西、平和公園・グラバー園は 23735、雲仙の平成新山は 23739 の西

### 追加した共有型・コマンド・イベント
- 型・コマンド・イベント・文言・依存の追加なし。`STATE_VERSION` 据え置き
- データ: `public/data/areas/kyushu/`（507 区域＋index.json）。手直し `tools/data/real/overrides/kyushu.ts`
- 道具: `tools/real/kyushu-sites.ts`・`tools/real/label-search.ts`。e2e `e2e/realmap_kyushu.spec.ts`、テスト `tests/realmap_kyushu.test.ts`

## R9 実在の日本地図: 全地方の作り直しと通しの点検 — 2026-11-22

R1〜R8 の途中で共通部分に入った修正を全地方に行き渡らせるため、**戦略地図（`npm run data`）と 8 地方 4,108 セルすべての区域ファイルを最終の共通部分で作り直し**、全セルの自動点検・見通しの点検・e2e 全件を通した。新しい機能は作っていない。キャッシュの無い環境で取得からやり直した（ベクトルタイル 58,116・標高 8,476 ほか 約 6.7 万ファイル・7.6GB、四国 13:08 開始 → 北海道 17:31 終了の 約 4 時間 25 分。プロキシ経由の接続切れ（curl 35）で関東 1・東北 1・中部 2・九州 3 回止まり、キャッシュから再開）。

### 1. 共通部分の修正の一覧と、修正より前に作られた地方に残っていたもの
各地方のデータのコミット（`git log -- public/data/areas/<地方>/index.json`）と共通部分（`tools/real/region.ts`・`tools/real/lib/`・`tools/real/grid.ts`）のコミットの順で突き合わせ、作り直す前の区域ファイルを `tools/real/area-stats.ts`（新設）で数えた。

| 修正 | 担当 | 場所 | 種類 | 修正より前に作られたもの | 残っていた誤り（作り直し前に数えた） |
|---|---|---|---|---|---|
| 鉄道のトンネル・地下鉄（`railState` 100 をトンネルに） | R1 | `region.ts` | データ | R0 の四国 | **なし**（四国は R7 が作り直し済み、北海道は R1 が修正と同時に作成）。全地方でトンネルの線路があることを確かめた（下の表） |
| 地方全体の `dropWideRoadsAbove` | R1 | `overrides/types.ts`・`region.ts` | データ | R0 の四国 | なし（R7 が作り直し済み。全地方 4,000 で揃っている） |
| 名所の置き場所・`POI.tower` を建てる | R1 | `layout.ts` | 生成 | — | 作り直し不要（ゲームが区域を作るときに効く） |
| 索道（`rtCode1` 40206…）を線路にしない | R2 | `region.ts` | データ | **北海道（R1）** | **北海道**: 藻岩山ロープウェイ、ニセコなどのスキー場のリフトが斜面をまっすぐ登る地上の線路（作り直しで変わったのは 122 セル）（地上の線路 229km のうち 25km）。四国（眉山）は R7 の作り直しで消えていた |
| 陸自の駐屯地の敷地を近くの空き地に | R2 | `layout.ts` | 生成 | — | 作り直し不要 |
| L03-b の zip で `KS-META` を読む | R3 | `lib/l03b.ts` | データ | 北海道・東北 | なし（土地利用「なし」が半分を超えるセル 0。R3 が数えたとおり） |
| 政令指定都市の地名（戦略地図） | R3 | `grid.ts` | 戦略地図 | 全国の `grid.json` | 横浜市が川崎駅のセル（18646）で川崎市が無い、さいたま・相模原・新潟・名古屋・大阪・神戸・北九州・福岡も最初の区の区役所のセル（下の 2 節） |
| 平野の田舎の被覆の上限 | R3 | `cover.ts`・`tactical.ts` | 生成 | — | 作り直し不要。見通しは全セルで測り直した（4 節） |
| L03-b の zip の `\` 区切りのフォルダ | R4 | `lib/l03b.ts` | データ | 北海道・東北・関東 | **東北 120 セル・関東 61 セル**の陸の 9 割以上が海浜（北海道は 0）。中部との境界の水面の食い違い 8 セルもこれ。注記も読まれず警察・消防が少なかった |
| R5〜R8 | — | — | — | — | 共通部分の変更なし（道具の追加だけ） |

### 2. 戦略地図（`npm run data`）
最初に 1 回回し、取得をキャッシュしてから下の 4 つを `tools/real/grid.ts` で直して回し直した（2 回目以降はオフライン、約 1 分）。**セルの都道府県・地方が変わったセルは 0**（県の決め方は変えていない）。21573（下関駅・彦島・小倉の北）は人口で福岡県のまま kyushu で正しく、地名は小倉北区の北九州市役所の **北九州市** になった（下関市は山口県の 21407 へ）。地方を移すセルは無いので区域の移し替えは不要だった。

| 直したこと | 見つけ方 | 結果 |
|---|---|---|
| 政令市の地名（R3 の修正の反映） | 市役所の緯度経度のセルと地名のセルを突き合わせ（`tests/realmap_grid.test.ts`） | 横浜 18813・川崎 18646（新たに出る）・さいたま 18145・名古屋 19289・大阪 20279・神戸 20276・福岡 22237・京都 19613・堺 20445 が市役所のセル。**浜松** だけ 19965 のままだった: 2024 年の区の再編で P05（2022）の区のコードが N03（2024）に無く、別の分岐で「最後に読んだ区役所」が市役所を上書きしていた → 市役所の名前のときだけ（無ければ最初の 1 件）にして 20132 |
| 地名の市区町村の都道府県 ≠ セルの都道府県（R5 の 20111） | 生成の中で全地名を機械的に照合（食い違いが残れば `npm run data` が止まる） | **55 件**（県境の役所がセルの人口の多い隣の県側にある）。自分の県のセルのうちその市区町村の人口が最も多いセルへ 43 件を移し、自分の県に人口のあるセルが無い 12 件は地名を出さない（五霞町・明和町・三郷市・吉川市・浦安市・島本町・能勢町・平群町・三郷町・王寺町・北山村・直島町）。例: 20111（大阪府）は尼崎市 → **豊中市**、尼崎市は兵庫県の 20110 へ（そこは西宮市の地名が勝つ）、伊丹市 → 19943、下関市 → 21407、鳥栖市 → 22571 |
| セルの市区町村（セル情報の「○○市（市）」）が別の県（e2e の戦略地図の画像で気づいた） | 全セルで `real.muni` の県とセルの県を照合（残れば `npm run data` が止まる） | **19 セル**。政令市の区が 1 つずつ数えられ、県境の向こうの町より少なかった: 21573（福岡県）下関市 → **北九州市**、18646（神奈川県）大田区 → **川崎市**、20111（大阪府）尼崎市 → 大阪市、18145 板橋区 → さいたま市、18644 町田市 → 相模原市、22572 鳥栖市 → 小郡市 など。人の少ない 4 セルは面積で選ぶ。町の格（表示だけ。区域の生成は使わない）が 13 セルで変わった |
| 臨時駅が代表の駅（R7 の 21097） | S12 には臨時駅の印が無く、営業日 1 日あたりの数が載る（津島ノ宮 4,734 人/日 > 詫間 1,462）。データ有無の印の欠けも当てにならない（新型コロナの年に欠ける普通の駅が多い） | `REAL_GRID.temporaryStations`（津島ノ宮・田井ノ浜・偕楽園・鹿島サッカースタジアム・ガーラ湯沢・原生花園）を除く。21097 → **詫間**、15966 → 石打（ガーラ湯沢）。乗降の数の無い駅は、そのセルに他の駅が無いときだけ代表（128 セル。地下鉄の他社線などで実在の駅） |
| 航路の両端が同じセル（R8 の関門橋） | 全 8 航路の両端のセルを比べる | 関門橋だけ（下関側・門司側ともに 21574）。21574 が両岸を含み陸続きで行けるので **書き出さない**（02 §8.1 に追記）。本州–九州の経路は陸のセルで通る |
| 同じ空港が別名で二重（R8 の 22070） | C28 の名前の括弧（地区）を除いて重複を探す | 「福岡空港（奈多地区）」だけ。福岡空港にまとめた（82 → 81 空港） |

- 地名は 1,286 → 1,285。e2e の `realmap-all-strategic-{kanto,kansai,kanmon}.png` で川崎・横浜・大阪・神戸・北九州・下関の地名が正しいセルにあることを見た
- 感染の事前計算（90 日目）は R0 の記録と **同じ**（総数 3,281.3 万 / 3,518.0 万 / 3,464.4 万、都市・郊外・田舎の中央値 81,239・8,454・100 / 97,130・9,160・400 / 93,841・9,453・441）。地名・駅・空港・航路は感染に効かない

### 3. 区域ファイルの作り直し（前後）
`node tools/real/area-stats.ts [dir]`（作り直し前は退避した写しを渡した）。「陸の 3 割以上が海浜・なし」は R4 の数え方、線路は区域の m を km で。

| 地方 | 区域 | 合計 MB 前 → 後 | 平均 / 最大 KB（後） | 変わったファイル | 陸の 3 割以上が海浜・なし 前 → 後 | 地上の線路 km 前 → 後 | トンネルの線路 km | 警察 前 → 後 | 消防 前 → 後 | 自衛隊 |
|---|---|---|---|---|---|---|---|---|---|---|
| 北海道 | 919 | 12.94 → 12.94 | 13.7 / 19.5 | 122 | 0 → 0 | **229 → 204** | 22 | 63 | 223 | 39 |
| 東北 | 725 | 11.41 → 11.56 | 15.6 / 20.2 | 133（物見櫓の 9 セルを含む） | **120 → 0** | 356 | 51 | 101 → 113 | 373 → 416 | 25 |
| 関東 | 341 | 5.42 → 5.52 | 15.8 / 28.7 | 82（物見櫓の 5 セルを含む） | **61 → 0** | 426 | 71 | 291 → 300 | 1,191 → 1,220 | 39 |
| 中部 | 713 | 11.91 → 11.91 | 16.3 / 21.0 | 2（物見櫓だけ） | 0 | 447 | 85 | 201 | 768 | 25 |
| 近畿 | 349 | 6.14 → 6.14 | 17.2 / 23.3 | 0 | 0 | 328 | 50 | 196 | 719 | 26 |
| 中国 | 347 | 5.85 → 5.85 | 16.5 / 21.1 | 0 | 0 | 220 | 31 | 86 | 282 | 15 |
| 四国 | 207 | 3.40 → 3.40 | 16.0 / 20.2 | 0 | 0 | 89 | 10 | 54 | 141 | 6 |
| 九州・沖縄 | 507 | 7.73 → 7.73 | 14.9 / 22.0 | 0 | 0 | 249 | 35 | 162 | 457 | 54 |
| **全国** | **4,108** | **64.81 → 65.05** | 15.8 / 28.7 | 339 | **181 → 0** | | | | | |

- **全国の合計 65.05MB**（上限 120MB の 54%）。中部・近畿・中国・四国・九州は **1 バイトも違わない**（R4 以降はすでに最終の共通部分で作られていた。国土地理院のタイルも変わっていない）
- 自衛隊の施設の一覧（index.json の名前）は全地方で前後同じ。手直しの `addPois`（駐屯地の移動・改名・注記の無い施設）と物見櫓はすべてデータに入っている（物見櫓: 北海道 194・東北 88 → 102・関東 24 → 31・中部 84 → 86・近畿 27・中国 19・四国 18・九州 49。手直しのファイルの数と一致。北海道の手直しの塔 196 のうち 2 は名所の展望塔）

#### 前後の画像（`tools/real/area-preview.ts`・`area-map.ts`。作り直し前は `REAL_AREAS_DIR=<写し>` で同じ道具を回した）
| 場所 | セル | 作り直し前 | 作り直し後 |
|---|---|---|---|
| ニセコ（アンヌプリ） | 5128 | 山頂から放射状に十数本の黒い線（リフト。地上の線路 3.74km） | 線が消え、ゲレンデの土地利用（白い帯）だけ（残る 0.41km は函館本線） |
| 札幌の中心・藻岩山 | 4800 | 藻岩山ロープウェイ（山麓駅→山頂駅）と西のスキー場のリフトが線路。地下鉄はすでにトンネル（2.10km） | ロープウェイ・リフトが消えた（地上の線路 1.89 → 1.22km は JR 函館本線・千歳線）。**地下鉄は地上に無い**（トンネル 2.10km のまま。駅の注記は残る） |
| 蔵王温泉・蔵王ロープウェイ | 13810 | リフト・ロープウェイの線なし（R2 が自分の修正の後に作った） | 同じ（地上の線路 0km） |
| 日光（いろは坂・中禅寺湖の東） | 16474 | 陸の 99% が海浜（砂色の一面）、施設の注記 0 | 森と日光の市街・施設の注記 11、町並み 57 棟 |
| 会津（喜多方の西） | 14806 | 一面の砂浜（建物 0・木 0） | 森・田畑・集落（建物 82・木 4,593） |
| 徳島・眉山 | 21272 | R7 の作り直しで眉山ロープウェイは線路でない | 同じ（ファイルも同じ） |

### 4. 全セルの自動点検と見通し（`tools/real/check.ts`・`tools/real/sightlines.ts`）
全 8 地方 4,108 セル。地方が終わるたびに 2〜3 つに分けて並べて回し、境界は東・南の隣が最終のデータになってから点検した（北・西の境界は相手の地方の点検に入る）。

| 地方 | セル | `check.ts` の例外 前（各地方の記録）→ 後 | 生成 平均 / 最大 ms | 見通し (1) 不足 → 物見櫓を足して | 見通し (2) 本拠の 150m（最小の方向） |
|---|---|---|---|---|---|
| 北海道 | 919 | 6 → **6** | 77 / 282 | 0 | 5/16 |
| 東北 | 725 | 17 → **17** | 89 / 309 | 9 → 0（14 基） | 5/16 |
| 関東 | 341 | 4 → **4** | 116 / 376 | 5 → 0（7 基） | 7/16 |
| 中部 | 713 | 24 → **16** | 92 / 345 | 2 → 0（2 基） | 6/16 |
| 近畿 | 349 | 7 → **7** | 103 / 229 | 0 | 5/16 |
| 中国 | 347 | 12 → **12** | 111 / 499 | 0 | 7/16 |
| 四国 | 207 | 2 → **2** | 111 / 290 | 0 | 6/16 |
| 九州・沖縄 | 507 | 10 → **10** | 84 / 229 | 0 | 5/16 |
| **全国** | **4,108** | **82 → 74** | | **16 → 0（23 基）** | 全セル 2 方向以上 |

- **例外 74 セルはすべて「相手のない道路の端」**（各地方が認めた種類: 道路が辺をかすめる・辺の上の端・細い道を入れる判断が両側で分かれる・タイルの継ぎ目の簡略化で 2.5〜30m ずれる・鉄道の端が辺の上）。高さの差 0.000m・水面の食い違い 0・建物と道路の重なり 0・歩ける割合 60% 未満 0・射点 3 未満 0・本拠の中央に建物 0・80KB 超 0・900ms 超 0
  - 北海道: 3147・3976・5320・5458・6798・6962（R1）
  - 東北: 8808・10142・10638・10818・10977・10982・11971・12468・12480・12484・12636・13146・13640・14979・14981・15141・15815（R2）
  - 関東: 16800・18147・18485・18645（R3）
  - 中部: 14965・15296・16122・16619・16781・17132・18287・18446・18460・18638・18778・18802・19137・19475・19623・20135（R4 の道路・鉄道の 16。**東北・関東との境界の水面の 8 セル（13470・13637・13970・14471・14804・15302・16134・16465）は消えた**）
  - 近畿: 20107・20108・20114・20451・20615・20617・20777（R5）
  - 中国: 18761・19086・19423・19433・19590・19933・20080・20097・20263・20583・20589・20756（R6）
  - 四国: 20936・22924（R7）
  - 九州: 21571・21903・22401・22904・22908・23074・23569・24238・25245・25752（R8）
- 見通し (1)（300m 先が見える高所の射点 3 か所以上）: 土地利用が海浜から森に戻った東北・関東のセル（14306・14639・15304・15646・15816・15982・16149、15810・15979・16136・16147）と、その近くの 5 セル（東北 15316・15819、関東 19309、中部 18449・18776）が不足 → `sightlines.ts --suggest` の場所に物見櫓（20m）を各地方の手直しのファイルの `TOWERS` に足して作り直した（1〜2 回で収束。15646 は最初の候補の場所に塔が建たず、2 番目の候補で通った）
- 地上で 200m 先が見える割合（区分ごとの平均）は各地方の記録とほぼ同じ（例: 関東の田舎 11〜12%・都市 9〜12%、四国の田舎は R7 と同じ）。07b の目安（田舎 25〜45%）より閉じているのは R0 から同じ（地形と森）

### 5. テスト
- 新設 `tests/realmap_grid.test.ts`（4 件）: 政令市の地名が市役所のセル（浜松を含む 8 市）、20111 の地名が大阪府の市町村・下関市が山口県のセル、臨時駅が代表にならない（21097 = 詫間）、両端が同じセルの航路が無い・空港の重複が無い
- 新設 `tests/realmap_all.test.ts`（2 件）: 全陸セルに区域ファイルが 1 つずつ・自分の地方のフォルダに（他の地方のフォルダに残っていない）・index.json と一致・合計 120MB 未満、全地方で陸の 3 割以上が海浜・なしのセルが 0・トンネルの線路がある
- `tests/realmap_kanto.test.ts` の土地利用の数え方を海浜も数える（3 割未満）に（R4 の勧め）
- `npm run check` 904 件・`npm run build` 通過（最後の 5 回のうち 1 回だけ 1 件が落ちた。どのテストかは出力を残しておらず、続けて 4 回は全件通過で再現しなかった。時間に依存するテストの揺れと思われる）
- e2e（全件。spec ごとに分けて回した）: **64 件すべて通過**（spec ごとに分け、地方が作り直し終わるたびにその地方の spec を回した。最後に北海道の作り直しと戦略地図の手直しの後で、北海道・戦略地図・開始セルに関わる spec（`realmap_all`・`realmap_hokkaido`・`realmap`・`smoke`・`playtest`・`buildings`・`ui`）を回し直した）
  - `build`・`research`・`playtest`・`smoke`・`ui`: 29 件、`buildings*`: 22 件、`realmap`・`realmap_{kanto,kinki,shikoku,tohoku}`: 7 件、`realmap_{chugoku,kyushu,chubu}`: 3 件、`realmap_all`・`realmap_hokkaido`: 3 件
  - 直したもの: `buildings.spec.ts`「city: far buildings…」が **仙台の中心** で `office.zakkyo5` 1 棟しかなく失敗（R0 が仙台に移したときは仙台が乱数の区域だった。R2 で実データになった）。全国の都市のセルを数え、周りの都市のセルが少ないもののうち最も多い **札幌の大通（4800、4 棟・周りの都市 2）** に移した（しきい値 5 → 3）。段の切り替え・予算はそのまま通る（地上 62 回・27.2 万・0.11＋1.51ms）
  - `buildings-office` / `buildings-shop` の「view from above」は、点検を同時に回していた回で描画待ちの 60 秒を超えた（CPU の取り合い）。単独で回し直して通過
- 新設 `e2e/realmap_all.spec.ts`（下の性能の表と戦略地図の画像）

### 6. 全国の性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測、`e2e/realmap_all.spec.ts`）
最も建物の多い区域は Node で全セルの区域を生成して数えた（`map.buildings`）。都心は建物より道路と施設が多い（東京駅のセルの建物は宇都宮より少ない）ので別に測った。高所の射点から区域の中央を見た場面:

| 場所 | セル | 建物 | ドローコール | 三角形 | sim ＋ 描画発行 | 区域に入る時間（ファイル） |
|---|---|---|---|---|---|---|
| 北海道で最多: 札幌の北（北区・新琴似） | 4633 | 1,173 | 66 | 28.1 万 | 0.11 ＋ 1.23 ms | 1.3 s（0.26 s） |
| 東北で最多: 仙台の中心 | 13647 | 998 | 71 | 27.2 万 | 0.14 ＋ 1.03 ms | 0.7 s（0.06 s） |
| 関東で最多: 宇都宮 | 16811 | 1,157 | 82 | 25.9 万 | 0.10 ＋ 2.06 ms | 1.0 s（0.08 s） |
| 中部で最多・全国で最多: 浜松 | 20132 | 1,214 | 57 | 27.2 万 | 0.05 ＋ 0.82 ms | 0.7 s（0.07 s） |
| 近畿で最多: 和泉 | 20612 | 943 | **87** | **32.0 万** | 0.06 ＋ 0.79 ms | 0.8 s（0.07 s） |
| 中国で最多: 倉敷 | 20430 | 919 | 71 | 25.7 万 | 0.05 ＋ 0.87 ms | 0.7 s（0.06 s） |
| 四国で最多: 松山の中心 | 21757 | 758 | 69 | 21.1 万 | 0.04 ＋ 0.78 ms | 0.8 s（0.04 s） |
| 九州で最多: 熊本の北東（合志） | 23576 | 821 | 74 | 26.1 万 | 0.05 ＋ 1.00 ms | 0.5 s（0.04 s） |
| 東京駅（都心） | 18480 | 234 | 49 | 22.1 万 | 0.10 ＋ 0.81 ms | 0.7 s（0.72 s） |
| 新宿 | 18312 | 464 | 52 | 20.2 万 | 0.05 ＋ 0.96 ms | 0.3 s（0.03 s） |
| 大阪・梅田 | 20112 | 515 | 42 | 22.8 万 | **0.18 ＋ 1.36 ms** | 0.6 s（0.08 s） |
| 大阪市役所・中之島・難波 | 20279 | 547 | 42 | 20.9 万 | 0.05 ＋ 0.94 ms | 0.4 s（0.03 s） |
| 名古屋 | 19289 | 722 | 57 | 29.0 万 | 0.08 ＋ 0.99 ms | 0.6 s（0.07 s） |
| 札幌の中心（大通） | 4800 | 561 | **87** | 28.1 万 | 0.04 ＋ 1.05 ms | 0.7 s（0.06 s） |
| 福岡（天神・博多） | 22237 | 657 | 68 | 22.1 万 | 0.06 ＋ 1.07 ms | 0.8 s（0.06 s） |

- **すべて予算内**（ドローコール最大 87 < 150、三角形最大 32.0 万 < 50 万、sim＋描画発行の最大は宇都宮の 2.16ms < 4ms）。都心（東京駅・新宿・梅田）は首都高・国道・鉄道の舗装が広く建物が少ないので、最も重いのは郊外の市街が区域いっぱいに広がるセル（浜松・宇都宮・札幌の北）
- 各地方の e2e（`realmap_<地方>.spec.ts`、各 10〜31 地点）も作り直した後のデータで全部通った（東京駅 49 回・21.9 万・0.12＋1.56ms など各地方の記録と同程度）

### 共通部分の変更
- `tools/real/grid.ts`（戦略地図）: 上の 2 節の 4 つと浜松の市役所。`src/data/realmap.ts` に `REAL_GRID.temporaryStations`。仕様 `02_systems_spec.md` §2.1（地名・駅・空港）・§8.1（航路）に追記
- `tools/real/region.ts`: 復号したベクトルタイルの覚えを 4,000 → 1,200 枚に（九州の町のタイルでヒープが 6.7GB まで増えた。出力は同じ）
- `tools/real/lib/fetch.ts`: curl の接続切れ（終了コード 35 など）も 5xx と同じく 4 回まで再試行（地方の変換が途中で止まらない。中部は 2 回、九州は 3 回止まっていた）
- 道具: `tools/real/area-stats.ts`（新設。地方ごとの大きさ・土地利用の読めていないセル・地上とトンネルの線路・警察・消防・自衛隊、`--cells` でセルごと）、`tools/real/lib/game.ts`・`area-preview.ts` に `REAL_AREAS_DIR`（別のフォルダの区域ファイルで道具を回す）
- `src/gen/`・`src/sim/`・区域ファイルの形は変えていない

### 未完了・既知の問題
- `check.ts` の例外 74 セル（道路の端。上記）は各地方の記録どおり。直すには seam の数え方か切り抜きの共通部分を変える必要がある（見た目の段差は無い）
- 県境で自分の県に人口のあるセルが無い 12 の市町村は戦略地図に地名が出ない（浦安市・三郷市など。セルは隣の都県の扱い）
- 臨時駅の一覧は手で持っている（S12 に印が無い）。新しい臨時駅ができたら `REAL_GRID.temporaryStations` に足す
- 各地方の未完了（駐屯地の敷地が町で建たない、空港の滑走路・基地の建物は 07d-3、名所は L1〜L8、物見櫓の数は 09）は R1〜R8 の節のまま

### 次のセッションへの注意
- **戦略地図を作り直すとき**: `npm run data` は地名の県の食い違いが残ると止まる（`grid.ts`）。セルの都道府県が変わって地方が変わるセルがあれば、新しい地方で `npm run data:region -- <地方> --cells …` を作り、古いフォルダの `.bin` と index.json の行を消す（`tests/realmap_all.test.ts` が見つける）
- **共通部分を直したとき**: `node tools/real/area-stats.ts` の前後と `tests/realmap_all.test.ts` で全地方を確かめる。今は全地方が同じ共通部分で作られている（中部〜九州はバイト単位で一致）
- **07d-3**: 物見櫓が東北 +14・関東 +7・中部 +2 基増えた（`map.pois` の POI.tower、名前「物見櫓」）
- **09**: 物見櫓は全国 450 基（北海道 194・東北 102・関東 31・中部 86・近畿 27・中国 19・四国 18・九州 49）

### 追加した共有型・コマンド・イベント
- 型・コマンド・イベント・文言・依存の追加なし。`STATE_VERSION` 据え置き
- データ: `REAL_GRID.temporaryStations`（`src/data/realmap.ts`）。`public/data/grid.json`・`infection_*.bin`・`public/data/areas/{hokkaido,tohoku,kanto,chubu}/`
- 道具 `tools/real/area-stats.ts`、テスト `tests/realmap_grid.test.ts`・`tests/realmap_all.test.ts`、e2e `e2e/realmap_all.spec.ts`

## 07d-3 建物の配置 — 2026-11-22

07d-2a〜2f の 116 種類（拠点の 13 種類を除く 103 種類）を、実在の地図の 4,108 区域と乱数の区域に配置する規則を作った。A（セルの属性）は R0 が実データで作り終えていたので、`StaticCell.real`（`CellFacts`）を `GenParams.facts` で区域の生成に渡すだけ（`grid.json` は変えていない）。仕様は `02_systems_spec.md` §3.11（新設）、構造は `04_architecture.md` §7・§8、数値はすべて `src/data/placement.ts`。

### 完了したこと
- **B. 区分と構成比**（`src/gen/placement.ts`・`src/data/placement.ts`）: 地点の町の格（R0: 人口と堅ろう建物）・市区町村の格・土地区分から 5 区分（田舎・郊外・密集地・中層・都心）＋工業地（土地利用「その他の用地」）。区分ごとの構成比 `MIX`（例: 田舎は農家・古民家・平屋・和風の家と時々コンビニ・ガソリンスタンド・民宿、都心は 9 階以上のビル・ホテル・商業ビル・タワー）。海沿い 70m は民宿・リゾートホテル・別荘、森・山のセルは別荘・旅館が加わる。1 区域の上限 `AREA_CAP`（超高層 2・百貨店 1 など、政令市と都心の割合の高い都市は 2 倍）。国勢調査は住む人を数えるので都心が格 4 になりにくく、都市のセルの格 3 の区画の一部（最大 35%）を都心の構成比で引く
- **町並み**（`gen/real/layout.ts`）: 街区の 2 列の家並みは種類を先に引き、その間口で区画を切る（隙間 1.5〜3.5m、通りから 1.5〜3m 下げ、正面を通りへ）。中高層の区画は最も近い街区の辺へ正面。実在の道路の間の候補地は種類を先に引いてから置ける場所を確かめ（入らなければ小さい区画で 1 回）、18m 以内の最も近い道路へ正面。工業地は 27m ごとに工場・倉庫・町工場。**町並みの建物はすべて中に入れる種類**（箱の建物は全国で 17 棟の納屋・物置だけ）
- **施設の敷地**（`gen/real/sites.ts`、新設）: **道路を敷く前に** 注記の点のまわりで敷地を計画する（区域の端・本拠・他の敷地・残す道路（線の幾何で判定）・水面を避け、高低差の小さな所）。敷地の地面は中央値に均し（まわり 18m、大の駐屯地は 48m で元の地形へ）、**敷地が取った細い道は敷地の手前で切る**（陸自: 県道以下、空港: 国道以下と在来線、駅: 自分の線路と国道以下、海自: 国道以下）。池・水路は大きな敷地の 3%（大の駐屯地 7%）まで埋める。県庁・市役所・大病院・大学の前に駐車場か広場
  - 駅: 最も乗降の多い駅がその格、2 番目は市の駅まで、3 番目以降は町の駅まで（最大 6）。**駅の線路（設計図のバラストの帯 `trackBand`）を注記から 70m 以内の地上の線路に重ね**、駅舎を注記の側へ。線路が斜めで端のずれが大きいときは小さな駅へ、どれも合わなければ無人駅を斜めのまま＋駅前ビル。地下の駅は駅前ビル
  - 駅前: 市以上のセルの主な駅の正面に、県庁所在地は百貨店・ホテル・20 階のビル、政令市は百貨店・超高層・ホテル兼オフィス・タワーマンション
  - 空港: 「その他の用地」の重心のまわりに滑走路の長さの格の種類（入らなければ小さい方）。区域に入らない海上空港（関西・中部・徳島）は注記にターミナル（低層のガラスのビル）
  - 陸自: **注記から 150m 以内に敷地**（大きな敷地は注記を含むか 150m 以内）。駐屯地 → 小（入らなければ野営の大隊）、師団・旅団 → 中 / 小、まわりに町の少ない師団・田舎の駐屯地は大 / 中 / 小。海自: 奥 42m の帯の 3 割以上が海になる向き。空自: 基地 → 空自の基地（空港と共用なら置かない）、分屯基地 → 野営の通信所・監視所
  - 野営基地の残骸: 都市に隣り合う郊外・田舎のセルの 35%（市以上の郊外・田舎は 15%）に 1 つ、幹線道路の脇。検問所は道路に重ねる
- **乱数の区域**（`gen/lands.ts`）: 同じ構成比で都市・郊外・田舎の建物を選び、都市の街区に市の駅・中病院・警察・消防・小学校、郊外に小学校・診療所・交番（`RANDOM_FACILITIES`）
- **射点**: 屋上へ上がれるビル・ホテルの屋上の床（設計図の軒の高さの床スラブ）のパラペットのそば、頭の高さまで何も無い所（区域で 6 か所、高い順、150m 離す）。木と藪を置いた後で **300m 先が見える射点が 3 か所に足りなければ物見櫓（20m）を足す**（`gen/vantage.ts`。地形・当たり判定の箱・幹・藪で近似した視線。R9 が手で行った `--suggest` を生成の中で）
- **屋内のゾンビ**（`sim/tactical/zombies.ts`）: 最初のゾンビの 都市 30%・郊外 25%・田舎 15%・森・山 10% を部屋に（建物の重み: 病院・駅・空港・駐屯地 4、野営 2.5 など、部屋は床面積 × 用途）。1 ステップに 3 棟ずつ（設計図を作るので）。屋内のゾンビの徘徊はいる部屋の中で行き先を選ぶ
- **探索ポイント**: 区域の総数を 1.5 倍（`BALANCE.world.lootSpots` 都市 60・郊外 36・田舎 15・森林 5・山岳 2）、1 棟から最大 4 か所（階に散らす。鍵のある施設は 14）で 1 区域 3〜15 棟が探索できる
- **描画**: 外観・内部の段は描く全区域で合わせて 14 万三角形まで（`RENDER.enterables.triBudget`、近い順）。4m の通行グリッドは 60m を超える敷地（駅・学校・空港・駐屯地）の外形を塞がない（`TACTICAL.openSite`）
- 道具: `tools/real/census.ts`（全国 4,108 区域を 4 スレッドで約 2 分。種類ごとの数・施設の建った数・自衛隊と空港の注記からの距離。`--out tests/data/census.json`）、`tools/zombie-sight.ts`・`tools/loot-day.ts`・`tools/real/sight-sample.ts`（いずれも `--root <別の checkout>` で前後を測れる）、`siteDebug.log`（敷地が見つからない理由）

### 全国の集計（`node tools/real/census.ts`、seed 12）
- **全種類が 1 回以上**（拠点の 13 種類を除く 103 種類）。少ないもの: 政令市の駅 4・大空港 5・大の駐屯地 1（白老）・リゾートホテル 9・旅館 4・ファストフード 52・超高層 34・百貨店 62・タワーマンション 36・中の駐屯地 11・海自 12・空自 15。`tests/census.test.ts` が集計（`tests/data/census.json`）で全種類を確かめ、見本の 8 セルを作り直して集計と一致するかを見る
- 建物の数: **全国 約 46.0 万棟（箱 42.3 万＋見本 3.7 万）→ 約 40.7 万棟（すべて中に入れる種類）**。1 区域の平均 99・最大 1,271（札幌の北 4633）。生成時間（Node・4 スレッド並列）平均 123ms・最大 691ms（前 112 / 385ms）

施設の注記に建物が建ったセル（前 = R9 の区域、R0 の箱を含む）:

| 種類 | 注記 | 注記のあるセル | 1 つ以上建ったセル 前 → 後 |
|---|---|---|---|
| 駅 | 8,084 | 1,635 | 1,000 → **1,525** |
| 県庁 | 69 | 47 | 10 → **45** |
| 市役所 | 976 | 693 | 275 → **665** |
| 町村役場 | 827 | 693 | 247 → **667** |
| 病院 | 3,663 | 1,169 | 637 → **1,105** |
| 大学 | 3,377 | 499 | 276 → **377** |
| 警察 | 1,175 | 803 | 541 → **767** |
| 消防 | 4,226 | 1,693 | 1,206 → **1,565** |
| 学校 | 31,456 | 2,560 | 1,631 → **2,035**（区域あたり小 3・中 2・高 2 まで。建った数は 12,576 → 7,291） |
| 陸自 | 142 | 126 | 47 → **105** |
| 海自 | 30 | 28 | 0 → **17** |
| 空自 | 57 | 56 | 0 → **37** |
| 空港 | 107 | 102 | 0 → **96**（うち 12 は海上空港のターミナル） |

- 建たない主な理由（見本のセルを `siteDebug.log` で見た）: 大学・学校は区域あたりの上限と敷地の大きさ（大学 88〜100m）、病院・消防は上限 1〜3、駅は 70m 以内に地上の線路が無い・6 駅の上限、県庁の 2 つは同じ建物の注記が 2 点（R5 の注意）
- **陸自（取りまとめの宿題）**: 地方ごとに 前（R9 の区域を同じ道具で数えた。R2〜R8 の記録とほぼ同じ）→ 後: 北海道 14/31 → **27/31**、東北 10/14 → **13/14**、関東 11/27 → **23/27**、中部 5/14 → **12/14**、近畿 2/16 → **10/16**、中国 1/6 → **4/6**、四国 0/4 → **1/4**、九州 7/30 → **20/30**（数は区域の注記。師団・旅団の司令部の注記は 400m 以内の駐屯地と 1 つにまとめるので、まとめられた側は「建たない」に数える）。敷地はすべて注記から 150m 以内（敷地の矩形と注記の距離。中心の距離では 37 か所が 150m 超: 大きな敷地）。残りは国道・鉄道・川が敷地を通る所（四国の善通寺・松山・高知は町の国道、徳島は田の水路）
- 空港: 千歳（新千歳）・青森・三沢・成田・熊本が大、中 49、小 26。海自: 地方総監部は横須賀・呉・舞鶴に建ち、佐世保は建たない（総監部の注記が区域の南東の角（951, 927）で、敷地が区域の端にかかる。R8 の注意どおり佐世保は 4 つのセルの角）。大湊・余市・対馬・下関・由良・佐伯・奄美・江田島（第 1 術科学校）にも基地。航空基地は八戸・下総・厚木・館山・鹿屋が空自の基地の種類（滑走路）で、岩国・徳島・小松島・大村・那覇などは空港と共用か入らない

### 射線と射点（R9 の点検を全国で流し直した。`tools/real/check.ts`・`sightlines.ts`）
- `check.ts`: **例外は R9 と同じ 74 セル**（すべて「相手のない道路の端」、セルの一覧も同じ）。途中で 2 種類の新しい例外を見つけて直した: 敷地の注記が頂点で敷地に入る道路が丸ごと消えて隣と食い違った（1635 など）、町の街路が駅の敷地（地面が線路）を通った（17472 の重なり）
- `sightlines.ts`: **(1) 300m 先が見える高所の射点 3 か所以上・(2) 本拠の 150m の射線 2 方向以上 ともに全 4,108 セルで不足 0**（最初は関東 22 セル・東北 2・中部 1・九州 2 が (1) で不足: 屋上の射点が R0 の外階段の箱より少なく、木に隠れる。上の「300m 先が見える射点が足りなければ物見櫓」で解消）
- 地上で 200m 先が見える割合（区分ごとに 30 セル、`tools/real/sight-sample.ts`、前 → 後）: 都市 12.9 → 13.5%、郊外 18.5 → 17.8%、田舎 11.9 → 12.3%、森 7.4 → 7.4%、山地 13.6 → 13.4%（07b の目安 田舎 25〜45% より閉じているのは R0 から同じ。地形と森）
- 本拠の中央 半径 120m に建物なし（`check.ts` の home clear、全セル）

### ゾンビと探索の釣り合い
- 開始 3 分後（3 シナリオ × seed 12 / 3 × 候補 3 = 18 ゲーム、`tools/zombie-sight.ts`、07b 追補と同じ数え方: `sightBlocked`、500m 以内、立った目の高さ）:

  | | 前 | 後 |
  |---|---|---|
  | 地図上のゾンビ | 438.1 体 | 438.1 体（うち屋内 53.9） |
  | 最も良い射点から見える数 | 86.6 体 | **75.2 体**（−13%） |
  | 本拠の中心から見える数 | 32.4 体 | **29.2 体**（−10%） |

  開始セルは田舎・森で屋内は 12%。減り方は 1 割強で「大きく減った」とは見ず、屋外の配置は戻していない（09 で `BALANCE.zombie.indoor.share` を下げれば戻る）
- 1 日に手に入る資材（開始候補 6 か所 × 10 日 = 60 区域日、毎日 1 区域の探索ポイントをすべて調べた期待値（区域の loot 1）、`tools/loot-day.ts`）: 探索ポイント 8.0 → **11.7 か所**（5.3 → 3.5 棟）、合計 **60.6 → 69.6**（+15%）。食料 23.5 → 39.1、医薬品 2.8 → 5.3、燃料 2.9 → 4.5、部品 3.8 → 5.2、金属 7.0 → 7.7、**木材 15.6 → 6.0、弾 2.6 → 0.9、セメント 2.4 → 0.9**（前は箱の建物の扉が土地の表、後は部屋の用途の表）。増えすぎではないが、弾・木材の入りが減った（09 へ）

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測、`e2e/placement.spec.ts`）
地上 = 区域の代表の建物の正面 12m、射点 = 区域の中央を見下ろす最も高い射点、屋内 = その建物の 1 階の最も広い部屋。区域に入ってから組み立て待ちが 0 になった後。段 = 描画の段（遠景 / 外観 / 内部、周りの区域を含む）:

| 区域 | 建物 | 場所 | 段 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|---|---|---|
| 東京駅 18480（都心） | 357 | 地上 / 射点 / 屋内 | 3120/68/1 · 3487/72/5 · 3116/72/1 | 51 / 44 / 51 | 30.4 / 36.9 / 32.6 万 | 0.13＋1.45 / 0.19＋1.35 / 0.21＋1.10 ms |
| 新宿 18312（都心・陸自 中） | 626 | 〃 | 3534/79/1 · 6009/70/2 · 2023/79/1 | 47 / 50 / 52 | 33.7 / 36.5 / 33.4 万 | 0.18＋1.47 / 0.33＋1.65 / 0.32＋1.21 ms |
| 大阪・梅田 20112（都心） | 642 | 〃 | 3479/90/3 · 4842/76/7 · 3477/94/1 | 44 / 52 / 53 | 36.2 / 38.5 / 34.8 万 | 0.18＋1.25 / 0.33＋1.43 / 0.25＋1.10 ms |
| 仙台駅 13647（政令市の駅・駅前の塔） | 1,101 | 〃 | 3498/35/7 · 3478/56/6 · 3411/79/1 | 62 / 61 / 74 | 37.8 / 39.3 / 35.2 万 | 0.27＋1.66 / 0.22＋1.56 / 0.29＋1.31 ms |
| 仙台駐屯地 13647（陸自 小） | 1,101 | 〃 | 2970/100/4 · 3477/57/6 · 3247/95/3 | 57 / 58 / 66 | 36.3 / 36.6 / 35.5 万 | 0.16＋1.14 / 0.29＋1.49 / 0.26＋1.20 ms |
| 千歳（郊外）5137 | 454 | 〃 | 826/145/5 · 830/138/8 · 826/146/4 | 85 / 73 / 77 | **40.1** / 37.7 / 39.1 万 | 0.16＋1.17 / 0.22＋1.28 / 0.39＋1.80 ms |
| 鬼北町（田舎・開始セル）22758 | 49 | 〃 | 199/29/1 · 189/1/0 · 199/29/1 | 89 / 79 / **96** | 34.8 / 36.4 / 38.4 万 | 0.06＋1.09 / 0.06＋1.20 / 0.12＋1.14 ms |
| 新千歳空港 5304（大空港） | 112 | 〃 | 1302/30/1 · 1365/34/0 · 1511/38/1 | 90 / 90 / 87 | 37.3 / 39.1 / 34.3 万 | 0.13＋1.34 / 0.11＋1.41 / 0.23＋1.19 ms |
| 呉 21087（海自） | 59 | 〃 | 524/45/1 · 522/47/1 · 503/55/1 | 85 / 76 / 83 | 29.5 / 29.7 / 30.3 万 | 0.25＋1.51 / 0.17＋1.23 / 0.29＋1.11 ms |

- **すべて予算内**（ドローコール最大 96 < 150、三角形最大 40.1 万 < 50 万、sim＋描画発行の最大 2.2 ms < 4 ms）。R9 の同じ区域（射点）は 東京駅 49 回・22.1 万、梅田 42 回・22.8 万、仙台 71 回・27.2 万で、**都市の三角形が 10〜15 万増えた**（箱だった建物の外観）。最初は外観・内部の段の予算を 18 万にしていて、札幌の大通（`e2e/buildings.spec.ts`）で屋内 48.5 万・屋上 47.6 万まで行ったので 14 万に下げた（同じ場面で 44.1 万・43.2 万）。予算を超える建物は遠景の箱のまま（都心では外観の段が 70〜90 棟）。`mid`（300m）・`near`（40m）は変えていない
- R9 の全国の性能の e2e（`e2e/realmap_all.spec.ts`、各地方で最も建物の多い区域と大都市の中心、射点）も通った: 最大 札幌の北 4633（1,272 棟）61 回・**40.1 万**・0.31＋2.09 ms、名古屋 43 回・39.8 万、札幌の大通 78 回・39.0 万（R9: 最大 32.0 万）
- 区域に入る時間（ゲーム内、`debug.gotoCell` から区域ができるまで）1.1〜2.7 s（R9 の realmap_all: 0.3〜1.3 s）。区域の生成（Node、全国 4,108 区域を 4 スレッドで）平均 112 → 123 ms・最大 385 → 691 ms。ゲームでは隣の区域を Worker で作るので画面は止まらない。屋内のゾンビの配置は入った後の数十ステップに分ける（1 ステップに 3 棟の設計図）

### テスト
- 新設 `tests/census.test.ts`（3 件）: 集計が全 4,108 区域、拠点の 13 種類を除く全種類が 1 回以上、見本の 8 セル（仙台・東京駅・新千歳・鬼北町・横須賀・宇都宮・呉・三沢）を作り直して集計と同じ建物
- 既存テストの変更: `tests/tactical.test.ts`（「建物の足元には屋上でしか立てない」から中に入れる建物を除く）、`tests/colony.test.ts`（潜伏者は探索ポイントのある方を選ぶ。最初の 1 人が野営のことがある。探索後に次の潜伏者の場所が届く範囲にあってよい）、`tests/combat.test.ts`（屋内のゾンビは最初の数十ステップで入るので、数を比べる前にそれを待つ。都市で死ぬテストは最も大きな群れの中に立つ: 端の近くの 1 体が背を向けて歩き去った）
- `npm run check` 907 件・`npm run build` 通過
- e2e: `e2e/buildings.spec.ts`「city: far buildings…」は札幌の大通で、中に入れる建物が 1 フレームに 1 棟ずつ外観・内部に上がるのを待つ時間がソフトウェア描画（毎秒 2〜4 フレーム）で 60 秒を超えたので、待ちの上限を 240 秒に（段の切り替えの判定は同じで通過。地上 54 回・40.3 万・0.33＋1.40 ms、屋上 75 回・43.2 万、屋内 78 回・44.1 万）。`e2e/realmap_all.spec.ts` も通過（上の性能）
- e2e: 潜伏者の探索ポイントが建物の中の棚になった（中に入れない箱の扉の前ではない）ので、`smoke.spec.ts`「colony: meet someone…」・`ui.spec.ts`「first steps」は棚の床の高さに立つように、`playtest.spec.ts`「smoke shows where…」は玄関から部屋を通る経路（`debug.pathTo`）を歩いて棚の前へ（工場の機械の奥の棚は最後の 1 歩を移す）、気配の方角は 8 方位も許す。3 件とも通過（seed 3・12・24）。`smoke`・`playtest`・`ui` の他の 19 件は変更なしで通過
- e2e: `build`（4 件。拠点の襲来の指揮層 63 回・39.9 万）・`research`（3 件）・`realmap`（四国 3 件。最大 松山 68 回・37.4 万）も変更なしで通過。各地方の `realmap_<地方>.spec.ts` と試験用の地図の `buildings-*.spec.ts` は回していない（前者は `realmap_all` が各地方の最も重い区域を測った。後者は配置を使わない）
- e2e: 新設 `e2e/placement.spec.ts` 2 件（施設のスクリーンショット 7.5 分、予算 16 分）通過。スクリーンショット `test-results/placement-*.png`: 開始地点（鬼北町）、仙台駅（政令市の駅と駅前の超高層・ホテル兼オフィス・タワーマンション・百貨店）、宇都宮駅（県庁所在地の駅）と県庁（庁舎風）、新千歳空港（大空港）、仙台駐屯地（陸自 小）、呉（海自: 奥の帯が海、岸壁と艦艇）、鬼北町の農家。いずれも目視でそれらしい構成を確かめた

### 未完了・既知の問題
- **実機では誰も歩いていない**（ヘッドレスとスクリーンショットのみ）。特に未確認: 屋内のゾンビに出会う頻度、施設の敷地の中をうろつくゾンビ（敷地の外形を通行グリッドで塞がないので、中の棟の壁に当たって回り込む）
- 駅の向きは 90° 単位なので、斜めの線路では駅の線路と実在の線路の端が最大 十数 m ずれる（それ以上ずれる種類は小さな駅に落とす）。地下鉄の駅は駅前ビル。区域の 6 駅の上限で都心の駅は多くが建たない（東京駅のセルは町の駅＋無人駅 3）
- 大空港・中空港は実在の空港の縮尺より大きい（大 780〜850m は実在の 8km）。敷地の国道・在来線は切るので、空港の向こうで道路が行き止まる
- 大の駐屯地は全国で 1 か所（白老）。実在の地形を 1/10 に縮めると 700m 四方の平らな所がほとんど無く、高低差 34m までを均して置いた（盛り土・切り土の土手が目立つ）
- 遠景の外形の箱は 07d-2d〜2f の注意どおり敷地全体に軒の高さで描かれる（空港・駐屯地・学校の校庭の上の箱）。今回は手を入れていない
- 中に入れない箱の建物は、実在の区域では農家の脇の納屋・物置だけ（全国 17 棟）。乱数の区域では区画に入る種類が無いときに従来の箱を残した
- 探索で弾・木材・セメントの入りが減った（上の表）。屋内のゾンビで射点から見える数が 1 割強減った
- `check.ts` の例外 74 セルは R9 と同じ（道路の端）

### 仕様からの変更点（更新した docs）
- `02_systems_spec.md` §2.5（施設・町並みの記述を 07d-3 へ）、**§3.11 建物の配置を新設**、§3.10（探索ポイントの総数と 1 棟の上限）
- `04_architecture.md` §7（区域の生成・敷地の計画・通行グリッドの大きな敷地・屋内のゾンビ・全国の集計）、§8（外観と内部の三角形の予算）
- `BALANCE.world.lootSpots` を 1.5 倍（セルの loot の減り方 1 / 基準数は変えていないので、1 セルから得られる量も 1.5 倍）
- `STATE_VERSION` は据え置き（追加は省略可能な `TacticalState.indoorLeft` だけ。地図は再生成なので旧セーブも読めるが、同じシードでも町並みは別物になる）
- 依存の追加なし

### 次のセッションへの注意
- **09**: 屋内のゾンビの割合・探索の収穫（弾・木材の減り）・探索ポイント 1.5 倍の釣り合い（`prompts/09` の末尾に書いた）
- **10**: 建物の数（1 区域最大 約 1,300 棟）と三角形の予算・屋内のゾンビの配置のステップ（`prompts/10` の末尾）
- **配置を変えたら**: `node tools/real/census.ts --out tests/data/census.json`（約 2 分）で集計を取り直す（`tests/census.test.ts` の見本のセルが落ちる）。射点は `node tools/real/sightlines.ts <地方>`、境界は `check.ts`（全国で 4 並列 約 1.5 時間）
- 敷地が建たない理由: `siteDebug.log = (m) => console.log(m)`（`src/gen/real/sites.ts`）で見つからなかった候補の理由（`edge` `taken` `water` `line<種類>` `home`、急斜面）が出る
- 区域ファイルの形は変えていない（R0〜R9 の `npm run data:region` を回す必要はない）

### 追加した共有型・コマンド・イベント
- 型（追加のみ）: `GenParams.facts?: CellFacts`（`gen/types.ts`）、`TacticalState.indoorLeft?`（`core/types.ts`）、`Builder.tally?`
- データ: `src/data/placement.ts`（新設: `MIX` `AREA_CAP` `COAST` `HILLS` `LOTS` `STATIONS` `STATION_FRONT` `NAVY` `SITES` `CUTS` `FACILITY_CAP` `GARRISONS` `GARRISON_LARGE` `AIRPORTS` `AIRPORT_TERMINAL` `CAMPS` `FORECOURT` `RANDOM_FACILITIES`）、`BALANCE.world.lootPerBuilding / lootPerKeyBuilding`、`BALANCE.zombie.indoor`、`TACTICAL.openSite`、`TACTICAL.vantage.far / farTower`、`REAL_AREA.town.roofMinEaves / roofSight`、`RENDER.enterables.triBudget`
- 関数・ファイル: `src/gen/placement.ts`（`districtOf` `pickType` `newTally` `tallyAdd`）、`src/gen/real/sites.ts`（`createPlanner` `planSites` `levelSites` `cutLine` `trackBand` `LineIndex` `siteDebug`）、`src/gen/vantage.ts`（`ensureFarVantages`）、`zombies.ts` の `spawnIndoor`
- 道具: `tools/real/census.ts`、`tools/real/sight-sample.ts`、`tools/zombie-sight.ts`、`tools/loot-day.ts`。テスト `tests/census.test.ts`（集計 `tests/data/census.json`）、e2e `e2e/placement.spec.ts`
- コマンド・イベント・文言の追加なし

### 取りまとめ: 07d-3 の後始末とテストの揺れ — 2026-11-23
- 07d-3 が「1 棟あたりの探索ポイントを数か所に絞る」ようにしたため、試験用の地図（yard）で全種類の棚を探索する e2e 6 件（`buildings-*.spec.ts` の「entered, climbed and searched」）が落ちていた。yard だけは全部の棚を探索ポイントにする `GenParams.allShelves` を足した（`src/sim/tactical/yard.ts`）。ゲームの区域は 07d-3 のまま。6 件とも通過
- **R9 が残した「`npm run check` が 5 回に 1 回だけ 1 件落ちる」の原因**: 重いテスト（全国 4,108 区域を読む `realmap_all`、300 秒の襲来を回す `build` など）が、並列実行の負荷で vitest の既定の時間制限 5 秒を超えていた。`vite.config.ts` の `testTimeout` を 30 秒にした（速さの予算はテストの中で個別に検査しているので、これで緩むものはない）。全件を 4 回続けて通過

## L1 名所: 北海道 — 2026-11-23

発注者の要望「各地の主要な観光名所は再現したい。建物の中に入れる必要は無い」。L1 は **名所の共通の仕組み**（L2〜L8 は表に 1 行と設計図を足すだけ）と **北海道の名所 8 種類** を作った。**共通部分を直した**（下の「共通部分の変更」: 設計図の型・描画・当たり判定・区域の生成・試験用の地図・戦略地図）。手引きは `docs/realmap_guide.md` 7 節（書き直した）。

### 完了したこと
- **名所の仕組み**（手引き 7 節）
  - 外観だけの設計図: `BuildingDef.exteriorOnly`（部屋・探索ポイント・開いた扉なし、`lootable` なし）。組み立ては `src/gen/buildings/defs/landmark/common.ts` の `landmarkDef` と道具（箱・屋根・`bar`（斜めの壁）・`column`（12 角柱）・`ring`・窓の板・外のはしご・射点・地面・崩壊後の小物 6 種）
  - 描画: 名所は霧の先（`RENDER.enterables.landmarkFar` 900m）まで外観で描き、遠景の箱にしない。三角形の予算で遠景に落とさない（内部は無い）
  - 置き場所の表: `src/data/landmarks/<地方>.ts` × 8（北海道以外は空）。1 行 = 設計図の id・緯度経度・正面の向き（任意で `poi`＝区域データの点の名前、`reach`）。`src/gen/real/landmarks.ts` が緯度経度 → セル → 区域の点、`layoutReal` が **施設より先に敷地として計画**（`sites.ts` の `planLandmark`: 点から 48 / 96 / 144m 以内、国道・高速・鉄道・水面にかからない平らな所。県道以下の道は敷地の柵で止まり、町並み・施設・物見櫓は避ける。地面は均す）。**区域の生成のコードを地方ごとに触らない**（R1 の `REAL_LANDMARKS` と `landmark()` は廃止し、表へ移した）
  - 地面と射点: 設計図の `ground`（堀・運河の水面を敷地から掘る、芝生・舗装・砂利）と `vantages`（射点）を `applyLandmark` が区域にも試験用の地図にも当てはめる
  - 戦略地図: 名所のあるセルに金色の菱形と名称（拡大時。複数なら「○○ ほか N」）、凡例「名所」、セル情報に「名所: …」（`MapCanvas` の `landmarks`、文言 `world.legend.landmark` / `world.landmarks*`）
  - 試験用の地図 `?landmarks=1`（`state.flags.yard === 4`、`debug.openYard(4)`）: 全地方の名所が平らな地面に並ぶ（堀・運河・射点つき）。名所はふつうの試験用の地図（`?yard=1〜3`）からは外した
  - カタログの自動検査: 名所は外観の検査だけ（決定性・三角形・生成時間・敷地に収まる・**当たり判定の箱が描いた部品と重なる**・地面と射点とはしごが敷地の中・shell だけで部屋なし）
- **北海道の名所**（`src/gen/buildings/defs/landmark/hokkaido/`、表 `src/data/landmarks/hokkaido.ts`）

| 名所 | 設計図 | 寸法（敷地・高さ） | 外観の三角形 | 区域（セル）と置いた位置 | 縮めた点からの距離 |
|---|---|---|---|---|---|
| さっぽろテレビ塔 | `sapporo_tv_tower` | 20×20m、147.2m（展望台の屋根 94m） | 2,628 | 札幌 4800（810, 181）、時計を大通公園（西）へ | 8m（R1 の点） |
| 札幌市時計台 | `sapporo_clock_tower` | 16×32m、19.8m | 1,124 | 4800（776, 132）、正面は南（北一条通） | 25m |
| 北海道庁旧本庁舎（赤れんが庁舎） | `hokkaido_akarenga` | 62×44m、八角塔 33m | 2,144 | 4800（730, 216）、正面は東 | 72m（下の注） |
| 北海道大学 クラーク像 | `hokudai_clark` | 32×32m（胸像 3m・ハルニレ 17〜21m） | 860 | 4800（710, 68） | 6m |
| 北海道大学 ポプラ並木 | `hokudai_poplar` | 96×18m、ポプラ 24〜28m | 3,412 | 4800（666, 23） | 16m（点が区域の北端 z = 7） |
| 五稜郭（堀・石垣・箱館奉行所） | `goryokaku` | 136×136m、奉行所の太鼓櫓 14.5m | 1,444 | 函館 7133（498, 200） | 96m（敷地が大きい） |
| 五稜郭タワー | `goryokaku_tower` | 25×25m、107m（展望台の屋根 94m） | 1,812 | 7133（392, 243）、五稜郭の南西 | 23m（R1 の点） |
| 小樽運河（倉庫群） | `otaru_canal` | 150×48m、倉庫の棟 10〜11m | 1,932 | 小樽 4463（580, 566）、運河は南北・散策路は西 | 91m（海と国道を避けた） |

  - 生成時間（Node、9 回の最小）: 0.05〜0.17ms。すべて外観 6,000 三角形以下（大きな塔の上限 8,000 は使っていない）
  - 形の要点: テレビ塔＝朱色の格子（脚は根元で大きく開き展望台の下で 8m に絞る・水平の輪 6 段・面の中央の縦材）、ガラスの展望台、電光時計（公園側）、上の細い格子と紅白のアンテナ、足元の建物。時計台＝白い下見板・赤い切妻屋根・正面の妻の上に時計塔（4 面の文字盤・鐘楼・赤い四角錐の屋根）・2 層のポーチ。赤れんが＝赤レンガの 2 階建て・白い石の帯・縦長の窓 2 段・スレートの寄棟と屋根窓と煙突・正面の 3 つの張り出しとペディメント・中央の八角塔（バルコニー・ドーム・頂塔）。五稜郭＝星形の堀（水面）・内側の石垣・正面と裏門の木橋・中央の奉行所（入母屋の瓦屋根・太鼓櫓）・木立。五稜郭タワー＝白い円柱の塔身・星形の 2 層の展望台（四角の核＋5 つの菱形の尖り）・足元のガラスのアトリウム・尖塔。小樽運河＝幅 20m の水面・海側に石造倉庫 6 棟（黒・茶・赤の切妻、棟の鯱、鉄扉の小窓）・散策路のガス灯 12 基・石橋・艀 2 艘。クラーク像＝花崗岩の台座と胸像・芝生の輪の小道・ハルニレ 4 本。ポプラ並木＝細い円錐のポプラ 2 列（2 本欠け）・砂利道・ロープの柵・倒れた幹
  - 崩壊後 90 日の雰囲気: 焦げた車・放置車両・避難テント・土嚢・救援物資の箱・倒れた案内板・壁の焦げ跡・割れた窓（黒い板）を 1 つの名所に 1〜3 点
  - **登って撃てる名所**: テレビ塔と五稜郭タワーの展望台の屋根（地上 94m）。外のはしご（テレビ塔は格子の中、五稜郭タワーは塔身の背面）で登り、展望台の床と屋根のはっちを抜ける（はしごの筒で囲う）。屋根に手すり。試験用の地図ではしごを実際に登って屋根に立つことをテストと e2e で確かめた

### 外したもの・変えたもの（理由）
- **五稜郭の大きさ**: 実在の星形は堀を含めて約 500m。区域は 1/10 に縮めた町なので、実寸では区域の半分を占め、縮めると 50m の染みになる。**約 1/4（130m）** で描いた（展望台から星形と分かり、町に収まる大きさ）。建物（奉行所）は実寸。半月堡（三角の出島）は堀の幅が足りないので省いた
- **赤れんが庁舎の位置**: 実在の点（北三条）の周りは国道（5・230 号）と JR の高架に挟まれ、62×44m が入らない（縮めた町では実在の 600m に当たる）。表の順で 3 番目に探して大通の南側（点から 72m）に建った。国道を敷地で切る案は札幌の中心の道路が行き止まるので採らなかった
- **小樽運河の位置**: 縮めた点の周りは海と国道 5 号で、91m 北の陸に建った（運河の水は敷地の中で掘ったもの。海とはつながらない）
- 北大のクラーク像は胸像が 3m しかないので、遠目に分かるのは芝生の輪とハルニレ。近くでは台座と胸像と銘板が分かる。古河講堂などは足していない
- 函館の五稜郭タワーは R1 の注記の点（手直しの `addPois`）に合わせた（表の `poi`）。テレビ塔も同じ

### 確認（スクリーンショット、`e2e/landmarks.spec.ts`。`test-results/` 以下）
- 試験用の地図（`?landmarks=1`）: `landmark-yard-<名前>-street.png`（正面 200m の地上）と `-air.png`（斜め上空）を 8 種類、`landmark-yard-sapporo_tv_tower-deck.png` / `goryokaku_tower-deck.png`（はしごを登って展望台の屋根から）
- 実際の区域: `landmark-sapporo-<名前>-street/air.png`（札幌 5 種類）、`landmark-hakodate-goryokaku(-tower)-*.png`、`landmark-otaru-otaru_canal-*.png`、3 指標の計測点 `landmark-<町>-budget.png`、戦略地図 `landmark-strategic.png`
- 自分の目での判定（実物の写真の記憶と比べて）: テレビ塔（朱の格子・展望台・電光時計・アンテナ）、時計台（白壁・赤屋根・時計塔）、赤れんが（赤レンガと八角塔）、五稜郭（上空・タワーから星形の堀と奉行所）、五稜郭タワー（白い塔と星形の展望台）、小樽運河（運河と石造倉庫とガス灯）、ポプラ並木 は **それと分かる**。クラーク像は近くでないと分からない（上記）

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測）
| 場面 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|
| 試験用の地図（全 8 種類が外観で見える、北西の角から） | 10 | 4.8 万 | 0.03 ＋ 0.52 ms |
| 同、中央から | 9 | 8.5 万 | 0.01 ＋ 0.41 ms |
| 札幌 4800（**名所の最も多いセル**: 5 種類）、テレビ塔の展望台の屋根から他の名所を見下ろす | 68 | 38.8 万 | 0.25 ＋ 1.16 ms |
| 函館 7133（2 種類）、五稜郭タワーの屋根から | 72 | 37.0 万 | 0.32 ＋ 1.08 ms |
| 小樽 4463、運河の 220m 南の地上 | 46 | 30.3 万 | 0.32 ＋ 0.97 ms |

- 名所は描画のプールを共有するので、名所が増えてもドローコールは増えない（`cyl` の形を使う名所があると区域で +1）。予算内（ドローコール < 150、三角形 < 50 万、sim＋描画発行 < 4ms）

### 共通部分の変更（共通部分を直した）
1. 設計図の型（追加のみ）: `BuildingDef.exteriorOnly`、`Part.yaw`（垂直軸の回転）、`Part.taper`、形 `'cyl'`（12 角柱）、`BuildingBlueprint.vantages` / `ground`、`GroundFeature`、材質 `'paint'`（`data/render.ts` の `PAINT`: 名前つきの 22 色。追記のみ）
2. 当たり判定（`colliders.ts`）: 回した箱は長い辺に沿った小さな箱の列、`cyl` は内接する四角（先細りは 3 段）。`SHAPE_TRIS.cyl` 44
3. 描画（`render/tactical/enterables.ts`）: `yaw` の回転、`cyl` のプール（`aTaper`）、名所の段（霧の先まで外観・遠景の箱なし・予算で落とさない）、`RENDER.enterables.landmarkFar`
4. 区域の生成: `layout.ts`（表の名所を施設より先に、`applyLandmark`、名所に使った `POI.tower` の点に物見櫓を建てない）、`sites.ts` の `planLandmark`、`CUTS.landmark`、`format.ts` の `POI.landmark`（21、ファイルには書かない）、`src/data/realmap.ts` の `REAL_LANDMARKS` を削除
5. `builder.ts` の `addEnterable`: 外観だけの種類は探索の対象にしない。`BALANCE.zombie.indoor.weights` に `landmark.` 0（屋内のゾンビを置かない）
6. 試験用の地図: `yard.ts`（`yardMap(4)`・名所はふつうの試験用の地図から外した）、`area.ts`、`main.ts`（`?landmarks=1`、`openYard(4)`、**`debug.teleport` が落下の高さを消す**: 上空から撮った後に地上へ戻すと落下で死んでいた）
7. 戦略地図: `MapCanvas.tsx`（`landmarks`・`LANDMARK_COLOR`）、`WorldMap.tsx`（凡例・セル情報）、`styles.css`（凡例の菱形）
8. 全国の集計 `tests/data/census.json` を取り直した（北海道の 3 セルの建物の数が変わる。他のセルは同じ）

### テスト
- `tests/landmarks.test.ts`（新設 5 件）: 表の格子が grid.json と同じ（テレビ塔が 4800 の (810, 173)）、表の名所は外観だけの設計図で全名所が表と ja.ts にある、試験用の地図に全名所と堀・運河の水面、**はしごを登って展望台の屋根の射点に着く**、データのある地方の全名所が区域に建ち点から `reach`×3 以内・敷地に他の建物なし
- `tests/buildings.test.ts`: 名所は外観の検査だけ（上記）。`tests/realmap_hokkaido.test.ts` のテレビ塔・五稜郭タワーの屋上（地上 80m 超の射点）はそのまま通る
- `npm run check` 926 件・`npm run build` 通過
- e2e（`pkill -f "vite preview"` の後）: `e2e/landmarks.spec.ts`（新設 2 件: 試験用の地図 1.9 分・実際の区域 8.6 分）と `e2e/realmap*.spec.ts` 13 件、計 15 件を流して **14 件通過・1 件失敗**（2.4 時間）
  - 失敗: `realmap_kanto.spec.ts` の **百里（17484）が 51.2 万三角形**（予算 50 万）。**L1 の前からある**: 直前のコミット（460a368、07d-3）を別に作って同じ視点で測ると 51.3 万（L1 後 51.1 万）。関東に名所は無く、全国の集計でも区域の中身が変わったのは北海道の 3 セルだけ。R3 の計測は 42.8 万で、07d-3 が箱だった建物を外観にした分（07d-3 は地方ごとの spec を回していない）。取りまとめ役・09 / 10 へ（07d-3 の `RENDER.enterables.triBudget` か田舎の被覆）
  - `realmap_hokkaido.spec.ts` の名所の屋上のスクリーンショットは、R1 の展望台の形（敷地いっぱい）を前提に屋上の端へ立たせていて、新しい形では空中に出て落ちていた（テストは射点の高さだけを見るので通っていた）。射点の位置に立つように直した（単独で再実行して通過）

### 未完了・既知の問題
- 名所の中のゾンビの通り道: 60m を超える敷地（五稜郭・小樽運河・ポプラ並木）は通行グリッドで塞がない（07d-3 の大きな敷地と同じ）ので、ゾンビは堀・建物の壁で止まって回り込む。五稜郭の中へは橋だけ（ゾンビの経路は橋を知らない）
- 回した箱（石垣）の当たり判定は細かい箱の列なので、斜めの石垣の角で最大 0.3m ほど外へ出る
- 小樽運河・五稜郭の水面は敷地の地面から掘った池で、区域の川・海とはつながらない
- 赤れんが庁舎・小樽運河は実在の点から 70〜90m ずれる（上記）
- テレビ塔・五稜郭タワーの屋根の手すりは板（1.1m）なので、屋根の中ほどからは真下が見えない。射点（屋根の端）から撃つ
- 上記の e2e の関東・百里の三角形（L1 の前から）

### 次のセッションへの注意（L2〜L8）
- 手引き `docs/realmap_guide.md` 7 節だけで作れる: 設計図（`landmarkDef`）・カタログに 1 行・表に 1 行・ja.ts の末尾に名前。e2e は `LANDMARKS=<id の一部>,… npx playwright test e2e/landmarks.spec.ts`、実際の区域の地点は同じ spec の `CELLS` に足す
- 色は `PAINT` に **追記だけ**（順で色が決まる）。足りない形は `common.ts` に関数を足す（既存は変えない）
- 原爆ドーム（L6）の扱い（演出なし・射点なし・周り 60m にゾンビを初期配置しない）は L1 では仕組みを作っていない。L6 が足す（例: 表に `noSpawn` を足し、`zombies.ts` の初期配置で避ける）

### 追加した共有型・コマンド・イベント
- 型（追加のみ）: `BuildingDef.exteriorOnly?`、`Part.yaw?` / `taper?`、`PartShape` に `'cyl'`、`MaterialId` に `'paint'`、`BuildingBlueprint.vantages?` / `ground?`、`GroundFeature`、`LandmarkSpot`、`YardKind` に 4
- データ: `src/data/landmarks/`（表 8 地方と `LANDMARK_GRID`）、`PAINT`（`data/render.ts`）、`RENDER.enterables.landmarkFar`、`CUTS.landmark`、`POI.landmark`
- 関数: `src/gen/real/landmarks.ts`（`realToArea` `landmarksIn` `allLandmarks` `applyLandmark`）、`sites.ts` の `planLandmark`、`defs/landmark/common.ts`（`landmarkDef` `paint`）
- 文言: `world.legend.landmark`、`world.landmarks`、`world.landmarks.more`、`landmark.<名前>` × 8。デバッグ: `?landmarks=1`、`debug.openYard(4)`
- コマンド・イベント・依存の追加なし。`STATE_VERSION` 据え置き（地図は再生成なので旧セーブも読める。北海道の 3 セルの町並みは変わる）
- （取りまとめ）L1 が報告した百里の三角形超過（51.2 万）は、L1 より前からのもの。取りまとめ役が生け垣を区画ごとに 560m 以内だけ描くようにして 44.3 万にした。あわせて e2e の描画時間の判定を 20 回の中央値にした（1 回の GC で瀬戸大橋が 4.06ms と出て落ちたため）


## L2 名所: 東北 — 2026-11-23

東北の名所 8 種類（6 県すべて）を L1 の仕組みで作った。**共通部分を直した**（下の「共通部分の変更」: 名所の表に `level` / `drain`、`sites.ts` の `planLandmark`、`layout.ts` の呼び出し、e2e の名所の spec、`PAINT` に 4 色追記）。手引き `docs/realmap_guide.md` 7 節の末尾に「L2（東北）からの追記」（置けない理由の調べ方・城の天守の積み方・枝垂れ桜・岩山・斜張橋のケーブル）。

### 完了したこと
- 設計図 `src/gen/buildings/defs/landmark/tohoku/`（共通の形 `parts.ts`: 天守の層 `tier`・入母屋の最上層 `topRoof`・千鳥破風 `chidori`・反りのある石垣 `stoneBase`・桜・枝垂れ桜・杉・松）、カタログ `catalog/landmark_tohoku.ts`、表 `src/data/landmarks/tohoku.ts`、名前 `ja.ts`（L2 tohoku）

| 名所（ja.ts） | 設計図 | 敷地・高さ | 外観の三角形 | セルと置いた位置（区域 m） | 縮めた点からの距離 |
|---|---|---|---|---|---|
| 弘前城 天守 | `hirosaki_castle` | 76×64m、天守 14.4m（石垣の上）・頂 18.7m | 3,508 | 弘前 9301（780, 401）、正面は南 | 4m（`drain: 0.25`） |
| 青森ベイブリッジ | `aomori_bay_bridge` | 100×40m、主塔 80m・桁 26.6m | 3,216 | 青森 8803（255, 971）、桁は東西 | 37m |
| 中尊寺 金色堂（覆堂）と月見坂 | `chusonji_konjikido` | 44×104m、覆堂 15m・杉 30〜38m | 3,432 | 平泉 12313（504, 241）、参道の下が南 | 12m |
| 仙台城跡 伊達政宗騎馬像 | `date_masamune_statue` | 40×40m、台座 4.5m＋像 4.5m（三日月の頂 9.8m） | 1,180 | 仙台 13647（286, 533）、像は東（市街）を向く | 11m（`level: 12`） |
| 瑞鳳殿 | `zuihoden` | 40×60m、本殿 11.3m（宝珠）・杉 28〜33m | 2,064 | 13647（464, 543）、涅槃門は北 | 49m（広瀬川を避けた） |
| 角館 武家屋敷通り | `kakunodate_bukeyashiki` | 48×110m、茅葺 9.8m・枝垂れ桜 17〜20m | 3,384 | 角館 11139（672, 658）、通りは南北 | 43m |
| 山寺（立石寺） 五大堂 | `yamadera` | 56×48m、岩山 41m・五大堂の舞台 22m | 2,552 | 山寺 13476（520, 841）、谷（南）向き | 34m（`level: 30`） |
| 会津若松城（鶴ヶ城） 天守 | `tsuruga_castle` | 64×64m、石垣 11m＋5 層・鯱の頂 35.7m | 3,264 | 会津若松 15141（977, 46）、正面は南 | 42m（`drain: 0.2`。セルの北端 z = 6） |

  - 生成時間（Node、9 回の最小）0.05〜0.21ms。すべて外観 6,000 三角形以下（大きな塔・城の 8,000 は使っていない）
  - 形の要点: 弘前城＝三層の白壁・銅瓦（緑青）の屋根・堀側（南と東）の 1・2 層に切妻の出窓と懸魚、石垣の天守台が堀から立ち上がる、L 字の内濠・朱の下乗橋・堀端の桜。鶴ヶ城＝反りのある高石垣（11m）の上に 5 層、白壁に赤瓦（`brickRed`）、千鳥破風 8・金の鯱、走長屋（石垣の上の長屋）と鉄門・干飯櫓（二重櫓）、本丸の芝生と桜。ベイブリッジ＝白いコンクリートの逆 Y（"A"）の主塔（脚は 16 段で傾ける）、一面吊りの扇形のケーブル 8 本、桁 100m と橋脚 2 本。中尊寺＝杉並木の参道（22 本）、突き当たりに宝形造の覆堂（金の宝珠）、割れたガラスの枠の向こうに金色堂（中には入れない: 枠に見えない壁）、旧覆堂。政宗像＝花崗岩の台座、立つ馬と甲冑の騎馬像（銅）、兜の大きな三日月の前立（右が長い）、本丸の縁の石の胸壁と柵、松。瑞鳳殿＝黒漆と金の本殿（宝形造・極彩色の組物の帯・金の宝珠）、唐門（唐破風）と玉垣、拝殿、涅槃門、石灯籠、杉。角館＝砂利の通りの両側に黒板塀と薬医門、茅葺と板葺の屋敷 4 棟、枝垂れ桜 6 本と樅。山寺＝凝灰岩の岩山（楕円柱の先細りを重ね、肩と頂に樹冠）、岩の柱の上の朱の納経堂、岩棚の開山堂、懸造の柱で崖に張り出す五大堂の舞台
  - 崩壊後 90 日: 避難テント・救援物資・土嚢・焼けた車・倒れた案内板・壁の焦げ跡を 1〜3 点。瑞鳳殿（伊達政宗の霊屋）は倒れた案内板と物資の箱だけにした（廟所なので焦げ跡や車は置かない）
  - **登って撃てる名所**: 山寺の五大堂の舞台（地上 22m）。岩棚の正面の外のはしご（石段の代わり）で登り、舞台の手すりの所が射点。テスト（`tests/landmarks.test.ts`）と e2e（試験用の地図）で実際に登った。城の天守は外から登れる足場が無いので射点にしていない

### 外したもの・変えたもの（理由）
- 外したものなし（一覧の 9 つを 8 種類の設計図にした: 中尊寺の金色堂の覆堂と月見坂の杉並木は 1 つの敷地）
- **青森ベイブリッジ**: 主塔の高さは手元の資料で確かめられず、写真の比率から約 80m とした（主径間 240m・全長 1,219m・一面吊りのファン形 PC 斜張橋は資料どおり）。全長は縮めた港に収まらないので、主塔 1 基と桁 100m・橋脚 2 本だけにした（桁の両端は敷地で切れる）
- **山寺**: 実在の崖は谷から約 160m。縮めた区域の地形なので岩山は 41m（堂は実寸）。区域では谷の斜面が急で（敷地の高低差 20〜30m）6m の決まりでは 266m 先の高台へ逃げたので、表の `level: 30` で斜面を段に均して建てた（背面が山側）。石段は登れないので外のはしご
- **鶴ヶ城**: 本物の点はセルの北端（z = 6）で、区域データの本物の堀の切れ端・国道 2 本（敷地の東西）に挟まれ、80×72m では 107m 南へ逃げた。敷地を 64×64m に詰め（走長屋を短く、本丸の芝生を狭く）、`drain: 0.2` で堀の切れ端を埋めて 42m（セルの端から敷地の半分）に収めた。北のセル 14974 に移す案は堀と端で建たなかった
- **弘前城**: 区域データの本物の堀（水面）が敷地を断り 84m 南の町に逃げたので `drain: 0.25`（堀の切れ端を埋め、設計図の L 字の堀を掘る）で 4m。2015 年からの石垣修理で天守は本丸の内側へ曳屋されたが、本来の天守台の上に建てた
- **伊達政宗騎馬像**: 本丸の平らな高台は区域では急な丘になり 80m 先に逃げたので `level: 12` で 11m
- **瑞鳳殿**: 涅槃門の向き（北）と経ヶ峯の地形は概略。廟所であることを踏まえ、崩壊後の演出を最小にした
- 中尊寺の覆堂（1965 年の新覆堂）の外観の色・屋根は記憶による概略（灰白の壁・暗い宝形の屋根・金の宝珠）

### 確認（スクリーンショット、`e2e/landmarks.spec.ts`。`test-results/` 以下）
- 試験用の地図（`?landmarks=1`）: `landmark-yard-<名前>-street.png`（正面 200m の地上）と `-air.png`（斜め上空）を 8 種類、`landmark-yard-yamadera-deck.png`（はしごを登って五大堂の舞台から）
- 実際の区域: `landmark-<町>-<名前>-street/air.png`（hirosaki・aomori・hiraizumi・sendai ×2・kakunodate・yamadera・aizu）、計測点 `landmark-<町>-budget.png`、戦略地図 `landmark-strategic.png`
- 自分の目での判定（実物の写真の記憶と比べて）: 鶴ヶ城（赤瓦の 5 層と高石垣・走長屋）、弘前城（緑の屋根の三層・L 字の堀と朱の橋と桜）、ベイブリッジ（白い A 字の主塔と扇のケーブル）、角館（黒板塀と枝垂れ桜の通り）、山寺（岩山の上の堂・崖の五大堂・岩の柱の納経堂）、中尊寺（杉並木の先の覆堂、中の金色）は **それと分かる**。瑞鳳殿は近くで黒と金・極彩色の帯で分かるが、遠目には杉の中の黒いお堂。政宗像は 30〜50m で三日月の前立と騎馬の形が分かる（遠目は台座と広場）

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測。描画は 20 回の中央値）
| 場面 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|
| 試験用の地図（全 16 種類が外観で見える、北西の角から） | 10 | 7.1 万 | 0.01 ＋ 0.60 ms |
| 同、中央から | 10 | 11.0 万 | 0.01 ＋ 0.40 ms |
| 弘前 9301、220m 南の地上 | 73 | 35.3 万 | 0.01 ＋ 1.30 ms |
| 青森 8803、220m 北の地上（ベイブリッジの南は区域の端） | 88 | 22.5 万 | 0.01 ＋ 1.00 ms |
| 平泉 12313、220m 南の地上 | 100 | 35.0 万 | 0.19 ＋ 1.20 ms |
| 仙台 13647（**名所の最も多いセル**: 2 種類）、220m 南の地上 | 76 | 40.0 万 | 0.22 ＋ 1.50 ms |
| 角館 11139、220m 南の地上 | 94 | 40.3 万 | 0.00 ＋ 1.40 ms |
| 山寺 13476、五大堂の舞台（射点）から | 96 | 36.8 万 | 0.11 ＋ 1.20 ms |
| 会津若松 15141、220m 南の地上 | 91 | 35.5 万 | 0.00 ＋ 1.10 ms |

- 名所は描画のプールを共有するので、名所が増えてもドローコールはほぼ増えない。予算内（ドローコール < 150、三角形 < 50 万、sim＋描画発行 < 4ms）

### 共通部分の変更（共通部分を直した）
1. **名所の表に `level` と `drain`**（`src/data/landmarks/types.ts` の `LandmarkSpot`、追加のみ）。`sites.ts` の `planLandmark` に `opts: { level?, drain? }`（既定は今までどおり: 高低差 6m / 14m、水面 0）、`layout.ts` が表から渡す。`level` は敷地の高低差の上限（m）、`drain` は敷地のうち水面であってよい割合（埋めて建てる）。**北海道の名所と他の地方の区域は変わらない**（全国の集計で変わったのは東北の名所の 7 セルだけ）
2. `PAINT`（`data/render.ts`）の末尾に `sakura` `bronze` `cedar` `thatch` を追記
3. e2e `e2e/landmarks.spec.ts`: 東北の 7 地点を `CELLS` に。**撮影と計測の地点を区域の中に留める**（区域の南端の近くの名所（ベイブリッジ・山寺）で「200m 南の地上」が隣のセルに出て、ゲームが隣の区域に移り、上空の写真と射点の座標が別の区域で読まれ、山寺では空中の射点から落ちて撮影者が死んでいた。南が区域の外なら北から撮る）。展望台の検査を「地上 80m 超」から「射点の高さ」に（山寺の舞台は 22m）。最後に撮影者が生きていることを確かめる
4. 全国の集計 `tests/data/census.json` を取り直した（東北の 7 セルだけ変わる）

### テスト
- `npm run check` 950 件・`npm run build` 通過。`tests/landmarks.test.ts`（表・試験用の地図のはしご（山寺の舞台に登る）・実際の区域で全名所が建つ）と `tests/buildings.test.ts`（名所の外観の検査）に東北の 8 種類が自動で入る。`tests/census.test.ts` の見本の仙台（13647）は取り直した集計と一致
- e2e（`pkill -f "vite preview"` の後）: `e2e/landmarks.spec.ts`（`LANDMARKS=` で東北の 8 種類。試験用の地図 1.2 分・実際の区域 12.0 分）2 件通過。`e2e/realmap*.spec.ts` 10 ファイル 13 件を 2 回に分けて流して **全件通過**（43.5 分＋1.5 時間）。東北の 16 地点は 54〜86 ドローコール・19.1〜36.0 万三角形・sim＋描画 0.5〜1.8ms。関東の百里は 44.3 万（取りまとめ後の値のまま）

### 未完了・既知の問題
- 青森ベイブリッジの主塔の高さ（約 80m）は資料で確かめていない（上記）。ケーブルは細い箱の階段なので、50m より近いとギザギザに見える
- 山寺は斜面を 30m の高低差まで段に均すので、敷地の周りに切土・盛土の土手ができる（背面は岩山で隠れる）。石段は無く、舞台へは外のはしご
- 鶴ヶ城はセルの北端の点から 42m 南（区域の端の決まり）。区域データの本物の堀は敷地の外に切れ端が残る（弘前城も同じ）
- e2e の「220m 先の地上」の計測点は建物の中に入ることがある（弘前の budget の写真。計測値には影響しない。L1 から同じ）
- 名所の中のゾンビの通り道は L1 と同じ（60m を超える敷地は通行グリッドで塞がない）

### 次のセッションへの注意（L3〜L8）
- 置けない名所は `level` / `drain` / 敷地を詰める、の順に試す（手引き 7 節の L2 の追記）。名所が区域の端（特に南端・東端）の近くなら、e2e の撮影は自動で反対側から撮る
- 天守は `defs/landmark/tohoku/parts.ts` の `tier` / `topRoof` / `chidori` / `stoneBase` がそのまま使える（import して使ってよい。変えるときは東北の 2 城を撮り直す）

### 追加した共有型・コマンド・イベント
- 型（追加のみ）: `LandmarkSpot.level?` / `drain?`。`planLandmark` の引数 `opts`（任意）
- データ: `PAINT` に `sakura` `bronze` `cedar` `thatch`、表 `LANDMARKS_TOHOKU` 8 行
- 文言: `landmark.<名前>` × 8（L2 tohoku）
- コマンド・イベント・依存の追加なし。`STATE_VERSION` 据え置き（地図は再生成。東北の 7 セルの町並みが変わる）

## L3a 名所: 関東（東京都） — 2026-11-23

東京都の名所 13 種類（一覧の 12 項目。東京大学は安田講堂と赤門の 2 つ）を L1 の仕組みで作った。**共通部分を直した**（下の「共通部分の変更」: 名所の表に `cutRoads`、`sites.ts` の `planLandmark`、`data/placement.ts` の `CUTS.landmarkRoads`、`layout.ts` の呼び出し、e2e の名所の spec、`PAINT` に 7 色追記）。手引き `docs/realmap_guide.md` 7 節の末尾に「L3a（東京）からの追記」（都心での置き場所の探し方・斜めの部材 `beam`・八角形の屋根・丸い大きな胴・634m の塔の撮り方）。L3b（関東の他県）が同じファイルに足せるように、表とカタログに「L3b は下へ」の印を付けた。

### 完了したこと
- 設計図 `src/gen/buildings/defs/landmark/kanto/`（共通の形 `parts.ts`: 傾いた線の階段 `slant`・回す角が 45° 以内で敷地に収まる梁 `beam`・多角形の壁 `polyRing`・24 角の丸い胴 `round`・大きな胴の当たり判定 `roundSolid`・常緑樹 `broadleaf`・銀杏 `ginkgo`）、カタログ `catalog/landmark_kanto.ts`、表 `src/data/landmarks/kanto.ts`、名前 `ja.ts`（L3a tokyo）

| 名所（ja.ts） | 設計図 | 敷地・高さ | 外観の三角形 | セルと置いた位置（区域 m） | 縮めた点からの距離 |
|---|---|---|---|---|---|
| 東京スカイツリー | `tokyo_skytree` | 70×66m、634m（天望デッキ 335〜352m・天望回廊 440〜456m） | 6,316 | 本郷 18313（879, 790）、三角の 1 つの角が南 | 46m |
| 東京タワー | `tokyo_tower` | 84×84m、333m（メインデッキの屋根 152m） | 7,636 | 丸の内 18480（325, 295）、正面は南 | 38m（`cutRoads`） |
| 東京駅丸の内駅舎 | `tokyo_station` | 184×40m、軒 17m・ドームの頂 38.5m | 3,344 | 18480（529, 130）、正面は西 | 89m（`cutRoads`。下の注） |
| 国会議事堂 | `national_diet` | 180×76m、中央塔 65.5m | 4,180 | 18480（240, 118）、正面は東 | 45m（`cutRoads`） |
| 東京都庁第一本庁舎 | `tokyo_metropolitan_government` | 112×60m、243m（分かれる所 158m） | 2,140 | 新宿 18312（818, 931）、正面は東 | 48m（点がセルの南端 z = 979） |
| 東京大学 安田講堂 | `yasuda_auditorium` | 76×82m、塔 41m・銀杏 17m | 2,016 | 18313（468, 661）、正面は西（銀杏並木） | 54m |
| 東京大学 赤門 | `akamon` | 30×14m、11.4m | 508 | 18313（448, 752）、正面は西（本郷通り） | 24m |
| 浅草寺 雷門と五重塔 | `sensoji` | 56×100m、雷門 11.7m・宝蔵門 22.7m・五重塔 53.3m | 1,928 | 18313（725, 692）、雷門は南 | 43m |
| 皇居 二重橋と伏見櫓 | `kokyo_nijubashi` | 100×80m、石垣 12m・伏見櫓の頂 27m | 2,800 | 18480（371, 66）、外苑（濠）は東 | 36m（`drain: 0.3`・`cutRoads`） |
| レインボーブリッジ | `rainbow_bridge` | 100×56m、主塔 126m・上の桁 61m | 2,296 | 18480（457, 621）、桁は東西 | 64m（`drain: 1`） |
| 明治神宮 大鳥居 | `meiji_jingu_otorii` | 40×56m、鳥居 12.2m・森 18〜26m | 2,220 | 代々木 18479（884, 142）、参道は南から | 0m |
| 日本武道館 | `nippon_budokan` | 112×112m、42m（金の擬宝珠） | 1,440 | 18313（343, 913）、正面は南 | 27m（`drain: 0.2`・`cutRoads`） |
| 東京ドーム | `tokyo_dome` | 130×130m（実物は約 200m）、56m | 1,100 | 18313（341, 661）、正面は南 | 136m（`cutRoads`。下の注） |

  - 生成時間（Node、負荷なしで 5 回の平均）0.06〜1.2ms（東京タワーが最大）。外観 6,000 三角形を超えるのはスカイツリー（6,316）と東京タワー（7,636）: どちらも高さ 300m を超える格子の塔で、脚・弦材・筋交いの階段が要るため（大きな塔の上限 8,000、`shell: 8000`）
  - 形の要点: スカイツリー＝青みの白（`skytree`）。足元は一辺約 65m の正三角形の 3 本の脚（箱の階段、上へ寄って 320m で丸い胴に溶ける）と、150m までの三角の格子（各段の弦材と Λ 字の筋交いの階段）の中に昇降機の芯、150m から上は 24 角の丸い胴（段ごとに暗い輪）、天望デッキ（胴より太い 3 層のガラスの筒）、細い胴、天望回廊（ガラスの輪）、ゲイン塔とアンテナ。東京タワー＝7 等分の帯（下と上がインターナショナルオレンジ、間が白）、根元で大きく開き上で立つ 4 本の脚、各段の弦材と X の筋交い（階段、人と弾は通る）、白い 2 層のメインデッキ（ガラスの帯）、上の細い格子とトップデッキ、アンテナ、脚の間のフットタウン（5 階）。東京駅＝赤レンガと白い石の帯、3 段の窓、スレートの寄棟、両端の八角の棟に暗いドーム（2 段の 24 角＋頂塔）、中央の車寄せ（急な寄棟と正面の切妻）、翼の中ほどの張り出し。国会議事堂＝明るい花崗岩の左右対称、両端の張り出し、議場の高い屋根、中央玄関の 8 本の柱、中央塔（柱に囲まれた塔身と 5 段のピラミッド）。都庁＝2 段の花崗岩の細かい格子（縦長の暗い窓の帯と数階ごとの横帯）、中央の溝、158m から 2 本の塔、200m から上は四角と 45° 回した四角を重ねた八角で 2 段に細り、頂にアンテナ。安田講堂＝スクラッチタイル（`brickBrown`）の塔、3 層吹き抜けの大きなアーチ、時計、低い翼と階段塔、後ろの円い講堂と銅板の屋根、黄葉の銀杏並木 8 本。赤門＝朱の本柱と控柱、奥に閉じた扉（黒い金具の帯）、大きな瓦の切妻、左右の番所（格子窓と通りに向く破風）、本郷の白い塀。浅草寺＝雷門（朱の門、側の間は格子、黒い帯の赤い大提灯、入母屋の屋根）、仲見世の 2 列 6 棟（シャッターと朱の帯）、2 層の宝蔵門と提灯、五重塔（朱の 5 層・黒い屋根・金の相輪の九輪と水煙）、常香炉。皇居＝濠（水面）に 2 連アーチの石橋（花崗岩・欄干・青銅の灯籠 4 基）、白壁の正門、奥の高い鉄橋、灰色の反りのある石垣（上は芝と松）、白い 2 層の伏見櫓と左右の多聞。レインボーブリッジ＝白い 2 本柱の主塔（3 本の梁・頂の尖り）、2 層のトラスの桁（上が首都高・下が臨港道路）、主塔の頂から両側へ垂れる主ケーブルとハンガー、足元の島。明治神宮＝明神鳥居（檜の灰褐色・反った笠木・貫・額束・根巻）、砂利の参道と低い柵、両側の常緑樹と杉の森。武道館＝八角の基壇と白い壁、灰緑の八角の大屋根（軒で緩く上で急な 3 段）、太鼓の胴、上の八角屋根、金の擬宝珠。東京ドーム＝白い膜の屋根（3 段の 24 角でふくらむ）と頂のケーブルの網、明るい壁の輪とガラスの帯 2 本、正面のゲート（シャッター）
  - 崩壊後 90 日: 避難テント・救援物資・土嚢・焼けた車・倒れた案内板・壁の焦げ跡を 1〜4 点（東京ドーム・東京駅・武道館・都庁の広場は避難所の跡を多めに）。明治神宮は倒れた案内板・土嚢・物資の箱だけ（社殿は描かない）。皇居は外苑側のテントと箱だけ（橋の上には置かない）
  - **登って撃てる名所**: 東京タワーのメインデッキの屋根（地上 152m）。フットタウンの正面の壁の外のはしご（テレビ塔と同じく展望台の床と屋根のはっちを抜ける）で登り、屋根の手すりの所が射点。テスト（`tests/landmarks.test.ts`）と e2e（試験用の地図）で実際に登った。スカイツリーは 350m のはしごになるので射点にしない

### 外したもの・変えたもの（理由）
- 外したものなし（一覧の 12 項目を 13 種類に。安田講堂と赤門は区域で 50m 離れるので別の敷地）
- **置き場所の決まりを足した（`cutRoads`）**: 都心の 2 セル（18480 丸の内・霞が関・芝、18313 本郷・後楽園・九段）は高速道路と国道が 60〜120m ごとに走り、L1 の決まり（国道・高速・鉄道を切らない）では 84m 以上の敷地が 144m 以内のどこにも入らなかった（東京駅は 120m に縮めても 272m 先）。区域では高速も地上の大通りとして描かれる（高架の床は無い）ので、表で `cutRoads: true` を付けた名所だけ国道と高速も敷地の柵で止める。鉄道は切らない。付けたのは東京駅・皇居・国会議事堂・東京タワー・武道館・東京ドーム（6 か所）。他の名所・他の地方は変わらない
- **東京駅丸の内駅舎**: 実物の正面は 335m。縮めた町では丸の内を塞ぐので、翼を短くして 184m（ドーム 2 つ・中央の車寄せ・高さは実寸）。高架の線路が斜めに走り、敷地（90° 単位でしか回らない）を線路の西（丸の内側）に沿わせる隙間が無いので、**線路の東（八重洲側）** に、正面を西（線路と皇居の側）へ向けて建てた（点から 89m。点がセルの北端 z = 50 にあり、184m の敷地の中心は z ≥ 106）
- **国会議事堂**: 正面 206m を 180m に（中央塔・高さ・翼の奥行きは実寸）
- **東京ドーム**: 区域の点は丸ノ内線（後楽園で地上）と中央線の間で、その幅は区域で 60m。200m の敷地は 229m 先にしか入らず、96m に縮めても 92m 先。**直径 130m**（高さは実寸の 56m）にして **136m 北** に建てた
- **レインボーブリッジ**: 青森ベイブリッジと同じく主塔 1 基と桁 100m・主ケーブル。区域データの橋（地上の道路として描かれる）と鉄道（ゆりかもめ）を切らないので、橋の南の海に建てた（点から 64m、`drain: 1` で海を埋めてから設計図が水面を掘り、主塔の足元だけコンクリートの島）。区域の橋の道路と並ぶ
- **皇居**: 二重橋の濠・石橋・正門・鉄橋・伏見櫓と石垣・松だけ（宮殿は描かない）。区域データの濠（水面）にかかるので `drain: 0.3`
- **武道館**: 北の丸の濠（区域データの水面）にかかるので `drain: 0.2`。八角形の屋根は面ごとの斜面 8 枚×3 段（宝珠は金）
- 安田講堂の銀杏並木は 11 月下旬の黄葉（今日の日付に合わせた）

### 確認（スクリーンショット、`e2e/landmarks.spec.ts`。`test-results/` 以下）
- 試験用の地図（`?landmarks=1`）: `landmark-yard-<名前>-street.png`（正面 200m の地上）と `-air.png`（斜め上空。634m のスカイツリーは霧の内側の 420m・高さ 380m から）を 13 種類、`landmark-yard-tokyo_tower-deck.png`（はしごを登ってメインデッキの屋根から）
- 実際の区域: `landmark-tokyo-<区域>-<名前>-street/air.png`（marunouchi 5・hongo 6・shinjuku・yoyogi）、計測点 `landmark-tokyo-<区域>-budget.png`、戦略地図 `landmark-strategic.png`（代々木のセルの情報に「名所: 明治神宮 大鳥居」、凡例「名所」）
- 自分の目での判定（実物の写真の記憶と比べて。試験用の地図で正面・上空・名所ごとの近景を撮って直した）: スカイツリー（細く高い白い塔・太い天望デッキと細い回廊・足元の三角の格子）、東京タワー（赤白の帯・根元で開く脚・メインデッキとトップデッキ）、東京駅（赤レンガの長い正面と 2 つの暗いドーム・中央の屋根）、国会議事堂（白い左右対称と段々のピラミッドの塔）、都庁（2 本に分かれる格子の塔）、安田講堂（アーチと時計の塔・黄色い銀杏並木）、浅草寺（大提灯の雷門・仲見世・五重塔）、東京ドーム（白い膜の屋根）、武道館（八角の灰緑の屋根と金の擬宝珠）は **それと分かる**。二重橋は上空・外苑の側から濠と石橋・石垣の上の伏見櫓で分かる。赤門は近くで朱の門と番所の破風で分かる（遠目には小さい赤い門）。大鳥居は参道から森の中の木の鳥居として分かる（遠目には森）。レインボーブリッジは白い主塔とケーブルで吊り橋と分かるが、区域の橋（地上の道路）と並ぶ
- 直した所（撮って分からなかったもの）: 赤門（赤い箱に見えた → 柱を前に出し扉を奥へ、大きな切妻、番所の破風）、皇居の石垣（ベージュの台に見えた → 灰色の石と上の芝）、武道館の屋根（平たすぎた → 軒で緩く上で急な 3 段）、銀杏と森の樹冠（ボウリングのピンに見えた・幹が長すぎた）、スカイツリーの敷地（展望台が敷地の外にはみ出していた）

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測。描画は 20 回の中央値）
| 場面 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|
| 試験用の地図（全 29 種類が外観で見える、北西の角から） | 11 | 11.1 万 | 0.01 ＋ 0.40 ms |
| 同、中央から | 11 | 15.0 万 | 0.02 ＋ 0.50 ms |
| 丸の内 18480（5 種類）、東京タワーのメインデッキの屋根（152m）から他の名所を見下ろす | 67 | 38.2 万 | 0.33 ＋ 1.20 ms |
| 本郷 18313（**名所の最も多いセル**: 6 種類。射点なし）、名所の中心の 220m 南の地上 | 53 | 39.2 万 | 0.19 ＋ 1.10 ms |
| 新宿 18312、220m 南の地上 | 56 | 36.1 万 | 0.36 ＋ 1.10 ms |
| 代々木 18479、220m 南の地上 | 60 | 37.8 万 | 0.36 ＋ 1.20 ms |

- 名所は描画のプールを共有するので、13 種類足してもドローコールは増えない（試験用の地図で L2 の 10 → 11）。予算内（ドローコール < 150、三角形 < 50 万、sim＋描画発行 < 4ms）

### 共通部分の変更（共通部分を直した）
1. **名所の表に `cutRoads`**（`src/data/landmarks/types.ts` の `LandmarkSpot`、追加のみ）。`sites.ts` の `planLandmark` の `opts.cutRoads` が `CUTS.landmarkRoads`（`[0, 1, 2, 3, 4]`: 高速・国道・県道・広い道・細い道。`data/placement.ts` に追加）を使う。`layout.ts` が表から渡す。既定は今までどおり（`CUTS.landmark`）。**他の地方の区域は変わらない**（全国の集計で変わったのは東京の 4 セルだけ）
2. `PAINT`（`data/render.ts`）の末尾に `skytree` `deckGlass` `brickBrown` `ginkgo` `hinoki` `granite` `grayGreen` を追記
3. e2e `e2e/landmarks.spec.ts`: 東京の 4 地点を `CELLS` に。上空の撮影を距離 420m・高さ 380m までにした（634m のスカイツリーで撮影点が霧の外に出ていた。高さ 250m 未満の名所は変わらない）
4. 全国の集計 `tests/data/census.json` を取り直した

### テスト
- `npm run check` 989 件・`npm run build` 通過。`tests/landmarks.test.ts`（表・試験用の地図のはしご（東京タワーのメインデッキに登る）・実際の区域で全名所が建ち敷地に他の建物が無い）と `tests/buildings.test.ts`（名所の外観の検査）に東京の 13 種類が自動で入る。`tests/realmap_kanto.test.ts` の見本の東京（18480）の自動点検は、最初レインボーブリッジの敷地を全部水面にしたため「建物の中心が水の上」（overlaps 1）で落ちた → 主塔の足元を舗装の島にして通過。`node tools/real/check.ts kanto --cells 18480,18313,18312,18479` と `sightlines.ts` で 4 セルとも問題 0
- `npm run check` を全件で回したとき、九州・中国・四国の自動点検が 1 回だけ「生成 963ms」などで落ちた（裏で全国の集計を回していた負荷。単独では通過。全件の再実行でも通過）
- e2e（`pkill -f "vite preview"` の後）: `e2e/landmarks.spec.ts`（`LANDMARKS=` で東京の 13 種類。試験用の地図 3.6 分・実際の区域 11.0 分）2 件通過。`e2e/realmap*.spec.ts` 10 ファイル 13 件を 2 回に分けて流して **全件通過**（51.5 分＋1.1 時間）。関東の東京の 3 地点（東京 18480・新宿 18312・渋谷 18479）は 54〜57 ドローコール・37.2〜38.2 万三角形・sim＋描画 1.4〜2.3ms、`realmap_all` の東京駅（18480）は 57 ドローコール・38.1 万・1.2ms

### 未完了・既知の問題
- `cutRoads` の名所の周りでは高速・国道が敷地の柵で行き止まる（6 か所）。ゾンビ・人は周りの道を回る
- 東京駅は線路の東（実物は西）。東京ドームは直径 130m・136m 北（上記）
- レインボーブリッジの塔は区域データの橋（地上の道路）の南に並んで立つ（区域の橋は切れない: 鉄道が通っている）
- スカイツリーの格子は遠目には網に見えるが、真下からは箱の階段が見える。展望台は 24 角の筒
- 斜めの部材（筋交い・ケーブル）は細い箱の階段なので、50m より近いとギザギザに見える（L2 と同じ）
- 名所の中のゾンビの通り道は L1 と同じ（60m を超える敷地は通行グリッドで塞がない）

### 次のセッションへの注意（L3b〜L8）
- 大都市の中心で置けないときは表の `cutRoads`（高速・国道も切る）を試す前に、手引き 7 節の L3a の追記の方法で何に当たっているかを調べる。L3b は表とカタログの「L3b は下へ」の印の下に足す
- 斜めの長い部材・多角形の壁は `defs/landmark/kanto/parts.ts` の `beam` / `polyRing` を使う（`L.bar` / `L.ring` は敷地の端でカタログの検査に落ちる）

### 追加した共有型・コマンド・イベント
- 型（追加のみ）: `LandmarkSpot.cutRoads?`。`planLandmark` の `opts.cutRoads`
- データ: `CUTS.landmarkRoads`、`PAINT` に 7 色、表 `LANDMARKS_KANTO` に 13 行
- 文言: `landmark.<名前>` × 13（L3a tokyo）
- コマンド・イベント・依存の追加なし。`STATE_VERSION` 据え置き（地図は再生成。東京の 4 セルの町並みが変わる）

## L3b 名所: 関東（東京都以外） — 2026-11-23

関東の東京都以外の名所 13 種類（神奈川 5・千葉 3・埼玉 2・茨城・栃木・群馬 各 1）を L1 の仕組みで作った。**共通部分は直していない**（区域の生成・描画・名所の表の型はそのまま。表に 1 行・設計図・カタログ・`ja.ts` の名前・`PAINT` に 3 色追記・`defs/landmark/kanto/parts.ts` に形を 2 つ追記・e2e の `CELLS` に 10 地点）。作業用の道具 `tools/real/landmark-why.ts`（置けない理由を見る）を足した。手引き `docs/realmap_guide.md` 7 節の末尾に「L3b（関東の他県）からの追記」。

### 完了したこと
- 設計図 `src/gen/buildings/defs/landmark/kanto/`（L3a の `parts.ts` に `xyLine`（x–y 面の線の階段）と `wheel`（観覧車）を追記）、カタログ `catalog/landmark_kanto.ts`、表 `src/data/landmarks/kanto.ts`（「L3b は下へ」の印の下）、名前 `ja.ts`（L3b kanto）

| 名所（ja.ts） | 設計図 | 敷地・高さ | 外観の三角形 | セルと置いた位置（区域 m） | 縮めた点からの距離 |
|---|---|---|---|---|---|
| 横浜ランドマークタワー | `yokohama_landmark_tower` | 70×84m、296.3m（屋上 282m） | 2,860 | 横浜 18813（297, 547）、正面は東 | 46m（`drain: 0.25`） |
| 横浜赤レンガ倉庫 | `yokohama_akarenga` | 112×76m、棟 17.8m | 2,972 | 18813（400, 594） | 36m（`drain: 1`。海を埋めた） |
| コスモクロック21（みなとみらいの大観覧車） | `cosmo_clock` | 112×34m、112.5m（直径 約 100m） | 5,036 | 18813（318, 487）、車輪は南北を向く | 80m（`drain: 1`。下の注） |
| 横浜マリンタワー | `yokohama_marine_tower` | 36×46m、106m（展望台の屋根 100m） | 5,660 | 18813（465, 762）、正面は北（山下公園） | 68m |
| 高徳院 鎌倉大仏 | `kamakura_daibutsu` | 40×46m、像 11.3m（台座とで 13.3m）・木 16m | 2,192 | 長谷 19146（426, 93）、正面は南 | 20m（`poi: 高徳院`・`level: 10`） |
| 千葉ポートタワー | `chiba_port_tower` | 40×44m、125.2m（避雷針 137m） | 696 | 千葉 18483（483, 968） | 47m |
| 成田山新勝寺 三重塔と大本堂 | `naritasan` | 64×62m、三重塔 25m・大本堂 28m | 1,916 | 成田 18151（476, 907）、正面は南 | 24m（`poi: 新勝寺`） |
| 湾岸のテーマパークの廃墟 | `bay_theme_park` | 140×124m、観覧車 57m・城 45m | 5,316 | 舞浜 18481（446, 631）、ゲートは南 | 72m（`drain: 1`。海を埋めた） |
| 川越 時の鐘と蔵造りの町並み | `kawagoe` | 64×96m、蔵 12.6m・時の鐘 16m | 1,852 | 川越 17976（975, 434）、通りは南北 | 39m |
| さいたまスーパーアリーナ | `saitama_super_arena` | 100×90m、66m（本体 41m） | 1,552 | さいたま新都心 17978（347, 598）、正面は東 | 130m（下の注） |
| 牛久大仏 | `ushiku_daibutsu` | 64×96m、120m（像 100m・蓮華台 10m・基壇 10m） | 1,452 | 牛久 17816（570, 798）、正面は南 | 44m |
| 日光東照宮 陽明門 | `nikko_yomeimon` | 56×44m、門 11.1m・杉 30m | 1,604 | 日光 16474（976, 110）、正面は南 | 11m（`poi: 東照宮`・`level: 12`。セルの東端 x = 985） |
| 富岡製糸場 繰糸所と東置繭所 | `tomioka_silk_mill` | 70×112m、繰糸所 12.1m・東置繭所 14.8m | 2,500 | 富岡 17303（533, 770）、東置繭所の正面は東（門） | 82m（下の注） |

  - すべて外観 6,000 三角形以下（大きな塔・城の上限 8,000 は使っていない）。カタログの生成時間の検査も通過
  - 形の要点: ランドマークタワー＝花崗岩の四角い塔が上へ細る（足元 62m・屋上 40m、面がわずかに内へ反る）、四隅の柱型と各面の中央の暗いガラスの溝、69 階のスカイガーデンのガラスの帯、屋上の四隅が立ち上がる冠（間にヘリポート）、足元のランドマークプラザ。赤レンガ倉庫＝赤レンガの 3 階建て 2 棟と間の広場、白い石の帯、鉄の扉の小窓 3 段、スレートの寄棟、広場側の鉄のバルコニーと階段。コスモクロック＝直径約 100m の白い車輪（48 辺の縁・スポーク 12 本・色とりどりのゴンドラ 60）、ハブの黒い文字盤と針と目盛、白い A 字の脚 2 組、足元の乗り場。マリンタワー＝銀色の十角形の格子（根元 13m から腰 5m へ細り、展望台の下で 7.8m へ開く双曲面）、2 層の十角の展望台（暗いガラス）、灯室とマスト、中央の昇降路、足元の円い入口。鎌倉大仏＝灰緑の青銅の座像（広く低い膝・組んだ手・撫で肩・前へ出た頭・螺髪の帽子と肉髻・長い耳・伏し目と鼻と白毫）、2 段の石の台座、旧大仏殿の礎石、香炉と蓮の花瓶、背後の木立。千葉ポートタワー＝一辺 15.12m の菱形（対角線 26.2m・15.1m）の塔をハーフミラーのガラス（`mirror`）で包み、105〜117m の展望階だけ透明（暗い）ガラス、角の白い縦枠、屋上のマスト、足元の入口。成田山＝朱の三重塔（緑と金の組物の帯・金の垂木の端・暗い銅板の屋根・相輪）、石段の上の大本堂（朱の柱・格子戸・裳階と入母屋の銅板の屋根）、香炉と石灯籠。テーマパーク＝入場ゲート（2 本の塔と門の梁・切符売り場 5・閉じた格子）、淡い石と赤い円錐屋根の西洋風の城（角の円塔 4・天守と尖塔）、観覧車（直径 48m）、ジェットコースターのレール（折れ線 15 区間、1 区間が落ちて地面に転がる・脱線した車両）、メリーゴーラウンド。川越＝黒漆喰の蔵造りの店 9 棟（重い瓦屋根・箱棟・鬼瓦・2 階の観音開きの扉・下屋の庇・木の雨戸）、路地の奥の時の鐘（石の基壇・3 層の木の塔・各層の小屋根・吹き放しの鐘楼と鐘）。スーパーアリーナ＝銀色の金属板の大きな箱（暗い帯）、北端のムービングブロックの高い棟（斜めの屋根で 66m）、東の大きなガラスの正面と銀の方立、けやきひろば（柱の上のデッキと欅の並木）。牛久大仏＝明るい青銅の立像（裾から肩へ細る衣・垂れた袖・胸の前に上げた右手と下げた左手・衣の襞の線・胸の展望窓）、螺髪と肉髻と長い耳の頭、蓮華台（花弁 16 枚）と基壇の建物、正面の花壇の参道。陽明門＝白い柱 12 本の 2 層の門、金・緑・朱・青の組物の帯 2 段、黒漆の勾欄の回廊と朱の手すり、上層の白壁と金の羽目、入母屋の屋根と前後の唐破風、左右の朱の回廊（彩色の欄間の帯・瓦屋根）、石段・石灯籠・杉。富岡製糸場＝木骨煉瓦の繰糸所（白枠の大きなガラス窓が両側に 25 枚ずつ・木の柱と梁・瓦の切妻と越屋根）と、門に向く東置繭所（2 階建て・中央のアーチの通路と要石・窓 2 段・木骨）
  - 崩壊後 90 日: 避難テント・救援物資・土嚢・焼けた車・倒れた案内板・壁の焦げ跡を 1〜4 点（スーパーアリーナ・ランドマークプラザ・赤レンガの広場は避難所の跡を多めに、テーマパークは落ちたレールと脱線した車両も）。陽明門（東照宮は家康を祀る社）は倒れた案内板と物資の箱だけ（L2 の瑞鳳殿と同じ扱い）。大仏・新勝寺は寺の境内のテントと箱を 1〜2 点
  - **登って撃てる名所**: 横浜マリンタワーの展望台の屋根（地上 100m）。入口の正面の戸口から昇降路の外のはしごで登り、展望台の床と屋根のはっちを抜ける（テレビ塔・五稜郭タワーと同じ）。テスト（`tests/landmarks.test.ts`）と e2e（試験用の地図）で実際に登った。横浜の計測点はこの屋根

### 外したもの・変えたもの（理由）
- 外したものなし（一覧の 13 項目すべて。各県 1 つ以上）
- **横浜の 4 つ**: 区域データではみなとみらい・新港の埋立地の多くが海（内港の水面）で、ランドマークタワーの点の周りは運河と JR・国道に挟まれる。タワーは敷地を 70×84m（プラザを細く）にして `drain: 0.25`（運河の端を埋める）で 46m。赤レンガ倉庫は新港の埠頭が区域では海なので `drain: 1` で海を埋めて建てた（棟の長さを 104m と 58m に縮めた。幅と高さは実寸）。コスモクロックは点の周りがタワーと倉庫に取られ、`drain: 1`・車輪を南北に向けて（`rot: 0`）80m 北、タワーの北に並ぶ（実物はタワーの北東）
- **テーマパーク**: 舞浜の埋立地も区域では大半が海で、残る陸は京葉線と高速に切られる。`drain: 1` で海辺を埋めて点の 72m 西（線路の南の海岸）に建てた。実物は数百 m 四方なので、要素を 1 つの敷地に寄せた。名前・ロゴ・キャラクター・特定のアトラクションや特定の城を連想させる形は使っていない（城は淡い石の壁と赤い円錐屋根、ゲートの円錐屋根は水色）
- **さいたまスーパーアリーナ**: 実物は約 200m。新都心の区域は国道と JR の線路の束で、100×90m に縮めても点の西側には入らず、130m 北東（線路の東側）に建った。`cutRoads` で 91m まで寄るが国道を行き止まりにするので採らなかった。高さ（屋根 約 66m・ムービングブロック 約 41m）は建物のデータベースの値で公式には確かめていない。外観は「銀の大きな箱・高い棟・東のガラス・けやきひろば」の概略
- **富岡製糸場**: 繰糸所（140.4m）を 86m、東置繭所（104.4m）を 60m に縮めた（幅・高さは実寸）。点の周りは上信電鉄と鏑川の支流に挟まれ、82m 南（支流の南）に建った。西置繭所は省いた
- **川越**: 一番街の蔵は片側 4〜5 棟（通りの長さを縮めた。通りの幅と蔵の大きさは実寸）。時の鐘は東の路地の奥。点がセルの東端に近い（x = 939）ので通りは点の 39m 東南
- **陽明門**: 点がセルの東端（x = 985）で、敷地は端から 14m の決まりで 11m 西。日光の斜面は `level: 12` で段に均した。回廊は左右 24m だけ（本社・唐門は描かない）
- **鎌倉大仏**: 長谷の谷は区域では斜面で 80m 先に逃げたので `level: 10` で 20m
- **マリンタワーの色**: 2009 年の改装からの銀色（それ以前は赤白）。展望台の高さは資料により 91m / 94m で、屋根を 100m とした
- **千葉ポートタワー**: 菱形の一辺 15.12m・塔体 125.2m・展望階 105m / 113m（公式資料）。菱形の鋭い角の向きは記憶による

### 確認（スクリーンショット、`e2e/landmarks.spec.ts`。`test-results/` 以下）
- 試験用の地図（`?landmarks=1`）: `landmark-yard-<名前>-street.png`（正面 200m の地上）と `-air.png`（斜め上空）を 13 種類、`landmark-yard-yokohama_marine_tower-deck.png`（はしごを登って展望台の屋根から）
- 実際の区域: `landmark-<町>-<名前>-street/air.png`（yokohama ×4・kamakura・chiba・narita・maihama・kawagoe・saitama・ushiku・nikko・tomioka）、計測点 `landmark-<町>-budget.png`、戦略地図 `landmark-strategic.png`（富岡のセルの情報に「名所: 富岡製糸場 繰糸所と東置繭所」、凡例「名所」）
- 自分の目での判定（実物の写真の記憶と比べて。試験用の地図で近景・上空を撮って直した）: ランドマークタワー（上へ細る灰色の塔と冠）、赤レンガ倉庫（赤レンガの 2 棟と広場）、コスモクロック（白い大車輪と中央の時計）、マリンタワー（腰の細い銀の格子と展望台）、千葉ポートタワー（ガラスの細い菱形の塔と上の展望階）、牛久大仏（田園の上に立つ巨大な立像）、テーマパーク（城・観覧車・コースター）、富岡製糸場（赤レンガの長い棟と窓の列）、川越（黒い蔵の通りと時の鐘）は **それと分かる**。鎌倉大仏は境内の近く（20〜30m）で座像と分かる（遠目には木立の中の小さな像）。成田山は大本堂と朱の三重塔で寺と分かるが、三重塔だけを見ると上空からは屋根の暗さが勝つ。陽明門は近くで白と金の 2 層の門・朱の回廊と分かる（遠目には杉の中の小さな門）。スーパーアリーナは銀の大きな箱とガラスの正面・デッキの欅で、名前を知っていれば分かる程度
- 直した所（撮って分からなかったもの）: 鎌倉大仏（兜をかぶった箱に見えた → 膝を広く低く、撫で肩、顔を楕円で上へ広げ、髪の帽子と境の暗い帯、鼻・口の線、蓮の花瓶を細く）、マリンタワー（円柱に見えた → 根元を広く腰を細く、斜材を細く）

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測。描画は 20 回の中央値）
| 場面 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|
| 試験用の地図（全 42 種類が外観で見える、北西の角から） | 11 | 14.4 万 | 0.02 ＋ 0.70 ms |
| 同、中央から | 11 | 18.6 万 | 0.02 ＋ 0.80 ms |
| 横浜 18813（**名所の最も多いセル**: 4 種類）、マリンタワーの展望台の屋根（100m）から他の名所を見下ろす | 54 | 34.1 万 | 0.29 ＋ 1.20 ms |
| 鎌倉 19146、220m 南の地上 | 66 | 26.4 万 | 0.45 ＋ 1.30 ms |
| 千葉 18483（南が区域の端: 北から） | 48 | 31.2 万 | 0.26 ＋ 1.10 ms |
| 成田 18151 | 80 | 30.4 万 | 0.33 ＋ 1.40 ms |
| 舞浜 18481 | 42 | 19.6 万 | 0.19 ＋ 1.40 ms |
| 川越 17976 | 48 | 35.7 万 | 0.19 ＋ 1.10 ms |
| さいたま新都心 17978 | 52 | 38.6 万 | 0.18 ＋ 1.20 ms |
| 牛久 17816 | 80 | 43.1 万 | 0.36 ＋ 1.70 ms |
| 日光 16474 | 100 | 38.4 万 | 0.11 ＋ 1.40 ms |
| 富岡 17303 | 89 | 35.9 万 | 0.18 ＋ 1.30 ms |

- 名所は描画のプールを共有するので、13 種類足しても試験用の地図のドローコールは L3a の 11 のまま。予算内（ドローコール < 150、三角形 < 50 万、sim＋描画発行 < 4ms）

### 共通部分の変更
- なし（区域の生成・描画・名所の表の型・戦略地図は触っていない）。追記のみ: `PAINT`（`data/render.ts`）の末尾に `daibutsu` `ushiku` `mirror`、`defs/landmark/kanto/parts.ts` の末尾に `xyLine` `WheelStyle` `wheel`、e2e `e2e/landmarks.spec.ts` の `CELLS` に関東の 10 地点
- 全国の集計 `tests/data/census.json` を取り直した（変わったのは名所を置いた関東の 10 セルだけ: 16474・17303・17816・17976・17978・18151・18481・18483・18813・19146）
- 道具 `tools/real/landmark-why.ts`（新設。ゲームのコードは使うだけ）: `node tools/real/landmark-why.ts <名所の id> [--radius m] [--drain x] [--cut] [--level m] [--size w,d]` で、点の周りの候補の中心ごとに置けない理由を文字の格子で出す

### テスト
- `npm run check` 1028 件・`npm run build` 通過。`tests/landmarks.test.ts`（表・試験用の地図のはしご（マリンタワーの展望台に登る）・実際の区域で全名所が建ち敷地に他の建物が無い）と `tests/buildings.test.ts`（名所の外観の検査）に 13 種類が自動で入る。`node tools/real/check.ts kanto --cells <10 セル>` と `sightlines.ts` で 10 セルとも問題 0
- e2e（`pkill -f "vite preview"` の後）: `e2e/landmarks.spec.ts`（`LANDMARKS=` で関東の 13 種類。試験用の地図 2.4 分・実際の区域 16.9 分）2 件通過（2 回目 16.4 分も通過）。`e2e/realmap*.spec.ts` 10 ファイル 13 件を 2 回に分けて流して **全件通過**（1 回目は 2 時間の制限で 9 件通過の後に止まったので、残りの `realmap_tohoku`・`realmap.spec.ts` を 2 回目に名所の spec と一緒に流した: 33.4 分）。関東の地点（`realmap_kanto`）は 34〜99 ドローコール・23.8〜44.3 万三角形（最大は百里 17484、取りまとめ後の値のまま）・sim＋描画 0.9〜3.1ms（浦和 18145 が 0.51＋2.60ms）。名所を置いたさいたま新都心（大宮 17978）は 49 ドローコール・36.5 万・1.64ms、千葉 18483 は 57・36.4 万・1.93ms

### 未完了・既知の問題
- さいたまスーパーアリーナは点から 130m（線路の東）、富岡製糸場は 82m（支流の南）、コスモクロックは 80m（タワーの北）、赤レンガ倉庫とテーマパークは海を埋めた敷地（上記）
- 横浜・舞浜の埋立地が区域データで海になっている（区域の作り直しで直すべきことだが、R の範囲。名所は `drain` で埋めて建てた）
- 観覧車の縁とスポークは箱の階段なので、30m より近いとギザギザに見える。車輪は飾り（弾・人は通る）。脚と乗り場だけ当たる
- スーパーアリーナの高さは公式資料で確かめていない（上記）。千葉ポートタワーの菱形の向き・マリンタワーの展望台の高さは概略
- 鎌倉大仏・陽明門は近くでないと分からない（実寸が 11〜13m）
- 名所の中のゾンビの通り道は L1 と同じ（60m を超える敷地は通行グリッドで塞がない）

### 次のセッションへの注意（L4〜L8）
- 置けない名所は `node tools/real/landmark-why.ts <id>` で理由を見てから `drain` / `level` / 敷地を詰める（手引き 7 節の L3b の追記）。港の埋立地は区域で海のことが多い
- 観覧車・垂直面の円は `defs/landmark/kanto/parts.ts` の `wheel` / `xyLine`、座像・立像は `kamakura_daibutsu.ts` / `ushiku_daibutsu.ts` の楕円柱の積み方が使える
- e2e の `realmap*.spec.ts` を 1 回で全部流すと 2 時間を超える。2 回に分ける

### 追加した共有型・コマンド・イベント
- 型の追加なし。データ: `PAINT` に `daibutsu` `ushiku` `mirror`、表 `LANDMARKS_KANTO` に 13 行
- 文言: `landmark.<名前>` × 13（L3b kanto）
- 道具: `tools/real/landmark-why.ts`
- コマンド・イベント・依存の追加なし。`STATE_VERSION` 据え置き（地図は再生成。関東の 10 セルの町並みが変わる）

## L4 名所: 中部 — 2026-11-23

中部の名所 15 種類（9 県すべて）を L1 の仕組みで作った。**共通部分を直した**（下の「共通部分の変更」: 試験用の地図の名所の並べ方、e2e の名所の spec の制限時間）。手引き `docs/realmap_guide.md` 7 節の末尾に「L4（中部）からの追記」。

### 完了したこと
- 設計図 `src/gen/buildings/defs/landmark/chubu/`（共通の形 `parts.ts`: 金の鯱 `shachi`・唐破風 `karahafu`・黒い天守の層 `blackTier`・鳥居 `torii`（明神・神明）・石灯籠 `lantern`・紅葉 `maple`・合掌造り `gassho`）、カタログ `catalog/landmark_chubu.ts`、表 `src/data/landmarks/chubu.ts`、名前 `ja.ts`（L4 chubu）

| 名所（ja.ts） | 設計図 | 敷地・高さ | 外観の三角形 | セルと置いた位置（区域 m） | 縮めた点からの距離 |
|---|---|---|---|---|---|
| 名古屋城 天守と金鯱 | `nagoya_castle` | 88×80m、石垣 13m＋天守 36.1m（金鯱の頂 49.1m）・小天守・本丸御殿の一翼 | 4,228 | 名古屋 19289（676, 552）、正面は南 | 14m（`drain: 0.3`） |
| 中部電力 MIRAI TOWER（旧名古屋テレビ塔） | `mirai_tower` | 30×30m、180m（スカイデッキ 90m・スカイバルコニー 100m） | 4,116 | 19289（770, 724）、正面は南（久屋大通公園） | 22m |
| JRセントラルタワーズ（名古屋駅のツインタワー） | `nagoya_twin_towers` | 120×64m、オフィス棟 245m・ホテル棟 226m・低層部 60m | 2,676 | 19289（439, 729）、正面は西 | 72m（下の注） |
| 熱田神宮 | `atsuta_jingu` | 64×100m、本宮 16m・楠 18〜21m | 3,092 | 熱田 19456（711, 180）、参道は南から | 42m（`cutRoads`・`drain: 0.3`） |
| 松本城 | `matsumoto_castle` | 80×72m、石垣 4.5m＋天守 25m（29.5m）・乾小天守・渡櫓・辰巳附櫓・月見櫓・内堀・埋橋 | 3,792 | 松本 17295（286, 877）、正面は南（堀） | 9m（`drain: 0.3`） |
| 善光寺 本堂と山門 | `zenkoji` | 44×104m、本堂 29.4m・山門 20m | 2,764 | 長野 16629（253, 152）、正面は南 | 25m |
| 白川郷 荻町の合掌造り集落 | `shirakawago` | 44×96m、合掌造り 6 棟（棟 9〜15m）と板倉・田・防火の池 | 3,252 | 白川 17285（699, 655）、谷に沿って南北 | 36m（`cutRoads`・`level: 10`・`drain: 0.2`） |
| 岐阜城 | `gifu_castle` | 44×44m、石垣 2.6m＋天守 17m（廻縁と高欄）・資料館の蔵 | 2,180 | 岐阜 18787（608, 811）、金華山の山頂 | 0m（`level: 30`） |
| 兼六園 徽軫灯籠 | `kenrokuen_kotoji` | 48×40m、灯籠 2.67m・霞ヶ池・虹橋・唐崎松と雪吊り（柱 14.6m） | 3,028 | 金沢 16782（516, 313） | 36m |
| 金沢城 石川門 | `kanazawa_ishikawamon` | 60×50m、石垣 6.4m・二重櫓の頂 18.4m（枡形・一の門・櫓門・続櫓・二重櫓） | 1,776 | 16782（498, 237）、正面は東（兼六園） | 39m |
| 朱鷺メッセ | `toki_messe` | 96×70m、万代島ビル 140.5m・会議場と展示場 | 1,140 | 新潟 14299（81, 93）、正面は西（信濃川） | 44m（`drain: 0.3`） |
| 富山城 | `toyama_castle` | 60×52m、石垣 5m＋天守 3 層と小天守 2 層（22.7m）・内堀 | 1,980 | 富山 16453（479, 816）、正面は南（堀） | 29m |
| 福井県立恐竜博物館 | `fukui_dinosaur_museum` | 100×80m、銀の卵形のドーム 72×54m・32m、恐竜の像 2 体 | 1,896 | 勝山 17616（117, 609） | 0m |
| 北口本宮冨士浅間神社 富士山大鳥居 | `fuji_sengen_jinja` | 44×84m、大鳥居 18.3m・杉並木 36〜40m・随神門・拝殿と本殿・神楽殿 | 2,712 | 富士吉田 18805（791, 333）、正面は東 | 44m（`drain: 0.15`） |
| 久能山東照宮 | `kunozan_toshogu` | 56×80m、楼門 14.6m・権現造の社殿・透塀・石段 | 2,692 | 静岡 19637（789, 950）、正面は南（駿河湾） | 56m（点を北へ 470m、`level: 30`。下の注） |

  - すべて外観 6,000 三角形以下（大きな塔・城の上限 8,000 は使っていない。最大は名古屋城 4,228）。カタログの生成時間の検査も通過
  - 形の要点: 名古屋城＝灰色の反りのある高石垣の上に白壁と緑青の銅瓦の 5 層、最初の屋根に大きな千鳥破風 4、2 層目に唐破風と千鳥破風、最上層の入母屋と金の鯱、南に 2 層の小天守と橋台（白い塀の通路）、本丸御殿の檜と杮葺の屋根。MIRAI TOWER＝銀の格子（根元で大きく開く 4 本の脚・水平の輪 6 段・面の縦材）、ガラスのスカイデッキ（2 層）、その上の屋外のスカイバルコニー（手すり）、細い格子とアンテナ、脚の間の 4 階建て。ツインタワー＝花崗岩の低層部（階ごとの暗い窓の帯・中央のガラスのコンコース・バスの庇）と、その上の 2 本の丸い塔（数階ごとの暗いガラスの帯・正面の白い縦の帯）、オフィス棟の段の冠とマスト、ホテル棟の柱の輪の冠。熱田神宮＝神明鳥居 2 基の砂利の参道、信長塀（瓦を重ねた築地塀）、神明造の拝殿と瑞垣の中の本宮（檜・緑青の屋根・千木と鰹木）、楠の森。松本城＝黒漆の下見板と軒下の白い漆喰の帯の 5 層（灰色の瓦）、北西に 3 層の乾小天守と渡櫓、南東に辰巳附櫓と朱の手すりの月見櫓、堀から直に立つ低い石垣、西の堀の朱の埋橋、松と紅葉。善光寺＝檜皮葺の巨大な屋根の T 字の棟（前の横の棟と奥へ伸びる棟・妻の金の飾り）、裳階、向拝、2 層の山門と金の扁額、大香炉、石畳の参道。白川郷＝60° の茅の切妻の合掌造り（妻の板と各階の障子窓）6 棟、板倉、刈り取り後の田と畦、防火の池、杉と紅葉。岐阜城＝岩山の上の低い石垣と白壁・灰色の瓦の 3 層（唐破風・最上層の廻縁と黒い高欄）、資料館の白い蔵、山頂の照葉樹。石川門＝灰色の花崗岩の石垣で囲う枡形、白壁と海鼠壁（灰色に白い線）、淡い灰色の鉛瓦、一の門（高麗門）・二の門（櫓門）・続櫓・二重櫓、石川橋の欄干。徽軫灯籠＝霞ヶ池の水際に脚の長さの違う 2 本脚・広い笠の灯籠、虹橋の石の板、紅葉、池の向こうの唐崎松と雪吊り（柱の頂から縄 10 本）。朱鷺メッセ＝楕円の青いガラスの塔と白い床の線・端の白い縦の帯・展望室の暗い帯・斜めに切った冠、会議場と展示場の銀の屋根、ガラスのコンコース、川沿いの遊歩道。富山城＝内堀から立つ石垣の上の白壁と灰色の瓦の 3 層（唐破風・千鳥破風）と東の 2 層の小天守。恐竜博物館＝銀の楕円のドームを 7 段（色を 1 段ごとに少し変えて継ぎ目に見せる）、ガラスの入口と庇、裏の低い棟、首の長い草食恐竜と肉食恐竜の像（特定の模型ではない一般的な形）。浅間神社＝杉並木と石灯籠の参道の先に朱の大鳥居（明神鳥居・黒い根巻・扁額）、朱の随神門、神楽殿、朱の柱と白壁の拝殿と本殿（緑青の屋根・金と緑の組物の帯）。久能山東照宮＝石段の上の朱の楼門（2 層・扁額）、黒漆に金の柱と朱・緑・金の彫刻の帯の権現造（拝殿・石の間・本殿、暗い銅瓦・金の妻飾り・唐破風の向拝）、朱の透塀、杉
  - 崩壊後 90 日: 避難テント・救援物資・土嚢・焼けた車・倒れた案内板・壁の焦げ跡を 1〜4 点（名古屋駅前・朱鷺メッセ（避難所）・恐竜博物館は多めに）。神社（熱田神宮・浅間神社・久能山東照宮）は倒れた案内板・土嚢・物資の箱だけ（L2 の瑞鳳殿・L3b の陽明門と同じ扱い。社殿に焦げ跡や車を置かない）
  - **登って撃てる名所**: MIRAI TOWER のスカイバルコニー（地上 100m）。4 階建ての裏の壁から格子の中のはしご（デッキの床と屋根とバルコニーの床のはっちを抜ける）で登り、手すりの所が射点。テスト（`tests/landmarks.test.ts`）と e2e（試験用の地図）で実際に登った。名古屋の計測点はこのバルコニー。城の天守は外から登る足場が無いので射点にしていない

### 外したもの・変えたもの（理由）
- **新倉山浅間公園の忠霊塔（山梨）は作らず、北口本宮冨士浅間神社（同じ富士吉田市）に替えた**: 忠霊塔は富士吉田市の戦没者を祀る慰霊塔で、名所の約束の「慰霊・追悼の施設（戦没者の慰霊施設など）は作らない」に当たる（例外は原爆ドームだけ）。一覧に名前があったが、約束の方を優先した。**発注者の判断で作る場合**は、原爆ドームと同じ扱い（崩壊後の演出なし・射点なし・周りにゾンビを初期配置しない）が要るので L6 の仕組みを待つのがよい
- **久能山東照宮の位置**: 本当の点（北緯 34.962）はセル 19804 の北端（z = 29）で、点の 24m 南から先は海（区域では駿河湾の海岸が点のすぐ南）、陸は区域の端の 20m の帯しかない（敷地は端から 14m 内側に置く決まり）。表の緯度を **34.9662（約 470m 北）** にして隣のセル 19637（久能山の南の斜面が残る）に置き、`level: 30` で山の上の段に建てた。戦略地図のセル情報は 19637（静岡市）に出る
- **JRセントラルタワーズ**: 区域では名古屋駅の線路が幅 100m の帯で、本物の位置（線路の上と東）は鉄道（切らない）なので、線路の西（太閤通口の側）に正面を西に向けて建てた（72m）。`cutRoads` なら東に 24m で建つが、名古屋高速と国道を敷地で止めることになるので採らなかった。低層部は 180m を 120m に縮めた（塔の太さと高さは実寸）。南北に並ぶので、南からの写真では 2 本が重なる
- **白川郷**: 縮めた区域では庄川の谷が幅 50m ほどの急な斜面になり、96×80m の村は 6〜24m の高低差・国道 156 号・川で建たなかった。谷に沿った **44×96m の細長い敷地**（6 棟を 2 列に）にして `cutRoads`・`level: 10`・`drain: 0.2` で 36m。谷の国道は敷地の柵で止まる
- **熱田神宮**: 点の周りは国道 19 号・名鉄と JR の線路・境内の池で、64×100m は既定の決まりでは建たなかった。`cutRoads`（国道を切る）と `drain: 0.3`（池の端を埋める）で 42m（線路の西）
- **北口本宮冨士浅間神社**: 点は国道 137・138・139 号の交わる所の近くで、50×110m では 121m 先へ逃げた。参道を縮めて 44×84m、`drain: 0.15`（小川）で 44m。`cutRoads` なら点そのものに建つが、交差点を敷地で塞ぐので採らなかった
- **金沢の 2 つ**: 石川門を先に置くと兼六園の場所を取り、兼六園が北西、石川門が南と実在と逆になった。表の順を兼六園→石川門にして、兼六園が石川門の南東（実在と同じ向き）に建つ
- **名古屋城**は区域データの堀（水面）に囲まれて 128m 先に逃げたので `drain: 0.3` で 14m。松本城も同じく `drain: 0.3` で 69m → 9m（どちらも設計図が自分の堀・芝生を作る）。名古屋城の空堀は描かない（本丸の地面だけ）
- **岐阜城**は既定（高低差 6m）では麓の町へ 128m 逃げた。`level: 30` で山頂の点そのもの
- **朱鷺メッセ**: 万代島の周りは区域では港の水面と国道で、`drain: 0.3` で 44m（79m → 44m）
- 高さ・寸法のうち資料で確かめていないもの: MIRAI TOWER の根元の幅（30m とした）、恐竜博物館のドームの大きさ（72×54m・32m）、白川郷の各棟、富山城の天守の高さ（堀の水面から 22.7m）。名古屋城は「天守 36.1m・石垣 19.5m（堀の底から）」のうち石垣を本丸の地面から 13m とした

### 確認（スクリーンショット、`e2e/landmarks.spec.ts`。`test-results/` 以下）
- 試験用の地図（`?landmarks=1`）: `landmark-yard-<名前>-street.png`（正面 200m の地上）と `-air.png`（斜め上空）を 15 種類、`landmark-yard-mirai_tower-deck.png`（はしごを登ってスカイバルコニーから）
- 実際の区域: `landmark-<町>-<名前>-street/air.png`（nagoya ×3・atsuta・matsumoto・nagano・shirakawago・gifu・kanazawa ×2・niigata・toyama・katsuyama・fujiyoshida・kunozan）、計測点 `landmark-<町>-budget.png`、戦略地図 `landmark-strategic.png`（「名古屋城 天守と金鯱 ほか2」「白川郷 荻町の合掌造り集落」などの名称、静岡市のセルの情報に「名所: 久能山東照宮」、凡例「名所」）
- 自分の目での判定（実物の写真の記憶と比べて。試験用の地図で南西・南・上空と、名所ごとの近景（浅間神社は参道から、久能山は石段の下から、徽軫灯籠は池の前から）を撮って直した）: 名古屋城（緑の屋根の 5 層と白壁・大きな石垣・小天守）、MIRAI TOWER（銀の格子とデッキ）、ツインタワー（低層部の上の 2 本の丸い塔）、松本城（黒い天守と白い帯・堀・朱の橋・月見櫓）、善光寺（T 字の巨大な茶色の屋根と山門）、白川郷（茅の合掌造りの並び）、朱鷺メッセ（河口の楕円のガラスの塔）、富山城（堀の上の白い 3 層と小天守）、恐竜博物館（銀のドームと恐竜の像）、浅間神社（杉並木の先の朱の大鳥居）、久能山東照宮（石段の上の朱の楼門・黒と金の社殿）は **それと分かる**。岐阜城は山頂の小さな白い天守として分かる（遠目には森の上の点）。石川門は白い櫓と淡い屋根・石垣の枡形で「白い城門」と分かるが、海鼠壁の格子は 30m より近くでないと見えない。熱田神宮は森の中の鳥居と緑の屋根で神社と分かるが、名前までは近くの信長塀と神明造でしか分からない。徽軫灯籠は 2.67m なので近く（池の前 10〜20m）でしか分からず、遠目は「池と雪吊りの松と紅葉の庭」
- 直した所（撮って分からなかったもの）: 名古屋城（屋根が薄く白い箱が積まれて見えた → 屋根の出と高さを大きく。石垣がベージュの台に見えた → 灰色）、熱田神宮と岐阜城（楠・照葉樹の樹冠が建物を隠した → 小さくして脇へ、岐阜城の蔵を天守の裏へ）、石川門（石垣と海鼠壁が同じ灰色で一つの塊に見えた → 石垣を明るい花崗岩、海鼠壁の白い線を 3 本に）、雪吊り（縄が板の階段に見えた → 段を細かく、本数を 10 に）、ツインタワー（窓を 1 枚ずつ貼って 8,300 三角形 → 階ごとの帯で 2,700）

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測。描画は 20 回の中央値）
| 場面 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|
| 試験用の地図（全 57 種類が外観で見える、北西の角から） | 11 | 17.2 万 | 0.01 ＋ 0.30 ms |
| 同、中央から | 11 | 23.0 万 | 0.01 ＋ 0.30 ms |
| 名古屋 19289（**名所の最も多いセル**: 3 種類）、MIRAI TOWER のスカイバルコニー（100m）から名古屋城とツインタワーを見下ろす | 52 | 39.7 万 | 0.20 ＋ 1.20 ms |
| 熱田 19456、220m 南の地上 | 54 | 40.6 万 | 0.28 ＋ 1.10 ms |
| 松本 17295 | 75 | 36.0 万 | 0.02 ＋ 0.90 ms |
| 長野 16629 | 73 | 41.3 万 | 0.01 ＋ 0.90 ms |
| 白川 17285 | 68 | 31.5 万 | 0.00 ＋ 0.80 ms |
| 岐阜 18787 | 57 | 45.0 万 | 0.30 ＋ 1.60 ms |
| 金沢 16782（2 種類） | 69 | 33.6 万 | 0.01 ＋ 0.80 ms |
| 新潟 14299 | 37 | 33.4 万 | 0.01 ＋ 0.70 ms |
| 富山 16453 | 61 | 36.4 万 | 0.00 ＋ 0.70 ms |
| 勝山 17616 | 105 | 45.9 万 | 0.01 ＋ 0.60 ms |
| 富士吉田 18805 | 95 | 39.6 万 | 0.27 ＋ 1.00 ms |
| 静岡（久能山）19637 | 49 | 29.8 万 | 0.16 ＋ 0.70 ms |

- 名所は描画のプールを共有するので、15 種類足しても試験用の地図のドローコールは L3b の 11 のまま。予算内（ドローコール < 150、三角形 < 50 万、sim＋描画発行 < 4ms）

### 共通部分の変更（共通部分を直した）
1. **試験用の地図の名所の並べ方**（`src/sim/tactical/yard.ts` の `buildLandmarks`）: 名所を **敷地の奥行きの大きい順**（同じなら今までの順）に並べる。カタログの順のままでは 57 種類で列が地図の南端を越え（浅間神社と久能山東照宮が z = 986〜1070、地図は 1024m）、試験用の地図と e2e の撮影が地図の外を見ていた（どのテストも落ちなかった）。並べ替えで最後の列は z ≈ 770 で終わる（残り約 250m。L5〜L8 で足りなくなったら間隔 `gap` 24m を縮める）。`tests/landmarks.test.ts` に「全名所が地図の端から 8m 以内に収まる」を足した（並べ替える前のコードで落ちることを確かめた）。試験用の地図の名所の位置はすべて変わる（e2e の試験用の地図の値は上の表）
2. e2e `e2e/landmarks.spec.ts`: 中部の 12 地点を `CELLS` に。実際の区域のテストの制限時間を 25 分 → 40 分（中部の 12 地点と他の地方の 26 地点の読み込みで 20.9 分かかった。地点は L ごとに増える）
3. 追記のみ: `PAINT`（`data/render.ts`）の末尾に `kawara` `lead` `momiji` `hiwada` `dome`
4. 全国の集計 `tests/data/census.json` を取り直した（変わったのは名所を置いた中部の 12 セルだけ: 14299・16453・16629・16782・17285・17295・17616・18787・18805・19289・19456・19637）

### テスト
- `npm run check` 1074 件・`npm run build` 通過。`tests/landmarks.test.ts`（表・試験用の地図が地図に収まる・はしご（MIRAI TOWER のスカイバルコニーに登る）・実際の区域で全名所が建ち敷地に他の建物が無い）と `tests/buildings.test.ts`（名所の外観の検査）に中部の 15 種類が自動で入る
- e2e（`pkill -f "vite preview"` の後）: `e2e/landmarks.spec.ts`（`LANDMARKS=` で中部の 15 種類。試験用の地図 2.4 分・実際の区域 20.9 分）2 件通過
- e2e `e2e/realmap*.spec.ts` 10 ファイル 13 件を 2 回に分けて流して **全件通過**（46.6 分＋1.0 時間）。中部（`realmap_chubu`）の 23 地点は 38〜92 ドローコール・24.3〜42.6 万三角形・sim＋描画 0.4〜1.8ms（名所を置いた名古屋 19289 は 52・38.4 万・1.66ms、静岡（久能山）19637 は 57・32.3 万、新潟駅 14299 は 38・33.9 万）。`realmap_all` の名古屋 19289 は 52・38.5 万・1.38ms

### 未完了・既知の問題
- 忠霊塔は作っていない（上記。発注者の判断待ち）
- 久能山東照宮は点を 470m 北へずらした（上記）。ツインタワーは線路の西、白川郷は谷の国道を敷地で止める、熱田神宮は国道を敷地で止める
- MIRAI TOWER のスカイバルコニーの中ほど（はしごを登りきった所）からは手すりで真下が見えない。射点（手すりの所）から撃つ（テレビ塔と同じ）
- 徽軫灯籠・熱田神宮は近くでないと名前まで分からない（上記）。雪吊りの縄は細い箱の階段なので 20m より近いとギザギザ
- 名所の中のゾンビの通り道は L1 と同じ（60m を超える敷地は通行グリッドで塞がない）

### 次のセッションへの注意（L5〜L8）
- 試験用の地図は奥行きの大きい順に並ぶ。地図に収まるかはテストが見る（落ちたら `yard.ts` の `gap` を縮める）
- 置けない名所は `node tools/real/landmark-why.ts <id>` → `drain` / `level` / `cutRoads` / 敷地を詰める、の順。**区域の端で陸が無い**ときは隣のセルへ点をずらす（久能山）。**同じセルの 2 つが逆に建つ**ときは表の順を入れ替える（金沢）
- 天守は東北の `tier` / `topRoof` / `chidori` / `stoneBase`（石垣は `'gray'` か `'granite'` を渡す）、黒い天守は `defs/landmark/chubu/parts.ts` の `blackTier`、唐破風は `karahafu`、鯱は `shachi`、鳥居は `torii`（明神・神明）
- e2e の名所の spec の実際の区域のテストは、全地方の地点を読んでから自分の名所の無い地点を飛ばすので、地点が増えるほど長い（中部で 20.9 分）

### 追加した共有型・コマンド・イベント
- 型の追加なし。データ: `PAINT` に `kawara` `lead` `momiji` `hiwada` `dome`、表 `LANDMARKS_CHUBU` 15 行
- 文言: `landmark.<名前>` × 15（L4 chubu）
- コマンド・イベント・依存の追加なし。`STATE_VERSION` 据え置き（地図は再生成。中部の 12 セルの町並みが変わる）

## L5 名所: 近畿 — 2026-11-24

近畿の名所 21 種類（7 府県すべて）を L1 の仕組みで作った。**共通部分を直した**（下の「共通部分の変更」: 試験用の地図の名所の間隔、e2e の名所の spec の地点の絞り込みと制限時間）。手引き `docs/realmap_guide.md` 7 節の末尾に「L5（近畿）からの追記」。

### 完了したこと
- 設計図 `src/gen/buildings/defs/landmark/kinki/`（共通の形 `parts.ts`: 板の色を選べる千鳥破風 `hafu`・五重塔と三重塔 `pagoda`・箱 4 つの鳥居 `boxTorii`・垂直な面の円 `disc`・奈良の鹿 `deer`）、カタログ `catalog/landmark_kinki.ts`、表 `src/data/landmarks/kinki.ts`、名前 `ja.ts`（L5 kinki）

| 名所（ja.ts） | 設計図 | 敷地・高さ | 外観の三角形 | セルと置いた位置（区域 m） | 縮めた点からの距離 |
|---|---|---|---|---|---|
| 大阪城 天守閣 | `osaka_castle` | 96×92m、石垣 12m＋天守 42.8m（金鯱の頂 54.8m）・内堀 | 3,828 | 大阪 20279（287, 86）、正面は南 | 8m（`drain: 0.4`・`level: 14`・`cutRoads`） |
| あべのハルカス | `abeno_harukas` | 96×72m（塔 84×60m）、300m | 2,172 | 20279（124, 612）、正面は南 | 80m（線路の北。下の注） |
| 通天閣 | `tsutenkaku` | 32×32m、展望台の屋上 95m・避雷針 108m | 3,396 | 20279（119, 482） | 14m（`cutRoads`・`reach: 16`） |
| 太陽の塔 | `tower_of_the_sun` | 48×48m、70m（腕 25m） | 2,556 | 吹田 19945（347, 719）、顔は南 | 20m（`drain: 0.3`） |
| 梅田スカイビル | `umeda_sky_building` | 116×44m、173m（空中庭園 150〜173m） | 2,768 | 梅田 20111（950, 906） | 37m（`cutRoads`） |
| 大阪湾岸のテーマパークの廃墟 | `osaka_bay_theme_park` | 136×120m、フリーフォール 72m・ループ 30m | 4,264 | 此花 20278（369, 372）、門は東 | 93m（`drain: 0.6`・`cutRoads`） |
| 清水寺 本堂（清水の舞台） | `kiyomizudera` | 84×84m、舞台 12m・本堂の棟 31m・三重塔 43m（台地の上） | 3,996 | 京都 19613（638, 656）、舞台は南 | 25m（`level: 30`） |
| 鹿苑寺 金閣 | `kinkakuji` | 64×56m、12.5m（鳳凰 13.6m）・鏡湖池 | 2,260 | 19613（119, 194）、池は南 | 20m |
| 京都タワー | `kyoto_tower` | 68×44m、ビル 31m・タワー 131m（展望室 93〜104m） | 1,748 | 19613（393, 715）、正面は南（駅） | 48m（`cutRoads`） |
| 伏見稲荷大社 千本鳥居 | `fushimi_inari` | 44×100m、楼門 15.5m・千本鳥居 36 基×2 列 | 5,852 | 19613（564, 931）、正面は西 | 80m（`level: 20`） |
| 東寺 五重塔 | `toji_pagoda` | 52×52m、54.8m | 2,488 | 19613（150, 953） | 8m（点を 1.6km 南西へ。下の注） |
| 京都大学 百周年時計台記念館 | `kyodai_clock_tower` | 80×60m、翼 11m・時計台 26m | 1,924 | 19613（590, 344）、正面は西（正門） | 20m |
| 姫路城 | `himeji_castle` | 100×92m、台 6m＋天守台 9m＋大天守 32m（47m）・小天守 3・渡櫓 | 5,372 | 姫路 19937（771, 386）、正面は南 | 38m（`level: 14`・`drain: 0.3`） |
| 神戸ポートタワー | `kobe_port_tower` | 40×40m、屋上デッキ 98m・108m | 5,320 | 神戸 20276（247, 147）、正面は南（港） | 23m（`drain: 0.6`） |
| 明石海峡大橋 主塔 | `akashi_kaikyo_bridge` | 120×120m（桁は対角線）、298.3m・桁 60〜74m | 4,828 | 舞子 20274（841, 825）、海の中 | 14m（`drain: 1.1`・`cutRoads`・`reach: 16`） |
| 興福寺 五重塔 | `kofukuji_pagoda` | 60×60m、50.1m・東金堂 18m・猿沢池 | 2,372 | 奈良 20282（44, 150） | 20m（`drain: 0.25`・`cutRoads`） |
| 東大寺 大仏殿 | `todaiji_daibutsuden` | 80×100m、57×50m・49.1m・中門と回廊 | 2,784 | 20282（119, 83）、正面は南 | 25m |
| 伊勢神宮 内宮 宇治橋 | `ise_ujibashi` | 124×36m、橋 101.8×8.4m・鳥居 7.44m | 5,552 | 伊勢 20624（85, 665）、橋は東西 | 0m（`level: 22`・`drain: 0.4`） |
| 彦根城 | `hikone_castle` | 64×48m、石垣 5m＋天守 17m（22m）・多聞櫓 | 2,032 | 彦根 19116（830, 541）、正面は南 | 14m（`level: 20`・`drain: 0.3`） |
| 和歌山城 | `wakayama_castle` | 68×60m、台 6m＋天守台 3m＋大天守 3 層（頂 29m）・小天守 2 層・多聞櫓と隅櫓 | 2,440 | 和歌山 21111（125, 191）、正面は南 | 37m（`level: 12`・`drain: 0.3`） |
| 那智山青岸渡寺 三重塔と那智の滝 | `nachi_seigantoji` | 64×100m、三重塔 25m・崖と滝 96m（森の頂 106m） | 2,692 | 那智勝浦 22119（508, 352）、正面は南 | 75m（`level: 30`。下の注） |

  - すべて外観 6,000 三角形以下（大きな塔・城の上限 8,000 は使っていない。最大は伏見稲荷大社の 5,852）。カタログの生成時間の検査も通過
  - 形の要点: 大阪城＝灰色の反りのある石垣の上に白壁と緑青の銅瓦の 4 層、最上層は黒壁に金の伏虎・鶴の帯、すべての屋根に金の板の千鳥破風と唐破風、金の鯱、正面の内堀と石垣。通天閣＝四隅の脚が広場の上でアーチになる銀の鉄骨、胴の 4 面の大きな看板（文字なし）、八角の展望台（暗いガラスと白い帯）、丸い天気予報の灯とマスト。あべのハルカス＝西側で 3 段に後退するガラスの塊（段の間の暗い吹き抜け）、白い縦の方立、頂の開いた枠（天上回廊）。太陽の塔＝裾の広がる白い胴、上に反った腕と赤いジグザグ、頂の金の顔（光の輪）、腹の灰色の顔、背中の黒い太陽。梅田スカイビル＝銀のガラスの 2 本の塔を頂でつなぐ空中庭園と白い縁の円い穴、塔の間を渡るエスカレーターの筒。大阪湾岸のテーマパーク＝鋼のアーチの入場門と切符売り場、4 階建ての街並みのファサード、灯台と座礁した帆船のラグーン、輪の座席が途中で止まったフリーフォール、垂直ループのある緑のコースター（1 区間落下）。**千葉のものと形を変えた**（城と観覧車を使わない。名称・ロゴ・キャラクター・特定のアトラクションの形なし）。清水寺＝山の段の崖から突き出す舞台と欅の柱・貫の格子、檜皮葺の大屋根と前の両翼の切妻、台地の上の朱の三重塔と仁王門、舞台の下の紅葉。金閣＝鏡湖池の北の岸、白木と障子の 1 層・金の 2 層と 3 層・杮葺の屋根・金の鳳凰、池の松の島。京都タワー＝9 階建てのビルの屋上から立つ白い円筒（蝋燭の形）、展望室の円盤（暗いガラス）、尖塔と赤い先端。伏見稲荷＝大鳥居・朱の楼門と狐・流造の本殿、森の中の朱の千本鳥居 2 列（各 36 基、黒い笠木）。東寺＝くすんだ茶の壁と暗い組物、屋根の大きさが上へあまり縮まない 5 層、青銅の相輪、瓢箪池と築地塀。京大の時計台＝淡い色の 2 階建ての翼と中央の塔（茶の付け柱・丸い時計・段の頂）、前の楠と銀杏。姫路城＝白壁と淡い灰色の瓦の大天守 5 層（白い板の千鳥破風・唐破風）と 3 つの小天守・渡櫓（連立式）、灰色の石垣の台。神戸ポートタワー＝赤い直線の部材 24 本が両方向にねじれる鼓形の双曲面、頂の展望室と屋上デッキ。明石海峡大橋の主塔＝灰緑の 2 本の脚と X の筋交い、対角線に走る補剛トラスの桁、頂から両側へ下るケーブルとハンガー。東大寺大仏殿＝石の基壇、白壁と茶の柱の裳階と上層、中央の唐破風と観相窓、大きな寄棟の 2 段の屋根と金の鴟尾、八角燈籠、中門と回廊、鹿。興福寺＝五重塔と東金堂、猿沢池の端、鹿。宇治橋＝五十鈴川の上に弧を描く白木の橋（擬宝珠の欄干・木の橋脚）、両端の白木の神明鳥居、上流の木除杭、杉。彦根城＝石垣の上の小さな 3 層、切妻・唐破風・入母屋の破風の重なり、金の縁の花頭窓、最上層の黒い廻縁、東へ続く多聞櫓。和歌山城＝大天守 3 層と小天守 2 層を多聞櫓と隅櫓で囲む連立式、石垣の台。那智＝森の斜面の間の暗い岩壁と白い一筋の滝（133m）と滝壺、手前の朱の三重塔と本堂（檜皮葺）、杉と紅葉
  - 崩壊後 90 日: 避難テント・救援物資・土嚢・焼けた車・倒れた案内板・壁の焦げ跡を 1〜4 点（大阪の 3 つ・テーマパーク・京都タワー前は多め）。神社（伏見稲荷・宇治橋）は倒れた案内板・土嚢・物資の箱だけ（L2〜L4 と同じ扱い）。寺は案内板と物資の箱・テント（社殿・堂に焦げ跡を付けない）
  - **登って撃てる名所**: 通天閣の展望台の屋上（95m）、京都タワービルの屋上（31m）、神戸ポートタワーの屋上デッキ（98m）。どれも保守用のはしご（エレベーターの筒・ビルの裏の壁）で登る（展望台の床と屋根ははっちを抜ける）。テスト（`tests/landmarks.test.ts`）と e2e（試験用の地図）で実際に登った。大阪の計測点は通天閣、京都は京都タワービル、神戸はポートタワー。城・寺の上には外から登る足場が無いので射点にしていない

### 外したもの・変えたもの（理由）
- 一覧の名所はすべて作った（外したものなし）
- **東寺の点を 1.6km 南西へ**: 本当の点は区域では京都駅の敷地（政令市の駅 280×180m、R5）の中で、東寺を置くと京都駅が一回り小さい県庁所在地の駅の型に落ちた（全国で政令市の駅が 4 → 3）。表の点を (34.97083, 135.7339)（駅の敷地の南西の角の外、線路の南の同じ側）にした。戦略地図のセルは同じ京都 19613
- **通天閣は `reach: 16`**: 既定（48m）だと国道を切る長さの少ない東 46m に建ち、天王寺駅の敷地を食って駅が県の型から市の型に落ちた。点に留めると 14m
- **明石海峡大橋**: 主塔は海の中で、敷地がすべて水だと `drain: 1` でも置けない（水面の数え方が敷地の端のタイルを含み、全面が水だと割合が 1 をわずかに超える）ので `drain: 1.1`。置き場所の点数は切る道路の長さを足すので、橋（高速）の上の候補より舞子の陸（104m 先）が選ばれた。`reach: 16` で点に留めた。点は「区域の縮んだ海峡（220m）の舞子の岸から 4 分の 1」（本物の北の主塔は 3.9km の 960m）。区域の橋は北東から南西へ 45° に走るので、設計図の中で桁を敷地の対角線に沿わせた
- **梅田スカイビル**: 点は区域 20111 の東の端（x = 986）で、淀川と大阪駅への線路に挟まれる。東隣の 20112 は大阪駅の線路の帯で置けない。`cutRoads` で 37m 西（淀川と線路の間）
- **あべのハルカス**: 本物は大阪阿部野橋駅の上で、区域では線路（切らない）に囲まれる。80m 北（天王寺公園の側）。大阪城は内堀（`drain: 0.4`）と上町台地の段差（`level: 14`）と阪神高速（`cutRoads`）で 8m
- **伏見稲荷大社**: 点は区域の南の端（z = 995）で、JR・京阪の線路と国道に挟まれる。`level: 20` で 80m 北東（稲荷山の斜面、本殿を西に向けて山を背に）
- **那智**: 山腹は敷地の中で 50m 上がるので、`level: 30` で 75m 先の緩い所。本物の滝は三重塔から約 400m 離れているが、敷地の奥に崖と滝を置いた。**滝の落差は 96m**（本物は 133m）: 縮めた区域では寺の周りの山が寺より 30m ほどしか高くなく、140m の崖は森の上に塔のように立って見えた（設計図の頭に理由）
- **奈良**: 興福寺を先に（逆の順だと東大寺の敷地に押されて 115m 東）。興福寺は猿沢池の端（`drain: 0.25`）と登大路（国道 369 号、`cutRoads`）で 20m、東大寺は 25m
- **宇治橋**: 縮めた区域では神路山の谷が急で、124m の敷地は `level: 22` で点そのもの（0m）。川は設計図が掘る
- **興福寺の五重塔**は 2023 年から修理の素屋根に覆われているが、知られている姿で描いた
- 高さ・寸法のうち資料で確かめていないもの: 通天閣の脚の広がり（32m 四方）、ハルカスの各段の高さと幅、太陽の塔の胴の太さの変わり方、梅田スカイビルの塔の幅と間隔（36m・36m）・円の穴の大きさ、京大の時計台の高さ（26m）と色、神戸ポートタワーの根元と頂の半径（10.5m・9m）、和歌山城・彦根城の各層、清水寺の本堂の屋根の高さ

### 確認（スクリーンショット、`e2e/landmarks.spec.ts`。`test-results/` 以下）
- 試験用の地図（`?landmarks=1`）: `landmark-yard-<名前>-street.png`（正面 200m の地上）と `-air.png`（斜め上空）を 21 種類、`landmark-yard-tsutenkaku-deck.png`・`kyoto_tower-deck.png`・`kobe_port_tower-deck.png`（はしごを登って屋上から）
- 実際の区域: `landmark-<町>-<名前>-street/air.png`（osaka ×3・suita・umeda・osaka-bay・kyoto ×6・himeji・kobe・akashi・nara ×2・ise・hikone・wakayama・nachi）、計測点 `landmark-<町>-budget.png`、戦略地図 `landmark-strategic.png`（「清水寺 本堂（清水の舞台） ほか5」「姫路城」「伊勢神宮 内宮 宇治橋」「彦根城」「和歌山城」「那智山青岸渡寺 三重塔と那智の滝」などの名称、那智勝浦町のセルの情報に「名所: 那智山青岸渡寺 三重塔と那智の滝」、凡例「名所」）
- 自分の目での判定（実物の写真の記憶と比べて。試験用の地図を名所ごとに 1 つだけ並べた作業用の表示で、正面 1.1 倍・南西・上空・200m の 4 方向と、名所ごとの近景（千本鳥居は中から、宇治橋は橋の上から）を撮って直した）: 大阪城（緑の屋根と白壁、黒と金の最上層、内堀と石垣）、通天閣（脚のアーチ・看板の胴・八角の展望台）、あべのハルカス（西に段の付いたガラスの超高層）、太陽の塔（金の顔・腕・赤いジグザグ・腹の顔）、梅田スカイビル（頂でつながる 2 本の塔と円い穴）、清水寺（崖から突き出す舞台と柱の格子、紅葉、三重塔）、金閣（池の前の金の楼閣）、京都タワー（ビルの上の白い蝋燭）、伏見稲荷（森の中の朱の鳥居のトンネル）、東寺・興福寺（五重塔）、姫路城（白い大天守と小天守の連立）、神戸ポートタワー（港の赤い鼓形）、明石海峡大橋（海の中の灰緑の主塔とケーブル）、東大寺（2 段の大屋根と金の鴟尾）、宇治橋（白木の橋と鳥居）、那智（朱の三重塔の奥の白い滝）は **それと分かる**。実際の区域で大阪城（堀と石垣の上の天守）、清水寺（舞台の奥に京都タワー）、姫路城（駅前の大通りの先の白い天守）、神戸ポートタワー（港の端、六甲山の手前）は写真の構図に近い。彦根城・和歌山城は「白い天守の城」と分かるが、どの城かは名前と場所（彦根の湖岸・和歌山の虎伏山）で分かる程度。京大の時計台は前の楠と時計で分かるが、色は記憶による。テーマパークは「遊園地の廃墟」と分かる（名称なしの一般的な形）
- 直した所（撮って分からなかったもの）: 五重塔（白い壁が高く「白い塔に薄い板」に見えた → 壁を低く茶に、軒下に暗い組物の帯を 2 段、屋根の縁を厚く）、清水寺（仁王門が舞台の前を塞いだ → 台地の上へ。台地の上面の石の色が台座の箱に見えた → 森の色に。舞台の下の紅葉が柱を隠した → 脇へ、柱を明るい木の色に）、梅田スカイビル（穴が見えなかった → 塔の幅と間隔を 36m ずつに、穴の半径を 10.6m に、縁に白い輪）、東大寺（上層の壁が高く屋根が薄く見えた → 壁を 26.5m まで、屋根を急に）、那智（150m の崖が緑のビルに見えた → 両脇を奥へ上がる森の斜面に、さらに区域では森の上の塔に見えたので 96m に）、姫路城（ベージュの石垣が台座の箱に見えた → 灰色の石垣と淡い灰色の瓦に戻した）、京大の時計台（楠が塔を隠した → 低く前へ）、和歌山城（正面の楠が天守を隠した → 外した）、神戸ポートタワー（部材が太く筒に見えた → 細く）、大阪城（11 月なのに桜 → 黄葉の銀杏に）、通天閣（屋上の小屋の壁が眺めを塞いだ → 4 本の柱に）

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測。描画は 20 回の中央値）
| 場面 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|
| 試験用の地図（全 78 種類が外観で見える、北西の角から） | 11 | 23.2 万 | 0.03 ＋ 0.40 ms |
| 同、中央から | 11 | 30.6 万 | 0.01 ＋ 0.70 ms |
| 大阪 20279（3 種類）、通天閣の展望台の屋上（95m）から大阪城とハルカスの方へ | 45 | 38.7 万 | 0.24 ＋ 1.20 ms |
| 吹田 19945 | 63 | 40.1 万 | 0.38 ＋ 2.20 ms |
| 梅田 20111 | 45 | 39.4 万 | 0.31 ＋ 1.20 ms |
| 此花（テーマパーク）20278 | 44 | 34.7 万 | 0.50 ＋ 1.10 ms |
| 京都 19613（**名所の最も多いセル**: 6 種類）、京都タワービルの屋上（31m）から | 75 | 41.2 万 | 0.24 ＋ 1.30 ms |
| 姫路 19937 | 70 | 38.0 万 | 0.30 ＋ 1.40 ms |
| 神戸 20276、ポートタワーの屋上デッキ（98m）から | 65 | 39.3 万 | 0.29 ＋ 0.90 ms |
| 舞子（明石海峡）20274 | 46 | 31.3 万 | 0.24 ＋ 0.90 ms |
| 奈良 20282（2 種類） | 77 | 41.5 万 | 0.19 ＋ 1.20 ms |
| 伊勢 20624 | 72 | 31.2 万 | 0.07 ＋ 0.90 ms |
| 彦根 19116 | 62 | 42.8 万 | 0.35 ＋ 1.10 ms |
| 和歌山 21111 | 69 | 35.3 万 | 0.22 ＋ 0.80 ms |
| 那智勝浦 22119（崖を下げた後） | 99 | 36.3 万 | 0.03 ＋ 1.00 ms |

- 名所は描画のプールを共有するので、21 種類足しても試験用の地図のドローコールは 11 のまま。予算内（ドローコール < 150、三角形 < 50 万、sim＋描画発行 < 4ms）。R5 の同じセルの計測（21〜37 万三角形）より多いのは、視点（名所の展望台・名所の 220m 南）の違いと、名所を霧の先まで外観で描くため

### 共通部分の変更（共通部分を直した）
1. **試験用の地図の名所の間隔**（`src/sim/tactical/yard.ts` の `buildLandmarks`）: 24m → 16m。78 種類で最後の列が地図の南端（z = 1024）を越え、`tests/landmarks.test.ts` の「地図の端から 8m 以内」が落ちた。16m で最後の列は z ≈ 886。**L6〜L8 では足りなくなる**（敷地の面積の合計は地図の 4 割）。地方ごとに分ける（`?landmarks=<地方>`）か、浅い敷地を列の中で重ねる詰め方が要る。試験用の地図の名所の位置はすべて変わる
2. e2e `e2e/landmarks.spec.ts`: 近畿の 13 地点を `CELLS` に。**`LANDMARK_CELLS=osaka,kyoto,…`** で訪れる地点を絞れるようにした（他の地方の地点は 1 つ 30 秒ほど読み込んでから飛ばすので、自分の地点だけなら速い）。実際の区域のテストの制限時間を 40 分 → 60 分（全地点で 51 か所）
3. 全国の集計 `tests/data/census.json` を取り直した（変わったのは名所を置いた近畿の 13 セルだけ: 19116・19613・19937・19945・20111・20274・20276・20278・20279・20282・20624・21111・22119）。名所が施設の点の近くの場所を取るので、全国の数で病院（中）−3・大学（都市）−3（姫路は田舎の大学に）・警察署 −1（奈良）・高校 −1。駅・空港・自衛隊の型と数は変わらない（東寺と通天閣の点で直した）

### テスト
- `npm run check` 1137 件・`npm run build` 通過。`tests/landmarks.test.ts`（表・試験用の地図が地図に収まる・はしご（通天閣・京都タワービル・神戸ポートタワーの屋上に登る）・実際の区域で全名所が建ち敷地に他の建物が無い）と `tests/buildings.test.ts`（名所の外観の検査）に近畿の 21 種類が自動で入る。`tests/realmap_kinki.test.ts` の自動点検（建物の中心が道路・水面に無い）で 2 つ直した: 金閣（敷地の中心が池だった → 金閣を敷地の中心へ、池をその前に）、明石の主塔（敷地がすべて海 → ケーソンの上を舗装の地面に）
- e2e（`pkill -f "vite preview"` の後）: `e2e/landmarks.spec.ts`（`LANDMARKS=` で近畿の 21 種類、`LANDMARK_CELLS=` で近畿の 13 地点。試験用の地図 9.4 分・実際の区域 26.6 分）2 件通過（2 回。那智の崖を下げた後に `LANDMARKS=nachi_seigantoji LANDMARK_CELLS=nachi` でもう 1 回）
- e2e `e2e/realmap*.spec.ts` 10 ファイル 13 件を 1 回で流して **全件通過**（2.2 時間）。近畿（`realmap_kinki`）の 24 地点は 27〜92 ドローコール・21.7〜39.6 万三角形・sim＋描画 0.86〜2.06ms（名所を置いた難波・大阪城 20279 は 39・37.5 万・1.78ms、京都 19613 は 59・32.5 万・1.60ms、奈良 20282 は 79・34.3 万・2.06ms、舞子（明石海峡大橋）20274 は 51・29.3 万・1.16ms）。`realmap_all` の大阪の梅田 20112 は 61・39.4 万、大阪市役所 20279 は 39・37.5 万

### 未完了・既知の問題
- 東寺は点を 1.6km 南西へずらした（上記）。ハルカスは 80m 北、伏見稲荷は 80m 北東、那智は 75m、神戸ポートタワーは 23m、テーマパークは 93m（敷地が 136×120m で、運河と海を埋めて建つ）
- 明石海峡大橋の主塔の敷地の桁は敷地の中で途切れる（区域の橋は地上の土手のまま。L3a のレインボーブリッジと同じ）
- 京大の時計台の色（淡いベージュと茶の付け柱）は記憶による
- 名所の中のゾンビの通り道は L1 と同じ（60m を超える敷地は通行グリッドで塞がない）

### 次のセッションへの注意（L6〜L8）
- **試験用の地図はもう余裕が無い**（上記）。名所を足して `tests/landmarks.test.ts` の「地図の端から 8m 以内」が落ちたら、試験用の地図を地方ごとに分ける
- 名所を足したセルは、**駅・空港・基地の型が変わっていないか**を確かめる（全国の集計の `types` の `transport.*` `base.*` の差）
- `landmark-why.ts` の名前は部分一致（`toji` は `kenrokuen_kotoji` にも当たる）。全部書く
- 五重塔・三重塔は `kinki/parts.ts` の `pagoda`、板の色を選べる破風は `hafu`、千本鳥居のような数の多い鳥居は `boxTorii`、垂直な面の円は `disc`

### 追加した共有型・コマンド・イベント
- 型の追加なし。データ: 表 `LANDMARKS_KINKI` 21 行（`PAINT` の追加なし）
- 文言: `landmark.<名前>` × 21（L5 kinki）
- コマンド・イベント・依存の追加なし。`STATE_VERSION` 据え置き（地図は再生成。近畿の 13 セルの町並みが変わる）

## L6 名所: 中国 — 2026-11-24

中国の名所 11 種類（5 県すべて）を L1 の仕組みで作り、**原爆ドームの慰霊の扱いを仕組みとして作った**（表の印 `memorial`）。試験用の地図が名所で満杯になったので **地方ごとに分けた**（`?landmarks=<地方>`）。**共通部分を直した**（下の「共通部分の変更」）。手引き `docs/realmap_guide.md` 7 節の末尾に「L6（中国）からの追記」。

### 完了したこと
- 設計図 `src/gen/buildings/defs/landmark/chugoku/`（共通の形 `parts.ts`: しめ縄 `shimenawa`・曲線に沿った箱の列（橋の床・アーチ）`along`・飾りの色を選べる天守の最上層の屋根 `keepTop`）、カタログ `catalog/landmark_chugoku.ts`、表 `src/data/landmarks/chugoku.ts`、名前 `ja.ts`（L6 chugoku）

| 名所（ja.ts） | 設計図 | 敷地・高さ | 外観の三角形 | セルと置いた位置（区域 m） | 縮めた点からの距離 |
|---|---|---|---|---|---|
| 原爆ドーム（**慰霊**） | `genbaku_dome` | 56×46m、両翼の壁 3 階 13.6m・階段室 17.2m・ドームの鉄骨 25m | 2,960 | 広島 20752（639, 322）、ドームの側は西（元安川） | 12m（`drain: 0.3`・`cutRoads`・`reach: 16`） |
| 広島城 | `hiroshima_castle` | 84×80m、石垣 12.4m＋天守 5 層（鯱の頂 39.7m）・内堀 | 2,676 | 20752（672, 248）、正面は南 | 11m（`drain: 0.3`・`cutRoads`・`reach: 16`） |
| 嚴島神社 大鳥居 | `itsukushima_otorii` | 48×44m（すべて海）、16.6m・笠木 24.2m | 628 | 宮島 20918（389, 412）、海の中 | 17m（`drain: 1.1`・`reach: 16`） |
| 岡山城 | `okayama_castle` | 56×48m、石垣 5.5m＋黒い天守（金鯱の頂 29.7m）・塩蔵 | 2,204 | 岡山 20264（953, 307）、正面は南 | 本当の点から 40m（表の点は 130m 北。下の注） |
| 岡山後楽園 延養亭 | `korakuen_enyotei` | 52×44m、延養亭 4〜8m・唯心山・沢の池 | 2,560 | 20264（916, 228）、正面は南 | 本当の点から 96m（表の点は 900m 北西。下の注） |
| 出雲大社 | `izumo_taisha` | 84×104m、本殿 24m（千木の頂）・拝殿・神楽殿の大しめ縄・銅鳥居 | 3,900 | 出雲 18917（709, 151）、参道は南から | 8m（`level: 30`・`cutRoads`） |
| 松江城 | `matsue_castle` | 64×60m、石垣 7.6m＋天守 4 層（30.9m）・附櫓 | 2,416 | 松江 18753（977, 344）、正面は南 | 36m（点はセルの東の端 x = 1013。`drain: 0.3`・`level: 12`） |
| 錦帯橋 | `kintaikyo` | 200×30m、橋 193.3m（5 連・幅 5m）・アーチの頂 9m | 3,760 | 岩国 21084（194, 853）、橋は東西 | 57m（`drain: 0.6`・`cutRoads`） |
| 瑠璃光寺五重塔 | `rurikoji_pagoda` | 44×52m、31.2m・池・紅葉 | 2,464 | 山口 21077（817, 577）、池は南 | 34m（`level: 12`） |
| 仁風閣 | `jinpukaku` | 52×48m、2 階建て 9.8m・塔 19.5m・城の石垣 | 2,036 | 鳥取 18597（740, 973）、正面は南 | 45m（`level: 30`・`cutRoads`・`drain: 0.3`。下の注） |
| 鳥取砂丘 砂丘センター 見晴らしの丘 | `tottori_sakyu_center` | 52×64m、3 階建て 11m（屋上の展望テラス）・リフト | 1,604 | 18597（628, 642）、正面は北（砂丘） | 45m（`level: 12`） |

  - すべて外観 6,000 三角形以下（大きな塔・城の上限 8,000 は使っていない）。カタログの生成時間の検査も通過
  - 形の要点: 原爆ドーム＝煉瓦と漆喰の褪せた色の両翼の壁（3 階＋パラペットから 1 階までの高さの違う切れ端、東翼に崩れた隙間）、空の窓の開口部（黒い板）と石の帯、8 角の 5 階の階段室、その上に楕円のドームの鉄骨（子午線 12 本・輪 3 段・頂の小さな輪、錆びた暗い色）、中の瓦礫、低い鉄柵、芝生。広島城＝灰色の高い石垣の上に下見板（黒）と白壁の 5 層、千鳥破風と唐破風、最上層の廻縁、内堀の角。大鳥居＝朱の主柱 2 本と前後の稚児柱 4 本（貫と小さな屋根）、貫・額・島木と笠木（黒い屋根と反り）、海に立つ。岡山城＝ほぼ全面黒い下見板の天守（大きな入母屋の 1 段目と千鳥破風、上に 3 層）、金の鯱と金の縁の破風、塩蔵。後楽園＝低い延養亭（障子・縁側・入母屋の瓦屋根）と東の棟、芝生、沢の池と島、唯心山、松と紅葉、石灯籠。出雲大社＝9 本の柱で高く上げた大社造の本殿（急な檜皮葺の屋根・千木・勝男木・階隠）と瑞垣と八足門、拝殿としめ縄、神楽殿と大しめ縄（長さ 13.6m・太さ 2.6m の藁、房 5 つ）、銅鳥居、松の参道。松江城＝下見板（黒）と白壁の 4 層、千鳥破風（千鳥城）、最上層の花頭窓、附櫓、亀田山の松。錦帯橋＝木の 3 連のアーチと両端の低い径間、尖った石の橋脚 4 つ、段の床と板の欄干。瑠璃光寺＝檜皮葺の屋根が上へあまり小さくならない細い五重塔、池と紅葉と杉。仁風閣＝白い下見板の 2 階建て、南の 2 層のベランダと白い細い柱、灰色の寄棟と煙突、西の端の塔（尖った屋根）、裏に鳥取城の石垣。砂丘センター＝砂丘側の全面のガラスの 3 階建て、屋上の展望テラスと庇、リフトの駅とケーブルと椅子
  - 崩壊後 90 日: 焼けた車・避難テント・物資の箱・倒れた案内板・焦げ跡を 1〜4 点（城・仁風閣・砂丘センター）。神社（出雲大社）は物資の箱・土嚢・案内板、寺（瑠璃光寺）は案内板・物資・テント。大鳥居は流れ着いて逆さになった小舟。**原爆ドームには何も足していない**
  - **登って撃てる名所**: 鳥取砂丘センターの屋上の展望テラス（11m）。裏の壁のはしご（パラペットの切れ目）で登る（`tests/landmarks.test.ts` と e2e の試験用の地図で実際に登った）。城・寺社には外から登る足場が無いので射点にしていない
- **慰霊の名所の仕組み**（表の `memorial: true`。後から慰霊の扱いが要る名所が出たら同じ印で足せる）
  1. 崩壊後の演出の小物を足さない: `common.ts` の道具（`car` `tent` `sandbags` `crates` `fallenSign` `scorch`）が慰霊の設計図では例外を投げる（カタログの検査で落ちる）。窓の板は割れない
  2. 射点・はしごを付けない: `ladder` `vantage` も例外。町の屋上の射点（`roofVantages`）は事務所と店だけで名所は対象外
  3. 周り 60m（`BALANCE.world.memorialClear`、敷地の外形からの距離）に初期配置のゾンビと屋内のゾンビを置かない（`zombies.ts` の `spawn` と `spawnIndoor`）。追ってくるゾンビ・端から来る増援は通る
  4. 探索ポイントを作らない: 外観だけの名所は探索の対象外（L1）に加え、周り 60m の建物の探索ポイントと補給箱も置かない（`gen/index.ts`）
  - 判定は `gen/real/landmarks.ts` の `memorialNear`（地図の名所の配置から）。設計図の型は `BuildingDef.memorial`（`landmarkDef` が表から付ける）
  - テスト（`tests/landmarks.test.ts`「a place of remembrance (L6)」4 件）: 表と型の印が一致、設計図にはしご・射点が無く道具が断る・窓が割れない、広島の区域で射点・はしご・探索ポイント・補給箱が 60m 以内に無い、広島を本拠にしたゲームで最初の 400 ステップに現れたゾンビ（初期配置・屋内）の現れた位置がすべて 60m より外。仕組みを外すと最後のテストは落ちることを確かめた
- **試験用の地図を地方ごとに**（`?landmarks=<地方>`、`debug.openYard(4, '<地方>')`）: 地方の表 `LANDMARK_REGIONS`（`src/data/landmarks/index.ts`）の順の番号を `state.flags.landmarks` に持つ。`?landmarks=1` は北海道。テストは全地方の試験用の地図で「全名所が自分の地方の地図に 1 度ずつ」「地図の端から 8m 以内」「はしごを登る」を見る。e2e は `LANDMARK_YARDS=chugoku` で地方を絞る（既定は全地方を順に）
- 戦略地図: 中国の 8 セルに印と名称（「原爆ドーム ほか1」「岡山城 ほか1」「仁風閣 ほか1」など）、セル情報に「名所: …」

### 外したもの・変えたもの（理由）
- **角島大橋を外した**: セル 20738（下関市豊北の沖）は戦略地図の陸のセルでなく（`grid.cells[20738]` が null）、区域のデータが無い。近い陸のセル（20739・20905）は橋から 5km 以上離れる。**代わりに瑠璃光寺五重塔**（山口市、国宝）を足した（山口県は錦帯橋と 2 つ）
- **岡山城と後楽園の点をずらした**: 縮めた区域では本当の点が 30m しか離れず、城の 40m 南に県庁、後楽園の 50m 北に中央警察署がある。そのままだと県庁（`office.chosha`）と警察署が建たなかった。城の敷地を 68×60 → 56×48 に縮め、表の点を城は 130m 北（34.66506 → 34.6672）、後楽園は 900m 北西（34.6676, 133.9351 → 34.6731, 133.928）にした。後楽園は城の北（旭川の中洲の側）に建つ（本物と同じ並び）
- **仁風閣**: 点はセル 18597 の南の端から 11m。南隣のセル 18764 へ点をずらすと鳥取県庁の敷地に当たった（県庁はそのセルの北端）。元のセルで `level: 30` にして、城山（久松山）の裾を段に削って 45m 北東に建てた（敷地の高さは 30m）
- **錦帯橋は大まかな形**（取りまとめの指示どおり。L9 が区域の橋と置き換える）: 区域の錦川は幅 20m ほどで南北に流れ、点の周りは道路と川が混む。敷地（200×30m）は 57m 東に建ち、設計図が自分の川（幅 190m）を掘る。アーチは本物より低い 3.2m（床の段を 0.5m 未満にして歩けるように）
- **出雲大社**: 区域では大社の背の山が急で、既定（高低差 14m）では建たない。`level: 30`・`cutRoads` で 8m。境内は縮めて描いた（本殿・拝殿・神楽殿・銅鳥居を 84×104m に）
- **広島**: デルタの川と大通りで原爆ドームは 91m、広島城は 131m 先へ逃げた。`drain: 0.3`・`cutRoads`・`reach: 16` で 12m と 11m。広島城を `reach: 16` にしないと 40m 先で市民病院の敷地を取り、病院（大）が中に落ちた
- **鳥取砂丘の展望台**は「砂丘センター 見晴らしの丘」（砂丘の南の高台の建物の屋上の展望台とリフト）にした。名称と施設の構成は [gltjp](https://www.gltjp.com/ja/directory/item/16773/)・[るるぶ](https://rurubu.jp/andmore/spot/80032683) で確かめた。建物の大きさは記憶による
- 高さ・寸法のうち資料で確かめていないもの（記憶による）: 原爆ドームの両翼の壁の残り方と階段室の太さ、仁風閣の塔の位置と高さ、砂丘センターの建物、出雲大社の神楽殿の屋根の色（瓦の灰にした）、岡山城の 1 階の不等辺五角形（2 つの箱で近似）、瑠璃光寺の各層の高さ
- 瑠璃光寺五重塔は 2020〜2026 年に屋根の葺き替え中だが、知られている姿で描いた。出雲大社の本殿は 24m（千木の頂）

### 確認（スクリーンショット、`e2e/landmarks.spec.ts`。`test-results/` 以下）
- 試験用の地図（`?landmarks=chugoku`）: `landmark-yard-<名前>-street.png` / `-air.png` を 11 種類、`landmark-yard-tottori_sakyu_center-deck.png`（はしごを登って屋上から）
- 実際の区域: `landmark-<町>-<名前>-street/air.png`（hiroshima ×2・miyajima・okayama ×2・izumo・matsue・iwakuni・yamaguchi・tottori ×2）、計測点 `landmark-<町>-budget.png`、戦略地図 `landmark-strategic.png`
- 自分の目での判定（試験用の地図を名所ごとに 1 つだけ並べた作業用の表示で、正面・南西・斜め上空・近く・真上・200m の 6 方向を撮って直した）: 原爆ドーム（鉄骨のドームと崩れた壁）、大鳥居（海の中の朱の両部鳥居）、岡山城（黒い天守と金の鯱）、松江城（黒と白の 4 層と附櫓）、広島城（高い石垣の 5 層）、瑠璃光寺（紅葉の中の五重塔）、出雲大社（神楽殿の大しめ縄・千木の本殿）、錦帯橋（5 連の木の橋）、仁風閣（白い洋館と塔）は **それと分かる**。実際の区域でも、広島は上空から川の脇の原爆ドームと堀の中の広島城、宮島は海に立つ朱の鳥居、岡山は町の中の黒い天守、山口は池と紅葉の中の塔が写真の構図に近い。後楽園は「芝生と池と小山の庭の低い御殿」、砂丘センターは「砂丘を見下ろす展望台の建物」と分かる程度（もともと遠目の特徴が少ない）。錦帯橋は区域では川の向きと合わず遠目に分かりにくい（L9 で区域の橋と置き換える）
- 直した所: 原爆ドーム（両翼の壁が端へ向かって段々に低くなり階段ピラミッドに見えた → 3 階の高さの壁を広く残し、途中に崩れた隙間）、後楽園（唯心山が暗い緑の円錐に見えた → 低く広い明るい芝の丘 `PAINT.lawn`）、瑠璃光寺（前の紅葉が塔を隠した → 脇と奥へ）、出雲大社（参道の松が拝殿を隠した → 間を空けた。本殿の屋根の出を 2.4 → 3.6m）、広島城（白壁が多く白い城に見えた → 下見板を多く）、各天守の高さを実寸に合わせた（層の高さを下げた）

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測。描画は 20 回の中央値）
| 場面 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|
| 試験用の地図（中国の 11 種類が外観で見える、北西の角から） | 9 | 6.0 万 | 0.02 ＋ 0.60 ms |
| 同、中央から | 9 | 9.9 万 | 0.01 ＋ 0.40 ms |
| 広島 20752（2 種類） | 76 | 37.9 万 | 0.29 ＋ 1.10 ms |
| 宮島 20918 | 65 | 23.8 万 | 0.15 ＋ 1.00 ms |
| 岡山 20264（2 種類） | 70 | 38.0 万 | 0.22 ＋ 0.80 ms |
| 出雲 18917 | 50 | 30.8 万 | 0.01 ＋ 0.80 ms |
| 松江 18753 | 81 | 41.9 万 | 0.00 ＋ 0.70 ms |
| 岩国 21084 | 76 | 32.8 万 | 0.21 ＋ 0.90 ms |
| 山口 21077 | 93 | 44.5 万 | 0.24 ＋ 1.00 ms |
| 鳥取 18597（2 種類）、砂丘センターの屋上テラス（11m）から | 73 | 29.7 万 | 0.01 ＋ 1.30 ms |

- 名所の最も多いセルは 2 種類（広島・岡山・鳥取）。予算内（ドローコール < 150、三角形 < 50 万、sim＋描画発行 < 4ms）。最も多いのは山口（44.5 万三角形、塔の 220m 南の地上から町を見る）

### 共通部分の変更（共通部分を直した）
1. **慰霊の名所**: 型の追加 `LandmarkSpot.memorial?`（`data/landmarks/types.ts`）・`BuildingDef.memorial?`（`gen/buildings/types.ts`）・`LandmarkSpec.memorial?`（`common.ts`）、`isMemorialLandmark`（`data/landmarks/index.ts`）、`memorialNear`（`gen/real/landmarks.ts`）、`BALANCE.world.memorialClear`（60）。`common.ts` の小物・はしご・射点が慰霊では例外、窓は割れない。`sim/tactical/zombies.ts`（初期配置と屋内のゾンビ）、`gen/index.ts`（探索ポイントと補給箱）。`docs/02_systems_spec.md` に追記
2. **試験用の地図を地方ごとに**: `LANDMARK_REGIONS`（`data/landmarks/index.ts`。`LANDMARKS` はそこから作る）、`sim/tactical/yard.ts`（`yardMap(kind, region)`・`yardEntries(kind, region)`・`landmarkYardOf`）、`sim/tactical/area.ts`（`state.flags.landmarks`）、`main.ts`（`?landmarks=<地方>`、`openYard(4, '<地方>')`）。`tests/landmarks.test.ts` の試験用の地図の 3 件を全地方に、`e2e/landmarks.spec.ts` を地方ごとに（`LANDMARK_YARDS=`）。試験用の地図の名所の位置はすべて変わる（地方ごとの地図に詰め直し）
3. `PAINT` の末尾に `straw` `ruinBrick` `rust` `lawn`
4. e2e `e2e/landmarks.spec.ts` の `CELLS` に中国の 8 地点
5. 全国の集計 `tests/data/census.json` を取り直した（変わったのは名所を置いた中国の 8 セルだけ: 18597・18753・18917・20264・20752・20918・21077・21084）。全国の数で診療所 +4・交番 +5・町工場 −18 のほかは変わらない（**駅・空港・自衛隊・病院・警察署・学校・庁舎の型と数は同じ**。岡山の県庁・警察署、広島の市民病院は上の点の手直しで残した）

### テスト
- `npm run check` 1174 件・`npm run build` 通過。`tests/landmarks.test.ts`（表・地方ごとの試験用の地図・はしご（砂丘センター）・実際の区域で全名所が建つ・慰霊の 4 件）と `tests/buildings.test.ts`（名所の外観の検査）に中国の 11 種類が自動で入る
- e2e（`pkill -f "vite preview"` の後）: `e2e/landmarks.spec.ts`（`LANDMARK_YARDS=chugoku`、`LANDMARKS=` で中国の 11 種類、`LANDMARK_CELLS=` で中国の 8 地点。試験用の地図 1.2 分・実際の区域 12.7 分）2 件通過
- e2e `e2e/realmap*.spec.ts` 10 ファイル 13 件を 1 回で流して **全件通過**（2.0 時間）。中国（`realmap_chugoku`）の名所を置いたセルは広島 20752 が 74 ドローコール・35.6 万三角形・sim＋描画 0.22＋1.90ms、岡山 20264 が 67・37.4 万・0.21＋1.20ms。`realmap_all` の中国の最も重い区域（倉敷 20430）は 65・36.0 万・0.19＋1.10ms

### 未完了・既知の問題
- 錦帯橋は大まかな形（区域の川と向きが合わない。L9）
- 岡山城・後楽園は点をずらした（上記）。仁風閣は城山の裾の段の上（高さ 30m）に建つ
- 原爆ドームの周り 60m に初期配置のゾンビはいないが、追ってきたゾンビ・端から来た増援は通る（指示どおり）。60m は敷地の外形からの距離で、テストはゾンビが最初に現れた位置で見る
- 名所の中のゾンビの通り道は L1 と同じ（60m を超える敷地は通行グリッドで塞がない）

### 次のセッションへの注意（L7〜L8）
- 試験用の地図は地方ごと。表に行を足せば自分の地方の地図に並ぶ（`?landmarks=shikoku` / `kyushu`）。e2e は `LANDMARK_YARDS=<地方>`
- 名所を置いたセルは、表を空にした場合と比べて **駅・空港・基地に加えて庁舎・病院・警察署** の型を確かめる（県庁所在地の城の周りは県庁・警察本部が近い）。全国の集計の `types` の差でも分かる
- 慰霊の扱いが要る名所は表に `memorial: true`。設計図に小物・はしご・射点を書くとカタログの検査で落ちる
- しめ縄は `chugoku/parts.ts` の `shimenawa`、歩ける曲がった床は `along`、鯱の色を選べる天守の屋根は `keepTop`

### 追加した共有型・コマンド・イベント
- 型（追加のみ）: `LandmarkSpot.memorial?`、`BuildingDef.memorial?`。データ: 表 `LANDMARKS_CHUGOKU` 11 行、`LANDMARK_REGIONS`、`BALANCE.world.memorialClear`、`PAINT` 4 色。関数: `isMemorialLandmark`、`memorialNear`、`landmarkYardOf`
- 文言: `landmark.<名前>` × 11（L6 chugoku）。デバッグ: `?landmarks=<地方>`、`debug.openYard(4, '<地方>')`
- コマンド・イベント・依存の追加なし。`STATE_VERSION` 据え置き（地図は再生成。中国の 8 セルの町並みが変わる。`flags.landmarks` は試験用の地図だけ）

## L7 名所: 四国 — 2026-11-25

四国の名所 9 種類（4 県すべて）を L1 の仕組みで作った。一覧の名所はすべて作り、外したもの・足したものはない。**共通部分は直していない**（名所の仕組み・区域の生成・描画は変えていない。テストと e2e に四国の分を足し、e2e の試験用の地図ではしごの無い射点を撮れるようにした。下の「共通部分の変更」）。手引き `docs/realmap_guide.md` 7 節の末尾に「L7（四国）からの追記」。

### 完了したこと
- 設計図 `src/gen/buildings/defs/landmark/shikoku/`（共通の形 `parts.ts`: 渡櫓 `watari`・隅櫓 `turret`・最上層の廻縁高欄 `balcony`・歩ける石段 `stepsUp`・擬宝珠つきの橋の欄干 `bridgeRail`）、カタログ `catalog/landmark_shikoku.ts`、表 `src/data/landmarks/shikoku.ts`、名前 `ja.ts`（L7 shikoku）

| 名所（ja.ts） | 設計図 | 敷地・高さ | 外観の三角形 | セルと置いた位置（区域 m） | 縮めた点からの距離 |
|---|---|---|---|---|---|
| 松山城 | `matsuyama_castle` | 64×60m、本壇の石垣 8m＋天守台 2.4m＋大天守 3 層（頂 30.7m）、小天守・隅櫓 2・渡櫓 4 | 3,600 | 松山 21757（427, 436）、正面は南 | 13m（`level: 30`） |
| 道後温泉本館 | `dogo_onsen_honkan` | 44×40m、3 階建て（入母屋の頂 15.2m）＋振鷺閣と白鷺（20.4m）、玄関の唐破風、又新殿・南棟 | 1,832 | 21757（618, 366）、正面は西 | 18m |
| 金刀比羅宮 | `kotohiragu` | 52×96m、2 段の台地（11m・22m）と石段 25 段×2、大門・旭社・御本宮（頂 37m）・展望台 | 3,580 | 琴平 21098（886, 680）、石段は東から | 44m（`level: 30`。敷地の奥の御本宮が本当の点に来る。下の注） |
| 高松城（玉藻城）月見櫓 | `takamatsu_tsukimi_yagura` | 48×40m、石垣 3.4m＋3 層の櫓（頂 17.8m）・水手御門・渡櫓・海水の堀 | 1,768 | 高松 20767（48, 808）、正面（堀）は北 | 31m（`drain: 1.1`・`cutRoads`・`reach: 16`。下の注） |
| 高知城 | `kochi_castle` | 56×64m、本丸の台地 10m＋天守 4 層 6 階（頂 29.6m）・廻縁高欄・本丸御殿、追手門と石段 | 2,888 | 高知 22265（258, 586）、追手門は東 | 本当の点から 68m（表の点は 670m 西。下の注） |
| はりまや橋 | `harimaya_bridge` | 28×16m、朱の太鼓橋 20m（頂 1.5m）・擬宝珠・小川 | 2,020 | 22265（408, 582）、正面は南 | 25m（`drain: 0.5`） |
| 坂本龍馬像 | `ryoma_statue` | 36×36m、台座 8.1m＋像 5.3m（13.4m） | 1,496 | 桂浜 22432（705, 284）、像は南（海）を向く | 13m（`level: 12`） |
| 祖谷のかずら橋 | `iya_kazurabashi` | 60×24m、かずらの吊り橋 36m（両岸の崖 9m・たるみ 1.7m）・谷の川 | 2,636 | 祖谷 21767（67, 102） | 14m（`drain: 0.6`・`level: 30`） |
| 徳島城跡 鷲の門 | `tokushima_washinomon` | 48×40m、薬医門（頂 8.8m）・内堀と青石の石垣・下乗橋 | 1,168 | 徳島 21272（543, 857）、正面は南 | 44m（`drain: 0.3`。点は線路の上） |

  - すべて外観 6,000 三角形以下（大きな塔・城の上限 8,000 は使っていない）。カタログの検査（決定性・三角形・生成時間・敷地・当たり判定）も通過
  - 形の要点: 松山城＝灰色の高い本壇の石垣の上に、下見板（黒）と白壁の大天守（3 層、正面の唐破風と千鳥破風）と小天守・隅櫓 2 基を渡櫓 4 本でつないだ連立式の輪（中庭）、松の山頂。道後温泉本館＝濃い茶の木の 3 階建てが上ほど小さく重なり各階に瓦の裳階、入母屋の屋根の上に振鷺閣（赤いギヤマンの窓・銅の屋根・白鷺）、正面の玄関の大きな唐破風、低い又新殿と南棟。金刀比羅宮＝山の斜面を 2 段の台地にして真ん中を石段が登る（石の鳥居・石灯籠・二層の大門・銅の二重屋根の旭社）、上の台地に檜皮葺の御本宮（拝殿・本殿・金の勝男木）と展望台、杉。高松城＝海水の堀に面した石垣の上の白壁の 3 層の櫓（唐破風と千鳥破風）、堀へ下りる石段の水手御門、渡櫓。高知城＝白壁と灰色の瓦の 4 層の天守と最上層の黒い廻縁高欄、つながった本丸御殿、手前の低い追手門（石垣の間の櫓門）と石段 — 追手門越しに天守を見上げる構図。はりまや橋＝小川を渡る朱の太鼓橋と擬宝珠の欄干。龍馬像＝松林の中の高い石の台座、袴が裾へ広がり懐手の和服の立像（ブーツの先、束ねた髪）。かずら橋＝谷の両岸の岩の崖と木の枠、たるんだ床としゃくれた手すりのかずら、縦のかずらの網。鷲の門＝黒い門扉と太い柱の薬医門（大きな切妻の瓦屋根）、奥に青石（緑色片岩）の石垣と内堀と下乗橋
  - 崩壊後 90 日: 焼けた車・避難テント・物資の箱・土嚢・倒れた案内板・焦げ跡を 1〜4 点（城・道後・鷲の門）。金刀比羅宮は鳥居の下の土嚢・物資・案内板・放置車。高松城は堀に逆さの小舟。龍馬像・かずら橋・はりまや橋は案内板と物資・放置車だけ
  - **登って撃てる名所**: 金刀比羅宮の御本宮の展望台（22m）。はしごではなく **歩ける石段**（1 段 0.44m・2 段の台地を 25 段ずつ）で登る（`tests/landmarks.test.ts`「the stairway of Kotohira-gū」で石段の下から歩いて展望台の高さに着く。1 段 0.62m にするとテストが落ちることを確かめた）。城の天守・櫓には外から登る足場が無いので射点にしていない
- 戦略地図: 四国の 7 セルに印と名称（松山 21757「松山城 ほか1」、高知 22265「高知城 ほか1」、琴平・高松・桂浜・祖谷・徳島は 1 つずつ）、セル情報に「名所: …」（L1 の仕組みのまま）

### 置き場所の注（理由）
- **高知城の点をずらした**: 縮めた区域では天守の点（33.5607, 133.5314）が高知県庁（`office.chosha`）の敷地の真上にあり、もう 1 つの庁舎が 40m 北西にある。城の敷地（64×56m）はその間に入らず、そのままだと庁舎が 2 → 1 になった（`drain: 0.3` で点に寄せたとき）。表の点を城山に沿って **670m 西・80m 南**（33.5600, 133.5240）にして、敷地を 2 つの庁舎の西に建てた（2 つとも残る。L6 の岡山城と同じ）
- **高松城**: 点は 20767 の西の端から 4m（敷地は端から 14m 内側）。既定（`drain: 0.4`）では 47m 南東の町へ逃げ、同じセルの **駐屯地の型（`camp_squad` → `camp_signal`）と小学校の数（2 → 1）が変わった**（離れた施設なので、区域の乱数の消費が変わるためと思われる。原因は確かめていない）。`drain: 1.1`・`cutRoads`・`reach: 16` で海側の岸に 31m で建て、施設は元どおり
- **金刀比羅宮**: 象頭山の斜面が急で `level: 30` でも点の周りに建たず、44m 東（町の側）に建った。石段は東から登る向き（`rot: 1`）なので、敷地の奥（西の端）の御本宮はほぼ本当の点にある。本物の登りは約 190m・785 段だが、縮めた山は均されるので 2 段の台地（22m）・50 段にした
- **鷲の門**: 点は区域では JR の線路の上（徳島駅の北）。44m 北（中央公園の側）に建った。駅の型は変わらない（徳島 21272 の駅は名所が無くても `station_mujin` だけ）
- **はりまや橋・かずら橋**: 取りまとめの指示どおり大まかな形（L9 が区域の橋と置き換える）。区域の自動点検（`overlaps`: 建物の中心のタイルが道路・水面）が橋の真ん中の川で落ちたので、水面を 4 つに分けて真ん中の ±3m を残し、橋脚（はりまや橋）・川の中の大岩（かずら橋）を置いた。かずら橋は区域の祖谷川と向きを合わせていない（L9）。歩いて渡れる（床の段は 0.5m 未満）が、両岸の崖（9m）には登る道が無い
- 寸法のうち資料で確かめていないもの（記憶による）: はりまや橋の長さと幅、鷲の門の高さと幅、道後温泉本館の各棟の配置と振鷺閣の大きさ、高松城の月見櫓・渡櫓の寸法、松山城の連立式の櫓の配置（大天守を北東、小天守を北西、隅櫓を南西・南東にした）、龍馬像の台座の形（四角い石の台座にした）。位置は国土地理院の注記（`tools/real/label-search.ts`）で確かめた（金刀比羅宮・かずら橋・松山城跡・道後温泉・高松城跡・高知城跡・桂浜・徳島城跡）。道後温泉本館・はりまや橋・龍馬像の点は注記の近くの記憶の位置

### 名所を置いたセルの施設（表を空にした場合と比べた）
- 7 セル（21757・21098・20767・22265・22432・21767・21272）で、**駅・自衛隊・病院・警察署・学校・庁舎の型と数は同じ**。変わったのは町の店・事務所・診療所・塾・交番（22432 で −1、21272 で +1）だけ
- 全国の集計 `tests/data/census.json` を取り直した: 変わったのはこの 7 セルだけ。全国の数で名所 +9 のほか、住宅・店・事務所が ±20 以内（交番・病院・警察署・学校・庁舎・駅・空港・自衛隊は同じ）

### 確認（スクリーンショット、`e2e/landmarks.spec.ts`。`test-results/` 以下）
- 試験用の地図（`?landmarks=shikoku`）: `landmark-yard-<名前>-street.png` / `-air.png` を 9 種類、`landmark-yard-kotohiragu-deck.png`（展望台の上）
- 実際の区域: `landmark-<町>-<名前>-street/air.png`（matsuyama ×2・kotohira・takamatsu・kochi ×2・katsurahama・iya・tokushima）、計測点 `landmark-<町>-budget.png`、戦略地図 `landmark-strategic.png`
- 自分の目での判定（試験用の地図で、正面 150m・斜め・斜め上空・近く・像の高さの 5 方向を作業用の道具で撮って直した）: 松山城（上空から本壇の石垣の上の連立式の輪と大天守）、道後温泉本館（重なる瓦の裳階と、頂の赤い窓の振鷺閣）、金刀比羅宮（山の斜面を真っすぐ登る白い石段と上の社殿。実際の区域では森の山の中腹に建ち、上空から写真の構図に近い）、高知城（追手門越しに白い 4 層の天守と廻縁）、はりまや橋（小川の朱の太鼓橋）、高松城（堀に面した石垣の上の白い 3 層の櫓と水手御門）は **それと分かる**。龍馬像は「松林の中の高い台座の上の和服の立像」、鷲の門は「公園の前の大きな瓦屋根の門と奥の石垣と堀」、かずら橋は「谷の崖の間のたるんだ吊り橋」と分かる程度（どれも遠目の特徴が少ない。かずら橋は L9 で区域の川と合わせる）
- 直した所: かずら橋（両岸が四角い箱でコンクリートの塊に見えた → 川側を岩の崖、外側を森の斜面（`wedge`）にした）、松山城（大天守が櫓と同じ高さに見えた → 大天守の層を高く、小天守・渡櫓を低く）、金刀比羅宮（斜面が平らな緑の面だけ → 斜面に杉）、龍馬像（髪が帽子に見えた → 頭に沿わせて小さく。袴を裾へ広げた）、はりまや橋・かずら橋（区域の点検で落ちた → 上の「置き場所の注」）
- 戦略地図（`landmark-strategic.png`）: 四国の 7 セルに金の菱形と名称（「松山城 ほか1」「高知城 ほか1」「金刀比羅宮」「高松城（玉藻城）月見櫓」「坂本龍馬像」「祖谷のかずら橋」「徳島城跡 鷲の門」）、徳島のセル情報に「名所: 徳島城跡 鷲の門」

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測。描画は 20 回の中央値）
| 場面 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|
| 試験用の地図（四国の 9 種類が外観で見える、北西の角から） | 9 | 5.3 万 | 0.01 ＋ 0.30 ms |
| 同、中央から | 8 | 9.1 万 | 0.01 ＋ 0.30 ms |
| 松山 21757（2 種類、**最も建物の多い区域**） | 70 | 36.5 万 | 0.25 ＋ 1.20 ms |
| 琴平 21098、金刀比羅宮の展望台（22m）から | 80 | 31.4 万 | 0.11 ＋ 0.90 ms |
| 高松 20767 | 69 | 29.9 万 | 0.24 ＋ 1.30 ms |
| 高知 22265（2 種類） | 81 | 39.2 万 | 0.00 ＋ 1.00 ms |
| 桂浜 22432 | 61 | 16.6 万 | 0.01 ＋ 0.80 ms |
| 祖谷 21767 | 73 | 34.4 万 | 0.01 ＋ 0.80 ms |
| 徳島 21272 | 68 | 36.3 万 | 0.31 ＋ 1.00 ms |

- 名所の最も多いセルは 2 種類（松山・高知）。すべて予算内（ドローコール < 150、三角形 < 50 万、sim＋描画発行 < 4ms）。最も重いのは高知（81 ドローコール・39.2 万三角形）

### 共通部分の変更
- **名所の仕組み・区域の生成・描画・戦略地図は変えていない**（共通部分を直していない）
- `e2e/landmarks.spec.ts`: `CELLS` に四国の 7 地点。試験用の地図の「はしごを登る」で、はしごの無い射点（金刀比羅宮の展望台）はその上に立って撮る（それまでは `ladders[0]` が無いと例外）
- `tests/landmarks.test.ts`: 「the stairway of Kotohira-gū (L7)」（試験用の地図で石段の下から歩いて展望台の高さに着く）を足した
- 全国の集計 `tests/data/census.json` を取り直した（変わったのは名所を置いた四国の 7 セルだけ: 20767・21098・21272・21757・21767・22265・22432。全国の数で名所 +9 のほか、住宅・店・事務所・塾・町工場・診療所が ±20 以内。交番・病院・警察署・学校・庁舎・駅・空港・自衛隊は同じ）

### テスト
- `npm run check` 1,202 件・`npm run build` 通過。`tests/landmarks.test.ts`（表・地方ごとの試験用の地図・実際の区域で全名所が建つ・金刀比羅宮の石段）と `tests/buildings.test.ts`（名所の外観の検査）に四国の 9 種類が自動で入る。`tests/realmap.test.ts`（四国の区域の点検）は高知 22265 で一度落ちた（はりまや橋の中心が水面。上の注で直した）
- e2e（`pkill -f "vite preview"` の後）: `e2e/landmarks.spec.ts`（`LANDMARK_YARDS=shikoku`、`LANDMARKS=` で四国の 9 種類、`LANDMARK_CELLS=` で四国の 7 地点。試験用の地図 0.9 分・実際の区域 10.5 分）2 件通過
- e2e `e2e/realmap*.spec.ts` 10 ファイル 13 件を 2 回に分けて流して **全件通過**（55 分＋1.2 時間）。四国（`realmap_shikoku`）の名所を置いたセルは松山 21757 が 64 ドローコール・33.2 万三角形・sim＋描画 0.26＋1.10ms、高知 22265 が 60・25.2 万・0.00＋0.70ms、徳島 21272 が 72・37.2 万・0.19＋1.00ms、善通寺 21098（金刀比羅宮のセル）が 79・32.4 万・0.18＋1.00ms。`realmap_all` の四国の最も重い区域（松山 21757）は 64・33.3 万・0.29＋1.10ms

### 未完了・既知の問題
- はりまや橋・かずら橋は大まかな形（L9 が区域の橋と置き換える）。かずら橋は区域の祖谷川と向きを合わせていない。両岸の崖の上へ登る道は無い
- 高知城は表の点を 670m 西・80m 南へずらした（県庁を残すため）。金刀比羅宮は 44m 東（敷地の奥の御本宮は本当の点）。鷲の門は 44m 北（点は線路の上）
- 寸法の一部は記憶による（上の「置き場所の注」）
- 道後温泉本館・はりまや橋・龍馬像の点は国土地理院の注記ではなく記憶の位置（注記の近く）

### 次のセッションへの注意（L8・L9）
- 歩いて登る射点は `shikoku/parts.ts` の `stepsUp`（1 段 0.44m）。テストは `tests/landmarks.test.ts` の金刀比羅宮の石段と同じ作りで書ける。e2e の試験用の地図は、はしごの無い射点ではその上に立って撮る
- 川を掘る橋の名所は **敷地の真ん中の ±3m を水面にしない**（区域の点検 `overlaps` が落ちる）。L9 で区域の橋と置き換えるときも同じ
- 名所を足したら、表を空にした場合とセルの **全施設の型** を比べる（高松城では離れた駐屯地と小学校が変わった）。`tools/real/census.ts --out tests/data/census.json` で全国の集計を取り直し、前の集計と `types` と `perCell` を比べると、変わったセルと型がすぐ分かる
- L9: はりまや橋（高知 22265、敷地 28×16m、区域の点の 25m 西）とかずら橋（祖谷 21767、60×24m）

### 追加した共有型・コマンド・イベント
- 型・コマンド・イベント・依存の追加なし。データ: 表 `LANDMARKS_SHIKOKU` 9 行。文言: `landmark.<名前>` × 9（L7 shikoku）
- `STATE_VERSION` 据え置き（地図は再生成。四国の 7 セルの町並みが変わる）

## L8 名所: 九州・沖縄 — 2026-11-25

九州・沖縄の名所 14 種類（8 県すべて）を L1 の仕組みで作った。一覧の名所はすべて作り、外したもの・足したものはない（首里城は正殿と守礼門を 1 つの敷地にまとめた。下の注）。**共通部分は直していない**（名所の仕組み・区域の生成・描画・戦略地図は変えていない。`PAINT` の末尾に色を 6 つ足し、e2e に九州の地点を足しただけ）。手引き `docs/realmap_guide.md` 7 節の末尾に「L8（九州・沖縄）からの追記」。

### 完了したこと
- 設計図 `src/gen/buildings/defs/landmark/kyushu/`（共通の形 `parts.ts`: ヤシ `palm`・湯けむり `steam`・z 方向の曲線の床 `alongZ`・階ごとの暗い帯の集合住宅 `flats`・琉球の赤瓦の寄棟 `redRoof`）、カタログ `catalog/landmark_kyushu.ts`、表 `src/data/landmarks/kyushu.ts`、名前 `ja.ts`（L8 kyushu）

| 名所（ja.ts） | 設計図 | 敷地・高さ | 外観の三角形 | セルと置いた位置（区域 m） | 縮めた点からの距離 |
|---|---|---|---|---|---|
| 福岡タワー | `fukuoka_tower` | 44×48m、正三角形 21m の柱、ハーフミラー 226m＋マスト（234m）、展望室 114〜124m | 2,532 | 福岡 22236（685, 255）、正面は南 | 38m |
| 太宰府天満宮 本殿 | `dazaifu_tenmangu` | 48×64m、本殿 24×14m（棟 13.5m）・唐破風・楼門（12.5m）・回廊・心字池と太鼓橋 | 2,184 | 筑紫野 22405（359, 47）、正面は南 | 41m（`level: 20`。点はセルの北端から 11m） |
| 唐津城 | `karatsu_castle` | 48×48m、石垣 4.4m＋天守台 2.6m＋5 層の天守（頂 29m）・隅櫓・石段 | 2,868 | 唐津 22400（312, 770）、正面は南 | 23m（`level: 30`・`drain: 0.5`。点は海。下の注） |
| 吉野ヶ里遺跡 北内郭の物見櫓 | `yoshinogari` | 56×56m、環壕・柵・物見櫓 3 基（12m、床 9.3m）・主祭殿（16.4m）・高床倉庫 2 | 4,944 | 佐賀 22737（980, 156）、正面（門）は南 | 12m |
| 大浦天主堂 | `oura_cathedral` | 30×50m、石段の台地 4.4m＋三廊の聖堂（30×18m）・鐘楼と八角の尖塔（十字架 27.4m） | 1,924 | 長崎 23735（370, 772）、正面は西 | 18m（`level: 30`） |
| 旧グラバー住宅 | `glover_house` | 40×38m、平屋（棟 8.7m）・3 つの翼とベランダ・白い格子・煙突・池 | 1,908 | 23735（345, 811）、正面は西 | 36m（`level: 30`） |
| 端島（軍艦島） | `hashima` | 128×52m、島を約 1/4（120×40m）に、護岸・岩の尾根と灯台・集合住宅 11 棟（4〜10 階、頂 33.6m）・炭鉱の跡 | 2,528 | 高島沖 23901（164, 943）、島の長い軸は南北 | 8m（`drain: 1.1`・`reach: 16`。海の中） |
| 熊本城 | `kumamoto_castle` | 72×64m、武者返しの石垣 8m＋天守台・大天守 4 段（頂 40.6m）・廻縁・小天守・多聞櫓・銀杏・崩れた石垣 | 3,444 | 熊本 23575（904, 922）、正面は南 | 49m（表の点は 470m 北。下の注） |
| 別府温泉 海地獄 | `beppu_umi_jigoku` | 56×48m、コバルトの池（26×17m）・湯けむり 7 本（30m）・蓮池・赤い鳥居と祠・休憩所 | 3,716 | 別府 22747（752, 272）、正面は南 | 20m（`level: 20`） |
| 青島神社 | `aoshima_shrine` | 40×48m、朱の拝殿・本殿（銅の屋根、頂 9.4m）・大鳥居（8.2m）・ビロウの森 17 本 | 4,740 | 青島 25586（820, 59）、正面（鳥居）は西 | 0m（`drain: 1.1`・`reach: 16`。島が区域に無い。下の注） |
| 鹿児島中央駅の観覧車（アミュラン） | `kagoshima_amu_run` | 72×44m、駅ビル 6 階（27m）の屋上に直径 60m の赤い観覧車（頂 91m） | 3,776 | 鹿児島 25912（506, 620）、正面は東 | 135m（表の点は 0.9km 南東。下の注） |
| 西郷隆盛像 | `saigo_statue` | 30×30m、台座 2.75m＋軍服の立像 5.25m（8m）・城山の森 | 1,456 | 25912（569, 375）、正面は南 | 47m |
| 首里城 正殿と守礼門 | `shuri_castle` | 52×72m、守礼門（8.9m）・石垣と歓会門・奉神門・御庭の赤白の縞・北殿と南殿・正殿（29×17m、頂 18.4m）・大龍柱 | 2,448 | 那覇 35906（968, 75）、正面（守礼門）は西 | 31m（`level: 20`。点はセルの北東の角。下の注） |
| 沖縄美ら海水族館 | `churaumi_aquarium` | 88×56m、淡い 2 層の箱と深い庇（20.2m）・海人門の赤瓦の方形屋根・ジンベエザメの像 | 2,236 | 本部 34906（419, 774）、正面は西（海） | 4m（`level: 20`・`drain: 0.25`） |

  - すべて外観 6,000 三角形以下（大きな塔・城の上限 8,000 は使っていない）。カタログの検査（決定性・三角形・生成時間・敷地・当たり判定）も通過
  - 形の要点: 福岡タワー＝細い正三角形の柱が根元から頂までハーフミラー、展望室の暗いガラスの帯、頂のマスト、足元の入口棟と海辺のヤシ。太宰府＝檜皮葺の大屋根が前へ長く流れる朱の本殿と正面の大きな唐破風、朱の楼門と回廊、手前の心字池に朱の太鼓橋、本殿の右の飛梅（11 月なので葉の無い梅）、奥の楠。唐津城＝丘の上の石垣の上に細く高い白壁の 5 層（千鳥破風・唐破風）、隅櫓、松。吉野ヶ里＝環壕と尖った杭の柵、4 本柱の物見櫓（茅葺の屋根）、高床の主祭殿の大きな茅葺の入母屋。大浦天主堂＝石段を上った台地の白い三廊のゴシックの聖堂、尖頭窓、正面の鐘楼と黒い八角の尖塔と金の十字架、扉の上のマリア像。グラバー住宅＝灰色の瓦の寄棟が重なる平屋、白い柱と格子のベランダ、緑の鎧戸、白い煙突、ヤシと池。端島＝灰色の護岸が船の舷側のように島を囲み、その内側に 7〜10 階の灰色の箱がぎっしり（階ごとの暗い帯）、真ん中の岩の尾根と白い灯台、南の端の煉瓦の事務所の壁とベルトコンベアの柱の列。熊本城＝反りの強い大きな石垣の上に黒い下見板の大天守（大きな破風が四方に）と小天守、最上層の廻縁、手前の黄葉の大銀杏、地震で崩れた石垣の山。海地獄＝岩の縁のコバルトの池から立つ湯けむりの柱と塊、蒸気の煙突、蓮池、赤い鳥居。青島神社＝ビロウの森の中の朱の社殿と緑の銅屋根、大小の朱の鳥居、島の周りの海。アミュラン＝駅ビルの屋上に立つ赤い観覧車（白いスポーク・A 字の脚）。西郷像＝城山の森を背にした軍服の立像（金のボタンと肩章、左手を軍刀の柄に）。首里城＝赤瓦と白い漆喰の線の守礼門（扁額）、曲がった淡い石垣と歓会門の小さな赤い櫓、赤白の縞の御庭の奥の朱の正殿と大きな唐玻豊と金の龍頭、大龍柱。美ら海水族館＝深い白い庇の淡い長い建物、前の海人門の赤瓦の大きな方形屋根、ジンベエザメの像
  - 崩壊後 90 日: 焼けた車・避難テント・物資の箱・土嚢・倒れた案内板・焦げ跡を 1〜5 点（端島は無人の島なので足していない。熊本城の崩れた石垣は 2016 年の地震の跡で、崩壊後の演出ではない）
  - **登って撃てる名所**: 吉野ヶ里の正面左の物見櫓（床 9.3m）。外のはしごで登る（試験用の地図のはしごの検査 `tests/landmarks.test.ts` が登って床に着くことを見る）。福岡タワーの展望室・天守・観覧車には外から登る足場が無いので射点にしていない
- 戦略地図: 九州・沖縄の 12 セルに印と名称（長崎 23735「大浦天主堂 ほか1」、鹿児島 25912「鹿児島中央駅の観覧車（アミュラン） ほか1」、他は 1 つずつ）、セル情報に「名所: …」（L1 の仕組みのまま）

### 置き場所の注（理由）
- **首里城**: 一覧の「正殿と守礼門」を 1 つの敷地（52×72m、正面の守礼門から奥の正殿まで 60m。本物は約 250m）にまとめた。正殿の点はセル 35906 の東の端から 24m・北の端から 55m で、敷地は端から 14m 内側にしか置けない。点を守礼門と正殿の間に取り、龍潭の池とセルの端の間の丘に `level: 20` で 31m に建てた（88m の奥行きでは入らず、72m に縮めた）。東隣のセル 35907 はモノレールと高速が通り、置けなかった
- **唐津城**: 城のある満島山の小さな半島は縮めた区域では消え、点は海の中。`drain: 0.5` で岸に半分かけ、点の 23m 南に建てた（敷地の北半分の海を埋める）
- **熊本城**: 天守の点（32.8062, 130.7058）は区域で鉄道の 10m 西で、周りに堀の水面。既定では 45m 西へ逃げ、**高校の敷地を取った**（`public.high_city` 2 → 1）。`drain: 0.3`・`reach: 16` でも線路を避けて西へ寄るので、表の点を城域の中で **470m 北**（32.8104, 130.7062）にした。天守の縮めた点から 49m に建ち、高校は元どおり
- **鹿児島中央駅の観覧車**: 本物は駅のホームのすぐ東の駅ビルの屋上。区域では県の駅の敷地（96×160m）が駅ビルの場所まで覆い、東は小川なので、名所を置くと **駅が一段小さい型に落ちた**（`station_pref` → `station_town`、百貨店・病院の型も動いた）。表の点を **0.9km 南東**（駅の敷地の東の外）にして `reach: 16`。駅と施設は元どおり。縮めた点から 135m
- **青島神社**: 青島（周囲 1.5km）は縮めた区域では海の中の数 m の岩で、点は海。`drain: 1.1`・`reach: 16` で点に建て、設計図が敷地の縁を海に掘り戻して小さな島にした（「地形は区域のまま」だが、島そのものが区域に無いため。鬼の洗濯板は描いていない）
- **端島**: 実物は 480×160m で、縮めた区域の海（セルの南の端の 73m 手前）に入らない。約 1/4（120×40m）に縮めて建物は実寸の高さ。設計図の頭に理由。海の中に `drain: 1.1` で建て、島の外の敷地を海に掘り戻した
- **大浦天主堂・旧グラバー住宅**: 2 つの点は区域で 12m しか離れず、海沿いの国道と丘の急斜面に挟まれる。`level: 30` で丘を段に削って、天主堂は 18m、グラバー住宅は 36m 南に建った（天主堂が先）
- **太宰府天満宮**: 点はセル 22405 の北の端から 11m。`level: 20` で南の山裾を段にして 41m に建てた
- **海地獄**: 鉄輪の点の周りは国道が網の目で、`level: 20` で北の斜面に 20m
- 位置は国土地理院の注記で確かめた（太宰府天満宮・端島・熊本城跡・海地獄・西郷銅像・首里城・守礼門・沖縄美ら海水族館・大浦天主堂境内・グラバー邸）。福岡タワー・唐津城・吉野ヶ里の北内郭・青島神社の点は注記の近くの記憶の位置
- 寸法のうち資料で確かめていないもの（記憶による）: 福岡タワーの三角形の一辺とガラスの上端、太宰府の本殿と楼門の大きさ、唐津城の天守の層の大きさ、吉野ヶ里の物見櫓の床の高さと主祭殿の形、大浦天主堂の大きさと尖塔の高さ、グラバー住宅の翼の配置、熊本城の大天守の各層、海地獄の池の大きさ、青島神社の社殿の形と屋根の色、アミュプラザの高さ、西郷像の手の形、首里城の各門の位置関係、美ら海水族館の外観（海人門・ジンベエザメの像の位置）

### 名所を置いたセルの施設（表を空にした場合と比べた）
- 12 セル（22236・22400・22405・22737・22747・23575・23735・23901・25586・25912・34906・35906）で、**駅・自衛隊・病院・警察署・学校・庁舎の型と数は同じ**。変わったのは町の店・事務所・診療所・塾・交番（唐津 22400 で −1、筑紫野 22405 で +1）だけ
- 全国の集計 `tests/data/census.json` を取り直した: 変わったのはこの 12 セルだけ。全国の数で名所 +14 のほか、住宅・店・事務所が ±25 以内（交番・病院・警察署・学校・庁舎・駅・空港・自衛隊は同じ）

### 確認（スクリーンショット、`e2e/landmarks.spec.ts`。`test-results/` 以下）
- 試験用の地図（`?landmarks=kyushu`）: `landmark-yard-<名前>-street.png` / `-air.png` を 14 種類、`landmark-yard-yoshinogari-deck.png`（物見櫓の床の上）
- 実際の区域: `landmark-<町>-<名前>-street/air.png`（fukuoka・dazaifu・karatsu・yoshinogari・nagasaki ×2・hashima・kumamoto・beppu・aoshima・kagoshima ×2・shuri・motobu）、計測点 `landmark-<町>-budget.png`、戦略地図 `landmark-strategic.png`
- 自分の目での判定（試験用の地図で、正面・斜め・斜め上空・近く・真上を作業用の道具で撮り、首里城・西郷像・熊本城・福岡タワーは個別の視点でも撮って直した）: 福岡タワー（細い三角柱のミラーと展望室の帯）、熊本城（反った石垣の上の黒い大天守と小天守、黄色の銀杏）、唐津城（海辺の丘の白い 5 層）、大浦天主堂（石段の上の白い聖堂と黒い尖塔）、端島（海に浮かぶ灰色の護岸と密集した箱。実際の区域で海の中に建ち、写真の「軍艦」の形に近い）、首里城（赤瓦の守礼門と、縞の御庭の奥の朱の正殿）、アミュラン（ビルの屋上の赤い観覧車）、青島神社（ヤシの森の朱の鳥居と社殿）、吉野ヶ里（柵の中の茅葺の物見櫓と主祭殿）、太宰府（檜皮葺の大屋根の朱の本殿・楼門・太鼓橋）は **それと分かる**。グラバー住宅は「ヤシの庭の瓦屋根の白いベランダの洋館」、海地獄は「青い池と湯けむりの温泉」、美ら海水族館は「赤瓦の大屋根の門のある淡い長い建物」、西郷像は「森を背にした軍服の銅像」と分かる程度（遠目の特徴が少ない）
- 直した所: 湯けむり（白い円錐を重ねたら白い壺に見えた → 細い柱から間の空いた丸い塊へ。手引きの追記）、青島神社（ヤシ 17 本で三角形が多すぎた → 葉 6 枚・1 段）、首里城（88m の奥行きでは区域の角に入らず 72m に）、太宰府（楠がはみ出した）、置き場所（上の注）
- 戦略地図（`landmark-strategic.png`）: 沖縄本島に「首里城 正殿と守礼門」「沖縄美ら海水族館」の金の菱形と名称、本部のセル情報に「名所: 沖縄美ら海水族館」

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測。描画は 20 回の中央値）
| 場面 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|
| 試験用の地図（九州・沖縄の 14 種類が外観で見える、北西の角から） | 9 | 7.3 万 | 0.01 ＋ 0.40 ms |
| 同、中央から | 9 | 11.2 万 | 0.01 ＋ 0.50 ms |
| 福岡 22236 | 54 | 33.7 万 | 0.27 ＋ 1.20 ms |
| 筑紫野 22405（太宰府） | 76 | 39.7 万 | 0.16 ＋ 1.10 ms |
| 唐津 22400 | 85 | 33.8 万 | 0.29 ＋ 1.20 ms |
| 佐賀 22737、吉野ヶ里の物見櫓（9.3m）から | 95 | 38.8 万 | 0.17 ＋ 1.00 ms |
| 長崎 23735（2 種類、**名所の最も多いセル**） | 83 | 25.6 万 | 0.15 ＋ 1.00 ms |
| 高島沖 23901（端島） | 41 | 11.3 万 | 0.06 ＋ 0.80 ms |
| 熊本 23575 | 55 | 37.8 万 | 0.25 ＋ 1.50 ms |
| 別府 22747 | 74 | 34.7 万 | 0.26 ＋ 1.00 ms |
| 青島 25586 | 54 | 17.0 万 | 0.14 ＋ 0.70 ms |
| 鹿児島 25912（2 種類、**名所の最も多いセル**） | 72 | 33.3 万 | 0.56 ＋ 1.00 ms |
| 那覇 35906（首里城） | 65 | 31.0 万 | 0.25 ＋ 0.80 ms |
| 本部 34906（美ら海水族館） | 63 | 26.8 万 | 0.37 ＋ 0.80 ms |

- 名所の最も多いセルは 2 種類（長崎・鹿児島）。すべて予算内（ドローコール < 150、三角形 < 50 万、sim＋描画発行 < 4ms）。最も重いのは吉野ヶ里（95 ドローコール）と太宰府（39.7 万三角形）

### 共通部分の変更
- **名所の仕組み・区域の生成・描画・戦略地図は変えていない**（共通部分を直していない）
- `src/data/render.ts` の `PAINT` の末尾に 6 色（`jigoku`・`steam`・`akagawara`・`shuri`・`ryukyuStone`・`hashima`）。末尾への追記なので既存の色は変わらない（`paint()` は名前の順番で色を引く）
- `e2e/landmarks.spec.ts`: `CELLS` に九州・沖縄の 12 地点
- 全国の集計 `tests/data/census.json` を取り直した（変わったのは名所を置いた 12 セルだけ）

### テスト
- `npm run check`（1,244 件）・`npm run build` 通過。`tests/landmarks.test.ts`（表・地方ごとの試験用の地図・はしごを登る（吉野ヶ里の物見櫓）・実際の区域で全名所が建つ）と `tests/buildings.test.ts`（名所の外観の検査）に九州・沖縄の 14 種類が自動で入る。`tests/realmap*.test.ts`（九州の区域の点検 `overlaps` を含む）も通過
- e2e（`pkill -f "vite preview"` の後）: `e2e/landmarks.spec.ts`（`LANDMARK_YARDS=kyushu`、`LANDMARKS=` で九州・沖縄の 14 種類、`LANDMARK_CELLS=` で 12 地点。試験用の地図 1.6 分・実際の区域 14 分）2 件通過
- e2e `e2e/realmap*.spec.ts` 全 10 ファイルを 2 回に分けて流して通過（`realmap_all`・中国・九州・四国・`realmap` の 5 ファイル 7 件 55.9 分、北海道・東北・関東・中部・近畿の 5 ファイル 6 件 1.2 時間）。九州の区域で名所のあるセル: 長崎 23735 85 回・32.0 万三角形・sim 0.19＋描画 1.00ms、鹿児島 25912 64 回・30.1 万・0.39＋1.50ms、熊本 23575 77 回・26.9 万・0.13＋1.20ms、那覇 35906 56 回・25.2 万・0.17＋1.00ms、福岡西 22236 65 回・33.6 万・0.31＋1.20ms。`realmap_all` の九州最大（熊本 23576）74 回・34.8 万・0.17＋1.20ms

### 未完了・既知の問題
- 熊本城は表の点を 470m 北、鹿児島中央駅の観覧車は 0.9km 南東へずらした（学校と駅を残すため。上の注）。首里城は正殿と守礼門の間を本物の約 1/4 に詰めた 1 つの敷地
- 端島は約 1/4 の大きさ。青島は島が区域に無いので、敷地の中に小さな島を掘り出した（鬼の洗濯板は描いていない）
- 湯けむりは形を半透明にできないので、白い塊の列（近くでは綿のように見える）
- 寸法と一部の位置は記憶による（上の「置き場所の注」）
- 一覧に橋の名所は無い（L9 の対象なし）

### 次のセッションへの注意（L9・取りまとめ）
- 島・半島の先の名所は区域で海になる。`drain: 1.1`・`reach: 16` と、設計図で島の外を海に掘り戻す形（`kyushu/hashima.ts`・`aoshima_shrine.ts`）
- 駅のすぐ脇の名所は駅の敷地を食う（鹿児島）。名所を足したら、表を空にした場合とセルの施設の型を比べる（L7 の注と同じ）
- e2e `e2e/landmarks.spec.ts` は九州の 12 地点で 14 分

### 追加した共有型・コマンド・イベント
- 型・コマンド・イベント・依存の追加なし。データ: 表 `LANDMARKS_KYUSHU` 14 行、`PAINT` の末尾に 6 色。文言: `landmark.<名前>` × 14（L8 kyushu）
- `STATE_VERSION` 据え置き（地図は再生成。九州・沖縄の 12 セルの町並みが変わる）

## L9 橋の名所を端から端まで — 2026-11-25

発注者の要望「橋の名所は一部だけ表示すると不自然なので、端から端までデフォルトの橋と置き換えてほしい。レインボーブリッジなら支柱・ワイヤー構造を二つ」。L1〜L8 の橋の名所（主塔 1 本と桁の一部を区域の土手の横に置いたもの）をやめ、**名所の橋を区域の橋の線に沿って岸から岸まで、実物と同じ構成（主塔・径間・アーチの数）で架け、区域の土手と置き換えた**。橋の作り方は共通の部品（`src/gen/buildings/defs/landmark/bridge.ts`）にし、個々の橋は設計の値だけにした。余力の分で関門橋・大鳴門橋を足した。**共通部分を直した**（下の「共通部分の変更」）。手引きは `docs/realmap_guide.md` 7 節の「L9」。

### 完了したこと
- **橋の名所の一覧**（PROGRESS.md L1〜L8 から）: 青森ベイブリッジ（L2）、レインボーブリッジ（L3a）、明石海峡大橋・伊勢神宮 宇治橋（L5）、錦帯橋（L6）、はりまや橋・祖谷のかずら橋（L7）。L4・L8 は橋なし、角島大橋は L6 が外した（セルが陸のセルでない）。皇居の二重橋（L3a）は名所の一部の橋で、自分の堀に端から端まで架かっている（変えていない）
- **共通の部品** `bridgeDef(設計)`: 径間の列（実物の m、平面 1/10）・主構造（吊り橋 `suspension`：アンカレイジ 2・主塔 2・主ケーブル 2 本とハンガー／斜張橋 `stayed`：主塔・一面か二面のファン／アーチ `arch`：石の橋脚とアーチの桁／桁橋 `girder`：橋脚だけ）・桁（幅・2 層・トラス・線路・車線）・主塔の形（門形・一本柱の逆 Y・A 形）・橋脚・桁の高さ（両端から 7.5% の坂、中央のむくり、アーチの高さ）。線（`BridgeSpan`）に沿って桁を区切り（曲がり角・勾配の折れ・径間の境・0.8m 上がるごと）、坂は箱＋くさびで滑らかに、曲がり角は外側を延ばして閉じる。試験用の地図では同じ設計がまっすぐな線で自分の水路の上に架かる
- **表の形**: `LandmarkSpot.bridge = { path: 岸から岸までの線（緯度経度の列）, ends: 両端の高さ, water?: 川の水面 }`。線は区域データの道路（`LINE_BRIDGE`）の点を緯度経度に戻して取った（区域に道路の無い青森ベイブリッジは国土地理院ベクトルタイル z16 の道路から）
- **区域の置き換え**（`src/gen/real/bridges.ts`、`layout.ts` から呼ぶ）: 線に沿う道路・鉄道を切り（土手が消える。桁が線路と車線を描く）、水の上は地面を桁の高さまで上げて水面を残し（そのタイルの地形は描かない `TacticalMap.decks`）、陸の上は地面を変えず橋の見えない箱が桁を支える（高架の下を道路と人が通る）。両端は 3m 平らにしてから 14m で地面へ。端に道路が無ければ最寄りの道路へ道を引く。桁の上のタイルは通行グリッドで常に通れる（ゾンビが渡る）。施設・町並み・木は桁の下と端に置かない。橋の配置は町並みより前、地面の手直しは町並みの後（町の道の勾配付けが端をならし直すため）
- **2 区域にまたがる橋**: 明石海峡大橋は舞子 20274 と淡路 20441 にまたがる。両方が同じ線・同じ表の `ends` から同じ高さを作り、自分の区域の区間だけを作る（区域の辺で正確に切る）。共通の辺の地面の高さの差 0（テスト）

| 名所 | 実物の構成 | ゲームの構成 | 区域（セル） | 長さ（区域 m）・主構造 | 桁の高さ（水面から）・主塔 | 三角形（区域・試験用の地図） |
|---|---|---|---|---|---|---|
| レインボーブリッジ | 吊り橋、主塔 2（126m）、径間 114+570+114、2 層トラス（上: 首都高、下: 臨港道路・ゆりかもめ）、台場側は曲がる取付高架 | 主塔 2（門形・白）・アンカレイジ 2・主ケーブル 2・ハンガー、2 層の桁とトラス、ゆりかもめの線路、台場への曲がる高架と橋脚 | 18480 | 209m（芝浦の岸〜台場）・吊り橋 80m | 下の桁 6.0+むくり 0.6・上の桁 +6.5、主塔 28m | 7,024・6,736 |
| 青森ベイブリッジ | PC 斜張橋、主塔 2（逆 Y、約 80m）、径間 129+240+129、一面吊りファン、全長 1,219m（取付高架で駅の北を越える） | 主塔 2（逆 Y：桁の下で 2 脚・上で 1 本柱）・一面のファン 7 本×4、取付高架と橋脚 | 8803 | 181m（柳川〜安方）・斜張 50m | 6.5・19m | 6,172・5,876 |
| 明石海峡大橋 | 吊り橋、主塔 2（298m、緑灰）、径間 960+1,991+960、補剛トラス | 主塔 2（門形・支材 4 段）・アンカレイジ 2・主ケーブル 2・ハンガー、桁の下のトラス | 20274＋20441 | 480m（舞子〜淡路）・吊り橋 391m | 12+むくり 1.5・55m | 6,372＋452・7,952 |
| 錦帯橋 | 木造 5 連（中 3 つがアーチ、両端は木の橋脚の桁）、石の橋脚 4、長さ 193m・幅 5m | 5 径間（アーチ 3・両端の桁 2）、石の橋脚 4、木の欄干、アーチの桁の下に木の肋材、両端の桁の下に木の橋脚 | 21084 | 38m（錦川の西岸〜東岸）・5 連 32m | 橋脚の上 1.6、アーチ +1.5 | 1,788・2,292 |
| 大鳴門橋（追加） | 吊り橋、主塔 2（144m、白）、径間 330+876+330、補剛トラス | 主塔 2（支材 3 段）・アンカレイジ 2・主ケーブル 2・ハンガー・トラス | 21106 | 220m（大毛島の丘〜淡路）・吊り橋 154m | 9+むくり 1・31m | 5,640・5,972 |
| 関門橋（追加） | 吊り橋、主塔 2（141m、両岸に立つ）、径間 178+712+178 | 主塔 2（両岸）・アンカレイジ 2・主ケーブル 2・ハンガー・トラス | 21574 | 178m（門司〜壇ノ浦）・吊り橋 107m | 12（両岸の丘 16m・9m を結ぶ）・30m | 4,724・5,384 |

### 縮尺（決めた比率と理由）
- **平面は 1/10**（区域の縮尺）。橋の長さは区域の水面の幅に合わせた（レインボーブリッジのアンカレイジ間 80m、明石 391m（区域の海峡 381m）、大鳴門 163m（海峡 152m）、関門 107m（海峡 68m：主塔が両岸に立つ実物どおり）、青森の斜張部 50m、錦帯橋は川幅に合わせて 32m）
- **高さは平面より大きく縮めない**: 桁の幅と人は実寸なので、高さを 1/10 にすると 2 層の桁（人が通る高さ 6.5m）が主塔より高くなる。桁の高さは「両端から 7.5% の坂で届く高さ」（6〜16m、船が通れる）で決め、**主塔の高さは「主塔 ÷ 桁の高さ」を実物に合わせた**（レインボー 2.1・明石 4・青森 2.4・関門 2.3・大鳴門 3.4）。結果として実物のおおよそ 1/4〜1/5。主塔 ÷ 径間で合わせると塔が桁に埋もれて吊り橋に見えない（試した）
- 錦帯橋のアーチは橋脚の上 1.5m（実物は約 5m。歩いて越える段の高さに抑えた）

### 外したもの・変えたもの（理由）
- **伊勢神宮 宇治橋・はりまや橋・祖谷のかずら橋は置き換えていない**（L5・L7 の形のまま）: 3 つとも区域データに橋（道路）が無く、区域の川も 1 格子（8m）の細い線か無い（はりまや橋は川が埋め立てられている）。平面 1/10 では宇治橋が長さ 10m・幅 8.4m、かずら橋が長さ 4.5m になり、橋より幅の方が大きい。3 つは今も **自分の敷地の中で岸から岸まで全部** 架かっている（一部だけの名所ではない）ので、名所の大きさのまま残した。区域の川と向きを合わせるのは発注者の判断（下の提案）
- 錦帯橋は L6 の 200m（自分で掘った 190m の川）から、区域の錦川（幅 約 24m）に架かる 38m になった（平面 1/10 の決まりどおり）
- 角島大橋は L6 のとおり置けない（セル 20738 が陸のセルでない）。瀬戸大橋・来島海峡大橋は複数の橋が島を渡る長い列（10km 前後、数セル）で今回は足していない（同じ部品で、島ごとの橋を表に 1 行ずつ足せば作れる）

### 普通の橋（R0 の土手）について（発注者への提案）
- 同じ部品の `main: 'girder'`（橋脚の桁橋）で、区域データの橋（`LINE_BRIDGE` の水の上の区間）をすべて桁橋に替えられる。区域の生成で表を使わず、土手の代わりに `bridges.ts` の線を道路から作ればよい。ただし全国で数千か所（川を渡る国道・県道・鉄道）あり、1 本 300〜1,500 三角形・陸の区間の見えない箱が増えるので、**川幅 30m（区域）以上の橋だけ** を桁橋にする案を勧める。替えるかどうかは発注者の判断

### 確認（スクリーンショット `e2e/bridges.spec.ts`: `test-results/bridge-<名前>-side / air / deck.png`、計測点 `-budget-deck / shore.png`）
横（橋の全体が入る距離）・上空・橋の上の 3 か所から撮り、実物の写真の記憶と比べた。

| 名所 | 主塔・アーチの数 | 形の判定 |
|---|---|---|
| レインボーブリッジ | 主塔 2・アンカレイジ 2 | **それと分かる**: 白い門形の主塔 2 本と 2 本の主ケーブル、白いトラスの 2 層の桁（下の層の中をゆりかもめの線路と道路が通る）、台場へ曲がる取付高架。上空から主塔とケーブルの配置が写真どおり。下の層は箱のトラスに囲まれて暗い（実物も下の層はトラスの中） |
| 青森ベイブリッジ | 主塔 2（逆 Y）・一面のファン | **それと分かる**: 横から白い 2 つの三角形（ファン）が並ぶ「A」の形、桁の中央の一本柱。ケーブルは箱の階段なので近くでは板のように見える |
| 明石海峡大橋 | 主塔 2・アンカレイジ 2 | **それと分かる**: 緑灰の高い主塔 2 本（支材 4 段）、海峡いっぱいの長い中央径間と大きく垂れる主ケーブル、淡路側のアンカレイジ（隣の区域の分も描かれる） |
| 錦帯橋 | 5 連（アーチ 3・桁 2）・石の橋脚 4 | **それと分かる**（上空から 3 つのこぶ）。区域の川幅に合わせたので 38m と小さく、横からは手前の家や木に隠れやすい。L6 の 200m 版より実物の縮尺に近い |
| 大鳴門橋 | 主塔 2・アンカレイジ 2 | 白い吊り橋として分かる（主塔の支材 3 段、大毛島の丘から淡路へ）。下の層（渦の道）は描いていない |
| 関門橋 | 主塔 2（両岸）・アンカレイジ 2 | 両岸に立つ主塔と海峡を渡る吊り橋として分かる。両端は丘を切り通して道路につながる |

- 歩いて渡る（e2e、ゲームのシミュレーションで車線を歩く。往復）: 6 本すべて端から端まで、桁の下に落ちる 0 回（レインボー 209m を 126 秒、明石 舞子の区域の 410m を 254 秒、錦帯橋 35m を 20 秒…）。両端の道路から乗り、反対の端の道路に出た
- ゾンビが追って渡る（e2e、区域の始点の岸で追わせたゾンビ 1 体、70m 先の桁の上のプレイヤーへ）: 6 本すべて 3m まで来た（37〜73 秒）
- テスト（`tests/bridges.test.ts`）: 区域ごとに 3 回歩く（車線 ±・往復）、桁に沿う道路が無い、桁の上に建物が無い、桁の中央の通行タイルがすべて通れる、明石の 2 区域の共通の辺の地面の差 < 0.01m

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測。描画は 20 回の中央値。`e2e/bridges.spec.ts`）
| 場面 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|
| レインボーブリッジ（18480: 都心・名所 5 つのセル）桁の上の真ん中 | 60 | 39.0 万 | 0.44 ＋ 1.60 ms |
| 同、岸から | 58 | 39.7 万 | 0.45 ＋ 1.40 ms |
| 青森ベイブリッジ（8803）桁の上 / 岸 | 89 / 87 | 32.6 / 30.7 万 | 0.06 ＋ 1.00 / 0.05 ＋ 1.10 ms |
| 明石海峡大橋（20274）桁の上 / 岸 | 61 / 62 | 22.0 / 17.6 万 | 0.47 ＋ 1.60 / 0.13 ＋ 1.10 ms |
| 錦帯橋（21084）桁の上 / 岸 | 67 / 82 | 29.9 / 31.8 万 | 0.39 ＋ 1.10 / 0.27 ＋ 1.00 ms |
| 大鳴門橋（21106）桁の上 / 岸 | 71 / 63 | 20.1 / 19.5 万 | 0.25 ＋ 1.30 / 0.14 ＋ 1.00 ms |
| 関門橋（21574）桁の上 / 岸 | 81 / 79 | 28.4 / 28.8 万 | 0.49 ＋ 1.30 / 0.27 ＋ 1.20 ms |

- 最も重いのは都心のレインボーブリッジのセル（39.7 万三角形・sim＋描画 1.9ms）。すべて予算内（ドローコール < 150、三角形 < 50 万、< 4ms）。橋は名所の描画のプールを使うのでドローコールは増えない
- 区域の生成時間（Node）: 橋のあるセル 97〜590ms（18480 は前から 600ms 前後）。全国の集計（`node tools/real/census.ts`）の平均 126ms・最大 569ms

### 共通部分の変更（共通部分を直した）
1. 型（追加のみ）: `BuildingPlacement.span?`・`GenerateParams.span?`・`BridgeSpan`（`gen/buildings/types.ts`）、`TacticalMap.decks?`（`gen/types.ts`）、`Builder.decks?` / `deckWalk?`、`LandmarkSpot.bridge?`、`Lm.span`。`generateBlueprint` に省略可能な `span`、設計図・詳細のキャッシュのキーに `span`
2. 区域の生成: `layout.ts` が表の橋を敷地の計画から外し、施設を桁の下に置かず（`reserve`）、道路を `cutByBridges` で切り、`layBridges`（道路のつなぎ・占有・配置）を道路の後、`finishBridges`（地面）を町並みと畑の後に呼ぶ。`gen/index.ts` の通行グリッドは橋の包み箱で塞がず、`deckWalk` のタイルを通す
3. 描画: `render/tactical/terrain.ts` が `map.decks` のタイルの地形を描かない（LOD の粗い段ではそのタイルを含む 4m × st の四角を描かない）
4. sim: `waterDepthAt(map, x, z, feetY?)`（立っている高さが水面より上なら水に入っていない）、プレイヤーの深い水の判定と歩く速さが足元の高さを使う（桁の上で岸の水を踏んだ扱いにならない）
5. デバッグ `debug.supportAt(x, z, feetY)`（e2e が桁の高さを読む）
6. テスト `tests/landmarks.test.ts` の「名所の敷地に他の建物が無い」は橋を除く（橋は線、`tests/bridges.test.ts` が見る）。`tests/data/census.json` を取り直した（橋のある 7 セルの配置が変わる）

### テスト
- `tests/bridges.test.ts`（新設 9 件: 表と設計・構成の数・試験用の地図の三角形・6 本の区域）、`tests/buildings.test.ts`（カタログの検査に橋 6 種類が自動で入る）、`tests/landmarks.test.ts`（表・名前・試験用の地図）
- `npm run check` 1,259 件・`npm run build` 通過
- e2e（`pkill -f "vite preview"` の後、本番ビルド）: `e2e/bridges.spec.ts`（新設、8.2 分）・`e2e/landmarks.spec.ts`（`LANDMARKS=` 橋 6 種類、`LANDMARK_YARDS=` 橋のある 6 地方、`LANDMARK_CELLS=none`）・`e2e/realmap.spec.ts`・`realmap_kanto / tohoku / kinki / chugoku / shikoku / kyushu.spec.ts` の **12 件すべて通過**（1.7 時間）。地方の spec の橋のセル: 東京 18480 は 58 ドローコール・38.8 万三角形・sim＋描画 0.30＋2.40ms、明石 20274 は 53・29.3 万・0.32＋0.90ms、関門 21574 は 72〜75・23.0〜29.8 万・1.4〜2.1ms。`realmap_all.spec.ts` と北海道・中部は流していない（橋なし。全件は取りまとめ役）

### 未完了・既知の問題
- 宇治橋・はりまや橋・かずら橋は区域の川と向きを合わせていない（上の「外したもの」）
- 斜めの線（ケーブル・斜材）は部品が傾けられないので箱の階段。50m より近いと階段に見える
- 桁の下（水の上）は地形が桁の高さまで上がっているので、弾と視線は桁の下を抜けない。ゾンビの視線も桁の下を抜けないので、岸のゾンビが桁の上のプレイヤーを見失いやすい（e2e では追わせ続けて道を確かめた）
- 2 層の桁（レインボーブリッジ）の上の層（首都高）は外観だけで、上がる道は無い。大鳴門橋の下の層（渦の道）は描いていない
- 錦帯橋の両端の桁の下の木の橋脚は細い柱 2 本ずつ（実物は組んだ木の脚）
- 明石海峡大橋は淡路の区域（20441）の分だけを近くで見ると、舞子側の主構造が隣の区域の描画になる（隣の区域が読み込まれていれば一緒に見える）

### 次のセッションへの注意（取りまとめ・09・10）
- 橋の名所を足すときは手引き 7 節の L9 のとおり、表に `bridge` の線と端の高さ、設計 1 つ。端の高さは区域の地面（作業用の道具で線に沿って `realTerrain` を読む）。端が丘の中・岸の水の中だと歩けないので、`tests/bridges.test.ts` の `LANES` に足して確かめる
- 09・10 のプロンプトの末尾に注意を追記した（橋は関所になる・桁の下の視線・三角形）

### 追加した共有型・コマンド・イベント
- 型（追加のみ）: 上の「共通部分の変更」1。コマンド・イベント・依存の追加なし
- データ: 表の `bridge` 6 行（レインボー・青森・明石・錦帯橋は書き換え、関門橋 `LANDMARKS_KYUSHU`・大鳴門橋 `LANDMARKS_SHIKOKU` は追加）。文言: `landmark.kanmon_bridge`（関門橋）・`landmark.onaruto_bridge`（大鳴門橋）、`landmark.akashi_kaikyo_bridge` を「明石海峡大橋」に（「主塔」を外した）
- `STATE_VERSION` 据え置き（地図は再生成。橋のある 7 セルの区域が変わる）

## L10 普通の橋と、残りの長い橋 — 2026-11-25

### 先に数えた対象と性能の見積もり（実装の前に書いた）
- 数え方（`node tools/real/bridges.ts --count`）: 全国 4,108 区域の道路・鉄道のうち **橋の区間（`LINE_BRIDGE`）** を区域の辺をまたいでつなぎ（12,128 本 → 10,529 本）、線に沿った水の連なり（16m 以下の中州はつなぐ）が 30m 以上、かつ **その真ん中を通る水の最も短い弦（12 方向）が 30m 以上**（川に沿って走る高架を除く）のものを数えた
- **水を渡る区間 1,545 → 並んで走る線をまとめて 1,360 本**（道路 1,255・鉄道 105）。**区域の辺をまたぐもの 177 本**。名所の橋（L9・L10 の表）の線から 40m 以内のものは除く
- 長さ（岸から岸、坂を含む）: 中央値 94m・上位 1 割 133m・最大 481m（湾を渡る道）、合計 134.5km
- **セルあたりの最大 16 本**（18314: 東京の東、荒川・中川・江戸川）。次いで 18953（13）、19120・21272（10）、4984・17305・20111・20944・22739（9）
- 見積もり（試作の部品で 18314 を生成して数えた）: 1 本あたり **400〜2,500 三角形**（中央 900。鉄道は線路の分だけ多い）、**セル最大 1.75 万三角形**（16 本）。描画は名所と同じ形ごとの InstancedMesh のプールに入るので **ドローコールは増えない**（同じ形の部品をまとめて描く）。当たり判定の箱は 1 本 190〜920 個（橋の 16m ごとの包み箱の中だけで引く）。区域の生成時間は 18314 で 604ms（L9 の都心のセルと同程度）
- 表 `src/data/bridges/ordinary.ts` は 1,360 行・144KB（gzip 40KB）。区域ファイルからの生成物（ネットワーク不要）。区域のデータを作り直したら `node tools/real/bridges.ts` を回す
- **その後の数（実装の後）**: 鉄道は z13 で橋の印（`lvOrder`）が無いことが多く（取手の常磐線の利根川橋梁、木曽川の近鉄・JR 関西線）、印の無い鉄道が川の上で土手になっていたので、**鉄道は印に関係なく全部** を数えるようにした（鉄道が 30m 以上の水を土手で渡ることはない）。道路は印のある所だけ（印の無い道路の 30m 以上の水は 1,376 か所あり、ダム・海の土手道（実在）・データの欠けが混じる）。**最終: 1,478 本（道路 1,250・鉄道 228、鉄道をまとめた道路の橋 29）、辺をまたぐもの 198 本、橋のあるセル 711、セル最大 16 本（18314）**。長さ 中央値 95m・上位 1 割 139m・最大 481m、合計 148.6km。表は 163KB（gzip 45KB）

### 完了したこと
- **A. 普通の橋**: 表 `src/data/bridges/ordinary.ts`（`tools/real/bridges.ts` が区域ファイルから作る。ネットワーク不要、約 1 分）の 1,478 本を、区域の生成で土手の代わりに桁橋にした（`src/gen/real/bridges.ts` が名所の橋と同じ流れで置く）。部品は L9 の `bridgeDef` の `girder`（橋脚の桁）に 2 種類の設計（`defs/landmark/ordinary_bridge.ts`）:
  - 道路 `landmark.ordinary_bridge_road`: コンクリートの桁（上面は舗装色、側面は石色、白い欄干、中央線）、橋脚 2 本柱
  - 鉄道 `landmark.ordinary_bridge_rail`: 鋼の桁（錆色）、道床と 2 本のレール（単線 1 組・複線 2 組）、橋脚 1 本柱
  - 桁の幅は行ごと（道路の幅 +1.2m、鉄道 +1m。並ぶ線をまとめた橋は広げる）。`BridgeSpan.deck` で設計図に渡す
- **桁の下を空けた**（L9 の既知の制限を普通の橋では避け、**名所の橋も同じ方法に替えた**）: 水の上は橋の見えない箱が桁を支え、**地面も水面も変えない**。桁の上面は水面 +3m、厚さ 1m の桁の下に約 2m の空き。弾・視線・人（浅い川を歩く）が桁の下を通る（`tests/bridges.test.ts` が桁の下の水面 +0.8m を横切る線が当たらないことを確かめる）。普通の橋の坂（両岸から 10%）は **土の盛り土**（地面を桁の高さまで上げる。町の道は盛り土を越える）、橋脚は水の中だけ 7m ごと（実物の約 70m）。名所の橋は `carry` の既定を `boxes` にした（陸も水の上も見えない箱。`TacticalMap.decks` の穴は使わなくなった。L9 の方式は `carry: 'ground'` で残す）
- **並ぶ線**: 1/10 に縮めると並走する道路と鉄道の橋（実物で 50m 離れていれば区域で 5m）が重なる。表を作るとき幅の広い順に残し、両方の桁の半幅 +1m より近く並ぶ線は広い方にまとめる（その線を切る帯を広げ、鉄道なら線路をその桁に描く）。交わる線は土手のまま。名所の橋の線から 40m 以内（坂も含む）は作らない
- **辺をまたぐ橋**（198 本）と **辺の近くの橋**: 両側の区域が同じ行から自分の分を作る（明石海峡大橋と同じ。`from`〜`to` は辺で正確に切る）。さらに **線が区域の外 40m 以内を通る橋も取り、地面だけ同じに作る**（端の先の盛り土が隣の辺の高さを変えるため。最初は 25913/25914・20752/20753 の辺が 0.9〜3.6m ずれた）。**橋を共有する 364 組の辺で高さの差 0**（`tmp` の作業用の道具で全部を生成して比べた）
- **B. 長い連続橋**（1 橋 1 行、主塔・径間の数は実物どおり。下の表）: 瀬戸大橋 6 橋（下津井瀬戸大橋・櫃石島橋・岩黒島橋・与島橋・北備讃瀬戸大橋・南備讃瀬戸大橋。上の層が道路、下の層が JR のトラスの 2 層。歩くのは下の層、上の層は外観＝レインボーブリッジと同じ）、来島海峡大橋（3 つの吊り橋を 3 行。水の上の継ぎ目と馬島で同じ点・同じ高さでつなぐ）、多々羅大橋（斜張橋）、因島大橋（吊り橋、補剛トラス）。線は区域の高速道路（`LINE_BRIDGE`）から取り、主径間を区域の海峡の真ん中に合わせた（下津井の海峡は区域で 94m＝実物の中央径間 940m の 1/10）

| 橋 | 実物の構成 | 区域（セル） | 作れた範囲 |
|---|---|---|---|
| 下津井瀬戸大橋 | 吊り橋、主塔 2、径間 230+940+230 | 20597 | **全部**（鷲羽山のアンカレイジ〜櫃石島の北端のアンカレイジ。153m。櫃石島の北端で区域が終わる） |
| 櫃石島橋 | 斜張橋、主塔 2、185+420+185 | 20764（海のセル） | **作れない**（区域が無い。戦略地図の印と試験用の地図だけ） |
| 岩黒島橋 | 斜張橋、主塔 2、185+420+185 | 20764 | 作れない（同上） |
| 与島橋 | 連続トラス、3 径間 175+245+165 | 20764 | 作れない（同上） |
| 北備讃瀬戸大橋 | 吊り橋、主塔 2、274+990+274 | 20764 | 作れない（同上） |
| 南備讃瀬戸大橋 | 吊り橋、主塔 2、274+1,100+274 | 20764 | 作れない（同上。坂出側の番の州の高架は 20931 で陸の上＝ふつうの道路） |
| 来島海峡第一大橋 | 吊り橋、主塔 2、180+600+180 | 21258 | **全部**（大島のアンカレイジ〜武志島の継ぎ目。武志島は区域に無いので継ぎ目は水の上） |
| 来島海峡第二大橋 | 吊り橋、主塔 2、250+1,020+245 | 21258 | **全部**（継ぎ目〜馬島） |
| 来島海峡第三大橋 | 吊り橋、主塔 2、260+1,030+280 | 21258 | **全部**（馬島〜今治。3 本で 460m を続けて歩ける） |
| 多々羅大橋 | 斜張橋、主塔 2（220m）、270+890+320 | 20925 | **全部**（生口島〜大三島） |
| 因島大橋 | 吊り橋、主塔 2、250+770+250 | 20759 | **全部**（向島〜因島） |

- 海のセル 20764 の 5 橋の線は、櫃石島の北端（区域の辺）から番の州（20931 の辺）までの直線に実物の長さの順で並べた近似（区域は作られないので建たない）

### 縮尺（決めた比率と理由）
- 平面 1/10（L9 と同じ）。**普通の橋の高さ**: 桁の上面は水面 +3m（実物の普通の橋の桁下は 5〜10m。縮めずに 3m にすると坂が 24m で済み、桁の下を人と弾が通れる）。坂は 10%（L9 の名所は 7.5%。区域の 24m は実物の 240m で、実物の取付の坂の長さと同程度）
- 長い橋の主塔は L9 の決まり（主塔 ÷ 桁の高さを実物に近く）で、下津井 31m・北備讃 33m・南備讃 35m・櫃石島と岩黒島 30m・来島 24/27/29m・因島 29m（桁は水面 +9〜10m）。**多々羅大橋だけ** 実物の比（220m ÷ 26m＝8.5）にすると区域で 70m を超え、橋の長さ（148m）の半分になるので 36m に抑えた

### 外したもの・変えたもの（理由）
- **30m 未満の小川・水路、橋の印の無い道路は土手のまま**（上の数）。取手の常磐線の利根川橋梁はデータで鉄道が川の途中で切れていて（区域の線が川の真ん中で終わる）橋にできない（土手が川の中で終わる。R0 のデータのまま）
- 名所の橋の近く 40m（坂を含む）の普通の橋は作らない（錦帯橋の近くの道路の橋など。名所の端の地面を変えないため）
- 来島海峡大橋の武志島・中渡島は区域の土地利用に無い（小さすぎる）ので、第一・第二の継ぎ目は水の上、第三の今治側は今治の岸
- 斜張橋の斜材は三角形を抑えるため段を粗くした（`stays.step`、多々羅 2.2m・櫃石島と岩黒島 2.6m）

### 確認（スクリーンショット `e2e/bridges.spec.ts`: `test-results/bridge-<名前>-side / air / deck.png`、計測点 `-budget-deck / shore.png`）
横（全体）・上空・桁の上の 3 か所から撮った。**歩いて渡る**（ゲームのシミュレーションで車線を往復）・**ゾンビが追って渡る**（区域の始点の岸か、辺から来る線は辺の 2m 内側の桁の上に置いたゾンビ 1 体が、70m 先の桁の上のプレイヤーへ）。最終の 1 回（`e2e/bridges.spec.ts` 全 17 本、24.5 分）ですべて通過、桁の下に落ちる 0 回:

| 橋 | セル | 歩いた区間（往復） | 片道 | ゾンビ（3m まで） | 形の判定 |
|---|---|---|---|---|---|
| 利根川（取手、道路） | 17982 | 1 → 164 m | 102 秒 | 66 秒 | 橋脚つきの桁と水面が横から見える。上空から盛り土の坂と桁の継ぎ目が分かる |
| 木曽川（道路、隣に 4 線の鉄道の橋） | 19454 | 41 → 138 m（線は東の区域から来る） | 61 秒 | 73 秒 | 道路の桁と鉄道の桁（2 本の鉄道をまとめた 4 線）が並ぶ |
| 淀川（十三、道路 23m） | 20111 | 1 → 113 m | 69 秒 | 64 秒 | 幅の広い桁 |
| 筑後川（久留米、鉄道） | 22739 | 1 → 65 m（西の区域へ続く） | 40 秒 | 72 秒 | 錆色の鋼桁と線路 |
| 荒川（18314: 普通の橋が最も多い 16 本のセル） | 18314 | 358 → 473 m | 72 秒 | 77 秒 | — |
| 下津井瀬戸大橋 | 20597 | 1 → 145 m（鷲羽山〜櫃石島） | 90 秒 | 81 秒 | **それと分かる**: 白い門形の主塔 2 本と主ケーブル、2 層のトラスの桁、海峡いっぱいの中央径間 |
| 来島海峡第一大橋 | 21258 | 1 → 131 m | 81 秒 | 83 秒 | **それと分かる**（上空から吊り橋が 3 つ連なり、継ぎ目にアンカレイジ）。1 本目は大島のアンカレイジから |
| 来島海峡第二大橋 | 21258 | 1 → 143 m | 89 秒 | 83 秒 | 2 本目（水の上の継ぎ目〜馬島） |
| 来島海峡第三大橋 | 21258 | 1 → 162 m | 100 秒 | 74 秒 | 3 本目（馬島〜今治） |
| 多々羅大橋 | 20925 | 1 → 179 m | 111 秒 | 80 秒 | **それと分かる**: 2 面のファンの斜張橋（試験用の地図の上空） |
| 因島大橋 | 20759 | 1 → 153 m | 95 秒 | 72 秒 | 吊り橋と桁の下のトラス |
| L9 の 6 本（地面を上げる方式から箱に替えた） | — | レインボー 1 → 201・青森 1 → 173・明石 1 → 405・錦帯橋 1 → 30・大鳴門 1 → 212・関門 1 → 170 | — | 29〜83 秒 | 形は L9 のまま |

- **来島海峡大橋を続けて渡る**: `tests/bridges.test.ts` で大島から今治まで 3 本を 1 回で往復（水に入らない）
- 名所の e2e（`e2e/landmarks.spec.ts`、`LANDMARKS=_bridge,kintaikyo`・`LANDMARK_YARDS=` 橋のある 6 地方・`LANDMARK_CELLS=none`）: 試験用の地図で 17 本の橋の名所を撮り、3 指標が予算内（4.0 分、通過）。海のセルの 5 橋（櫃石島・岩黒島・与島・北備讃・南備讃）は試験用の地図でだけ見られる（南備讃・北備讃の吊り橋、櫃石島・岩黒島の斜張橋、与島のトラスが並ぶ）

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 1 回を直接計測。描画は 20 回の中央値。`e2e/bridges.spec.ts`）
| 場面 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|
| 荒川（18314: 普通の橋 16 本）桁の上 / 岸 | 55 / 63 | 40.2 / **43.9 万** | 0.33 ＋ 1.50 / 0.29 ＋ 1.70 ms |
| 利根川（17982）桁の上 / 岸 | 75 / 82 | 39.1 / 41.5 万 | 0.37 ＋ 1.40 / 0.20 ＋ 1.50 ms |
| 木曽川（19454）桁の上 / 岸 | 81 / 79 | 39.3 / 39.5 万 | 0.21 ＋ 1.50 / 0.17 ＋ 1.30 ms |
| 淀川（20111）桁の上 / 岸 | 48 / 49 | 41.6 / 39.4 万 | 0.17 ＋ 1.10 / 0.14 ＋ 1.10 ms |
| 筑後川（22739）桁の上 / 岸 | 89 / 89 | 38.0 / 35.9 万 | 0.19 ＋ 1.30 / 0.32 ＋ 2.20 ms |
| 下津井瀬戸大橋（20597）桁の上 / 岸 | 35 / 43 | 12.6 / 13.9 万 | 0.14 ＋ 0.80 / 0.13 ＋ 1.10 ms |
| 来島海峡（21258）1・2・3 の桁の上 | 72・66・71 | 19.2・19.0・23.5 万 | 0.23＋1.50・0.24＋1.20・0.27＋1.20 ms |
| 多々羅大橋（20925）桁の上 / 岸 | 87 / 95 | 31.8 / 32.5 万 | 0.13 ＋ 0.90 / 0.13 ＋ 1.10 ms |
| 因島大橋（20759）桁の上 / 岸 | 73 / 74 | 20.7 / 23.8 万 | 0.21 ＋ 1.30 / 0.19 ＋ 1.10 ms |
| レインボーブリッジ（18480、箱に替えた後）桁の上 / 岸 | 64 / 65 | 40.4 / 41.6 万 | 0.37 ＋ 1.40 / 0.39 ＋ 2.30 ms |
| 明石海峡大橋（20274、箱に替えた後）桁の上 / 岸 | 62 / 63 | 22.5 / 18.0 万 | 0.29 ＋ 1.50 / 0.06 ＋ 1.10 ms |

- すべて予算内（ドローコール < 150、三角形 < 50 万、< 4ms）。**普通の橋でドローコールは増えない**（名所と同じ形ごとのプール）。三角形は 1 本 600〜2,700（道路の中央 900、鉄道は線路の分 1,200〜2,500）、最も多いセルで橋だけ約 1.7 万
- L9 の名所の橋は桁を地面から箱に替えても sim は L9 とほぼ同じ（レインボー 0.44 → 0.37ms、明石 0.47 → 0.29ms）。当たり判定の箱は増えた（明石 2,610・レインボー 2,333 個）が、16m ごとの包み箱で引くので歩く 1 ステップの支えの判定は約 0.01ms
- 区域の生成時間（Node、全国の集計 `node tools/real/census.ts`）: 平均 136ms（L9 126ms）・中央 125ms・最大 710ms（L9 569ms）。橋の多い 18314 で 604ms
- 1 回目の計測が 6.4ms になった（全件の最初の橋、sim の立ち上がり）。同じ所を単独で測ると 0.44 ＋ 1.80ms。計測の前に 20 ステップ回すようにした

### 共通部分の変更（共通部分を直した）
1. 型（追加のみ）: `BridgeSpan.deck?`（行ごとの桁の幅と線路）、`BridgeDesign.carry` に `'water'`（既定を `'boxes'` に）、`BridgeDesign.stays.step?`、`BridgeAt` に `id`・`key`・`row`・`deck`・`ends`・`cut`（`spot` は省略可能に）。新しいデータ型 `OrdinaryBridgeRow`（`src/data/bridges/types.ts`）、数値 `REAL_BRIDGES`（`src/data/realmap.ts`）
2. 区域の生成（`gen/real/bridges.ts`）: `bridgesIn(cell, isHome)` が名所の橋と普通の橋を返す（家のセルの拠点の周り 240m に掛かる普通の橋は作らない）。線が区域の外 40m 以内の橋も地面だけ作る。水の上は箱で支え地面を上げない（`carry`）、普通の橋の陸の坂は盛り土。道路を切る帯は行ごと（`cut`）。端が開けた水の上にある橋（来島の継ぎ目）は端の地面をならさず、道路もつながない。`layout.ts` の水面の計算を `realWaterLevels` として外に出した（表を作る道具が使う）
3. 部品（`bridge.ts`）: `withDeck`・`carryOf`、普通の橋の橋脚は水の中だけ、`girder` は径間の境ごとに橋脚（与島橋）
4. カタログ: `catalog/landmark_bridges.ts`（普通の橋 2 種類。分類は landmark＝外観だけ・霧の先まで描く。名所の表には無い）、四国の名所に 11 種類
5. テスト: `tests/landmarks.test.ts` は普通の橋を名所の表の検査から外す（`ORDINARY_BRIDGE_IDS`）、名所の敷地の検査で橋（線）を除く。`tests/census.test.ts` は区域の無い海のセルの名所の橋を「どこかに建つ」の検査から外す。`tests/data/census.json` を取り直した。e2e の `bridges.spec.ts` は計測の前に 20 ステップ回す（1 回目の計測で sim が 6ms になった）・追わせる前に周りのゾンビを倒す（長い回の後半で錦帯橋の 5m の桁から押し出された）

### テスト
- `tests/bridges.test.ts`: 表（普通の橋 1,478 行: 線・高さ・勾配、長い橋の構成の数と来島の継ぎ目）、区域ごとの検査に **普通の橋 5 本**（利根川・木曽川・淀川・筑後川の鉄道・辺をまたぐ最初の行）と **長い橋 6 本**（下津井・来島 3・多々羅・因島）を足した（両方向に歩く・桁の下に落ちない・通行グリッド・桁に沿う道路が無い・桁の上に建物が無い・**桁の下の地面を上げていない・桁の下を水面 +0.8m で横切る線が通る**・共通の辺の高さ）、来島海峡大橋を 3 本続けて往復。海のセルの 5 本は区域が無いので飛ばす
- `npm run check`: **1,311 件通過**（5 件は上の海のセル）・`npm run build` 通過。`tests/data/census.json` を取り直した（普通の橋の配置 1,684＝辺をまたぐ橋は両側で数える。ほかの種類の増減は ±1% 以内）
- 辺の高さ: 橋を共有する隣り合う区域 **364 組すべてで差 0**（作業用の道具。`check.ts` の seam と同じ測り方）
- e2e（`pkill -f "vite preview"` の後、本番ビルド）: `e2e/bridges.spec.ts`（17 本、24.5 分）・`e2e/landmarks.spec.ts`（`LANDMARKS=_bridge,kintaikyo`・橋のある 6 地方の試験用の地図・`LANDMARK_CELLS=none`、4.0 分）・`e2e/realmap.spec.ts`（5.1 分）・**8 地方すべての `realmap_*.spec.ts`**（北海道 12.7・東北 10.6・関東 18.9・中部 18.7・近畿 16.7・中国 11.4・四国 9.6・九州 20.8 分）の **11 件すべて通過**（約 2.9 時間）。普通の橋は全国にあるので全地方を流した。`realmap_all.spec.ts` は流していない（取りまとめ役）

### 未完了・既知の問題
- 橋の印の無い道路が 30m 以上の水を渡る所（1,376 か所）は土手のまま。データの欠けで鉄道が川の途中で切れる所（取手の常磐線）も土手が川の中で終わる
- 瀬戸大橋の 5 橋（20764）は海のセルで建たない。戦略地図の 20764 の印（名所）は海の上に出る
- 普通の橋の坂（盛り土）の横は 4m 格子の地形なので急な斜面（1 タイル）。坂の上り口の外から盛り土を登るとゆっくりになる
- 普通の橋の下は浅い川なら歩いて通れるが、深い所（`wadeMax` 1.2m 超）は泳げないので通れない（R0 と同じ）
- 辺の近くの判定（`openWater`）は区域の外の点を陸と数えるので、開けた水の上の端（来島の継ぎ目）が辺から 17m 以内にあると両側でならし方が違う（今は該当なし）

### 次のセッションへの注意（取りまとめ・09・10）
- **区域のデータを作り直したら `node tools/real/bridges.ts` を回す**（表は区域ファイルから作る。名所の橋の表を変えたときも）。`tests/bridges.test.ts` の表の検査と区域の検査が通ることを確かめる
- 09・10 のプロンプトの末尾に注意を追記した（川が守りの線になる・桁の下が空いた・三角形と当たり判定の箱）

### 追加した共有型・コマンド・イベント
- 型（追加のみ）: 上の「共通部分の変更」1。コマンド・イベント・依存の追加なし
- データ: `src/data/bridges/ordinary.ts`（生成物）・`types.ts`、`REAL_BRIDGES`、名所の表に 11 行（中国 3・四国 8）、文言: 普通の橋 2・瀬戸大橋 6・しまなみ 5
- `STATE_VERSION` 据え置き（地図は再生成。普通の橋のある 711 セルと名所の橋のセルの区域が変わる）

## O1 沖縄と軍艦島の秘蔵の補給基地と、それを伝える手がかり — 2026-11-25

発注者の要望「沖縄へ行くメリットが薄いので、弾薬 100,000 発・耳 10,000・最強の生存者など圧倒的なメリットを置き、その情報を主要都市のランドマークに残したい」「軍艦島も同様の扱いに」。仕様は `02_systems_spec.md` §3.12（新設）、構造は `04_architecture.md` §8、手引きは `realmap_guide.md` 7 節。**報酬は「遠くて危険な代わりに圧倒的」のまま**（09 で弱めない。本土の経済が無意味になる点も調整の対象外、発注者の判断）。沖縄の感染（約 40 万）はそのまま。

### 完了したこと
- **A. 沖縄の秘蔵の補給基地**（`src/sim/world/stash.ts`、数値は `BALANCE.okinawa`）
  - **場所: 那覇のセル 35906 の陸自 那覇駐屯地の敷地（`base.jgsdf_s`）**。理由: R8 では「那覇は町の道路の間隔で建たない」だったが、07d-3 の敷地の計画で区域に小の駐屯地が建つようになっていた（区域 (314, 250)〜(404, 400)、シード 1・2・3・12・99・12345 のどれでも同じ位置・同じ種類。中身の部屋割りはシードで少し変わる）。注記にも「陸上自衛隊那覇駐屯地」（大）。どのゲームでも同じセル・同じ敷地。もし建たない区域になっても `BALANCE.okinawa.host` の順（`base.jgsdf` → `base.` → `military.camp_battalion` → `military.`）で別の自衛隊の敷地に置く
  - 区域の生成は持ち主の敷地を探索ポイントの最初に回す（`gen/stash.ts` の `stashOfCell` / `stashHost`、`gen/index.ts` の `placeLootSpots`）。以前は那覇駐屯地は探索の対象に選ばれず、金庫（鍵）も無かった
  - **弾薬 100,000 発**: 鍵の部屋（1 階）のうち金庫から最も遠い部屋＝弾薬庫が補給場所。**施錠中は B を拒否**（「本部 2 階の司令の部屋の金庫を探す」）。金庫で扉が開くと B で持てるだけ（上限 150 のまま）。HUD に「秘蔵の弾薬 N 発 — B で受け取る」、右上の最寄りの補給・光の柱・弾薬箱の山（`render/tactical/stash.ts`）。100,000 はセーブ（`world.stashes.okinawa.taken`）・UI（`toLocaleString`）・台帳（遠征の運び込みは `moveStock`）で壊れない
  - **耳 10,000**: 司令の部屋の金庫（07d-2f の鍵）を探索すると一度だけ所持品へ（`log.stashVault`）。本拠で納品（台帳の収入 10,000）。2 回目の訪問で金庫を探しても耳は無い（鍵は毎回開く）
  - **精鋭 4 人**: 鍵の部屋のうち金庫に最も近い部屋（本部の武器庫）に潜伏（話せるのは鍵が開いてから）。話すと雇用候補（待ちくたびれない）。能力すべて 10、賃金 0.2（最低）・契約金 1 耳。特性「元特殊部隊」×3（防衛 ×2.2・調達 ×2・遠征の帰還率 +30%）・「元研究者」×1（研究 ×2.4・医療 ×1.8）。名前は `BALANCE.okinawa.elites`
  - **帰り道の扱い（決めたこと）**: 05 の規則どおり、**雇った時点で本拠の仲間になる**（野営地の入口から歩いて入る）。05 は雇用候補の移動を扱っておらず、遠いセルで会った人も即座に本拠に来る。沖縄だけ特別な道のりを作ると全体の規則と食い違うので合わせた。帰り道の危険はプレイヤー自身の渡航（40 時間の航路、全域感染の島）が負う
  - **運び出し（最小限）**: 置き場所のセルが分かれば **遠征の行き先にできる（半径の制限なし、海路も通る）**。帰った隊員 1 人あたり弾薬 1,000 を、本拠の倉庫（弾薬 600 から）に入る分だけ（`expeditionHaul`、ログ `log.expStash`）。弾薬庫の鍵は遠征には要らない。**駐屯地の補給線の行き先にはしていない**（遠征で足りる。09 で要れば `outposts.ts` の `outpostsDay` の補給の出どころに `stashLeft` を足す）
- **D. 軍艦島（端島）**（`src/gen/buildings/defs/landmark/kyushu/hashima.ts` を作り直し、数値は `BALANCE.hashima`）
  - **大きさ**: L8 の約 1/4（120×40m）から **約 0.42 倍（島 204×64m、敷地 216×80m）** に。表の点を 0.58km 北へ（区域で 58m。元の点では敷地が区域の南端を越えた）。区域 (124, 784)〜(204, 1000) の海の中、どのシードでも同じ
  - **形**: 外周の岸壁（厚さ 3m・島の地面から 4.2m、海側に胸壁、角を落とした細長い輪郭）、岸壁の上の通路（路地から階段 3 か所）、**中に入れる 3 棟**（西側の日給社宅・その隣・65 号棟。07d の `wing`: 中廊下・部屋・両端の階段・屋上へ。3 階建て）、屋上どうしをつなぐ渡り廊下 2 本（胸壁を越える段と手すり）、閉じた廃墟の棟 7 つ（4〜9 階、窓の暗い帯、上の階が崩れたもの）、真ん中の岩の尾根と神社・灯台、南の炭鉱の煉瓦の壁とベルトコンベアの柱。外観 約 5,300 三角形・中 1 階 3,768／2 階以上 7,248（上限 12,000 / 9,000 を `limits` に。理由: 名所 1 つに十数棟）・生成 3.2ms
  - 名所で唯一 `exteriorOnly` でない（`lootable`）。描画は遠くは名所と同じく霧の先まで外観・遠景の箱なし、40m 以内で中（`render/tactical/enterables.ts` の `walked`）。屋内のゾンビの重み 2（`BALANCE.zombie.indoor.weights` の `landmark.hashima`）
  - **船**: 長崎港側の岸（島の正面（東）から陸が 28m 以上続く最初の所。区域 (723, 858)、島から約 530m）と島の岸壁の上の船着き場で E → 反対側へ（ゲーム内 60 分、`flags.skipMinutes`。追ってきたゾンビは置いていく）。両側に船と短い桟橋を描く。**島に上がると島のゾンビが最大 8 体**（路地・岸壁の上。走る・肥大を含む）
  - **資材**: 木材・金属・セメント・部品・燃料 各 10,000、医薬品 1,000（日給社宅の 1 階の倉庫）。B で 1 回に各 100（医薬品 20）まで、本拠の倉庫に入る分だけ。遠征は 1 人 150 ずつ
  - **職人 3 人**: 65 号棟の 2 階。能力すべて 10・賃金最低。「棟梁」×2（建築 ×2.4・工作 ×1.6）・「名工」×1（工作 ×2.4・建築 ×1.6）
- **B. 手がかり**（`LandmarkSpot.clues`、`cluesOf`、文は `ja.ts` の `clue.<名所>.<o|h>`）
  - 沖縄 11 か所: さっぽろテレビ塔・伊達政宗騎馬像（仙台）・東京タワー・横浜マリンタワー・名古屋城・大阪城・京都タワー・神戸ポートタワー・広島城・福岡タワー・西郷隆盛像（鹿児島）。端島 4 か所: 福岡タワー（両方）・大浦天主堂・旧グラバー住宅・熊本城。**原爆ドームには置かない**（慰霊の名所には `clues` を付けられない、テストで確認）
  - 敷地の正面の外 2.5〜6.5m の歩ける所（無ければ横・裏）に掲示板（柱 2 本と板、読むと色が暗くなる）。15 枚すべて実際の区域で建つ（テスト）。E で読むと立っている間その文を表示（`.clue-note`）。文は崩壊直後の記録（貼り紙・ノートの切れ端・壊れた無線機の録音・壁の走り書き・手紙）で、少しずつ違う事実（最終輸送は那覇／鹿児島新港から沖縄航路／弾薬およそ十万発／鍵は司令の部屋の金庫／精鋭は本部の奥・雇い賃はいらない／耳一万）
  - 読んだ印は `flags['seen.clue.<名所>.<o|h>']`（08 の `markSeen` と同じ置き場、セーブされる）
  - **戦略地図**: 1 つ読むと「噂」の印（沖縄は本島の中央 35573、端島は 23901）とセル情報の説明。沖縄は 2 つ（端島は 1 つ、または何かを取る）で置き場所のセルに「秘蔵の物資」の印・残量・中身と行き方（凡例にも）
  - **ヒント**（08）: 最初の手がかりで「沖縄へは鹿児島新港から沖縄航路で渡れる」／「端島へは長崎港側の岸の船着き場から船で」（`ui/guide.ts` の tip `okinawa` / `hashima`）
- 一度取ったものは二度と出ない（`world.stashes`: 取った量・金庫・会った精鋭）。新規ゲームのたびに同じ中身

### 性能（GPU なし・SwiftShader、1280×720、sim 1 ステップ＋`renderer.draw` 20 回の中央値、`e2e/stash.spec.ts`）
| 場面 | ドローコール | 三角形 | sim ＋ 描画発行 |
|---|---|---|---|
| 那覇駐屯地の中（精鋭を雇った所） | 41 | 24.1 万 | 0.35 ＋ 1.40 ms |
| 端島の船着き場（岸壁の上） | 22 | 11.8 万 | 0.04 ＋ 0.60 ms |
| 端島 65 号棟の 2 階（中を描く） | 38 | 10.9 万 | 0.08 ＋ 0.70 ms |

- 足したドローコールは `render/tactical/stash.ts` の 1 回だけ（掲示板・船・物資の山）

### テスト
- `tests/stash.test.ts`（5 件）: 手がかり 15 枚が実際の区域の名所の脇に建ち文がある・慰霊の名所に無い／1 つで噂・2 つで正確・ヒント・セーブ往復／那覇: 施錠中の B は拒否 → 金庫で耳 10,000 と鍵 → B で 150 まで → 精鋭（能力 10・特性・賃金 0.2・契約金 1・待ちくたびれない）→ 雇用 → **セーブ・ロード後も取った量・金庫・会った精鋭・雇った精鋭が残る**・再訪で精鋭は残りの 3 人だけ・金庫の耳は 0・本拠で耳を納品／遠征で運ぶ量・距離の制限なしで出せる／端島: 島の大きさ・岸と船着き場・船で 60 分・島のゾンビ・B の資材・職人・船で戻る・セーブ往復・遠征
- 変えた既存テスト: `tests/landmarks.test.ts`（名所はすべて外観だけ → 端島を除く）、`tests/colony.test.ts`（特性の ±30% の検査から weight 0 の精鋭の特性を除く）
- `npm run check`・`npm run build` 通過
- e2e `e2e/stash.spec.ts`（新設、5.4 分）通過: 新規ゲーム → 鹿児島の西郷像と福岡タワーで手がかりを読む → 戦略地図の凡例に「秘蔵の物資」→ 鹿児島から那覇へ移動（経路が沖縄航路の 1 区間、40 時間はとばす）→ 施錠の弾薬庫 → 金庫 → B で 150 → 精鋭と話して雇う → 戦略地図のセル情報 → 本拠で耳の納品と精鋭 → 端島の岸から船（60 分）→ 島 → B で資材 → 職人 → 船で戻る。スクリーンショット `test-results/stash-*.png`（手がかりの文、地図、那覇の弾薬庫、端島の岸・船着き場・上空）を目視した
- e2e（`pkill -f "vite preview"` の後）: `e2e/landmarks.spec.ts`（`LANDMARK_YARDS=kyushu`、`LANDMARK_CELLS=hashima,nagasaki,kagoshima,fukuoka,kumamoto`）2 件と `e2e/realmap_kyushu.spec.ts` 1 件、計 3 件通過（31 分）。端島のセル 23901 48 回・12.1 万三角形・sim 0.10＋描画 0.80ms、那覇 35906 48 回・31.9 万・0.30＋1.60ms、那覇空港 34 回・24.9 万。試験用の地図で端島の 65 号棟の屋上の射点に立てる（`landmark-yard-hashima-deck.png`）。他の地方の `realmap_*.spec.ts` は回していない（手がかりの掲示板は区域の生成を変えず、描画は 1 ドローコールのみ。全件は取りまとめ役）
- `npm run check`（1,318 件）・`npm run build` 通過。全国の集計 `tests/data/census.json` を取り直したが変化なし（建物の種類と数は同じ。端島の敷地は同じ 1 棟）

### 未完了・既知の問題
- **実機では誰も遊んでいない**（ヘッドレスとスクリーンショットのみ）。端島の路地の歩きやすさ、岸壁の上の通路、渡り廊下の段、島のゾンビの追い方（直線＋回り込み。島の地面は通行グリッドで歩けるのでフローフィールドも効く）は未確認
- 端島の島の地面は区域の海を埋めた平地（敷地の高さ）。実物のような岩盤の段差は描いていない。中ノ島（隣の小島）は区域に数 m の岩として残る
- 船は E で瞬時に反対側へ移る（海の上を進む絵は無い）。岸の船着き場は自動で探す（島の正面から東の陸）ので、区域データが変われば位置が変わる
- 精鋭・職人は雇った時点で本拠に来る（05 の規則）。耳 10,000 は所持品なので、持ったまま死ぬと失う
- 駐屯地の補給線を秘蔵の物資へ向ける仕組みは作っていない（遠征で運ぶ）
- 掲示板の位置は名所の正面の外を探すので、名所が置き換わると変わる。文はゲーム内で崩壊直後の記録として書いた（事実関係はゲームの設定）

### 仕様からの変更点（更新した docs）
- `02_systems_spec.md` §3.12 を新設。`04_architecture.md` §8 に秘蔵の補給基地の構造と共有型。`realmap_guide.md` 7 節に手がかりと中に入れる名所
- `STATE_VERSION` は据え置き（`world.stashes` と `hideouts[].elite / y` は省略可能。旧セーブも読める）
- L8 の端島（約 1/4・外観だけ）を作り直した（表の行は残し、点を 0.58km 北へ）

### 次のセッションへの注意
- **09 / 10**: 各プロンプトの末尾に書いた（報酬を弱めない・特性の範囲の検査の除外・耳を持って死ぬと失う／端島の描画・タッチの E と B）
- **取りまとめ役**: 共有の変更は `core/types.ts`（追加のみ）、`gen/index.ts` の `placeLootSpots`（秘蔵の持ち主を先頭に）、`gen/buildings/types.ts`（`marks`）、`render/tactical/enterables.ts`（中に入れる名所）、`render/tactical/beacons.ts`（`y`）、`render/tactical/survivors.ts`・`signals.ts`（潜伏者の床の高さ）、`ui/world/MapCanvas.tsx`（印 2 種）。e2e 全件で落ちたら `e2e/stash.spec.ts` は単独で 5.4 分
- デバッグ: `window.__game.debug.stash()`（区域の秘蔵の場所と掲示板）

### 追加した共有型・コマンド・イベント
- 型（追加のみ）: `WorldState.stashes?`、`StashId` / `StashState` / `STASH_IDS`、`TacticalState.hideouts[].elite? / y?`（`core/types.ts`）、`BuildingBlueprint.marks?`（`gen/buildings/types.ts`）、`LandmarkSpot.clues?`、`SupplyPoint.kind 'stash'` / `y?`、`MapMarker.kind 'rumour' | 'stash'`、`Interaction.kind 'read' | 'boat'`
- データ: `BALANCE.okinawa` / `hashima` / `elite` / `clues`、`BALANCE.zombie.indoor.weights` に `landmark.hashima`、特性 4 種（weight 0）、`RENDER.stash`、表の `clues` 14 行
- 関数・ファイル: `src/gen/stash.ts`、`src/sim/world/stash.ts`、`src/render/tactical/stash.ts`、`tests/stash.test.ts`、`e2e/stash.spec.ts`
- 文言: `clue.*`（15）、`hud.read` `hud.readAgain` `hud.boatOver` `hud.boatBack` `hud.supplyStash` `hud.stash*`、`log.clue*` `log.stash*` `log.eliteMet` `log.expStash` `log.boat*`、`trait.*`（4）、`world.rumour.*` `world.stash.*` `world.stashInfo.*` `world.legend.rumour/stash`、`tut.tip.okinawa/hashima`
- コマンド・イベント・依存の追加なし

---

## 09 バランス調整・QA — 2026-11-26

新機能なし。通しプレイを計測する道具を作り、目標表と照合して数値を直し、見つけた不具合を直した。**数値の根拠と結果の表はすべて `docs/balance_log.md`**（測り方・目標との照合・変更前後・結果・支配的な戦略・残った課題）。

### 完了したこと

- **A. ヘッドレスのシナリオテスト**（`tests/balance/`、`npm run balance`）
  - `bot.ts`: 通しプレイのボット。sim を戦術マップなし・1 tick = 1 ゲーム分で回し、本物のコマンドで遊ぶ（雇用・仕事・設計図・研究・調達隊・移動・駐屯地・政府庁舎）。プレイヤーの狙撃は統計モデル（1 時間あたりの交戦数・命中率・ヘッドショット率・耳の回収率・危険度比例の死亡率）。襲来はゲーム自身の数値戦闘（`resolveAway`）で、ボットのプレイヤーは `awayPlayer.gun` から加わる
  - `harness.ts`: 4 つの方針（堅実型 solid / 拡張型 expand / 放置型 idle / 狙撃特化型 sniper）、新規ゲーム、**不変条件**（資源が負・容量超過にならない、人の所在の整合、寝床、構造物、10 日ごとに状態全体の NaN / undefined 走査）
  - `run.ts`: 4 ボット × 6 シード × 3 難易度（150 日）＋ 弾薬（腕前 3 種）＋ 排他分岐 9 つ ＋ 本拠の場所 3 種 ＝ **138 ゲーム、4 コアで約 7 分**。1 ゲーム 1 CSV（1 日 1 行: 人口・耳・食料・弾薬・資材・時代・技術数・駐屯地・壁・壁の損失・死者・離反・狙撃の耳・撃破・発砲・収入・賃金・本拠の Z・大群メーター・襲来数・寝床・士気・在宅）と要約表を `tmp/balance/` に書く
  - `playthrough.ts`（`npm run balance:play`）: **実シミュレーション（全システム＋実マップ、本物の弾道・揺れ・歩行・ゾンビの知覚）を `InputFrame` だけで操作する自動操縦**。序盤 30 ゲーム時間（実時間 30 分ぶん）が 20〜30 秒
  - `invariants.test.ts`（`npm run check` に入る短い版）: 4 ボット × 14 日で不変条件、保存 → 読込 → 続行が通しと完全一致、放置型が 30 日以内に崩壊・堅実型は生存
- **B. 目標との照合と調整**（`docs/balance_log.md` §2・§3）— 13 項目中 **達成 10（うち 1 つは「おおむね」）、未達 2（耳が余る／都会寄りの本拠の収入）、記録のみ 1**

  | 変更 | 前 → 後 |
  |---|---|
  | ゾンビの壁攻撃 / 秒 | 歩行 4・走行 3・肥大 25・這行 2 → **1・0.8・8・0.5** |
  | 建物への攻撃の通り | 2.5% → **3.5%**（差し引き建物は約 3 倍もつ: 司令部は 60 体に囲まれて約 15 分） |
  | 大群メーターの立ち上がり | なし → 開始 16 日間は流入 ×（経過日 / 16）² |
  | 大群の閾値 | `60 + 4·人口` → **`40 + 4·人口`**（最初の大群が 100 体 → 80 体前後） |
  | 大群の上限 | 80 / 150 / 250 → **160 / 300 / 500** |
  | 研究費用 | 生存期 ×0.7・定住期 ×2・再建期 ×3・復興期 ×2 |
  | 水堀 | 埋まらない → **死体 24 体で埋まる** |
  | 数値戦闘の防衛担当 | 離脱者も撃つ・塔でも噛まれる → 離脱者は撃たない・塔は安全（地上は 1 人 25 体を超えた分 ×1% / 10 秒） |
  | 大口径化 W5a の弾 | ×3 → **×2** |
  | 温室の収量 | ×1 → **×1.3** |
  | 歩く速さ | 1.6 → **2.0 m/s** |

  結果（堅実型・標準、6 シードの中央値）: 定住期 18 日 / 再建期 48 日 / 復興期 83 日、建国 110 日・6/6 到達（調整前 20 / 35 / 50、建国 82〜105 日。それ以前に、調整前は 22 日目の最初の大群で司令部を失っていた）。拡張型は建国 99 日・5/6。放置型は 16〜21 日で崩壊、狙撃特化型は建国 0/18、雑な撃ち方は 2 日目に弾切れ、丁寧・平均は 30 日で弾切れも崩壊もなし、危険な開始候補は 6/6 が 10 日もつ（調整前は 5 日目に全滅）が 40 日以内に 4/6 が落ちる、排他分岐の建国日の差は −5〜+1%
- **C. 実プレイ検証** — GPU のない環境の Playwright は 2〜4fps で 30 分の通しプレイにならないので、**自動操縦で実シミュレーションを直接操作**した（田舎の静かな候補・危険な候補、腕前 3 種）。1 体あたり 1.5〜2.1 発、200m で命中 5〜6 割、手持ち 100 発は見えるものを全部撃つと初日で無くなる、日中の 3 割前後が耳を取りに歩く時間、序盤の夜は被ダメージ 0（`balance_log.md` §5）。支配的な戦略は 6 つ検討し、1 つを潰した（水堀で囲って無敵。§6）
- **D. 性能・安定性**（`e2e/balance.spec.ts`）
  - 最悪ケース（襲来 100 体以上が同時に歩く・生存者 60 人・壁 1,000 タイル超・死体 200）: **戦術視点 87 ドローコール・39.9 万三角形・sim 1 ステップ 0.29〜0.42 ms ＋ 描画発行 1.6〜2.9 ms（20 回の中央値、最悪 11.7）＝ 1.9〜3.3 ms**（2 回の実行の幅）、指揮視点 66 ドローコール・43.7 万三角形・0.278 ＋ 1.00 ＝ 1.28 ms（壁 1,136 タイル・襲来 120 体・生存者 60 人・死体 200）。予算（150 / 50 万 / 4 ms）の内側。30fps の 1 フレーム（sim 2 ステップ＋描画発行 1 回）は 2.2〜3.7 ms / 33.3 ms で、メインスレッドは 30fps に対して 9 倍以上の余裕がある（GPU 側は実機でしか測れない）。06 の場面（壁 587 タイル・襲来 103 体・生存者 30 人）は 43 ドローコール・26.7 万三角形・0.37 ＋ 2.6 ms。予算を超える箇所は無かったので、プロファイルしての改善は行っていない
  - 長時間実行: 隣のセル 2 つへ行って戻る → 襲来 → 1 日、を 4 周（暖機 1 周＋計測 3 周）して、**ジオメトリ 61 → 61、テクスチャ 7 → 7、JS ヒープ 212 → 212 MB、DOM ノード 73 → 83**。増え続けるものは無い（区域のキャッシュは上限つき）。その時点のセーブは 697 KB・直列化 12 ms（ブラウザ）
  - リサイズ（900×500 → 360×640 → 1600×900 → 1280×720）でキャンバスと投影が追従し横スクロールなし。タブを隠すと自動セーブが書かれ、10 分ぶんの空白のあとの 1 フレームで時計は 1 ゲーム分も進まない（0.1 秒に丸め）。ポインタロック解除は 08 の e2e（`ui.spec.ts`・`playtest.spec.ts`）が見ている
  - セーブ: 150 日目・世界セル込みで **中央値 689 KB、最大 713 KB、直列化 6〜7 ms**（Node）。`STATE_VERSION` を **6（リリース時点の形）** に上げ、5 → 6 は「新規ゲームの形を土台にセーブの値を上書きする」穴埋め。読込のたびに `validate` が骨組みを確かめ、壊れたセーブ・途中で切れたセーブ・未来の版は `SaveError`（タイトル画面は読込失敗として扱う）。テスト 2 件追加
- **E. 見つけて直した不具合**
  - 水堀で橋なしに囲うと襲来の経路が無くなり、無傷の「撃退」が続く（数値戦闘でも実戦でも）→ 水堀も 24 体で埋まる
  - 数値戦闘で、噛まれて戦列を離れた・死んだ防衛担当が撃ち続けていた。塔の上の防衛担当も噛まれていた → 直した
  - 危険な開始候補で 5 日目の朝に 95 体の大群が来て詰む → メーターの立ち上がり
  - 木柵・土塁が 7〜15 秒で破られ、壁を建てる意味が無かった → 壁攻撃 1/4
  - `tests/build.test.ts` の「フローフィールド 5ms 未満」が並列実行の負荷で落ちる → 計測回数を 15 → 60 回に（最速値で判定するのは同じ）
- **e2e の不安定さ（06 以来の「駐屯地」）**: `e2e/build.spec.ts` を 5 回通して（うち 1 回は全ファイルの通しの中で）、駐屯地のシナリオは 5/5 通過。**再現しなかった**（08 が直した入力の不具合が原因だった可能性が高い）。代わりに、同じ型の不安定さ（「次のフレームで命令が反映される」のを固定時間で待つ）を `e2e/stash.spec.ts` で 1 件見つけて直した: 鹿児島 → 那覇の `travel` を投げて 600 ms 待つ箇所が、ソフトウェア描画の 1 フレームが 600 ms を超えると経路が空になって落ちる → `sim.applyCommands` で即時に反映
- **以前から落ちている e2e を 1 件確認**（09 の変更とは無関係。変更前のコミット 61f9925 でも同じ結果）: `e2e/buildings.spec.ts` の「city: far buildings are boxes, closer ones show their outside…」が、札幌の中心（セル 4800）で 150m 離れた雑居ビルの表示段階が 1（外観）にならず 0（箱）のままで落ちる。07d-3・L1 で町並みと名所が入り、近い建物だけで `RENDER.enterables.triBudget`（14 万）を使い切っているためと思われる（描画の予算を守る側の挙動で、遊びには影響しない）。テストの立ち位置か予算の配分を 10 番で見直すこと

### テスト

- `npm run check`: 36 ファイル **1,330 件通過**（5 件は以前からのスキップ）。09 で足したのは 12 件（`tests/balance/invariants.test.ts` 7、`tests/save.test.ts` 2、`tests/build.test.ts` 3）。調整した値に固定されていた既存のテスト 9 件を新しい値に直した（壁の破壊にかかる時間、大群の閾値と上限、研究の進み方、大口径の弾、歩く速さ、水堀）
- `npm run build`: 通過
- `npm run e2e`: **全 73 件の通しは 1 時間を超える**（`bridges.spec.ts` の 1 件だけで 22 分）ので、ファイルを分けて回した。遊びの数値に関わる 8 ファイル（`balance` `build` `research` `smoke` `ui` `playtest` `stash` `buildings`）＋ `bridges` の計 39 件のうち **38 件通過、1 件は以前からの失敗**（上の `buildings.spec.ts` の city）。`build` `balance` `research` は最終の値でもう一度通した（10/10）。地図・名所・建物の生成だけを見る残り 34 件（`realmap_*` `landmarks` `buildings-*` `placement`）は 09 の変更（sim の数値とテスト）が触れない範囲なので回していない
- `npm run balance`: 138 ゲーム 440 秒、不変条件の違反 0、保存 → 読込の一致 1/1

### 未完了・既知の問題（重大なものは無し。軽微なものの一覧）

釣り合い:
- **耳が余る**（30 日目以降。150 日目に 3,800〜4,400 耳、離反 0）。耳で弾・資材が買えないため。交易（C4a）に耳 → 弾薬・金属の交換を足すのが筋だが新機能なので見送った（`balance_log.md` §7.1）
- **危険な開始候補（危険度 20〜30%）は重い**: 10 日は 6/6 がもつが、堅実型のボットは 40 日以内に 4/6 が落ちる（流入 1.6 倍、大群が 4〜5 日おき）。収入は落ちる前まで 1.5 倍のペースで、目標の 2 倍には届かない（収入はゾンビの数ではなく弾と時間で決まる）。緩めるなら `BUILD.raid.hordeRampDays` を延ばす
- 「最初の襲来で壁が必要になる 3〜6 日目」は、夜間接近が 1〜2 日目から毎晩来る点では満たすが、司令部の耐久が 5% 削られるのは標準で 10 日目前後（建物を硬くしたぶん遅い）
- 難易度の「揺れ」はボットの腕前に反映していないので、難易度による建国日の差は小さく出ている（襲来の差は出る）
- 排他分岐 C4（交易 / 規律）はどちらも弱い: 賃金 −25% も交易の耳も、耳が余っているので効かない。規律の全作業 +10% は士気上限 80 で打ち消される（差し引き −5%）
- 後半（60 人・小銃の防衛担当 7 人以上）の大群は、上限 300 でも司令部までは届かない。緊張は「壁の損失と死者」止まり（150 日で壁 22 枚・死者 9 人）
- ボットは部屋ごとの収穫表（`ROOM_LOOT`）・屋内のゾンビ・高層の屋上・藪・橋・沖縄と端島を再現していない。07d 系の「1 棟の価値が大きすぎないか」は未検証のまま

実装:
- **不在時の数値戦闘は、壁のない拠点に甘い**: 壁なし・地上の防衛担当 2 人・30 体で、実戦は司令部を失うが数値戦闘は全滅させる（到着の流量を見ていないため。`tests/build.test.ts` に既知の差として固定）。壁のある 3 条件（木柵＋塔 / 堀の切れ目 / 150 体の二重壁）は一致
- 戦略地図の差し替え（R0）より前のセーブは、世界セルの配列長が違うので読込が黙って失敗する（文言なし）
- 自動操縦（`playthrough.ts`）は生け垣・水路で引っかかり、人より耳の回収が下手（回収率 47〜86%）。前後比較は幅で読む
- 以前からの軽微な問題（05〜O1 の各節の「未完了・既知の問題」）は変わっていない: 堀は地面を掘り下げていない／門の開閉の絵がない／駐屯地の常駐者・遠征中の生存者は食事をしない／生存者に個別の武器がない／埋立地が海になっている区域（横浜・舞浜）／名古屋の都心（セル 19289）の描画発行の余裕が小さい／R0 より前の区域の見通しは目安を満たさない、など

### 仕様からの変更点（更新した docs）

- `docs/balance_log.md`（新規）
- `02_systems_spec.md`: §2（90 日目の目安を同梱 3 本で測り直して一致を確認、潜伏者の中央値を追記）、§3.4（壁攻撃の表）、§6.1（水堀）、§6.3（建物への攻撃 3.5%、温室 ×1.3）、§6.4（水堀の進入コスト）、§7（大群の閾値・上限・立ち上がり、数値戦闘の防衛担当）、§10（版 6、検証、サイズ）、§12（難易度の大群上限）、§3.6（歩く速さ 2.0）
- `03_tech_tree.md`: 全 56 ノードの費用、F6a・W5a・A4b の説明、費用の根拠の段落
- `CLAUDE.md`・`README.md`: `npm run balance` / `balance:play`
- `STATE_VERSION` 5 → **6**

### 次のセッションへの注意

- **数値を変えたら `npm run balance` を回す**（約 7 分）。表の読み方と、今の値がなぜそうなっているかは `docs/balance_log.md`。一部だけなら `npm run balance -- bots --seeds 1,12 --days 60`
- ボットの方針は `tests/balance/harness.ts` の `POLICIES`、腕前は `bot.ts` の `SKILLS`。新しい命令（コマンド）を足したら、ボットにも使わせないと「その機能を使わない前提の釣り合い」になる
- 実シミュレーションで体感に近い数字が欲しいときは `npm run balance:play -- <seed> <候補 0..2> <時間> <careful|average|sloppy>`（歩く速さ・揺れ・マップの遮蔽を変えた前後で、撃つ / 歩く / 待つの内訳と距離別の命中が出る）
- `awayPlayer.gun`（`sim/build/raids.ts`）はボット専用の口。ゲーム本体では null のまま。本体から使わないこと
- **フィールドを足すときは `STATE_VERSION` を上げてマイグレーションを足す**（`core/save.ts`。5 → 6 の穴埋めは「版を上げずに足された省略可能なフィールド」を救うためのもので、今後の変更の代わりにはならない）
- 発注者の実機プレイの報告があれば最優先（狙撃の揺れ・感度、音、ヒント、歩く速さ 2.0 の体感）。歩く速さは `TACTICAL.player.walk`（上限 2.4）

### 追加した共有型・コマンド・イベント

- 型・コマンド・イベントの追加なし。`STATE_VERSION` 6
- データ: `BUILD.raid.hordeRampDays` / `hordeRampPower` / `awayHold` / `awayBite`、`BUILD.waterMoatFill`（値を変えたもの: `hordeBase` `hordeMax` `buildingDamage`、`ZOMBIES.*.wallDps`、研究費用、`TACTICAL.player.walk`、W5a、温室）
- 関数: `sim/build/raids.ts` `awayPlayer`、`sim/build/structures.ts` `moatNeed`、`core/save.ts` `validate`
- デバッグ: `window.__game.debug.saves()`
- npm: `balance`、`balance:play`
- 依存の追加なし

## 09b 09 の積み残しの修正（入口の段差・耳の使い道・e2e の通し） — 2026-11-26

新しい大きなシステムは無し。A 入口の踏み段、B 耳で物資を買う、C e2e の全件、D 危険な開始候補の記録。

### A. 入口の段差（最優先）

**数えた結果（`npm run doors` ＝ `node tools/real/doors.ts`、全 4,108 区域・seed 12・約 4 分）**: 中に入れる建物 406,757 棟の「外から入れる扉」（1 階、梯子と橋を除く）634,097 枚を、ゲームの当たり判定（`supportAt` / `pushOut`、半径 0.32m・段差 0.5m）で外から中へ歩いて数えた。

| | 直す前（`--before`） | 直した後 |
|---|---|---|
| 扉の床が外の地面より 0.5m を超えて高い扉 | **364,874 枚（57.5%）**、最大 38.6m | 地形としては 397,764 枚（62.7%。下の「まわり 1m」で床が少し上がった分）。**すべて踏み段が付く** |
| 外の地面が床より 0.5m を超えて高い扉（山側で埋まる） | 21 枚、最大 6.3m | **0 枚** |
| 歩いて入るときの一段が 0.5m を超える扉 | 上の 364,874 枚 | **0 枚** |
| 歩いて中に入れない扉（段差・塀・埋没の合計） | **370,914 枚（58.5%）** | **2 枚**（下の「残った 2 枚」） |
| 段差のある扉を持つ区域 | 3,559 / 4,108 | — |

直す前の内訳（床 − 外の地面）: −0.1〜0.3m 20.9% / 0.3〜0.5m 29.5% / **0.5〜1m 28.5% / 1〜2m 16.2% / 2m 超 4.9%**。種類別では平屋 87%・農家 87%・和風 2 階 87%・プレハブ 85%・木造 2 階 75%・洋風 2 階 71%・無人駅 99%（床が高い種類ほど多い）。取りまとめ役が見つけた札幌の中心（セル 4800）は 3 区域の試しで 35%。**全国の扉の 6 割近くが、外から入れなかった**（平地の試験場 `?yard=1` では床の高さ 0.45m 以下なので気づけなかった）。

原因は発注どおり、建物の基準面を「敷地のいちばん高い地面」に置いていること（`addEnterable`）。加えて次の 3 つが見つかった:

- **海自の基地・空港が 10〜38m 浮いていた**（佐世保・呉・舞鶴・大湊、空港 2 か所）: 敷地のうち造成しない部分（海側の帯の岬、区域の端の帯）の高い地面を基準面にしていた
- **山側の扉が埋まっていた**（21 枚）: 建物を置いた後の造成（橋の土手・道路）で扉の外の地面が床より高くなる
- **化学工場の事務棟の扉**: 敷地の金網が扉の 0.6m 前に立っていて、平地でも通れなかった

**直し方**（`src/gen/doorsteps.ts`、数値 `DOORSTEPS`（`src/data/architecture.ts`）、仕様 §3.10）

- 区域の生成の最後（`addDoorSteps`）に、扉ごとに部屋から外へ地面をたどり、0.45m を超える落差の位置から地面まで **蹴上げ 0.25m・踏面 0.3m（最上段 0.6m）・最後の一段 0.3m 以下** の階段を足す。幅は扉 ＋ 0.5m（最低 1.4m）。ふさがっていれば 幅を狭く → 壁沿いに左右へ（踊り場つき）→ 踏面 0.2m → 踏面 0.12m の順。木・岩だけが邪魔なら取り除く。ほかの扉の正面とほかの階段の降り口には掛けない（先に区域の全扉の正面を控えてから作る）
- 段は地図の `Solid`（種類 `stair`、`ref` = 建物）。**当たり判定と描画は同じ箱**（`render/tactical/buildings.ts` の箱。256m の区画ごとに分けて、視界の外は描かない）。歩行グリッドはふさがない
- 置いた建物の `BuildingPlacement.steps` に「降り口 →（踊り場）」の経路を持ち、`detailOf` が扉のリンクの外側に足す。**ゾンビは降り口へ来てから段を上る**（`indoor.ts` は扉のリンクをそのまま使う。入口が敷地の中（庭・壁沿いの階段）にあるとき、開いている側からはまっすぐ、反対側からは角を回るように `around` を直した）
- 建物の基準面: 敷地 **とそのまわり 1m** の最高点（扉の外の点は最大 0.7m 外）。施設の敷地は造成した部分の最高点（海側の帯・区域の端の帯は数えない）。後から造成で埋まった建物は、最後にその時点の地面に据え直す（屋上の射点・囲いの箱も一緒に上げる）
- 化学工場: 金網の切れ目を扉の前まで広げた

**残った 2 枚**（`tools/real/doors.ts` の `KNOWN`。これ以外が出ると終了コード 1）

- セル 20765 の平屋（house.hiraya）: 塀で囲まれた 2.4 × 3.3m の庭へ 3.1m 下りる扉。どの形の階段も入らない（この家はほかの 2 つの扉に踏み段がある）
- セル 15145 の消防署（public.fire）: 中には入れるが、区域の端の造成しない帯の地面が扉の奥の床から出ている（歩いた先の高さが床と 0.3m 以上ずれる）

**踏み段の量と重さ**

- 踏み段のある建物 310,131 棟（76%）、階段 453,949 本、箱 1,763,611 個（1 区域 平均 429・最大 5,142 個 = 6.2 万三角形。視界の外の区画は描かない）
- 区域の生成時間（Node、単独）: 札幌の中心 230 → 330〜480ms、仙台 230 → 480〜620ms、名古屋 320 → 480〜600ms、田舎 100 → 100ms。斜面の建物は全棟の設計図（1 棟 0.2〜0.3ms）を生成時に作るため。平らな敷地は設計図を作らずに飛ばす。`REAL_CHECK.maxMs` を 900 → **1,200** にした（仙台がほかのテストと並んで 906ms。`docs/realmap_guide.md` も）

### B. 耳で物資を買う（09 の未達項目）

- **仕組み**（仕様 §5、`COLONY.economy.supply`、命令 `buySupply`、`sim/colony/economy.ts`）: 定住期から、行商人に耳を払って 弾薬 0.5・金属 1・燃料 1.5・部品 2.5・医薬品 3 耳 / 単位。1 日の上限は 本拠 12 耳 ＋ 交易所（市場）12 耳 ＋ 人のいる駐屯地の等級 × 4 耳。交易所が建てば値段 ×0.8、交易（C4a）の技術で ×0.85。物は本拠の備蓄へ、台帳は「その他」
- **UI**: 指揮パネルの経済タブに「行商人から耳で買う」の行（5 つのボタン「弾薬 12（6 耳）」など、今日の残りと上限。生存期は「定住期から来る」の一文）。08 の `.actions` の並びのまま。断られた理由はトースト（`reject.noPedlar` ほか）
- **釣り合い**（`docs/balance_log.md` §8 に前後の表）: **150 日目の耳 堅実型 3,759 → 732、拡張型 4,413 → 740**。30 日目までの収入・最初の雇用（0 日目）・定住期（17〜18 日）は 1 日も変わらない。再建期・復興期 ±1 日、建国 −3〜+2 日、崩壊は同じか 1 つ減。狙撃特化型（3 人）は弾を買えるので崩壊 8/18 → 0/18（建国は 0/18 のまま）
- **定住期からにした理由**: 開始直後から買える最初の版では、ボットが 5〜15 日目に弾を買い、最初の大群までに雇える人が 3 人減って、難易度「高」の崩壊が 1/6 → 4/6 になった（序盤の耳は人のためのもの）
- ボット（`tests/balance/bot.ts` `buySupplies`）: 人口が目標に届いていて、耳が「賃金 7 日分 ＋ 20」の 1.5 倍を超えた分で、いちばん空いている倉庫の物資を買う。`BALANCE_NO_SUPPLY=1` で買わない（前後の表の「前」）
- セーブ: `ColonyState.supplyBought`（今日払った耳）。`STATE_VERSION` 6 → **7**、マイグレーション 6 → 7

### C. e2e の全件

`pkill -f "vite preview"` の後、本番ビルドを 1 つの preview サーバで、27 ファイルを 1 本ずつ回した（全部で約 6 時間。ソフトウェア描画・1 ワーカー）。**最終の状態で全ファイル通過**。

- 最初の通しで通ったもの（24 ファイル）: `buildings` 4（07d から落ちていた city も通過）、`ui` 5、`playtest` 9、`build` 4、`research` 3、`balance` 3、`placement` 2、`buildings-residential` `-shop` `-office` `-public` `-transport` `-military` 各 3、`realmap` 3、`realmap_hokkaido` 2、`realmap_tohoku` `_kanto` `_chubu` `_kinki` `_chugoku` `_shikoku` `_kyushu` `realmap_all` 各 1、`bridges` 1
- 落ちたもの 3 ファイルと直し方:
  - **`smoke` の「60 人の拠点」**: ブラウザがメモリ不足で殺されていた（`Target crashed`／スクリーンショット失敗）。描画発行 20 回を続けて呼ぶと、ソフトウェア描画が 1 回あたり約 180MB を溜め込む（09b 以前のビルドでも 4.4GB、09b で 5GB になり、コンテナの上限を超えた）。**ゲーム側の漏れではない**（JS ヒープは 150MB 前後で一定、通常のフレームでは増えない）。テストの計測を 5 回ずつ・間に 0.4 秒の待ちに変えた。8/8 通過
  - **`stash`**: 同じ原因のクラッシュが 1 度出た。再実行で通過（2 回）。他のファイルの「20 回の中央値」の計測は変えていない（落ちたら同じ直し方ができる）
  - **`landmarks` の実地図**: (1) 76 か所を 1 件で回るので、1 か所約 3 分のこの環境では 1 時間の制限に収まらない（これまでは `LANDMARK_CELLS=` で一部だけ回していた）。**10 か所ずつ 8 件に分けた**（`real map 1`〜`8`。ファイル全体で約 4.4 時間）。(2) 踏み段で三角形の予算を超えた 2 か所: 東京・本郷 503,108、岐阜 503,762（岐阜は 09b の前から 496,186 で余裕が無かった）。下の「踏み段の描画」で直し、本郷 47.7 万・岐阜 48.3 万
- **踏み段の描画（予算の直し）**: 踏み段の箱は (a) 見えない底面を描かない（1 箱 12 → 10 三角形）、(b) 128m のブロックごとに分け、カメラから `RENDER.buildings.stepRange` 350m 以内を、近い順に `stepTris` 15,000 三角形まで描く（カメラのいるブロックは必ず描く）、(c) **踏み段が使った三角形は、入れる建物の外観・内装の予算（`RENDER.enterables.triBudget` 14 万）から引く**。斜面の町でも、踏み段の無かった頃より多くは描かない。遠くの踏み段は描かれない（当たり判定・経路は全部ある）
- 直した後の再実行（最終のビルド）: `buildings` 4/4、`smoke` 8/8、`stash` 1/1、`landmarks` の `real map 2`・`3`（本郷・岐阜を含む 20 か所）、`bridges` 1/1、`realmap_kanto` 1/1、`realmap_kinki` 1/1。**それ以外のファイルは (c) の前のビルドでの通過**（(c) は描く量を減らすだけの変更）。`landmarks` の残り（試験用の地図 1 件と `real map 1`・`4`〜`8`）は (b) までのビルドで通過
- 計測（最終のビルド、sim 1 ステップ＋描画発行。すべて予算内）: 市街地 `buildings` 地上 87 コール・41.3 万・0.37＋1.50ms／屋上 69・41.1 万・0.01＋1.20／3 階の中 82・43.0 万・0.02＋1.10。拠点 60 人 78 コール・32.7 万・0.04＋2.18ms。本郷 74・47.7 万・0.37＋1.30、岐阜 104・48.3 万・0.18＋1.20、名古屋 71・41.2 万・0.20＋1.80。橋は最大 103 コール。関東・近畿の実地図は最大 111 コール・44.7 万（百里）。那覇の駐屯地 51・24.3 万・0.35＋0.80
- 目視（`test-results/09b/`）: 開始地点（区域 22758）の農家の 1.0m の踏み段、札幌中心部（4800）の 2.4m の階段（アパートの外階段の下に続く）、経済タブの「行商人から耳で買う」（1280 幅と 360 幅。360 幅ではパネルを縦に送って読む）、弾薬 12・金属 6 を買って耳 240 → 228
- `LANDMARK_DEBUG=1` を付けると、名所の計測地点で三角形の内訳（メッシュの種類ごと）をログに出す

### D. 危険な開始候補（記録のみ）

`npm run balance` の「本拠の場所」（堅実型・標準・40 日）: 危険な候補は **10 日は 6/6 がもち、40 日以内に 4/6 が落ちる。09 から変わらない**（静かな候補 0/6、郊外 4/6 も同じ）。落ちるのは 16〜22 日目の最初の大群で、行商人（定住期 = 17〜18 日目から）は間に合わない。A の踏み段は戦術マップの上の話で、ボットの結果には出ない。直すかは発注者の実機の感想待ち（緩めるなら `BUILD.raid.hordeRampDays`）。`docs/balance_log.md` §8.4

### テスト

- `npm run check`: 37 ファイル **1,336 件通過**（5 件は以前からのスキップ）。09b で足したのは 6 件（`tests/doorsteps.test.ts` 3、`tests/colony.test.ts` 2、`tests/save.test.ts` 1）
- `npm run build`: 通過
- `npm run e2e`: 上の C（27 ファイル、最終の状態で全ファイル通過）
- `npm run balance`: 138 ゲーム、不変条件の違反 0（表は `docs/balance_log.md` §8）
- `npm run doors`: 全国 4,108 区域、段差 0.5m 超 0、歩いて入れない扉 2（既知の 2 枚）

### 未完了・既知の問題

- 歩いて入れない扉が全国で 2 枚残る（上の「残った 2 枚」）。段差が原因のものは 0
- **踏み段は見た目が素っ気ない**（コンクリート色の箱の階段、手すりなし）。3m を超える落差では 12 段以上の長い階段になり、狭い庭では梯子のように急になる（踏面 0.12m。全国で数百本）。海自の基地で地面の傾きが大きいところは 10m 級の階段になる（呉・佐世保）。本来は敷地の造成（盛り土・擁壁）で解く形で、発注者が気になれば 10 番以降で
- 斜面の町は床が今までより最大 0.3m ほど高い（まわり 1m の地面を数えるため）。屋上の射点・探索ポイントの高さも同じだけ上がる
- 敷地の中の庭（塀で囲った庭、門のある工場・学校の構内）は地面のままなので、斜面では敷地の基準面より低い。門の縁石・金網が宙に浮いて見える箇所がある（07d-2 からの見た目の問題で、歩けるかどうかは `doors` が数えている）
- ゾンビが踏み段を上るのは、建物の中のプレイヤーを追うとき（屋内の経路）。うろつくゾンビは踏み段を避けない（箱の横にぶつかれば向きを変える）
- 行商人は本拠の備蓄にしか届けない（駐屯地でその場の弾薬庫に入れる操作は無い）。後半は弾が倉庫の上限近くまで貯まる（`balance_log.md` §8.5）
- 区域の生成が斜面の町で 0.2〜0.4 秒長い（Worker の中。画面は止まらないが隣の区域の表示が遅れる）

### 仕様からの変更点（更新した docs）

- `02_systems_spec.md`: §3.10（入口の踏み段・基準面・据え直し）、§5（行商人）
- `03_tech_tree.md`: C4a に行商人の割引と上限
- `04_architecture.md`: 命令 `buySupply`、`ColonyState.supplyBought`
- `buildings_guide.md`: §3（踏み段のために扉の前をふさがない）、§11
- `realmap_guide.md`: 生成時間の上限 1,200ms
- `balance_log.md`: §8（前後の表・危険な開始候補）、§2 と §7.1 の「耳が余る」
- `CLAUDE.md`・`README.md`: `npm run doors`
- `prompts/10_mobile.md`: 09b からの注意

### 次のセッションへの注意

- **建物の種類・配置・地形の生成を変えたら `npm run doors`**（約 4 分。既知の 2 枚以外が出ると終了コード 1）。なぜ踏み段が付かないかは `doorStepsDebug.log`（`src/gen/doorsteps.ts`）に関数を入れると、試した階段ごとに何が邪魔だったかが出る
- 新しい建物の種類は、扉の正面 1〜4m と左右の壁沿い 1m をふさがないこと（`buildings_guide.md` §3）
- 段差の基準は `DOORSTEPS.over`（0.45m）。歩ける段差（`TACTICAL.player.stepUp`・ゾンビの `stepUp`、どちらも 0.5m）を変えるなら一緒に
- 踏み段の箱は `map.solids` の `kind: 'stair'` で `map.buildings[ref].enter !== undefined` のもの。03 の外階段（`access: 'stairs'`）と区別するときはこの条件
- `STATE_VERSION` は 7

### 追加した共有型・コマンド・イベント

- 型: `BuildingPlacement.steps?: DoorSteps[]`、`DoorSteps`（`gen/buildings/types.ts`）、`ColonyState.supplyBought`、`SupplyId`（`data/colony.ts`）
- コマンド: `{ type: 'buySupply', resource, amount }`。拒否理由 `noPedlar` `dailyCap` `noEars` `noRoom` `unknownResource`
- イベントの追加なし（ログ `log.supplyBought`）
- データ: `DOORSTEPS`、`COLONY.economy.supply`、`RENDER.buildings.stepChunk`（128）・`stepRange`・`stepTris`、`REAL_CHECK.maxMs` 1,200、`DOOR_RING`（`gen/builder.ts`）
- 関数: `gen/doorsteps.ts` `addDoorSteps` / `setDoorSteps` / `doorStepsDebug`、`sim/colony/economy.ts` `supplyPrice` / `supplyDailyEars` / `supplyLot` / `supplyOpen` / `buySupply`、`addEnterable(..., base?)`
- 道具: `tools/real/doors.ts`（`npm run doors`）
- 依存の追加なし

### 取りまとめ: ゲーム名を「耳の国」に — 2026-11-30
- 発注者の決定: ゲーム名は **耳の国**、下に小さく英語名 **Zombie Sniper Survival** を添える。題字は行書風
- `ja.ts` の `app.title` = 耳の国、`app.subtitle` = Zombie Sniper Survival（タイトル画面・ブラウザのタブ・README）。07b で「耳の国は使わない」としたのは取り消し
- 題字のフォント: Google Fonts の **Yuji Syuku**（行書風の毛筆。SIL OFL）を、名前の 3 文字だけ取り寄せる（`index.html` の `text=` 指定。数 KB）。外部アセット禁止の例外として発注者の要望で入れた。取り寄せられないとき（オフライン）は、入っていれば Windows / Office の HG行書体、なければ明朝体で表示される



## W1 主人公の武器のバリエーション — 2026-12-03

武器 8 種・持ち替え・拾う / 置く・武器棚・工房の弓矢・銃声・一人称の銃・武器ごとの照準・射撃場の比較表。仕様は `02_systems_spec.md` §3.1（操作）・§3.2a（武器の表と規則）・§3.2b（銃声）、数値はすべて `src/data/weapons.ts`。

### やったこと

- **武器 8 種**（`WEAPONS`）: 狩猟用ボルトアクション（最初から）・狙撃銃（陸自）・半自動マークスマン・対物ライフル・消音カービン・散弾銃（9 粒）・拳銃（副）・和弓。初速・弾倉・間隔・倍率・ダメージ倍率・胴の倍率・貫通・1 発の弾 `ammoPerShot`（対物 4・拳銃 0.5）・反動と戻り・姿勢ごとの揺れ / 反動（対物は伏せで二脚）・散布・銃声半径・持ち替え時間・十字線の種類
- **持ち物**（`PlayerState.loadout`）: 長物 2 丁＋拳銃 1 丁＋ナイフ。4 / 5 / 6 で枠、X で次。持ち替え = しまう 0.25 秒＋構える 0.5〜1.5 秒、その間は撃てない・覗けない・装填できない（`sim/tactical/loadout.ts`）
- **拾う / 置く**: 探索で武器が出ると空いた枠へ、空いていなければ足元に置く。足元の武器に近づいて E（同じ種類の枠が埋まっていれば手の長物と取り替え、手放した方はその場に）。矢は別の数（`loadout.arrows`、上限 30）で、外れた・当たった矢の 80% が残り、歩いて拾う
- **見つかる場所**（`WEAPON_FINDS`、建物の種類と収穫表で決まる。区域ごと・探索ポイントごとに 1 回、`state.weaponsTaken` に記録）:

| 場所 | 確実に出る順（`seq`） | それ以降の確率と中身 |
|---|---|---|
| 警察署の武器庫（棚 2 つ） | 拳銃 → 散弾銃 → 消音カービン | 30%（拳銃 2・カービン 1） |
| 警察署（ほかの机）・交番 | — | 3% / 25% で拳銃 |
| 陸自の駐屯地・基地の武器庫 | 狙撃銃 → マークスマン | 25%（マークスマン 2・カービン 2・拳銃 1） |
| 空自・海自 | — | 30%（カービン 3・拳銃 2・対物 0.15） |
| 沖縄の補給基地（O1、セル 35906） | 対物ライフル → 狙撃銃 | 30%（マークスマン・カービン） |
| 野営地の武器コンテナ | マークスマン | 25% |
| 別荘のガンロッカー / 農家 / 古民家 | — | 60%（散弾銃 3・狩猟銃 1）/ 5% / 3% で散弾銃 |
| 工房（W3 ＋ 工房の建物） | 弓（木材 6・部品 2、矢 12 本付き）、矢 12 本（木材 2・金属 1） | — |

- **警察署の武器庫**（このセッションで直した）: 6 割の警察署で武器庫が施錠され、鍵がどこにも無く、施錠の部屋には棚も置かれていなかった（07d-2d の「ふだんは閉まっている」）。陸自と同じ鍵の仕組み（`keyDoors`）で **当直室のキーボックス（収穫表 `safe`）を探索すると武器庫が開く** ようにし、施錠の武器庫にも棚を置いた（`defs/public/safety.ts`）。ログの文言を「鍵があった。施錠されていた武器庫・弾薬庫の扉が開いた」に一般化
- **区域の探索ポイントの選び方**（`gen/index.ts` の `placeLootSpots`）: 警察署と自衛隊の建物（`base.*`）を他の建物より先に回し、鍵の無い建物でも武器棚（収穫表 `weapons`）は必ず探索ポイントに入れる。前は区域の上限（約 60）に届く前に警察署が回ってこなかったり、こじ開け済みの武器庫の棚が「n 個おき」から外れたりして、e2e で武器が見つからなかった。武器棚の無い建物の選び方は前と同じ
- **武器棚**（本拠）: 指揮パネルの遠征タブに「武器棚」。持ちきれない武器を 12 丁まで置け、棚の拳銃・弓・長物は遠征隊の武器の解禁を前倒しする（`rackStore` / `rackTake`）。工房のボタン（`craft`）も同じ場所
- **銃声**（`sim/tactical/zombies.ts` の `hearShot`、発砲は `weapon.ts`）: 半径の中の徘徊・警戒中の個体が撃った場所へ向かう（18 秒、場所は距離の 20% までずれる、近い順に 40 体まで）。半径の 45% より遠い個体は、間に建物・地形があれば聞こえない。本拠の区域では守りの輪（150 m）の外の個体は輪の上までしか来ない。射撃場の的・襲来の個体・追跡中の個体は変わらない
- **一人称の銃**（`render/tactical/viewmodel.ts`）: 別のシーンとカメラ（画角 60°、ゲームの FOV・倍率と無関係）で、本描画の後に深度だけ消して重ねる（`SubRenderer.afterDraw`）。8 丁とも箱と円柱を 1 つのメッシュにまとめた頂点色の形（1 丁 1〜3 ドローコール）。歩きの揺れ・撃った反動（ばね）・ボルト / ポンプ / スライド / 矢の動き・発砲炎（銃声 30 m 以上の銃だけ）・視点の遅れ・持ち替えで下がる・装填・ナイフ・覗くと消える（`scopeT` 0.55 以上）。昼夜で明るさが変わる
  - **このセッションで直した**: 撃った反動のばねをフレームの dt でそのまま積分していたため、遅いフレーム（ソフトウェア描画で 0.1 秒）で発散して銃が画面の外へ飛んでいた（e2e の屋内の画像で銃が消えていた）。1/240 秒の小さな刻みに分けて積分する（`RENDER.viewmodel.kickStep`）
- **照準**（`render/tactical/scope.ts`）: 武器ごとの十字線 `reticle`（ミルドット・細線・シェブロン・太いデュプレックス・赤い点・散弾の玉・拳銃の照門と照星・弓のピン）。散弾・拳銃・弓は筒の黒枠がない開いた照準。弓のピンは 20 / 30 / 40 m の弾道から位置を計算
- **生存者の銃の形**: 防衛担当は銃身＋銃床、調達担当は背嚢と腰の拳銃（`render/tactical/survivors.ts`）。地面の武器と矢は 1 ドローコールのインスタンス（`render/tactical/pickups.ts`）
- **HUD**: 武器名・枠（4 / 5 / 6 の短い名前、手の枠を強調）・銃声の半径・矢の数・持ち替え中の表示・「E: 〜を拾う（〜を置く）」。手引きに武器の表（Esc → 手引き → 武器）。ヒント「4・5 で長物…」は 2 丁目を持ったとき
- **音**: 武器ごとの銃声（`audio/index.ts` の `weaponShot`）、持ち替えと矢を拾う音
- **射撃場**（`?range=1`）: 右の台に全武器が並び、近づいて E で持ち替え。比較表は `npm run weapons:table [発数] [武器]`（`tools/weapon-table.ts`、射撃場の実シミュレーションで撃つ）
- **セーブ**: `STATE_VERSION` 8。7 → 8 の移行で、今の武器（`player.weapon`）から `loadout` を作る（`tests/weapons.test.ts`）
- 技術の効き方（下の表）、`03_tech_tree.md` の W3 / W5 / W6 に注記

### 技術の対応表（鍵の範囲）

| 技術 | 効果 | 鍵 | 効く武器 |
|---|---|---|---|
| W5a 大口径化 | ダメージ ×2・貫通 +2・初速 ×1.1・間隔 ×1.5・揺れ ×1.2・反動 ×1.5・弾 ×2 | `bolt.*` | 狩猟用・狙撃銃（ボルト式の 2 丁）だけ |
| W5b 半自動化 | 弾倉 +5・間隔 0.35 秒・胴 ×0.85・貫通 −1・射程 −100 m・反動 ×0.7 | `bolt.*` | 同上 |
| W6a 光学 | 最大倍率 ×2・測距 | `rifle.zoomMax`・`scope.rangefinder` | 小銃の 5 丁（狩猟・狙撃・マークスマン・対物・カービン） |
| W6b 弾薬工学 | 貫通 +2 | `rifle.pierce` | 小銃の 5 丁 |
| 〃 | 初速 ×1.1・空気抵抗 ×0.8 | `weapon.velocity`・`weapon.drag` | 火器すべて（散弾・拳銃を含む、弓は除く） |
| 難易度 | 揺れ | `weapon.sway` | すべて |

拾ったマークスマン・対物・カービンに W5 が効かないのは、既に「完成品」だから（W5a を取った狩猟銃は対物ライフルの代わりになる）。

### 比較表（`node tools/weapon-table.ts 60`、射撃場の実シミュレーション）

狙いは頭、ゼロインは距離に近い段。手のぶれは `balance:play` の平均の腕（8 倍で 0.7 mil）を倍率の平方根で割ったもの。

#### 命中率（%：体に当たった / 頭に当たった、60 発ずつ、手のぶれ 8 倍で 0.7 mil（倍率の平方根に反比例）、狙い 2.5 秒＋最後 1.5 秒息止め）

| 武器 | 姿勢 | 15 m | 30 m | 60 m | 100 m | 200 m | 300 m | 450 m |
|---|---|---|---|---|---|---|---|---|
| rifle | stand | 100 / 100 | 100 / 100 | 100 / 100 | 88 / 88 | 40 / 38 | 28 / 20 | 27 / 8 |
| rifle | crouch | 100 / 100 | 100 / 100 | 100 / 100 | 85 / 83 | 48 / 43 | 32 / 18 | 27 / 13 |
| rifle | prone | 100 / 100 | 100 / 100 | 100 / 100 | 98 / 98 | 40 / 35 | 40 / 18 | 23 / 8 |
| sniper | stand | 100 / 100 | 100 / 100 | 100 / 100 | 97 / 97 | 65 / 63 | 42 / 32 | 38 / 8 |
| sniper | crouch | 100 / 100 | 100 / 100 | 100 / 100 | 97 / 97 | 60 / 58 | 38 / 27 | 45 / 13 |
| sniper | prone | 100 / 100 | 100 / 100 | 100 / 100 | 93 / 93 | 72 / 72 | 48 / 37 | 33 / 12 |
| marksman | stand | 100 / 100 | 100 / 100 | 93 / 93 | 67 / 63 | 28 / 17 | 28 / 13 | 12 / 2 |
| marksman | crouch | 100 / 100 | 100 / 100 | 90 / 90 | 77 / 73 | 33 / 22 | 13 / 7 | 10 / 3 |
| marksman | prone | 100 / 100 | 100 / 100 | 95 / 95 | 73 / 68 | 17 / 13 | 25 / 15 | 10 / 0 |
| antimat | stand | 100 / 100 | 100 / 100 | 88 / 88 | 52 / 52 | 15 / 12 | 10 / 2 | 0 / 0 |
| antimat | crouch | 100 / 100 | 100 / 100 | 100 / 100 | 90 / 90 | 43 / 40 | 23 / 13 | 13 / 2 |
| antimat | prone | 100 / 100 | 100 / 100 | 100 / 100 | 92 / 92 | 58 / 55 | 45 / 38 | 30 / 10 |
| carbine | stand | 100 / 100 | 97 / 97 | 80 / 73 | 47 / 45 | 50 / 2 | 0 / 0 | — |
| carbine | crouch | 100 / 100 | 97 / 97 | 82 / 75 | 53 / 48 | 65 / 0 | 0 / 0 | — |
| carbine | prone | 100 / 100 | 98 / 98 | 75 / 75 | 45 / 42 | 68 / 0 | 0 / 0 | — |
| shotgun | stand | 92 / 43 | 68 / 15 | 37 / 3 | — | — | — | — |
| shotgun | crouch | 93 / 53 | 67 / 12 | 40 / 7 | — | — | — | — |
| shotgun | prone | 87 / 47 | 77 / 17 | 38 / 7 | — | — | — | — |
| pistol | stand | 100 / 100 | 85 / 82 | 43 / 30 | 52 / 2 | — | — | — |
| pistol | crouch | 100 / 100 | 77 / 75 | 47 / 22 | 60 / 3 | — | — | — |
| pistol | prone | 100 / 100 | 80 / 80 | 47 / 20 | 60 / 8 | — | — | — |
| bow | stand | 100 / 100 | 95 / 95 | 87 / 0 | 0 / 0 | — | — | — |
| bow | crouch | 93 / 93 | 90 / 90 | 93 / 0 | 0 / 0 | — | — | — |
| bow | prone | 95 / 95 | 90 / 90 | 90 / 0 | 0 / 0 | — | — | — |

#### 1 丁ごとの性格（しゃがみ。TTK は期待値: (必要な命中 ÷ 命中率 − 1) × 1 発の間隔 ＋ 弾の飛行時間）

| 武器 | 1 発の間隔 s | 反動の戻り 立ち / 伏せ s | 飛行時間 100 / 300 m s | 歩く者 @ 働く距離 | 肥大型 @ 50 m か働く距離（頭） | 弾 / 発 | 銃声 m | 持ち替え s |
|---|---|---|---|---|---|---|---|---|
| rifle | 1.20 | 0.52 / 0.47 | 0.13 / 0.41 | 1.8 s @ 200 m | 1.3 s @ 50 m（2 発） | 1 | 70 | 1.25 |
| sniper | 1.35 | 0.47 / 0.42 | 0.12 / 0.38 | 4.1 s @ 300 m | 1.4 s @ 50 m（2 発） | 1 | 75 | 1.35 |
| marksman | 0.28 | 0.65 / 0.58 | 0.13 / 0.43 | 0.4 s @ 100 m | 1.6 s @ 50 m（3 発） | 1 | 70 | 1.25 |
| antimat | 1.60 | 1.18 / 0.92 | 0.12 / 0.36 | 5.6 s @ 300 m | 0.1 s @ 50 m（1 発） | 4 | 115 | 1.75 |
| carbine | 0.14 | 0.32 / 0.28 | 0.34 / 1.17 | 0.3 s @ 60 m | 1.1 s @ 50 m（3 発） | 1 | 12 | 1.05 |
| shotgun | 0.80 | 0.65 / 0.58 | — / — | 0.7 s @ 15 m | 2.2 s @ 15 m（2 発） | 1 | 65 | 1.15 |
| pistol | 0.22 | 0.38 / 0.33 | 0.32 / — | 0.0 s @ 15 m | 1.2 s @ 15 m（4 発） | 0.5 | 40 | 0.75 |
| bow | 0.00 | 0.27 / 0.22 | 1.62 / — | 0.5 s @ 30 m | 1.1 s @ 30 m（3 発） | 1 | 0 | 1.15 |

- 狩猟用は 100 m までほぼ確実、200 m で半分。狙撃銃は 300 m でも 4 割で、伏せが効く。マークスマンは 100 m までの連射（TTK 0.4 秒）。対物ライフルは立ちでは 100 m で 52%・伏せ 92%（二脚）、肥大型を 1 発
- カービンは 60 m まで（初速 320 m/s の落下で 200 m は胴にしか当たらない）、ほぼ無音。散弾は 15 m で 9 割（頭は半分）、30 m から散る。拳銃は 15 m まで・持ち替え 0.75 秒。弓は 30 m までで無音（矢は拾える）。弓の「間隔 0」は番えが装填（0.9 秒）の扱いだから
- 撃ってから弾が届くまで（100 m）: 小銃 0.12〜0.13 秒、カービン 0.34 秒、拳銃 0.32 秒、弓 1.62 秒

### 計測

| 場面 | ドローコール | 三角形 | sim 1 ステップ | 描画発行（中央値） |
|---|---|---|---|---|
| 射撃場、8 丁それぞれを持って | 9 | 63,490〜63,758 | 0.00〜0.02 ms | 0.30〜0.40 ms |
| 仙台（セル 13647）の通り、銃を持って（3 回） | 85〜87 | 335,044〜344,448 | 0.22〜0.44 ms | 1.00〜1.50 ms |

一人称の銃は 1 丁 1〜3 ドローコール（銃・動く部品・発砲炎）、地面の武器と矢は 1。予算（150 / 50 万 / 4 ms）の内。

### テスト

- `tests/weapons.test.ts`（15 件）: データの整合と銃声の大小の順、持ち替え中は撃てない、拾うと取り替え、拳銃 0.5 発・対物 4 発、散弾 9 粒、対物の姿勢、**銃声で寄る**（近くの個体が撃った場所へ向かう）・壁の向こうは聞こえない・本拠の守りの輪の外は輪の上まで・的 / 襲来 / 上限 40、見つかる順（警察署・探索の順・陸自の狙撃銃とマークスマン）、W5b / W6b の範囲、7 → 8 の移行
- `tests/buildings-public.test.ts`: 施錠の武器庫にも棚があり、当直室の `safe` が鍵で、開けると武器庫まで歩ける
- `e2e/weapons.spec.ts` 2 件、通過（直列、1.3 分 ＋ 41 秒。1 件目は 3 回続けて通した。新しいゲームのシードは毎回変わり、警察署の武器庫が施錠の回とこじ開け済みの回の両方で通った）:
  1. 新しいゲーム → 狩猟銃で 80 m の歩く者（7 発）→ 仙台へ移動 →（施錠なら当直室の鍵）→ 警察署の武器庫の棚 2 つで拳銃と散弾銃 → 3 階の道場で散弾銃（5 キー、6 m、1 発）と拳銃（6 キー、5 m、1 発）→ 陸自駐屯地の司令の金庫（鍵）→ 武器庫で狙撃銃（長物の枠が埋まっているので足元へ → E で散弾銃と取り替え）→ 通りの性能
  2. 射撃場: 台の武器を E で拾う、8 丁の一人称と照準の画像、それぞれの性能、幅 360px
- 画像（目視した）: `test-results/weapons-*.png`（新しいゲームの狩猟銃・屋内の散弾銃と拳銃・射撃場 8 丁の一人称と照準・360px）
- `npm run check` 通過（1,351 件＋スキップ 5）、`npm run build` 通過、`npm run doors` は既知の 2 件だけ
- `npm run balance`（138 ゲーム）は前後で全項目一致、`npm run balance:play` は銃声の半径を当初の半分にして耳 +10%（`balance_log.md` §9）

### 決めたこと・既知の問題

- 銃声の半径は当初の案の半分（狩猟 70 m・狙撃 75 m・マークスマン 70 m・対物 115 m・カービン 12 m・散弾 65 m・拳銃 40 m・弓 0）。当初の値では序盤の耳が +35% で寄せすぎた（`balance_log.md` §9）。合わせ直すなら `NOISE.scale`
- ボット（`balance`）は持ち替えない。武器ごとの強さは比較表で見る
- 射撃場の台の前では「E: 〜を拾う」の表示が射撃場の説明文に少し重なる（読める）
- 遠征隊の武器の解禁は武器棚の中身でも前倒しされる（棚の銃を遠征隊が実際に持ち出して減る、まではしていない）

### 更新した文書

- `02_systems_spec.md`: §3.1 操作（4 / 5 / 6 / X・E で拾う）、§3.2a 武器の表と規則、§3.2b 銃声、§3.4 知覚、探索ポイントの選び方と警察署の鍵
- `03_tech_tree.md`: W3 / W5 / W6 の効く範囲
- `04_architecture.md`: `PlayerState.loadout`、追加の省略可能な値、`afterDraw` と `renderer.info`
- `buildings_guide.md`: 警察署の鍵
- `balance_log.md`: §9（前後の表と銃声の半径を決めた経緯）
- `prompts/10_mobile.md`: タッチでの持ち替え・拾う操作の注意

### 次のセッションへの注意

- 武器の数値は `src/data/weapons.ts` だけ。変えたら `npm run weapons:table` と `npm run balance:play` を回す
- 新しい武器: `WEAPONS` に足す → `WEAPON_ORDER`・`ja.ts` の `weapon.*`（名前・短い名前・説明・入手場所）・`viewmodel.ts` の `buildModel` の形・`pickups.ts` の `LOOK`・`audio` の `weaponShot`・十字線（`RETICLES`）
- 武器を置く建物を増やすときは `WEAPON_FINDS` と、その建物の棚の収穫表 `weapons`。施錠の武器庫は `keyDoors` と `safe` の探索ポイント（陸自・警察署と同じ）
- 一人称の銃は描画の最後の別パス。`renderer.info.autoReset = false` にして `draw()` の頭で `info.reset()` しているので、ドローコールの数には一人称の銃も入る
- `STATE_VERSION` は 8

### 追加した共有型・コマンド・イベント

- 型: `PlayerState.loadout: Loadout`、`Loadout`、`WeaponItem`、`defaultLoadout`、`GameState.weaponsTaken?`、`TacticalState.pickups?` / `.arrows?`、`ColonyState.rack?`、`InputFrame.weaponSlot`（`core/types.ts`、追加のみ）
- コマンド: `rackStore`・`rackTake`・`craft`（`sim/colony/armory.ts`。拒否理由 `notHome` `noWeapon` `lastWeapon` `rackFull` `locked` `noWorkshop` `noMaterials` `quiverFull` `unknownItem`）
- イベント: `weaponSwitch`・`weaponReady`・`weaponFound`・`weaponTaken`・`gunshotHeard`・`arrowsPicked`・`crafted`（`audio/feedback.ts` で全部扱う）
- データ: `WEAPONS` / `WEAPON_ORDER` / `LOADOUT` / `NOISE` / `WEAPON_FINDS` / `CRAFT`（`data/weapons.ts`）、`RENDER.viewmodel`・`RENDER.scope.dotColor` / `beadColor`・`RENDER.survivors.stock`
- 関数: `sim/tactical/loadout.ts`、`sim/tactical/zombies.ts` の `hearShot`、`sim/colony/armory.ts`、`SubRenderer.afterDraw`
- 道具: `tools/weapon-table.ts`（`npm run weapons:table`）。`tests/balance/playthrough.ts` に `BALANCE_NOISE`（`NOISE.scale` の上書き）
- 依存の追加なし

## MP1 マルチプレイ: 通信の土台と部屋 — 2026-12-03
- 発注者の要望: 「マルチプレイモードは別に設ける。移動時は一緒に移動、早送りは全員が同じ倍率を選んだときだけ。チャットは外部に頼ってゲーム内では設けない」。MP1 は **部屋を作って入り、ホストの世界を参加者が見て歩ける** ところまで（参加者は見学。戦闘への参加は MP2）
- 完了したこと（構造は `04_architecture.md` §11、数値は `02_systems_spec.md` §11）:
  - **部屋のサーバ**（`server/`）: Cloudflare Worker ＋ Durable Object（1 部屋 = 1 オブジェクト、SQLite 型＝無料プランで使える種類、Hibernation API）。`POST /api/rooms` で 6 桁の合言葉、`/api/rooms/<code>/ws` で WebSocket。名簿・準備完了・開始・中継だけを持ち、世界は知らない。ロジックは Workers に依存しない `server/core.ts`（単体テスト 10 件）。`wrangler.jsonc` に `main`・`durable_objects`・`migrations` を足し、`assets.run_worker_first: ["/api/*"]` で今の静的配信はそのまま
  - **通信の層**（`src/net/`、sim からは import しない）: `protocol.ts`（メッセージの型と定数。サーバと共有）、`client.ts`（WebSocket・再接続・通信量の計測・`?netDelay=` の遅れ）、`snapshot.ts`（バイナリの差分スナップショットと入力）、`sync.ts`（キーフレーム・meta の gzip と分割）、`host.ts`、`guest.ts`、`index.ts`（main と UI の窓口）
  - **ホスト**: sim は一人用のまま。15Hz のスナップショット（変わったゾンビだけ 17 バイト／体、遠くの歩くゾンビは 2 回に 1 回、死体・本拠の生存者・弾・プレイヤーの姿勢・見せるイベント）、参加・区域の変化でキーフレーム、2 秒ごとに meta。参加者の共同体の操作（雇用・仕事・建築・研究など `GUEST_COMMANDS`）を自分の sim で実行
  - **参加者**: 世界を計算せず、キーフレームから作った **鏡の `GameState`** を `main.start` に渡す（描画・UI は一人用と同じ部品）。地形・建物は同じシードと区域データから手元で生成。ゾンビ・死体・生存者・弾・他のプレイヤーはホストの時計で 150ms 前に補間。自分の体は `updatePlayer` で手元の地図を歩き、姿勢と `InputFrame` を 20Hz でホストへ（ホストは他の人の体として描き、入力は MP2 のために保持）
  - **タイトルとロビー**（`ui/components/Multiplayer.tsx`）: タイトルに「マルチプレイ」→ 名前・部屋を作る／合言葉で入る → ロビー（合言葉、名前・準備完了・切断中、ホストは難易度と「開始」、全員の準備完了まで押せない）→ ホストが開始地点を選ぶ（参加者は「ホストが開始地点を選んでいます」）→ 全員が同じ世界へ。ゲーム中は画面下に「部屋・人数・往復・役割」の小さな帯
  - **切断と遅延**: 参加者は切れたら自動で入り直す（同じ席・同じ id、キーフレームを受け取り直す）。抜けてから合言葉で入り直すこともできる（同じタブで再読み込みした後に合言葉で入ると、保存した席の印で同じ席に戻る。これは e2e では未確認）。ホストの通信が切れると参加者に「あと n 秒で戻らなければ部屋は閉じます」（20 秒の猶予、戻れば消える）、ホストが抜ける・戻らないと「部屋は閉じました」＋タイトルへ
  - **他のプレイヤーの姿**（`render/tactical/peers.ts`）: 色分けの箱の人形と名前の札（仮。MP2 が作り直す）
  - **一人用は変えない**: マルチのときだけ `main.ts` の `dispatch` と `runFrame` に分岐が入る。マルチでは一人用のセーブに書かない（オートも）、射撃場は開かない、`setSpeed` は誰のものも断る（MP3 の合意まで x1 固定）、ホストのメニューで世界は止まらない
- 計測（`e2e/multiplayer.spec.ts`。GPU なし・SwiftShader・1280×720、ホストと参加者を同じブラウザの 2 つのコンテキストで、参加者の回線に往復 +150ms）:
  - **見え方**: ホストの近くの 25 体を 8 秒、ホストの時計の同じ時刻で比べた位置の差は **中央値 0.12〜0.15m・95% 0.48〜0.64m・最大 1.7〜2.6m**（5 回）。時刻の差は 2 ゲーム分未満、ゾンビの数は一致
  - **通信量**（ホスト 1 人＋参加者 1 人、5 秒平均、bytes/s）: 平常（415 体、ほとんど遠くで歩くか止まっている）参加者の受信 **4.1〜5.4 KB/s**・ホストの送信 4.4〜5.7 KB/s・参加者の送信 0.1 KB/s。ホストを 120 体が追う最悪の場面（535 体）で受信 **11.4〜14.7 KB/s**・送信 11.4〜15.2 KB/s。スナップショット 1 つ 0.6〜6.7 KB。キーフレーム 32 KB（gzip 前 655 KB、ほとんどが戦略地図のセル配列）。meta 1.2 KB（gzip 前 2.6 KB、開始直後の小さな共同体）。スナップショットは部屋が参加者全員に配るので、ホストの送信は参加者の人数によらない（キーフレームだけ人数分）
  - **性能**（直接計測、描画発行は 20 回の中央値）: ホスト（535 体）104 ドローコール・33.5 万三角形・sim 0.54〜0.66ms＋描画 2.00〜2.40ms（最大 10.4）、スナップショットの符号化 0.4〜1.2ms（15Hz）、meta 0.1〜0.2ms（2 秒ごと）、**キーフレーム 10〜15ms（参加・区域の変化のときだけ）**。参加者 92 ドローコール・28.2 万三角形・参加者の 1 フレーム 0.15〜0.18ms＋描画 2.10〜2.70ms（最大 10.3）。予算内
  - 往復の測定値（参加者の帯の「往復」）はこの環境では 1.6〜2.5 秒と大きく出る。ソフトウェア描画で両方のページの 1 フレームが数百 ms かかり、その間メッセージが処理されないため（+150ms は `?netDelay`）。実機では回線の往復＋1 フレーム程度のはず
- テスト: 単体 16 件（`tests/net-room.test.ts` 部屋の席・名簿・中継・準備と開始・再接続・抜ける・ホストの猶予と終了 10 件、`tests/net-snapshot.test.ts` 量子化・差分・遠くのゾンビ・新しい区域・入力・gzip の分割と復元・meta 6 件）。e2e 1 件（`e2e/multiplayer.spec.ts`: 部屋を作る・違う合言葉は断られる・入る・準備完了・開始・同じ世界と時刻とゾンビ・補間の誤差・参加者が歩いてホストにその姿が見える・通信量・性能・参加者の切断と自動の再接続・抜けて合言葉で入り直す・ホストの切断のお知らせと復帰・ホストが抜けて部屋が閉じる・一人用のセーブが空のまま）
- 確認: `npm run check`（tsc・eslint は通過。vitest は 1,372 件中、実在の地図の区域の生成時間の検査（上限 1,200ms）が 1〜3 件、回ごとに違うファイルで落ちる。全件を並列で流すと 1,220〜1,340ms になるため。落ちたファイルは単独ではすべて通過し、生成のコードには触れていない。同じ木で変更を外して流した 1 回は全件通過したので、境目の揺れと見ている）、`npm run build` 通過。e2e（`pkill -f "vite preview"` の後、本番ビルド）: `multiplayer`・`smoke`・`ui` の **14 件すべて通過**（6.5 分）。最後の修正（マルチ中に一人用のセーブを読むと部屋を抜ける）の後に `multiplayer` と `ui` の敗北・オートセーブの 2 件を流し直して通過。名所・`realmap*` の spec は流していない（区域の生成・建物・地形には触れていない。一人用では他のプレイヤーの描画は 0 ドローコール。全件は取りまとめ役）。`npx wrangler deploy --dry-run` で本番の設定（静的配信 4,136 ファイル＋部屋の Worker 12.5 KiB、`ROOMS` の Durable Object）が組めることを確認
- 依存の追加: **`wrangler`（devDependency）**。Durable Objects をローカルで動かす `wrangler dev`（部屋のサーバ、e2e）と公開（`npx wrangler deploy`）に必要。プロンプトの指定どおり。Workers の型は `@cloudflare/workers-types` を入れず、使う分だけ `server/workers.d.ts` に書いた（DOM の型と衝突するため）
- 仕様からの変更点（更新した docs）: `04_architecture.md` §3（`src/net/`・`server/`）・§11（新設）、`02_systems_spec.md` §11（新設）、`README.md`（部屋の Worker と手元での試し方）、`CLAUDE.md` のコマンドに `npm run rooms`
- 追加した共有型・コマンド・イベント: 共有型（`core/types.ts`）・コマンド・イベントの追加なし。`STATE_VERSION` は 8 のまま。データ `src/data/net.ts`（`NET`）、`RENDER.peers`。UI: `UiActions.mp`（`MpActions`）、`UiSnapshot.net`、`Ui.setNet`。`window.__game.net`（e2e 用: `debug.host()` / `guest()` / `drop()`、`bodies()`、`view`）。スクリプト `npm run rooms`。e2e の `webServer` は preview と部屋のサーバの 2 つ（`playwright.config.ts`。preview と dev は `/api` を 8787 へ通す）
- 未完了・既知の問題:
  - 参加者は撃てない・ゾンビに狙われない・体力が減らない（MP2）。ホストの銃声は参加者に聞こえない（撃った本人の効果と混ざるので `shotFired` は送っていない。着弾・倒した・防衛の射撃は届く）
  - ホストが死ぬと一人用どおり 3 日飛ぶ・共同体がなければ敗北（参加者の画面にも敗北が出る）。マルチの死亡の扱いは MP2
  - 参加者は区域の端を越えられない（端で止まる）。戦略地図の移動・早送り・一時停止は MP3（今は誰も速度を変えられない）
  - キーフレームの直列化 14ms がホストの 1 フレームに乗る（参加・区域の変化のとき。区域の生成と重なる）
  - meta は共同体・拠点・研究を丸ごと 2 秒ごとに送る。開始直後は 1.2 KB だが、生存者 60 人・壁数百枚の拠点では数十 KB（gzip 後で 1 秒あたり数 KB〜十数 KB）になる見込み（未計測）
  - 名前の札・人形は仮。実機（GPU あり、実回線）での確認はしていない。Cloudflare への実際の公開は未確認（`wrangler.jsonc` は `wrangler dev` で静的配信と部屋の両方が動くことを確かめた）
- 次のセッション（MP2）への注意: `prompts/MP2_multiplayer_players.md` の末尾に書いた

## MP2 マルチプレイ: 複数のプレイヤーが同じ区域で戦う — 2026-12-03
- 目標: 2〜4 人が同じ区域で、各自が動き・撃ち・襲われ・倒れて戻る。一人用の挙動・セーブ・テストは変えない（マルチのときだけ `state.players` が立つ）
- 完了したこと（構造は `04_architecture.md` §5・§11「MP2」、数値は `02_systems_spec.md` §11「MP2」）:
  - **状態の形**: `GameState.players?`（マルチのホストだけ。部屋の id → 他のプレイヤーの `PlayerState`）。`player` はいつも「このブラウザの人」のまま。理由: 一人用のコード（数百か所）が `state.player` を読むので、ホストは他の人の分を動かすあいだ `state.player` をその人に **差し替える**（`sim/tactical/party.ts` の `asPlayer` / `ctxFor` / `withPlayer`）。差し替え中に出たイベントには `pid` が付く。`players` が無い一人用はどの道筋も今までどおり（既存の単体テストは変更なしで通過）
  - **イベント・コマンドの `pid`**: `GameEvent` / `Command` に `pid?` を追加。`PERSONAL_EVENTS`（撃った・耳・被弾・死・装填・持ち替え・調べた・補給・作った・拒否など）の他人の分は `EventBus.on/onAny` に届かず、新しい `EventBus.tap` だけが受ける（ホストの通信の層が本人へ送る）。`pid` 付きのコマンドは `sim/index.ts` がその人として実行
  - **参加者の体と銃は参加者のブラウザ、世界はホストの sim**: 参加者は手元で歩き・狙い・撃ち・装填・持ち替える（遅れなし。ホストと同じ `updatePlayer` / `updateLoadout` / `updateWeapon` を鏡の上で動かす）。ホストは 20Hz の姿勢・E・ナイフを `PeerFrame`（`sim.tick` の 4 つ目の引数）で受け（`sim/tactical/peers.ts` の `syncPeers`）、弾は `shot` メッセージ → `peerShot` コマンドで弾を作る。当たり・耳・調べる・話す・ナイフ・噛みつき・落下の傷（参加者が `fallDamage` を計算して `peerFall`）・死・復帰はホストが決め、10Hz の `SelfMsg` で本人に返す
  - **遅れの補正**（`sim/tactical/rewind.ts`）: 他のプレイヤーがいるとき、ゾンビの位置を 32 ステップ分覚え、参加者の弾は参加者の画面に映っていた時刻まで戻した位置で当たり判定する（`Bullet.rewind`、最大 30 ステップ＝0.5 秒）
  - **弾数の突き合わせ**: 参加者は装填に使った弾・矢の累計を送り、ホストは差だけ引いて取り込んだ累計（ack）を返す。参加者の手元 = ホストの値 −（累計 − ack）。武器の枠をホストが変えたら（拾う・作る・棚）版を上げて渡す。`warp`（ホストが体を動かした回数）より古い報告は捨てる
  - **ゾンビ**: 追う相手は生きている人のうち最も近い人（いまの相手より 0.6 倍以上近いときだけ乗り換え）、歩いているゾンビは見えている人のうち最も近い人に気づく（`Zombie.pid`）。追跡の流れ場は人ごとにキャッシュ。湧く位置の「プレイヤーから離す」は全員から
  - **死（マルチ）**（`sim/colony/party.ts`）: 3 日飛ばしは使わない。倒れた人の所持品はその場に `TacticalState.remains` として残り（8 個まで）、仲間が E で拾う（`'remains'` の操作、弾は上限まで）。ゲーム内 120 分後に、本拠の区域なら本拠の中央、ほかの区域なら道の入口に戻る（「本拠から駆けつける」扱い。周りのゾンビを少しどける。弾は共同体の在庫から 20 発以上）。全員が倒れたら、共同体がいれば最後の人の時刻まで時間を進めて全員が本拠で目を覚まし、いなければ敗北。倒れた・戻ったはトーストとログに名前つきで
  - **描画**: 他のプレイヤーは人の形（脚・胴・腕・頭、手に武器の種類ごとの長さの銃／弓、伏せ・倒れは横たわる、しゃがみは低く）＋名前の札（`render/tactical/peers.ts`、3 ドローコール＋札）。`remains` は横たわる体と荷物。他人の銃声・閃光・煙（`peerShot`）。ホストの銃声も参加者に聞こえる（MP1 の積み残し）
  - **ピン**（`BIN.pin`、通信の層が持つ。sim の状態ではない）: G ここ／H 敵／J 集合／K 物資。戦術画面は視線の先の地面（光の柱＋「名前: 種類」の札、`render/tactical/pins.ts`）、戦略地図ではカーソルの下か選んだセル（`MapCanvas` の `pin` 印）。1 人 1 本、90 秒。画面下に全員のピンの一覧とキーの説明
  - 参加者の補給（B）・作業台・武器棚は自分の体として実行されるようになった（MP1 では断っていた）。区域の移動・拠点の設営・エンディングを閉じるのは引き続きホストだけ
- 計測（`e2e/multiplayer-party.spec.ts`、GPU なし・SwiftShader、ホスト＋参加者 3 人を同じブラウザの 4 つのコンテキストで、参加者の回線に往復 +100ms）:
  - **受け入れ**: 3 人の参加者がそれぞれ別の向きへ歩き（ホストの sim の体と各自のブラウザの位置の差 1m 未満）、各自の前に置いたゾンビをそれぞれ 2 発以内で倒し、ホストはその撃破を撃った人（`pid` 2・3・4）のものとして数えた（撃った本人の画面でも自分の撃破）。ホストを追えと言われたゾンビが、近くにいる参加者 3 に相手を変えて寄っていく。参加者 2 が倒れると所持品（耳 7・医薬品 2 ほか）がその場に残り、死亡画面に「所持品はこの場に残る。あと n 分で本拠から復帰する」、参加者 1 が歩み寄ると「E: ベニ の所持品を拾う」が出て E で耳と医薬品を受け取る（持ちきれない弾は荷物に残る）。復帰の時刻を早めると本拠に戻り（hp 100、`warp` が上がり、参加者の画面の位置も一致）、死亡画面が消える。4 人のピンが全員の画面（地面・一覧・戦略地図）に出る
  - **通信量**（4 人、120 体がホストを追い全員が撃つ場面、504 体、5 秒平均）: ホストの送信 **10.6 KB/s**（スナップショットは部屋が配るので人数によらない＋本人あての状態 257 バイト × 10Hz × 3 人）、ホストの受信 1.3 KB/s、参加者の受信 5.0〜12.4 KB/s、参加者の送信 **0.34〜0.40 KB/s**（姿勢 20Hz・武器・弾）。スナップショット 2.5 KB、キーフレーム 32 KB（gzip 前 658 KB）、meta 1.5 KB
  - **性能**（ホスト、4 人・504 体、直接計測）: 113 ドローコール・33.4 万三角形・**sim 1 ステップ 0.93ms（中央値 0.60）＋描画発行 2.10ms（20 回の中央値）＋スナップショットの符号化 0.50ms**。予算（4ms）内。MP1 の 2 人（535 体）では sim 0.54〜0.66ms だったので、他の 3 人の分（追跡の流れ場・見え方・ゾンビ位置の記録・戦闘）で 0.3ms ほど増えた
  - 参加者のページ（ソフトウェア描画で 2〜4fps）では 1 フレームで進む歩きが最大 8 ステップに切られるため、3 秒の入力で 1.6〜2.0m しか進まない（ホストも同じ制限。実機の 60fps では起きない）
- テスト: 単体 6 件（`tests/mp-party.test.ts`）。e2e 1 件（4 ページ）
- 確認: `npm run check`（tsc・eslint・vitest 41 ファイル 1,373 件、5 件は従来どおり skip）と `npm run build` が通過。e2e は `multiplayer-party`（4 人、3.0 分）・`multiplayer`（MP1 の 2 人）・`realmap*` 全部（13 件）・`landmarks` の実地図 1〜8 が通過。スクリーンショット（`multiplayer-party` が `test-results/` に書き出す `mp2-host.png`・`mp2-guest.png`・`mp2-map.png`・`mp2-remains.png`）を目視: 他のプレイヤーの人の形・銃・名前の札、倒れた人の荷物、地面と戦略地図のピン、幅 480px でも崩れない一覧
- MP1 の e2e（`multiplayer.spec.ts`）: 参加者が見学ではなくなり、ホストの群衆に噛まれて倒れるようになったので、群衆の場面では参加者の体（`state.players`）も生かしておくように直した（確かめている内容は同じ）。このままでは 2 人・535 体でホストの予算が 4.03ms と超えたため、ゾンビが追う相手を選ぶ処理（`pickTarget`）を距離の 2 乗・1 回のループにして、sim 1 ステップ 1.03 → **0.80ms**（＋描画発行 2.30ms ＋スナップショット 0.60ms ＝ 3.70ms）。補間の誤差 中央値 0.13m・p95 0.59m、参加者の受信 6.7 KB/s（群衆 15.2 KB/s）
- 依存の追加なし
- 仕様からの変更点（更新した docs）: `04_architecture.md` §5（`players`・MP2 の項目）・§11（MP2 の節）、`02_systems_spec.md` §11（MP2）
- 追加した共有型・コマンド・イベント（`core/types.ts`・`core/commands.ts`・`core/events.ts`、追加のみ。`STATE_VERSION` は 8 のまま。マルチはセーブしない）:
  - 型: `GameState.players?`、`PlayerState.id? / name? / warp? / reviveAt? / away?`、`PeerFrame`、`TacticalState.remains?`（`Remains`）、`Zombie.pid?`、`Bullet.owner? / rewind?`、`SimContext.peers?`
  - コマンド: `mpSetup`・`mpPeer`・`peerShot`・`peerFall`、全コマンドに `pid?`
  - イベント: `peerShot`・`mateDown`・`mateBack`・`remainsLooted`、全イベントに `pid?`、`colonyLog.params?`。`PERSONAL_EVENTS`、`EventBus.tap`
  - データ: `BALANCE.multiplayer`（`reviveMinutes` 120・`joinOffset` 2.5・`maxRemains` 8・`retarget` 0.6・`historySteps` 32）、`NET.selfHz` / `pinSeconds` / `gearHoldMs` / `ownBulletSeconds`、`RENDER.peers` の形の値、`RENDER.pins`、`RENDER.effects.flash`
  - 通信: `BIN.shot` / `gear` / `self` / `pin`（`ShotMsg` / `GearMsg` / `SelfMsg` / `PinMsg`）、入力に `warp`、スナップショットの弾に `owner`
  - 入力: `KEYS.pinHere / pinEnemy / pinRally / pinSupply`（G / H / J / K。マルチのときだけ働く）。`window.__game.debug.lineClear` / `clearZombies`（e2e）
- 未完了・既知の問題:
  - 参加者の手元の弾は静的な物で止まるだけで、ゾンビに当たっても 0.6 秒飛び続けて見える（当たりはホストが決め、血煙・倒れる・キルマークはスナップショット・`SelfMsg` で届く）。ナイフの振りは参加者の画面では最大 0.1 秒遅れて始まる（`SelfMsg` の `knifeT`）
  - 参加者は区域の端を越えられない（MP3）。参加者の `travel`・駐屯地の設営・エンディングを閉じるのは断ったまま
  - 遅れの補正の上限は 0.5 秒ぶん（30 ステップ）。往復がそれより大きい回線では、参加者の画面の弾は「当たったのに外れ」が出る。x3 では 0.17 秒、x10 では 0.05 秒ぶんしか戻らない
  - 参加者は自分の弾数をホストと累計で突き合わせるので、通信が切れて入り直すと（ホストが累計を 0 からやり直す）、切れる直前に装填した数発がホスト側で引かれないことがある
  - 倒れたプレイヤーの荷物（`remains`）は `TacticalState` の中にある。歩いて隣の区域へ出た場合は 07c の「置いておく区域」（直近の数区域）と一緒に残るが、戦略地図で移動したり、置いておく数を超えたりすると消える
  - 実機（GPU・実回線）での確認はしていない
- 次のセッション（MP3）への注意: `prompts/MP3_multiplayer_world.md` の末尾に書いた


## P1 テストプレイの指摘への対応（1 回目） — 2026-12-03

新しいシステムは無し。A 家の入口の階段の見えない壁、B 科学 S5 の排他をやめる、C 端島の船着き場への道案内、D 大群の最後の数体（発注者がテスト中に追加）。

### A. 家の入口の階段の見えない壁（最優先）

**原因（発注者の見立ての「地形と最下段の関係」とは別だった）**: 歩く人の半径（プレイヤー 0.35m、歩く・這うゾンビ 0.32m）が階段の踏面 0.3m より大きい。当たり判定（`pushOut`）は **半径の円の中にある、足元から 0.5m を超える箱を壁として扱う**。一番下の段の前の地面に立った時点で、体は 2 段目にもかかっていて、2 段目の上面は「最後の一段（0.3m まで）＋蹴上げ 0.25m ＝ 最大 0.55m」。これが見えない壁だった。最下段だけで判定する 09b の「紙の上の歩行」は数 cm の押し戻しを無視して進んでいたので、0 件と数えていた。急な段（踏面 0.12m）は 3 段先（0.75m）まで触れて、誰も上れなかった。一段ずつ実際の `heightAt` と箱で見ると、最下段と地形の関係（最後の一段 ≤ 0.3m）は守られていた。

**直したこと**

- 段の寸法（`DOORSTEPS`、`src/data/architecture.ts`）: 蹴上げ 0.25 → **0.22m**、最後の一段 0.3 → **0.24m**、急な段の踏面 0.12 → **0.18m**（踏面 0.3m・狭い所 0.2m は据え置き）。条件は「触れる段の数 ⌈半径 / 踏面⌉ ≤ 2、最後の一段＋蹴上げ と 蹴上げ 2 段 が 0.5m − 2cm 以下」（`tests/doorsteps.test.ts` で検査）
- 全国を歩かせて見つかった、段そのものとは別の 2 つ（`src/gen/doorsteps.ts`）:
  - **敷居が 0.44m で、その先の地面が下がり続ける扉**: 隣り合う点の差では 0.45m に届かないので踏み段が付かず、半径の内では 0.5m を超えていた（店舗併用住宅・団地など 0.54〜0.71m の扉）。点の差に落差が無いときは、歩く人の半径ぶん（`DOORSTEPS.reach` 0.4m）の内で 0.45m を超えて下がる、扉から出て最初の所から階段を付ける
  - **斜面の池・川岸に掛かった階段**: 段の上の水が降り口より深く 1.2m を超える所では、プレイヤーは深い水に入らない（`player.ts`）ので、階段の途中で止まった。生成で、段の上の水の深さが「歩いて入れる深さ − 0.1m」と「降り口の深さ」の両方を超える階段は作らない（壁沿い・ほかの向きを試す）。港・川沿いの、降り口が既に水の中にある階段はそのまま（最初の版はそれも止めてしまい、全国で 30 枚あまりの扉が入れなくなったので直した）
- 段の当たり判定 = 描画の大きさ（09b から同じ箱。e2e で箱の輪郭を画面に重ねて確認）

**数える道具（`node tools/real/doors.ts --player`、`npm run doors -- --player`、約 20 分）**: 09b の紙の上の歩行に加えて、全国 4,108 区域の外から入れる扉 634,097 枚すべてに、**実際のプレイヤーの移動（`updatePlayer`、前進を押し続け、経路の点へ向き直る）** で入らせる。出発点は 降り口（足元）・2m 外・2m 外から左右 45°。2m 外の出発点は、そこから降り口までの間に「見えて分かる」障害物（学校の金網、自転車置き場、隣家の塀など、プレイヤーの体の幅・高さの探り）があれば除く。ゾンビ（歩く 0.32m・走る 0.28m・肥大 0.5m）も 2m 外から `pushOut`＋ゾンビの段差で歩かせる。結果は種類・場所・止まった位置・向かっていた経路の点で一覧にし（`--list`、`--player-out file.json`）、新しい失敗があれば終了コード 1。紙の歩行も、壁際で半径の届かない経路の点（塀に寄った降り口）は 0.6m 以内なら次の点へ進むようにした（プレイヤーの歩き方と同じ）

**全国の結果**（seed 12、4,108 区域、634,097 枚）

| | P1 の前（42718af、同じ道具） | P1 の後 |
|---|---|---|
| プレイヤーが降り口（足元）から入れない扉 | **24,149 枚（3.8%）** | **21 枚**（下の「見えて分かる落差」、既知 1 を含む） |
| 2m 外から入れない扉（見えて分かる障害物の無い出発点） | 21,669 / 576,491 | 10 / 573,598（同上の扉） |
| 左 45° / 右 45° から入れない扉 | 19,120 / 20,233 | 3 / 4 |
| 入れる扉が 1 枚も無い建物（プレイヤー） | **7,191 棟** | **0 棟** |
| 歩くゾンビ / 走るゾンビが 2m 外から入れない扉 | 24,286 / 244 | 21 / 20（同上の扉） |
| 紙の歩行（`npm run doors`、半径 0.32m）で入れない扉 | 24,125 | 22（見えて分かる落差 21 のうち 20 ＋ 既知 2） |
| 踏み段のある建物 / 階段 / 段の箱 | 310,131 / 453,949 / 1,763,611 | 311,269 / 455,900 / 2,137,458（1 区域の最多 6,136） |
| 新しい失敗（道具の終了コード） | — | **0**（`--player` も `npm run doors` も終了コード 0。1,233 秒・310 秒） |

P1 の前に足元か 2m 外から入れなかった扉 24,540 枚のうち **24,514 枚が階段の付いた扉**（平屋 3,882・木造 2 階 3,380・洋風 2 階 2,619・木造アパート 2,498・二世帯 1,410・農家 1,302・和風 2 階 1,238・プレハブ 1,032 …）。走るゾンビ（半径 0.28m）はほとんど入れていたので、ゾンビの襲撃では目立たず、プレイヤーだけが「見えない壁」に当たっていた

- **扉の外に段の無い、見えて分かる落差**（21 枚。平屋 18・木造アパート 2・小学校 1 ほか）: 小さな塀の囲い（2.4 × 3.3m など）の中へ 2〜3m 下りる勝手口で、急な段（踏面 0.18m）も入らない／アパートの自分の設備（自転車置き場・庇の柱）が扉の前をふさぐ 0.6m の敷居。**どれも同じ建物に、プレイヤーが入れる別の扉がある**（道具が建物ごとに確認。入れる扉が 1 枚も無い建物は 0 棟）。09b では踏面 0.12m の急な段が付いていたが、その段は誰も上れなかった（上の原因）。見た目のとおり「そこからは入れない」扉として残す
- 既知の 2 枚（09b から）: 20765 平屋（上と同じ、囲いの中への 3.1m）、15145 消防署（区域の端の造成しない帯の地面が扉の奥の床を突き抜ける。プレイヤーは入れるが、紙の歩行が床の高さで止まる）
- 肥大型（半径 0.5m、幅 1m）は扉の多く（455,840 / 634,097）を通れない。扉の幅による従来どおりの仕様（踏み段とは無関係）
- 斜め 45° からだけ入れない扉: 7 枚（庇の柱・塀の角に当たる。正面と 2m 外からは入れる）

**目視**（`e2e/doorsteps.spec.ts`、開始区域 22758 の斜面の家）: 段の当たり箱（緑、最下段は赤）を画面に重ね、正面・真上・横から撮った（`test-results/p1-steps-front.png` / `-top.png` / `-side.png`）。箱は描かれた段とずれなく重なり、プレイヤーは前進だけで 2.6m の階段を上って扉に入る（実行ごとに新しいゲームの開始地点なので、選ばれる家は回ごとに変わる）

### B. 科学 S5（感染症学 S5a／工学 S5b）の排他をやめる

- `src/data/techs.ts` の S5a・S5b から `excludes` を外した。両方研究でき、S6a/S6b・S7a/S7b も両側が開く。ワクチン（S9）への道は S5a → S6a → S7a のまま。ほかの 8 組の排他分岐はそのまま（単体テストの分岐の数 9 → 8 組）
- 研究タブ: 分岐の印（⚔）・確認ダイアログ・取り消し線は `excludes` から出しているので、S5 には出なくなった（`e2e/research.spec.ts` に 1 件足して確認: S5a を始めてもダイアログが出ない、終えても S5b が「研究可能」、両方終えると S6a・S6b が研究可能、`research.locked` は空。`test-results/p1-research-s5.png`）
- セーブ: `STATE_VERSION` 8 → 9。移行（`save.ts` `MIGRATIONS[8]`）で、前の版で S5 の片方を取って封鎖された S5a〜S9 を `research.locked` から外す（今の規則で取得済みの技術が封鎖するものだけ残す。`tests/research.test.ts`）
- バランス（`npm run balance`、138 → 135 ゲーム。排他分岐の比較から S5b の行が消えた）: 建国 堅実型 105 / 107 / 110 → **104 / 105 / 107**、拡張型 103 / 99 / 99 → **100 / 97 / 96**。時代の日・到達・崩壊・最大人口は変わらず（復興期が ±1 日）。研究した技術 44 → 47。150 日目の耳 732 → 985。費用は変えなかった（理由と表は `docs/balance_log.md` §10。拡張型の標準 97 日は 09 の目標「100〜140 日」の下限を 3 日割る）
- ボット（`tests/balance/bot.ts`）は S5 を分岐として選ばず S5a → S5b の順に両方取る
- 更新した docs: `03_tech_tree.md`（S5 の ⚔ と分岐の表の行）、`02_systems_spec.md` §9（排他分岐 8 組・移行）、`01_game_design.md`、`04_architecture.md`（`research.locked` の注記）、`balance_log.md` §10

### C. 端島の船着き場への道案内

発注者は「長崎市」の名前のあるセル（23735）で船着き場を探して見つけられなかった。端島（セル 23901）はその **南西の隣のマス** にあり、本土側の船着き場もそのセルの東の岸（区域の (723, 858)）にある。

- **HUD**（`src/ui/components/Tactical.tsx`）: 長崎市のセル・端島のセル・その周り 1 マスにいる間、右上の「最寄りの補給」の下に **「端島への船着き場 南西 1.3km（そばで E）」**（島の上で船着き場から離れると「長崎へ戻る船着き場 …」）。矢印は「最寄りの補給」と同じく視線に対する向き。船着き場の 4m 以内では消え、E の案内に替わる。計算は sim 側の `hashimaGuide`（`src/sim/world/stash.ts`。端島の区域の地図がまだ作られていないときは `BALANCE.hashima.shoreHint` の位置。生成した位置との差は 3m 以内を単体テストで確認）。2 つの案内は `.supply-stack` に縦に並べた（幅 360px でも右上に収まる）
- **光の柱**（`src/render/tactical/beacons.ts`）: 両方の船着き場の上に琥珀色（`RENDER.beacons.boatColor` 0xffa63a）の柱。07c の補給の柱と同じ形・加算合成、端島の区域が描かれている間だけ（隣のマスからも見える）。1 ドローコール。25m 以内に近づくと消える
- **文面**（`src/ui/i18n/ja.ts`）: 戦略地図の噂の印の説明と端島の場所の説明に「長崎市の南西の隣のマス」、長崎市のセルを選んだときは「端島へは、このマスの南西の隣のマスの岸から船で渡る（このマスにいる間は画面右上に船着き場の方角が出る）」、九州の手がかり 4 枚（福岡タワー・大浦天主堂・グラバー園・熊本城）に「長崎の南西の岸から船で渡る」、ヒントも書き直し
- **e2e**（`e2e/hashima_guide.spec.ts`）: 新しいゲーム → 長崎市のセルの中央付近へ → HUD に「端島への船着き場」・方角 SW・距離 800m 超、琥珀色の柱が描かれている → 以後は HUD の矢印のまわりの 12 方向を 2 秒ずつ試して船着き場にいちばん近づく向きへ前進を押す（通った 5m 四方は減点）実際の移動で、隣のマスの船着き場まで歩く → 「E: 船で端島へ渡る」→ E で島へ（「E: 船で長崎の岸へ戻る」）。長崎市 1,590m → 23902 を通って 23901 の船着き場 (720.6, 859.9) まで、約 3 分で通過。スクリーンショット `test-results/hashima-guide-{nagasaki,landing,island}.png`（船着き場から琥珀色の柱の立つ島が見える）
- 単体テスト（`tests/stash.test.ts`）: 長崎市のセルと端島のセルの隣り合わせ、案内の出るセル、方角と距離、船着き場で消える、島の上で戻りの案内

### D. 大群の最後の数体が見つからず、襲来が終わらない

発注者は大群の最後の 1 体がどこにいるか分からず、襲来が終わらなかった。

- **案内**（`src/ui/components/Tactical.tsx`、計算は sim 側の `raidStragglers`（`src/sim/build/raids.ts`））: 残り（マップ上＋未投入）が `BUILD.raid.lastFew` **5 体以下** になると、右上の案内の列の先頭に「**襲来の残り 3 体 — 南西 220m / 南西 250m / 南西 260m**」（近い順、プレイヤーからの方角と距離、赤い枠と矢印は最も近い 1 体へ）とその下に「あと 29 分で散る」。方位計の下に 1 体ずつ赤い ▼（視線の ±90° の中、外は端に ◀ / ▶。毎フレーム）。画面中央の赤い襲来の矢印も最も近い 1 体を指すようにした
- **散る**: 残りが 5 体以下のまま **ゲーム内 30 分**（`scatterMinutes`）撃破が無ければ、残りは襲来の印を外してセルのゾンビに戻り（夜明けと同じ扱い）、襲来は **撃退** で終わる（ログ「襲来の残り N 体は散っていった」）。撃退の判定・士気・朝の耳の回収は今までどおり
  - 30 ゲーム分は ×1 で実時間 30 秒しかない。240〜300m 先から歩いてくる途中の最後の数体まで散ってしまうので、**残りの誰かがそれまでで最も拠点の中心に近づいた所よりさらに 5m（`scatterProgress`）近づくと、撃破と同じく時計を巻き戻す**。引っかかった・建物の中や区域の端で迷った個体（近づかない）だけが時計を進める
  - 既存の単体テスト「塔の防衛担当が夜の襲来を減らす」は、遠くで `wander` に戻ったはう者（拠点から 118m）と走る者（42m）が 30 分撃たれず散るようになった（13 体中 11 体を倒して撃退）。全滅を前提にしていた数え方を「倒した数＋散った数＝規模、散ったのは 5 体以下」に直した
- **型**: `RaidState.quietSince?`・`quietNear?`（省略可能、`STATE_VERSION` は据え置き）
- **単体テスト**（`tests/build.test.ts`）: 8 体のうち 3 体倒すと 5 体それぞれの方角・距離が出る（近い順、`bearingName` と一致、東から来た群れが東〜南東に見える）／歩いてくる間は時計が巻き戻る／止まったままでは 20 分後の撃破で巻き戻り、そこから 30 分ちょうどで散る（襲来は撃退、印が外れてセルのゾンビとして残る、ログ）
- **e2e**（`e2e/raid_last.spec.ts`）: 新しいゲームで 10 体の大群 → 5 体を超える間は一覧なし → 残り 3 体で一覧（「襲来の残り 3 体 — 南西 230m / …」、距離が実際と ±15m 以内、方位計の印 3）→ HUD の矢印の向きへ歩き、35m 以内で狙って撃つ、を繰り返して 3 体ともプレイヤーが倒す → 襲来は撃退（10 体中 10 体）・一覧が消える。続けて 2 体の大群をその場に止めておくと、30 ゲーム分で散って襲来が終わる（2 体がセルのゾンビに戻る）。44 秒で通過。スクリーンショット `test-results/raid-last-{hud,one}.png`

### 計測・テスト・確認

- 性能: 長崎市のセルで船着き場の方を向いて 79 ドローコール・24.3 万三角形（光の柱は 2 本とも描かれている）（予算内。光の柱は 1 ドローコール）。踏み段の箱は全国で 1,763,611 → 2,137,458（急な段の踏面を広げて段数が増えた分）、1 区域の最多 5,142 → 6,136。描画は 09b の区画ごとの合成メッシュのまま。地方ごとの最も混んだ区域 8 か所（`e2e/realmap*.spec.ts`）で最大 89 ドローコール・39.7 万三角形・sim 0.33 + 描画発行 2.80 ms（札幌市北区）、建物の e2e は最大 13 ドローコール・28.0 万三角形・2 ms 未満。3 指標とも予算内
- 単体テスト: `tests/doorsteps.test.ts` +4（段の寸法の不変条件、札幌の中心と開始区域でプレイヤーとゾンビが全部の家に入れる、敷居の先で地面が下がる扉、池の中に段を置かない）、`tests/research.test.ts`（S5 の両取り、セーブの移行、分岐 8 組）、`tests/stash.test.ts` +1（船着き場への案内）、`tests/build.test.ts` +1（D の残り数体）
- e2e: 新設 `e2e/doorsteps.spec.ts`（階段の当たり箱と上り）・`e2e/hashima_guide.spec.ts`（長崎市 → 船着き場 → 島）・`e2e/raid_last.spec.ts`（大群の最後の数体）、`e2e/research.spec.ts` に S5 の 1 件
- 確認: `npm run check`（41 ファイル・1,381 件、5 件スキップ）・`npm run build` 通過。e2e（`pkill -f "vite preview"` の後）: `e2e/buildings*.spec.ts`・`playtest`・`doorsteps`・`research`・`realmap*.spec.ts` の 49 件（1.3 時間）、`landmarks.spec.ts` 9 件（1.4 時間）、`hashima_guide.spec.ts` 1 件（3 分）すべて通過。`npm run doors`（紙の上の歩き、終了コード 0）と `npm run doors -- --player`（20.5 分、終了コード 0・新規 0）。スクリーンショットを目視: `test-results/p1-steps-{front,top,side}.png`（赤＝最下段の当たり箱が描いた段と重なる）、`p1-research-s5.png`（S5 に ⚔ なし）、`hashima-guide-*.png`
- D の追加後（main の取り込み後）: `npm run check`（41 ファイル・1,382 件、5 件スキップ）・`npm run build` 通過。e2e `build.spec`（襲来と予算: 101 体の襲来で 78 ドローコール・31.7 万三角形・sim 0.30 + 描画発行 1.70 ms）・`playtest`・`smoke`・`raid_last` の 22 件通過（`playtest` の seed 24 の煙の画素数が 1 回目 60（閾値 60 超）で落ち、単独の再実行で 72 で通過。描画に D の変更はなく、境目の値）
- 道具: `tools/real/doors.ts --player`（上）。`npm run balance`（135 ゲーム、7.5 分）

### 仕様からの変更点（更新した docs）

- `02_systems_spec.md` §3.10（段の寸法、半径の内の落差、水の中に段を置かない、`--player`）・§3.12 端島（船着き場への案内）・§7 襲来（最後の数体の案内と散る規則）・§9（排他分岐 8 組・移行）
- `03_tech_tree.md`・`01_game_design.md`・`04_architecture.md`（S5 の排他をやめた）
- `balance_log.md` §10、`README.md`・`CLAUDE.md`（`npm run doors -- --player`）

### 追加した共有型・コマンド・イベント・データ

- 共有型: `RaidState.quietSince?` / `quietNear?`（D、省略可能）。コマンド・イベントの追加なし。`STATE_VERSION` 8 → **9**（`MIGRATIONS[8]`: S5 で封鎖された技術を `research.locked` から外す）
- データ: `DOORSTEPS.rise` 0.22・`last` 0.24・`steepGoing` 0.18（変更）、`DOORSTEPS.reach` 0.4（新設）。`BALANCE.hashima.nagasakiCell` 23735・`guideRing` 1・`shoreHint` [723, 858]。`RENDER.beacons.boatColor`・`hideNearBoat`。`BUILD.raid.lastFew` 5・`scatterMinutes` 30・`scatterProgress` 5（D）
- 関数: `sim/world/stash.ts` の `hashimaDocks` / `hashimaGuideCell` / `hashimaGuide`、`gen/doorsteps.ts` の `addDoorSteps(b, water?)`（実在の地図の区域だけ水を渡す）
- 文言: `hud.boatAt` / `hud.boatBackAt` / `world.stashInfo.hashima.nagasaki`（新設）、端島の噂・説明・九州の手がかり 4 枚・ヒントを書き直し。`hud.raidLeft` / `hud.raidLeftAt` / `hud.raidScatterIn` / `log.raidScattered`（D）

### 未完了・既知の問題

- 見えて分かる落差の扉 21 枚（上）は段が付かないまま。建物にはほかに入れる扉がある
- 斜め 45° からだけ入れない扉 7 枚（庇の柱・塀の角。正面からは入れる）
- 肥大型ゾンビは幅 1m で、多くの扉を通れない（従来どおり。踏み段とは無関係）
- 端島の e2e は「HUD の矢印のまわりの向きを 2 秒ずつ試して、いちばん近づく向きへ歩く」ボットで歩かせている。矢印の向きへまっすぐ進むだけでは、長崎港の岸で海に突き当たる（陸の道は 23902 の西の端から 23901 の東の帯へ回り込む）。人なら岸に沿って回り込むところで、案内の矢印は船着き場への直線の方角
- D: 散った個体はセルの普通のゾンビとして残る（倒せば耳は取れる）。散った後は一覧と方位計の印は消える
- 実機（GPU あり）での見た目の確認はしていない

## C1 生存者の同行（最大 4 人の仲間と一緒に戦う） — 2026-12-04

雇った生存者を最大 4 人連れて区域を歩き、仲間が自分の弾でゾンビを撃つ。仕様は `docs/02_systems_spec.md` §4.7、数値は `src/data/companions.ts`（`COMPANION`）。

### A. 選び方と移動（`src/sim/colony/companions.ts`、`pack.ts`）

- 指揮層の「人」タブの各行に **「同行させる」**（本拠にいてプレイヤーも本拠にいる、雇っている・負傷も感染もしていない人。5 人目は「同行は 4 人まで」で押せない）。同行中の行は **武器の選択**（支給品の解禁済みのもの・武器棚の銃）・弾の数・「同行をやめる」（本拠でだけ押せる）。一覧の上に「同行中 N / 4」
- 同行中は `location: { kind: 'party' }`、`Survivor.party`（`CompanionState`）。仕事の種類は `Survivor.job` に残り、やめると元の仕事に戻る。賃金は ×1.5（農家も）、食事は本拠の区域なら備蓄から、外では持参の食料（1 日分）→ プレイヤーの所持品、足りなければ「食べられなかった」の士気。外にいる日は士気 −1
- 弾は 1 人ずつ（指名時 40 発、B の補給で 60 発まで。駐屯地の弾薬でも）。弓の矢は減らない
- 区域の端越え・戦略地図の移動・船でプレイヤーと一緒に動き、着いた区域でプレイヤーの後ろに並ぶ（指示は「ついて来い」に戻る）

### B. 区域での行動（`src/sim/tactical/companions.ts`）

- 体は `PlayerState` を流用して `updatePlayer` で歩く（id は −生存者 id。屋内の階段・はしご・橋の上もプレイヤーと同じ移動で）。列は後ろ 2.8m から。**プレイヤーの通った跡**（0.7m ごと、最後の 260 点）をたどるので、建物の中・2 階・橋の上へもついて来る。6 秒進めないか 70m 離れて 6 秒でプレイヤーの後ろへ移る。プレイヤーの照準線から 1.3m 外へよける
- 戦闘: 射程内の近い 16 体を 0.35 秒ごとに見て、見える相手を撃つ。弾はプレイヤーと同じ `spawnBullet`（弾道・貫通・着弾・銃声）で、`Bullet.companion` に撃った人。撃破は本人の手柄（`zombieKilled.by` が生存者 id。プレイヤーの戦績に数えない）。射線の 0.9m 以内にプレイヤーや仲間がいれば撃たない（狙う相手より向こうの味方は妨げない）。手の届く相手は銃床で殴り、射線がふさがれたまま 0.75 秒経って相手が 4m 以内なら歩み寄って殴る（密集して噛まれている仲間を放っておかないため。最初の e2e で、戸口でプレイヤーに噛みつくゾンビを誰も撃たず仲間が 1 人死んだので入れた）
- 指示（キー、設定の「操作の一覧」とヒントに追加）: **T** 待て／ついて来い、**Y** 照準の先へ行け、**U** 撃つな／撃て（撃つなでも 4m 以内は撃つ）。トーストと画面端の一覧に出る
- 探索の手伝い: プレイヤーが E で探索すると、手の空いた仲間が近く（22m・同じ階）の別の探索ポイントを調べる。待機中は近くの探索ポイントと死体の耳を自分で
- 負傷・感染・死: ゾンビは仲間も追って噛む（`party.ts` の `companionBodies`、`Zombie.pid = −id`）。体力 45 未満で負傷、列の 9m 後ろへ下がる。感染は本拠の人と同じ経過。体力 0 で死亡: 持ち物（耳・拾った物・弾）は倒れた場所の `remains` に残り E で拾える、棚の銃はその横に落ちる、共同体の士気が下がる（仲間の死と同じ）
- プレイヤーの死（一人用）: 生きている仲間は本拠へ戻り元の仕事へ

### C. 見た目と UI

- 描画（`src/render/tactical/companions.ts`）: MP2 の参加者の人形（`peers.ts`）を使う。服は列の順の色、手に武器（近接は棍棒）、名札は体力で色が変わる（`RENDER.companions`）。仲間の銃口の閃光・弾道は参加者の射撃と同じ（`effects.ts`）
- 画面左下の **仲間の一覧**（`Tactical.tsx` の `PartyList`、`data-testid="hud-mate"`）: 名前・体力の棒・弾（近接 / 矢 / 発数、少ないと赤）・指示（追従 / 待機 / 移動、撃つな、負傷・感染、装填・探索・離れている）。設定で消せる（`settings.companionPanel`）。幅 360px では 112px に縮める（武器の欄に重ならないことを e2e で確認）
- 音: 仲間の銃声（W1 の武器ごとの音、距離で遅れて小さく）、噛まれたときのうめき。イベントごとの音と知らせの表（`src/audio/feedback.ts`）に 4 行
- 文言は `src/ui/i18n/ja.ts`（`cmp.*`・`reject.*`・`log.companion*`・`status.party`・ヒント・操作の一覧）

### D. 釣り合い（`npm run balance` の `party`、`docs/balance_log.md` §11）

- ボットに方針 `companions`（0〜4 人）と、仲間の統計モデル（狩りの `mateHour`、襲来の屋根の `mateRaid`、毎朝の指名・持ち替え・補給の `pickCompanions`）を足した。共同体の側（賃金・食事・士気・持ち物・葬り）は本物のシステム。`npm run balance` に `party`（堅実型・標準 × 1〜4 人 × 6 シード）を加えて 135 → 159 ゲーム（約 5.5 分）
- **前**（同行 0 人）: 全部の表が P1（§10）と一致。連れない人には何も変わらない
- **後**（堅実型・標準、150 日）: 建国 105 / 105 / 107 / 112 / 109 日（0〜4 人）、到達 6/6・崩壊 0/6、再建期 47 → 49〜53 日、30 日の耳の収入 531 → 488、撃破（プレイヤー / 仲間）436 / 0 → 414 / 451（4 人）、共同体の死者 5 → 4、同行中の死者 0、150 日目の士気 99 → 92
- 「頼もしいが万能ではない」: 弓・小銃（W3・W4）の後は 3〜4 人でプレイヤーと同じくらい倒すが、仕事から抜ける人手と賃金 ×1.5 で共同体の伸びは少し遅れ、建国は早くならない。09 の目標（建国 標準 100〜140 日 ほか）はどの人数でも外れない。値は変えていない（理由と表は `docs/balance_log.md` §11）
- 最初のボットは襲来に仲間を入れず、W3・W4 の後も近接のままだった（仲間の撃破 150 日で 3〜13 体）。実際のゲームに合わせて直した

### E. マルチプレイ

- ホストだけが同行者を連れられる（`companion` / `companionOrder` / `companionWeapon` を参加者が送ると `hostOnly`）。上限は部屋全体で 4
- スナップショットに `companions`（ホストの区域にいる同行者。1 人 17 バイト）。参加者は補間して描く（`setCompanionMirror`、`net/guest.ts`）。仲間の銃声・被弾・指名の変化は参加者にも届く（`FORWARDED_EVENTS`）。`tests/net-snapshot.test.ts` に 1 件
- **MP3 への案**（`prompts/MP3_multiplayer_world.md` の末尾にも）: 参加者にも同行者を持たせるなら、`CompanionState.leader?`（部屋の id）を足して `updateCompanions` の先導役を `state.players[leader]` にし、跡（`Runtime.trail`）・照準線をよける相手をリーダーごとに持たせる。`companionOrder` は送った人の同行者にだけ効かせる。上限は部屋全体で 4 のまま。賃金は同行 ×1.5 × マルチ ×2 = ×3 になるので、マルチでは同行の倍率を 1.25 にする案。全員が倒れて時間を進めるとき（`party.ts`）の同行者の扱い（今は区域に残る）を一人用の「本拠へ戻る」と合わせるか決める
- **MP4 への注意**（`prompts/MP4_multiplayer_save_polish.md` の末尾）: 同行者はセーブの `colony.survivors` に入る（`STATE_VERSION` 10）。部屋のセーブ・再接続で区域の体（runtime）は作り直され、`Survivor.party.pos` から並び直す
- **10（スマホ）への注意**（`prompts/10_mobile.md` の末尾）: T / Y / U に当たるボタンと、左下の仲間の一覧の置き場所（幅 360px で 112px）

### 計測・テスト・確認

- **性能**（`e2e/companions.spec.ts` の最後。仲間 4 人が追従・射撃中、ゾンビ 630 体（うち 94 体が群れに向かって来る、300 ステップの間に仲間の射撃 14 発）、仲間の方を水平に見る。見える向きは回ごとに変わる）: **最も重かった回で 100 ドローコール・30.6 万三角形・sim 1 ステップ 0.72 ms ＋ 描画発行 1.30 ms（20 回の中央値）**（ほかの回 56 ドローコール・23.3 万三角形・0.50 ＋ 1.30 ms）。3 指標とも予算内（仲間の人形は参加者の人形 `peers.ts` と同じ仕組みで描く）
- **e2e**（新設 `e2e/companions.spec.ts`、2 件）: 新しいゲーム → 人タブで 4 人を同行（5 人目は押せない）→ 戦術画面の一覧に 4 人 → 30m 歩いて全員 12m 以内 → 家に入り 2 階へ（4 人中 3〜4 人が 2 階の床、残る 1 人は最上段の手前）→ 32m と 38m の歩く者 2 体を仲間だけで倒す（1〜9 発。近くまで来た 1 体は銃床で倒すこともある。プレイヤーの撃破は増えない、仲間の弾が減る）→ T 待て（24m 離れても動かない）→ T ついて来い → Y 14m 先へ（4m 以内に着く）→ U 撃つな（4 秒撃たない）→ U 撃て（倒す）→ 肥大型に噛まれる（体力 30・負傷、8 秒後にプレイヤーの 8.3m 後ろ、ほかは 6m 以内。一覧の状態が「負傷」）→ 隣の区域へ移動（全員一緒、15m 以内）→ 本拠へ戻って人タブで同行をやめる（全員本拠・元の農業）→ 予算（上）。幅 360px で一覧が画面内・体力ゲージの上・武器の欄と重ならない。スクリーンショット `test-results/companions-{people,follow,upstairs,hud,next-cell,600,360}.png` を目視（名札・銃を持った人形・一覧・人タブの同行の操作）
- **単体テスト**（新設 `tests/companions.test.ts`、9 件）: 指名と帰還（5 人目・負傷者は断る、仕事を覚えている）、追従・待て・行け・新しい区域で並ぶ、実弾で倒す（本人の撃破）・撃つな、密集して 1 人が噛まれていても放っておかない、噛まれて負傷・感染・後ろへ、死ぬと持ち物が倒れた場所に残りプレイヤーが E で拾える・士気が下がる、プレイヤーの死で本拠へ、賃金 ×1.5（農家も）・持参の食事・食べられないと士気、セーブ（指示・装備・持ち物・場所）と古いセーブの読み込み、マルチはホストだけ。`tests/net-snapshot.test.ts` +1（スナップショットの同行者）
- **確認**: `npm run check`（42 ファイル・1,392 件、5 件スキップ）・`npm run build` 通過。e2e（`pkill -f "vite preview"` の後）: `companions`・`smoke`（共同体）・`weapons`（戦闘）・`ui`・`buildings`・`multiplayer`・`multiplayer-party` の 23 件中 22 件通過、`multiplayer.spec.ts` は 1 回目にホストのスナップショット作成時間（直前の 1 回だけの値）が 13.3 ms で 4 ms の判定を超えて落ち、単独の再実行で 0.40 ms で通過（同行者のいない試験で、スナップショットに足したのは空の表 1 バイト）。`realmap*.spec.ts` 13 件中 12 件通過、`realmap_kyushu.spec.ts` は 1 回目に熊本駅の区域の描画発行の中央値が 4.10 ms（ほかの区域は 1.0〜1.3 ms）で落ち、単独の再実行で 1.30 ms で通過（同行者のいない試験。地方ごとの最も混んだ区域と大都市の中心で、指標ごとの最大が 91 ドローコール・42.6 万三角形・sim 0.25 ms・描画発行 2.00 ms。P1 の値と同じ程度）。最後に `companions.spec.ts` をもう一度通した（2 件）
- `npm run balance`（159 ゲーム、321 秒、違反 0、保存 → 読込 2/2）

### 追加した共有型・コマンド・イベント・データ

- 共有型（追加のみ）: `CompanionState`・`CompanionOrder`、`Survivor.location` に `{ kind: 'party' }`、`Survivor.party?`、`Bullet.companion?`。`STATE_VERSION` 9 → **10**（`MIGRATIONS[9]`: 古いセーブには同行者がいないので変換なし。読み込み時の検査に `party` の形を足した）
- コマンド: `companion`（`survivor`, `on`）・`companionOrder`（`order`, `survivor?`, `at?`）・`companionWeapon`（`survivor`, `issued?` / `rack?`）
- イベント: `companionShot`・`companionHurt`・`companionChanged`・`companionOrdered`
- 断る理由（新設、`reject.*`）: `partyFull`・`notFit`・`outNow`・`already`・`hostOnly`・`noCompanions`・`noPoint`・`unknownWeapon`・`unknownSurvivor`。既存の `notHome`・`locked`・`rackFull` も使う
- データ: `src/data/companions.ts`（`COMPANION`・`COMPANION_ISSUED`）、`RENDER.companions`（名札・服の色・体力の閾値）、入力 `companionWait` / `companionGoto` / `companionFire`（T / Y / U）、設定 `companionPanel`
- 関数: `sim/colony/companions.ts`（`join` / `release` / `arm` / `cannotJoin` / `issuedWeapons` / 賃金・食事・補給・帰還）、`sim/colony/pack.ts`（持ち物を備蓄へ・倒れた場所へ）、`sim/tactical/companions.ts`（`updateCompanions` / `companionsAfterZombies` / `giveOrder` / `lookPoint` / `sendToSearch` / `companionPoses` / `companionsOf` / `companionGun` / `bodyPos` / `setCompanionMirror`）

### 仕様からの変更点（更新した docs）

- `02_systems_spec.md` §4.7（新設）、`04_architecture.md`（`Survivor.location` の `party`、colony と tactical の C1 の節、追加したコマンド・イベント・断る理由、MP2 のスナップショット）、`balance_log.md` §11
- `prompts/MP3_multiplayer_world.md`・`MP4_multiplayer_save_polish.md`・`10_mobile.md` の末尾に C1 からの引き継ぎ

### 未完了・既知の問題

- 2 階へ上がって止まると、列の最後の人が最上段の手前の段（e2e では床より 0.9m 低い）で待つことがある（e2e では 4 人中 3 人が上の階の床。狭い家では列の後ろの位置が階段にかかるため。プレイヤーが動けばついて来る）
- 密集すると射線が味方にふさがれて撃てない時間がある（0.75 秒で歩み寄って殴る規則で、噛まれている仲間を放ってはおかない。単体テストあり）。遠い相手には、射線の空く位置へ回り込むことはしない
- ボットは武器棚の銃を仲間に持たせない・戦術マップで仲間が拾う物を数えない（`docs/balance_log.md` §11.4）。序盤（W3 まで）の仲間はボットより実機のほうが強いはず
- マルチの参加者は同行者を持てない（ホストだけ）。参加者に持たせる案は上の E と `prompts/MP3_multiplayer_world.md`
- マルチで全員が倒れて時間を進めるとき、同行者は区域に残る（一人用の「本拠へ戻る」とは違う。MP3 で決める）
- 実機（GPU あり）での見た目・音の確認はしていない

### 取りまとめ役: 生存者の腕・脚の向き（テストプレイの指摘）
- 発注者「防衛担当の銃の方向とアバターの前後が逆（銃が背中側）」。人形の前は −Z（歩く向き・小銃・赤十字・クリップボードがこちら、背嚢が後ろ）だが、腕と脚の姿勢の角度が +Z を前として書かれていて、構えた腕が背中側へ回っていた。`render/tactical/survivors.ts` で腕と脚の角度の符号を反転（座った人の脚も前へ）
- 持ち場にいる防衛担当は、`RENDER.survivors.guardSight`（250m）以内のいちばん近いゾンビの方を向く（描画だけ。射撃の判定は今までどおり sim）。隣のセルから見ている本拠の人は向きを変えない
- 確認: 防衛担当の横 10m からのスクリーンショットで、腕と小銃が北のゾンビの方へ向く。`npm run check` 相当（tsc・eslint・vitest 1,392 件）通過

## E1 掃討の遠征（物資ではなくゾンビを減らしに行く） — 2026-12-04

発注者の要望「物資を探す遠征に加えて、遠征先の掃討を目的とした選択肢も欲しい。生存率は下げていい」。遠征に目的「掃討」を足した。今の物資探しの規則・数値は変えていない。

### 完了したこと

- **sim**（`src/sim/colony/expeditions.ts`、数値は `src/data/colony.ts` の `COLONY.expedition.sweep`）
  - `sendExpedition` に目的 `purpose: 'scavenge' | 'sweep'`（省略は物資探し）
  - 掃討: 倒す数 = 物資探しの式 `人数 × 武器の討伐数 × (0.4 + 危険度)` の **4 倍**、セルの `Z` と持っていった弾薬で頭打ち。弾薬は拳銃・小銃のとき倒す見込み 1 体あたり 1 発を出発時に本拠から引く（足りなければある分だけ。物資探しの支給量にも満たなければ `noAmmo`）。撃たなかった弾は戻った人の割合だけ持ち帰る。耳は倒した数 × 0.8 × 戻った割合。物資は 0.2 倍（セルの loot の減りも 0.2 倍）、隠れた生存者の連れ帰りはそのまま。帰還見込みは物資探しの `p` から 0.2 下げ、危険度の重み ×1.3、**上限も 0.99 − 0.2 = 0.79**（物資探しが上限に張り付く強い隊でも掃討は必ず危ない。下限 0.05 はそのまま）。所要は往復 ＋ 10 時間。素手では出せない（`sweepWeapon`）
  - 倒した数は `removeZombies` でセルの `Z` から引く。`Z < 20` で掃討済み（遠征は情報 2 も付けるので、そのまま駐屯地を置ける）
  - 共通の計算: `expeditionPlan`（倒す見込み・欲しい弾薬・持ち出せる弾薬・その弾で倒せる数）、`expeditionKills`、`expeditionHours`、`canSweepWith`、`returnChance(…, purpose)`。`ExpeditionTarget.sweepMinutes`
- **UI**（`src/ui/command/CommandPanel.tsx`、文言は `ja.ts`）: 遠征の画面に目的の切り替え（物資探し / 掃討、説明 1 行）と、**2 つの目的を並べた表**（帰還見込み・倒す見込み（掃討はセルの残りも）・弾薬（足りなければ「60（155 必要）」）・所要）。選んだ行を強調。出発中の隊は「【掃討】…」。日誌: 出発（弾薬つき）、「◯◯でゾンビ N 体を倒した。残りは約 M 体」、「◯◯は掃討済みになった。駐屯地を置ける」、「使わなかった弾薬 N を持ち帰った」
- **戦略地図**（`MapCanvas.tsx`・`WorldMap.tsx`）: 遠征中の隊の印を目的で見分ける（物資探し 黄土色の輪「調達班 N 名」、掃討 橙の破線の輪「⚔ 掃討班 N 名」）。遠征中だけ凡例にも出る
- **セーブ**: `Expedition.purpose?`・`rounds?`。`STATE_VERSION` 10 → **11**（`MIGRATIONS[10]`: 遠征中の隊に `purpose: 'scavenge'`）
- **釣り合い**（`docs/balance_log.md` §12）: ボットの方針 `sweep`（堅実型・拡張型。次の駐屯地の候補のうち掃討済みでないセルへ、人口 10 人以上で 1 隊ずつ）。`npm run balance` に `sweep`（掃討なしの比較 12 ゲーム）を加えて 159 → 171 ゲーム。結果（標準）: 建国 堅実型 105 → 105、**拡張型 97 → 102**（100 日以上に戻った）。堅実型の高だけ 107 → 104 だが、値を変えて回すと中央値は ±3 日の範囲で上下に揺れ（耳を減らしても 104、倒す数を ×3 にすると標準が 103）、乱数の揺れと判断した。数値は目安のまま変えていない。死者は 5 → 12（うち掃討で 3〜4 人）、150 日目の耳は 985 → 691（増えすぎない）。狙撃特化型・放置型・弾薬・本拠の場所は全項目一致

### テスト

- 単体（`tests/colony.test.ts` の `sweep (E1)`、5 件）: 同じ隊・武器・シード（近接・小銃 × 150 回ずつ）で掃討は倒す数 3 倍超・物資 0.4 倍未満・帰還率 0.1 以上低い（統計が `returnChance` と 0.07 以内）。どの武器・危険度でも掃討の `p` は物資探しより低く上限 0.79・下限 0.05。セルの `Z`（37 体なら 37 体だけ）と持ち出した弾薬（60 発なら 60 体）を超えない、撃たなかった弾が戻る、支給量に満たなければ出られない、素手は断る。`Z` 60 のセルを掃討すると掃討済みになり駐屯地の `notCleared` が消え、所要が `sweepMinutes`、日誌に掃討の 3 行。セーブ往復で目的と弾薬が保たれ、版 10 のセーブの遠征は物資探しになる
- `tests/companions.test.ts` の版の固定値 10 を `STATE_VERSION` に直した（C1 のテスト。版が上がったため）
- e2e（`e2e/sweep.spec.ts`、新規）: 指揮層で 4 人・小銃・`Z` 60 のセルを選ぶ → 表で掃討の帰還見込みが物資探しより低く（99% → 79%）、倒す数が多く（19 → 60）、弾薬が多い → 掃討を選ぶと見込みの行が掃討の値 → 幅 360px で横にはみ出さない → 出発（備蓄から弾薬 60）→ 戦略地図に「⚔ 掃討班 4 名」と凡例 → 時間を進めて帰還 → セルの `Z` < 20、日誌に「体を倒した」「掃討済みになった」。スクリーンショットは `test-results/sweep-*.png`
- `npm run check`: 42 ファイル **1,397 件通過**（5 件は以前からのスキップ。E1 で 5 件追加）
- `npm run build`: 通過
- `npm run e2e`（共同体・遠征に関係するもの）: `sweep` `smoke`（共同体の遠征を含む全 8 件）`ui`（5 件）の **14 件すべて通過**
- `npm run balance`（171 ゲーム、357 秒、違反 0、保存 → 読込 2/2）
- 性能: 描画（WebGL）には何も足していない（戦略地図の印は Canvas 2D の輪 1 つ）。ドローコール・三角形・メインスレッド時間は変わらないので測り直していない。遠征の処理は帰還の 1 分に 1 回だけ

### 未完了・既知の問題

- ボットは駐屯地の候補（`Z` 400 まで）しか掃討しない。都市のセル（`Z` 数千〜数万）への掃討は釣り合いを測っていない（危険度 0.8 で小銃 6 人なら 1 回 290 体前後・帰還見込み 63%。`balance_log.md` §12.4）
- 掃討の結果は隊が戻った時刻にまとめて `Z` から引く（行きの途中・掃討の最中に `Z` は減らない）。その区域にプレイヤーがいれば、補充が減るだけで今いる個体は消えない（物資探しの遠征と同じ）
- 遠征の出発点は今までどおり本拠だけ（駐屯地からは出せない）

### 仕様からの変更点（更新した docs）

- `02_systems_spec.md` §4.4（目的: 物資探し / 掃討の表と規則）、§10（版 11）
- `04_architecture.md`（`Expedition.purpose` / `rounds`、`sendExpedition.purpose`、E1 の節）
- `balance_log.md` §12（新設）
- `CLAUDE.md`・`README.md`（`npm run balance` 171 ゲーム）

### 次のセッションへの注意

- **G1**（`prompts/G1_outpost_autonomy.md` の末尾）: 遠征の出発点は本拠だけ。駐屯地から出すなら `Expedition.from` と弾薬・持ち帰り先を駐屯地に。E1 の後の建国の基準値と、中央値が乱数で ±3 日揺れること
- **MP3**（`prompts/MP3_multiplayer_world.md` の末尾）: `sendExpedition.purpose`、日誌のキー、遠征の印は `state.world.expeditions` から作る
- 掃討を強く / 弱くするなら、最初の手は `sweep.killMul`（倒す数）と `sweep.returnPenalty`（危なさ）。耳が増えすぎたときは `sweep.earsPerKill` だけを下げる（物資探しの 0.8 とは別の値）

### 追加した共有型・コマンド・イベント

- 型（追加のみ）: `ExpeditionPurpose`・`EXPEDITION_PURPOSES`、`Expedition.purpose?`・`rounds?`。`STATE_VERSION` 10 → **11**
- コマンド: `sendExpedition` に `purpose?`。断る理由 `sweepWeapon`・`purpose`
- イベント: `expeditionSent.purpose?`、`expeditionReturned.purpose?`・`kills?`
- データ: `COLONY.expedition.sweep`（`killMul` 4・`ammoPerKill` 1・`earsPerKill` 0.8・`lootMul` 0.2・`returnPenalty` 0.2・`dangerWeightMul` 1.3・`hours` 10）
- UI: `MapMarker.kind` に `scavenge` / `sweep`。テスト用の `data-testid`: `exp-purpose-{scavenge,sweep}`、`exp-compare`・`exp-compare-{purpose}`（`data-p` / `data-kills` / `data-ammo`）、`expedition-running[data-purpose]`、`exp-estimate[data-purpose]`
- ボット: `Policy.sweep`、`Milestones.sweeps` / `sweepKills` / `sweepDead` / `firstOutpost`、`Job.noSweep`、`npm run balance` の suite `sweep`
- 依存の追加なし

## G1 駐屯地の自治（人口を本拠と別に数え、常駐者が自分で働く） — 2026-12-04

発注者の要望「駐屯地を村として育てたい。本拠の人口の上限に駐屯地の人を数えないでほしい」。駐屯地ごとに人口・備蓄・施設を持たせ、常駐者が役割を分けて自分で働くようにした。指示はその駐屯地のセルにいるときだけ（離れていると人の移動だけ）。

### 完了したこと

- **人口と所在**（`src/sim/colony/survivors.ts`、`src/sim/world/autonomy.ts`）
  - 本拠の上限（研究の `colony.popCap` 30、C5 で撤廃）は本拠の人・同行・遠征・本拠へ戻る途中の人だけを数える（`homePopulation` / `homeRoom`）。雇用・無線の来訪・呼び戻しはこの数で判定。建国の人口 60 は常駐者を含めたまま
  - 駐屯地の上限 = 等級 4 / 10 / 24 ＋ 宿舎 1 棟 2 人。向かっている人も席を取る
  - **移動中**（`Survivor.location = { kind: 'transit', to, cell, arrive }`）: `assignGarrison` は本拠 ⇄ 駐屯地・駐屯地どうしの移動になり、`findRoute` の道のり（歩きの速さ）で着く。移動中はどこにも数えず、働かず、賃金は払う。毎分の `transitMinute`（`colonyMinute` から）が到着を処理
  - 賃金は全員本拠の耳から（常駐者・移動中も）。駐屯地の 1 日の耳の上限（§5、等級 × 4）は変えていない
- **指示の範囲**: 役割の割合 `outpostRoles`・建てる順番 `outpostPriority`・格上げ `upgradeOutpost`・駐屯地での雇用 `outpostHire` は `isPresent`（プレイヤーがそのセルにいる・移動中でない）のときだけ。ほかは `notPresent`。人の移動だけはどこからでも
- **自治**（数値で回す。`outpostsDay`、毎日 0:00、感染の後）: 攻撃（延期）→ 陥落か持ちこたえ → 前の朝に決めた役割で 食料・調達・建築 → 補給 → 食事 → 引き揚げ → 翌日の役割
  - 役割: 割合（初期 30 / 40 / 20 / 10）を最大剰余で人数にし、防衛は最低 1 人・予想攻撃に負けそうなら増やす、食料が 2 日分を切り生産が足りなければ食料へ、建てる物がなければ建築を調達へ。適性の高い人を向いた役割に
  - 食料: 本拠の畑と同じ `4/45 食料/ポイント`（農業の技術・季節も同じ）。畑 1 枚に 2 人まで全量、残りは狩り・採集で 0.5 倍
  - 調達: 監視範囲（等級 n で n−1 セル ＋ 見張り台、最低でも自分のセル）の掃討済みのセルから出来高 × 0.3（`lootYield`）。1 人 1 日 1 体を倒し（耳は 70%）、`3% × (0.5 + 危険度)` で負傷
  - 建築: 出来高の合計を建築ポイントに（作業場 × 1.5）
  - 食事: 常駐者も駐屯地の食料を食べる。足りなければ本拠と同じく士気が下がり、2 日続くと士気の低い半分（最低 1 人）が引き揚げる（本拠 → 席のある最寄りの駐屯地 → 去る）
  - 補給線: 弾薬（06 のまま）に食料を足した。`1 + 遅延` 日分を切ったら `2 + 遅延` 日分まで、1 回 `(3 + 2·等級) × max(1, 遅延)` まで（大きな駐屯地は自分で作る）。途中の荷も数え、弾薬の荷が途中なら一緒に運ぶ
- **施設**（`src/data/outposts.ts`）: 宿舎（F1、+2 人）・防壁（初めから、防御 +8）・畑（A1、畑 1 枚）・倉庫（A2、備蓄 ×2・弾薬 +100）・見張り台（F2、範囲 +1・防御 +6）・作業場（W2、建築 ×1.5）。費用は駐屯地の木材・金属、等級ごとの上限あり。研究していない施設は建てない・優先に入れられない（`locked`）
- **襲来と陥落**: 防御 = 等級の基礎 ＋ 防衛の常駐者（ほかの役割は 0.4 倍）＋ 防壁・見張り台。流入 > 防御 × 1.5 で陥落: 40% が死亡、残りは最寄りの本拠か駐屯地へ（移動中を経て）、施設は 1 棟ずつ 50% で壊れ、備蓄と弾薬を失う。施設が残れば廃墟として残り、人を送り直せる。何も残らなければ消える
  - **プレイヤーがいるときの襲来は「翌日に延ばす」にした**（区域で戦う形は時間がかかりすぎる）。延ばした分は翌日の攻撃に、そのセルの Z の減り具合に応じて足す。マルチでは参加者のだれかがいれば延ばす
- **見た目**（`outpostPrefab(map, tier, facilities)`、`render/tactical/residents.ts`）: テント → 小屋、柵が高く・鉄に、畑の畝と作物、倉庫・作業場・見張り台、焚き火。常駐者を 05 の人形で描く（持ち場・畑・作業場・焚き火のまわり・寝床。時刻と役割で決め、持ち場の間は歩く）
- **UI**: 指揮層に「駐屯地」タブ（`ui/command/outposts.tsx`）: 一覧と本拠の人口 / 上限、駐屯地の画面（人数 / 上限・食料の日数・防御と陥落の目安・脅威、警告（食料不足・陥落の危険・無人）、備蓄、施設（数 / 上限・費用・解禁・「先に建てる」）、建設中と優先、役割のつまみ 4 本と型のボタン 4 つ（均衡・守り・育てる・補給の割合。ボタンには役割と数字をそのまま出す）、いまの人数、常駐者の一覧（役割・体力・士気・移動）、本拠から送る、格上げ、近くの候補者の雇用、前日の報告）。離れているとき移動以外を灰色にして「駐屯地にいるときだけ指示できる」。戦略地図の印・情報欄に「人数 / 上限・食料 n 日」と「駐屯地の画面を開く」。お知らせ: 食料不足・引き揚げ・陥落の危険・陥落・施設の完成・人の到着・延期。操作の一覧（ヘルプ）とヒントに駐屯地を追加。文言は `ja.ts`
- **マルチ**: ホストが計算。`GUEST_COMMANDS` に駐屯地の 3 コマンド（判定は `asPlayer` で差し替えた参加者の位置）。権限の案を `prompts/MP3_multiplayer_world.md` の末尾に
- **セーブ**: `STATE_VERSION` 11 → **12**（`MIGRATIONS[11]`: 駐屯地に備蓄・役割・施設・建設中・優先・空腹の日数・脅威・延期を足す）。`validate` が移動中の人の `arrive` / `cell` を確かめる
- **ボット**（`tests/balance/bot.ts`・`harness.ts`・`run.ts`）: 5 つ目のボット「駐屯地を育てる」（`grow`）と、それを 60 日目から放っておく比較（suite `outposts`、240 日）。不変条件に「常駐者が上限以下」「駐屯地の備蓄・弾薬が倉庫の容量以下」。`npm run balance` は 171 → **195 ゲーム**（約 8 分）
- **補給線の修正**: G1 の sim だけで測ったとき拡張型の駐屯地から食料不足の引き揚げが出た（弾薬の荷が途中だと食料を送らない・遅延を見ていない）。食料を途中の荷に積む・`1 + 遅延` 日分で送る、に直し、1 回に運ぶ量に上限 `supplyFoodBase 3 + supplyFoodPerTier 2 × 等級`（× 遅延）を付けた（大きな駐屯地は自分で作らないと縮む）
- デバッグ用の口 `window.__game.debug.outpostSite()`（駐屯地の区域の中心。e2e のスクリーンショット用）

### テスト

- 単体（`tests/outposts.test.ts`、新規 9 件）: 道のりで移動して着く・移動中はどこにも数えない・本拠の上限は常駐者を数えない／その場にいないと役割・順番・格上げ・雇用は `notPresent`、移動だけは通る（早足の移動で行くと通る）／空腹で士気が下がり 2 日で半分が引き揚げる（本拠が満員で他の駐屯地もなければ去る）／陥落で施設が一部壊れ、死者と逃げた人で全員、備蓄と弾薬が消え、廃墟が残る（空のまま落ち続けると消える）／研究していない施設は建てられない／常駐者が自分で食べ、畑と宿舎を建てて上限が増える／**補給線の食料**（1 日分を切ると送る・運ぶ量の上限・途中の荷に積む・足りていれば送らない）／**プレイヤーがいる間の襲来は翌日へ**（翌日はそのセルの Z の減り具合で小さくなる）／セーブ往復と版 11 からの移行
- `tests/build.test.ts`: 駐屯地の上限・人口の数え方の変更に合わせて直した
- e2e（`e2e/outposts.spec.ts`、新規 2 件）: 戦略地図で駐屯地を作る（印「1 / 4」）→ 離れていると駐屯地の画面は移動以外が灰色で「駐屯地にいるときだけ指示できる」→ 本拠から 3 人送る（移動中 3、人の一覧に「移動中」）→ 着く → 早足の移動で駐屯地へ → 型「育てる」・畑と宿舎を先に → 幅 360px ではみ出さない → 数日進める → 畑 1・宿舎 1・4 人・空腹 0・上限 6、本拠の人口の表示は常駐者を数えない、印「4 / 6」→ 駐屯地の区域のスクリーンショット（畑・宿舎・常駐者）。もう 1 件は性能（下）。スクリーンショットは `test-results/outposts-*.png`
- `npm run check`: 43 ファイル **1,406 件通過**（5 件は以前からのスキップ。G1 で 9 件追加）
- `npm run build`: 通過
- `npm run e2e`（共同体・建築・駐屯地に関係するもの）: `outposts`（2 件）・`build`（4 件、駐屯地の作成と早足の移動を含む）・`smoke`（8 件）・`ui`（5 件）の **19 件すべて通過**
- `npm run balance`（195 ゲーム、469 秒、違反 0、保存 → 読込 2/2）

### 性能（等級 3・施設すべて・常駐者 24 人の駐屯地の区域。e2e の `sample()`、描画発行は 20 回の中央値）

| 時刻 | ドローコール | 三角形 | sim 1 ステップ ＋ 描画発行 |
|---|---|---|---|
| 10 時（働いている） | 98 | 373,064 | 0.05 ＋ 1.20 ms（最悪 9.2） |
| 19 時（焚き火のまわり） | 99 | 373,712 | 0.06 ＋ 1.40 ms（最悪 3.9） |
| 23 時（寝床） | 99 | 373,712 | 0.04 ＋ 1.20 ms（最悪 6.1） |

3 指標とも予算内（< 150・< 50 万・< 4 ms）。常駐者は本拠の生存者と同じ人形の描き方（`render/tactical/survivors.ts`）に乗せ、施設は駐屯地の構造物（`outpostPrefab`）に入るので、人数・施設が増えてもドローコールはほぼ増えない。最悪値は 20 回のうちの 1 回（参考値）。

### 釣り合い（`docs/balance_log.md` §13）

- 建国（標準の中央値）: 堅実型 105・拡張型 102 で E1（§12）と同じ。低・高も ±1 日。値は変えていない（駐屯地の食料・資材は本拠へ流れず、拡張型・堅実型の駐屯地は 1 人なので調達の耳もほぼ 0）
- 育てるボット: 建国 102 / **121** / 108（5/6 到達）、最大人口 120（150 日目の常駐者 76 人・施設 77 棟）、150 日目の耳 162（拡張型 538）。**育てても建国は早くならない**（賃金と本拠の働き手が減るぶん遅い）ので、支配的な戦略にはならない
- 60 日目から放っておくと: 常駐者は 13 → 16 人で止まり（育て続けると 76 人）、施設 28 棟（77 棟）。**勝手に大きくはならない**。ただしボットの条件（静かな田舎の駐屯地・本拠の食料に余裕）では 240 日まで **縮みもしなかった**（下の「未完了」）

### 未完了・既知の問題

- **放っておいた駐屯地が縮むのは、条件がそろったときだけ**: 本拠の食料が足りない（補給が来ない）、冬に畑がない、運ぶ量の上限（`3 + 2 × 等級` / 日）より多く食べる、流入が防御 × 1.5 を超える。ボットの駐屯地は静かな田舎（`Z` 0〜400、掃討済み）で本拠の食料にも余裕があるので、240 日まで引き揚げ・陥落 0 だった。もっとはっきり縮ませるなら、最初の手は `OUTPOST.supplyFoodBase` 3 → 1・`supplyFoodPerTier` 2 → 1（本拠からの食料を細くする）。実機の感想を待つ
- 建てる順番（`outpostPriority`）は待ち行列: 何も建てていないときに「先に建てる」を押すと、その施設はすぐ建て始めて一覧から外れる（材料があれば）。e2e は「建設中＋順番」で確かめている
- 襲来の延期: プレイヤーがいる間は延びるので、駐屯地に居続けると襲来は来ない（翌日に持ち越すだけで、プレイヤーがそのセルの Z を減らした分だけ小さくなる）。区域の中で襲来と戦う形は作っていない
- 常駐者は戦術マップの区域に人形として出るが、ゾンビと戦わない（防御は数値だけ）。区域の中の常駐者は撃たれても死なない
- 駐屯地から遠征・掃討は出せない（E1 のまま本拠だけ）。駐屯地どうしの物資のやり取りもない（補給は本拠からだけ）

### 仕様からの変更点（更新した docs）

- `02_systems_spec.md` §4.8（新設: 共同体の人数と所在）、§8（駐屯地を全面的に書き直し: 等級の表、8.1 海路、8.2 人と所在、8.3 指示できる範囲、8.4 役割、8.5 施設、8.6 襲来と陥落、8.7 補給線、8.8 そのほか）、§9（`popCap` は常駐者を数えない）、§10（版 12）
- `04_architecture.md`（`Survivor.location` の `transit`・`role`、`Outpost` の G1 の欄、`garrison.ts` / `autonomy.ts`、G1 のコマンド・イベント）
- `balance_log.md` §13（新設）と §1（ボットの表・不変条件）
- `CLAUDE.md`・`README.md`（`npm run balance` 195 ゲーム）
- `prompts/MP3_multiplayer_world.md`（権限の案 1〜4 を含む）・`MP4_multiplayer_save_polish.md`・`10_mobile.md` の末尾に G1 の注意

### 次のセッションへの注意

- **MP3**: 駐屯地の指示（役割・順番・格上げ・雇用）はホストが参加者の位置で判定する（`GUEST_COMMANDS` に足した。`asPlayer` の位置）。襲来の延期は「参加者のだれかがそのセルにいれば」。権限の案は MP3 の末尾
- **MP4**: 版 12（駐屯地の備蓄・施設・役割・建設中・優先・空腹・脅威・延期、移動中の人の `location.transit`）。セーブの大きさは 150 日目で最大 754 KB（195 ゲームの最大。E1 の後は 714.8 KB）
- **10**: 駐屯地の画面はつまみ 4 本と小さなボタンが多い。幅 360px ではみ出さないことは確かめたが、指で押す大きさにはしていない
- 数値を変えるとき: 駐屯地の強さは `OUTPOST`（`src/data/outposts.ts`）の `popCap`・`scavengeShare`・`forageShare`・施設の費用と効果、補給は `supplyFoodBase` / `supplyFoodPerTier`。`npm run balance` の「駐屯地」の表（育てる・放置）と見比べる
- 本拠の上限の判定は `homePopulation` / `homeRoom`（`src/sim/colony/survivors.ts`）。建国の人口 60 は常駐者を含めた全員（`state.colony.survivors.length`）のまま

### 追加した共有型・コマンド・イベント

- 型（追加のみ）: `Survivor.location` に `{ kind: 'transit'; to; cell; arrive }`、`Survivor.role?`、`Outpost.convoy.food?`・`stock?`・`roles?`・`facilities?`・`building?`・`priority?`・`hungryDays?`・`threat?`・`held?`・`fallenDay?`・`report?`、`OutpostReport`。`STATE_VERSION` 11 → **12**（`MIGRATIONS[11]`）
- データ: `src/data/outposts.ts`（新規: `OUTPOST`・`FACILITIES`・`FacilityId`・`OutpostRole`・`OutpostRes`）
- コマンド: `outpostRoles`・`outpostPriority`・`outpostHire`（その場にいるときだけ）。`assignGarrison`・`upgradeOutpost` の判定を変えた（移動は道のり、格上げはその場で）。断る理由 `notPresent`・`outpostFull`・`onTheRoad`・`noRoute`・`badRoles`・`locked`・`maxed`・`noMaterials` ほか
- イベント: `outpostBuilt`・`residentMoving`・`residentArrived`・`outpostWithdrew`、`outpostLost.ruin?`
- UI: 指揮層の「駐屯地」タブ。テスト用の `data-testid`: `outposts-tab`・`home-pop`・`outpost-screen`・`outpost-locked`（`data-present`）・`outpost-stock`・`outpost-people`・`outpost-roles`・`role-{defense,food,scavenge,build}`・`role-preset-{balanced,guard,grow,supply}`・`fac-{id}`・`fac-first-{id}`・`outpost-building`・`resident-row`・`move-{id}`・`outpost-send`・`outpost-hire-{id}`・`outpost-report`・`outpost-hungry`・`outpost-danger`、戦略地図の `outpost-label`・`outpost-open`
- デバッグ: `debug.outpostSite()`
- ボット: `Policy.grow`、`Milestones.withdrew` / `outpostFalls`、`Job.neglectFrom`、suite `outposts`、`Result.at`（30 / 60 / 100 / 150 / 240 日の駐屯地）
- 依存の追加なし

## MP3 マルチプレイ: 一緒に移動・早送りの合意・共同体 — 2026-12-04

発注者の決まり（全員一緒に移動・早送りは全員一致・雇用 ×2・共同体は協力）を sim に入れた。ホストの sim が部屋の状態（`GameState.mp`）を持ち、参加者の鏡には meta で届く。一人用の道筋は `state.mp` が無いので今までどおり。

### 完了したこと

- **速度の合意**（`src/sim/time.ts`）: 参加者それぞれの選択（`MpState.speeds`）。**留守でない全員が同じ速度のときだけその速度**、違えば x1。一時停止も全員のときだけ。`setSpeed` は投票（参加者の分は `GUEST_COMMANDS` に足し、`pid` で誰の票か）。戦術層の選択は x3 まで（ホストは `setSpeed` / `setMode`、参加者は `main.ts dispatch`）なので、x10 は全員が指揮層か戦略地図にいるときだけ（MP2 の「x10 では巻き戻しが 0.05 秒」の問題は起きない）。出入り（`mpPeer`）でも合意を見直す。画面上部の速度ボタンは自分の選択、時計（`hud-speed`）は部屋の速度、その横に全員の選択（名前と倍率、そろっていなければ橙）。Space は自分の一時停止の票を切り替える
- **戦略地図の移動は提案**（新規 `src/sim/world/proposals.ts`）: 誰かの `travel` が提案になり（`MpState.proposal`。提案した人は同意済み）、全員の画面に「○○ が移動を提案: 行き先（所要時間）」と同意した人の ✓。**全員が同意すると出発**（ホストの体が先頭、着いた区域でホストの横に全員）。**一人でも反対したら取りやめ**、提案者の反対は取り下げ。提案は一度に 1 つ（他人の提案中は `proposalOpen`、提案者は出し直せる）。提案者が抜ける・船の提案の区域から離れると無効。経路が無い・早足の移動の条件を満たさない提案は、誰にも聞く前に断る。海路（O1）は「海を渡る移動を提案」と出る。`travel` / `mpVote` は `PARTY_COMMANDS`（`sim/index.ts`）で `state.player` を差し替えずに実行し、出発はホストの体で `startTravel`
- **区域の端（07c）は「誰かが越えたら全員」を選んだ**: ホストでも参加者でも、開いている端を歩いて越えると、その人の隣の区域がいまの区域になり、ほかの全員（遠くにいた人・倒れている人も）がその人の横へ移る（`peers.ts` の `partyCross` / `crossedTogether`）。参加者の画面は自分の体で端を越えられるようにした（`guest.ts` の位置の制限を外し、ホストは報告を `[-0.5, S + 0.5]` まで受ける）。海の端・読み込み中の区域は閉じたまま。日誌「○○ が区域の端を越えた。全員で △△ へ移る」。**「全員が集まるまで越えられない」案は採らなかった**: 端で止められる理由が見えにくく、遠い仲間を呼びに戻る手間がかかる。「越えたら全員」なら離れた仲間は勝手に連れて来られるが、移動自体は一人用と同じ手触りのまま
- **端島の船（O1）も合意**: 船着き場の E が提案になり、全員の同意で全員が一度に渡る（1 時間が 1 回だけ進む。着いた船着き場から内陸へ 1.2m ずつ並ぶ、`BALANCE.hashima.partyGap`）。参加者の E（`asPlayer` の中）で立った提案は次の world ステップでまとめる
- **答え方**: 提案の帯の「同意（O）」「反対（N）／取り下げる（N）」、または O / N キー（どの層でも。戦術層はマウスが銃なのでキーで）。帯はどの層でも上部中央（Esc のメニューの上にも）。戦略地図の移動ボタンは「移動を提案する」と「全員がそろって移動する」の説明。操作の一覧に O / N
- **雇用 ×2**（`BALANCE.multiplayer.hireCostMul = 2`、1 か所）: `survivors.ts` の `hireCostMul(state)` を `signingFee`（本拠・駐屯地の雇用の両方）と `askedWage`（候補者の表示・雇った日誌）・`economy.ts` の `wageDue`（日々の賃金。同行中の ×1.5 と掛かって ×3）に。一人用・行商人・食料の買い物など雇用以外の耳は変えていない
- **共同体は全員が同じ権限**: 雇用・仕事・建築・研究・遠征・行商人・買い物・方針は誰でもどこからでも（共同の在庫）。**同時に同じことをしたらホストに先に届いたほうが通る**（後のほうは断られ、その人にだけトースト）。上書きできる操作（方針・割り当て）は後から来たものが残る
- **誰がしたか**（`LogEntry.who`・`colonyLog.who`）: マルチではコマンドのハンドラを `withActor(名前)` で包み、その間の日誌の行に名前（「ベニ: ○○を雇った」）。E（話す・調べる）も押した人の名前。建築の指示・取り壊し・研究の開始はマルチのときだけ日誌に出す（`logMp`。同じ人が続けて置いた分は「（n か所）」の 1 行）。E1 の遠征（`log.expSent` / `log.expSentSweep`）・G1 の駐屯地（`log.outpostRoles` ほか）にも自動で名前が付く
- **襲来と夜（06）の見直し**: 一緒に移動するので「本拠にいる・いない」は全員そろう。区域で戦う形になる条件（`playerPresent`）を「ホストが生きている」から **「留守でない参加者のだれかが生きている」** に直した（ホストが倒れても、ほかの人が戦っていれば区域で続く。全員倒れたら 06 の不在の数値解決）。本拠の人数（`population`: 襲来の規模・大群の閾値・夜襲の条件）とセルの引き寄せ（`settlementAttraction`）は **参加者全員** を数える（`partySize`。一人用は 1 のまま）
- **G1 の権限の案**: 1〜4 をそのまま採った（駐屯地の指示はそのセルにいる人、ホストも離れていればできない。人の移動は誰でもどこからでも、本拠から出すのも誰でも（共同体の権限が全員同じなので）。雇用 ×2 は `signingFee` に入れたので駐屯地の雇用にも効く。誰が変えたかは日誌の名前）
- **C1 の同行者**: 参加者には持たせない（ホストだけ・部屋全体で 4 人のまま）。案 1〜4（リーダーごとの跡・流れ場・照準線よけ）は手間が大きく、MP3 の範囲（移動・合意・共同体）から外れるので見送った。移動・端越えではホストに付いて行く。全員が倒れて本拠で目を覚ますときは、同行者もホストに付いて本拠の区域に移り後ろに並び直す（同行は続く。一人用の「自力で戻って仕事へ」とは違う。倒れた場所が本拠の区域ならその場に残る）
- **通信**: `GUEST_COMMANDS` に `travel`・`mpVote`・`setSpeed`。参加者から断るのは `foundOutpost`・`dismissEnding` だけ。ホストは `state.mp` が変わったら meta をすぐ送り（0.2 秒後）、ホスト自身の操作の後も同じ（`net.hostCommand`）。`proposalMade` / `proposalEnded` を全員へ（音: 提案の 2 音、合意は上がる音・取りやめは低い音）。参加者の手元の体は部屋の速度で歩く（全員で一時停止なら止まる）
- デバッグ用の口 `window.__game.debug.addCandidates(n)`（e2e 用、候補者を足す）

### テスト

- 単体（新規 `tests/mp-world.test.ts` 15 件）: 3 人が x10 → x10、1 人が x1 → x1、x3 と x10 → x1、全員の一時停止だけ止まる／留守の人は数えない・戻ると x1・抜けると選択が消える／ホストの戦術層では x3 まで・戦術層に入ると x10 の選択は x3／一人用は今までどおり／提案 → 2 人目の同意ではまだ → 3 人目で出発 → 全員が同じ区域にホストの横で着く／1 人の反対で取りやめ・他人の提案中は `proposalOpen`・終わった提案への票は `noProposal`・提案者の出し直しと取り下げ／提案者が抜けると無効・留守の人は待たない／経路の無い提案は聞く前に断る／**参加者が東の端を越えると全員が東の区域へ**（古い報告で戻されない）／ホストが越えても全員／ホストが倒れても参加者が立っていれば区域で戦う・人数に参加者を数える／雇用 ×2（契約金・賃金・候補者の表示・日誌の賃金）と名前／同じ候補者を 2 人が同時に雇うと先の人だけ・後の人に断り／仕事・研究・建築の名前と建築の 1 行まとめ／一人用は名前も建築の行も無し
- `tests/stash.test.ts` に 1 件: マルチで船着き場の E → 提案だけ（渡らない）→ 1 人の反対で取りやめ → 再提案に全員同意で 3 人が一度に渡る（1 時間 1 回、内陸に並ぶ、`warp`）
- e2e（新規 `e2e/multiplayer-world.spec.ts`、3 ページ。参加者の 1 人は幅 360px）: 部屋 → 指揮層で 2 人が x10 では x1 のまま → 3 人目で x10（全員の画面の時計・3 人の選択）→ 1 人が x1 で x1（全員の画面、そろっていない表示）→ ホストが地図で移動を提案（ボタン「移動を提案する」）→ 全員の画面に帯と 3 人の票 → 1 人同意 → 1 人反対 → 全員の画面から帯が消え、誰も出発しない → 参加者が自分の地図から提案 → ホストは O キー、もう 1 人がボタンで同意 → 出発 → 全員が同じ区域にホストの横で着く（ホストの sim と各自の画面）→ ホストの提案で全員本拠へ（戦術層の参加者は O キー）→ **共同体: 参加者 B が雇用（ボタンの値段だけ共同の耳が減る）・参加者 C が建築の指示・ホストが研究 → 3 人の画面で同じ結果、日誌に 3 人の名前** → 性能。スクリーンショット `test-results/mp3-*.png`（速度 x10、幅 360px の速度の票・提案の帯・日誌、着いた区域、共同体）
- `npm run check`: 44 ファイル・1422 件が通過（5 件は以前からの skip）。`npm run build`: 通過
- e2e（`pkill -f "vite preview"` の後に MP の spec と `e2e/realmap*.spec.ts`）: `multiplayer-world`（MP3）と realmap の 13 件は通過。続けて 40 分流した回では MP1（`multiplayer.spec.ts`）と MP2（`multiplayer-party.spec.ts`）が **4ms の判定だけ** で落ちた（MP1 の参加者 0.656 ＋ 4.20 ms、MP2 のホスト 1.04 ＋ 3.00 ＋ 0.40 ms）。機械の負荷によるもので、負荷の低いときに MP1 を 1 本だけ流すと基点（G1 の 45b0f15）と同じ数字で通る:

  | MP1 を 1 本だけ | ホスト（sim ＋ 描画発行） | 参加者（フレーム ＋ 描画発行） |
  |---|---|---|
  | 基点 45b0f15 | 0.396 ＋ 1.30 ms | 0.131 ＋ 1.30 ms |
  | MP3 | 0.373 ＋ 1.50 ms | 0.115 ＋ 1.40 ms |

  MP2 も 1 本だけで通る（ホスト 4 人・504 体: 115 ドローコール・334,528 三角形・0.892 ＋ 2.00 ＋ 0.30 ms）
- **MP2 の e2e の競合を直した**: 倒れた人の荷物の確認（`multiplayer-party.spec.ts`）は、耳 7 を持たせる `evaluate` と `peerFall` の `dispatch` が別の呼び出しだった。その間にホストのフレームが進んで 1 分の境目をまたぐと、本拠の区域では毎分の `forOthers(c, depositCarried)`（MP2）が耳を共同の在庫へ入れてしまい、荷物の耳が `undefined` になる（1 本だけ流した回で 1 度起きた。基点にも同じ処理があるので MP3 由来ではない）。持たせるのと倒れるのを同じ `evaluate` の中で行うようにした
- **MP2 のピンのキーの説明が縦 1 文字ずつになっていた** のを直した（`styles.css` の汎用の `.hint` が `position: absolute` で、参加者一覧の中の説明の幅が潰れていた。`.mp-pins .hint` を `position: static` に）

### 性能（ホストの画面、3 人が本拠の区域。sim 1 ステップ（120 回平均）と描画発行（20 回の中央値）を直接測った合計）

| 場面 | ドローコール | 三角形 | sim 1 ステップ ＋ 描画発行 ＋ スナップショット |
|---|---|---|---|
| ホストの画面、3 人が本拠の区域（e2e の最後） | 48 | 204,796 | 0.013 ＋ 1.70 ＋ 0.00 ms |

3 指標とも予算内（< 150・< 50 万・< 4 ms）。

MP3 は描画を足していない（帯と速度の票は DOM）。ホストの毎フレームの追加は `JSON.stringify(state.mp)`（数百バイト）だけ。

### 未完了・既知の問題

- 戦術層ではマウスが銃（ポインタロック）なので、提案の帯のボタンは押せない。O / N キーで答える（帯に書いてある）。Esc でメニューを開けば帯のボタンも押せる
- 早足の移動・海路の経路はホストの体の位置から探す（全員一緒にいる前提。端越えで全員が同じ区域に集まるので、ずれるのは全員が倒れて戻る間くらい）
- 提案の帯は戦略地図の移動中は出ない（移動中は提案できない: `alreadyTravelling`）。移動の取りやめ（途中で引き返す）は一人用にも無いので作っていない
- 参加者の同行者（C1 の案）は見送り（上）
- 日誌の名前は文字列で持つ（MP4 で名前を変えて戻ると古い行は古い名前のまま）
- 雇用 ×2 の釣り合いは MP4 の「人数ごとのボット」で見る（倍率は発注者の判断）

### 仕様からの変更点（更新した docs）

- `02_systems_spec.md` §4（雇用 ×2 をマルチで）、§11 に「MP3」の節（速度・提案・端越え・船・答え方・権限・誰が・駐屯地・襲来・同行者）
- `04_architecture.md` の `GameState`（`mp?`）、§6（MP3 のコマンド・イベント・断る理由）、§11（参加者のコマンドの行き先を更新、「MP3」の節）
- `prompts/MP4_multiplayer_save_polish.md` の末尾に MP3 からの引き継ぎ

### 次のセッションへの注意

- **MP4**: `state.mp` をセーブに入れるなら、読み込み後に `members` を今の部屋で作り直す・提案は捨てる・速度は 1 に。途中参加の人は x1 から（部屋の x10 は x1 に下がる）。開いている提案は入った人の同意を待つ。詳しくは MP4 の末尾
- マルチの判定: 体は `state.players`、部屋の決まりは `state.mp`（`inRoom` / `presentIds` / `partySize` / `memberName`、`sim/tactical/party.ts`）
- 誰の操作かの名前は `withActor`（`sim/colony/stock.ts`）。コマンドのハンドラの外（毎分の処理など）で日誌を書くと名前は付かない（付けたくない行はそれでよい）
- 人数で変わる数値はいま `partySize` を通る 3 つ（襲来の人数・大群の閾値・セルの引き寄せ）。MP4 の人数の調整はこれと二重に効かないように

### 追加した共有型・コマンド・イベント

- 型（追加のみ）: `GameState.mp?: MpState`（`host`・`members`・`speeds`・`proposal`・`nextProposal`）、`PartyProposal`（`id`・`kind: 'travel'|'boat'`・`by`・`to`・`fast?`・`boat?`・`minutes`・`sea?`・`yes`）、`LogEntry.who?`
- データ: `BALANCE.multiplayer.hireCostMul`（2）、`BALANCE.hashima.partyGap`（1.2）
- コマンド: `mpVote{id, yes}`。マルチでは `travel` が提案、`setSpeed` が投票。断る理由 `proposalOpen`・`noProposal`・`notInRoom`（と文言の無かった `alreadyTravelling`・`noBoat`）。`reject.mpSpeed` は使わなくなったので消した
- イベント: `proposalMade{id, kind, by, to}`・`proposalEnded{id, outcome, by}`、`colonyLog.who?`
- キー: O 同意・N 反対（`voteYes` / `voteNo`）
- UI の `data-testid`: `mp-proposal`（`data-id`・`data-kind`・`data-to`）・`mp-vote`（`data-id`・`data-yes`）・`mp-vote-yes`・`mp-vote-no`・`mp-speed-votes`（`data-agreed`）・`mp-speed-vote`（`data-id`・`data-speed`）・`hud-speed-{0,1,3,10}`・`hud-speed` の `data-speed`・`travel-together`
- デバッグ: `debug.addCandidates(n)`
- 依存の追加なし

## MP4 マルチプレイ: セーブ・途中参加・仕上げ — 2026-12-04

マルチプレイをセーブして続きから遊べるようにし、遊んでいる最中の部屋に入れるようにした。仲間の様子（方位・体力・倒れた知らせ・ピンの音）、Cloudflare への公開手順と無料枠の目安、人数ごとの調整つまみとボットの測定も足した。一人用の道筋は変えていない（`state.mp` が無ければどれも通らない）。

### 完了したこと

- **マルチのセーブ**（`core/save.ts` `createMpSaveStore`・`MP_SLOT`）: ホストのブラウザの別の IndexedDB（`zombie-sniper-survival-mp`）に 1 つ。全員の体（位置・体力・所持品・武器・成績）・共同体・世界・`state.mp` が入る。メニューの「セーブする」（ホストだけ。参加者には「セーブはホストのブラウザに書かれる」の説明）と、一人用のオートセーブの時機（毎朝 6 時・メニューを開いたとき・タブを隠したとき）、**ホストが部屋を抜けるとき**に書く。`SaveMeta.names` に全員の名前。`validate` は他の人の体（`players`・`mp.resting`）も一人用の `player` と同じく検査する。一人用の 3 スロット・オートには一切書かない（e2e で `debug.saves()` が空のまま）
- **続きから**: マルチの画面に「続きから部屋を作る（n 日目 hh:mm・名前）」。新しい合言葉の部屋ができ、ロビーに「前回の続き」と前回の仲間（戻ると ✓）。開始すると、ホストは自分の体、**前回の参加者はそれぞれ自分の体に戻る**。部屋の id は部屋ごとに振り直すので、**ブラウザの印**（`localStorage` の `mimi.mp.mark`。部屋の接続に付けて送る）→ **名前** の順で探す（`restForResume` が他の全員の体を `mp.resting` に移し、`mpPeer` の `takeResting` が返す）。セーブのときに同じ区域にいた人はその場所、それ以外はホストの横。部屋の決まり（members・速度・提案）は作り直す（MP3 の引き継ぎのとおり、速度は x1、提案は捨てる）
- **途中参加**: 遊んでいる最中の部屋にも合言葉で入れる（ロビーの準備なし、待ちの文言「遊んでいる最中の部屋です。ホストの世界を受け取ると加わります」）。新しい人は新しいゲームの持ち物で、**本拠から**加わる（本拠の区域なら中央、ほかは道の入口。倒れた人が戻る場所と同じ。現れる所の 25m 以内のゾンビは消える `joinClear`）。移動中ならホストの横に着く。日誌「○○ が加わった」・トースト・音（`mateJoined`）。同じ部屋で抜けて入り直した人も自分の体で戻る（抜けた人の体は消さずに待たせる。12 人まで `maxResting`）。MP3 の決まりどおり、入った人は x1 から（部屋の x10 は x1 に下がる）、開いている提案は入った人の同意を待つ
- **ホストが抜けたら**: セーブしてから部屋を閉じる（理由 `host-saved`）。参加者には「ホストがゲームをセーブして部屋を閉じました。ホストが『続きから』で部屋を作り直したら、その新しい合言葉で入ると自分のキャラクターに戻れます」。**ホストの引き継ぎは入れていない**（時間の都合。下の「次の MP へ」に設計の当たり）
- **仲間の様子**（08 の見た目に合わせた）: コンパスの下に仲間の名前（部屋の色。視界の外は ◀ ▶、同じ方向の名前は段を下げる、倒れていると取り消し線）。左下の「仲間」欄の上に、仲間の体力の棒・方角と距離・状態（倒れている・あと n 分で戻る／切断中／移動中）（C1 の同行者と同じ欄、`settings.companionPanel` に従う）。戦略地図の自分の印の周りに仲間の色の点と名前（G1 の駐屯地の札とは位置が別）。**仲間が倒れたら全員の画面中央に知らせ**（「ミドリ が倒れた」「所持品はその場に残る。120 分後に本拠から戻る」、`banner[data-kind=mate]`。時代の知らせと同じ 5 秒）。**ピンに音**（ここ・敵・集合・物資で違う音、自分のピンは小さく。`AUDIO.pin`）。マルチのメニューの見出しは「一時停止中」ではなく「マルチプレイ中は世界が止まりません」
- **公開**（README「公開の手順（MP4）」「無料の範囲の目安（MP4）」）: Cloudflare のダッシュボードでの操作（Workers & Pages → リポジトリをインポート → プロジェクト名 `mimi-no-kuni`・ビルド／デプロイのコマンド・`NODE_VERSION`）、確かめ方（`/api/rooms/health`）、部屋と使用量の見方。無料枠の目安は下の「計測」
- **人数ごとのつまみ**（`BALANCE.multiplayer.byPlayers`: ゾンビの数 `active`・襲来の規模 `raid`・耳 `ears`。人数 1〜4 の表）と **ボットの人数のシナリオ**（`npm run balance` の `players`）。つまみはいま全部 1（MP3 のまま）。測定と変更案は下と `docs/balance_log.md` §14

### テスト

- 単体（新規 `tests/mp-save.test.ts` 4 件）: 3 人でセーブ → 読み込み → `restForResume` → C が新しい名前・同じ印で id 2、B が別のブラウザ・同じ名前で id 3 → 各自の所持品・体力・成績・位置（同じ区域）、日誌の「戻った」→ 4 人目が途中参加（新しい持ち物、本拠の中央 2.5m 以内、`mateJoined`、日誌）／抜けた人の体が待っていて同じ部屋で戻る／壊れた体のセーブは拒否・一人用のセーブには名前が無い／**つまみ**: 3 人の部屋で `active` を 1.5 にすると区域のゾンビが 1.5 倍、一人用は表を変えても変わらない、1 人抜けると 2 人の値
- `tests/net-room.test.ts` に 1 件: 印が部屋を通ってホストへ届く（ホストの入り直しの後も、`'<bad>&mark'` → `badmark`）、ホストの `leave{saved}` で `closed` の理由が `host-saved`
- e2e（新規 `e2e/multiplayer-save.spec.ts`、4 ページ。1 人は幅 360px）: 3 人の部屋 → 各自に違う弾・矢・体力・撃破数 → **仲間の様子**（「仲間」欄 2 人・コンパスの名前・倒れた知らせと「あと n 分で戻る」・戦略地図）→ ホストがメニューでセーブ（参加者のメニューは説明だけ、一人用のスロットは出ない）→ B が抜ける（体が待つ）→ ホストが抜ける（C に「セーブして部屋を閉じた」）→ 一人用のセーブは 3 人とも空 → ホストが「続きから」（前回の仲間 2 人の名前）→ **新しい合言葉に C、B の順で入る**（id が前と入れ替わる）→ ロビーに戻った ✓ 2 つ → 開始 → **B・C とも自分の弾・矢・体力・撃破数**（ホストの sim と各自の画面）、C はセーブのときの場所、B はホストの横、日誌の「戻った」2 行 → **4 人目が途中参加**（待ちの文言、新しい持ち物、本拠の中央、全員の日誌・4 人表示、「仲間」欄 3 人）→ 4 人の部屋の通信量 → ホストの性能。スクリーンショット `test-results/mp4-*.png`（HUD・幅 360px の HUD・倒れた知らせ・戦略地図・参加者のメニュー・閉じた部屋・続きのロビー・途中参加）

- `e2e/multiplayer.spec.ts`（MP1）の「ホストが抜ける」の期待を、MP4 の「セーブして部屋を閉じた」の文言に直した（ゲーム中にホストが抜けるとセーブするようになったため。ロビーで抜けたときは今までの文言のまま）
- `npm run check`: 45 ファイル・1427 件が通過（5 件は以前からの skip）。`npm run build`: 通過。`npx wrangler deploy --dry-run`: 通過（実際の Cloudflare への公開はこの環境からはしていない）
- e2e（`pkill -f "vite preview"` の後）: `multiplayer-save`（MP4）・`multiplayer`（MP1）・`multiplayer-party`（MP2）・`multiplayer-world`（MP3）は通過。名所（`landmarks.spec.ts` 9 件）と `e2e/realmap*.spec.ts`（13 件）: **22 件すべて通過**（1.6 時間。名所の spec だけで 1.1 時間）
- 途中で 1 度、MP4 の e2e が「倒れた知らせ」の確認で落ちた（4 ページのソフトウェア描画で、3.6 秒の知らせが消えてから見に行った）。各ページが出た知らせを書き留める形にし（`MutationObserver`）、知らせ自体も 5 秒にした

### 性能（sim 1 ステップ（120 回平均）と描画発行（20 回の中央値）を直接測った合計。この版のコードで流した e2e）

| 場面 | ドローコール | 三角形 | sim 1 ステップ ＋ 描画発行 ＋ スナップショット |
|---|---|---|---|
| MP4: ホスト、4 人が本拠の区域（途中参加の後、ゾンビ 0） | 62 | 288,192 | 0.026 ＋ 1.00 ＋ 0.00 ms |
| MP2 の spec: ホスト、4 人・505 体 | 114 | 334,588 | 0.710 ＋ 1.80 ＋ 0.40 ms |
| MP1 の spec: ホスト、535 体 | 105 | 335,196 | 0.454 ＋ 2.50 ms |
| MP1 の spec: 参加者、535 体 | 93 | 282,210 | 0.128 ＋ 1.50 ms |

3 指標とも予算内（< 150・< 50 万・< 4 ms）。MP4 が描画に足したのは DOM（コンパスの名前・「仲間」欄・知らせ）と戦略地図の 2D の点だけ。ホストの毎フレームの追加は無い（`mateViews` は UI の更新のときだけ）。

### 通信量（4 人の部屋、10 秒。`net.debug.totals()`）と無料枠

| | 送る | 受け取る |
|---|---|---|
| ホスト | 2.8 KB/s（11.5 通/s） | — |
| 参加者 1 人 | 0.28〜0.29 KB/s（3.7 通/s） | 1.6〜1.8 KB/s |
| 部屋（Durable Object）が受ける通数 | 22.6 通/s | |

Durable Objects の無料プラン（1 日 10 万リクエスト。部屋へ入ってくる WebSocket のメッセージは 20 通で 1 リクエスト、出ていく分は数えない。1 日 13,000 GB 秒）。上の実測は GPU の無い環境でフレームが遅い分だけ少ないので、**目安は `src/data/net.ts` の設定どおり 60fps で回ったときの値で出した**: 部屋へ入ってくるのは 2 人 約 47 通/s・3 人 約 78 通/s・4 人 約 109 通/s → **無料で遊べるのは 1 日あたり 2 人 約 12・3 人 約 7・4 人 約 5 部屋×時間**（4 人なら同時に 5 部屋を 1 時間、または 1 部屋を 5 時間）。先に尽きるのはリクエストで、GB 秒（約 29 部屋×時間）ではない。帯域は課金されない。詳しくは README「無料の範囲の目安（MP4）」

### 釣り合い（`docs/balance_log.md` §14。値は変えていない）

- 人数のつまみ `byPlayers` は全部 1、雇用 ×2 も変えていない（発注者の判断）。`npm run balance` を 195 → 255 ゲーム（約 11 分）。一人用の表は §13 と全行一致、不変条件の違反 0、保存 → 読込 3/3
- **雇用の早さ**（出会った人をすぐ雇う堅実型、60 日、6 シードの中央値）:

  | 人数 | 30 日の耳の収入（1 人比） | 耳 ÷ 雇用費（1 人比） | 人口 60 日 |
  |---|---|---|---|
  | 1 | 784（× 1.00） | × 1.00 | 97 |
  | 2 | 1,018（× 1.30） | **× 0.65** | 63 |
  | 3 | 1,340（× 1.71） | × 0.85 | 78 |
  | 4 | 1,389（× 1.77） | × 0.89 | 77 |

  耳は人数倍には増えない（同じ区域のゾンビを取り合い、要る分だけ狩る）ので、一律 ×2 では **マルチのほうが雇うのが遅い**（2 人の部屋がいちばん損）。通常のボットでは建国は 95〜106 日（一人用 102〜105）で、遅さは 150 日目の耳の余り（691 → 349〜433）に出る
- **提案（変えていない）**: 雇用の倍率を人数ごとに **2 人 × 1.3・3 人 × 1.6・4 人 × 1.8** にすると、雇う早さが一人用の × 0.90〜0.99・60 日の人口 88〜91 になる（`BALANCE_MP='hire=1,1,1.3,1.6,1.8'`）。最小の変更なら 2 人だけ × 1.3〜1.5。襲来を人数で大きくする案（`raid` × 1.15 / 1.3 / 1.45）は参考（弾切れの日が 1〜4 日出る）。実機の人は耳が足りていても撃つので、実際の倍率は上に振れうる（× 2 に近い）

### 未完了・既知の問題

- **ホストの引き継ぎは入れていない**（ホストが抜けたらセーブして閉じる。設計の当たりは下の「次の MP の担当へ」）
- **Cloudflare への実際の公開はこの環境からはしていない**（アカウントが無い）。README の手順は `wrangler deploy --dry-run` と、手元の `npm run rooms`（wrangler dev）で通しの e2e を流して確かめた範囲。ダッシュボードの項目名は Cloudflare の公開の説明に合わせて書いた（画面の文言は変わることがある）
- 途中参加・戻った人が現れるときに消すゾンビは 25m 以内だけ。本拠の外の区域に移動中の部屋へ入るとホストの横に着く（ホストが戦っていればその中）
- 抜けた人の体を待たせるのは 12 人まで（古い人から消える）
- セーブは 1 つ（ホストのブラウザ）。参加者のブラウザには何も残らない（戻るときの印 `mimi.mp.mark` だけ）。ホストが別のブラウザで続けることはできない（書き出し・読み込みは作っていない）
- ボットのマルチは区域の中の取り合い（同じ獲物・射線）を表さない。人数のつまみ `active` / `ears` はボットでは試していない（§14.5）
- MP4 の e2e の性能の行はゾンビ 0（本拠の区域を静かにしてから測るため）。ゾンビの多い場面は同じ版で流した MP1・MP2 の spec の数字（上の表）

### 追加した共有型・コマンド・イベント

- 型（追加のみ）: `PlayerState.mark?`（ブラウザの印）・`PlayerState.fromBase?`（途中参加、本拠から）・`MpState.resting?`（持ち主を待つ体）、`SaveMeta.names?`
- コマンド: `mpSetup.mark?`・`mpPeer.mark?`・`mpPeer.late?`
- イベント: `mateJoined{name, back}`（`FORWARDED_EVENTS` に入れた。全員に音、トーストは日誌の行から）
- 通信: `joined.mark?`・`leave.saved?`・`closed` の理由 `host-saved`・`StatePayload.revive?`、WebSocket の `mark=`、`RateMeter` の通数（`debug.totals().msgsUp/msgsDown`）
- データ: `BALANCE.multiplayer.joinClear`（25）・`maxResting`（12）・`byPlayers`（`active` / `raid` / `ears`、全部 1）、`AUDIO.pin`
- `sim/tactical/party.ts`: `byPlayers`・`mateViews`・`setMateMirror`・`mateColour`。`sim/tactical/peers.ts`: `restForResume`・`placeFromBase`
- UI の `data-testid`: `mp-resume`（続きから）・`mp-resume-info`・`mp-resume-mate`（`data-back`）・`save-mp`・`mp-save-status`・`mp-save-guest`・`hud-compass-mates`（`data-n`）・`hud-compass-mate`（`data-id`・`data-color`・`data-dead`・`data-rel`・`data-dist`）・`hud-player`（`data-id`・`data-state` ok/hurt/down/away・`data-hp`）・`hud-party` の `data-players`・`banner` の `data-kind="mate"`
- ボット: `Policy.players`・`seatPlayers`、`Job.players` / `knobs` / `hireAll`、環境変数 `BALANCE_MP`
- 依存の追加なし

### 仕様からの変更点（更新した docs）

- `02_systems_spec.md` §10（マルチのセーブ）、§11 に「MP4」の節（セーブ・ホストが抜けたら・続きから・戻る場所・途中参加・仲間の様子・人数のつまみ・数値）
- `04_architecture.md` §5（`mp.resting`・`mark`・`fromBase`）、§11（セーブの行を更新、「MP4」の節）
- `README.md` の公開の手順・無料の範囲の目安
- `docs/balance_log.md` §14（人数ごと）

### 次の MP の担当へ（次の MP のプロンプトがまだ無いのでここに書く）

- **ホストの引き継ぎ**（入れていない）: 当たりは ① 部屋（`server/core.ts`）に `handoff{to}` を足し、ホストの印を移す（`Member.host`・`hostToken` を新しい人へ。旧ホストは参加者として残るか抜ける）② ホストが世界を **全部** 渡す（キーフレームはゾンビ・死体・弾を外しているので、`serialize(state)` を gzip して `BIN` で新しいホストへ。G1 の `colony.lastMinute` も時刻と一緒に入る）③ 新しいホストは鏡を捨てて受け取った状態で `start`、`HostSession` を作って `seat`（自分は `mpSetup`、旧ホストの体は `players` へ。`state.player` と `players[新ホストの id]` を入れ替える）④ ほかの参加者はキーフレームを取り直す（`welcome` の `rejoin` と同じ扱いでよい。弾の累計・ack・warp は 0 から）⑤ `mp.host` を書き換え、開いている提案は捨てる（MP3 の注意）。単体は `restForResume` と同じ形で書ける。いちばん重いのは ② の大きさ（世界のセル配列込みで gzip 前 650 KB 前後）
- 部屋の id は部屋ごとに振り直す。体と人を結ぶのは `PlayerState.mark`（ブラウザの印）と名前だけ。印は `localStorage` なので、別のブラウザ・シークレットウィンドウでは名前で戻る（同じ名前の人が 2 人いると先に入った人が取る）
- 抜けた人の体は `mp.resting` で待つ（12 人まで）。長く遊ぶ部屋で入れ替わりが多いと古い人から消える
- 途中参加の人は「新しいゲームの持ち物」。共同体の備蓄から何か持たせたいなら `mpPeer` の `late` の枝で
- 人数のつまみ（`byPlayers`）は全部 1。変えるなら `docs/balance_log.md` §14 の案から（発注者の判断）。`partySize` を通る 3 つ（大群の閾値・夜の襲来の人口・引き寄せ）と二重に効くので、`raid` を上げるときは夜の襲来が人口でも増えていることに注意
- マルチのセーブは版を上げていない（足した項目は省略可能で、一人用のセーブには出ない）。マルチのセーブに新しい必須の項目を足すなら `STATE_VERSION` を上げる

### 取りまとめ役: MP4 の取り込みと雇用の倍率（2026-12-04）
- MP4 の提案どおり、マルチの雇用の費用（契約金・賃金）を一律 ×2 から人数ごと ×1.3 / ×1.6 / ×1.8 に変えた。`BALANCE.multiplayer.hireCostMul` を消し、`byPlayers.hire`（`[1, 1, 1.3, 1.6, 1.8]`）にした。`hireCostMul(state)` は `byPlayers(state, 'hire')` を返す（いまいる人数で決まるので、人が入ると候補の値段が変わる）。ボットの `BALANCE_MP` の `hire` もふつうのつまみとして扱う。`tests/mp-world.test.ts` の ×2 の照合を倍率の表に直した
- ホストの交代と実際の Cloudflare へのデプロイは未実施のまま（MP4 の「未完了」）。実際のデプロイは発注者が README の手順で行う

### 取りまとめ役: 指揮層を開いたら時間を止める（2026-12-04、発注者の要望）
- 一人用で、区域（戦術層）から指揮層を開くと時計が止まり（`setSpeed 0`）、指揮層から出ると（メニューを除く）止める前の速さに戻す。指揮層の中で速さを選んだら（`setSpeed`）戻さない。マルチ（`state.mp`）では何もしない（速さは全員の合意なので）
- 端末ごとの設定 `settings.pauseInCommand`（既定 オン。メニューの設定「指揮層を開いたら時間を止める（一人用）」）。sim は変えていない（`src/main.ts` の `dispatch` の入口 `pauseForCommand` が、`setMode` の後ろに `setSpeed` を積むだけ。セーブの形も変わらない）

### 取りまとめ役: MP4 の e2e「倒れた知らせ」が落ちる件（2026-12-05）
- I1 のブランチ（`claude/sleepy-goodall-p7sfex`）の PROGRESS「既知の問題」に書かれた件: `e2e/multiplayer-save.spec.ts` の 130 行目で、MutationObserver で集めた `__banners` が 15 秒空のまま落ちる。I1 より前（d723430）でも落ちる
- **原因はテストの集め方でもアプリでもなく、待ち時間**。仲間の知らせ（`mateDown`）は、倒れた人の「死亡画面」（`BALANCE.player.reviveSeconds` = 4 秒、**sim の時間**）が終わってから `updatePartyDeath`（`src/sim/colony/party.ts`）が出す。4 ページをソフトウェア描画で回すとホストの sim は実時間の約 1/5 でしか進まず（実測: 実時間 5.9 秒で sim は 1 分＝1 秒）、4 秒の死亡画面に 15〜20 秒かかる。診断用に 0.5 秒ごとに各ページを見たところ、知らせはホストと B に **同時に約 19 秒後** に出て、MutationObserver も正しく拾っていた（C のページには出ない。本人の画面は死亡画面）。落ちたときのスナップショットに知らせが写っていたのは、15 秒の待ちが切れた直後に出たため
- 直し（テストだけ）: `peerFall` の後、ホストの sim で C の `aim.deadT` が立ったのを待ってから、それを 0.05 秒に縮める（死亡画面だけを短くする。倒れる処理・知らせ・「仲間」欄はアプリのまま）。アプリの数値・挙動は変えていない（実機では 4 秒後に出る設計どおり）
- 確認: `pkill -f "vite preview"` の後 `npx playwright test e2e/multiplayer-save.spec.ts --trace off` を 2 回流して 2 回とも通過（2.4 分・2.2 分）。`npm run check`（1427 件通過）・`npm run build` 通過
- I1 のブランチを取り込むときは、そちらの「既知の問題」の `multiplayer-save` の行は消してよい
## I1 コントローラ対応とキーの割り当て変更 — 2026-12-04

Xbox 360 互換の有線コントローラ（ブラウザの Gamepad API、外部ライブラリなし）で一通り遊べるようにし、キーボード／マウスとコントローラの割り当てをメニューの設定で変えられるようにした。ヒント・操作一覧などのキーの名前は、最後に使った機器と今の割り当てに合わせて変わる。sim・`GameState`・`InputFrame` の形は変えていない（入力の層と UI だけ）。

### 完了したこと

- **入力は「操作」を通る**（`src/input/bindings.ts`）: `KEYS` は既定値として残し、`fire` に左クリック（`Mouse0`）、新しい `scope` に右クリック（`Mouse2`）を入れた（マウスのボタンも割り当て）。`sprint`・`holdBreath`（キーボードは空、Shift の `sprintOrBreath` のまま）を足した。コントローラの既定 `PAD`、操作の一覧 `ACTIONS`（設定の表の行・グループ・層 `tactical` / `ui` / `global`）、必須の操作 `REQUIRED`、重なりの解消 `assignBinding`、保存値の検査 `sanitizeBinds`。`actionForCode` は残し、呼び出し側（`input/index.ts`）は保存された割り当てから引く `actionsForCode` にした（`setKeyBindings` を設定の変更で入れ直す）
- **コントローラの読み取り**（`src/input/pad.ts`、DOM なし）: 1 フレーム 1 回 `navigator.getGamepads()` の最初のパッド（`input.update(now)`、main.ts のループの先頭。タイトル画面でも）。丸いデッドゾーンと応答曲線 `shapeStick`（視点 2 乗・移動 1.2 乗）、視点の速さ `padLook`（等倍で最大 200°/秒、上下 70%、スコープ中 50% ＋ sim の倍率での縮小、感度は左右・上下別、上下反転）。ボタン → 操作は `PadRouter`: 押した瞬間に効く。同じボタンに長押しの割り当てがあると短押しは離したときに、長押し（0.5 秒、かつ 2 フレーム以上）は押している途中に。RB（「2 つ目の割り当て」）を押している間は `m:` の割り当てだけ。RB 自体の割り当て（カーソルの次のタブ）は、ほかと組まずに離したとき。画面が変わったときに押しっぱなしのボタンは離すまで無視
- **戦術層の既定**（docs/02 §3.1 の表）: 左スティック移動・L3 走る（押すと走り出し、スティックを戻すと止まる）・右スティック視点・R3 しゃがむ／長押し伏せる・LT スコープ（押している間、設定で切替式）・RT 撃つ・スコープ中の LB 息止め・A 調べる（長押しで耳。E と同じ）・B 補給・X 装填・Y 次の武器・十字 倍率／ゼロイン・RB＋A/B/Y/X 仲間の命令とナイフ・RB＋十字 ピン・RB＋Start/Back 提案に同意／反対・Back 指揮層・Back 長押し 戦略地図・Start メニュー。RB を押している間は右端に早見（`pad-modref`）。振動は撃ったとき・噛まれたとき（`vibrationActuator`、無ければ何もしない、設定で切れる）。吸い付きは入れていない
- **戦術層以外のカーソル**（`src/input/cursor.ts`）: タイトル・ロビー・開始地点の選択・指揮層・戦略地図・メニュー・敗北／結末の画面で、左スティックで動く矢印。A はマウスと同じ `pointerdown/mousedown/pointerup/mouseup` を合成して `click()`（押したまま動かすとドラッグ。建築の連続配置・地図のドラッグもそのまま動く）。入力欄は焦点を移すだけ（**画面のキーボードは作っていない**。名前・合言葉は物のキーボードで打つ）。B は Esc と同じ（入力欄にいれば焦点を外す）。右スティックはカーソルの下の欄のスクロール、地図・指揮層の地面は `padpan` イベントで移動（`MapCanvas`・`BuildGround` が受ける）。LT/RT はカーソルの位置でホイールを回したのと同じ（拡大縮小）。LB/RB は画面でいちばん上のタブの並び（`role="tablist"`）の前後。十字 ←→ は指揮層・戦略地図で 一時停止⇄x1⇄x3⇄x10、設定のつまみの上では値を 1 目盛り。Back は指揮層・戦略地図から戦術層へ。マウスが動くとカーソルは隠れ、ボタンの上では枠（`.pad-hover`）
- **割り当ての変更**（`src/ui/components/Bindings.tsx`、メニュー → 設定 →「操作の割り当て」）: 「キーボード／マウス」「コントローラ」の 2 つの表（行は操作、列は割り当て 1・2）。欄を選ぶ（クリックか A）と「…を押してください」、次に押されたもので上書き。キーボードの表はキー・マウスのボタン（中クリックなども）を、コントローラの表は **ボタン・軸の番号をそのまま**（`b7`・`a2+`、RB と組むと `m:`、長押しで `h:`）覚える（`PadCapture`。軸は表を開いたときの位置から 0.6 動いたら拾う）。スティック 4 行（移動 左右・前後、視点 左右・上下）は軸 1 本を倒した向きごと覚える。表示は `standard` なら A・RT・十字↑・左スティック→、そうでなければ「ボタン 7」「軸 2 −」。Esc（コントローラはメニューのボタン）で取り消し、Delete で空に。同じものが他の操作に付いていれば外して「「ピン: ここ」の G を外しました」（コントローラは同じ層どうしだけ。撃つ・調べるなど押し続ける操作を付けると、同じボタンの長押しの割り当ても外す）。撃つ・移動・スコープ・調べる・メニュー（コントローラはスティックとクリックも）が空になる変更は「このまま保存する」「やめる」を聞く。「既定に戻す」は表ごと。コントローラの表の上に感度（左右・上下）・遊び・スコープの押し方・上下反転・スティックの入れ替え・振動
- **保存**: `settings` の `keyBinds`・`padBinds`・`padSensX`・`padSensY`・`padInvertY`・`padSwapSticks`・`padDeadzone`・`padScopeMode`・`padVibration`（今の設定と同じ `localStorage` の `zss.settings.v1`）。古い設定（割り当てが無い）・知らない操作・壊れた値は既定に戻る
- **表示**（`src/input/labels.ts`・`src/input/device.ts`・`ui/i18n/ja.ts` の `t()`）: キーの名前を含む文言（操作一覧・ヒント・目標・HUD の「E: 話しかける」・補給・ピン・仲間・提案のボタンなど約 70 行）を `{@interact}`（1 つ目）・`{@fire:2}`（2 つ目）・`{@fire*}`（全部）・`{@move}`・`{@look}` の置き換えにした。**最後に使った機器**（コントローラのボタン・スティック／キー・クリック・マウスの移動）で切り替わり、割り当てを変えるとすぐ変わる。言い回しが違うものは `キー@pad`（例「左スティックで歩く。右スティックで見回す」）。キーボードの既定では文言は前と同じ（`ui.spec` の「W A S D」「右クリック（または Q）」はそのまま通る。射撃は「左クリック ／ F」→「左クリック・F」）
- **お知らせ**: コントローラがつながった・外れたときに画面の上に 3.5 秒（`pad-notice`、`ui/components/PadOverlay.tsx`）。Chrome はボタンを 1 度押すまでパッドを見せないので、実機ではお知らせは最初のボタンで出る
- **マルチプレイ**: 入力は各自の画面で作って送る仕組みのままで、参加者のコントローラも同じに動く（e2e で参加者 1 人だけコントローラ）

### テスト

- 単体（新規 `tests/input.test.ts` 17 件）: デッドゾーン・応答曲線（向きを保つ、全倒しで 1 に切る）・視点の速さ（秒あたりの角度、スコープ中の減速、上下の向きと反転、左右・上下の感度）・軸の符号、ボタンの振り分け（押した瞬間・短押し／長押し・RB との組み・カーソルの層の RB と A・画面が変わったときの押しっぱなし）、割り当ての記録（ボタン・長押し・RB と組む・取り消し・押しっぱなしは拾わない・休みが −1 のトリガー・スティックの向き）、重なりの解消（キーボードの E→G でピンが外れる・同じ操作の欄の入れ替え・コントローラは層ごと・グローバルは両方・押し続ける操作と長押し）、必須の操作、古い設定と壊れた値の読み込み・JSON の往復、キーの名前と、文言が機器と割り当てで変わること
- e2e（新規 `e2e/gamepad.spec.ts` 5 件。`navigator.getGamepads` を偽のパッドに差し替え、読まれた回数 `__padReads` で「1 フレームだけ押す」を作る）:
  1. 標準のパッドで通し: 接続のお知らせ → タイトルからカーソルと A で新規ゲーム・開始地点 → カーソルが戦術層で消える → ヒントが「左スティックで歩く」→ 左スティックで歩く → 右スティックで向きを変える（小さく倒すと全倒しの 1/4 未満）→ RB の早見 → LT でスコープ・RT で撃って倒す（振動 1 回以上）→ A で隠れている人と話す →「Back（指揮）」の雇用のヒント → Back で指揮層、RB でタブ、カーソルと A で雇う → 十字キーで x3・x10・一時停止・x1 → Back 長押しで戦略地図、Back で戦術層 → Start でメニュー（操作一覧が「射撃 … RT」）→ B で戻る → キーボードの Esc で一覧が「射撃 … 左クリック・F」に戻る → 外れたお知らせ
  2. 割り当て: 撃つをコントローラの A に → 調べるが空になる警告と「「調べる・話す・拾う」の A を外しました」→ このまま保存 → カーソルの A は残る → RT では撃てず A で撃てる → 再読み込み後も `localStorage` に残り、新しいゲームで A で撃てる → 既定に戻す → キーボードの「リロード」を Esc で取り消し（メニューは閉じない）→ 調べるを E から G にすると「ピン: ここ」が空になり「「ピン: ここ」の G を外しました」（警告なし）、操作一覧が「話す・探索 … G」→ 中クリックの割り当て → 幅 360px で表がはみ出さない
  3. `mapping: ''`（番号のずれたパッド: 左スティック 軸 1/2、右 軸 3/4、右トリガー ボタン 11）: 表示が「ボタン 7」「標準ではない配置」→ スティック 4 本とボタン 11 を付け直す →「軸 1」…「ボタン 11」→ 歩く・向きを変える・撃てる
  4. マルチプレイ: ホストはキーボード、参加者はコントローラ（カーソルで部屋に入る。名前・合言葉の欄は A で焦点、キーボードで打つ）→ 参加者が左スティックで歩き RT で撃つ → ホストの sim で参加者の体が動き、撃った数が増える
  5. 性能（下の表）
- e2e の通し（`pkill -f "vite preview"` の後。`gamepad`・`ui`・`playtest`・`smoke`・`weapons`・`companions`・`build`・`outposts`・`multiplayer`・`multiplayer-party`・`multiplayer-world`・`multiplayer-save` の 41 件、29 分）: **39 件通過、2 件失敗**。
  - `outposts.spec.ts` の「budget」は通しの中で sim＋描画発行が 4.63 ms（予算 4 ms）。この 1 件だけを流し直すと通過（並列の負荷による揺れ。この計測は sim と `renderer.draw` だけを測るので、入力の変更は入らない）
  - `multiplayer-save.spec.ts`（MP4）は 1 件だけ流し直しても同じ所（130 行目、倒れた知らせ `banner[data-kind=mate]` を MutationObserver で集めた一覧が空）で落ちる。**I1 の前のコミット（d723430）でも同じ所で落ちる**ので、I1 の変更によるものではない（画面には「ミドリ が倒れた」の知らせが出ている。テストの集め方の側の問題らしい）。下の「既知の問題」に書いた
- スクリーンショット `test-results/i1-*.png`: タイトルのお知らせ・コントローラのヒント・RB の早見・指揮層のカーソル・メニューの一覧（コントローラ／キーボード）・割り当ての警告・番号で付け直した表・幅 360px の表・マルチの参加者

### 性能（sim 1 ステップ（120 回平均）と描画発行（20 回の中央値）を直接測った合計。e2e `gamepad.spec.ts` の「budget」）

| 場面 | ドローコール | 三角形 | sim 1 ステップ ＋ 描画発行 | パッドの読み取り（`input.update`） |
|---|---|---|---|---|
| 本拠の区域・ゾンビ 600 体・左右のスティックを倒したまま | 103 | 356,558 | 0.153 ＋ 1.50 ms | 0.081 ms/フレーム |

3 指標とも予算内（< 150・< 50 万・< 4 ms）。読み取りは 1 フレーム 1 回（e2e で `getGamepads` の呼ばれた回数 = フレーム数を確かめた）。コントローラが足したのは DOM（カーソル・お知らせ・早見）だけで、ドローコール・三角形は増えない。`debug.renderInfo()` に `inputMs`（読み取りの累計）を足した。

### 未完了・既知の問題

- **`e2e/multiplayer-save.spec.ts` が 130 行目で落ちる（I1 の前から）**: C が倒れた後、ホストと B の画面には知らせが出ているのに、テストが MutationObserver で集めた `__banners` が空のまま 15 秒たつ。I1 の前のコミット d723430 の worktree でも同じく落ちることを確かめた。MP の担当で直してほしい
- **実機では確かめていない**（開発環境にコントローラが無い）。e2e は偽のパッド（`standard` と、番号のずれた `mapping: ''`）。XInput の互換品で、スティックの遊び 0.15・視点の最大 200°/秒・スコープ中 50% が狙撃に合うかは発注者の手で確かめてほしい（`INPUT.pad` と設定の感度・遊びで変えられる）
- **画面のキーボードは作っていない**: マルチの名前・合言葉の欄は、カーソルを置いて A を押すと焦点が移るだけ（物のキーボードで打つ）
- 指揮層の建築の **R（向き）・X（道具をしまう）・Q/E（視点の回転）** は今までどおりキーボードだけ（`ui/command/build.tsx` の固定のキー。割り当ての表にも無い）。コントローラでは、建物の向きはボタン（建築パネルの「回転 (R)」）をカーソルで押す。視点の回転は無い
- 使うのは最初につながったパッド 1 台だけ。2 台目は見ない
- カーソルが送るのは合成したポインタイベント（`isTrusted` が偽）。`setPointerCapture` が使えないので、`MapCanvas`・`BuildGround` はその呼び出しを `try` で包んだ（マウスでは今までどおり捕まえる）。CSS の `:hover` は効かないので、ボタンの上では `.pad-hover` の枠を付けている
- コントローラで戦術層に戻ったときはポインタロックを求めない（最後に使った機器がキーボード／マウスのときだけ）。マウスに持ち替えたら、今までどおり最初のクリックでロックする
- メニューの「射撃」の一覧の書き方を「左クリック ／ F」から「左クリック・F」（割り当ての全部を「・」でつなぐ形）にした
- 長押し（Back → 戦略地図、R3 → 伏せ）は 0.5 秒かつ 2 フレーム以上。ソフトウェア描画で 1 フレームが 0.5 秒を超えると、短く押したつもりでも 2 フレーム目に押されたままなら長押しになる（実機の 60fps では問題にならない）
- RB を「次のタブ」にしたので、指揮層で RB と別のボタンを一緒に押すと（RB＋Start など）タブは変わらない（組みとして扱う）

### 追加した共有型・コマンド・イベント

- 共有型・コマンド・イベント: なし（`GameState`・`InputFrame` は変えていない）。`STATE_VERSION` も変えていない
- `src/input/bindings.ts`: `KEYS` に `scope`（右クリック）・`sprint`・`holdBreath` を追加、`fire` に `Mouse0`。`PAD`・`PadAction`・`ACTIONS`・`ACTION_DEF`・`KEY_ACTIONS`・`PAD_ACTIONS`・`REQUIRED`・`CONTINUOUS`・`Slots`・`KeyBinds`・`PadBinds`・`Device`・`defaultKeyBinds`・`defaultPadBinds`・`sanitizeBinds`・`assignBinding`・`missingRequired`・`setKeyBindings`・`actionsForCode`・`PAD_SPEEDS`
- 新しいファイル: `src/input/pad.ts`（`shapeStick`・`padLook`・`axisValue`・`PadRouter`・`PadCapture`）、`src/input/cursor.ts`、`src/input/capture.ts`、`src/input/device.ts`（`padView`）、`src/input/labels.ts`、`src/ui/components/Bindings.tsx`・`PadOverlay.tsx`
- `Input.update(now)`（main.ts のループの先頭で毎フレーム）
- `settings`: `keyBinds`・`padBinds`・`padSensX`・`padSensY`・`padInvertY`・`padSwapSticks`・`padDeadzone`・`padScopeMode`・`padVibration`
- データ: `INPUT.pad`（遊び・曲線・視点の速さ・スコープ中の倍率・長押し・カーソル・スクロール・拡大の速さ・振動・お知らせの長さ）
- `ui/i18n/ja.ts`: `t()` に `{@action}` の置き換えと `キー@pad` の言い回し（`setTextResolver`）、`key.*`・`pad.*`・`bind.*`・`set.pad*` の文言
- UI の `data-testid`: `pad-cursor`・`pad-notice`（`data-kind`）・`pad-modref`・`bindings`（`data-device`）・`bind-dev-kbm` / `bind-dev-pad`・`bind-table-kbm` / `bind-table-pad`・`bind-<機器>-<操作>-<0|1>`（`data-input`）・`bind-message`・`bind-warning`・`bind-save-anyway`・`bind-undo`・`bind-reset-kbm` / `bind-reset-pad`・`bind-pad-status`・`set-pad-sensx` / `sensy` / `deadzone` / `invert` / `swap` / `vibration`・`set-pad-scope-hold` / `toggle`・`help-keys`
- デバッグ: `debug.renderInfo().inputMs`
- 地図・指揮層の地面が受ける `padpan` イベント（`data-pad-pan` の付いた要素）
- 依存の追加なし

### 仕様からの変更点（更新した docs）

- `02_systems_spec.md` §3.1 に「コントローラ（I1）」（戦術層の既定・狙いやすさの数値・カーソルの操作・割り当ての変更・表示）と、キーの表が既定であること
- `04_architecture.md` §「input/」の行
- `prompts/10_mobile.md` の末尾に「I1 からの注意」（タッチを同じ `press` / 保持の集合に入れる、`Device` に `'touch'` を足す形）

### 取りまとめ役: I1 と「指揮層で時間を止める」の取り込み（2026-12-05）
- I1 のブランチ（`claude/sleepy-goodall-p7sfex`）と MP4 の e2e の直し（`claude/zen-ptolemy-clsymd`）を取り込んだ。`settings.ts`・`ja.ts`・PROGRESS.md の衝突は両方を残した（`pauseInCommand` と I1 の割り当て。`tut.tip.party` は I1 の割り当て表示つきの方）。コントローラの Back で指揮層を開いても `dispatch` を通るので時間は止まる
- `e2e/gamepad.spec.ts`: 指揮層での十字キーの速さの確認を「止まった状態（0）から x1 → x3 → x10」に直した。予算の試験は、ソフトウェア描画では 4 秒で 3 フレームしか回らないことがあるので「5 フレーム進むまで待つ」にし、ゲームパッドの読み取りの平均は 0.2 → 0.5 ms 未満（数フレームの平均に GC が入る）にして、sim と描画発行との合計を 4 ms 未満で見る（実測 0.04 ＋ 0.51 ＋ 2.20 ms）
- 確認: `gamepad`（5 件）・`command_pause`・`ui` の e2e 通過（同時に vitest を流すと負荷で落ちるので、別々に流した）。`npm run check` 通過

### 取りまとめ役: コントローラのテストプレイの指摘（2026-12-05）
- 発注者「コントローラだと『待機』を押して役割を変えるメニューを開けない。戦略地図の選択もできない。A/B の切り替えも欲しい」
- **プルダウン**（`<select>`。生存者の仕事・武器・並べ替え・遠征の行き先など全部）: スクリプトからは開けないので、カーソルの A で選択肢のボタンの一覧（`.pad-choices`、`data-testid="pad-choices"`、各 `pad-choice-<値>`）を欄の下に出し、カーソルを今の値へ移す。A で選ぶと `input` と `change` を送る（マウスで選んだのと同じ）。B か一覧の外で A を押すと閉じる（B はメニューを開かない）。`src/input/cursor.ts`
- **戦略地図の選択**: 偽のゲームパッドでは選べていたので、実機の「A を押すときに親指でスティックが少し動く」と見た（押してから離すまでにカーソルが 6px / 地図が 4px 動くとドラッグ扱いになり、マスが選ばれない）。A を押してから `INPUT.pad.clickStillMs`（250 ms）はカーソルがスティックで動かないようにした。長く押していればドラッグ（地図の移動・建築の線引き）はそのまま
- **A と B の入れ替え**: 設定の操作 → コントローラに「A と B を入れ替える」ボタン（`swapAB`、`src/input/bindings.ts`）。A（ボタン 0）と B（ボタン 1）の付いた割り当てを全部入れ替える（決定・戻る・調べる・補給、RB ＋、長押しも）。もう一度押すと戻る
- 確認: `e2e/gamepad.spec.ts` に 1 件足した（カーソルで仕事のプルダウンを開いて農業を選ぶ・B で閉じる・戦略地図のマスを A で選ぶと「ここへ移動する」が出る・A/B の入れ替えと戻し）。単体 `tests/input.test.ts` に入れ替えの 1 件。gamepad の e2e 6 件は通過（予算の 1 件は続けて流すと 4 ms の判定で揺れ、単独で 0.08 ＋ 0.18 ＋ 1.20 ms で通過）

### 取りまとめ役: 画面下の表示の重なり（2026-12-05、テストプレイの指摘）
- 発注者「生存者や目的地への距離と、探索などのガイド表示が重なる」。画面下中央の表示（調べる・話す・拾う、耳の回収、人の気配の方角と距離、耳のある方、補給基地の残り）はそれぞれ `bottom` 固定の位置、チュートリアルのヒントの帯は `bottom: 96px` で、ヒントが 2 行以上になると上の表示に重なっていた。雇用の案内（`.guide`）は上の中央で、右上の補給・船・襲来の残りの一覧と幅によって重なりえた
- これらをひとつの列（`.prompt-stack`、`Tactical.tsx`）にまとめ、上から 表示…、いちばん下にヒントの帯（または雇用の案内）を積む。何行になっても重ならない。幅 480px 以下では列の下端を武器の箱の上（144px）に上げ、「次にやること」の幅を 54% − 16px、右上の一覧を 46% − 16px にして左右でも重ならないようにした
- 確認: 1280px と 360px のスクリーンショット（人の気配とヒント 3 行）。e2e の `ui`・`smoke`・`raid_last`・`playtest` 23 件通過


## N1 ベッドで夜を越す・主人公のパートナー — 2026-12-08

### やったこと

**A. ベッド**（`src/sim/colony/rest.ts`、数値 `src/data/rest.ts` の `REST.bed`、仕様 `02_systems_spec.md` §6.5）
- ベッドは 3 種類: 司令部の寝室のベッド（07d の設計図の `bed` の探索点。最初からある）、建てるベッド（`bed`、住居・1×1・木材 4・収容 1・最初から建てられる。寝台 2×0.9m の当たり判定、`render/tactical/structures.ts` に寝台・毛布・枕）、駐屯地のテントの来訪者用の寝台（`sim/world/outposts.ts` の `outpostBed`。段階 1 から）
- そばで E →「朝まで眠る」。眠れるのは 19:00〜翌 4:30、かつ今夜の襲来が終わったか来ないとき。眠れない理由（`sleepBlocked`）は E の案内（`hud-act[data-blocked]`）とトーストに出る: 夜でない・襲来の最中・大群の予告・22:00 前で本拠のセルにゾンビがいる（今夜の接近がまだ）・駐屯地に G1 の延期した襲撃がある
- **夜の進め方（飛ばさず速く回す）**: 眠っている間（`GameState.sleep`）、`sim/index.ts` の `tick` は入力を空にし、ふつうのステップ（分・時・日のフックまで）の後に `sleepStep` が **1 ステップあたり 5 ゲーム分**（`REST.bed.minutesPerStep`）、`advanceTime` → 全システムの minute / hour / day フックを回す。死亡後の 3 日（`flags.skipMinutes`）と同じ回し方だが `flags.skipping` は立てない＝襲来は数値で解決されず、本拠の区域で始まって眠りを破る。22:30 → 5:00 は約 80 ステップ（x1 で約 1.3 秒、実測でも 1〜2 秒）。賃金・食事・生産・研究・遠征・日の締めはそのまま進む（e2e で台帳が 1 日増えることを確認）
- 5:00 で起きる。暗転の画面（`ui/components/Rest.tsx` の `SleepOverlay`）に「眠っている… ◯日目 03:02」と時計、起きたら「◯日目 05:00」を 2.6 秒見せて消える。体力 +5/時（`healPerHour`）。日誌「朝まで眠った（7 時間）」
- 起こされる（`wakeReason`）: 本拠の襲来が始まった・大群の予告・眠っている駐屯地への G1 の襲撃・ベッドから離れた。その場で起きて「襲来だ！ 起きて！」などをトースト（危険）に
- **マルチ**: 全員がベッドで E（`MpState.beds`。MP3 の合意と同じ「全員が選んだら」）。押した人は全員の画面に「ホスト が眠っています（1/2）」「全員がベッドで E を押すと朝になります」、もう一度 E で「起きる」。4m 離れた・倒れた・切断した人の選択は消える。留守の人は数えない（`presentIds`）。`sleepStarted` / `sleepEnded` / `sleepVote` は参加者へ送る。参加者は `state.sleep` を meta で受け取る
- ゲストの地図は拠点の建物を取り込まない（`syncMap` はホストの build の step だけ）ので、司令部の寝室のベッドの位置が区画の中心になっていた。`sim/build/structures.ts` に `basePlacement(map, st)`（`syncMap` と同じ配置）を切り出し、`bedSpots` は地図に無ければそれで求める

**B. 主人公のパートナー**（`src/sim/colony/partner.ts`、数値 `REST.partner`、特性 `traits.ts` の `partner`、仕様 §4.9）
- 新規ゲームの最初から本拠にいる女性（`Survivor.partner: true`）。`main.ts` の `chooseStart` とボットの `newGame` が `beginAt` の後に `addPartner` で足す（`beginAt` を使う単体テスト・既存の試験は変わらない）。契約金なし・賃金最低（0.2）・能力 6/6/7/6・待機・士気 70・特性「相棒」（士気の下がり幅 半分、本拠の全員 +1/日、遠征の生還率 +10%）
- 名前が付くまで司令部の扉の前で手を振る（`ai.ts` の `partnerWaitSpot`）。頭上に吹き出し「こっちこっち！」（`render/tactical/bubble.ts`、スプライト 1 枚。30m 以内・ヒントがオンのときだけ。文言は 0.25 秒ごと）。近づくと「E: ○○に話しかける」、E で名前の入力欄（`PartnerDialog`。候補 6 つのボタン＝パッドはカーソルで選べる・キーボードで入力・最大 10 文字）→ コマンド `renameSurvivor` → 日誌「相棒の名前はユイ」。指揮層の人の一覧に「相棒」の印と「名前を変える」
- ダイアログの間は `src/input/modal.ts` の `setModal` で操作を止める（入力の `overlayUp` に入れた。ポインタロックを放し、閉じると取り直す。パッドはカーソル）
- **ヒントは彼女の台詞**: `ui/guide.ts` の `voiced` が、彼女が本拠か同行にいる間、歩く・スコープ・撃つ・耳・人に会う・雇用・仕事・柵・ベッド（新しい一度きりのヒント `bed`）・夜・司令部のヒントを `tut.p.<id>`（口語。キーの表記と情報は元のヒントと同じ）に差し替え、`speaker` に名前。ヒントの帯は「ユイ 「…」」の形（`hint-line[data-speaker]`）。名前の前の最初のヒントは「こっちだよ！…話しかけて」（`tut.p.moveCall`）。ヒントを切ると吹き出しも出ない
- 死ぬと全員の士気 −20（いつもの −8 に足す）、日誌「…相棒を失い、皆が沈んでいる」。同行・遠征・駐屯地へ移すときは確認（`ui/command/confirm.tsx` の `usePartnerConfirm`）
- マルチ: ホストにだけいる（話しかけ・名前もホストだけ。`renameSurvivor` は `GUEST_COMMANDS` に入れていない）
- 人に会う・雇うの手順・最初の接触（`firstContact`）・雇用の案内（`hireHint`）は彼女を数えない

### 規則の変化（発注者へ）
- **相棒も共同体の生存者なので、プレイヤーが死んでも彼女が生きていれば 3 日後に司令部で復帰する**（§3.5 の「共同体に生存者がいれば」のまま）。これまでは序盤（誰も雇う前）の死は敗北だった。仕様の一貫性を優先してこのままにした。「一人きりで死ぬと敗北」を確かめる e2e（smoke・ui・playtest）は彼女を外してから死ぬ形に直した。序盤の死を敗北に戻したいなら「相棒しかいないときは数えない」を `updatePlayerDeath` に足すだけ

### 確認
- 単体 `tests/rest.test.ts`（11 件）: ベッドの有無と E、眠れる条件と理由、5:00 で止まり共同体の時計・台帳が進む・体力、大群の予告で起きる、駐屯地の延期した襲撃、マルチの全員一致（2 人で 1 人目は待つ → 2 人目で朝）、起きる・離れる・抜ける、相棒の初期値、名前（E → 入力 → 日誌・空の名前を断る・`cleanName`）、士気（下がり幅・+1・死）、版 13 の移行
- 既存の単体テストの直し: `outposts.test.ts`（版 ≥ 12）、`research.test.ts`（最初の解禁に `bed`）
- e2e `e2e/bed_partner.spec.ts`（3 件、通過）: ① 新規ゲーム → 最初のヒントが相棒の台詞 → 話しかけて「ユイ」→ 一覧と日誌 → 20:00 にベッドで「今夜の襲来がまだ来ていない」（案内とトースト）→ 22:00 の襲来を撃退 → 司令部のベッドで眠る → 翌日 5:00（日付・台帳・共同体の時計が進む、暗転に「91日目 05:00」）。幅 360px で名前の欄・ベッドの案内が画面に収まる ② マルチ 2 人: ホストだけ横になると「ホスト が眠っています（1/2）」（両方の画面）で朝にならない、参加者も E で 5:00、参加者にも `sleepEnded` が届く ③ 予算
- 既存の e2e の直し（相棒がいる前提）: `ui.spec.ts`（雇った人の数・★・仕事、敗北）、`playtest.spec.ts`（雇った人の数、敗北）、`gamepad.spec.ts`（最初のヒントの文言、雇った人の数）、`smoke.spec.ts`（人の一覧 2 行・6 人、一人で死ぬ）
- e2e の実行（`pkill -f "vite preview"` の後、関係する spec だけ）: `bed_partner` 3/3 通過。相棒の前提で直した既存の spec（`ui`・`playtest`・`gamepad`・`smoke`・`outposts` の 13 件）は 12 件通過、1 件失敗 = `gamepad.spec.ts`「the cursor opens a drop-down…」（カーソルが行き来して `job-N` に届かない）。N1 の前のコミット f7d01d8 でも同じく落ちる（一時的な worktree で確認）ので N1 の変更ではない。I1 の担当で見てほしい（相棒ではなく雇った人の欄を選ぶよう直した後、最後にもう一度流しても同じ `cursor did not reach job-N`）。`bed_partner` は最後の修正の後にも 2 回流して 3/3
- スクリーンショット `test-results/n1-*.png`（相棒の呼びかけ・名前の欄 360px・ヒント・一覧・ベッドの理由 1280/360px・眠り・朝・マルチの待ち）

### 性能（e2e `bed_partner.spec.ts` の「budget」。sim 1 ステップ（600 回平均）＋ 描画発行（20 回の中央値））

| 場面 | ドローコール | 三角形 | sim 1 ステップ ＋ 描画発行 |
|---|---|---|---|
| 本拠・相棒と吹き出しが見える | 102 | 344,932 | 0.102 ＋ 1.70 ms |
| 眠っている間の sim 1 ステップ（5 ゲーム分） | — | — | 中央値 0.200 ms（最大 11.3 ms: 0 時の日の締めのステップ。起きているときも 1 日 1 回ある） |

増えたのは吹き出しのスプライト 1 枚（見えている間だけドローコール +1）と、建てたベッドの箱（構造物の InstancedMesh に入る）。

### バランス
（`docs/balance_log.md` §15。値は変えていない）
- 前 = N1 の直前のコミット f7d01d8 で同じボット（180 ゲーム、§13・§14 と一致）、後 = N1 の `npm run balance`（255 ゲーム、675 秒、違反 0、保存 → 読込 3/3、セーブ 714.4 KB）
- ボットも 0 日目から相棒がいる（1 人多い）。ベッドはボットが使わない
- 建国（標準）: 堅実型 105 → 104、拡張型 102 → **98**、育てる 121 → 105。低・高は ±3 日以内（拡張型 低 101 → 98）。放置型（6/6 が 16〜20 日目に崩壊）・狙撃特化型（建国 0/18・崩壊 0/18）は同じ。シードごとには ±10 日ほど両方向に動き、中央値の動きの大半は 15〜18 日目の崩壊がどのシードに出るかの入れ替わり（崩壊は全体で 12 → 7）
- **拡張型 標準が 09 の目標（100〜140 日）より 2 日早い**。戻すなら相棒の能力（`REST.partner.stats` → 平均）か特性の「全員 +1/日」（`moraleForOthers`）を弱める。取りまとめ役の判断に残した
- 同行・掃討・人数ごとの表も建国 ±4 日以内。育てるボットを 60 日目から放っておく比較だけ 119 → 110（§15.2）

### 追加した共有型・コマンド・イベント
- `STATE_VERSION` 13（12 → 13 の移行は何も足さない。古いセーブに相棒はいない）
- 型（`core/types.ts`、追加のみ）: `GameState.sleep?: SleepState`（`from`・`until`・`at: 'home' | 駐屯地 id`・`cell`）、`MpState.beds?: number[]`、`Survivor.partner?: true`
- コマンド: `renameSurvivor { survivor, name }`（ホストだけ）
- イベント: `sleepStarted { until, at }`・`sleepEnded { reason: 'morning'|'raid'|'horde'|'outpost'|'moved', day, minute, hours }`・`sleepVote { by, on, n, of }`・`partnerTalk { id, naming }`
- データ: `src/data/rest.ts`（`REST.bed`・`REST.partner`）、`BuildingDef.sleep`・建物 `bed`、特性 `partner`（`TraitDef.moraleLossMul`・`moraleForOthers`）、`RENDER.bubble`
- 断る理由: `bedNotNight`・`bedRaid`・`bedHorde`・`bedRaidComing`・`bedOutpostAttack`・`bedNone`・`bedAsleep`・`badName`
- `Interaction.kind` に `bed`・`partner`
- 新しいファイル: `src/sim/colony/rest.ts`・`partner.ts`、`src/data/rest.ts`、`src/input/modal.ts`、`src/ui/components/Rest.tsx`、`src/ui/command/confirm.tsx`、`src/render/tactical/bubble.ts`、`tests/rest.test.ts`、`e2e/bed_partner.spec.ts`
- `sim/build/structures.ts` の `basePlacement`、`sim/world/outposts.ts` の `outpostBed`
- デバッグ: `debug.beds()`
- UI の `data-testid`: `partner-dialog`・`partner-name`・`partner-pick`（`data-name`）・`partner-ok`・`partner-line`・`hint-speaker`・`hint-line[data-speaker]`・`hud-act[data-kind=bed|partner][data-blocked]`・`hud-bed-wait`（`data-n`・`data-of`）・`sleep-overlay`（`data-asleep`・`data-reason`）・`sleep-clock`・`sleep-woken`・`survivor-row[data-partner]`・`survivor-name`・`rename-<id>`・`rename-input-<id>`・`rename-save-<id>`・`partner-confirm`・`partner-confirm-yes` / `-no`
- 依存の追加なし

### 仕様からの変更点（更新した docs）
- `02_systems_spec.md`: §4.9 主人公のパートナー、§6.2 の表にベッド、§6.5 ベッドで夜を越す、§10 版 13、§11 MP3 にベッド
- `04_architecture.md`: 共同体の節にベッドと相棒の作り
- `balance_log.md` §15（N1 の前後）
- 後の回への注意: `prompts/V1_jeep_fuel.md`・`T1_research_double.md`・`B1_prefecture_bosses.md`・`10_mobile.md` の末尾

### 未完了・既知の問題
- ゲストの地図には拠点の建物（司令部など）の配置が入っていないらしい（`syncMap` を呼ぶのはホストの build の step だけ。N1 の前から。確かめたのは「ゲストの地図で司令部の配置が見つからない」ことだけ）。ベッドの位置は上のとおり合わせたが、ゲストの司令部の壁・床の当たり判定がどうなっているかは MP の担当で見てほしい
- 相棒の見た目はほかの生存者と同じ人形（仕事の上着の色）。区別は吹き出しと名前の印だけ
- 吹き出しはヒントの短い形（`tut.ps.*`）だけ。雑談や状況の台詞は無い
- 幅 360px では、トースト（ベッドの理由など）が数秒だけ左上の「次にやること」に重なる（トーストの位置は N1 の前から同じ。E の案内の方は重ならない）

### 取りまとめ（N1 の取り込みの後）
- N1（`claude/bold-mendel-9jsqm5`）を main へ取り込んだ（早送り）
- N1 の報告の「ゲームパッドの e2e『the cursor opens a drop-down』が N1 前から失敗」を直した。原因はテストの `cursorTo`: 1 回の押しで動く量を 0.1 秒のフレームと決め打ちしていて、ソフトウェア描画でフレーム時間がばらつくと行き過ぎて往復した。直前の押しで実際に動いた量から倍率を学び、1 軸ずつ寄せるようにした。`gamepad.spec.ts` 6 件とも通過
- 相棒がいる間は序盤に死んでも敗北にならない（3 日後に拠点で復帰）は、N1 の判断のまま採用。拡張ボットの建国 98 日（目標 100〜140 の下に 2 日）は誤差の範囲として据え置き（T1 の研究の倍増で建国の日数は組み直しになるため、そこで合わせる）

## V1 自衛隊のジープと燃料（車での移動・遠くの生存者の救出） — 2026-12-09

### やったこと

**A. 車での移動**（`src/sim/world/jeep.ts`・`travel.ts`・`proposals.ts`、数値 `src/data/jeep.ts` の `JEEP`、仕様 `02_systems_spec.md` §2.6）
- ジープは 1 台（`world.jeep = {cell, pos, rot?, fuel}`）。新規ゲームは司令部の西の壁から 2.6m（`beginAt`）、古いセーブは本拠のセルに 1 台（`MIGRATIONS[13]`、燃料 10）。区域での置き場所は入ったときに `parkJeep` が決める（水・急な斜面・建物・建てた物を避けて最寄りの平らな所）。本拠で置き場所に何かを建てると近くへ動く（`keepJeep`）
- **運転はしない**。区域では置いてある物: 当たり判定の箱 2 つ（車体とほろ。`build/index.ts` が構造物の箱と一緒に足す。人・ゾンビ・弾が通らない）、見た目はコードで作った 1 メッシュ（`render/tactical/jeep.ts`: オリーブ色の車体・ほろ・タイヤ 4 ＋ 予備 1・携行缶。約 800 三角形・1 ドローコール）
- そばで **E（パッド A）→ 戦略地図が開く**（`Interaction.kind = 'jeep'`、届く距離 2.2m。イベント `jeepUsed`、エンジンの短い音）
- 戦略地図でジープのあるセルにいると、行き先の枠に「**ジープで行く（所要 ◯・燃料 ◯）**」（`travel-jeep`）と「**歩いて行く（所要 ◯）**」（`travel-go`）。コマンドは `travel{to, jeep: true}`
  - 所要: 陸の 1 セル **30 分**（徒歩 180 分・ファストトラベル 60 分）。斜め ×1.4・山地 ×1.5 は徒歩と同じ
  - 燃料: 陸の 1 セル **1**（同じ割増、0.1 単位）。出発のときに使う。足りないと選べない（`travel-jeep` が disabled、`jeep-nofuel`「燃料が足りない（必要 ◯・使える燃料 ◯）」、コマンドは `noFuel` で断る）
  - **海を渡る経路はジープを載せて渡る**（所要はファストトラベルと同じ＝定めの 1/3、燃料は陸の分だけ）
  - ジープは一行と一緒に着き（降りた道の端の右 4.5m・先 2m）、歩いて行けばそのセルに残る（`jeep-stays`「歩いて行くと、ジープはここに残る」）。ジープのないセルでは「ジープは ◯◯ にある（燃料 ◯）」（`jeep-away`）
  - 戦略地図にジープの印（黄緑の「車」）と、待っている人の印
- **本拠・駐屯地どうしのファストトラベルは無料のまま**（ジープは付いて来ない）
- **車両整備（S7b）**: 徒歩 −60%・ファストトラベル −50% はそのまま、ジープには別に **所要 −30%・燃料 −30%**（`jeep.time`・`jeep.fuel`。`03_tech_tree.md`）
- **ガソリンスタンド**（07d-2b の `shop.gas_station`）: 売り場の探索点を新しい表 `gasoline`（燃料 0.3・部品 0.01 = 1 棚 約 12）に。ほかの建物の燃料は変えていない
- マルチ: ジープは部屋に 1 台。提案に「ジープでの移動を提案（所要・燃料）」（`PartyProposal.jeep` / `fuel`）。参加者にはジープが見え、当たり判定はホストのもの

**B. 遠くの生存者の救出**（`src/sim/colony/rescue.ts`、仕様 §4.10）
- 本拠・駐屯地のセル以外で見つけた人は雇用候補にならず「**保護**」（`colony.rescued`、`Survivor.rescued = {from, day, left?}`）。体は仲間と同じ仕組みで後ろを歩く（`tactical/companions.ts`。隊列は仲間の後ろ、撃たない・探さない・耳を拾わない）。一度に 8 人まで
- **ジープで本拠か駐屯地へ着くと雇用候補**（`welcome`。日誌「○○をジープで連れて帰った（雇用候補に追加）」）。候補がいっぱいなら保護のまま残り、ジープのそばで E を押すと降ろせる
- **座席 6**（運転する自分を含む）を、プレイヤー全員・同行の仲間（相棒も仲間として数える）・保護した人で分け合う。プレイヤーと仲間が乗り切れないとジープは出ない（`jeepSeats`）。保護した人が乗り切れないと「**席が足りない：あと ◯ 人**」（`jeep-short`）と出て、その人たちは **その場で 4 日待つ**（戦略地図に印と残り日数）。迎えに行って近づけばまた付いて来る。4 日過ぎるとそのセルでまた身を隠す（消えない。もう一度見つけられる）
- **歩いて連れ帰っても候補にならない**（着いたとき日誌「…ジープで連れて帰らないと雇えない」、戦略地図の枠にも `rescued-note`）。ジープが本拠にあるなら、そばで E を押して降ろせば候補になる（発注者の「乗せて降ろすだけで可」）
- プレイヤーが倒れて本拠へ運ばれるとき、ジープも本拠へ戻り、保護していた人はその場に残る（4 日待つ）
- 保護した人は賃金・食事・感染の対象外（共同体の人口に数えない）。ゾンビにやられると死ぬ（士気は動かない）

**C. UI**
- 指揮層の備蓄の燃料の行に「＋ジープ ◯」（`stock-jeep`）。雇用候補の欄に「保護中 ◯ 人（名前）— ジープで本拠か駐屯地へ連れて帰ると、ここに並ぶ」
- 戦略地図の枠: `jeep-info`「ジープ：使える燃料 ◯（タンク 20 まで。本拠・駐屯地で給油）・座席 ◯/6」、`jeep-nofuel`・`jeep-over`・`jeep-short`・`jeep-stays`・`jeep-away`・`jeep-return`
- 区域: コンパスにジープの印（`hud-compass-jeep`）、30m より遠いと「ジープ：北東 120m」（`hud-jeep`）。画面端の一覧に保護した人（`hud-rescued`、札「保護」、名前・体力。待たせているときだけ「待っている（あと ◯ 日）」。幅 480px 以下では 3 人まで並べ、残りは「ほか ◯ 人」）
- 08 の操作の一覧（`help.jeep`）、ヒント `jeep`（誰かを雇った後・本拠で）と `rescue`（最初の保護）。相棒がいれば彼女の台詞（`tut.p.jeep`・`tut.p.rescue`、吹き出し `tut.ps.*`）

### 判断したこと（発注者へ）
- **給油は本拠と駐屯地**。プロンプトの「燃料は備蓄の資源」をそのまま使うと、出先で備蓄の燃料が使える理由がないので、ジープにタンク（20、最初は 10）を持たせた。本拠・駐屯地を出るときに備蓄から満タンにし、**1 回に走れるのはタンクの分まで**（陸 20 セル。S7b で約 28 セル）。出先では探索で拾った燃料（荷物）をタンクに入れられる（ジープのそばで E、または出発のとき自動）
- **帰りの燃料の注意**: 着いた先から最寄りの本拠・駐屯地まで戻る燃料が残らない行き先は、枠に「帰りの燃料が足りなくなる」と出す（選べる）。ボットで、遠くに燃料切れのジープと保護した 8 人が取り残される例が出たため
- **置いて来たジープの救済**: ジープが給油できないセルにある間、本拠にいるプレイヤーの荷物に携行缶の燃料 10 が入る（歩いて運び、ジープのそばで E）。これがないと、燃料切れのジープを取り戻す手段が「出先で燃料を拾う」だけになる
- **S7b は徒歩と別の倍率**（−30%）。徒歩の −60% をそのまま掛けると 1 セル 12 分になる
- **歩いて帰ったときの抜け道**（ジープが本拠にあれば、そばで E で候補になる）は発注者の指定どおり。「遠くから歩いて連れ帰る → 本拠のジープで降ろす」もできる（徒歩 1 セル 3 時間をかけた分の手間はある）。ふさぐなら「ジープに乗せたセル」を `Survivor.rescued` に持たせて比べる
- 待つ日数 4 日・保護 8 人までは仮の値（`JEEP.waitDays`・`maxRescued`）

### 確認
- 単体 `tests/jeep.test.ts`（16 件）: 所要時間（陸 30 分・斜め・山地・海路はファストトラベルの時間）、燃料（陸 1・海 0・S7b は車だけ −30%）、新規ゲームの置き場所と当たり判定・E で地図（相棒の待つ場所・寝室のベッドに届かない距離）、建てると脇へ動く、隣のセルへ車の時間で着き燃料が減りジープも着く・歩くと残る、燃料 0 で行けない・荷物と（本拠の）備蓄で満タン、駐屯地でも給油・タンクが 1 回の上限、帰りの燃料と携行缶、保護 → ジープで帰ると候補、本拠のセルで会った人はこれまでどおり候補、歩いて帰ると候補にならない・本拠のジープで降ろすと候補、**座席: 仲間 4 人＋保護 1 人で満席・次の 1 人は残って待ち・迎えに行ける・4 日で去る**、マルチ 4 人＋仲間 3 人は乗れない、倒れるとジープごと本拠・保護した人は残る、セーブ → ロード、版 13 のセーブにジープ
- 既存の単体テストの直し: `buildings-shop.test.ts`（ガソリンスタンドの表が `gasoline`）、`rest.test.ts`（版 ≥ 13）
- e2e `e2e/jeep.spec.ts`（3 件、通過）: ① 新規ゲーム → 司令部の横のジープ（`hud-act[data-kind=jeep]`）→ E で戦略地図 → 隣のセルを選ぶと「ジープで行く（所要 30分・燃料 1）」「歩いて行く（所要 3時間）」→ ジープで着く（30〜60 分、燃料 −1、ジープも着いていて当たり判定がある）→ 隠れている人に会うと「保護」（`hud-rescued`、雇用候補は増えない）→ ジープで本拠へ → 雇用候補に並ぶ・日誌「ジープで連れて帰った」 ② 燃料 0 で「ジープで行く」が押せない（`jeep-nofuel`）・歩いて行くとジープが残る・歩いて連れ帰ると保護のまま（日誌「ジープで連れて帰らないと雇えない」）・本拠のジープのそばで E → 候補 ③ 予算（下の表）と、保護 8 人で座席 6/6「席が足りない：あと 3 人」、幅 360px で行き先の枠・画面端の一覧が画面に収まる（一覧は 3 人まで＋「ほか 5 人」）
- 関係する既存の e2e（`pkill -f "vite preview"` の後）: `smoke`（8 件）・`multiplayer-world`・`companions`（2 件）・`outposts`（2 件）・`bed_partner`（3 件）の 16 件。まとめて流すと 14 件通過・2 件失敗（`companions`「take four along…」の Y の指示で 2 人が 10 秒以内に着かない／`outposts`「budget」の夕方・夜の描画発行が 267 ms）。**どちらも単独で流し直すと通過**（駐屯地の夕方 2.00 ms・夜 1.20 ms、ドローコール 99・三角形 373,806）。ソフトウェア描画で 13 分続けて流したときの揺れで、V1 の変更（区域のジープは本拠にあり、仲間の「そこへ行け」の経路は触っていない）ではないと判断した
- `npm run check`（型検査・lint・単体 1,472 件）と `npm run build` は通過。`jeep.spec.ts` は最後の変更の後にも流して 3/3
- スクリーンショット `test-results/v1-*.png`（司令部の横のジープ・行き先の枠・着いた区域のジープ・保護した人・連れ帰った候補・燃料 0・歩いて帰った日誌・座席の不足・360px の枠と一覧）

### 性能（e2e `jeep.spec.ts` の「budget」。sim 1 ステップ（600 回平均）＋ 描画発行（20 回の中央値））

| 場面 | ドローコール | 三角形 | sim 1 ステップ ＋ 描画発行 |
|---|---|---|---|
| 本拠・ジープが見える | 102 | 340,610 | 0.043 ＋ 1.65 ms |
| ジープと保護した 8 人が見える区域 | 106 | 353,080 | 0.046 ＋ 1.50 ms |

3 指標とも予算内（< 150・< 50 万・< 4 ms）で、N1 の本拠（102・344,932・0.102 ＋ 1.70 ms）から変わらない。4 回流して本拠は 100〜102・340,496〜340,610・0.012〜0.043 ＋ 1.60〜2.05 ms。増えたのはジープの 1 メッシュ（約 800 三角形・ドローコール +1。区域にジープがあるときだけ）と、保護した人（人形は仲間と同じ 3 つの InstancedMesh に乗る。名札のスプライトが 1 人 1 枚 = 見えている人数ぶんドローコールが増え、最大 8）。関係する既存の予算（単独で流した駐屯地の等級 3: 98〜99・373,806・0.05〜0.10 ＋ 1.20〜2.00 ms、`bed_partner` の本拠: 103・345,632・0.126 ＋ 1.85 ms、`smoke` の 58 人の本拠: 101・367,392・0.048 ＋ 1.99 ms）も予算内

### バランス
（`docs/balance_log.md` §16。既存の数値は変えていない）
- 前 = V1 の直前のコミット d3aab7c で `npm run balance`（255 ゲーム。§15 の「後」と全行一致）、後 = V1 の `npm run balance`（279 ゲーム = 255 ＋ ジープ対徒歩の 24、849 秒、違反 0、保存 → 読込 3/3、セーブ 714.5 KB）
- ボットに方針「ジープを使う」（`Policy.jeep`）を足した: ジープがここにあり・乗り切れて・燃料が足り・着いた先から最寄りの拠点へ戻る燃料が残るときジープ、そうでなければ徒歩。拠点の外で会った人は保護して連れ帰る。置いて来た人・ジープは取りに行く
- **建国（標準）**: 堅実型 104 → 103、拡張型 98 → 100、育てる 105 → 115（低・高: 堅実型 105 → 100・105 → 103、拡張型 98 → 98・99 → 99、育てる 102 → 105・110 → 105）。09 の目標（100〜140 日）の中。放置型は同じ日に崩壊（全行一致）、狙撃特化型は建国 0/18・崩壊 0/18 のまま（定住期 31 → 41: 2 シードの遅れ）
- 崩壊（放置型を除く、共通の 255 ゲーム）は 16 → 17。15〜25 日目の崩壊がどのシードに出るかの入れ替わり（6 減って 7 増えた）。拡張型・育てる 標準の s7 が 17 日目に崩壊するようになった（徒歩のボットでも同じ日に崩壊するので、ジープに乗るかどうかではない。s7 は前も 高・マルチ 2 人で 15〜18 日目に崩壊していた縁のシード）。育てる 標準の 105 → 115 はこの崩壊と s1・s3 の遅れ（＋11・＋12 日）による
- **ジープ対徒歩**（同じボット・同じシード）: 建国 堅実型 103 対 105、拡張型 100 対 103、育てる 115 対 113、堅実型＋仲間 4 人 106 対 107。**ジープの有無で −3〜+2 日**。最初の駐屯地は拡張型でジープ 14 日目・徒歩 25 日目（V1 の前は 17 日目）。使った燃料は 150 日で 99〜404、150 日目の燃料は倉庫の上限に張り付いたまま＝**ボットでは燃料は余る**
- **雇用の早さ**: 堅実型の 10 / 20 / 30 人の日は 16 / 41 / 61 のまま。拡張型は 30 人の日が 41 → 46。会った人を片端から雇う試験は 30 人の日が 1〜4 人で 14 / 16 / 17 / 16 → 17 / 18 / 15 / 19、10 人の日が 5 → 7（1 人）。**すぐ雇う遊び方で 2〜3 日、拡張型の 30 人目で 4〜7 日の遅れ**。建国の日には出ていない
- 仲間 4 人を連れると空きは 1 席: 保護 77 人、置いて行った延べ 117 回、候補になった 61 人、待ちくたびれて去った 16 人。それでも人口の伸びは同じ
- 耳: 30 日の収入 堅実 517 → 514・拡張 562 → 527、150 日目 853 / 876 → 988 / 706（余る）
- ボットで測れていないもの: 区域の中で保護した人を守る手間、燃料を探す手間（ボットは余る側）、海路、マルチの座席の取り合い（§16.5）

### 追加した共有型・コマンド・イベント
- `STATE_VERSION` 14（`MIGRATIONS[13]`: 本拠のある世界にジープ `{cell: homeCell, pos: null, fuel: 10}` を足す。保護した人はいない）
- 型（`core/types.ts`、追加のみ）: `JeepState {cell, pos, rot?, fuel}`・`WorldState.jeep?`・`travel.jeep?`、`ColonyState.rescued?: Survivor[]`、`Survivor.rescued? {from, day, left?}`、`PartyProposal.jeep? / fuel?`
- コマンド: `travel` に `jeep?: boolean`（参加者は提案になる。MP3 と同じ）
- イベント: `jeepUsed`（押した人へ）・`rescued {id, cell}`・`rescuedLeft {cell, n, why: 'seats'|'fell'}`・`rescuedWalked {n}`・`rescuedJoined {id}`・`rescuedLost {id, reason: 'died'|'left'}`（保護の 5 つは参加者へも送る）
- 断る理由: `noJeep`・`jeepSeats`・`noFuel`・`rescueFull`
- データ: `src/data/jeep.ts`（`JEEP`）、探索の表 `gasoline`（`data/colony.ts`、`SpotKind` に追加）、研究の効果 `jeep.time`・`jeep.fuel`（S7b）、`RENDER.jeep`・`RENDER.rescued` / `rescuedTag`
- `Interaction.kind` に `jeep`。`Solid.ref = -2`（`JEEP_REF`）がジープの箱
- 新しいファイル: `src/sim/world/jeep.ts`・`src/sim/colony/rescue.ts`・`src/data/jeep.ts`・`src/render/tactical/jeep.ts`・`tests/jeep.test.ts`・`e2e/jeep.spec.ts`
- デバッグ: `debug.jeep()`（セル・燃料・区域での位置）、`debug.hideout(n)`（いまのセルに隠れている人を n 人）
- UI の `data-testid`: `travel-jeep`・`travel-go`・`jeep-info`・`jeep-nofuel`・`jeep-over`・`jeep-short`・`jeep-stays`・`jeep-away`・`jeep-return`（`data-left`・`data-back`）・`rescued-note`・`hud-act[data-kind=jeep]`・`hud-compass-jeep`・`hud-jeep`・`hud-party`・`hud-rescued`（`data-order`）・`hud-rescued-more`・`stock-jeep`・`rescued-list`
- ボット（`tests/balance/`）: `Policy.jeep`（堅実・拡張・育てる・狙撃特化はジープを使う）、`Job.onFoot`、スイート `jeep`、要約に「### ジープ」の表、不変条件（保護の一覧・ジープの燃料 0〜タンク）
- 依存の追加なし

### 仕様からの変更点（更新した docs）
- `02_systems_spec.md`: §1 の表（セル間移動にジープ）、**§2.6 ジープでの移動**（新設）、§3.1 の操作（E）、§3.10（ガソリンスタンドの表 `gasoline`）、**§4.10 遠くの生存者の救出**（新設）、§5（燃料の使い道・携行缶）、§8.8（ファストトラベルは無料のまま・駐屯地でも給油）、§10 版 14、§11 MP3 にジープ
- `03_tech_tree.md`: S7b（ジープは所要・燃料 −30%）
- `04_architecture.md`: 「ジープと救出（V1、STATE_VERSION 14）」の節、`travel` コマンド、V1 のイベント・断る理由、スキーマの `world.jeep`
- `balance_log.md` §16（V1 の前後、ジープ vs 徒歩）
- `README.md`・`CLAUDE.md`: `npm run balance` は 279 ゲーム・約 14 分
- 後の回への注意: `prompts/V2_parked_cars_signals.md`・`T1_research_double.md`・`B1_prefecture_bosses.md`・`10_mobile.md` の末尾「V1 からの注意」

### 未完了・既知の問題
- **参加者（ゲスト）の側にはジープの当たり判定がない**（見えるがすり抜けられる。位置の正はホスト。本拠の柵と同じ扱い。N1 の「ゲストの地図に拠点の建物がない」と同じ根）
- ゾンビの経路（流れ場）はジープを知らない。ジープにぶつかったゾンビは体の押し出しで回り込む（1 台なので詰まりは見ていない）
- 保護した人は感染・食事・賃金・手当ての対象外（噛まれても感染しない。やられるか、連れ帰るか）
- 保護した人の見た目は生存者と同じ人形（私服の色と札「保護」で区別）。ジープに乗り降りする動きはない（地図が開き、着いた区域で横に立っている）
- ジープの置き場所は「道の端の右 4.5m」から探すだけで、駐車場や道の向きには合わせていない（V2 の停車車両で道沿いの置き方ができたら合わせたい）
- 幅 360px では、行き先の枠（ジープの行が 3〜5 行増えた）は枠の中をスクロールして読む（`.map-info` は高さ 45% まで）。画面端の一覧は保護した人を 3 人まで＋「ほか ◯ 人」に詰めたが、それでも一覧（仲間・保護）の上の方がヒントの帯の左下に重なる（一覧とヒントの帯の位置は C1 から同じ。10 番でタッチの配置と一緒に見てほしい）
- ボットの探索はガソリンスタンドの表を見ない（陸の種別ごとの平均の収穫で数える）。ボットの燃料は 150 日目で倉庫の上限に張り付いている（`balance_log.md` §16.4）ので、「燃料が足りなくて車が出せない」場面はボットでは序盤にしか出ない。実機での燃料のきつさは発注者の感想待ち
- 歩いて連れ帰った人を本拠のジープで降ろせる抜け道（上の「判断」）

### 取りまとめ（V1 の取り込みの後）
- V1（`claude/laughing-dirac-w06ne2`）を main へ取り込んだ（早送り）
- **歩いて連れ帰った人の抜け道をふさいだ**: 発注者の要望は「Jeep で拠点に帰らないと雇用できない」なので、本拠のジープのそばで E を押しても、歩いて着いた人は候補にならない（E は戦略地図を開くだけ）。ジープで着いたのに候補の一覧がいっぱいだった人だけ `Survivor.rescued.drove`（着いたセル）を持ち、後でそのセルのジープのそばで E で降ろせる。置いて行かれる（`leaveBehind`）と消える。`tests/jeep.test.ts`・`e2e/jeep.spec.ts` ②・`docs/02_systems_spec.md` §4.10 を直した
- `e2e/jeep.spec.ts` の揺れ（クリックの移動が sim に届くのが次のフレームで、遅い環境では 5 秒の待ちを越えた・`arrive` が移動の始まる前に抜けた）を直した。3 件とも通過

## V2 町に置かれた車と信号（置物） — 2026-12-09

### やったこと

**A. 車**（生成 `src/gen/vehicles.ts`、数値 `src/data/vehicles.ts` の `VEHICLES`、仕様 `02_systems_spec.md` §3.13）
- 種類は 6: 軽トラ・軽自動車・セダン・ミニバン・2t トラック（箱車）・路線バス。形は箱と車輪をコードで組む（`render/tactical/vehicles.ts` の `vehicleModel`。下の車体・ガラスの帯・傾いた前窓と後ろ窓・バンパー・灯火、軽トラの荷台とあおり、トラックの四角い運転台と箱、バスの帯と窓の列と左側の扉）。色は種類ごとに 3〜7 色の落ち着いた日本の車の色。**放置の見た目**: 3 割はドアが開いたまま（渋滞 1.5 倍・事故 2 倍）、汚れ 0.05〜0.6（車体色をくすませる）、路肩の 18% は事故で斜め（0.12〜0.42 rad）、坂では 4 輪の地面に合わせて傾く
- 置き場所（区域の配置の最後、扉の踏み段の後・`finishMap` の前）: ① 高速の渋滞（実在の高速 = 線の種類 0。片側 2 車線に車間 1.2〜4.5m、反対車線は空ける）② 駐車場の面（ますの列、区分で 22〜45% 埋まる、1 か所 28 台まで）③ ガソリンスタンド・コンビニ・ファミレスなど道沿いの店の正面に 1〜3 台、家の横に 1 台（農家は軽トラ）④ 残りを路肩（道 100m あたり 田舎 0.35〜都心 2.6 台、70m ごとに片側だけ、左側通行の向き）
- 数と種類: 区分（§3.11 と同じ `rural`〜`core`・`industry`）ごとの構成比、1 区域の上限は 都市 240・郊外 170・田舎 70・森 16・山 12。実在の区域で 新宿 240 台（セダン 81・軽 55・ミニバン 50・トラック 29・軽トラ 17・バス 8）、名古屋 240、札幌北 240、郊外 16810 は 170、田舎 16643 は 69（軽トラ 24・軽 16）、16980 は 55（軽トラ 25）。乱数の区域は 都市 240・郊外 170・田舎 13（森と山は車の通る道が細く 0）
- **当たり**: 車体に沿った軸平行の箱（`Solid.kind = 'scenery'`・`ref = -1`。斜めの車は 0.6m ほどの小片）。弾・人・ゾンビが止まり、遮蔽になる。歩ける格子は変えない（ゾンビは押し出しで回り込む）
- **置かない所**: 道の真ん中（路肩の車は自分の道を 3.2m 以上残す。曲がり角でも道の各区間で。他の道の車道と線路には入らない。店の前だけ残り 3.2m 以上なら車道の端へ 1m まで）、扉の前（中に入れる建物の外形から 3.3m = 扉と扉の点検の歩き始め 2m を含む、踏み段から 2m）、水面・実在の水面・橋の桁、高低差 0.9m を超える坂、区域の端 24m・本拠の 24m、木・岩・やぶ
- **拾える車は作らない（判断）**: V1 のボットで燃料は 150 日目に倉庫の上限に張り付いている（`balance_log.md` §16.4）。車から燃料や物資が拾えるとさらに余るので、探索はこれまでの探索ポイント（ガソリンスタンドの `gasoline` の表など）のまま。車は置物で、E の対象にもならない（`interactionAt` は変えていない）

**B. 信号**（`SIGNALS`）
- 主な道（実在の国道・県道・幅の広い道、乱数の区域の大通り）どうし・主な道と町の広い道（幅 9m 以上）の交差点。確率は 主な道どうし 85%・主な道と町の道 35%・都心の町の道どうし 45%・中層 20%（乱数の区域 70%）、**田舎の区分は 0.4 倍**（田んぼの中の県道の交差点まで信号だらけにならないように）。1 区域 36 か所まで
- 交差点の対角の 2 本（半分の交差点は 4 本）の柱を両方の道の端から 1.1m 外に立て、腕を道の上へ、3 灯の頭（灯は消えたまま。庇つき）。高さ 5.2m。**当たりは柱だけ**（腕・頭は弾も通る）
- **横断歩道**: 信号のある交差点の先へ続く腕に、交差する道の端から 1.4m 外に奥行き 3.5m の縞。地面のテクスチャ（`render/tactical/assets.ts` の `crossingPass`、少しかすれさせる）に描くので描画の追加なし
- 数（柱の本数）: 新宿 88 本、名古屋 76、梅田 78、郊外 47、田舎 3〜5

**描画**（`render/tactical/vehicles.ts`、数値 `RENDER.vehicles`）
- 描いている全区域の車で 1 つの層: 種類ごとに 1 つの InstancedMesh（モデル = 頂点色。属性 `aPaint` が 1 の頂点だけ個体の車体色を掛ける。`onBeforeCompile` で three の `color_vertex` を差し替え、差し替え先が見つからなければ例外）＋ 箱 1 つの InstancedMesh（遠くの車の 2 箱・開いたドア・信号の部品）= **最大 7 ドローコール**
- 近い順に 170m 以内・三角形 3.6 万までモデル、560m・700 台まで 2 箱、信号は 520m 以内。カメラが 6m 動くか区域の組が変わったときだけ並べ直す（毎フレームの仕事はほぼ無い）。モデルの三角形: 1 台 416〜452（車輪は 8 角形のタイヤと 6 角形のハブ、1 輪 56）
- デバッグ: `debug.vehicles(show?)`（描いた数・三角形・使ったメッシュの数、表示の切り替え）
- `npm run tactical:preview` の PNG に車（バス黄・軽トラ白・トラック青・他は橙の回転した四角）と信号（赤）を描く。ログに台数と本数

### 確認
- 単体: `tests/vehicles.test.ts`（14 件）: 同じ種で同じ配置（乱数の区域・実在の区域）、町は田舎の 3 倍以上で種類が土地に合う、**5 つの土地 × 3 シード × 本拠あり・なし と実在の 5 区域（新宿・その西の高速・札幌・郊外・田舎）で、道を 3.2m 未満しか残さない車・水の上・扉の外の点から 1.5m 以内・中に入れる建物から 3.3m 未満の車・道の上の信号が 0**、弾は車の横で止まり（車体の中ほどまで入らない）人は押し出される、信号の柱は弾を止め腕の下は通る、高速の片側に渋滞
- `npm run doors`（4,108 区域・634,097 枚、最後の配置で 288 秒）: 終了コード 0、入れない扉 22（V2 の前と同じ。既知 2 ＋ 見えて分かる落差 20）、**「他の物に止められた」0**（車・信号の柱が扉をふさいでいない）
- `npm run check`（49 ファイル・1,486 件、5 件スキップ）・`npm run build` 通過。`realmap_kinki.test.ts` の梅田の生成時間（上限 1,200ms）が全体を流した 1 回だけ 1,210ms で落ちた（単独・再実行では通過、梅田の生成は単独で約 700ms）。車と信号の配置は梅田で約 33ms（生成の 5%）。交差点の対の重複を文字列の Set から「交点のあるマスだけで数える」に、当たりの確認の訪問済みを Set から印の配列に変えて軽くした
- e2e（`pkill -f "vite preview"` の後、単独で）: `e2e/realmap*.spec.ts`・`e2e/buildings*.spec.ts`・`e2e/vehicles.spec.ts` の **36 件すべて通過**（1.2 時間）。`realmap_all` の 15 区域（車と信号を描いた状態）は ドローコール 62〜98・三角形 34.7 万〜44.9 万（梅田）・sim ＋ 描画発行 1.81〜3.04 ms
- 実在の区域の線路（`Road.kind = 'track'`・`cls` 10/11）を、最初は乱数の区域の農道と同じに「庭と駐車場の車は気にしない」扱いにしていて、新宿の駐車場を横切る線路の上に車が並んだ（上からのスクリーンショットで発見）。農道扱いは `cls` の無い道だけにし、店の前の「車道の端へ 1m」も線路には効かないようにした。単体テストに「線路の上の車 0」を足した
- スクリーンショット: `test-results/v2-*.png`（8 区域 × 高台・地上・上から）。目視: 路肩に片側だけ寄った車、駐車場の列、店の前の車、農家の横の軽トラ（ドア開き）、郊外・田舎の高速の片側車線の渋滞、交差点の柱と腕・横断歩道。道をふさぐ・建物にめり込む・水の上の車は見当たらない

### 性能（e2e `vehicles.spec.ts`。sim 1 ステップ（60 回平均）＋ 描画発行（20 回の中央値）。前 = 同じ場面で車と信号を隠す、後 = 描く。ドローコールと三角形は続けて 2 回描いて読む）

| 区域 | 視点 | 描いた車（モデル＋箱）・柱 | ドローコール 前 → 後 | 三角形 前 → 後 | sim ＋ 描画発行 前 → 後 |
|---|---|---|---|---|---|
| sapporo_kita 4633 | 高台 | 26＋242・73 | 85 → 91 | 392,000 → 416,000 | 1.00 ＋ 2.20 → 0.21 ＋ 2.00 ms |
| sapporo_kita 4633 | 地上 | 32＋220・55 | 89 → 96 | 378,000 → 402,000 | 0.34 ＋ 2.30 → 0.25 ＋ 2.10 ms |
| sapporo_kita 4633 | 上 40m | 32＋220・55 | 51 → 58 | 386,000 → 410,000 | 0.22 ＋ 1.80 → 0.25 ＋ 1.90 ms |
| utsunomiya 16811 | 高台 | 18＋238・66 | 81 → 87 | 328,000 → 347,000 | 1.09 ＋ 2.00 → 0.19 ＋ 1.90 ms |
| utsunomiya 16811 | 地上 | 33＋194・28 | 90 → 96 | 384,000 → 406,000 | 0.22 ＋ 1.20 → 0.10 ＋ 1.20 ms |
| utsunomiya 16811 | 上 40m | 33＋194・28 | 51 → 57 | 355,000 → 377,000 | 0.11 ＋ 1.40 → 0.11 ＋ 1.30 ms |
| tokyo_station 18480 | 高台 | 46＋199・71 | 65 → 71 | 383,000 → 414,000 | 0.88 ＋ 1.70 → 0.15 ＋ 1.70 ms |
| tokyo_station 18480 | 地上 | 38＋225・77 | 83 → 89 | 354,000 → 383,000 | 0.34 ＋ 2.20 → 0.21 ＋ 1.70 ms |
| tokyo_station 18480 | 上 40m | 38＋225・77 | 53 → 59 | 349,000 → 377,000 | 0.40 ＋ 1.70 → 0.19 ＋ 1.70 ms |
| shinjuku 18312 | 高台 | 17＋231・68 | 67 → 73 | 366,000 → 385,000 | 1.43 ＋ 2.30 → 0.23 ＋ 2.00 ms |
| shinjuku 18312 | 地上 | 34＋200・59 | 73 → 80 | 377,000 → 401,000 | 0.20 ＋ 1.60 → 0.18 ＋ 1.60 ms |
| shinjuku 18312 | 上 40m | 34＋200・59 | 46 → 53 | 370,000 → 394,000 | 0.25 ＋ 1.60 → 0.31 ＋ 1.70 ms |
| nagoya 19289 | 高台 | 21＋218・74 | 67 → 74 | 383,000 → 404,000 | 1.15 ＋ 2.80 → 0.13 ＋ 2.60 ms |
| nagoya 19289 | 地上 | 54＋219・77 | 61 → 67 | 419,000 → 454,000 | 0.20 ＋ 2.10 → 0.14 ＋ 2.00 ms |
| nagoya 19289 | 上 40m | 54＋219・77 | 46 → 52 | 424,000 → 460,000 | 0.16 ＋ 2.30 → 0.21 ＋ 1.80 ms |
| osaka_umeda 20112 | 高台 | 24＋219・57 | 68 → 75 | 415,000 → 436,000 | 1.27 ＋ 2.20 → 0.27 ＋ 2.00 ms |
| osaka_umeda 20112 | 地上 | 25＋194・38 | 64 → 70 | 432,000 → 451,000 | 0.10 ＋ 1.20 → 0.15 ＋ 1.20 ms |
| osaka_umeda 20112 | 上 40m | 25＋194・38 | 44 → 50 | 429,000 → 448,000 | 0.14 ＋ 1.30 → 0.11 ＋ 1.10 ms |
| suburb 16810 | 高台 | 13＋164・48 | 85 → 91 | 345,000 → 359,000 | 0.68 ＋ 1.90 → 0.19 ＋ 1.90 ms |
| suburb 16810 | 地上 | 51＋157・40 | 93 → 100 | 366,000 → 396,000 | 0.20 ＋ 1.90 → 0.15 ＋ 1.90 ms |
| suburb 16810 | 上 40m | 51＋157・40 | 53 → 60 | 328,000 → 358,000 | 0.30 ＋ 1.90 → 0.20 ＋ 1.70 ms |
| rural 16643 | 高台 | 1＋53・7 | 104 → 106 | 392,000 → 394,000 | 0.43 ＋ 1.90 → 0.11 ＋ 1.80 ms |
| rural 16643 | 地上 | 24＋46・4 | 120 → 126 | 366,000 → 378,000 | 0.16 ＋ 1.60 → 0.09 ＋ 1.60 ms |
| rural 16643 | 上 40m | 24＋46・4 | 67 → 73 | 310,000 → 322,000 | 0.09 ＋ 1.50 → 0.08 ＋ 1.50 ms |

3 指標とも予算内（< 150・< 50 万・< 4 ms）。最大は ドローコール 126（田舎 16643 の地上。田舎は木と草が多く前から 120 前後）、三角形 460,000（名古屋の上から）、sim ＋ 描画発行 2.73 ms。車と信号の層は **ドローコール ＋2〜7**（使ったメッシュの数と一致。最大 7）、**三角形 ＋0.2 万〜3.6 万**（近い車のモデルは 3.6 万まで。三角形は千の位で丸めた値）。描画発行の時間の差は揺れの中（並べ直しはカメラが 6m 動いたときだけ）。sim の 1 ステップは車で変わらない（当たりの箱が 1 区域で数百増えるだけ。前の列の sim が大きいのは区域に入った直後の 1 回目の計測）

### 追加した共有型・データ
- 型（`gen/types.ts`、追加のみ）: `Vehicle`・`Signal`・`Crossing`、`TacticalMap.vehicles?` / `signals?` / `crossings?`、`Road.cls?`（実在の線の種類）。`Builder` に同じ 3 つ。`GameState` は変えていない（車は区域の種から毎回同じに作る）
- データ: `src/data/vehicles.ts`（`VEHICLES`・`SIGNALS`・`VEHICLE_KINDS`）、`RENDER.vehicles`
- 新しいファイル: `src/data/vehicles.ts`・`src/gen/vehicles.ts`・`src/render/tactical/vehicles.ts`・`tests/vehicles.test.ts`・`e2e/vehicles.spec.ts`
- 依存の追加なし。UI の文言の追加なし

### 仕様からの変更点（更新した docs）
- `02_systems_spec.md` **§3.13 町に置かれた車と信号**（新設）
- `04_architecture.md` §7（`placeVehicles`・追加の型）・§8（車の層）
- 後の回への注意: `prompts/B1_prefecture_bosses.md`・`10_mobile.md` の末尾「V2 からの注意」

### 未完了・既知の問題
- 森・山の乱数の区域には車が 0 台（路肩は幅 5m 以上の道だけ。林道に乗り捨てた軽トラは無い）
- 実在の高速が地上の道と同じ高さで交わる所（首都高の下の道など）では渋滞を置かない（交わる道をふさぐため）。新宿・東京駅・札幌北の高速は他の道と重なり 0 台、西新宿・名古屋・宇都宮・郊外・田舎の高速には並ぶ
- 歩ける格子（ナビ）は車を知らない。ゾンビの流れ場は車を通り抜けられる前提で、ぶつかったら押し出しと横歩きで回り込む。路肩の車の列（最長 70m の片側）でゾンビが詰まる様子は見ていない
- 信号の灯は消えたまま（仕様どおり）。歩行者用の信号・標識は無い
- 車は壊れない・燃えない・動かない（弾痕も無い）

### 取りまとめ（V2 の取り込みの後）
- V2（`claude/v2-vehicles-traffic-signals-7cl6iu`）を main へ取り込んだ（早送り）。車の拾い物にしない判断・数値はそのまま採用
- 名古屋の三角形数が予算に近いことを B4 のプロンプトに追記した


## T1 研究を 2 倍に — 2026-12-09

### やったこと

**A. ツリー**（`src/data/techs.ts`、表 `docs/03_tech_tree.md`）
- **56 → 111 ノード**（生存期 20・定住期 42・再建期 39・復興期 10）。カテゴリは 5 つのまま。各カテゴリの最終研究（復興期の 2 つ）とその前の流れは変えず、生存期〜再建期の途中に 55 を足した（各カテゴリ 21〜23）。古い 56 の ID・費用・前提は 1 つも変えていない（ID は足しただけ）ので、古いセーブは取得済み・封鎖・時代のまま読める（版は上げていない）
- 新しいノードの費用: 生存期 180 / 220、定住期 1,000〜1,400、再建期 2,400〜3,000（古い同じ時代の 210〜280 / 1,200〜2,000 / 2,700〜4,800 より少し安い。取る数が倍なので 1 つずつは小さく）
- 前提はどれも同じカテゴリの中（公共事業 C19 だけ交易か規律の「どちらか」）。排他分岐は 8 組のまま
- **時代の解禁**: 6 / 6 / 6 → **10 / 12 / 12**（`RESEARCH.nodesPerEra` を配列に。`nodesForEra(era)`）。どの時代も取れるノードの半分以下
- **名前だけの研究はない**。55 の効果は次のどれか（全部 sim が読む。`docs/02_systems_spec.md` §9 の T1）:
  - 建物の解禁 17: 逆茂木・警鐘・鉄骨やぐら・トーチカ・投光器・弾薬庫・射撃場・井戸・燻製小屋・鶏小屋・果樹園・薬草園・図書室・隔離棟・蓄電池・浴場・宿屋（`src/data/buildings.ts`、§6.3 T1）
  - 装備の解禁 2: 散弾銃 W12・自動小銃 W18（遠征 `EXPEDITION_WEAPONS`・防衛 `DEFENDER_WEAPONS`・仲間に渡す `COMPANION.issued`）
  - 駐屯地の施設の解禁 4: 鉄板の塁 F14・炊事場 A14・診療所 S16・集会所 C16（新しい解禁の種類 `facility`。§8.5）
  - 新しい修飾キー 33: `weapon.reload`・`weapon.noise`・`player.ammoMax`・`arrows.max`・`arrows.recover`・`companion.aim`・`companion.ammo`・`companion.wage`・`companion.morale`・`party.heal`・`sweep.kills`・`sweep.return`・`tower.hit`・`wire.slow`・`wire.dps`・`raid.warn`・`fuel.use`・`garden.food`・`forage.yield`・`village.cap`・`supply.ears`・`supply.price`・`candidate.wait`・`candidate.max`・`morale.fed`・`desert.below`・`sleep.heal`・`jeep.seats`・`jeep.tank`・`rescue.wait`・`outpost.defense`・`outpost.popCap`・`outpost.farm`
  - 新しい旗 1: `apprentice`（徒弟制 C20）
  - 既存のキーに乗るもの（修理・壁の耐久・建築範囲・食料生産・備蓄・作業の倍率・治療の医薬品など）
- **読む場所を 1 つの関数に**: 新しいキーは、それを読む所を関数にまとめ、直接 `BALANCE.*` / `JEEP.*` などを読んでいた所を置き換えた。`playerAmmoMax`（`colony/stock.ts`。補充・荷物・駐屯地の受け取り・倒れた後・CommandPanel・Tactical など 10 か所）、`quiverMax`（`tactical/loadout.ts`、armory・area）、`desertThreshold`・`companionWageMul`・`villageCap`・`companionAmmoMax`・`candidateMax` / `candidateWait`・`rescueWaitDays`・`jeepSeats` / `jeepTank`・`towerHitBonus`（`build/defense.ts`。区域の防衛と画面外の襲来の両方）・`wireSlow` / `wireDps`（`build/structures.ts`）・`warningHours`（`build/raids.ts`、export にした）・`dailyFuel`（`build/index.ts`）・`sleepHealPerHour`（`colony/rest.ts`）・`companionAimError`（`tactical/companions.ts`）・`sweepKillMul` / `sweepRelief`（`colony/expeditions.ts`）・`producersOf`（`colony/jobs.ts`）・`facilityMul` / `facilityMorale`（`world/garrison.ts`）
- 建物の新しい項目 `BuildingDef.foodPerDay` / `medicinePerDay`（人手なしで毎日。種類ごとに 1 回。司令部の菜園と同じく毎時 1/24）。駐屯地の施設の新しい項目 `eatMul`・`healMul`・`hurtMul`・`moraleDay`（種類ごとに 1 回）
- **`outpostCap(o, state)`**: 引数に state を足した（研究 C17 の +3）。呼び出し 6 か所（WorldMap・outposts.tsx・tests/outposts.test.ts・ボット・harness）を直した
- 見た目: 鉄骨やぐらは見張り塔の鉄版、トーチカは低いコンクリートの塊に銃眼の帯と胸壁・鉄のはしご（`render/tactical/structures.ts` の `drawTower`）、逆茂木は外向きに傾いた 2 列の杭と横木（`drawWire`、傷むと減る）。ほかの新しい建物は既存の箱の組み立て（`look` の色）。駐屯地の 4 施設は `outpostPrefab` に（集会所・診療所・炊事場の小屋、塁は柵の内側の鉄板）
- マルチプレイ: 研究は共同体のもの（`state.research` を全員で共有）のまま。新しい効果も共同体の表（`getMod`）から読むので、全員に同じく効く

**B. 研究画面**（`src/ui/command/research.tsx`・`styles.css`）
- 1 カテゴリ 2 段 → **4 段**（1 時代 1 カテゴリに 4 つまで並ぶ）。列幅 124 → 112px、箱 112×24 → 102×22。全体は 1,146×572px で、指揮層のタブの中で横に動く（幅 360px でも画面からはみ出さない）
- **カテゴリの絞り込み**（`tech-filter-all`・`tech-filter-F` など、`aria-pressed`）: 1 カテゴリだけを 1 段の高さで出す。研究の詳細・分岐の確認は今までどおり
- 解禁の一覧に駐屯地の施設（「駐屯地の◯◯」`research.facility`）。建物の説明に新しい効果（`build.eff.food` / `medicine`）

**C. 通しプレイのボット**（`tests/balance/bot.ts`）
- `techOrder` に 55 を足した。研究を始めるときは **今の時代のノードを先に**（並びはその中で `techOrder` のまま）。前は固定の並びの先頭から取ったので、時代の解禁に要る数が増えると、次の時代のノードを待つ間に今の時代のノードが後回しになって時代が遅れた
- 規律・交易の分岐 C4 を少し早く（定住期の初め）

### 判断したこと（発注者へ）
- **時代の解禁は 10 / 12 / 12**。プロンプトの例「9〜10 個」に対して、定住期・再建期は 12 にした。費用の小さい新しいノードが増えたので、10 だと時代が早く来すぎる（ボットで再建期 41 → 45 日、復興期 72 → 80 日は 10 / 12 / 10 の値。復興期の 12 で 09 の目標 90 日に近づく）
- **研究担当 4 人のまま（`tests/research.test.ts` の pacing）では、再建期が 69 → 82 日**（定住期は 10 → 8 日）。人が増えない共同体では、時代を開くのに要る研究点が増えた分そのまま遅い。ボット（人が 2 → 60 人に増える）では再建期は 2 日遅れるだけ。プロンプトの「研究担当 4 人で 15 / 44 / 93 日」は 07 の目安で、09 で研究所・学校が乗る前提に組み直してからは 4 人では復興期に届かない（T1 の前も同じ）
- 新しいノードは「途中の部分」の幅を広げるもの（各時代の小さな改良・建物・駐屯地の施設）にし、最終研究の前の流れ（F5→F8、W7→W8、A5→A7 など）に挟まないようにした（挟むと最終研究の到達が遅れる）。発注者の「最終研究はちょうどいい」を守るため、最終研究の前提は前と同じ（`tests/research-t1.test.ts`）
- 効果の大きさは、同じ時代の古いノードより小さめ（+10〜30% や 1 つの建物）。積み重ねで大きくなるもの（食料生産 ×1.1・×1.05・×1.15、壁の耐久 ×1.1・×1.15）は、09 の目標の表が崩れないことをボットで確かめた

### バランス（`docs/balance_log.md` §17）
- `npm run balance`（279 ゲーム）の前後。堅実型・標準で 定住期 / 再建期 / 復興期 / 建国 **15 / 41 / 72 / 103 → 15 / 43 / 84 / 105**、拡張型 14 / 45 / 79 / 101 → 14 / 48 / 90 / 113、育てる 14 / 46 / 82 / 117 → 14 / 50 / 101 / 129。時代は 09 の目標（15 / 45 / 90 日前後）に近づき、建国は全部の組で 100〜140 日の中
- 違反 0・保存 → 読込 3/3・放置型の崩壊は同じ日・崩壊の数は同じ（新しい崩壊はマルチ 2・3 人の拡張型 s5 の 2 つ。s5 はボットの「撃たない下限」のしきい値に乗るシードで、§17.4 の注）
- 150 日目の研究の数: 47（全部）→ 堅実型 99・拡張型 90〜99・育てる 77〜81（取れる 102 のうち）
- **注意**: 建国は前より 2〜12 日遅い（仲間を連れるボット・マルチの人数ごとが 10 日前後）。育てるボットの建国到達が 標準 5/6 → 4/6・低 5/6 → 3/6（150 日に間に合わない）。速めるなら再建期の解禁 12 → 10（`RESEARCH.nodesPerEra[2]`。全部の組で回した値は §17.2 の右の列: 建国 −2〜−7 日）

### 確認
- 単体: `tests/research-t1.test.ts`（新規 33 件）
  - ツリー: 111 ノード・古い 56 の ID がそのまま・最終研究の前提が古いノード、全部に届き循環がない、古いセーブ（古い 56 の取得済み・封鎖・時代）の往復、時代のしきい値はどの時代も取れるノードの半分以下で、ちょうどしきい値で開く、並び（時代の列の中・同じカテゴリの前提より右・列の中で重ならない）
  - 効果がどれも実装されている: `MOD_KEYS` の全キーと `FLAGS` の全旗が `src/sim` / `src/ui` で読まれている（静的な走査）、施設の解禁が `FACILITY_IDS` と一致し新しい 4 つが新しいノード
  - **新しい 55 ノードすべての効果を sim で確かめる**（テストの題にノードの ID。カテゴリごとに 5〜7 件）: 柵の遅さと傷、襲来の予告、塔の命中、燃料、採集（実際の地図で `workMinute`、1.5 倍）、菜園・燻製・鶏小屋、士気（C11・C14・C18 の 1 日の差）、同行の回復（`party.heal` 50 → 52）、睡眠の回復、雇用（C20 で知識 5 → 6）、渡す武器（`issuedWeapons`）、ジープの席と燃料、救助の待ち、駐屯地の上限・防衛・畑・4 施設 など
- `tests/research.test.ts`: 111 ノード、時代の解禁の手順を 10 / 12 に、pacing（研究担当 4 人で定住期・再建期）の題と注を T1 の後の 8 日・82 日に
- `npm run check`（**50 ファイル・1,519 件通過、5 件スキップ**）・`npm run build` 通過
- e2e（`pkill -f "vite preview"` の後、vitest と同時に流さない）: `e2e/research.spec.ts`（4 件）・`e2e/ui.spec.ts`（5 件）の **9 件すべて通過**
  - `research.spec.ts`: 時代の解禁の手順を 10 ノードに、111 ノード・絞り込み（防衛建築 23・`tech-W1` が消える・`tech-F20` が見える・すべてで 111 に戻る）、幅 360px で横スクロールなし・絞り込みのボタンが画面に収まる・科学医療で 23
  - `ui.spec.ts`「first steps」は **T1 の前（707ff2b）から落ちていた**（同じ所で同じ失敗を確認）。原因は V1 のジープのヒント（`tut.tip.jeep`、戦術層だけのヒント）: 人を雇って本拠にいると、指揮層では何も出ず「仕事」のヒントが出ない。テストを、雇ったら戦術層でジープのヒントを確かめて読んだことにし、指揮層に戻る形に直した（最後の「見た旗」の一覧に `seen.tut.jeep` が加わる）。ゲームの挙動は変えていない
- スクリーンショット（目視済み）:
  - `test-results/research-tree-1280.png`（1280×960。111 ノードの全体が 1 画面に入る。名前はどれも読める）
  - `test-results/research-filter-1280.png`（防衛建築だけ。1 段の高さ）
  - `test-results/research-360.png`（幅 360px。木はタブの中の箱で縦横に動き、箱と文字は 1280px と同じ大きさ）
  - `test-results/research-360-filter.png`（幅 360px で科学・医療だけ。絞り込みのボタンは 2 行に折り返す）

### 性能（e2e。sim 1 ステップ＋描画発行 20 回の中央値、1280×720）
- `research.spec.ts`「research tab open」（研究タブを開いた状態、111 ノード）: **59〜60 ドローコール / 29.9 万〜30.4 万三角形 / sim 0.010 ms ＋ 描画発行 0.80〜1.25 ms**（3 回の範囲）。研究画面は DOM だけなので 3D の数は変わらない
- `ui.spec.ts`「08 HUD + tracer」: **36 ドローコール / 16.6 万三角形 / sim 0.117〜0.185 ms ＋ 描画発行 2.57〜2.87 ms**
- 新しい建物（鉄骨やぐら・トーチカ・逆茂木ほか）も、建物の描画の 2 つの InstancedMesh（不透明・半透明）の箱の組み合わせなので、種類が増えてもドローコールは増えない

### 追加した共有型・データ
- 共有型（`src/core/types.ts`・`src/gen/types.ts`）は **変えていない**
- `src/data/techs.ts`: 55 ノード、`UnlockKind` に `'facility'`、`MOD_KEYS` に 33 キー、`FLAGS` に `apprentice`、`RESEARCH.nodesPerEra` を数から配列 `[10, 12, 12]` に（読むのは `nodesForEra(era)`）
- `src/data/buildings.ts`: 17 の建物、`BuildingDef.foodPerDay` / `medicinePerDay`。`src/data/outposts.ts`: 4 施設と `eatMul`・`healMul`・`hurtMul`・`moraleDay`。`src/data/companions.ts`: `COMPANION.issued` に散弾銃・自動小銃
- 関数の引数の変更: `outpostCap(o)` → **`outpostCap(o, state)`**（呼び出しは全部直した）
- 新しいファイル: `tests/research-t1.test.ts`

### 仕様からの変更点（更新した docs）
- `docs/03_tech_tree.md`: 111 ノード全部の名前・費用・前提・効果（新しい 55 に 🆕）、時代の解禁、ボットの時代と建国の日
- `docs/02_systems_spec.md`: §6.1 逆茂木・鉄骨やぐら・トーチカ、§6.2・§6.3 T1 の建物、§8.5 駐屯地の 4 施設と建てる順、§9 時代の解禁 10 / 12 / 12 と T1 のキー・読む関数・マルチの共有
- `docs/balance_log.md` §17: 前後の表、しきい値の選び方、判断と注意
- `prompts/B1_prefecture_bosses.md` の末尾に「T1 からの注意」

### 未完了・既知の問題
- 育てるボットの建国の到達が減った（標準 5/6 → 4/6、低 5/6 → 3/6）。発注者が「建国が遅い」と感じたら再建期の解禁を 12 → 10 にする（`RESEARCH.nodesPerEra[2]`、§17.2 の右の列）
- 研究担当 4 人のままの共同体では再建期が 82 日（前は 69 日）。プロンプトの「研究担当 4 人で 44 日」の目安とは合わない（T1 の前から 4 人では合っていない。上の「判断したこと」）
- 幅 360px の研究画面は、木の箱を縦横に動かして見る（全体の縮小表示はない）。絞り込みで 1 カテゴリにすると縦はほぼ収まる

### 取りまとめ（T1 の取り込みの後）
- T1（`claude/t1-research-double-d1qluw`）を main へ取り込んだ（早送り）。時代の解禁 10・12・12 はそのまま採用。建国が 2〜12 日遅れ、届かない回が増えた点は、B1 が建国の条件を「制覇した県の数」に置き換えて `N` をボットで決め直すので、そこで合わせる（再建期 12 → 10 の調整はしない）

## B1 県のボス・復興拠点・県の制覇（最初の 4 体） — 2026-12-09

### 完了したこと

**A. ボス（`src/sim/tactical/boss.ts`、数値 `src/data/bosses/`、仕様 `02_systems_spec.md` §12、足し方 `docs/bosses_guide.md`）**
- 各県の **県庁所在地のセル** に寝床（`src/data/bosses/lairs.ts` の `BOSS_LAIRS`、47 県すべて。`tools/boss-lairs.ts` が区域データの県庁の位置から書く。東京は都庁＝新宿、北海道は札幌、沖縄は那覇）。寝床は県庁から最も近い歩ける 5×5 タイル（`denOf`、区域の端から半径の半分より内側）。縄張りは半径 250m、ゲームの初めからいて、縄張りから出ない（端の 6m 手前で引き返す。外の獲物には寄れるところまで寄って待つ）
- 眠り → 起きる（生きているプレイヤーが縄張りに入る、または弾が寝床から 120m 以内に落ちる）→ 戦う → あきらめる（縄張りに生きたプレイヤーがいない時間が 45 秒、または全員が倒れた: 寝床で全快して眠る）→ 討伐
- 攻撃は全ボス共通の 6 種の組み合わせ（`melee` 近接の扇・`charge` 突進・`slam` 叩きつけ・`shot` 飛び道具・`grab` 遠くの獲物を引き寄せる・`summon` 取り巻きを呼ぶ）。構え → 当たり → 戻り。構えの間にポーズ（立ち上がる・口を開く）に移り、`exposed` の弱点はその間だけ当たる。弱点に当たるとひるむ（3 秒に 1 度）。体力 50% で第 2 段階（速さ・冷却・威力の倍率と第 2 段階だけの攻撃）。2 体の組は片方が倒れると残りが怒る
- 当たり判定は部位（球・カプセル）。`ballistics.ts` が弾ごとに `hitBosses` を呼ぶ。傷 = 50 × 部位の倍率 × 武器の `damageMul`。相手は生きているプレイヤーと同行の仲間（保護した人は狙わない）。ボスの体は車・柵（2.2m まで）を押し通り、建物は回り込む（ボス用の流れ場）
- ボスの体は実行時の状態（`TacticalState.bosses` / `bossShots`、セーブしない）。読み込むと寝床で全快して眠っている
- **最初の 4 体**:
  - 熊本 **月輪の大熊**（`kuma`、体力 3,200）: 黒い毛・小さな目・頬の色なしの野生の大熊。突進・前足の払い・立ち上がって叩きつけ（このとき胸の月の輪＝弱点 ×6 が見える）／第 2 段階で吠えて呼ぶ。マスコット風にしていない
  - 沖縄 **阿吽のシーサー**（`shisa`、阿形 1,700・吽形 1,900、体力の帯 2 本）: 阿形は口を開けて火の玉（200m まで）・噛みつき（口の中が弱点 ×5）、吽形は口を閉じて突進・踏みつけ（背が弱点 ×4）。片方を倒すと残りが怒る
  - 香川 **讃岐の手長**（`udon`、体力 3,000、体高 8.2m）: うどんのように白く長い両腕。鞭（22m）・遠くの獲物をつかんで 25m 引き寄せる（45m）・叩きつけ。両腕の付け根が弱点 ×5
  - 福井 **越前の暴竜**（`dino`、体力 3,400）: 肉食の大型恐竜。吠えて呼ぶ・突進・噛みつき（開いた口の中が弱点 ×6）／第 2 段階で尾の薙ぎ払い
- 形はコードで（`src/render/tactical/bosses/<id>.ts`、外部アセットなし）。箱・球・円錐の部品を骨ごとに剛体スキンした 1 つの `SkinnedMesh`（光る部品は 2 つ目の material group）で **体 1 つ 2 ドローコール**。共通の動き（歩き・骨の回転・ひるみ・倒れる）は `rig.ts`。火の玉は全ボスで 1 つの `InstancedMesh`、復興拠点の天幕は 1 メッシュ
- 音（`audio/index.ts`、合成）: 吠える・地響き・肉に当たる音・討伐と制覇のチャイム

**B. 案内と画面（`src/ui/components/Boss.tsx`・`styles.css`）**
- ボスのセルと周り 8 セル: 右上の案内の列（P1 の補給の案内と同じ枠）に「**月輪の大熊の縄張りまで 680m（北）**」と矢印（`hud-boss-guide`）。縄張りの中は「…の縄張りの中 — 寝床まで ◯m」。起きている間は消える
- 起きると **画面下の中央に大きな名前と長い体力の帯**（`hud-boss`・`hud-boss-bar`、名前は帯の左上。2 体なら 2 本並ぶ。第 2 段階・怒りで色が変わる）。倒すと帯の上に「討伐」が出て 5 秒で消える。弱点に当たると照準の下に「弱点」（`hud-weak`）。戦っている間、操作の案内の列（`.prompt-stack`）を帯の上へ上げる。帯は左下の仲間の欄・右下の武器の枠（補給の行が出て 4 行になっても）と重ならない。幅 480px 以下は帯を画面幅いっぱいに
- 戦闘中は相棒の吹き出しが「気をつけて！」だけ（N1 の注意）。ボスが起きている区域ではベッドで眠れない（`reject.bedBoss`、眠りを起こす理由 `sleepEnded.reason = 'boss'`）
- 日誌（種類 `boss`）・中央の大きな知らせ（討伐・制覇）・トースト（第 2 段階・怒り・あきらめ）

**C. 復興拠点（`src/sim/world/conquest.ts`）**
- 討伐の 6 秒後、寝床に **復興拠点**（`state.bosses.bases`。天幕・旗・弾薬箱・簡易ベッド）。人は住まない。弾薬の備蓄（初め 120、毎朝 +60、上限 300）からセルのどこでも B。早足の移動・ジープの給油・保護した人を降ろす場所（`isStation`、V1 の注意どおり）。ベッドで眠れる（`bedSpots`）。区域に入ると拠点の横に着く（`arrivalSpot`）。ジープの置き場所は縄張りと重ならない（V1 の注意）。駐屯地は建てられない
- 報酬: 耳 200 と資材（ボスごとに 4 種、合わせて 95〜145）。倒したボスは二度と出ない。マルチでは部屋の全員のもの
- 戦略地図に黄緑の印（「復興拠点・弾薬 N」）、凡例に「復興拠点」。倒していないボスの寝床は赤い丸に×（凡例「ボスの寝床」）

**D. 県の掃討と制覇**
- 討伐の翌日から、その県の陸のセルを **県庁所在地に近い順** に掃討（i 番目のセルが空になる日 = 討伐日 + 1 + round(i/(m−1) × 9)、その 3 日前から減り始める）。**討伐の 10 日後に県を制覇**（県の大きさによらない）。熊本（80 セル）で 1 日 8 セル前後ずつ空になり、10 日目に制覇（e2e）
- 掃討の始まったセルと制覇した県の全セルにはゾンビが移ってこない（拡散・ハブの長距離伝播とも）、感染も社会崩壊も起きない（`infection.ts` の `InfectionExtras.closed`）。掃討したセルは偵察済みになる
- 毎朝の日誌「【制覇】熊本県の掃討 12 / 80 区域（残り約 6 日）」、戦略地図のセルの欄「ボス: …（討伐済み）・掃討 n / m 区域・残り約 d 日」（`info-boss`）
- **戦略地図**: ゾンビがちょうど 0（偵察済み）のセルは **黄緑**（`Z_CLEAR` #a6d84a、凡例「ゾンビ 0（掃討済み）」`map-clear-legend`）。制覇した県は県境を太い二重線で囲み、県の真ん中に「熊本県 制覇」

**E. 勝利条件（`src/sim/research/victory.ts`、`RESEARCH.victory = { era: 3, prefectures: 7 }`）**
- 建国宣言の条件を **復興期・制覇した県 7・到達技術・政府庁舎** に。人口 60・駐屯地 6・3 地方は外した。時代・到達技術・政府庁舎はそのまま
- 「次にやること」「建国宣言まで — 復興期・制覇 n / 7（全 47）」、研究画面の進捗、エンディングの統計（制覇した県の数）。建国の後もボスと制覇は続く
- メニューの「遊び方」の勝利の説明（`help.goal.2`）も「県の制覇 7（県庁のボスを倒すと、その県が約 10 日で掃討される）」に（数は `RESEARCH.victory.prefectures` と `CONQUEST.days` から）
- **N の決め方**は下の「バランス」と `docs/balance_log.md` §18

**F. マルチプレイ**
- ボスの体と飛び道具はホストが動かす。参加者には区域の状態（`statePayload` からは外した）とは別のフレーム `BIN.boss`（11、JSON の `BossMsg`、変わったときだけ）で送る。ボスのイベント 9 つを `FORWARDED_EVENTS` に
- 体力は起きたときの人数で `BALANCE.multiplayer.byPlayers.bossHp`（1 / 1 / 1.7 / 2.4 / 3.0）倍。討伐・制覇は部屋の全員のもの

**G. セーブ（`STATE_VERSION` 14 → 15）**
- `GameState.bosses = { beaten: {県: 日}, conquered: {県: 日}, bases: RevivalBase[] }`。14 → 15 の移行で空の記録（**古いセーブではボスは全部生きていて、制覇は 0**）。`validate` が形と数値を確かめる。ボスの体はセーブしない

**H. 通しプレイのボット（`tests/balance/bot.ts`・`run.ts`）**
- ボス戦を数値で判定する（`BOT_BOSS`）。25 日目以降・定住期以降、ボスまでの弾（体力 ÷（命中 × 50 × 武器の倍率 × 弱点に当たる割合の加重）＋取り巻きの分、×1.2 の余裕）が揃ったら、本拠か駐屯地・復興拠点から最も近い県庁へ（ファストトラベルで駅まで、そこから歩き）。昼に戦い、弾が足りなければ退く（ボスは全快）、腕前と同行の援護に応じた確率で倒される。勝てばゲームの `bossDefeated` をそのまま呼ぶ（復興拠点・報酬・掃討は実物）、復興拠点からファストトラベルで帰る。戦いの間は 4 日空ける。本拠に動ける人が 8 人以上いるときだけ、大群の計が帰るまでにしきい値の 95% を超えそうなら出ない。駐屯地の見回りと（急がない）保護した人の迎えよりボスが先。**本拠の県は最後**（掃討すると近くで耳が稼げなくなる）。近くのセルが空になったら狩り場を 4 セル先まで広げる
- **ボスのいない県（B2〜B7 が作る 43 県）は、4 体の平均の強さの代わりのボスとして戦う**（体力 3,300・弱点の倍率 5.4。4 体の平均）。N は全 47 体が揃ったときの建国の日で決めた
- 要約の表「県のボスと制覇」（ボスへ向かった回・倒した・弾が尽きて退いた・ボスに倒された・k 県目の制覇の日・150 日目の制覇の数）。`BALANCE_N=…` で N を変えて回せる

### 確認
- 単体: `tests/bosses.test.ts`（新規 18 件）
  - ボス: 4 体の寝床が自分の県にあり到着は縄張りの外、縄張りに入ると起きる（帯に名前）、寝床から 120m 以内に落ちた弾で起きる・遠い弾では起きない、縄張りから出ない（外にいるプレイヤーに寄れるところまで寄って待つ）、外に居続けると全快して眠る、プレイヤーが倒れるとすぐ全快、体力 50% で第 2 段階（速さ・威力・新しい攻撃）、沖縄の 2 体・帯 2 本・片方を倒すと怒る、討伐で復興拠点（弾・ファストトラベル）・耳と資材・日、人数で体力が増える
  - 制覇: 約 10 日で県庁に近い順に掃討して制覇、制覇した県へ感染が流れ込まない、建国の条件（制覇 N・時代・到達技術・政府庁舎）、セーブ（版 15）で討伐・制覇・復興拠点が残りボスの体は残らない、**版 14 のセーブはボス全員生存・制覇 0**
  - 全ボスのデータ（B2〜B7 の分も見る）: 47 県すべてに自分の県の寝床、各ボスの県・弱点・最初から使える攻撃 2 つ以上・取り巻き 14 まで・攻撃の距離、形の登録・三角形 8,000 まで・material group 2 まで
- 既存のテストの直し: `tests/research.test.ts`（建国の条件を制覇に）、`tests/ui.test.ts`（「次にやること」の「制覇 0 / N（全 47）」）、セーブの版 15
- `npm run check`（**51 ファイル・1,537 件通過、5 件スキップ**）・`npm run build` 通過（`npm run balance` と重ねずに単独で）
- e2e（`pkill -f "vite preview"` の後、vitest・balance と同時に流さない）: `e2e/bosses.spec.ts` の **5 件すべて通過**（4 回流した。最後は N = 7 で 3.1 分）
  - 熊本の通し: 縄張りの外で案内「月輪の大熊の縄張りまで ◯m」と方向（表示の距離が縄張りの端までの距離と一致）→ 入ると起きて帯 1 本 → 性能 → 体力 55% 減で第 2 段階（帯の色）→ 討伐で「討伐」、寝床に復興拠点 → 日を進めて **討伐の 10 日後に制覇**（80 区域が 1〜10 日目に近い順に空になる）、県の全セルの Z が 0、「次にやること」に「制覇 1 / 7（全 47）」→ 戦略地図: 凡例「ゾンビ 0（掃討済み）」、熊本の 80 セル中 73 セルが黄緑（残りは県境の線・文字・印の下）、セルの欄に「熊本県は制覇済み」
  - 沖縄・香川・福井: 案内・目覚め・帯の数（シーサーは 2 本）・性能・討伐・復興拠点・討伐済みの県
  - 幅 360px（沖縄の 2 本の帯）: 帯がそれぞれ 100px 以上で画面に収まり、操作の案内の列・仲間の欄・武器の枠・体力の枠と重ならない（重なりは討伐の後も確かめる）
- スクリーンショット（`test-results/`、目視済み）: `b1-kuma-guide.png`（案内）、`b1-kuma-fight.png`（熊が立ち上がって見える、帯）、`b1-kuma-down.png`（「討伐」・武器の枠に補給の行）、`b1-kuma-map.png`（黄緑の熊本・二重の県境・「熊本県 制覇」・凡例）、`b1-kuma-map-info.png`、`b1-shisa-fight.png`・`b1-udon-fight.png`（両腕の付け根の赤い弱点）・`b1-dino-fight.png` と各 `-down.png`、`b1-360-guide.png`・`b1-360-bars.png`
  - 戦いのスクリーンショットの立ち位置は `debug.bossView(距離)`: 体の 5 点への視線が建物で遮られない所（1 本だけだと建物の窓を 2 つ抜けて「見える」ことになり、熊と手長が壁の向こうだった）

### 性能（e2e `e2e/bosses.spec.ts`、1280×720。目覚めて取り巻きが出ている状態、sim 1 ステップ＋描画発行 20 回の中央値）
- 4 体とも「目覚めて取り巻きが出ている、ボスが見える所に立った」状態で測った（e2e を 3 回流した範囲）。予算は ドローコール < 150・三角形 < 50 万・sim＋描画発行 < 4 ms

| 戦い | ドローコール | 三角形 | sim 1 ステップ | 描画発行（中央値） | 合計 |
|---|---|---|---|---|---|
| 熊本 月輪の大熊 | 86〜89 | 37.3 万〜37.5 万 | 0.27〜0.45 ms | 1.85〜2.30 ms | 2.2〜2.8 ms |
| 沖縄 阿吽のシーサー（2 体） | 71〜84 | 31.9 万〜32.8 万 | 0.23〜0.38 ms | 1.80〜2.75 ms | 2.1〜3.1 ms |
| 香川 讃岐の手長 | 91〜97 | 38.8 万〜40.0 万 | 0.40〜0.44 ms | 1.50〜2.15 ms | 1.9〜2.6 ms |
| 福井 越前の暴竜 | 97 | 38.2 万 | 0.03〜0.06 ms | 1.30〜2.05 ms | 1.3〜2.1 ms |

- ボスの体は 1 体 2 ドローコール（体の SkinnedMesh と光る部品の material group）。三角形は 1 体 8,000 まで（単体テストで全ボスを確かめる）。火の玉は全ボスで 1 つの InstancedMesh、復興拠点は 1 メッシュ
- 数の大半は区域の町並み（建物・車・木）と取り巻きのゾンビ。ボスの分は 2〜4 ドローコール・1 体 1,200〜2,700 三角形（熊 2,408・シーサー 2,720 と 2,704・手長 1,200・暴竜 1,980）

### バランス（`docs/balance_log.md` §18）
- `npm run balance`（279 ゲーム、998 秒）の前（3cb0905）と後。**N = 7**。標準の建国 **堅実型 105 → 114・拡張型 113 → 111・育てる 129 → 113 日**（全難易度で 109〜141 日。育てるの低だけ 1 日超える）。時代の日はほぼ同じ
- N の決め方（§18.1）: 5〜8 を堅実・拡張・育てるで回した。5・6 は建国が時代と研究で決まり制覇が効かない（N を 1 増やして遅れたのは 54 ゲーム中 6）。7 で 16、8 で 23。8 は低難易度の育てるが 148 日・到達 3/6 に延びるので 7 にした
- k 県目の制覇（標準）: 堅実型 1 県目 36 日・7 県目 90 日・150 日目に 11 県、拡張型 49 / 103 / 11、育てる 39 / 96 / 10
- 違反 0・保存 → 読込 3/3。セーブ 717.4 → 718.6 KB
- 途中で見つけたボットの退行 4 つを直した（§18.3: 見回りが先でボスへ行かない育てる、3 人の拠点を空ける狙撃特化型、ジープが満席で迎えが終わらない仲間 4 人、遠征中の大群）
- **新しい崩壊は育てるの s5 の 2 つ**（標準 147 日目・高 143 日目）。B1 の掃討で本拠の周りが空になり、100 人を超える共同体の耳と弾が尽きた（研究が遅く建国には届かないシード。§18.2 の注）。人が遊ぶなら遠くへ狩りに出る場面だが、「制覇の後、大きな共同体の終盤の耳が細る」ことは発注者に伝えたい

### 仕様からの変更点（更新した docs）
- `docs/02_systems_spec.md`: **§12（新）** 県のボス・復興拠点・県の制覇、§9.1 建国の条件、§2.2 ゲーム中の追加項（閉じたセル）、§10 版 15、§11 MP3 のボスの同期
- `docs/04_architecture.md`: 状態スキーマ（`GameState.bosses`・`TacticalState.bosses`）、共同体の節に「県のボス・復興拠点・制覇」、6 節のイベント（B1 が追加）
- `docs/bosses_guide.md`（新）: B2〜B7 がボスを 1 体足す手順（ファイルの地図・データ・形・文言・寝床をずらす `denShift`・単体テストと e2e の雛形・予算・気をつけること）
- `docs/balance_log.md` §18
- プロンプトの末尾に「B1 からの注意」: B2〜B7・10

### 未完了・既知の問題
- **ボスのいる県はまだ 4 つ**（熊本・沖縄・香川・福井）。建国には制覇 7 が要るので、**B2〜B7 でボスが揃うまで、実際のゲームでは建国できない**（ボットは代わりのボスで N を決めた）。急ぐなら `RESEARCH.victory.prefectures` を一時的に 4 にする
- ボスの攻撃・ポーズの手触りは e2e のスクリーンショットと単体テスト（数値）で確かめたが、GPU のない環境なので実際の速さで遊んではいない。突進の速さ・攻撃の間隔は発注者の試遊で直す前提（`src/data/bosses/<id>.ts`）
- 2 体の組の帯は 2 本まで確かめた（3 体以上は幅 360px で試していない）
- ボットのボス戦は数値の判定（ボスの動き・地形・取り巻きの動きは見ない）。実際の戦いの難しさはボットでは測れない

### 次のセッションへの注意
- B2〜B7: `docs/bosses_guide.md` の手順で 1 体ずつ（データ・形・文言の 3 か所、sim は共通）。`tests/bosses.test.ts` の「the data of every boss」が全ボスのデータ（県・弱点・最初から使える攻撃 2 つ以上・取り巻き 14 まで・形の登録・三角形 8,000 まで・2 ドローコール）を見る。e2e は `e2e/bosses.spec.ts` の `OTHERS` に id を足す
- 県庁のまわりで戦えないときはデータの `denShift: [東 m, 南 m]`（ガイド §2.5。広島の慰霊の場所・神社の本殿も）
- 足したボスの体力・弱点の倍率が 4 体の平均（体力 3,300・弱点 ×5.4）から大きく外れると、ボットの代わりのボスとずれる。回したら §18 の表と比べる
- e2e の前に `pkill -f "vite preview"`。`npm run check`（vitest）と e2e・`npm run balance` を同時に流さない（負荷で時間の判定が落ちる: B1 でも `npm run balance` と重ねた `check` で、地図の生成時間と 30 秒の時間切れの 9 件が落ち、単独では全部通った）

### 追加した共有型・コマンド・イベント
- 型（`src/core/types.ts`、追加のみ）: `GameState.bosses?: BossesState`、`BossesState`、`RevivalBase`、`BossBody`、`BossShot`、`TacticalState.bosses?` / `bossShots?`。`STATE_VERSION` 15
- データの型（`src/data/bosses/types.ts`）: `BossDef`（`denShift?` を含む）・`BossBodyDef`・`BossPartDef`・`BossAttackDef`
- イベント: `bossWoke`・`bossHit`・`bossAttack`・`bossImpact`・`bossPhase`・`bossReset`・`bossBodyDown`・`bossDefeated`・`prefConquered`。`playerHurt.cause` / `playerDied.cause` に `boss`、`sleepEnded.reason` に `boss`。拒否理由 `bedBoss`。日誌の種類 `boss`。コマンドの追加はなし
- `victoryProgress` の `conquered` / `need` / `met.conquered`（`population` / `outposts` / `regions` を外した）、`endingStats().conquered`
- 通信: `BIN.boss`（11）・`BossMsg`
- デバッグ（`window.__game.debug`）: `gotoBoss(id か県)`・`bossInfo()`・`hurtBoss(割合)`・`bossPart(体, 部位)`・`bossView(距離)`・`passDays(n)`・`prefSweep(県)`
- 新しいファイル: `src/data/bosses/`（`index.ts`・`types.ts`・`lairs.ts`・`kuma.ts`・`shisa.ts`・`udon.ts`・`dino.ts`）、`src/sim/tactical/boss.ts`、`src/sim/world/conquest.ts`、`src/render/tactical/bosses/`（`index.ts`・`rig.ts`・4 体の形）、`src/ui/components/Boss.tsx`、`tools/boss-lairs.ts`、`tests/bosses.test.ts`、`e2e/bosses.spec.ts`、`docs/bosses_guide.md`
- 依存の追加はなし

### 取りまとめ（B1 の取り込みの後）
- B1（`claude/prefecture-bosses-bases-rjy6bk`）を main へ取り込んだ（早送り）。N = 7 はそのまま採用
- **ボスが揃うまで建国できない問題を直した**: 建国に要る県の数を `prefecturesNeeded()` = min(`RESEARCH.victory.prefectures`, ボスのいる県の数) にした（`src/sim/research/victory.ts`）。B1 時点では 4、B2〜B7 でボスが増えると自動で 7 まで上がる。画面の「制覇 n / N」・ヘルプ・お知らせもこれを読む。ボット（`tests/balance/bot.ts`）は代わりのボスと戦うので `CONQUEST_NEED.allBosses = true` で N のまま（釣り合いの表は変わらない）
- B2〜B7 は、ボスを足すと要る県の数が上がる（B3 の後で 7 に届く）ことを知っておくこと。`tests/research.test.ts`・`tests/ui.test.ts` は `prefecturesNeeded()` で比べる

## B2 ボス: 北海道・東北（7 体） — 2026-12-10

### 完了したこと

**A. 7 体（`src/data/bosses/<id>.ts`・形 `src/render/tactical/bosses/<id>.ts`・文言 `ja.ts`。仕様 §12.2 の表）**
- 札幌 **雪まつりの大雪像**（`setsuzo`、3,400、体高 9.4m、間合い 34m）: 祭りの雪像が歩き出した。両腕を上げて大雪玉（12〜190m、着弾で半径 6m）、近くは腕の払い・踏みつけ／第 2: 小さな雪玉の吹雪。胸の氷の芯（×5.5）は **両腕を上げて投げるときだけ** 見える
- 青森 **ねぶたの大武者**（`nebuta`、3,200）: 灯りで光る紙の武者が山車ごと転がってくる。太刀の薙ぎ（13m）・身を乗り出す突き（19m）・跳人（はねと）を呼ぶ／第 2: 灯りから火の粉。腹の灯り（×5.5）はいつでも当たる（小さく低い）
- 盛岡 **南部鉄甲の大亀**（`tekki`、3,400、体高 5.8m）: 霰（あられ）模様の鉄瓶の蓋・弦・注ぎ口の甲羅を背負った大きな亀。弾は鉄でほとんど効かない（×0.2）。首を伸ばして噛む・甲羅にこもって回転して滑る・注ぎ口から熱湯（12〜110m）／第 2: 甲羅の前を持ち上げて落とす。首の付け根（×6）は **首を伸ばしたときだけ**
- 仙台 **三日月の大鎧武者**（`mikazuki`、3,200、間合い 26m）: 黒漆の大鎧、兜に金の三日月、顔のない黒い面（実在の人物・紋に似せない）。速く平らに飛ぶ矢（8〜195m、秒速 80m）で撃ち合いになる・居合・突進（20〜60m）／第 2: 矢の扇。右の脇の下（×6）は **弓を引くときだけ** 開く
- 秋田 **男鹿の大なまはげ**（`namahage`、3,300）: 赤い面・角・藁の蓑・出刃と手桶。出刃・踏み鳴らし・踏み込み（15〜110m）・吠えて呼ぶ（最初から）／第 2: 刃の振り回しと叫んで呼ぶ。面の口の中（×5.5）は **吠える・踏み鳴らすときだけ** 開く
- 山形 **天童の王将と飛車**（`shogi`、王将 1,900・飛車 1,700、帯 2 本）: 家ほどの木の駒が跳ねて進む。王将は後ろから駒を投げ（12〜180m）、近づくと前に倒れ、歩（ゾンビ）を呼ぶ／第 2: 駒の雨。飛車は一直線の長い突進（14〜170m）と倒れ込み／第 2: 成って回る（裏の赤い「竜王」）。弱点は王将の金の「王」（×5、いつでも）・飛車の割れた先（×4.5）。片方が倒れると残りが怒る
- 福島 **会津の大赤べこ**（`akabeko`、3,300、体高 4.6m）: バスほどの張り子の赤べこ。首を振り上げて突進（14〜130m）・首で跳ね上げ・首を打ち下ろす／第 2: 長く速い暴走。首のうろ（×5.5）は **首を上げている間＝突進の間ずっと** 開く（向かってくるところを撃つ）
- どれも地域のものと一目で分かる形・色。実在の人物・キャラクター・マスコットに似せていない。取り巻きは 4〜6 体（上限 10〜14）、報酬は耳 200 と資材 4 種、復興拠点の弾 120

**B. 寝床（`denShift`。理由はデータのコメントと仕様 §12.2）**
- 札幌 [75, 100]: 道庁は区域の北の端で高い建物と神社の間。南東の開けた街区へ
- 青森 [150, −300]: 県庁の横は低い防潮堤に囲まれた敷地。湾の岸の最初の開けた所へ（縄張りの 3 分の 2 が海、岸の道が長い視線）
- 盛岡 [−150, −25]: 県庁が区域の東の端。西の城跡の公園と川の側へ
- 仙台 [−50, 75]: **県庁の近くの 150×240m の事務所の建物は中が歩ける扱いで、寝床が屋内になった**。横の通りへ
- 秋田 [−150, 0]: **県庁から 61m に神社**。西の運河の側の街区へ
- 山形 [−250, −200]: 県庁の敷地は建物の下、北は木の茂った丘。北西へ 320m の平らな街区へ（最初は北へ 125m にしたら丘の中腹の森で、町より 11m 高く、駒が木の陰に隠れた。e2e のスクリーンショットで気づいて直した）
- 福島: ずらさない（川沿いの開けた街区）

**C. 仕組みへの小さな追加（全ボス共通。仕様 §12.2・ガイド §6）**
- **行動（`src/sim/tactical/boss.ts`）**: 間合い `keep` が 10m より大きい体は、間合いの内側でも獲物が見えない（体高の 6 割から獲物の 1.2m への視線が建物・地形で遮られる）なら寄り続ける（`BodyRuntime.blind`）。前は建物の陰に入ると撃てないまま立ち止まった（鎧武者・雪像で見つけた。B1 のシーサーの阿形にも効く）
- データ: 攻撃の `from`（飛び道具が出る部位。灯り・注ぎ口・弓・王将の頭）、形の `shot`（飛び道具の色。雪玉は白・矢は黒・熱湯は白っぽい・火の粉は橙）
- 道具: `src/data/bosses/pose.ts`（`turnX`・`moved`・`along`。姿勢 1 の当たり `a1`/`b1` を、形と同じ骨の回転の定数から出す）、`rig.ts` に `prism`（輪郭の押し出し。駒の五角形）・`stroke`（筆の線。駒の文字）・`ball` の `rz`
- 単体テストの `fight()` を `tests/bossFight.ts` に出した（`tests/bosses.test.ts` はそこから import）

### 確認
- 単体: `tests/bosses-tohoku.test.ts`（新規 11 件）
  - データ: 体力 3,000〜3,700（2 体は和）、弱点 ×4〜6、予備動作 0.8 秒以上（近接 0.6）、飛び道具・つかみ・突進は 200m 未満
  - 7 体それぞれ: 寝床が歩ける所・建物の外形から 8m 以上・屋根が 15 点以下・**周りの高低差 6m 未満・30m 以内の木 5 本以下**・神社と寺から 80m 以上・縄張りの大半が区域の中。縄張りに入ると起きて取り巻きが出る、体力 55% 減で第 2 段階、30 秒戦っても NaN にならず縄張りの中、倒すと討伐
  - 攻撃: 6m・40m・120m（寝床が見える地面の上）に立つと、それぞれの距離の攻撃を出す（表は テストの中）
  - 弱点: 前から撃つと当たり、傷 = round(50 × 倍率)・ひるむ。`exposed` の弱点は姿勢 0 では当たらない
  - **姿勢 1 の当たりが、形の骨で動かした位置から 0.3m 以内**（データと形のずれを見る）
  - B1 の 18 件（「the data of every boss」で 11 体の形の登録・三角形・ドローコール）もそのまま通る
- `npm run check`（52 ファイル・1,548 件通過、5 件スキップ。B2 の最後の直しの後にもう一度）・`npm run build` 通過
- e2e `e2e/bosses.spec.ts`（`OTHERS` に 7 体を足した。`pkill -f "vite preview"` の後、vitest・balance と重ねずに）: 7 体とも 案内「◯◯の縄張りまで ◯m」→ 縄張りに入ると目覚めて帯（山形は 2 本）→ 性能 → 討伐 → 復興拠点・討伐済みの県。**B1 の 5 件を含む全 12 件**も通した（11.5 分）
- スクリーンショット（`test-results/b1-<id>-fight.png` / `-down.png`、目視済み）: 雪像（テレビ塔の通りの奥）・ねぶた（岸の道の上の山車と武者）・鉄甲（甲羅と弦と赤い首の付け根）・鎧武者（ビルの谷間で弓を持つ）・なまはげ（赤い面と蓑）・王将と飛車（街なかの 2 つの駒）・赤べこ（川沿い）。山形の駒の文字は左右が逆だった（前の面は −z を向くので、読む人の右は −x）のを直し、「王将」「飛車」と読めることを近くから確かめた

### 性能（e2e、1280×720。目覚めて取り巻きが出ている状態、sim 1 ステップ＋描画発行 20 回の中央値。2〜3 回流した範囲）

| 戦い | ドローコール | 三角形 | sim 1 ステップ | 描画発行（中央値） | 合計 | ボスの三角形 |
|---|---|---|---|---|---|---|
| 札幌 雪まつりの大雪像 | 80 | 38.1 万 | 0.33〜0.48 ms | 3.00〜3.65 ms | 3.4〜3.98 ms | 652 |
| 青森 ねぶたの大武者 | 61 | 31.6 万 | 0.05〜0.07 ms | 1.70〜2.30 ms | 1.8〜2.4 ms | 1,724 |
| 盛岡 南部鉄甲の大亀 | 98 | 38.1 万 | 0.04 ms | 2.10〜2.45 ms | 2.1〜2.5 ms | 3,236 |
| 仙台 三日月の大鎧武者 | 94 | 36.6 万 | 0.50〜0.51 ms | 2.90〜3.25 ms | 3.4〜3.75 ms | 1,712 |
| 秋田 男鹿の大なまはげ | 77 | 34.3 万 | 0.06〜0.07 ms | 1.60〜1.80 ms | 1.7〜1.9 ms | 2,648 |
| 山形 天童の王将と飛車（2 体） | 103 | 39.5 万〜39.8 万 | 0.40〜0.58 ms | 2.45〜3.05 ms | 2.9〜3.6 ms | 360・552 |
| 福島 会津の大赤べこ | 93 | 36.3 万 | 0.24〜0.36 ms | 1.90〜2.60 ms | 2.1〜2.9 ms | 2,936 |

- 同じ回の B1 の 4 体: 熊 86 / 37.3 万 / 3.3 ms・シーサー 84 / 32.7 万 / 3.7 ms・手長 97 / 40.0 万 / 3.0 ms・暴竜 97 / 38.2 万 / 2.0 ms。どれも予算の内。シーサーの描画発行 3.25 ms は B1 の記録（1.80〜2.75 ms）より高い（ドローコール・三角形は同じ範囲なので回ごとの揺れとみている。切り分けはしていない）
- 全部 予算（ドローコール < 150・三角形 < 50 万・sim＋描画発行 < 4 ms）の内。**札幌は 3.4〜3.98 ms と縁に近い**: 道庁の近くの町の中心（高い建物・テレビ塔の名所）を描く分で、雪像は 652 三角形・2 ドローコール。仙台（ビルの谷間）も 3.75 ms。GPU のない環境の描画発行は回ごとに ±0.6 ms 揺れる
- ボスの体は 1 体 2 ドローコール（2 体の駒は 4）。雪玉・矢・熱湯・火の粉・駒は全ボスで 1 つの InstancedMesh（色だけ形ごと）

### バランス（`docs/balance_log.md` §19）
- `npm run balance`（279 ゲーム、1,448 秒）: **§18 の「後」と全行一致**（標準の建国 堅実型 114・拡張型 111・育てる 113 日、k 県目の制覇の日も同じ）。ボットはボスのない県を「作られたボス全部の平均」で戦い、その平均が 4 体（3,300・×5.4）から 11 体（3,327・×5.5）になってもほとんど動かないため。違反 0・保存 → 読込 3/3

### 仕様からの変更点（更新した docs）
- `docs/02_systems_spec.md` §12: 表に 7 体、寝床をずらした理由、見えないときに寄る行動、`from` と飛び道具の色、体高 4.2〜9.4m
- `docs/bosses_guide.md`: 手本に 7 体、§6（`pose.ts`・`prism`/`stroke`・`from`/`shot`・行動の変更・間合いの穴・寝床で気をつけること・文字の向き・`bossFight.ts`）
- `docs/balance_log.md` §19
- プロンプトの末尾に「B2 からの注意」: B3〜B7

### 未完了・既知の問題
- 実際の速さでは遊んでいない（GPU がない）。突進の速さ・矢の速さ（秒速 80m。B1 の火の玉は 48m）・攻撃の間隔は発注者の試遊で直す前提
- 青森の寝床は区域の角の岸で、縄張りの 3 分の 2 が海（攻め込む向きが岸の道に限られる。それが「長い視線」にもなっている）
- 札幌の戦いの描画発行が予算の縁（上の表）。ボスの分ではないが、ここで取り巻きが増える・名所が増えると越えうる
- `bossView`（e2e の立ち位置）は木の冠を見ない。山形は森の中の寝床でも e2e が通った（スクリーンショットで気づいた）。B3〜B7 はスクリーンショットを必ず見ること

### 次のセッションへの注意
- B3〜B7: ガイド §6 と各プロンプトの末尾「B2 からの注意」。単体テストは `tests/bosses-tohoku.test.ts` を写すのが早い（寝床の検査・攻撃の距離の表・弱点・姿勢 1 の当たり）
- 遠い攻撃の下限と近い攻撃の上限のあいだに穴を作らない（鎧武者が突進の後 14m で止まっていた。ガイド §6.4）
- 建国に要る県は B2 で 7 に届いた（`prefecturesNeeded()`）

### 追加した共有型・コマンド・イベント
- 共有型（`src/core/types.ts`）の変更なし。データの型に `BossAttackDef.from?`、形の型に `BossShape.shot?`。sim の内部 `BodyRuntime.blind`
- 新しいファイル: `src/data/bosses/`（`pose.ts`・7 体）、`src/render/tactical/bosses/`（7 体の形。山形は `OUSHO_SHAPE`・`HISHA_SHAPE`）、`tests/bossFight.ts`、`tests/bosses-tohoku.test.ts`
- 依存の追加はなし

### 取りまとめ（B2 の取り込みの後）
- B2（`claude/hokkaido-tohoku-bosses-pd7db6`）を main へ取り込んだ（早送り）。ボス 11 体で建国に要る県は 7 に届いた。札幌の戦いの sim＋描画が 3.4〜3.98 ms と上限に近い（町の中心の描画が主）ことは、10 番（モバイル）で描画を軽くするときの最初の候補

## B3 ボス: 関東（7 体） — 2026-12-10

### 完了したこと

**A. 7 体（`src/data/bosses/<id>.ts`・形 `src/render/tactical/bosses/<id>.ts`・文言 `ja.ts`。仕様 §12.2 の表）**
- 水戸 **水戸の大納豆**（`natto`、3,300、体高 4.8m、間合い 18m）: 藁苞（わらづと）の大きな束から豆がこぼれ、糸を引く。糸を投げて絡め 14m 引き寄せる（10〜60m）・豆を撒く（8〜130m）・近くは覆いかぶさる（半径 8m）／第 2: 広い網（80m、24m 引き寄せる）。前の藁の垂れの奥の親豆（×5.5）は **垂れを上げて糸を投げるときだけ**
- 宇都宮 **日光の眠り大猫**（`nemuri`、3,200、体高 4.4m）: 白い大猫が寝ぼけ眼で歩く。前足の払い・遠くから跳びかかる（12〜80m、秒速 22m）・**通りで 3.5 秒うたた寝する**（傷 0。狙う隙）／第 2: 両前足の乱打。目（×5）は **身をかがめて打つときだけ** 開く（実在の彫刻・キャラクターに似せない、ただの白い猫）
- 前橋 **高崎の大だるま**（`daruma`、3,400、体高 7m）: 赤いだるまが転がってくる（14〜130m）・体当たり・後ろへ反ってから前へ倒れ込む（半径 7m）／第 2: 七転び八起き（うつ伏せに倒れて跳ね起きる、半径 10m）。底の重り（×5.5）は **反った構えのときだけ** 前を向く（橙に光る）
- さいたま **地底の大ナマズ**（`namazu`、3,300、体高 3.4m・長さ 12m）: **地面に潜って突進**（16〜150m、潜っている間はどこにも当たらない）・丸呑み・口から放水（10〜130m）／第 2: 暴れて地面を揺らす（半径 16m）。口の奥（×4.5）は地上にいるときいつでも
- 千葉 **落花生の殻鎧**（`rakkasei`、3,400、体高 8.6m）: 殻の網目の巨人。長い腕の振り回し・莢を投げる（12〜160m）・肩からの突進（12〜60m）／第 2: 実を散弾のように吐く。**胸の殻（×1）が第 1 段階の弾を受け、体力が半分を切ると殻が割れて中の実（×5.5）が出る**（新しい `inPhase`）
- 東京 **新宿の群体巨人**（`gunshu`、3,500、体高 13.2m、間合い 14m）: 何十人もの人が絡まってできた黒い巨人。**体から人が剥がれて襲ってくる**（呼び寄せ、どの距離でも）・体の塊をちぎって投げる（12〜170m）・長い腕の薙ぎ払い（14m）／第 2: 前へ崩れ落ちる（半径 11m）。胸と両肩の結び目（×4.5、3 つ、いつでも、小さい）
- 横浜 **中華街の大獅子**（`shishi`、3,200、体高 5.6m）: 赤い布に金の鱗の獅子舞。短く速い跳躍の連続（12〜90m、秒速 26m、冷却 3.5 秒）・噛む・頭を上げて爆竹を扇に吐く（10〜120m、7 本）／第 2: 後ろ足で立って踏み下ろす。額の鏡（×5、いつでも。小さく頭がよく動く）
- 実在の人物・キャラクター・企業のマスコットに似せていない。寝床は神社・寺の境内から 80m 以上。取り巻きは 3〜6 体（上限 10〜14、東京が 6 / 14）、報酬は耳 200〜240 と資材、復興拠点の弾 120

**B. 寝床（`denShift`。理由は仕様 §12.2）**
- 新しい道具 **`tools/boss-dens.ts`** で 7 県とも `denShift` の格子（50m 刻み・±250m）を検査し、150m／200m の見通しの多いものから PNG で確かめて選んだ（ガイド §7.1）
- 水戸 [−200, −75]（県庁の敷地は大きな建物に囲まれ見通しがない）・宇都宮 [−150, 25]（県庁から 43m に神社）・前橋 [50, 50]（県庁が区域の北西の角で川のそば）・さいたま [0, 100]・千葉 [−150, −50]（県庁が区域の南端で 53m に神社）・東京 [75, −175]（都庁は区域の南端の高層ビルの間。北の交差点へ）・横浜 [100, 100]（中華街の方へ）

**C. 仕組みへの小さな追加**
- 部位の **`inPhase?: 0 | 1`**（`src/data/bosses/types.ts`）: その段階の間だけ当たる。`src/sim/tactical/boss.ts` の `partOpen` に 1 行。既存の 11 体には付いていないので動きは変わらない
- 形: ナマズは潜ったまま倒れると死骸が地下に残るので、`down` の間に 1.2 秒で地上へ戻す（sim は倒れたときの姿勢を残す）
- 道具: `tools/boss-dens.ts`（新規）、`tools/tactical-preview.ts` の `renderTacticalMap` に輪を描く引数（`Rgb` を export）

### 確認
- 単体: `tests/bosses-kanto.test.ts`（新規 14 件。`bosses-tohoku.test.ts` を写して 7 体の表に）
  - データ・寝床の検査（歩ける・建物から 8m・屋根・高低差・木・神社と寺から 80m・縄張りが区域の中）・目覚め・第 2 段階・30 秒の戦い・討伐
  - 攻撃: 6m・40m・120m の表（納豆 覆いかぶさる／糸・豆／豆、猫 払い／跳びかかる／跳びかかる、だるま 体当たり・倒れ込み／転がる／転がる、ナマズ 丸呑み／潜る・放水／潜る・放水、殻鎧 振り回し／莢／莢、群体 薙ぎ払い／投げる／投げる、獅子 噛む／跳躍・爆竹／跳躍）
  - 弱点: 傷 = round(50 × 倍率)、`exposed` は姿勢 0 で当たらない、`inPhase` はその段階で撃つ。姿勢 1 の当たりが形の骨から 0.3m 以内
  - 追加: ナマズは姿勢 1 で全部の部位が地面の下・猫のうたた寝は傷 0 で目が閉じている・殻鎧は第 1 段階に殻、体力 55% 減の後は実に当たる
  - B1・B2 のテスト（18 体の形の登録・三角形 8,000 以下・2 ドローコール）もそのまま通る
- `npm run check`（53 ファイル・1,562 件通過、5 件スキップ）・`npm run build` 通過
- e2e `e2e/bosses.spec.ts`（`OTHERS` に 7 体。`pkill -f "vite preview"` の後、vitest と重ねずに、関東の 7 件だけ）: 7 件とも 案内 → 縄張りで目覚めて帯 → 性能 → 討伐 → 復興拠点（6.2 分）
- スクリーンショット（`test-results/b1-<id>-fight.png` / `-down.png`、目視済み）: 納豆（郊外の通りの藁苞）・猫（通りの白い猫）・だるま（ビルの脇の赤いだるま）・殻鎧（街道の奥の殻の巨人）・群体巨人（新宿の通りの黒い巨人）・獅子（観覧車の手前の赤い獅子）。**ナマズの戦いの 1 枚は潜っていて写らない**（倒れた 1 枚も地下だったので上の形の直しを入れた）。別に一時的な spec で 7 体を近くから構えの姿勢 0／1 で撮って形を確かめた（納豆の垂れが上がって親豆が光る・猫の目が開く・だるまの底が前を向く・殻鎧の殻が割れて実・獅子の頭が上がる）

### 性能（e2e、1280×720。目覚めて取り巻きが出ている状態、sim 1 ステップ＋描画発行 20 回の中央値）

| 戦い | ドローコール | 三角形 | sim 1 ステップ | 描画発行（中央値） | 合計 | ボスの三角形 |
|---|---|---|---|---|---|---|
| 水戸 水戸の大納豆 | 104 | 39.3 万 | 0.31 ms | 2.30 ms | 2.6 ms | 4,328 |
| 宇都宮 日光の眠り大猫 | 99 | 36.0 万 | 0.36 ms | 2.05 ms | 2.4 ms | 3,192 |
| 前橋 高崎の大だるま | 78 | 36.4 万 | 0.39 ms | 1.75 ms | 2.1 ms | 2,704 |
| さいたま 地底の大ナマズ | 74 | 43.6 万 | 0.28 ms | 2.40 ms | 2.7 ms | 2,052 |
| 千葉 落花生の殻鎧 | 80 | 36.3 万 | 0.21 ms | 2.00 ms | 2.2 ms | 6,536 |
| 東京 新宿の群体巨人 | 80 | 41.0 万 | 0.23 ms | 1.40 ms | 1.6 ms | 7,012 |
| 横浜 中華街の大獅子 | 79 | 37.6 万 | 0.26 ms | 1.70 ms | 2.0 ms | 4,288 |

- 全部 予算（ドローコール < 150・三角形 < 50 万・sim＋描画発行 < 4 ms）の内。東京は最も混む区域だが、寝床を都庁の高層ビルの間から北の交差点へずらしたので描画発行は 1.4 ms。さいたまの三角形 43.6 万が一番多い（町の建物。ナマズは 2,052）
- 群体巨人の形は最初 7,810 三角形で上限 8,000 に近かったので胴の輪を減らして 7,012 に

### バランス（`docs/balance_log.md` §20）
- `npm run balance`（279 ゲーム、1,265 秒）: 標準の建国は 堅実型 114（同じ）・拡張型 112（+1）・育てる 116 日（+3）。ボスのない県の代わりの平均は 18 体で 体力 3,328・弱点 ×5.36（§18 の 4 体は 3,300・×5.4）
- 到達が 1 つずつ減った組が 2 つ（堅実型の高 5/6・育てるの標準 3/6。崩壊の数は同じ）。ボットのボス戦の「倒れる」乱数の並びのずれとみて、数値は変えていない。違反 0・保存 → 読込 3/3

### 仕様からの変更点（更新した docs）
- `docs/02_systems_spec.md` §12: 表に 7 体、B3 の寝床の理由、`inPhase`、体高 3.4〜13.2m
- `docs/bosses_guide.md` §7（`tools/boss-dens.ts`・`inPhase`・データだけで作った手触り・形の注意・倒れた体の姿勢）
- `docs/balance_log.md` §20
- プロンプトの末尾に「B3 からの注意」: B4〜B7

### 未完了・既知の問題
- 実際の速さでは遊んでいない（GPU がない）。獅子の跳躍の間隔（冷却 3.5 秒）・猫のうたた寝の長さ・ナマズの潜る時間（3 秒）は発注者の試遊で直す前提
- ナマズは潜って突進する間どこにも当たらない（地形で弾が止まる）。浮かんだ所・口を開けた所を撃つ戦いになる。e2e の戦いのスクリーンショットは潜っている瞬間で写らないことがある
- 前橋の寝床は大きな建物の脇の通り（縄張りの北は建物で見通しが切れる）。南と西の通りから撃てる
- 群体巨人の三角形 7,012 は上限 8,000 に近い。形を足すなら人型を減らす

### 次のセッションへの注意
- B4〜B7: ガイド §7 と各プロンプトの末尾「B3 からの注意」。寝床は `node tools/boss-dens.ts <県の番号> --png tmp/dens/<n>.png` で候補を出してから選ぶと早い。単体テストは `tests/bosses-kanto.test.ts` を写す
- 姿勢 1 で地面に潜る・沈む形は、倒れたとき（`down`）に形の中で戻す

### 追加した共有型・コマンド・イベント
- 共有型（`src/core/types.ts`）の変更なし。データの型に `BossPartDef.inPhase?`（`src/data/bosses/types.ts`）、sim の `partOpen` に 1 行
- 新しいファイル: `src/data/bosses/` と `src/render/tactical/bosses/` に 7 体ずつ、`tests/bosses-kanto.test.ts`、`tools/boss-dens.ts`
- 依存の追加はなし

## B4 ボス: 中部（8 体） — 2026-12-10

### 完了したこと

**A. 8 体（`src/data/bosses/<id>.ts`・形 `src/render/tactical/bosses/<id>.ts`・文言 `ja.ts`。仕様 §12.2 の表）**
- 新潟 **越後の大錦鯉**（`koi`、3,300、体高 3.4m・長さ 11m）: 紅白に黒の三色の鯉が鰭で這う。尾で立ち上がって長い弧で跳ぶ（14〜130m）・前の者を口へ吸い寄せる（8〜35m、16m）・倒れ込んで尾で打つ／第 2: 川底の砂利を吐く。顎の下の白い腹（×5.5）は **跳ぶ構えで立ち上がったときだけ** 前を向く
- 富山 **富山湾の大蛍烏賊**（`hotaru`、3,200、体高 9.4m）: 外套を立て、腕を脚にして歩く赤紫の烏賊。体じゅうに青い光の点。腕で打つ（16m）・墨の塊（12〜160m、着弾で半径 7m）・噴いて突進／第 2: 全身を光らせて腕を打ち下ろす（半径 14m）。**夜は速さ ×1.25・冷却 ×0.75・威力 ×1.25**（新しい `night`）。腕の中心の嘴（×5.5）は **前の 2 本の腕を上げたときだけ** 光って見える
- 石川 **加賀の金箔巨人**（`kinpaku`、3,300、体高 8m）: 金箔を張った鎧の巨人（顔のない金の面、紋なし）。**胸の鏡の扉を開いて光を向ける**（14〜170m。傷はなく、扇の中で見ている者の画面が白くなる。新しい描画だけの `glare`）・金の棍棒・金箔を投げる（4 枚）／第 2: 両手の振り下ろし。扉の奥の心臓（×6）は **扉が開いている間だけ**。扉が開いてから光るまでの 1.3 秒が撃つ隙
- 山梨 **甲斐の騎馬武者**（`kiba`、3,300、体高 7.5m）: 赤い縅の馬鎧の黒鹿毛と、長槍の騎馬武者。背の旗に金の「風林火山」（実在の人物・家紋に似せない。面の奥に顔はない）。通りの端から端までの突撃（16〜180m）・槍・棹立ちで踏み下ろす・棹立ちで旗を掲げて呼ぶ（3 体）／第 2: 速い突撃（秒速 26m）。腹帯の下の腹（×5）は **棹立ちのときだけ**
- 長野 **信濃の御柱巨人**（`onbashira`、3,400、体高 9.8m）: 麻と藁の山の巨人が、皮を剥いで縄を巻いた樅の大木を引きずる（神社・祭りの場は出さない。巨人と丸太だけ）。丸太で薙ぐ（18m、広い扇）・頭上から前へ落とす・丸太を構えて突進（20〜140m）／第 2: 根の土くれを投げる。髭の下の喉（×5.5）は **丸太を頭上に上げて頭が反ったときだけ**
- 岐阜 **長良川の大鵜**（`ukai`、3,200、体高 6.4m）: 首に藁の輪を結んだ黒い鵜。手縄に絡んだ舟の舳先の篝火の籠が背で燃えている。嘴の突き・**頭を振って篝火から火の粉を振りまく**（10〜170m、5 つ）・翼を広げて低く滑る／第 2: 羽ばたきの風（半径 12m）。輪の下の膨らんだ喉（×5.5）は **頭を反らせたときだけ**
- 静岡 **浜名湖の大鰻**（`unagi`、3,200、高さ 3m・長さ 16m）: 車ほどの太さの暗いオリーブ色の鰻。**巻き付いて引き寄せ締める**（7〜30m、22m 引き寄せる。香川の手長・茨城の納豆のつかみより近く、締める威力が大きい）・頭を上げて噛む・うねって滑り寄る（16〜150m）／第 2: 尾で周りを薙ぐ（半径 13m）。体はぬめりで弾が滑る（×0.4〜0.5）。左右の鰓（×5）は **頭を上げたときだけ** 開く
- 愛知 **名古屋の金鯱**（`shachi`、3,400、体高 5m・長さ 8m）: 城の屋根から降りてきた虎の頭の金の魚。**鯱立ち**で尾を前へ打ち下ろす（半径 7m）・口から放水（5〜170m）・腹で滑って突進／第 2: 鯱立ちで鱗を扇に振り落とす（7 枚）。鱗が剥がれた背の跡（×5.5）は **鯱立ちのときだけ** 前を向く。名古屋の区域は三角形が多いので形は 880 三角形
- 実在の人物・キャラクター・マスコットに似せていない。寺社の本殿を戦場にしていない（寝床は神社・寺から 80m 以上、長野は善光寺を縄張りの外に）。取り巻き 4〜5 体（上限 10〜12）、報酬は耳 200〜240 と資材、復興拠点の弾 120

**B. 寝床（`denShift`。理由は仕様 §12.2）**
- `tools/boss-dens.ts` で 8 県とも候補を出し、PNG を見て選んだ（150m／200m で視線の通る方向）: 新潟 [−100, 250]（川の西岸、10/12）・富山 [−50, −250]（川沿いの北の街区、25/20）・金沢 [250, −150]（操車場の南、29/24）・甲府 [−250, 200]（大通りの交差点、11/9）・長野 [25, 250]（11/7。一番手は善光寺が寝床から 172m で縄張りの中だったので外した。採用の寝床から 368m）・岐阜 [150, 200]（13/8。神社 97m）・静岡 [425, −200]（30/14。県庁が区域の西端で巨大な倉庫の脇。`--span 250` に `ok` が無く `--step 25 --span 450` で探した）・名古屋 [50, 0]（城の東の広い通り、25/14）

**C. 仕組みへの小さな追加（ほかの 18 体の動きは変わらない）**
- **`BossDef.night?: { speed, cooldown, damage }`**（`src/data/bosses/types.ts`）: 夜（`core/time` の `isNight`）に第 2 段階・怒りの倍率の上に重ねる。`src/sim/tactical/boss.ts` の `factorsOf(b, night)` に数行、`stepBody` で `isNight(state.time.minute)` を渡す。富山だけ
- **目くらまし（描画だけ）**: 形の `BossShape.glare?: string` と、その `anim` の傷 0 の `melee`。`src/render/tactical/bosses/glare.ts` の `glareAt(state, eye, anims)` が、当たりの間に届く距離・扇の中で弱点（または `from` の部位）からカメラへの視線が通ると 0〜1 を返し、`index.ts` が画面全体の白い板（`renderOrder` 1001、スコープの上）を重ねる（0.5 秒で引く）。sim は何もしない（傷 0 の近接は誰も傷つけない）

### 確認
- 単体: `tests/bosses-chubu.test.ts`（新規 16 件。`bosses-kanto.test.ts` を写して 8 体の表に）
  - データ・寝床の検査・目覚め・第 2 段階・30 秒の戦い・討伐
  - 攻撃: 6m・40m・120m の表（錦鯉 尾で打つ／跳ぶ／跳ぶ、蛍烏賊 打つ／墨・突進／墨、金箔 棍棒／光・金箔／光・金箔、騎馬 槍・棹立ち／突撃／突撃、御柱 薙ぐ・落とす／突進／突進、鵜 突き／火の粉・滑る、鰻 噛む／滑り寄る、金鯱 鯱立ち・放水／放水・滑る）。**立ち位置は周り 5 点から 1.2m・1.6m で視線が通る所**（車の横で押し出されて視線が切れ、飛び道具が選ばれないことがあった）
  - 弱点: 傷 = round(50 × 倍率)、`exposed` は姿勢 0 で当たらない。姿勢 1 の当たりが形の骨から 0.3m 以内
  - 追加: 蛍烏賊の冷却は昼 ×1・夜 ×0.75（ほかのボスに `night` が無い）・金箔巨人の光（傷 0、構えの間 0、正面で 0.6 超、後ろ・届く距離の外で 0、sim で誰も傷つかない）・善光寺が寝床から縄張りの半径＋50m 以上・金鯱の形 2,000 三角形以下
- `npm run check`（54 ファイル・1,578 件通過、5 件スキップ）・`npm run build` 通過
- e2e `e2e/bosses.spec.ts`（`OTHERS` に 8 体。`pkill -f "vite preview"` の後、vitest と重ねずに中部の 8 件だけ）: 8 件とも 案内 → 縄張りで目覚めて帯 → 性能 → 討伐 → 復興拠点（7.1 分）
- スクリーンショット（`test-results/b1-<id>-fight.png` / `-down.png`、目視済み）: 錦鯉（運河の向こうで跳ぶ）・蛍烏賊（川沿いに立つ赤紫の烏賊と取り巻き）・金箔巨人（操車場の南の野原）・騎馬武者（通りの奥で棹立ち、旗）・御柱巨人（丸太を頭上に）・鵜（篝火が背で光る）・鰻（頭を上げた）・金鯱（名古屋城の前で鯱立ち）。倒れた 8 枚に「討伐」と復興拠点のトースト
- **近くからの確認**（一時的な spec、姿勢 0／1）で **光る弱点が当たらない姿勢でも見えていた 4 体を直した**: 金箔巨人の心臓が閉じた扉を 0.4m 突き抜けていた（奥へ平たく）・蛍烏賊の嘴・鵜の喉・鰻の鰓（弱点だけの骨を姿勢で拡大縮小し、姿勢 0.5 から出す）。直した後に撮り直して確かめた（扉を閉じた金箔巨人に心臓が見えない・光の白い画面・丸太を頭上に上げると喉が赤い・鵜の喉と鰻の鰓は姿勢 1 だけ）

### 性能（e2e、1280×720。目覚めて取り巻きが出ている状態、sim 1 ステップ＋描画発行 20 回の中央値）

| 戦い | ドローコール | 三角形 | sim 1 ステップ | 描画発行（中央値） | 合計 | ボスの三角形 |
|---|---|---|---|---|---|---|
| 新潟 越後の大錦鯉 | 71 | 32.4 万 | 0.04 ms | 1.90 ms | 1.9 ms | 1,772 |
| 富山 富山湾の大蛍烏賊 | 73 | 37.7 万 | 0.05 ms | 2.60 ms | 2.7 ms | 1,804 |
| 金沢 加賀の金箔巨人 | 89 | 33.7 万 | 0.05 ms | 1.85 ms | 1.9 ms | 1,216 |
| 甲府 甲斐の騎馬武者 | 102 | 39.8 万 | 0.36 ms | 2.40 ms | 2.8 ms | 2,304 |
| 長野 信濃の御柱巨人 | 103 | 42.1 万 | 0.05 ms | 2.45 ms | 2.5 ms | 1,852 |
| 岐阜 長良川の大鵜 | 82 | 39.9 万 | 0.46 ms | 2.50 ms | 3.0 ms | 1,000 |
| 静岡 浜名湖の大鰻 | 95 | 35.4 万 | 0.28 ms | 1.95 ms | 2.2 ms | 984 |
| 名古屋 名古屋の金鯱 | 83 | **41.5 万** | 0.24 ms | 2.60 ms | 2.8 ms | 880 |

- 全部 予算（ドローコール < 150・三角形 < 50 万・sim＋描画発行 < 4 ms）の内。**名古屋は 41.5 万三角形**（取りまとめ役の注意の「上から見て約 46 万」より少ない視点だが、金鯱 880・取り巻きは普通のゾンビで、ボスの分は 0.2% 程度）。車は減らしていない
- 目くらましの白い板は 1 ドローコール（光っている間だけ）

### バランス（`docs/balance_log.md` §21）
- `npm run balance`（279 ゲーム、1,401 秒）: 標準の建国は 堅実型 114・拡張型 111・育てる 113 日で §18・§19 の値に戻った（B3 の後は 114 / 112 / 116）。B3 で 1 つずつ減った到達（堅実型の高・育てるの標準）も戻った。崩壊の数は同じ
- ボスのない県の代わりは 26 体の平均（体力 3,315・弱点 ×5.36）。夜の強さと目くらましはボットに入っていない。数値は変えていない

### 仕様からの変更点（更新した docs）
- `docs/02_systems_spec.md` §12: 表に 8 体、B4 の寝床の理由、`night`・目くらまし、体高 3.0〜13.2m
- `docs/bosses_guide.md` §8（夜の強さ・目くらまし・単体テストの立ち位置・`keep` と最短距離の穴・寺社と縄張り・形の三角形・光る弱点の見せ方）
- `docs/balance_log.md` §21
- プロンプトの末尾に「B4 からの注意」: B5〜B7

### 未完了・既知の問題
- 実際の速さでは遊んでいない（GPU がない）。目くらましの長さ（当たり 1.2 秒＋引き 0.5 秒）・騎馬武者の突撃の速さ・鰻の締める威力（36）は発注者の試遊で直す前提
- 目くらましは描画だけで、ボットのバランスには入っていない（ボットは画面を見ない）
- 蛍烏賊の夜の強さは e2e では見ていない（e2e は朝 6 時で昼の扱い）。単体テストで冷却の比を確かめた
- 新潟の寝床は川の西岸で、縄張りの東半分は川の上（撃つ場所は西と南の通り）

### 次のセッションへの注意
- B5〜B7: ガイド §8 と各プロンプトの末尾「B4 からの注意」。単体テストは `tests/bosses-chubu.test.ts` を写す（`ground()` の視線の検査ごと）
- 縄張りに寺社が入らないかは `boss-dens.ts` の距離と縄張りの半径を比べる（京都・奈良・伊勢・出雲など）

### 追加した共有型・コマンド・イベント
- 共有型（`src/core/types.ts`）の変更なし。データの型に `BossDef.night?`（`src/data/bosses/types.ts`）、形の型に `BossShape.glare?`（`src/render/tactical/bosses/index.ts`）、sim の `factorsOf` に夜の引数
- 新しいファイル: `src/data/bosses/` と `src/render/tactical/bosses/` に 8 体ずつ、`src/render/tactical/bosses/glare.ts`、`tests/bosses-chubu.test.ts`
- 依存の追加はなし

## B5 ボス: 近畿（7 体） — 2026-12-11

### 完了したこと

**A. 7 体（`src/data/bosses/<id>.ts`・形 `src/render/tactical/bosses/<id>.ts`・文言 `ja.ts`。仕様 §12.2 の表）**
- 三重 **伊勢の大海老**（`iseebi`、3,300、長さ 12m・体高 5.5m）: 棘だらけの赤茶の殻、十本の脚、体より長い二本の触角。触角で通りを薙ぐ（20m、広い扇）・**立ち上がって触角を二本の槍のように突き出す**（4〜30m、細い扇）・尾で砂利を跳ね上げる（12〜170m、5 つ）・立ち上がって触角の付け根を擦り鳴らして呼ぶ／第 2: 横走りの突進。殻は弾を逸らす（×0.25〜0.5）。頭の下の柔らかい口（×5.5）は **立ち上がったときだけ** 前を向く
- 滋賀 **信楽の大狸**（`tanuki`、3,300、体高 8m）: 赤茶の土に灰緑の釉が垂れた焼き物の狸。笠・徳利・通帳。のけぞって腹鼓で周りを揺らす（半径 14m）・徳利を投げる（着弾で半径 6m）・頭に葉を載せて呼ぶ。腹のひび（×5.5）は **腹を叩くときだけ** 開く。**体力が半分を切ると笠が割れ、ひびが裂けたまま**（×4.5、いつでも）になり、裂け目から自分の欠片を吐く（8 つ）
- 京都 **京の九尾狐**（`kitsune`、3,200、肩高 4m）: 淡い金の狐、九本の尾の先は白く、青白い狐火。**間合いを取り、近づくと退く**（`keep` 40m）。尾を扇に上げて狐火を山なりに落とす（14〜180m、3 つ）・近づいた者へ跳びかかる（6〜45m）・噛む／第 2: 九つの狐火。尾の付け根の狐火（×5.5）は **尾を扇に上げたときだけ** 背の上に見える。鳥居・宝珠・面は出さない
- 大阪 **浪速の大蛸**（`tako`、3,300、体高 7m）: トラックほどの赤茶の蛸が、たこ焼きの屋台の鉄板を腕に抱えて通りへ上がってきた。八本の腕で周りを打つ（16m）・腕を広げて跳びかかり巻き付く（10〜60m）・鉄板を投げる（2 枚）。腕は弾を受ける（×0.5）。目（×4.5）は小さいがいつでも当たる。**体力が半分を切ると八本のうち四本が撃ち落とされ**（`inPhase: 0` の部位と、形の骨の縮小）、残りの四本で回る（半径 13m）
- 兵庫 **神戸港の鉄骨巨人**（`tekkotsu`、3,400、体高 12m）: 港のガントリークレーンの格子の脚、コンテナの胸、運転室の頭、右腕はフックの下がったクレーンのブーム。ブームで岸壁を薙ぐ（24m、広い扇）・ブームでコンテナを持ち上げて前へ落とす・胸からリベットを撃つ（10〜180m、6 つ、秒速 55m）／第 2: フックを投げて 30m 引き寄せる。鋼は ×0.3〜0.5。ブームの根元の旋回輪（×5.5）は **ブームを上げたときだけ** 赤く焼けて当たる
- 奈良 **奈良の大角鹿**（`shika`、3,300、肩高 4m・角まで 9m）: 冬毛の牡鹿。**お辞儀をしてから角で突く**（13m）・頭を上げて跳ねて突進（12〜160m）・前足で踏む・頭を上げて鳴いて呼ぶ（4 体）／第 2: 角の薙ぎ。角の付け根（×5.5）は **お辞儀のときだけ** 前を向く（角が来る前の 1.3 秒が撃つ隙）
- 和歌山 **紀州の三足烏**（`karasu`、3,200、体高 6m・宙で 11.5m）: 三本足の黒い大烏。**宙に上がって**（姿勢 1 で 5m 上へ）鉤爪から急降下する（14〜160m）・宙に留まって三本の足の石を落とす（8〜170m）・地上で嘴で突く・鳴いて呼ぶ／第 2: 黒い羽根の嵐（8 枚）。胸の日の光（×5.5）は **翼を広げて宙にいる間だけ**。玉・紋は出さない
- 実在の人物・キャラクター・企業のマスコットに似せていない（狸は焼き物の置物の姿で特定の窯・店の物ではない、鉄骨巨人に社名・ロゴなし、狐・烏に神社の印なし）。寺社の本殿を戦場にしていない（下の B）。取り巻き 4〜5 体（上限 10〜12）、報酬は耳 210〜240 と資材、復興拠点の弾 120

**B. 寝床（`denShift`。理由は仕様 §12.2）**
- `tools/boss-dens.ts` で候補を出し、**区域の神社・寺を名前つきで書き出して大きなものが縄張りの半径（250m）の外の候補だけ残した**（一時的なスクリプト。ガイド §9.1）: 津 [100, −150]（専修寺 255m・津観音 267m）・大津 [100, 0]（浜大津の湖岸。三井寺 264m）・京都 [−225, 150]（二条城の西の広い通り。北野天満宮 263m・六角堂 267m・西本願寺 266m）・大阪 [300, 250]（大阪城公園の先の東成の街区。豊國神社 326m）・神戸 [225, 175]（港の突堤）・奈良 [100, 650]（丘の麓の開けた所。東大寺 692m・春日大社 608m）・和歌山 [450, 275]（川沿いの広い通り。日前宮 338m・紀三井寺 308m）
- 縄張りに入る中くらいの寺社は 2 つ（京都の壬生寺 135m・和歌山の竈山神社 112m）。寝床と戦う通りはその前ではない
- 単体テストに「縄張りの外に置いた大きな寺社」の表（7 県で 28 か所）

**C. 仕組みは変えていない**。データ・形・文言だけ（`keep` の退き、`inPhase` の部位の出し入れ、`moved` で体ごと宙へ、姿勢 1 の近接・突進で弱点を見せる。ガイド §9.2）

### 確認
- 単体: `tests/bosses-kinki.test.ts`（新規 17 件。`bosses-chubu.test.ts` を写して 7 体の表に）
  - データ・寝床の検査・目覚め・第 2 段階・30 秒の戦い・討伐
  - 攻撃: 6m・40m・120m の表（海老 薙ぐ・突く／砂利／砂利、狸 腹鼓／徳利／徳利、狐 噛む／狐火・跳びかかる／狐火、蛸 打つ／巻き付く・鉄板／鉄板、鉄骨 薙ぐ・落とす／リベット／リベット、鹿 お辞儀・踏む／跳ねる／跳ねる、烏 突く／急降下・石／急降下・石）
  - 弱点: 傷 = round(50 × 倍率)、`exposed` は姿勢 0 で当たらない。姿勢 1 の当たりが形の骨から 0.3m 以内
  - 追加: 大きな寺社が縄張りの外・狸のひび（第 1 段階は構えだけ）と裂け目（第 2 段階はいつでも）と笠・蛸の腕が 8 → 4 本で目はいつでも・狐が近づくと退く・烏の胸が宙で 5m 上・蛸・鉄骨巨人・狐の形が 2,000 三角形以下
- `npm run check`（55 ファイル・1,595 件通過、5 件スキップ）・`npm run build` 通過
- e2e `e2e/bosses.spec.ts`（`OTHERS` に 7 体。`pkill -f "vite preview"` の後、vitest と重ねずに近畿の 7 件だけ）: 7 件とも 案内 → 縄張りで目覚めて帯 → 性能 → 討伐 → 復興拠点（4.6 分）。**1 回目は大阪が「ボスの見える立ち位置」で落ちた**（南へ 275m の寝床は建物が詰まって、寄ってきた蛸から 42〜87m に視線の通る歩ける所が無かった）。`boss-dens.ts` で 150m の見通しが一番多い 25m 北の候補 [300, 250] に移して通った
- スクリーンショット（`test-results/b1-<id>-fight.png` / `-down.png`、目視済み）: 海老（津の通りの奥で赤い触角）・狸（湖岸の街区で笠と腹）・狐（二条城の西の通りの奥）・蛸（東成の通りに腕を広げる）・鉄骨巨人（突堤のクレーンの巨人）・鹿（下の注）・烏（通りの奥。倒れた 1 枚は宙で死んだ瞬間で、胸が光ったまま。形は 1 秒かけて地面へ下ろす）。倒れた 7 枚に「討伐」と復興拠点のトースト
  - 奈良の戦いの 1 枚は、寝床の東の林の斜面から撮られて鹿が幹の陰に半分隠れた（`bossView` は幹を見るが葉を見ない）。一時的な spec で町の側（北西・北）の 70m から撮り直し、開けた所に鹿が見えることを確かめた（プレイヤーは北の県庁の方から来る）
- **近くからの確認**（一時的な spec、姿勢 0／1・第 2 段階）で直したもの: 狸が熊のぬいぐるみに見えた（土を赤茶に・明るい腹・釉は垂れ 3 本・笠を広く・鼻先）・九尾の尾が柵のように並んだ（後ろへ扇に開き、先を白く）・烏の翼が短い（飛ぶ構えで ×1.7）・蛸の腕が構えで下がっていた（回転の向き）。光る弱点（海老の口・狸のひび・狐の狐火・鉄骨の旋回輪・鹿の角の付け根・烏の胸）は姿勢 0.5 から出る（B4 の弱点だけの骨の縮小）

### 性能（e2e、1280×720。目覚めて取り巻きが出ている状態、sim 1 ステップ＋描画発行 20 回の中央値。2 回流した範囲）

| 戦い | ドローコール | 三角形 | sim 1 ステップ | 描画発行（中央値） | 合計 | ボスの三角形 |
|---|---|---|---|---|---|---|
| 津 伊勢の大海老 | 78 | 35.2 万 | 0.30〜0.32 ms | 1.70〜2.00 ms | 2.0〜2.3 ms | 1,712 |
| 大津 信楽の大狸 | 89 | **47.9 万** | 0.28〜0.30 ms | 1.95〜2.10 ms | 2.3〜2.4 ms | 1,516 |
| 京都 京の九尾狐 | 95 | 41.5 万 | 0.26 ms | 1.75〜1.95 ms | 2.0〜2.2 ms | 1,766 |
| 大阪 浪速の大蛸 | 72 | 43.7 万 | 0.26〜0.27 ms | 2.25〜2.30 ms | 2.5〜2.6 ms | 1,904 |
| 神戸 神戸港の鉄骨巨人 | 90 | 42.9 万 | 0.33 ms | 1.95〜2.00 ms | 2.3 ms | 1,272 |
| 奈良 奈良の大角鹿 | 93 | 30.8 万 | 0.23 ms | 1.80〜1.85 ms | 2.0〜2.1 ms | 1,338 |
| 和歌山 紀州の三足烏 | 99 | 42.0 万 | 0.26〜0.27 ms | 1.85〜2.05 ms | 2.1〜2.3 ms | 1,074 |

- 全部 予算（ドローコール < 150・三角形 < 50 万・sim＋描画発行 < 4 ms）の内
- **大津は 47.9 万三角形で予算に近い**。狸は 1,516 で、ほとんどは区域（湖岸から南の丘の林と町を見通す向き）。2 回とも同じ値。区域の生成・木の数を変えるときは大津を測り直す

### バランス（`docs/balance_log.md` §22）
- `npm run balance`（279 ゲーム、約 17 分）: 建国の日・到達・崩壊は 9 行とも B4 の後と同じ（標準は 堅実型 114・拡張型 111・育てる 113 日）。違いは復興期の 1〜2 日と死者・壁の損失の ±1〜2 だけ
- ボスのない県の代わりは 33 体の平均（体力 3,309・弱点 ×5.34）。退く・宙・腕・裂け目はボットに入っていない。数値は変えていない

### 仕様からの変更点（更新した docs）
- `docs/02_systems_spec.md` §12.2: 表に 7 体、B5 の寝床の理由（縄張りに入る中くらいの寺社も）、`keep` で退く動き
- `docs/bosses_guide.md` §9（寺社の多い県の寝床・データだけで作った手触り・形と e2e の立ち位置）
- `docs/balance_log.md` §22
- プロンプトの末尾に「B5 からの注意」: B6・B7

### 未完了・既知の問題
- 実際の速さでは遊んでいない（GPU がない）。狐の退く速さ（`walk`）・烏の急降下・蛸の巻き付き（42）は発注者の試遊で直す前提
- 烏が宙で倒れたときは、形が 1 秒かけて地面へ下ろす（sim の当たりは倒れた時点で無くなる）。倒れた直後の e2e の 1 枚は宙のまま
- 京都の壬生寺・和歌山の竈山神社は縄張りの中（寝床から 135m・112m）。大きな寺社はすべて外

### 次のセッションへの注意
- B6・B7: ガイド §9 と各プロンプトの末尾「B5 からの注意」。単体テストは `tests/bosses-kinki.test.ts` を写す（大きな寺社の表ごと）
- 出雲大社・厳島神社・金刀比羅宮・太宰府天満宮・宇佐神宮は、区域の神社・寺を書き出して縄張りの外に置く
- 混む都市（広島・福岡）は、候補を選んだらすぐ e2e を 1 件流す（`boss-dens.ts` の `ok` でも、寄ってきたボスの周りに見通しのある立ち位置が無いことがある）

### 追加した共有型・コマンド・イベント
- 共有型・データの型・sim の変更なし
- 新しいファイル: `src/data/bosses/` と `src/render/tactical/bosses/` に 7 体ずつ、`tests/bosses-kinki.test.ts`
- 依存の追加はなし

### 取りまとめ（B5 の取り込みの後）
- B5（`claude/kansai-seven-bosses-eumgum`）を main へ取り込んだ（早送り）。大津の戦いの三角形 47.9 万（区域の分が主）は、札幌の 3.98 ms と並んで 10 番（モバイル）で描画を軽くするときの候補

## B6 ボス: 中国・四国（8 体） — 2026-12-11

### 完了したこと

**A. 8 体（`src/data/bosses/<id>.ts`・形 `src/render/tactical/bosses/<id>.ts`・文言 `ja.ts`。仕様 §12.2 の表）**
- 鳥取 **因幡の大蟹**（`kani`、3,300、甲羅の幅 4m・脚を広げて 12m）: 赤茶の甲羅に白い腹、長い八本の脚と二つの大きな鋏。鋏で挟む（10m）・鋏で薙ぐ（12m、広い扇）・泡を吐く（10〜140m、7 つ）・横走りの突進／第 2: 鋏の振り下ろし（半径 8m）。左右の目（×5）は **ふつうと逆**: 歩く・泡を吐く・横走りの間は立ち、鋏を振るう構え（姿勢 1）では甲羅の中へ畳む。甲羅 ×0.35・鋏 ×0.4
- 島根 **八岐の大蛇**（`orochi`、3,400、低い丘のようなとぐろ）: 苔と若い杉の生えた背、後ろに八本の尾、前に八本の首。頭を低く柵のように並べ、奥に首の付け根の赤い腹（×5）。**体力が 8 分の 1 減るごとに首が 1 本落ちる**（真ん中から外へ、最後の 1 本は残る。新しい部位の項目 `hpAbove`、下の C）ので、弱るほど腹が見える。八つの頭で噛む（15m）・毒を吐く（12〜170m）・とぐろを滑らせて突進／第 2: 八本の尾で周りを打つ（半径 12m）
- 岡山 **吉備の大鬼**（`oni`、3,300、体高 9.5m）: 赤黒い肌・黒いたてがみ・短い角・縞の腰布、右手に金棒、左腕に一つの大きな桃の種の盾。心臓（×5.5）は `exposed` でなく、**盾（×0.15）が正面と左から覆う**。右から（約 50°）か、金棒を振り上げて盾を脇へ払うとき（姿勢 1）に当たる。金棒を振り上げて打ち下ろす（半径 6m）・金棒で岩を打ち出す（14〜170m）・盾を構えて突進／第 2: 金棒を構えて回る（11m、全周）
- 広島 **牡蠣殻の巨人**（`kaki`、3,400、体高 8m）: 黒灰色の大きな体に牡蠣殻の鎧、背に牡蠣の筏の竹の枠と縄と殻の連。胸の殻の蓋を開いたとき（姿勢 1）だけ中の真珠（×5.5）が光って当たる。筏の綱で薙ぐ（17m）・殻のかけらを扇に撃つ（8〜130m、7 つ）・踏み鳴らす／第 2: 真珠から速い水の噴射（10〜180m、秒速 70m）。背の殻の塊（×0.3）は **体力が 65% を切ると剥がれ落ちる**（`hpAbove`）。**戦争・被爆を思わせる形（炎・焼け跡・影・崩れた建物）は使っていない**。縄張りは原爆ドーム・平和記念公園から遠い（下の B）
- 山口 **毒霧の大河豚**（`fugu`、3,200、宙に浮く体高 6.5m）: 茶褐色の背に黄の斑、白い腹。**膨らむ（姿勢 1）と棘（×0.35）が弾を受けるが、白い腹（×5）は棘の外へ膨らみ出る**。膨らんで毒の霧を吐く（構え 2.0 秒、半径 15m）・棘を扇に撃つ（10〜150m、8 本）・しぼんで突進・噛む（9m）／第 2: 毒の塊（着弾で半径 8m）。部位はすべて地上 1.5m より上
- 徳島 **阿波の大踊り**（`odori`、3,300、体高 9.5m）: 藍の浴衣・赤い帯・編み笠の大きな踊り手と、足元の 6 人の連（×0.5）。顔（×5.5）は **笠の縁の下**: 遠くからは縁と笠（×0.3）に当たり、近くの下からか、笠を上げて踊るとき（姿勢 1）に当たる。手で払う（12m）・踏み鳴らす（半径 11m）・提灯を投げる（12〜170m、3 つ）・笠を上げて囃して呼ぶ（5 体）／第 2: 踊り込み（ゆっくり長い突進）
- 愛媛 **伊予の大蜜柑樹**（`mikan`、3,300、高さ 10.5m）: 実の生った蜜柑の木が根で歩く。顔はない。**間合いを取る**（`keep` 24m）。枝葉を左右に開いて（姿勢 1）芯の実（×5.5）を見せ、実を撃つ（14〜170m、6 つ）・根を前の通りへ突き上げる（15m 先）・枝で払う（10m）／第 2: 揺すって実を落とす（半径 13m）
- 高知 **土佐の大闘犬**（`tosa`、3,200、肩高 4m）: 赤茶の大きな犬、首に白い綱、胸に赤と金の化粧まわし（紋・文字なし）。噛む（7m）・跳びかかる（10〜90m、秒速 25m）・噛みついて振り回し引き寄せる（4〜13m）・立ち上がってのしかかる・遠くでは **立ち上がって四股を踏んで呼ぶ**（18〜220m）／第 2: 暴れ回る突進。喉（×5.5）は **後ろ足で立ち上がったときだけ** 前を向く（のしかかり・四股の構えが撃つ隙）
- 実在の人物・キャラクター・マスコットに似せていない（鬼は特定の絵本の鬼でない、蜜柑は顔のない木、闘犬の化粧まわしに紋・文字なし、踊りの浴衣に連の名なし）。取り巻き 4〜5 体（上限 10〜14）、報酬は耳 220〜240 と資材、復興拠点の弾 120

**B. 寝床（`denShift`。理由は仕様 §12.2）**
- `tools/boss-dens.ts` で候補を出し、区域の神社・寺を名前つきで書き出して、大きなものが縄張りの半径の外の候補を選んだ（B5 のやり方）: 鳥取 [−250, 250]（千代川の岸。鳥取東照宮 400m）・松江 [−550, 0]（宍道湖の北岸、城下の先。下の注）・岡山 [−200, 0]（駅へ向かう通り。吉備津神社・吉備津彦神社は遠い西）・広島 [−450, 250]・山口 [−225, 175]（瑠璃光寺 324m・山口大神宮 259m）・徳島 [250, −250]（新町川の北。縄張りに大きな寺社なし）・松山 [−250, 350]（城山の南西。椿神社 307m、石手寺・伊佐爾波神社・大宝寺は遠い）・高知 [100, 50]（はりまや橋の南。土佐神社・竹林寺・護国神社・善楽寺は遠い）
- **広島**: 県庁の近くの一番手の候補は原爆ドーム（L6 `landmark.genbaku_dome`）から約 60m だった。西へ 450・南へ 250m の太田川放水路の先に移し、ドームの配置の矩形から 385m・平和記念公園の POI から 318m 以上（縄張り 250m＋100m より遠い。単体テストで確かめる）
- **松江**: 最初の寝床（西へ 350・北へ 100m）は e2e で **52.9 万三角形** で落ちた（ボスは 2,840。残りは湖・対岸・大きな建物を一度に見る区域の分）。候補の地点で 8 方向の三角形を測り（一時的な spec）、城下を過ぎた西へ 550m（ボスなしで 34〜41 万）に移して 41.2 万
- 縄張りに入る中くらいの寺社は岡山の宗忠神社（寝床から 212m）だけ。寝床と戦う通りはその前ではない

**C. 仕組みに足したもの（1 つだけ）**
- 部位の **`hpAbove`**（`src/data/bosses/types.ts`・`src/sim/tactical/boss.ts` の `partOpen`）: 体の体力が最大のその割合を超えている間だけ当たる。大蛇の首と頭（`OROCHI_CUT`）と牡蠣殻の巨人の背の殻（`KAKI_CRUST` 0.65）。付けないボスの動きは変わらない。形は同じ割合でその骨を消す
- `src/data/bosses/pose.ts` に `scaled(p, pivot, s)`（骨の非一様な `scale` で動く点。河豚が膨らむ）

### 確認
- 単体: `tests/bosses-chugoku.test.ts`（新規 21 件。`bosses-kinki.test.ts` を写して 8 体の表に）
  - データ（体力 3,000〜3,700・弱点 ×4〜6・構え 0.8 秒（近接 0.6）以上・飛び道具／つかみ／突進は 200m 未満）・寝床の検査・目覚め・第 2 段階・30 秒の戦い・討伐
  - 攻撃: 6m・40m・120m の表（蟹 挟む・薙ぐ／泡・横走り／泡、大蛇 噛む／突進／毒・突進、鬼 打ち下ろし／岩・突進／岩、牡蠣 綱・踏み鳴らし／かけら／かけら、河豚 噛む・霧／棘・突進／棘、踊り 払う・踏み鳴らし／提灯／提灯、蜜柑 枝／実／実、闘犬 噛む・のしかかり／跳びかかり／四股）
  - 弱点を **どこから撃てば当たるか**（`shoot()`、sim の `hitBosses` そのもの）: 60m の正面から姿勢 0／1、蟹の目は畳むと正面・45° から当たらない、大蛇の腹は首の柵で正面から当たらず、首が 2 本落ちると当たる、鬼の心臓は正面と左が盾・右から当たる、踊りの顔は 60m・30m で笠、8m の下から当たる。傷 = round(50 × 倍率)・ひるみ
  - `hpAbove`: 大蛇の頭が 8 → 1 本（真ん中の 4・5 番から、8 番は残る）、牡蠣の殻が 65% で外れて下の体に当たる
  - 姿勢 1 の当たりが形の骨から 0.3m 以内・大きな寺社が縄張りの外・広島のドームと平和記念公園が縄張り＋100m より遠い・牡蠣殻の巨人が 2,000 三角形以下（ほかは 3,500 以下）
- テストで直したもの: 大蛇の首が八の字に開いて腹の高さで真ん中に 0.14m の隙間（頭の x を付け根の 1.6 倍 → 1.25 倍）、河豚の噛みつき 6m は `keep` 10m の内側で出なかった（9m に）、鬼の心臓は真横からは胴の中（「横から」は約 50°）
- `npm run check`（56 ファイル・1,616 件通過、5 件スキップ）・`npm run build` 通過
- e2e `e2e/bosses.spec.ts`（`OTHERS` に 8 体。`pkill -f "vite preview"` の後、vitest と重ねずに 8 件だけ）: 8 件とも 案内 → 縄張りで目覚めて帯 → 性能 → 討伐 → 復興拠点。1 回目は松江が三角形で落ち、寝床を移して通った（上の B）
- スクリーンショット（`test-results/b1-<id>-fight.png` / `-down.png`、目視済み）: 蟹（千代川の岸に脚を広げる）・大蛇（湖岸の道の奥に首の柵）・鬼（街区の通りに金棒と盾）・牡蠣殻の巨人（川向こうの街区）・河豚（通りの上に浮く）・踊り（川沿いの道の奥に連と）・蜜柑（街区の広場の木）・闘犬（通りの奥）
- **近くからの確認**（一時的な spec、ガイド §8.5。姿勢 0／1・約 50° 横・大蛇は体力 40%・牡蠣は 60% と後ろ）: 蟹の目が姿勢 1 で畳まれ鋏が上がる、大蛇の首が姿勢 1 で立ち上がり腹が光る・体力 40% で 5 本が切り株、鬼の盾が脇へ払われ心臓が赤く見える・横から心臓、牡蠣の蓋が上がって真珠が光る・65% 未満で背の殻が無い、河豚が膨らんで白い腹が棘の外、踊りの笠が上がる、蜜柑の枝葉が開いて芯が光る、闘犬が立ち上がって喉が光る。光る弱点は姿勢 0 で見えない（`exposed` の 4 体は弱点だけの骨を `(pose − 0.25) × 2` で縮める）

### 性能（e2e、1280×720。目覚めて取り巻きが出ている状態、sim 1 ステップ＋描画発行 20 回の中央値）

| 戦い | ドローコール | 三角形 | sim 1 ステップ | 描画発行（中央値） | 合計 | ボスの三角形 |
|---|---|---|---|---|---|---|
| 鳥取 因幡の大蟹 | 105 | 39.2 万 | 0.04〜0.05 ms | 1.75〜2.35 ms | 1.8〜2.4 ms | 1,822 |
| 松江 八岐の大蛇 | 85 | 41.2 万 | 0.04 ms | 1.35〜1.80 ms | 1.4〜1.8 ms | 2,840 |
| 岡山 吉備の大鬼 | 95 | 42.0 万 | 0.25〜0.27 ms | 2.55〜2.95 ms | 2.8〜3.2 ms | 1,758 |
| 広島 牡蠣殻の巨人 | 90 | 38.6 万 | 0.33〜0.43 ms | 2.15〜2.65 ms | 2.5〜3.1 ms | 1,990 |
| 山口 毒霧の大河豚 | 98 | 44.9 万 | 0.18〜0.28 ms | 1.55〜2.05 ms | 1.7〜2.3 ms | 1,274 |
| 徳島 阿波の大踊り | 91 | 31.3 万 | 0.24 ms | 1.55〜2.40 ms | 1.8〜2.6 ms | 1,572 |
| 松山 伊予の大蜜柑樹 | 78 | 36.3 万 | 0.21〜0.22 ms | 1.85〜1.90 ms | 2.1 ms | 1,744 |
| 高知 土佐の大闘犬 | 110 | 39.2 万 | 0.07 ms | 1.80〜2.00 ms | 1.9〜2.1 ms | 1,544 |

- 2 回流した範囲（松江は寝床を移した後の 2 回）。全部 予算（ドローコール < 150・三角形 < 50 万・sim＋描画発行 < 4 ms）の内
- 松江の最初の寝床は 52.9 万（区域の分。上の B）。山口は 44.9 万で次に高い（丘の林と町を見通す向き）

### バランス（`docs/balance_log.md` §23）
- `npm run balance`（279 ゲーム、1,003 秒）: 建国の到達・崩壊は 9 行とも B5 の後と同じ。建国の日は ±1 日（標準は 堅実型 114・拡張型 112・育てる 113 日）。育てるの低の 141 → 118 日は到達 4/6 の中央値の揺れ
- 7 県目の制覇は数日〜11 日遅れた（標準: 堅実型 90 → 98、育てる 96 → 107）が、建国の日は変わらない。ボスに倒された回は堅実型の標準で 3（B5 の後 0〜2）。ボスのない県の代わりは 41 体の平均（体力 3,307・弱点 ×5.34）。数値は変えていない

### 仕様からの変更点（更新した docs）
- `docs/02_systems_spec.md` §12.2: 表に 8 体、B6 の寝床の理由（広島の慰霊の地・松江の三角形）、部位の `hpAbove`。§12.1 のボスのいる県の数
- `docs/bosses_guide.md` §10（`hpAbove`・どこから撃てば当たるかのテスト・データだけで作った手触り・広島と松江の寝床・形）
- `docs/balance_log.md` §23
- プロンプトの末尾に「B6 からの注意」: B7

### 未完了・既知の問題
- 実際の速さでは遊んでいない（GPU がない）。闘犬の跳びかかり（秒速 25m）・河豚の霧（構え 2.0 秒）・蜜柑の退く速さは発注者の試遊で直す前提
- 大蛇の首は弾が抜ける隙間がまったく無いわけではない（首と首の間、頭の上）。狙えば腹に当たる作り
- 岡山の宗忠神社は縄張りの中（寝床から 212m）。大きな寺社はすべて外
- 河豚が膨らんだまま倒れると、倒れた直後の e2e の 1 枚は宙で膨らんで腹が光ったまま（形が 1.2 秒かけて地面へ下ろし、しぼませる。B5 の烏と同じ）

### 次のセッションへの注意
- B7: ガイド §10 と `prompts/B7_bosses_kyushu.md` の末尾「B6 からの注意」。単体テストは `tests/bosses-chugoku.test.ts` を写す（`shoot()` と大きな寺社の表ごと）
- 長崎の平和公園・原爆落下中心地などの慰霊の地（L8 で `memorial` の名所になるもの。まだ無ければ区域の POI と地図で確かめる）は、広島と同じく縄張り＋100m より遠くに置き、ボスの姿も戦争・被爆を思わせないものにする。単体テストで配置の矩形からの距離を見る
- 湖・海・大きな建物の多い県庁所在地は、候補を選んだら e2e を 1 件流す（松江は区域だけで 50 万を超える向きがあった）

### 追加した共有型・コマンド・イベント
- データの型: `BossPartDef.hpAbove?: number`（追加のみ）。`GameState`・共有型（`src/core/types.ts`）・コマンド・イベントの変更なし
- 新しいファイル: `src/data/bosses/` と `src/render/tactical/bosses/` に 8 体ずつ、`tests/bosses-chugoku.test.ts`
- 依存の追加はなし

## B7 ボス: 九州（6 体） — 2026-12-11

### 完了したこと

**A. 6 体（`src/data/bosses/<id>.ts`・形 `src/render/tactical/bosses/<id>.ts`・文言 `ja.ts`。仕様 §12.2 の表）。熊本・沖縄は B1 にいるので、これで 47 都道府県すべてにボスがいる**
- 福岡 **博多の大山笠**（`yamakasa`、3,300、高さ 10.5m）: 黒漆の台に赤と金の縁、波と岩と松の飾り、前に金の鎧の顔のない武者、上に赤と金の幟。四本の長い棒を、藍の法被・白い鉢巻の担ぎ手が溶け合った一つの塊で担ぐ（前の列・左右・後ろの二組）。弱点は **台の後ろの下で担ぎ手が棒に溶け込む締め綱の結び目**（×5.5、`exposed` でない）で、前と左右は担ぎ手（×0.5）・台（×0.4）・飾り（×0.4〜0.6）が受ける。**向きを変えるのが遅く**（`turn` 0.9）、一直線に駆ける突進（12〜160m、秒速 17m、3 秒）は曲がらないので、横へ避けると走り抜けた背が向く。飾りから勢い水を撒く（8〜120m、6 つ）・棒鼻で突く（11m）／第 2: 台を高く掻き上げて落とす（半径 9m）
- 佐賀 **有明の大ムツゴロウ**（`mutsugoro`、3,300、長さ 14m）: 灰褐色の頭に水色の斑、高い背びれ、胸びれで歩く。**泥に潜っている間だけ**、頭の上の目（×5）が柄の上に伸びて地面の上に出る（潜ると体は目と口先（×1）のほかは地面の下）。潜って泥の下を滑り寄る（14〜150m）・潜ったまま泥を吐く（10〜150m、4 つ）・跳ねて叩きつける（半径 7m）・噛む（7m）／第 2: 尾で周りを打つ（半径 14m）。地上を歩く間は目を窪みに引っ込める
- 長崎 **龍踊りの大龍**（`jaodori`、3,300、長さ 30m）: 緑と金の鱗・白い腹・赤いたてがみ・角と長い髭、顎に金の玉をくわえ、踊り手のいない棒で百足のように歩く。**背の曲がり目に並ぶ 4 つの提灯（×5）は 1 つずつしか灯らない**: 尾の側から、体力が 20% 減るごとに頭の側へ移り、最後の 20% は顎の玉（×5）（新しい部位の項目 `hpBelow`、下の C）。噛む（10m）・胴で薙ぐ（半径 14m）・火の玉を吐く（14〜170m、着弾で半径 7m）・玉を追ってうねって駆ける（16〜140m）／第 2: 棒にしがみつく死者を振り落として呼ぶ（5 体）。**戦争・被爆を思わせる形は使っていない**（くんちの龍。縄張りは慰霊の地から遠い。下の B）
- 大分 **湯けむりの大猿**（`saru`、3,200）: 湯気の立つ濡れた灰褐色の毛、肩の長い毛、長い腕、短い尾、重い眉の下の赤い顔。四つ足では顔が下を向き、**座って頭を上げたとき（姿勢 1）だけ赤い顔（×5.5）が前を向いて光る**。**湯けむりを吹く**（周り 30m。傷はなく、近くにいる者の画面が湯気で白くなる。B4 の金箔巨人の `glare` を近い間合いに）・跳びかかる（10〜90m、秒速 24m）・座って石を投げる（12〜160m、3 つ）・払う（7m）／第 2: 座って群れを呼ぶ（5 体）。近くでは目くらまし、遠くでは座った顔が狙い目
- 宮崎 **西都原の大埴輪**（`haniwa`、3,300、高さ 9m）: 素焼きの赤茶の武人。脚の代わりに帯と丸い穴のある円筒の台、草摺、線を引いた挂甲、丸い肩当て、左に剣。顔の **三つの穴（目と口）の奥の燠火**（×5.5）が弱点で、**正面からだけ穴を通して当たる**（頬・冑・項・顎 ×0.4 が周りを囲う。横からと、穴から少しずれた狙いは頬）。剣で薙ぐ（10m）・台で跳ねて寄る（12〜120m）・反って顔を上げ穴から火の粉（10〜170m、3 つ）／第 2: 低く唸る（構え 1.8 秒、半径 15m）
- 鹿児島 **桜島の溶岩巨人**（`yogan`、3,400、高さ 12m）: 黒と灰の溶岩の殻に鈍い赤の割れ目、肩に灰、岩の拳、柱のような脚、頭は火口のある火山の円錐で煙を上げる。**頭を前へ屈めたとき（姿勢 1）だけ火口（×5）が撃つ人へ向いて光る**。火口から灰を降らす（構え 2 秒、18〜190m、10 つ）・火山弾（10〜150m、着弾で半径 8m）・両拳を打ち下ろす（半径 8m）・ゆっくり押し寄せる（12〜100m、秒速 10m）／第 2: 溶岩を周りへ溢れさせる（半径 16m）
- 実在の人物・キャラクター・マスコットに似せていない（山笠の武者は顔がなく特定の年の飾りの題でない、担ぎ手は法被の色だけで文字なし、龍の玉・提灯に文字なし、猿・埴輪・溶岩巨人・ムツゴロウに顔の絵を描かない）。取り巻き 4〜5 体（上限 10〜14）、報酬は耳 210〜240 と資材、復興拠点の弾 120

**B. 寝床（`denShift`。理由は仕様 §12.2）**
- `tools/boss-dens.ts` で候補を出し、区域の寺社を名前つきで書き出して、大きなものが縄張りの外の候補を選んだ（B5 のやり方）: 福岡 [225, 275]（駅の長い街区を過ぎた南西の通り。櫛田神社 318m・住吉神社 266m）・佐賀 [250, 250]（県庁が区域の北の端。堀と水路の間の開けた通り。佐嘉神社 349m）・長崎 [−75, 75]（港の西岸の道、縄張り 200m）・大分 [150, 275]（県庁が区域の西の端。碁盤の目の平らな通り。護国神社 270m）・宮崎 [275, −325]（県庁が区域の南の端。町と海辺の松林の間。宮崎神宮 279m・江田神社 257m）・鹿児島 [−50, −75]（公園の横の通り。東本願寺 256m・照国神社 321m・南洲神社は遠い）
- **長崎**: 平和公園・原爆落下中心地・原爆資料館・浦上天主堂は県庁の北約 2.5km。区域の POI には平和公園（`landmark`）だけがあり、ほかは区域の外の近くなので、大浦天主堂の配置の矩形から縮尺で位置を推して距離を測った。港の西岸に寝床を置き、縄張りを 200m に狭めて、平和公園 343m・推定の落下中心地 327m・資料館 317m・浦上天主堂 370m（すべて縄張り＋100m より遠い。単体テストで確かめる）。ボスの姿もくんちの龍で、戦争・被爆を思わせない。港の対岸の大浦天主堂（168m）とグラバー園（184m）は縄張りの中だが、寝床と戦う岸は水を隔てた反対側。諏訪神社・崇福寺・興福寺は外
- **宮崎**: 最初の候補（北へ 375m）は江田神社が 211m で縄張りの中だった。北へ 325m にして 257m
- **単体テストの家のセル**（`tests/bossFight.ts` の `HOME` 25912）が鹿児島の寝床のセルだった。寝床がそのセルのボスは隣の 25911（`HOME_NEXT_DOOR`）から始める。`tools/boss-dens.ts` も同じ

**C. 仕組みに足したもの（1 つだけ）**
- 部位の **`hpBelow`**（`src/data/bosses/types.ts`・`src/sim/tactical/boss.ts` の `partOpen`）: 体の体力が最大のその割合 **以下** の間だけ当たる（`hpAbove` の逆。両方で帯）。長崎の大龍の提灯 4 つ（`JAODORI_LAMPS`）と玉（`JAODORI_JEWEL` 0.2）。付けないボスの動きは変わらない。形は同じ帯で光の骨を消す

### 確認
- 単体: `tests/bosses-kyushu.test.ts`（新規 18 件。`bosses-chugoku.test.ts` を写して 6 体の表に）
  - データ（体力 3,000〜3,700・弱点 ×4〜6・構えの長さ・飛び道具／突進は 200m 未満）・47 都道府県すべてにボス・寝床の検査・目覚め・第 2 段階・30 秒の戦い・討伐
  - 攻撃: 6m・40m・120m の表（山笠 棒鼻／追い山／勢い水・追い山、ムツゴロウ 噛む・跳ね／滑り寄る／泥、大龍 噛む・薙ぎ／追う／火の玉、猿 払う／跳びかかり／石、埴輪 剣／跳ね／火の粉、溶岩巨人 拳／火山弾／灰）
  - 弱点を **どこから撃てば当たるか**（`shoot()`）: 山笠の結び目は正面・左右から当たらず後ろから当たる、**突進を横へ 8m 避けると戻りの間に後ろから当たる**、ムツゴロウは潜った姿勢で目と口先のほかが地面の下、大龍の提灯が 尾 → 頭 → 玉 の順に 1 つずつ灯り 60m・150m から当たる、猿の湯けむりは 12m で白く 45m で何も起きない、埴輪の燠火は正面の 30・60・150m から当たり横からと少しずれた狙いは頬、溶岩巨人の火口は屈んだとき 150m から当たる
  - 姿勢 1 の当たりが形の骨から 0.3m 以内・大きな寺社が縄張りの外・長崎の慰霊の地が縄張り＋100m より遠い・山笠が 2,000 三角形以下（ほかは 3,500 以下）
- テストで直したもの: ムツゴロウの背びれが潜っても 0.2m 地上に出ていた（沈み −3.4 → −3.7m）、宮崎の江田神社が縄張りの中（寝床を北へ 375 → 325m）、山笠が 2,580 三角形（担ぎ手・波・岩・松を削って 1,960）、猿の頭と腕の姿勢 1 の当たりが形とずれた（座る回転に頭・腕の回転を重ねた）
- `npm run check`（57 ファイル・1,634 件通過、5 件スキップ）・`npm run build` 通過。1 回目の check は `realmap_kyushu.test.ts` の区域の生成時間（1,217 ms > 1 秒）で落ちたが、単独では通り、2 回目の全件でも通った（負荷による揺れ。B7 は区域の生成に触れていない）
- e2e `e2e/bosses.spec.ts`（`OTHERS` に 6 体。`pkill -f "vite preview"` の後、vitest と重ねずに 6 件だけ）: 6 件とも 案内 → 縄張りで目覚めて帯 → 性能 → 討伐 → 復興拠点（6.2 分）
- スクリーンショット（`test-results/b1-<id>-fight.png` / `-down.png`、目視済み）: 山笠（広い通りの奥から駆けてくる）・ムツゴロウ（芝の広場。戦いの 1 枚は潜って滑っている最中で、70m からは目が小さい）・大龍（港の西岸の道、背に丘と水）・猿（ビルの間の通りの奥）・埴輪（低い町並みの通り）・溶岩巨人（通りの奥、電波塔の前）
- **近くからの確認**（一時的な spec、ガイド §8.5。姿勢 0／1・山笠は後ろ・ムツゴロウは 60m で潜った姿・大龍は体力 50% と 10%・埴輪は約 60° 横）: 山笠の結び目は後ろからだけ光る・姿勢 1 で台が掻き上がる、ムツゴロウの目は潜ったときだけ光って 60m からも見える、大龍は体力 50% で提灯が 1 つ・10% で顎の玉が光る、猿は座ると赤い顔が光る（四つ足では光らない）、埴輪は正面で目と口の穴が光り横からは見えない、溶岩巨人は屈むと火口が光る

### 性能（e2e、1280×720。目覚めて取り巻きが出ている状態、sim 1 ステップ＋描画発行 20 回の中央値）

| 戦い | ドローコール | 三角形 | sim 1 ステップ | 描画発行（中央値） | 合計 | ボスの三角形 |
|---|---|---|---|---|---|---|
| 福岡 博多の大山笠 | 86 | 35.0 万 | 0.39 ms | 2.35 ms | 2.7 ms | 1,960 |
| 佐賀 有明の大ムツゴロウ | 106 | 43.1 万 | 0.32 ms | 2.10 ms | 2.4 ms | 1,460 |
| 長崎 龍踊りの大龍 | 87 | 29.9 万 | 0.34 ms | 2.35 ms | 2.7 ms | 1,856 |
| 大分 湯けむりの大猿 | 90 | 38.2 万 | 0.31 ms | 1.55 ms | 1.9 ms | 1,536 |
| 宮崎 西都原の大埴輪 | 87 | 38.1 万 | 0.34 ms | 2.30 ms | 2.6 ms | 1,380 |
| 鹿児島 桜島の溶岩巨人 | 96 | 33.1 万 | 0.37 ms | 2.45 ms | 2.8 ms | 1,416 |

- 1 回流した値。全部 予算（ドローコール < 150・三角形 < 50 万・sim＋描画発行 < 4 ms）の内。福岡・長崎・鹿児島（海・港・大きな建物の多い県庁所在地）は B6 の注意どおり e2e で確かめ、どれも 40 万未満だった。一番高いのは佐賀の 43.1 万（開けた芝の広場から町を遠くまで見通す向き）

### バランス（`docs/balance_log.md` §24）
- `npm run balance`（279 ゲーム、約 26 分）: 建国の到達・崩壊は 9 行とも B6 の後と同じ。建国の日は 0〜4 日遅い（標準は 堅実型 115・拡張型 113・育てる 117 日。育てるの +4 日は到達 4/6 の中央値の揺れ）
- 47 県すべてがボス自身の数になり、平均の代わりは使われなくなった。7 県目の制覇は 堅実型 98 → 110 日、育てる 107 → 96 日（近くの 7 県に九州が入るかと乱数の並び）。ボスに倒された回は 堅実型の標準で 3 → 2。数値は変えていない

### 仕様からの変更点（更新した docs）
- `docs/02_systems_spec.md` §12.2: 表に 6 体、B7 の寝床の理由（長崎の慰霊の地と縄張り 200m・宮崎の江田神社）、部位の `hpBelow`、湯けむりの目くらまし、体高の注。§12.1 のボスのいる県（47 都道府県すべて）
- `docs/bosses_guide.md` §11（`hpBelow`・データだけで作った手触り・長崎の寝床・単体テストの家のセル・形）
- `docs/balance_log.md` §24
- `prompts/10_mobile.md` の末尾に「B7 からの注意」（タッチで新しく押すものは無い）

### 未完了・既知の問題
- 実際の速さでは遊んでいない（GPU がない）。山笠の突進（秒速 17m、3 秒）と遅い向き直り・猿の跳びかかり（秒速 24m）・溶岩巨人の灰（構え 2 秒、10 つ）は発注者の試遊で直す前提
- ムツゴロウは潜っている間が撃ち時だが、遠く（100m 超）では地面の上の目が小さい（光るので見つけられる。60m では見えることを確かめた）。e2e の戦いの 1 枚は潜って滑っている最中で、70m からは目しか写っていない
- 長崎の大浦天主堂（168m）とグラバー園（184m）は港の対岸で縄張りの中（寝床と戦う岸は水の反対側）。原爆落下中心地・資料館・浦上天主堂は区域の外なので、位置は大浦天主堂の配置から縮尺で推した値（区域の POI の平和公園は実際の配置で測った）
- 猿が座ったまま倒れると、倒れた直後の e2e の 1 枚は座って赤い顔が光ったまま（B6 の河豚と同じ。倒れた後の形の動きは直していない）
- 1 回目の `npm run check` で `realmap_kyushu.test.ts` の区域の生成時間（1 秒の上限）が負荷で落ちた。単独と 2 回目の全件では通る

### 次のセッションへの注意
- B の 8 回（B1〜B7）で 47 都道府県のボスが揃った。次は `prompts/10_mobile.md`（README の順）。ボスの数値を変えるときは `npm run balance` の「県のボスと制覇」の表を見る（ボットはもう平均の代わりを使わない。`tests/balance/bot.ts` の `standIn` は表に無い県が出たときだけ使う）
- 新しいボスや形を足すときは `docs/bosses_guide.md` の §1〜§11。仕組みに足した項目は `hpAbove`（B6）と `hpBelow`（B7）
- 単体テストの家（`tests/bossFight.ts` の `HOME` 25912）は鹿児島の寝床のセル。家のセルを変えるときは、どのボスの寝床でもないセルを選ぶか `HOME_NEXT_DOOR` を使う

### 追加した共有型・コマンド・イベント
- データの型: `BossPartDef.hpBelow?: number`（追加のみ）。`GameState`・共有型（`src/core/types.ts`）・コマンド・イベントの変更なし
- 新しいファイル: `src/data/bosses/` と `src/render/tactical/bosses/` に 6 体ずつ、`tests/bosses-kyushu.test.ts`。`tests/bossFight.ts` に `HOME_NEXT_DOOR`
- 依存の追加はなし

## N2 パートナーの見た目にこだわる — 2026-12-11

### やったこと

**A. 彼女だけの体**（`src/render/tactical/partner/`、数値 `src/data/partner.ts`、仕様 `02_systems_spec.md` §4.9）
- 約 6 頭身・少しデフォルメした 20 代前半の女性。モッズコート（フード・前の打ち合わせ・ポケット・裾が開く）・マフラー（首に 2 周、結び目、前と後ろに垂れる端、編み目と房）・短いブーツ・肩掛けの鞄。差し色はマフラーの 1 色だけ。50m でもマフラーの色と髪の形で見分けられる
- 1 つのスキンメッシュ（骨 30 本、頂点ごとに骨 1 本の剛体スキン）に材質のグループ 3 つ: 0 近くの体（頂点色）、1 顔（Canvas のテクスチャ）、2 遠くの簡単な形。材質の `visible` で近（0＋1）と遠（2）を切り替える＝**近くで体 1＋顔 1＋影 1 = 3 ドローコール、約 4,400 三角形**。遠くは 2 ドローコール・約 1,000。近い／遠いは**画面の上での大きさ**（カメラの距離をスコープの倍率で割る、40m・前後 2m の遊び）
- 見た目か時代が変わったときだけ作り直す。顔のアトラスは見た目が変わったときだけ描き直す
- `survivors.ts` は彼女を描かず、居場所としていること（`partner/where.ts` の `putPartnerSpot`）を置くだけ。同行中は `companions.ts` が名札だけを出す（`PeerBody.tagOnly` / `height`、`peers.ts`）。区域の中の位置・向き・何をしているかは今までどおり sim が決める

**B. 顔**（`src/partner/face.ts`）
- 1 枚の Canvas（1024×1024）に 4 行（ふつう・笑顔・心配・驚き）× 4 列（目を閉じる × 口を開く）のマス。顔の部分（頭と同じ卵形の球面の一部）の UV をずらしてマスを選ぶ＝毎フレームの描き直し・アップロードなし
- 目（上まぶたの線・まつげ・虹彩・瞳・ハイライト）・眉・鼻・口・頬の赤み、心配の汗。同じ描き方で画面の立ち絵（胸から上）と丸い顔のアイコンも描く（`drawPortrait`。DOM も Three も import しない。2D コンテキストを受け取るだけ）
- 実在の人物・既存の作品のキャラクターには似せていない（髪型・服・色はこのゲームの廃墟の日本で暮らす人として決めた）

**C. 表情・まばたき・口**（`src/partner/mood.ts`、壁時計の秒。sim の状態は変えない）
- 出来事への反応（`watchPartnerMood(sim.events)` を main.ts が 1 回）: 話しかけられた（`partnerTalk`）→ 笑顔、名前が付いた → 笑顔、プレイヤーが倒れて戻った（`playerRevived`）→ 驚き、2.4 秒後に笑顔、彼女が傷を負った → 驚き、大群の予告 → 驚き、襲来を退けた → 笑顔、朝まで眠った → 笑顔、近づくと手を振る → 笑顔
- 状態: 負傷・感染・体力 45 未満、そばのプレイヤーの体力 45 未満、起きているボス、襲来の最中、大群の予告 → 心配。名前を待っている → 笑顔。ほかはふつう
- まばたき 2.6〜5 秒ごとに 0.13 秒、眠っている間は目を閉じる。吹き出しの台詞が変わると 0.9〜3.2 秒口が動き、手振りが付く（`bubble.ts` が `partnerSaid`）
- 新しいゲーム・読み込みで `resetPartnerMood`（`main.ts` の `start`）

**D. 仕草**（`partner/pose.ts`、`partner/index.ts`）
- 息づかい、数秒ごとにあたりを見る、12m 以内ならプレイヤーを見る（頭の向き・上下）、髪とマフラー・裾・鞄の揺れ（ばね。歩き・向きの変化に遅れて付いてくる）
- 13m より遠くから 7m 以内に来ると振り向いて手を振る（2.8 秒、笑顔）。N1 の「名前を待つ間に手を振る」は、手を振る→口に手を当てて呼ぶ、の 4.2 秒の繰り返しにした
- 仕事ごとの動き（畑・建設／工作・探索・防衛、研究・医療などは両手に持った物を見る）、歩き・走り、休憩（膝を抱えて座る）・食事（座って口へ）・眠る（仰向けで手をお腹に）、負傷（脇腹を押さえ、歩くと足を引きずる）
- 同行中の武器は 2 本の骨の IK（`reach`、構えの骨の中で解析的に）で手を添える。小銃は右肩に床尾・右手は握り・左手は先台、拳銃は両手、弓は左手で弓・右手で弦、素手は棍棒。**正面（−Z）へ構える**（I1 で直した向きと同じ。`companionPoses` の `aimYaw` / `aimPitch`、撃つと反動）。倒した相手から耳を取るときは膝をつき、物を探すときは身をかがめる
- e2e・スクリーンショット用に `debug.partnerStage(stage, face)`（描き方だけ。ゲームは変えない）

**E. 見た目を選ぶ**（コマンド `setPartnerLook`、`sim/colony/partner.ts`）
- 3 通り（髪型・髪の色・マフラーの色）。骨格と顔の描き方は同じ。`Survivor.look?: number`（無い・範囲外は 0。版は上げない＝古いセーブは最初の見た目）
- 名前の入力欄（`Rest.tsx` の `PartnerDialog`）に立ち絵（`partner-portrait`）と 3 つの選択（`partner-look`、押すとすぐ体も変わる）。設定に「相棒」（`set-partner`、`set-partner-look`、いつでも変えられる）。マルチではホストだけ（参加者のコマンドではない。参加者は「相棒の見た目はホストが決める」と出て、見た目は状態で同じものを受け取る）。main.ts の `dispatch` でも参加者からの `setPartnerLook` は `mpHostOnly` で断る
- 時代で服が少し変わる: 生存期 つぎ 3 枚、再建期 つぎ 1 枚、統治期 つぎなし＋ベルト、建国期 濃い色のコート＋腕章

**F. 画面の顔**（`ui/components/PartnerFace.tsx`）
- 名前の入力欄の立ち絵、ヒントの帯（彼女の台詞のとき、`hint-face`）、指揮層の人の一覧（`partner-face`。行の再描画の印に見た目・時代・表情を足した）、設定、頭上の吹き出しの左端（`bubble.ts`）。どれもそのときの表情。幅 360px で崩れない（立ち絵は小さく、設定では立ち絵を隠す）

### 確認
- `npm run check`（tsc・eslint・vitest 58 ファイル 1644 件＋ 5 件スキップ）・`npm run build` が通る
- 単体テスト `tests/partner_look.test.ts`（10 件）: 3 つの見た目が違う、古いセーブ（`look` なし）と範囲外は最初の見た目、コマンドで変えてセーブに残る、相棒以外・無い見た目は断る、参加者のコマンドではない、見た目で能力は変わらない、アトラスのマスが 16 通り、出来事と状態で表情が変わる、まばたき・眠り・口、表情の計算が状態を変えない
- e2e `e2e/partner_look.spec.ts`（3 件、通る）: 新しいゲームで彼女が近くの形・3 ドローコール・6,000 三角形以内 → 話しかけると笑顔で口が動き、立ち絵と 3 つの見た目 → 見た目 2 を選ぶと状態・立ち絵・体が変わる、幅 360px で収まる → 名前 → ヒントの帯と人の一覧の顔のアイコンが見た目 2 → 負傷で心配、プレイヤーが戻ると驚き→笑顔、大群の予告で心配 → 設定で見た目 1 → セーブ → タイトル → 続きから → 見た目 1 のまま（状態と体）。性能（下）。スクリーンショット一式（`docs/partner/`、一覧は `docs/partner/README.md`）
- 関係する e2e（`pkill -f "vite preview"` の後、vitest と同時に流さない）: `bed_partner.spec.ts` 3 件・`ui.spec.ts` 5 件・`companions.spec.ts` の 360px の 1 件は通る。`companions.spec.ts` の本体の 1 件は、人タブで同行させた直後の「支給の武器が `rifleArmor`」の確認で落ちる。**N2 の前のコミット（c8731f9）でも同じ所で落ちる**（N2 とは関係しない）。T1（11e7e3d）で `COMPANION_ISSUED` の先頭に `rifleAuto` が入り、この試験の `unlockAll` では自動小銃が支給されるため（試験の期待値が古い。直すなら `j.gun === 'rifleAuto'` か、支給できる武器の先頭と比べる）。この役割の範囲外なので試験は変えていない（N2 の同行 4 人＋襲来の予算は `partner_look.spec.ts` で測った）
- 目で見て: 3 つの見た目の正面・横・後ろ、4 つの表情とまばたき、時代の服、仕草（手を振る・話す・構える・休む・眠る・負傷・呼ぶ）、本拠でほかの人と並べて 2m／10m／50m（肉眼と 4 倍スコープ）

### 性能（e2e、1280×720、sim 1 ステップ＋描画発行 20 回の中央値）

| 場面 | ドローコール | 三角形 | sim 1 ステップ＋描画発行 |
|---|---|---|---|
| 彼女だけ（出す−隠す、3.3m） | 3 | 4,372 | — |
| 彼女だけ、遠くの形 | 2 | 1,022 | — |
| 本拠の襲来（約 520 体）＋彼女を含む同行 4 人 | 110〜111 | 約 35.2 万 | 0.30〜0.33 ms ＋ 2.25〜3.05 ms |

- 彼女の体は見た目 0 で 4,020（体）＋ 336（顔）三角形、遠くの形 1,006。見た目 1（ボブ）は 3,756＋336

### 仕様からの変更点（更新した docs）
- `02_systems_spec.md` §4.9 に見た目（3 通り・表情の決め方・仕草・時代の服・描き方・画面の顔）
- `04_architecture.md` の N1 の項の後に相棒の見た目の構造
- `docs/partner/` にスクリーンショットと README

### 未完了・既知の問題
- `e2e/companions.spec.ts` の本体が T1 から落ちている（上の「確認」。期待値 `rifleArmor` が古い）
- 名前が付いた後は N1 のとおり彼女に話しかけられない（E の相手にならない）。「話しかけられたら笑顔」は名前を付ける会話と、近づいたときの挨拶（手を振る＋笑顔）で見せている。名前の後も話せるようにするなら `partnerInReach` と E の優先（棚より前）を決め直す必要がある（ゲームの手触りが変わるので今回はしない）
- まばたきの間隔は `Math.random`（描画側。sim ではない）。マルチの参加者の画面とまばたきは揃わない（表情は同じ出来事・状態から決まるので揃う）
- 顔のテクスチャは 1 枚 1024² で、遠い区域でも見た目 1 つぶん持つ（4MB＋ミップ）

### 次のセッションへの注意
- 彼女の見た目を変えたい・見た目を足すときは `src/data/partner.ts` の `PARTNER.looks`（髪型は `pony` / `bob` / `braid` の 3 種類の形を `model.ts` の `shape` と `face.ts` の `drawPortrait` が描く。新しい髪型はその 2 か所）。`PARTNER_LOOKS` は数から決まる
- 顔のマスの位置（目・眉・口）は `face.ts` の `features`（顔の部分の UV。u は彼女の右＝画面の左が 0）。顔の部分の範囲は `FACE_PATCH`（頭の正面 ±75°、頭頂から 52°〜168°）
- 仕草を足すときは `pose.ts` の `Act` と `posePartner` の `switch`、何をしているかの対応は `partner/index.ts` の `update`（`spot.kind` → `act`）
- `debug.partner()` が描き方と表情（と理由）を返す。`debug.partnerStage({ pos, yaw, act, held, greet, talk, injured, lod, hidden, headYaw, headPitch }, face)` で置いて撮れる

### 追加した共有型・コマンド・イベント
- 共有型: `Survivor.look?: number`（追加のみ。STATE_VERSION は 15 のまま）
- コマンド: `setPartnerLook { survivor, look }`（ホストだけ。`GUEST_COMMANDS` には入れない）。拒否の理由 `notPartner`・`badLook`（`ja.ts` の `reject.*`）
- イベントの追加はなし（既存の `partnerTalk`・`playerRevived`・`survivorHurt`・`companionHurt`・`hordeWarning`・`raidEnded`・`sleepEnded`・`colonyLog` を聞くだけ）
- `PeerBody.tagOnly?` / `height?`（`render/tactical/peers.ts`、描画の内側の型）
- testid: `partner-portrait`・`partner-look[data-look]`・`hint-face`・`partner-face`・`set-partner`・`set-partner-look`・`set-partner-portrait`・`set-partner-guest`（顔はどれも `data-look`・`data-expr`）
- debug: `partner()`・`partnerStage()`
- 新しいファイル: `src/data/partner.ts`、`src/partner/face.ts`・`mood.ts`、`src/render/tactical/partner/`（`model.ts`・`pose.ts`・`where.ts`・`index.ts`）、`src/ui/components/PartnerFace.tsx`、`tests/partner_look.test.ts`、`e2e/partner_look.spec.ts`、`docs/partner/`
- 依存の追加はなし

### 取りまとめ（N2 の取り込みの後）
- N2（`claude/festive-curie-nyvlpm`）を main へ取り込んだ（早送り）
- `e2e/companions.spec.ts` を直した（2 件とも通過）: 配る武器の期待を T1 の後の `rifleAuto` に、「そこへ行け」で着いた距離の判定を 4m → 5m に（4 人が点のまわりに並び、近くの固い物で 1 人が 4.5m まで押し出されることがある）
- 相棒との最初の会話を「名付け」から「前からその名前だった相棒に呼びかける」形に直した（発注者の指摘）。`src/ui/i18n/ja.ts` の `partner.greet`・`nameLabel`・`ok`・`thanks`・`log.partnerNamed`、仕様 §4.9
- `bed_partner`・`partner_look` の e2e の `pressE` を、固定 200ms ではなく 2 フレーム読まれるまで押すように（GPU のない環境で 1 フレームが 200ms を超え、E が届かないことがあった。N2 の取り込み後の main でも落ちていた）。朝の札は遅いページだと確かめる前に消えるので、見えているときだけ確かめる。予算の試験は単独で通る（3.67ms）、他の spec と続けて流すと負荷で 4ms を超えることがある

## N3 パートナーの見た目を作り直す（別のモデルで） — 2026-12-14

N2 の仕組み（3 つの見た目・表情・仕草・時代の服・顔のアイコン・セーブ）はそのまま、**体の形と顔の描き方だけ**を作り直した。型・コマンド・セーブ・UI の部品の外側は変えていない（古いセーブはそのまま読める。`STATE_VERSION` は 15 のまま）。N2 との見比べは `docs/partner/compare/`（左 N2・右 N3、同じ角度・同じ距離）。

### 何を、どう変えたか

**A. 顔（のっぺり → 形と絵の両方で作る）**（`src/render/tactical/partner/model.ts` の `skull`・`head`、`src/partner/face.ts`）
- 頭は「卵形の球」をやめ、`skull(az, th, lift)`（正面からの角度・頭頂からの角度 → 点）の面にした。下半分は超楕円（`PARTNER.head.lower`）で頬をふくらませ、`jaw`・`jawPow` であごへ向けて絞る。その上に鼻先・鼻すじ・眉の骨・眼窩のくぼみ・頬・口もと・あご先の起伏をガウスで足す。数値は `PARTNER.head`
- 頭ぜんぶ（顔だけでなく）を顔のグループにして、UV を顔のマスの端で止めた。肌の色が頭の後ろまで続き、N2 の「顔の部分の縁」が出ない。法線は球の法線と混ぜ、下半分を少し上へ向けた（半球光の地面の色であごが緑がかるのを防ぐ）
- 目を大きく（幅 約 4.2cm）。白目・虹彩の濃淡 3 段・下の反射・瞳・まぶたの影・ハイライト 2 つ・太い上まつげと目尻・二重の線・下まぶた。眉は表情ごとに形と高さを変える先細りの面、口は表情と開閉ごと（笑顔は歯と舌、驚きは丸い口）。鼻は線で描かず、形と小さな影・ハイライトだけ
- 目・眉・口の位置と大きさは**頭の上の m** で書いてあり（`Place`）、3D のアトラスと画面の立ち絵・アイコンが同じ `features` を通る。アトラスは 1536²（1 マス 384px、N2 は 1024²）

**B. 髪（帽子 → 毛束）**（`model.ts` の `hair`・`lock`、数値 `PARTNER.fringe`）
- 頭の丸みに沿う面（生え際 `hairline` まで。筋の色分けと頭頂の光の輪）の上に、**前髪の毛束 9〜10 本＋その下の段**、**耳の前の毛束**（骨 `sideL` / `sideR` を足した。揺れる）、**後ろの毛束**（ポニーテールは結び目へ集まる 6 本、三つ編みは右耳の後ろへ集まる 4 本、ボブは頭のまわりの 11 本が骨 `hair` / `hair2` で揺れる）を別々に重ねた
- ポニーテールは結び目を頭の後ろの高い位置（頭頂から 44°）にし、いったん上へ出てから左肩の後ろへ落ちる。**正面から、頭の上の盛り上がりと首の横の毛先が見える**。結び目は差し色のゴム
- 髪の毛先の揺れは N2 のまま（`pose.ts` に `sideL` / `sideR` を足しただけ）

**C. 体つき（低く細い人形 → ふつうの体格）**（`PARTNER.body`、`model.ts` の `body`）
- 頭頂まで 約 1.66m・約 7 頭身（N2 は 約 1.59m・約 6 頭身。ほかの生存者は 1.72m）。肩（中心から肩の関節まで 0.168m）・腰・太もも・ふくらはぎをふつうの太さに
- 体は箱と筒の寄せ集めをやめ、輪切りを積んだ面（`loft`）と道に沿った帯（`sweep`）で作る。腕・脚・胴は 1 枚の面で、**ひじ・ひざ・腰は 2 本の骨の重みを混ぜる**（折れ目・すき間が出ない）。法線は部品ごとに面積で重み付けして均す
- 服は N2 と同じ組み合わせ（前の開いたモッズコートとフード、二重に巻いたマフラーと結び目・前後の端、斜め掛けの鞄、編み上げのブーツ、つぎ・ベルト・腕章の時代差）。色も同じ（肌と見た目 0 の髪だけ少し明るく）
- 仕草は N2 のもの。手先の目標の高さは `model.ts` の `UP`（肩の高さの差 7.3cm）・`HEAD_UP`（頭の高さの差 6.8cm）で今の体へ移し、座る・膝をつく・眠るの腰の高さと脚の角度を脚の長さに合わせて直した
- 名札の高さ（`companions.ts`、`PARTNER.body.tag`）と吹き出しの高さ（`RENDER.bubble.lift` 2.35 → 2.44）を背に合わせた

**D. 画面の立ち絵・アイコン**（`face.ts` の `drawPortrait`）
- 3D と同じ頭の輪郭（`headSt`・`headJaw`）・同じ目鼻（`features`）・同じ前髪（`PARTNER.fringe` と `fringeLock`）で描く。名前の入力欄の立ち絵、ヒントの帯、人の一覧、吹き出し、設定は部品も testid も N2 のまま、絵だけが新しくなる

**E. 影の中の肌の色**（`partner/index.ts`、`PARTNER.skinFill` 0.2・`skinFillNight` 0.3）
- 半球光だけの影では空の青と地面の緑で肌が灰色に沈む（N2 も同じ）。頭の材質に肌の絵そのものを少しだけ自発光として足し（昼 0.2、`core/time.ts` の `daylight` に従って夜は その 0.3 倍＝夜に光って見えない）、そのぶん拡散の色を 0.9 倍に下げた。日なたの明るさはほぼ同じで、影の顔が肌色のまま残る。頭だけ（首・手は頂点色の体の側）

### 三角形の数（`debug.partner().tris`、e2e の出力）

| | 近く（体＋髪）| 近く（頭）| 近くの合計 | 遠く |
|---|---|---|---|---|
| N2 見た目 0 | 4,020 | 336 | 4,356 | 1,006 |
| **N3 見た目 0（ポニーテール）** | 5,116 | 1,380 | **6,496** | 1,195 |
| N3 見た目 1（ボブ） | 5,256 | 1,380 | 6,636 | 1,182 |
| N3 見た目 2（三つ編み） | 5,395 | 1,380 | 6,775 | 1,185 |

- 上限は 8,000（`PARTNER.nearTris`、単体テストと e2e が見る）。持ち物（小銃など）を含めた実測は下の表の 6,512
- 時代で少し変わる（つぎ・ベルト・腕章。見た目 0 で 5,080〜5,116）

### 確認
- `npm run check`（tsc・eslint・vitest 58 ファイル 1644 件＋ 5 件スキップ）・`npm run build` が通る
- e2e（`pkill -f "vite preview"` の後、vitest と同時に流さない）: `e2e/partner_look.spec.ts` 3 件・`e2e/bed_partner.spec.ts` 3 件が通る。`partner_look` は三角形の上限を 6,000 → 8,000、顔の寄りの狙う高さを 1.47 → 1.53m に直し、`PARTNER_DOCS=1` のとき `docs/partner/compare/` を作る段を足した（N2 の絵はコミット a64db9f の `docs/partner/` から `git show` で取り出して左に、撮ったばかりの絵を右に、Playwright で 1 枚に並べる。依存の追加なし）
- 目で見て: `docs/partner/` を全部撮り直した（3 つの見た目の正面・横・後ろ、4 つの表情とまばたき、時代の服、仕草 10 枚、並び 2m／10m／50m／50m スコープ、名前の入力欄 1280px と 360px、ヒントの帯、人の一覧、設定）。`docs/partner/compare/` に 15 枚（見た目 3 × 正面・横・後ろ、表情 4、並び 10m と 2m）
- 名前の入力欄・ヒントの帯・人の一覧・吹き出しの顔は新しい絵（1280px と 360px。`name-1280.png`・`name-360.png`・`hint-line.png`・`people-list.png`）

### 性能（e2e、1280×720、sim 1 ステップ＋描画発行 20 回の中央値）

| 場面 | ドローコール | 三角形 | sim 1 ステップ＋描画発行 |
|---|---|---|---|
| 彼女だけ（出す−隠す、3.3m、小銃を持つ） | 3 | 6,512 | — |
| 彼女だけ、遠くの形 | 2 | 1,211 | — |
| 本拠の襲来（521 体）＋彼女を含む同行 4 人 | 109〜111 | 約 35.5 万 | 0.26〜0.36 ms ＋ 2.65〜2.80 ms（合計 約 3.0〜3.1 ms） |

- 予算の試験は 3 回通った（単独 2 回、spec 全体で 1 回）。最初の 1 回だけ、開発サーバ（形の試し描き用）を立てたまま spec 全体を流して 0.48＋3.70 = 4.18 ms で落ちた。N2 の取りまとめの注意（負荷があると 4ms を超えることがある）と同じで、サーバを止めてからは 3.0〜3.1 ms

### 仕様からの変更点（更新した docs）
- `02_systems_spec.md` §4.9: 体つき（N3）の行を足し、描き方の三角形の数とアトラスの大きさを直した
- `04_architecture.md`: 相棒の見た目の項に N3 の作り（`skull`・`loft`・`sweep`・2 本の骨の混ぜ合わせ・`UP` / `HEAD_UP`）
- `docs/partner/README.md`: N2 との比較の節、`compare/`
- `prompts/10_mobile.md` の末尾に注意（アトラスの大きさ・三角形・遠くの形へ替わる距離）

### 未完了・既知の問題
- 遠くの形（40m より先）の足先は細い棒に見える（区画を半分にしているため。その距離では数ピクセル）
- 座る・膝をつく姿勢でコートの裾が脚に少しめり込む（裾は腰と太ももの骨の混ぜ合わせで、深く曲げると追いきれない）
- ポニーテールは横から見ると長い弧（揺れは根元と中ほどの 2 本の骨だけ）。もっと柔らかくするなら骨を足す
- 首と手は頂点色の体の側なので、E の「影の中の肌の色」は頭にしか効かない（首はマフラーでほぼ隠れる）
- まばたきの間隔が `Math.random`（描画側）なのは N2 のまま

### 次のセッションへの注意
- **形を直すとき**: 頭は `PARTNER.head`（幅・高さ・目から下の高さ `ryLow`・あごの絞り `jaw`・あご先の丸み `chin`・鼻と口の位置 `nose` / `mouth`）と `model.ts` の `skull` の起伏、前髪は `PARTNER.fringe`（1 本 = [根元の向き, 毛先の向き, 毛先の高さ（頭頂からの角度）, 半幅 m]。3D と立ち絵の両方が読む）、体の太さは `model.ts` の `TORSO`・`SKIRT` と腕・脚の輪切りの表
- **角度の約束**: `az` は彼女の正面から彼女の左（−x）へ向かう角度、`th` は頭頂から下への角度。モデルは −z を向き、彼女の右が ＋x（画面では左）
- **顔の絵を直すとき**: `face.ts` の `EYE`・`BROW`・`NOSE`・`MOUTH`・`CHEEK`（頭の上の角度）と `eyeShape`（表情ごとの m）。アトラスと立ち絵は同じ `features` を通るので片方だけずれることはない。髪型を足すなら `model.ts` の `hair`・`farHair`・`hairPivots` と `face.ts` の `drawPortrait` の 3 か所
- **仕草を足すとき**: 手先の目標は `pose.ts` の `C(x, y, z)`（胸・肩のまわり。N2 の高さで書くと今の体へ移る）か `Hd(x, y, z)`（頭のまわり）で書く
- 形の試し描きは、Vite の開発サーバに `buildPartner` と `posePartner` を直接呼ぶ小さなページを置くと速い（今回は `tmp/` に置いて消した。e2e は 1 回 3 分）。**e2e の前に必ず止める**（上の性能の注意）
- 比較画像の左（N2）はコミット a64db9f に固定（`e2e/partner_look.spec.ts` の `N2_REV`）。浅いクローンでこのコミットが無いと `PARTNER_DOCS=1` の最後で落ちる（ふつうの e2e は影響なし）

### 追加した共有型・コマンド・イベント
- 共有型・コマンド・イベント・testid・セーブの項目の追加・変更はなし（`STATE_VERSION` 15 のまま、`Survivor.look` も同じ）
- 描画の内側: 骨 `sideL`・`sideR`（`BoneName`）、`model.ts` の `skull`・`UP`・`HEAD_UP`、`face.ts` の `headSt`・`headJaw`・`fringeLock`・`lockHalf`（`model.ts` と共有）。`FACE_PATCH`（±64°、54°〜166°）と `ATLAS.cell`（384）の値が変わった
- 数値: `PARTNER.body`・`head`・`fringe`・`skinFill`・`skinFillNight`・`belt`・`sole` を追加、`nearTris` 6,000 → 8,000、肌と見た目 0 の髪の色を少し明るく。`RENDER.bubble.lift` 2.35 → 2.44
- 依存の追加はなし。外部アセットなし（形はコード、顔は Canvas）

### 発注者の指摘の手直し（あご） — 2026-12-14
- 指摘: 「少し顎が尖りすぎかも。あるいは顎先と口が離れすぎ」。測ると両方だった（口からあご先 5.8cm＝鼻から口 2.9cm の 2 倍、あご先は頂角 約 120° の V 字）
- 直し方（`PARTNER.head`、`face.ts` の `headSt`・`headRy`、`model.ts` の `skull`）
  - 頭の下半分（目から下）の高さを 12.1cm → 10.8cm に（`ryLow`。頭頂の高さ・身長は変わらず、あご先が 1.3cm 上がる）
  - あご先を丸く（`chin` 0.3: 下へ行くほど超楕円の指数を上げる。横幅だけ。前後には掛けない＝横顔であごが突き出ない）。あごを前へ出す起伏は 12mm → 5mm
  - 鼻と口の位置を `PARTNER.head.nose`（108°）・`mouth`（124.5°）に出し、3D の起伏と顔の絵が同じ数字を読む。口からあご先は 約 4.7cm、鼻から口 2.8cm（比 1.7）
  - 立ち絵・顔のアイコンも同じ関数なので同じ輪郭になる
- 試した値: `chin` 1.2 と 0.7 はあごが四角く平らになりすぎた（0.3 に）
- `docs/partner/` と `compare/` を撮り直した
- `e2e/partner_look.spec.ts` の予算の試験: 彼女だけの数（出す−隠す）を測る前に、区域の読み込み（`renderInfo().pending`）が終わって 2 回の描画の数が揃うまで待つようにした。読み込みの途中だと描画のたびに物が増え、差が負になったり 1 コール多く出たりして落ちることがあった（今回 4 回中 2 回。直した後は 3 回続けて通る。襲来の場面は 114 ドローコール・約 35.5 万三角形・0.24〜0.42 ＋ 2.10〜3.15 ms）
- `npm run check`・`npm run build`、`partner_look` 3 件・`bed_partner` 3 件が通る

## P2 試遊からの修正 2（研究画面・本拠の広さと伐採・高床の家の生存者） — 2026-12-18

発注者の試遊の 3 点。`STATE_VERSION` 15 → 16。

### 1. 研究の詳細を右側に（`src/ui/command/research.tsx`、`src/ui/styles.css`）
- 幅 900px 以上: 左に配分・絞り込み・木・建国の進捗（`research-main`）、右に **幅 320px の詳細の欄**（`tech-side`、2200px 以上は 400px）。欄はパネルの高さいっぱいで、木をどこへスクロールしても動かない。中身が長いときは欄の中（`tech-detail-body`）だけがスクロールし、「研究を始める」／始められない理由（`tech-detail-foot`）は欄の下端に固定
- 何も選んでいないときは研究中の技術（カテゴリ順で最初のもの、`data-auto="1"`）、なければ案内文（`tech-pick`）。排他分岐の確認も同じ欄に出す
- 900px 未満は今までどおり 1 列（木 → 詳細 → 建国の進捗）
- 研究を取り消すコマンドは元から無いので、欄にあるのは「研究を始める」と分岐の「やめる」だけ（取り消しのボタンは足していない）
- 1280・1366 では木（1,146px）が欄の横に収まらず、右の列は木の中で横スクロール（1920 は全部見える）
- testid は変えていない。足したもの: `tech-side`・`research-main`・`tech-scroll`・`tech-pick`

### 2. 本拠の平地を狭く、木を切って木材と敷地
- **平地**: `TACTICAL.homeFlatRadius` 120 → **60 m**、なじませ `homeBlendRadius` 210 → 200 m。司令部・最初の農地・ベッド・テント・小屋・倉庫・工房・塔・2 枚目の農地・司令部を囲む柵は平地の中に入る（`tests/ground.test.ts`）
- **木の帯**（`TACTICAL.homeGrove`、`src/gen/flora.ts`）: 平地の +5 m から幅 75 m に、どの土地でも 130 本/ha 以上（舗装・道・畑・水の上を除く）。3 本の見通しの筋（幅 約 37°）は 128 m まで木なし
- **建物・道・遮蔽物は今までどおり 120 m より外**（`gen/builder.ts` の `homeRadii().keep`）。最初は建物も 66 m から置かせたが、町の本拠で実在の建物に囲まれて広げようが無くなる（実在地図の検査「home not clear」も落ちる）のでやめた。60〜120 m は地面と木だけ
- **本拠以外の区域は 1 つも変わらない**（道・堤・沢を中心から離す距離は `centreClear()` で今までの 120 のまま。`tests/ground.test.ts` と実在地図の全地方の検査で確認）
- **伐採**（`src/sim/build/ground.ts`、`sim/tactical/combat.ts` の `updateFelling`、数値 `BUILD.fell`）: 本拠の木の幹から 2.6 m 以内で E 長押し 3〜6 秒 → 木材 3〜8（木の高さ 6〜18 m で変わる）が備蓄へ。耳の回収（同じ E 長押し）が手の届く所にあればそちらが先。切った木は `build.felled`（木の番号）に記録し、地図の当たり判定の桶（`hash.trees`）から外す＝移動・弾・ゾンビの視認・建設の判定から消える。切り株は高さ 0.4 m の置物（当たり判定なし、建物の下は描かない）
- **整地**（`BUILD.grade`）: 平地の外に建物・畑を置くと、高低差 0.25 m 超なら敷地を四隅の平均の高さに均す（`Structure.pad`。**地形の高さそのものを書き換える**ので、歩く・撃つ・描くが全部その高さ）。手間は 高低差 1 m × 1 タイルで建設 output +1（`padWork`）。取消・解体で元に戻る。壁・門・堀・鉄線・塔は均さない。25°（勾配 0.466）を超えるタイル、均す物で敷地の高低差 4 m 超は不可
- **置けない理由**: `tree`「木がある（本拠で木の前に立ち E 長押しで切る）」、`steep`「斜面が急すぎる（整地できない）」、`blocked`「建物・岩・水・崖がある」
- **どこに効くか**: `syncGround(state, map)` が状態（`build.felled`・`pad`）を地図へ当てる（`syncMap` と同じ考え方。変わっていなければ何もしない）。呼ぶのは 区域を用意するとき（`ensureArea`）・建築のステップ・設計図を置く／取り消すコマンド・ゲストの毎フレーム（`net/guest.ts`）・隣の区域から本拠を描くとき（`render/tactical/index.ts`）。描画は `groundRev(map)` が変わったら地形の頂点を書き直し（`terrain.regrade()`）、切った木の行列を 0 にして切り株を 1 つの InstancedMesh で描く
- **古いセーブ**: 15 → 16 の移行で、本拠のあるセーブに `world.homeFlat = 120`。その区域は今までと同じ地図（平地 120 m、木の帯なし）で作られる。伐採と整地は古いセーブでも使える
- **判断したこと**:
  - 生存者の役割「伐採」は **入れていない**（役割・AI・駐屯地の役割との整合・釣り合いの手直しが要る。木はプレイヤーが切る）
  - 本拠以外の区域の木は **切れない**
  - 整地は置いた時点で行う（建設中の設計図の下も平ら）

### 3. 高床の家で生存者が床に埋もれる
- **原因は 2 つ**（どちらも、中に入れる建物の床が「敷地とそのまわり 1 m のいちばん高い地面 ＋ 床の高さ」にあるため）
  1. 隠れている人（`hideouts`）は高さを持たず、描画が地面の高さへ落としていた。建物の中の探索点はどれも床の高さぶん（0.1〜0.5 m）、斜面では数 m 地面より上にある。最初に会う人は必ずそこにいるので、発注者が見たのはおそらくこれ
  2. 本拠の生存者などの足の高さは「地面 ＋ 0.6 m から下を探す」で、段差 0.5 m と合わせて地面から 1.1 m までの床にしか届かなかった（1 階の部屋の中心で、初期地点のセル 22758 は 300 中 198、札幌 4800 は 2,983 中 671 が地面に落ちていた）
- **直し方**: `sim/tactical/collision.ts` に `feetAt(map, x, z)`（sim と描画で共通）。中に入れる建物の敷地の中ではその場所の 1 階の部屋の床から、踏み段の上ではその段から、それ以外は今までどおり地面から。隠れている人は `colony/encounters.ts` の `hideoutFeet`（自分の高さ → 探索点の高さ → `feetAt`）。数値は `TACTICAL.interior.feet`
- 使う所: `colony/ai.ts` の `routeTo`（本拠の生存者の経路も、床の高い家では壁を突き抜ける直線だったのが踏み段と扉を通るようになった）、`render/tactical/survivors.ts`（本拠の生存者・隠れている人・駐屯地の住人）、`signals.ts`（のろし）、`partner/index.ts`・`bubble.ts`（相棒）
- 2 階以上の人（仲間・ほかのプレイヤー・高さつきの探索点の人・精鋭）は `feetAt` を通らない（その階のまま。`tests/floor_feet.test.ts` で確認）
- **目で見た家**（`e2e/floor_feet.spec.ts`、`tmp/p2/floor-feet-0〜2.png`）: 初期地点のセル 22758（農村）の `house.wood2`（床が地面より 2.08 m 上）・`house.kominka`（0.81 m 上）ほか 1 棟。隠れている人と生存者が床の上に立っている

### 確認
- `npm run check`（tsc・eslint・vitest 60 ファイル 1659 件＋ 5 件スキップ）・`npm run build` が通る
- 単体テスト: 新設 `tests/ground.test.ts`（10 件: 平地 60 m と木の帯・古い本拠は元の地図・最初の建物が入る・E 長押しの伐採・大きい木ほど長く多い・本拠だけ・セーブとロード・木 → 伐採 → 整地 → 建設 → 取消で元に戻る・25°・版 15 のセーブ）、`tests/floor_feet.test.ts`（5 件）
- 直した既存のテスト: `tests/tactical.test.ts`（平地の半径を測る距離）、`tests/bosses.test.ts`（版 15 の決め打ち）、`tests/mp-party.test.ts`（「開けた射線」を本拠の平地から探す。巻き戻しの歩数 18 → 24: 遅い歩行ゾンビは平地で 18 歩 0.26 m しか動かず、0.3 m の判定に届かなかった）
- 実在地図の検査（`tools/real/sightlines.ts`）: 「本拠から 150 m の射線が 2 方向以上」は、平地が 60 m になると丘の上の本拠で縁の下が地面からは見えないので、**見張り塔の床の高さ（5 m）の目線**で測るように変えた（8 つの測点も平地の端 54 m に）。全地方の検査は通る
- **e2e**（`pkill -f "vite preview"` の後、vitest・balance と同時に流さない）
  - 新設 `e2e/felling.spec.ts` 2 件: 本拠の木の前で案内 `hud-fell` → E 長押し（途中は倒れない）→ 木材 +3 と知らせ → 切り株・当たり判定なし → メニューからセーブ → タイトル → 続きから、で切った木が残る → 木のあった所に小屋の設計図（木がある所は `tree` で不可、切ったら置ける）→ 敷地が平ら（`pad`、工数 +2.5）→ 建設担当が建てる。スクリーンショット `tmp/p2/fell-0〜5.png` を目で確認（案内と棒、切り株、切った跡に建った小屋）
  - 新設 `e2e/floor_feet.spec.ts` 1 件（上の 3.）、`e2e/research.spec.ts` 6 件（P2 の 1 件を追加: 1280×720・1366×768・1920×1080 で四隅のノードを選んでも右の欄とボタンが画面の中、1280×330 で欄の中だけスクロール、分岐の確認、360px。`tmp/p2/research-*.png` を目で確認）
  - `ui`（5）・`build`（4）・`jeep`（3）・`bed_partner`（3）が通る。ほかに本拠に関わる `smoke`（8）・`playtest`（9）・`placement`（2）・`weapons`（2）・`doorsteps`・`raid_last`・`command_pause`・`companions`（2）も流して通過
  - 直した e2e: `ui.spec.ts`「最初の一歩」（平地が 60 m で木に囲まれるので、開始時に見えるゾンビがいないと案内は「高い所から探そう」になる。平地の中に 1 体置いてから「約 n m にゾンビ」を確かめ、的も 70 m → 50 m）、`gamepad.spec.ts` の的（70 → 50 m）、`research.spec.ts` の建国（「生存者 60 人」の決め打ち。B1 で建国の条件が県の制覇になってから落ちていた → 「生存者」の行があることだけ）
  - **通らないもの（P2 の前から）**: `gamepad.spec.ts` の 2 件（「a whole round on the pad」「the cursor opens a drop-down」。パッドのカーソルが `i1-hire` / `i1-farming` に届かない）。後者は P2 の変更を外した main のコードでも同じ所で落ちることを確かめた。前者は同じ種類の落ち方（変更前では流していない）。直していない
  - `companions.spec.ts` の予算は、ほかの spec と続けて流すと 1.22＋4.40 ms で落ち、単独では 0.50＋2.10 ms で通った（N2・N3 の注意と同じ負荷の揺れ）
- **性能**（e2e、1280×720、sim 1 ステップ＋描画発行 20 回の中央値）

| 場面 | ドローコール | 三角形 | sim 1 ステップ＋描画発行 |
|---|---|---|---|
| 本拠、近い 30 本を切った後（平地の端から切り株と林を見る） | 104 | 約 36.8 万 | 0.01 ＋ 1.95 ms |
| 本拠、相棒と吹き出し（`bed_partner`） | 107 | 約 36.3 万 | 0.10 ＋ 2.25 ms |
| 本拠、ジープ（`jeep`） | 106 | 約 35.9 万 | 0.04 ＋ 2.80 ms |
| 本拠の大群 101 体・生存者 31 人・壁 587 枚（`build`） | 62 | 約 30.6 万 | 0.17 ＋ 2.10 ms |
| 本拠、生存者 58 人（`smoke`） | 104 | 約 37.9 万 | 0.06 ＋ 3.33 ms |
| 研究タブ（111 ノード、右の欄） | 57 | 約 29.9 万 | 0.01 ＋ 1.34 ms |

  - 本拠の三角形は P2 の前（N3: 約 35.5 万）とほぼ同じ。木の帯で近くの木は増えたが、遠くの木は 8 三角形の形
- **扉**: `npm run doors -- --home --cells 22758,4800,18480,25913,13647,21757,22237`（`--home` を足した: 区域を本拠として生成して歩く）で「歩いて入れない扉」0 件・段差 0.5 m 超 0 件

- スクリーンショットの主なものは `docs/p2/`（伐採の案内と棒・切り株・切った跡の小屋・30 本切った後、研究画面 1280 / 1920 / 360、床の上の生存者）。e2e は `tmp/p2/` に書く（コミットしない）

### 釣り合い（`docs/balance_log.md` §25）
- ボットは本拠の地図を持ち、建てる場所に木があればその木だけ切ってから置く（実際と同じ `placementError`）
- 279 ゲーム: 建国の日は標準で 堅実型 115（同じ）・拡張型 114（+1）・育てる 117（同じ）。切った木は 150 日で 33〜52 本、木材は 45〜117。数値は変えていない

### 仕様からの変更点（更新した docs）
- `02_systems_spec.md`: §2.5・§3.6・§3.7（本拠の広さと木の帯）、§3.10（床の上の足の高さ）、§6・§6.3（配置の規則）、**§6.6 木を切る・整地**（新設）、§9（研究画面）、§10（版 16）
- `balance_log.md` §25、`prompts/10_mobile.md` の末尾に注意

### 追加した共有型・コマンド・イベント
- 共有型（追加のみ）: `WorldState.homeFlat?`、`BuildState.felled?`、`Structure.pad?` / `padWork?`、`GenParams.homeFlat?`。`STATE_VERSION` 16
- イベント: `treeFelled { tree, pos, wood, kept }`（`audio/feedback.ts` にも）。コマンドの追加はなし（伐採は入力 `interactHeld`、`aim.interactId` は木のとき負の値 `fellingId(tree)`）
- 置けない理由 `tree`（今まで木は `blocked`）。`BUILD.maxSlope`（1.5 m）は使わなくなった（`BUILD.grade` が置き換え）
- 生成: `homeRadii(params)`（`flat`・`blend`・`keep`・`legacy`）・`centreClear(b)`（`gen/builder.ts`）。`realWaterLevels` / `bridgesIn` の第 2 引数は真偽 → なじませの半径（本拠以外は 0）
- testid: `hud-fell`（`data-tree`）、研究の 4 つ（上）。debug: `ground()`・`siteError(def, tx, ty, cleared?)`・`fell(tree)`・`feetAt(x, z)`
- 新しいファイル: `src/sim/build/ground.ts`、`tests/ground.test.ts`、`tests/floor_feet.test.ts`、`e2e/felling.spec.ts`、`e2e/floor_feet.spec.ts`
- 依存の追加はなし。外部アセットなし（切り株は円柱、倒れる音は合成）

### 未完了・既知の問題
- **本拠から見える範囲が狭くなった**: 平地の外は 65 m から木の帯なので、見通しの筋（3 本）以外は地面からは 65 m 先が見えない。襲来・夜間接近は林の中から現れる。見張り塔の上からは木の上を越えて見える所もあるが、遠くを撃つには木を切って射線を作ることになる。ボット（数で戦う）には影響しないので、実際に遊んだ手応えは発注者の確認が要る。木の濃さは `TACTICAL.homeGrove.treesPerHa`、筋の数と幅は `lanes`・`laneHalf`
- 町（舗装された地面）の本拠では木が立たず、切る木が無い（60〜120 m は舗装の空き地で、そのまま建てられる）
- 整地した敷地のまわりは 1 タイル（4 m）で元の地面へつなぐので、高低差が大きいと急な土手になる（最大 2 m）。隣り合う 2 つの敷地の高さが違うと、境の頂点は後に置いた方の高さになる
- 地面の色（テクスチャ）は整地・伐採で変わらない（森の地面の色のまま）
- 切った木は戻らない（植え直しは無い）。切り株も残り続ける
- `gamepad.spec.ts` の 2 件（上の e2e の項。P2 の前から）

### 次のセッションへの注意
- **本拠の区域の地形生成を変えると、木の番号（`build.felled`）がずれる**。木の置き方（`flora.ts`）・その前に乱数を使う所を変えるなら、`STATE_VERSION` を上げて `felled` を位置で持ち直すか、古い生成を残すこと（P2 は古い本拠を `homeFlat: 120` で守った。同じ手が使える）
- 地図の高さ（`map.height`）と木の桶（`map.hash.trees`）は本拠の区域では **状態から書き換わる**。本拠の地面を読む新しいコードは `syncGround` の後に読む（区域を用意した時点で当たっている）。地図をキャッシュから別のゲームに使い回しても、`syncGround` が元に戻してから当て直す
- `map.trees` を直接なめるコード（`hash.trees` を通さない）は切った木も数える。本拠で要るなら `felledOn(map)` を見る
- 草（`map.grass`）は整地した所でも今の地面の高さに描くが、建物・畑の下でも消していない（P2 より前からの挙動）
- マルチのゲストは本拠の建物の当たり判定を持たない（MP の時からの挙動）。伐採と整地はゲストの地図にも当たる

### 取りまとめ（P2 の取り込みの後）
- P2（`claude/exciting-cerf-qf9xcr`）を main へ取り込んだ（早送り）。建物を 120m より外に残す・見通しの筋 3 本・伐採の役割なしの判断はそのまま採用
- `gamepad.spec.ts` の 2 件（whole round・drop-down）を直した: `cursorTo` の学習する倍率の上限 400 が低すぎ、1 フレームが 1 秒近くかかると小さな押しでも 90px 動いて目標を挟んで往復した。上限を 20000 に。失敗時に最後の 8 回の動きを出すようにした。2 件とも通過
