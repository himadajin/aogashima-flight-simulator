# 素材台帳と再生成手順

## 地形と地表

- 出典　東京都デジタルサービス局「[東京都デジタルツイン　島しょ地域点群データ](https://catalog.data.metro.tokyo.lg.jp/dataset/t000029d0000000019)」2023年公開。[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)・[免責事項等](https://gic-tokyo.s3.ap-northeast-1.amazonaws.com/2023/dig/doc/license.pdf)
- 対象　0.50 mグリッドと航空レーザ用数値写真（オルソ画像）。青ヶ島79図郭、八丈島・八丈小島768図郭を索引で抽出。地盤と沿岸水深を含む。0.25 m版はサンプル確認用。
- 加工　平面直角座標系第IX系（EPSG:6677）の東座標に6,800 mを加えてX、北座標を反転して393,000 mを引いてZ、東京湾平均海面を基準とした高さをYとする。単位はm。地形は青ヶ島2 m、八丈島8 m間隔を基本とし、標高を1/32 m単位で量子化し差分とgzipで保存。領域外の海底は仮の深さ。空中写真の色調を調整して縮小し、道路を重ねたWebPを作成する。

## 建物と道路

- 出典　東京都「3D都市モデル（Project PLATEAU）2024年度」[青ケ島村](https://api.plateauview.mlit.go.jp/datacatalog/citygml/13402)・[八丈町](https://api.plateauview.mlit.go.jp/datacatalog/citygml/13401)。[国土交通省による利用案内](https://www.mlit.go.jp/plateau/faq/)に基づき[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)を選択。
- 加工　CityGMLから屋根輪郭、棟高、階数、道路等の面を抽出。EPSG:6677へ投影変換、簡略化、量子化。建物の窓や壁面など外観の細部は推定を含む。

## 参照資料

機体は[Leonardo AW139の諸元](https://helicopters.leonardo.com/documents/16114711/0/Brochure%20Energy%20AW139.pdf?t=1742373720091)と[東邦航空の就航案内](https://www.tohoair.co.jp/news/20221216news.html)を参考にした独自造形。[八丈島空港](https://hachijoapo.net/managementwork)および[海上保安庁の青ヶ島資料](https://www1.kaiho.mlit.go.jp/kaiikiDB/kaiyo13-2.htm)を地理的な照合に使用。各提供元からの公認や保証は受けていない。ゲーム用の加工物であり、航法・測量・実機操作には使えない。

## 再生成

通常の起動やビルドでは不要。作業領域に原本数GBと中間ファイルを保存する。対象図郭は取得時の索引から選び、取得済みファイルは再利用する。配布元で更新があった場合は件数と位置ずれを再確認する。

```sh
uv venv --python 3.12
uv pip install -r scripts/geo/requirements.txt
.venv/bin/python scripts/geo/fetch.py aoga grd50 ortho city
.venv/bin/python scripts/geo/fetch.py hachi grd50 ortho city
.venv/bin/python scripts/geo/bake.py aoga
.venv/bin/python scripts/geo/bake.py hachi
```

原本は `.cache/raw`、検証用中間ファイルは `.cache/reports`、配布物は `public/geo` に分ける。

```sh
.venv/bin/python scripts/geo/audit.py
.venv/bin/python scripts/geo/sea.py
```

[地形検収台帳](./terrain-audit.csv)の区画IDは250 m格子で、各行の東・南座標はゲーム内の区画北西角。標高2 m超の標本1,471,812点のうちごく暗い、または白い画素111点を色の要確認地点として検出。計測範囲外の水深は沖側へ遷移させ、ゲーム内の着陸面は平滑化する。[地形断面](./profiles.svg)と台帳は自動検査用で、美術の検収とは区別する。

波面の傾斜データは独自生成。2組の方向性を持つ波スペクトルを逆フーリエ変換し、レンダリング時に波長と進行速度の異なる層として重ねる。

## 機体・音

AW139の機体、島のマーク、塗装、計器は本作で作成。機番は参考機の表記。窓や座席の配置には演出上の調整がある。海岸とタービンの環境音は OpenAI Sound で本作用に生成し、端をクロスフェードして MP3 に変換。実機の収録音ではない。回転数に追従する振動、風、雨、接地衝撃は Web Audio で合成。

## 表示・UI

等高線は `scripts/geo/charts.py` で前述の標高データから作成し、航路図の島内でのみ縮尺を変えた。Three.js、Lucide、Montserrat、Barlow Condensed、Cormorant Garamond の配布条件は [licenses.txt](../public/licenses.txt) に収録。

## 舗装・地表の近景

[Poly Haven の CC0 素材](https://polyhaven.com/license)をゲーム用にWebPへ変換した。東京都の地形に合わせてシェーダー内で着色、合成、縮尺変更。地質や舗装を現地で記録した素材とは区別して扱う。

| 素材 | 使用箇所 |
|---|---|
| [Rock Face 03](https://polyhaven.com/a/rock_face_03)、[Cliff Side](https://polyhaven.com/a/cliff_side) | 急斜面の陰影、岩の凹凸 |
| [Sparse Grass](https://polyhaven.com/a/sparse_grass) | 草地の微細な色調 |
| [Asphalt 02](https://polyhaven.com/a/asphalt_02)、[Concrete Floor 02](https://polyhaven.com/a/concrete_floor_02) | 道路、滑走路、着陸帯、エプロン |

空港の建物、灯火、車両、吹き流し、ヘリポートの柵と塗装は、配置・外形の一部を空中写真とPLATEAUから取得し、細部をゲーム用に新規造形。実空港の運用状態を示すものではない。
