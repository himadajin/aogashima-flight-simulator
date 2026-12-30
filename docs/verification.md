# 検証手順

[遊び方と開発環境](../README.md) · [計測結果と試験環境](./measurements.md) · [青ヶ島の地形](./aogashima.md) · [原本と加工方法](./sources.md)

## ビルドと単体テスト

Node.js 24 と npm を用意し、リポジトリのルートで実行する。通常のビルドは変換済みの地形を使う。

```sh
npm ci
npm test
npm run build
npm run check:dist
```

- `npm test` は離着陸、接触、航路、座席配置、設定の移行などを検査する。機体の剛体運動はTypeScriptで120 Hzの固定刻みで計算し、描画時に補間する。巡航保持・遊覧・自動航行も手動操縦と共通の機体・接地処理を使う。
- `npm run build` は型チェック後にViteで配布物を生成する。`check:dist` は参照先、索引とデータの対応、圧縮ファイルの展開、配布物の合計サイズ（80,000,000バイト以下）などを検査する。
- [CI](../.github/workflows/pages.yml)の対象は上の4コマンド。ブラウザ試験と原本の照合は個別に実行する。原本の再取得には数十GBの容量、uv、Python 3.12が必要。

## 開発版のブラウザ試験

ローカルのGoogle Chromeを使う。タッチ操作はブラウザ上で入力と画面サイズを模擬する。計測・録画中は他の描画試験を止める。ターミナルを2つ用意し、1つ目で開発サーバーを起動する。

```sh
npm run dev -- --port 5188 --strictPort
```

2つ目で必要な検査を実行する。結果や画像は `.cache/qa` 以下に保存される。

```sh
node scripts/qa/routes.mjs
node scripts/qa/drift.mjs
node scripts/qa/touch.mjs
node scripts/qa/seams.mjs
node scripts/qa/scenes.mjs desktop
node scripts/qa/scenes.mjs touch
```

| 検査 | 自動判定・記録する値 | 結果の読み方 |
|---|---|---|
| routes | 出発地点6種×12条件で自動航行。失敗がなく、接地して到着イベントがあり、記録上の水平差が1.5 m以下 | 標高差分を先に読み込み、描画を省略。所要時間はシミュレーション内の秒数 |
| drift | 左右逆の入力で降下し、白い点の左右と機体の横速度、水色の輪と目的地の左右、指標と昇降率を照合 | PCとタッチ相当の画像も保存する。人が意味を読み取れるかは別途評価 |
| touch | 複数指の移動、キャンセル、画面回転などでの入力状態 | タッチイベントを使う。実機での持ちやすさは評価しない |
| seams | 両島の計8地点、画質3段階、方位6通り。地形を白く描き、内部に背景が抜けていないか検査 | 画面端につながる海を区別する。対象の視点と解像度に限った検査 |
| scenes | 各場面の先頭30フレームを除いて240フレームを集計 | 初期化や場面切替直後の遅延は含まない |

着陸用の目盛りは、飛行中に対地速度18 m/s未満かつ機体基準点の対地高度70 m未満で表示を開始し、26 m/s以上、95 m以上、または接地で終了する。表示上の地上高は機体基準点から脚までの高さを差し引く。復帰地点は高度・姿勢・昇降率・雲の条件を3.5秒超満たし、6秒先までの直線上で地形・雲・障害物の検査に通ったときに保存する。衝突時の再検査で候補から外れることがある。

### 飛行の収録と画像比較

```sh
node scripts/qa/journey.mjs --board desktop
node scripts/qa/journey.mjs
node scripts/qa/journey.mjs --window
```

`--board` は静止画を保存する。動画にはFFmpegを使う。物理演算4ステップごとに1フレームを取り込み、30 fpsで再生する。動画の再生速度から端末の描画性能は求められない。

通常の72秒版はタイトル、離陸、海上、雨、接近、遊覧、旋回、着陸の編集映像。離陸場面では15秒間の手動飛行後に自動航行へ切り替える。毎秒と各場面の末尾で飛行状態を記録し、PCとタッチ相当の両方を収録したときにタイトルを除いて照合する。過去の版との比較には各版の記録が必要。

`--window` は青ヶ島沖から夕方の右窓で飛行し、出発126秒後から246秒後までを連続収録する。計器・通知を隠し、撮影用の操縦入力を加えない。動画内の時刻は出発後の秒数から126秒を引いて求める。`--board` を併用すると5秒間隔の静止画になる。

## 配信版のブラウザ試験

GitHub Pages と同じサブディレクトリで試すには、ビルドごとに空の配信先を作る。1つ目のターミナルでPython 3の静的サーバーを起動する。

