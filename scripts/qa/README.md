# 検査コマンドの引数と出力

[開発環境](../../README.md#開発)を用意し、リポジトリのルートで実行する。開発版の起動には `npm run dev -- --port 5188 --strictPort` を使う。

## 開発版

ブラウザ試験の既定はローカルのGoogle Chrome。開発サーバーを起動したまま、別のターミナルで `node scripts/qa/スクリプト名` に表の左から順に引数を渡す。端末は `desktop` と `touch`（タッチ相当の模擬入力）、島は青ヶ島が `aoga`、八丈島側が `hachi`。

URLを省くと環境変数 `GAME_URL`、未設定なら `http://127.0.0.1:5188/` を使う。出力は `.cache/qa/` からの相対パス。比較する場合は再実行の前に結果を別の場所へ保存する。

```sh
node scripts/qa/routes.mjs
node scripts/qa/drift.mjs
node scripts/qa/journey.mjs --board desktop
```

| スクリプト | 引数（省略時） | 判定・記録 | 出力 |
|---|---|---|---|
| [routes.mjs](./routes.mjs) | URL | 全出発地点から自動航行し、失敗なく接地・到着して記録上の水平差が1.5 m以下。標高差分は事前読込、時間はシミュレーション内の秒数 | routes.json |
| [drift.mjs](./drift.mjs) | URL | 白い点と横速度、水色の輪と目的地の左右、指標と昇降率を照合 | drift/ の画像、results.json |
| [touch.mjs](./touch.mjs) | URL | 両配置の飛行・撮影、複数指の移動、画面回転やキャンセル後の入力解除、旧設定の移行・保存、初回案内 | 標準出力 |
| [seams.mjs](./seams.mjs) | URL | 低空では直下の標高タイル、高空では基本地形を描画し、地形内部の抜けを検出 | 標準出力 |
| [scenes.mjs](./scenes.mjs) | 端末（desktop） URL | 場面ごとに先頭30フレームを除く240フレームの描画間隔・負荷を記録 | scenes-端末.json |
| [capture.mjs](./capture.mjs) | reference（既定）または sectors、任意で --touch | 固定視点または区画ごとの上空・低空を撮影 | reference/ または sectors/ の画像と端末別JSON |
| [compare.mjs](./compare.mjs) | 変更前のURL 変更後のURL、任意で場面名（全7場面）、--q 描画品質（0.53） | 変更前を2回、変更後を1回撮影し、差が「変更前どうしの最大差+2」以内か判定。超えると終了コード1 | compare/ の results.json、不合格の場面の画像 |
| [reel.mjs](./reel.mjs) | dawn、day、dusk、night から複数可（全種類） | 海岸周回と着陸を収録。接地の継続と残距離を確認 | reels/ の動画と撮影条件 |
| [journey.mjs](./journey.mjs) | --board、--window、端末名は複数可（両端末、--window ではdesktopのみ） | 通常は着陸、--window は客席からの自動旋回を確認。両端末の収録時は飛行状態を照合 | journey/ または window/ の映像と飛行記録 |

動画の生成にはFFmpegが必要。`journey.mjs --board` は静止画を保存し、FFmpegは不要。収録では物理演算を固定刻みで進めるため、動画の再生速度から端末の描画性能は求められない。`capture.mjs` の画像を比較するときは、JSONの `waitEnd`（読込待ちを終えた理由）と `terrain`（対象タイルと描画中の標高・画像）を確認する。

### 変更前後の画像比較

変更前のコードを別のフォルダーに用意し、両方の開発サーバーを起動してから比較する。

```sh
git worktree add ../aogashima-before origin/main
(cd ../aogashima-before && npm ci && npm run dev -- --port 5188 --strictPort)
# 別のターミナル、変更後のフォルダー
npm run dev -- --port 5190 --strictPort
# さらに別のターミナル
node scripts/qa/compare.mjs http://127.0.0.1:5188/ http://127.0.0.1:5190/
node scripts/qa/compare.mjs http://127.0.0.1:5188/ http://127.0.0.1:5190/ village pilot --q 1
```

場面は `ocean-wind`、`west-shore`、`village`、`cumulus-dusk`、`pilot`、`rain-pilot`、`hachi-night`。各場面で地形の読み込みを待ち、雲と雨滴の履歴を初期化して4フレーム描く。差は0〜255の段階で、許容値の2は[pixels.ts](./pixels.ts)に定義した仮の値。`-diff.png` は差を32倍に強調した画像。結果は実行のたびに消える。

静止した場面だけを比べるため、移動中の欠落やちらつき、描画性能は別に確認する。Google Chrome以外のChromiumを使う場合は、実行ファイルを環境変数 `CHROME_PATH` で指定する。

### 開発用URL

[開発版](../../src/main.ts)では、[URL引数](../../src/inspect.ts)で飛行条件や構図を指定できる。省略した値には保存済みの設定が影響するため、初期状態が必要な場合は新しいブラウザプロファイルを使う。

- [青ヶ島沖から右の窓で開始](http://127.0.0.1:5188/?start=ocean&view=right&weather=fair&hour=11&wind=0) — `start` または `view` で飛行開始。出発地点が未指定・不明なら `orbit`。
- [上空からカルデラ付近を見る](http://127.0.0.1:5188/?from=1750,1160,2670&at=360,200,20&hour=12&elapsed=30) — `from` または `heli` で構図を固定。座標は東・標高・南の順にメートル単位でカンマ区切り。計器の表示も一度切り替わる。

| 引数 | 内容 |
|---|---|
| `start` | [出発地点](../../src/sim/flight.ts)は八丈島空港 hachi、青ヶ島沖 ocean、北岸アプローチ approach、カルデラ遊覧 orbit、青ヶ島ヘリポート aoga、八丈島沖 return |
| `view`、`mode` | [視点](../../src/player/camera.ts)を直接選択。画面操作に伴うモード変更は別途検査する。飛行開始時に manual、hover、cruise、tour、route を指定できる。接地・低速時の制限は有効 |
| `hour`、`weather`、`wind` | 0以上24未満の小数時、[天候](../../src/sim/weather.ts)、風速（m/s）。天候だけでは風速は変わらない |
| `q`、`panel` | 初期の描画品質（0〜1）、[パネル](../../src/ui/panels.ts)の指定（例は controls、options） |
| `off`、`touch` | 計器の表示切替、タッチ用の操作表示。値が0でも有効。タッチ入力の模擬には `touch.mjs` を使う |
| `from`、`at` | 視点と注視点の絶対座標。`heli` を省くと機体は非表示 |
| `heli`、`rotate` | 機体の絶対座標と回転角。角度は X,Y,Z の順に度で指定し YXZ 順に適用 |
| `cam`、`target` | `heli` を指定し `from` を省く場合の機体から視点・注視点への差（世界座標） |
| `fov`、`inside` | 縦画角（度）、室内表示と近クリップ面の切替 |
| `gear`、`rpm` | 脚の展開率、ローターの定格回転数に対する比。1は全展開、定格回転 |
| `elapsed` | 固定構図での気象の経過秒。飛行自体は早送りしない |

## 配信版とブラウザ操作

GitHub Pages と同じサブディレクトリで試すには、ビルドごとに空の配信先を作る。1つ目のターミナルでPython 3の静的サーバーを起動する。

```sh
npm run build &&
  mkdir -p .cache &&
  site=$(mktemp -d .cache/pages.XXXXXX) &&
  cp -R dist "$site/aogashima-flight-simulator" &&
  python3 -m http.server 5189 --bind 127.0.0.1 --directory "$site"
```

2つ目のターミナルから既定の配信先を検査する。公開版を調べる場合は `base` を末尾が / の公開URLに変更し、手元の `dist` と配信中の版をそろえる。

```sh
base=http://127.0.0.1:5189/aogashima-flight-simulator/
node scripts/qa/pages.mjs "$base" --files
node scripts/qa/keyboard.mjs chrome "$base"
node scripts/qa/browser.mjs chrome "$base" touch
```

エンジンは chrome、webkit、firefox。`browser.mjs` では chromium も指定できる。Chrome以外は `npx playwright-core install webkit firefox` のように使うものを指定して追加する。出力はURLごとに `.cache/qa/sites/` 以下に分かれ、保存先は実行時に表示される。

| スクリプト | 引数（省略時） | 判定・記録 | 出力 |
|---|---|---|---|
| [browser.mjs](./browser.mjs) | エンジン（chrome） URL（開発版） 端末（desktop） | 操作と設定保持、表示単位の初期値と切替。視点ごとの構図は画像を目視 | エンジン・端末別の画像と report.json |
| [keyboard.mjs](./keyboard.mjs) | エンジン（chrome） URL | キー操作とフォーカス復帰 | 標準出力 |
| [pages.mjs](./pages.mjs) | URL、任意で --files、--update | 初回・再訪と設定保持。--files は手元の dist の各ファイルを配信先とバイト単位で照合 | pages/ の画像・JSONと比較結果 |
| [layout.mjs](./layout.mjs) | URL、任意で --cutouts | はみ出し・重なり・操作領域。--cutouts で表示範囲を制限 | layout/ または cutouts/ の result.json |
| [resilience.mjs](./resilience.mjs) | URL | 通信失敗時の再試行・基本地形への切替・入力解除・描画復帰 | resilience/ の画像 |
| [mobile.mjs](./mobile.mjs) | URL | 通信・CPU制限下での旋回、窓の切替、手動復帰。右窓の島は画像を目視 | mobile/ の画像と results.json |
| [stream.mjs](./stream.mjs) | URL 端末（desktop） | 八丈島の画像の受信を遅らせ、受信時点と描画間隔を記録 | 端末別に3回分のJSON |
| [soak.mjs](./soak.mjs) | URL 端末（desktop） 出発島（hachi） | 実時間の自動航行で接地・手動復帰・表示・転送量を確認。1便約21分 | 端末・出発島別の result.json と画像 |

URL省略時は `browser.mjs` のみ開発版、ほかは上記 `base` の配信版。`pages.mjs --files` は各ファイルを最大3回試行し、配信先だけにあるファイルは検出しない。更新の検査では `initial.json` と同じ場所にある専用プロファイルを保持し、JSのファイル名が変わる版を同一URLで配信して `node scripts/qa/pages.mjs "$base" --update` を実行する。プロファイルは共有しない。

## 計測値の読み方

- `body[data-ready=true]` は両島の読み込みと配置が済み、続けて2フレーム描いた時点で付く。タイトル画面はその前に表示され、操作できる。
- 転送量は Resource Timing の resource エントリーの `transferSize` 合計。ページ本体を除く。`body[data-ready=true]` の成立後（pages はフォントの準備後）に計測し、pages・mobile・soak の起動時は20,000,000バイト以下。mobile の島の表示までと soak の全行程は累計80,000,000バイト以下。
- soak の着陸後の表示高度は機体の基準点で、青ヶ島272 m、八丈島91 m、許容する差は各1 m以内。開始時に速度と高度の表示が km/h・m であることも確認する。残距離の「0 m」は丸めた表示。位置誤差には routes の記録を使う。
- 描画間隔は録画やほかの描画試験を止めて計測する。95パーセンタイルは昇順の n 件のうち、0始まりで `floor(0.95 × (n − 1))` 番目。soak の `over50` は50.1 msを超えた回数。

## ブラウザを使わない検査

`npm run check:dist` は [dist.mjs](./dist.mjs) で配布ファイルの参照先や圧縮データ、索引を検査し、合計80,000,000バイト以下であることを確認する。`node --import tsx scripts/qa/elevations.ts aoga` は島名の省略時も青ヶ島を使う。出力は `.cache/reports/` の基本地形と近景反映後の標高。原本との比較は[出典と加工方法](../../docs/sources.md)を参照。
