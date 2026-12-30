# 地形データの生成と検査

[素材の出典と加工方法](../../docs/sources.md) · [データ形式と中間ファイル](../../docs/terrain-data.md) · [ブラウザでの撮影](../qa/README.md)

通常の起動とビルドでは `public/geo` の変換済みデータを使う。測量原本や変換方法を更新するときだけ、リポジトリのルートで以下を実行する。Node.js 24、npm、uv、Python 3.12 と、原本数十GBのほかに中間ファイル用の空き容量が必要。配布データの作成時は `public/geo/` のファイルを上書きする。原本を更新する場合は[中間データの再利用条件](../../docs/terrain-data.md#入力が変わった場合)を確認する。

## 原本の取得

`aoga` は青ヶ島、`hachi` は八丈島と八丈小島。`grd50` は地盤標高の0.5 m格子、`ortho` は正射投影した航空写真、`lp` は航空レーザー点群、`city` はPLATEAUの都市モデルを指す。標高の `grd25` は試料確認用。屋根の推定で輪郭の内側を選ぶ0.25 m格子は処理中に作る。

```sh
npm ci
uv venv --python 3.12
uv pip install -r scripts/geo/requirements.txt
.venv/bin/python scripts/geo/fetch.py aoga grd50 ortho city lp
.venv/bin/python scripts/geo/fetch.py hachi grd50 ortho city
```

- 原本は `.cache/raw/<地域>` に保存する。八丈島の点群は後段の `uplands.py --download` が必要な図郭だけを取得する。
- `fetch.py --limit N` は各層の全図郭を索引に登録し、先頭N件だけを取得する。`city` は対象外。変換前には上記の取得を制限なしで完了させる。
- `cover.py aoga --cache-only` は、青ヶ島の基本地形を作成した後で取得済みの点群から樹高の中間データを保存する。配布用の植生データを作るには通常の `cover.py aoga` も必要。

## 配布データの作成

```sh
.venv/bin/python scripts/geo/bake.py aoga
.venv/bin/python scripts/geo/bake.py hachi
.venv/bin/python scripts/geo/cover.py aoga
.venv/bin/python scripts/geo/uplands.py --download
.venv/bin/python scripts/geo/cover.py hachi
.venv/bin/python scripts/geo/roofs.py
.venv/bin/python scripts/geo/profiles.py
.venv/bin/python scripts/geo/detail.py aoga --redo
.venv/bin/python scripts/geo/detail.py hachi --redo
.venv/bin/python scripts/geo/relief.py
.venv/bin/python scripts/geo/hachi_relief.py
.venv/bin/python scripts/geo/charts.py
```

`detail.py` は索引を作り直し、`--redo` を付けた場合は既存のWebPも更新する。省略するとクローン直後でも同梱画像を再利用し、不足分だけを作る。両島の標高差分は各島の植生データと索引から別に生成する。索引の区画が変わったら、古いタイルが残っていないかを確認する。

海面の傾斜は地形に依存せず、`.venv/bin/python scripts/geo/sea.py` で生成する。2組の方向性を持つ波スペクトルを逆フーリエ変換し、描画時に波長と進行速度の異なる層として重ねる。

## 原本との比較

青ヶ島では区画台帳を先に作成し、次に各島のゲーム内の標高を抽出して原本と比較する。検査結果は `.cache/reports/` に出力する。

```sh
.venv/bin/python scripts/geo/audit.py
node --import tsx scripts/qa/elevations.ts aoga
.venv/bin/python scripts/geo/verify.py
node --import tsx scripts/qa/elevations.ts hachi
.venv/bin/python scripts/geo/verify_hachi.py
npm test
npm run build
npm run check:dist
```

| 処理 | 出力 |
|---|---|
| audit.py | 青ヶ島の250 m区画ごとの `terrain-audit.csv`、縦軸をそろえた地形断面図 `profiles.svg` |
| elevations.ts | 基本地形の `*-base.f32` と全近景読込後の `*-play.f32` |
| verify.py | 青ヶ島の区画別の `terrain-comparison.csv`、全体の `comparison.json`、区画図 `coverage.svg` |
| verify_hachi.py | 八丈島・八丈小島のタイル別の `hachi-terrain.csv` |

各列の単位と対象範囲は[検査表の読み方](../../docs/terrain-data.md#検査表の単位)を参照する。建物別の値は `roofs.py` と `profiles.py` が出力する `*-roofs.csv` と `aoga-profiles.csv` にある。八丈島の塔やドーム周辺の点群を調べる場合は、`.venv/bin/python scripts/geo/landmarks.py --download` で対象図郭を取得し、`hachi-landmarks.csv` に標高帯別の分布を書き出せる。

## 青ヶ島の撮影区画

`capture.mjs sectors` は[撮影用データ](../qa/fixtures/aoga-sectors.json)から区画ID、北西角の東・南座標、基本地形の最高標高を読み込む。単位はm。区画は北から南へ、各行では西から東へ並ぶ。通常の撮影には原本も検査結果も不要。

青ヶ島の基本地形が変わった場合は、`bake.py aoga` の後で次のコマンドを実行し、撮影用データの変更を配布地形と一緒に確認する。`--update-sectors` を省略すると撮影用データは更新されない。

```sh
.venv/bin/python scripts/geo/audit.py --update-sectors
npm test
```
