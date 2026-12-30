# 検査コマンドの引数と出力

[開発サーバーと配信版の準備](../../docs/verification.md)を済ませ、リポジトリのルートから `node scripts/qa/スクリプト名` を実行する。引数は表の左から順に渡す。端末は `desktop` と `touch`、島は青ヶ島が `aoga`、八丈島側が `hachi`。タッチはブラウザ上の模擬入力。

## 開発版

URLを省くと環境変数 `GAME_URL`、未設定なら `http://127.0.0.1:5188/` を使う。出力は `.cache/qa/` からの相対パス。比較する場合は再実行の前に結果を別の場所へ保存する。

| スクリプト | 引数 | 省略時 | 出力 |
|---|---|---|---|
| routes.mjs | URL | 開発版 | routes.json |
| drift.mjs | URL | 開発版 | drift/ の画像、results.json |
| touch.mjs、seams.mjs | URL | 開発版 | 標準出力 |
| scenes.mjs | 端末 URL | desktop 開発版 | scenes-端末.json |
| capture.mjs | reference または sectors、任意で --touch | reference、PC | reference/ または sectors/に画像と端末別JSON |
| reel.mjs | dawn、day、dusk、night から複数可 | 全種類 | reels/ の動画と撮影条件。JSONの `plan` は1本分の撮影設定 |
| journey.mjs | --board、--window、端末名は複数可 | 両端末、--window ではdesktopのみ | journey/ または window/ に動画と飛行記録。--board では静止画と記録 |

seams は低い視点6地点でカメラ直下の標高タイルがシェーダーに渡ったこと、高い視点2地点で基本地形を使うことを確認する。capture の `waitEnd` は読込待ちを終えた理由で、取得の成否とは区別する。画像を比較する前に `terrain` の対象タイルと描画中の標高・画像の一覧を照合する。

## 配信版とブラウザ操作

配信版の既定URLは `http://127.0.0.1:5189/aogashima-flight-simulator/`。browser は開発版も扱い、URL省略時は開発版を使う。エンジンは chrome、webkit、firefox。browser では chromium も指定できる。出力先はURLごとに `.cache/qa/sites/` 以下に分かれ、実行時に表示される。

| スクリプト | 引数 | 省略時 | 出力 |
|---|---|---|---|
| browser.mjs | エンジン URL 端末 | chrome 開発版 desktop | エンジンと端末別の画像と report.json |
| keyboard.mjs | エンジン URL | chrome 配信版 | 標準出力 |
| pages.mjs | URL、任意で --files、--update | 配信版、初回と再訪 | pages/ の initial または update の画像・JSON、--files で比較結果 |
| layout.mjs | URL、任意で --cutouts | 配信版、通常画面 | layout/ または cutouts/ の result.json |
| resilience.mjs | URL | 配信版 | resilience/ の復帰時と機能制限時の画像 |
| mobile.mjs | URL | 配信版 | mobile/ の画像と results.json |
| stream.mjs | URL 端末 | 配信版 desktop | 端末別に3回分のJSON |
| soak.mjs | URL 端末 出発島 | 配信版 desktop hachi | 端末と出発島別に result.json と画像 |

- pages の更新検査では初回の `initial.json` と同じ場所にある専用プロファイルを再利用する。プロファイルは共有せず、報告には対象URL、版、測定条件、必要な結果だけを抜き出す。
- 転送量はページ本体を除く。pages、mobile、soak の起動時は20,000,000バイト以下、mobile の島の表示までと soak の全行程は累計80,000,000バイト以下。soak の着陸後の表示高度は機体の基準点で青ヶ島893 ft、八丈島297 ft、許容する差は各3 ft未満。
- 描画間隔の95パーセンタイルは昇順の n 件のうち、0始まりで `floor(0.95 × (n − 1))` 番目。scenes は最初の30フレームを除く。soak の `over50` は0.1 msの許容幅を設け、50.1 msを超えた間隔を数える。

## ブラウザを使わない検査

`npm run check:dist` は dist.mjs で配布ディレクトリを検査し、合計80,000,000バイト以下であることを確認する。`node --import tsx scripts/qa/elevations.ts aoga` は島名の省略時も青ヶ島を使う。出力は `.cache/reports/` の基本地形と近景反映後の標高。原本との比較は[出典と加工方法](../../docs/sources.md)を参照。