```sh
mkdir -p .cache
site=$(mktemp -d .cache/pages.XXXXXX) &&
  cp -R dist "$site/aogashima-flight-simulator" &&
  python3 -m http.server 5189 --bind 127.0.0.1 --directory "$site"
```

2つ目のターミナルで実行する。WebKit・Firefoxも試す場合は `npx playwright-core install webkit firefox` で追加する。Chromeだけで試す場合はループのエンジン名を chrome のみにする。

```sh
base=http://127.0.0.1:5189/aogashima-flight-simulator/
node scripts/qa/pages.mjs "$base" --files
for engine in chrome webkit firefox; do
  node scripts/qa/keyboard.mjs "$engine" "$base"
  node scripts/qa/browser.mjs "$engine" "$base" desktop
  node scripts/qa/browser.mjs "$engine" "$base" touch
done
node scripts/qa/resilience.mjs "$base"
node scripts/qa/layout.mjs "$base"
node scripts/qa/layout.mjs "$base" --cutouts
node scripts/qa/stream.mjs "$base" desktop
node scripts/qa/stream.mjs "$base" touch
node scripts/qa/mobile.mjs "$base"
node scripts/qa/soak.mjs "$base" desktop hachi
node scripts/qa/soak.mjs "$base" touch aoga
```

### 自動判定と目視の区別

- `pages.mjs` は専用のブラウザプロファイルで初回・再訪と設定保持を検査する。`--files` はローカルの `dist` を列挙し、対応するURLを取得してバイト単位で比較する。失敗時は最大3回試行する。配信先にのみあるファイルは検出できない。
- 更新を試す場合は初回の記録と専用プロファイルを保持する。JSのファイル名が変わるビルドを同一URLで配信し、`node scripts/qa/pages.mjs "$base" --update` を実行する。プロファイルや端末固有のパスはローカルに留める。
- `keyboard.mjs` と `browser.mjs` は操作、設定保持、フォーカスなどを検査する。数字キーで選ぶ10視点の映り方は保存画像で確認する。`layout.mjs` は画面外へのはみ出し、重なり、操作領域などを調べる。`--cutouts` で表示可能な範囲を狭める。
- `resilience.mjs` はブラウザ内で通信失敗などを起こし、再試行・基本地形への切替・入力の解除・描画の復帰を検査する。失敗させた近景の件数は読込状況に依存する。
- `stream.mjs` は八丈島の全島画像の受信を遅らせ、受信時点と描画間隔を記録する。`mobile.mjs` は通信・CPUを制限して客席からの旋回、窓の切替、手動復帰を確認する。島が右窓に映るかは保存画像を目視する。別に[カメラの単体試験](../tests/camera.test.ts)でカルデラの投影位置を検査する。
- `soak.mjs` は1便約21分。接地、手動復帰、残距離と高度の表示、計測時間、転送量などを判定する。「0 m」は整数に丸めた表示で、位置誤差には `routes.mjs` の記録を使う。

公開版を調べる場合は配信中の版とローカルのビルドをそろえ、`base` を末尾が / の公開URLに変更する。通信やキャッシュで結果が変わるので、URL・コミット・ブラウザ・画面サイズ・測定回数を記録する。

### 計測の範囲

転送量は Resource Timing の resource エントリーの `transferSize` 合計。ページ本体を含まない。0バイトはこの集計範囲で追加転送がなかったことを示す。圧縮された本体サイズ（`encodedBodySize`）と配布ディレクトリの総サイズは別に扱う。

初回の集計は `body[data-ready=true]` の成立後。Pagesの再訪検査ではさらにフォントの準備を待つ。mobile は窓から島を見る時点、soak は全行程の転送量も判定する。各上限は初回20 MB、飛行80 MBを基準とし、1 MBは1,000,000バイト。実時間の描画間隔は録画せずに計測する。

## 実機と操作の理解を調べる手順

次の項目は[記録済みの試験](./measurements.md)では未実施。

1. iPhoneのSafari、AndroidのChromeで端末、OS、画質、画面の向き、電池残量を記録する。八丈島発の自動航行で発熱、消費電力、序盤と終盤の描画間隔を比較する。屋外での視認性、回転中の同時タッチ解除、別タブからの復帰、実物のゲームパッド切断も確認する。
2. ゲームを初めて遊ぶ人に、青ヶ島沖を手動飛行中の画面を渡す。針路と高度を保って右の窓から外を眺め、手動に戻って上昇してもらう。窓を選ぶと巡航保持が自動で入るため、本人が窓を選ぶ前に巡航保持を有効にしたかを別に記録する。
3. 横流れの画像A・Bを正解や地名を伏せて順不同で見せ、左右の判断を記録する。巡航保持、視点の選択、手動復帰、左右の判断の各項目について、完了人数と手助けが必要だった操作を記録する。
