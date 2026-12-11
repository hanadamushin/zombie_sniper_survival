# 相棒の見た目（N2）のスクリーンショット

すべてゲームの中で撮ったもの（外部の画像・モデルは使っていない。形はコードで作ったジオメトリ、顔は実行時に Canvas で描いたテクスチャ）。撮り直しは

```bash
PARTNER_DOCS=1 npx playwright test e2e/partner_look.spec.ts --trace off
```

（指定なしで流すと `test-results/partner/` に出る）。開発環境には GPU がなく、Chromium のソフトウェア描画で撮っている。

## 3 つの見た目（全身、生存期の服）

| 見た目 | 正面 | 横 | 後ろ |
|---|---|---|---|
| 0 ポニーテール・赤いマフラー（最初の見た目） | [look0-front.png](look0-front.png) | [look0-side.png](look0-side.png) | [look0-back.png](look0-back.png) |
| 1 ボブ・からし色のマフラー | [look1-front.png](look1-front.png) | [look1-side.png](look1-side.png) | [look1-back.png](look1-back.png) |
| 2 三つ編み・青緑のマフラー | [look2-front.png](look2-front.png) | [look2-side.png](look2-side.png) | [look2-back.png](look2-back.png) |

## 顔の寄り（表情 4 つとまばたき）

- [face-normal.png](face-normal.png) ふつう
- [face-smile.png](face-smile.png) 笑顔（話しかけられた・名前が付いた・プレイヤーが戻った・近づくと手を振る）
- [face-worry.png](face-worry.png) 心配（負傷・襲来・大群の予告・そばのプレイヤーが重傷・ボス）
- [face-surprise.png](face-surprise.png) 驚き（口を開けたところ。プレイヤーが倒れて戻った直後・大群の予告・傷を負った瞬間）
- [face-blink.png](face-blink.png) まばたき（眠っているときも目を閉じる）

## 時代で変わる服（同じ人）

- 生存期: 上の全身（つぎ 3 枚のモッズコート）
- [era1.png](era1.png) 再建期（つぎ 1 枚）
- [era2.png](era2.png) 統治期（つぎなし、ベルト）
- [era3.png](era3.png) 建国期（濃い色のコート、腕章）

## 仕草

- [pose-wave.png](pose-wave.png) 近づくと振り向いて手を振る
- [pose-talk.png](pose-talk.png) / [pose-talk-2.png](pose-talk-2.png) 話しながらの手振り
- [pose-call.png](pose-call.png) 名前を待つ間、口に手を当てて呼ぶ
- [pose-aim-rifle.png](pose-aim-rifle.png) 同行中、小銃を正面へ構える（右肩に床尾、左手は先台）
- [pose-aim-pistol.png](pose-aim-pistol.png) 拳銃を両手で
- [pose-ready.png](pose-ready.png) 構えを下ろした待機
- [pose-injured.png](pose-injured.png) 負傷（脇腹を押さえる。歩くと足を引きずる）
- [pose-rest.png](pose-rest.png) 休憩（膝を抱えて座る）
- [pose-sleep.png](pose-sleep.png) 眠る（仰向け、目を閉じる）

## 本拠でほかの生存者と並んで

- [lineup-2m.png](lineup-2m.png) 2m
- [lineup-10m.png](lineup-10m.png) 10m
- [lineup-50m.png](lineup-50m.png) 50m（肉眼。40m より遠いので簡単な形で描いている）
- [lineup-50m-scope.png](lineup-50m-scope.png) 50m を小銃の 4 倍スコープで（画面の上では近いので細かい形。赤いマフラーで見分けられる）
- [budget-raid.png](budget-raid.png) 性能の計測の場面（本拠の襲来＋彼女を含む同行 4 人）

## 画面

- [name-1280.png](name-1280.png) 名前の入力欄（幅 1280px）: 立ち絵・見た目の選択・名前
- [name-360.png](name-360.png) 同じ（幅 360px。見た目を 2 に変えたところ）
- [hint-line.png](hint-line.png) ヒントの帯の顔のアイコン（彼女の台詞のとき）
- [people-list.png](people-list.png) 指揮層の人の一覧の顔のアイコン
- [settings.png](settings.png) 設定の「相棒」（いつでも見た目を変えられる）
