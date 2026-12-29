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

通常の起動やビルドでは不要。作業領域に原本数十GBと中間ファイルを保存する。対象図郭は取得時の索引から選び、取得済みファイルは再利用する。配布元で更新があった場合は件数と位置ずれを再確認する。

```sh
uv venv --python 3.12
uv pip install -r scripts/geo/requirements.txt
.venv/bin/python scripts/geo/fetch.py aoga grd50 ortho city lp
.venv/bin/python scripts/geo/fetch.py hachi grd50 ortho city
.venv/bin/python scripts/geo/bake.py aoga
.venv/bin/python scripts/geo/bake.py hachi
.venv/bin/python scripts/geo/cover.py aoga
.venv/bin/python scripts/geo/uplands.py --download
.venv/bin/python scripts/geo/cover.py hachi
.venv/bin/python scripts/geo/roofs.py
.venv/bin/python scripts/geo/profiles.py
.venv/bin/python scripts/geo/detail.py aoga
.venv/bin/python scripts/geo/detail.py hachi
.venv/bin/python scripts/geo/charts.py
```

原本は `.cache/raw`、検証用中間ファイルは `.cache/reports`、配布物は `public/geo` に分ける。

```sh
.venv/bin/python scripts/geo/audit.py
.venv/bin/python scripts/geo/sea.py
```

[地形検収台帳](./terrain-audit.csv)の区画IDは250 m格子で、各行の東・南座標はゲーム内の区画北西角。標高2 m超の標本1,471,812点のうち白い画素111点（RGB全て253以上）、黒い画素0点を検出。白飛びの可能性がある画素は沿岸の波や集落の屋根付近にあり、地盤の欠損には数えない。計測範囲外の水深は沖側へ遷移させ、ゲーム内の着陸面は平滑化する。[地形断面](./profiles.svg)と台帳は自動検査用で、美術の検収とは区別する。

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


## 樹冠・市街地・地表の詳細

- 青ヶ島では同じ東京都デジタルツインのオリジナルデータ（LP）79図郭、944,643,606点を入力に使用。分類1の一番目の反射と地盤標高との差を取り、2 m区画の最大値と周辺の中央値から樹高を推定。道路・建物・空港・港のクレーン周辺は除外した。崖下や海岸は周囲の緑の割合も調べ、反射の高い裸岩を除いた。樹種や樹木一本ごとの位置は推定。
- 八丈島・八丈小島ではオルソ画像の緑・明度・標高から植生を推定。八丈富士と三原山では標高620 mを超える地形を含む東京都のLP 36図郭、343,606,916点を追加で処理した。0.5 m格子の地盤から分類1の最初の反射までの高さを1 m単位で取り、孤立した極端な値を抑えて6 m格子に集約。標高525〜611 mと測量範囲の端で推定値に滑らかにつなぎ、道路・建物・山頂の鉄塔を除外した。草丈と樹高の推定に合わせて低木を群生させる。
- 樹木と草のテクスチャはOpenAIの画像生成を使って本作用に作成しWebPに変換。風、ダウンウォッシュ、時刻と雲の影響は実行時に付加する。
- PLATEAUの2024年度の輪郭を青ヶ島450棟、八丈町9,032棟取得。空港の建物7件は独自モデルに置き換え、青ヶ島の無線塔は図郭09XD0872で確認した約5 mの建屋と上部の鉄塔に分けた。各棟の基礎や窓、屋根形状、点灯は推定。
- 768 m四方の地表画像を視点に応じて読み込む。青ヶ島と八丈島空港付近は0.5 m/画素、ほかは0.8 m/画素。青ヶ島19枚、八丈町167枚。配信用に色を調整し、道路面を重ねた。いずれも東京都の資料を加工したものであり、取得時点からの建物・道路・港湾の変化は含まない。

## 青ヶ島港（三宝港）

図郭09XD1832・09XD1842の地盤、オルソ画像、点群を使い、桟橋2本、起重機、陸揚げした漁船、消波工、取付道路と擁壁を造形。地盤格子に含まれる消波工の重複を抑え、桟橋の縁を補正した。クレーンの支柱上端はゲーム内の標高約66 mと約28 m。ケーブルの通過点は点群の高い反射を参照した。細部と設備の配置には推定があり、運転状況や通行可否を示さない。

[東京都の青ヶ島港紹介](https://www.t-treasureislands.metro.tokyo.lg.jp/spotlist/aogashima/453013-aogashima-port-sampo-port.html)・[青ヶ島村の観光案内](https://www.vill.aogashima.tokyo.jp/tourism/spot.html)・[島内地図](https://www.vill.aogashima.tokyo.jp/tourism/aogashima_map.pdf)・[港の写真](https://note.com/wienerhorn/n/n4a4d4dad9656)を照合用に参照。掲載画像はゲームに収録していない。

## 青ヶ島の近距離地形

`scripts/geo/detail.py` と `scripts/geo/cover.py` の後に `.venv/bin/python scripts/geo/relief.py` を実行する。東京都の0.5 mグリッドから地形を再標本化し、2 m地形の三角形に対する標高差を符号付き非線形量子化、gzipで保存。19枚のタイル境界で頂点を共有する。配信量は全島で11,796,339バイト。各標本中心での誤差を対角線の両端へ2回戻し、周囲の実測最小・最大値で制限する。建物や道路付近、ヘリポート、三宝港の加工範囲では補正を弱める。道路脇の急な壁は残す。4.7 cm未満の差は省略する。

読込後は機体付近の接触面とカメラの近景で同じ差分を使う。視点から64 m以内の地形区画では頂点間隔0.5 m、その外周では1 m、さらに先では2 m以上に移行する。通信失敗時は基準地形が残る。地盤格子からは岩の張り出しや洞穴内部を直接表現できない。記載した格子間隔は測量の精度を表す数値ではない。

## 海岸と池之沢

地盤の海面交点をもとに砕波の起点を配置した。近景の岩片と飛沫は演出であり、個々の岩の形状や個別衝突は地盤データと分けている。気象条件、地形の鏡像と空の表示を再利用して海面を描画。池之沢の噴気は[村の観光案内](https://www.vill.aogashima.tokyo.jp/tourism/spot.html)と空中写真を参考に、南側の開けた場所に配置した。位置・規模や時間変化は演出。

## 屋根と外壁

両島の屋根色を東京都の航空写真から推定。PLATEAUの輪郭を内側に縮めて画素を集計し、樹木の混入や日陰を軽減した。青ヶ島450件、八丈町9,032件で画素を確認。建物の高さはPLATEAUが基準。青ヶ島では輪郭内の航空レーザーの第一反射から屋根の方位と傾きを当てはめた。形状の候補は切妻68、寄棟16、片流れ84、平屋根扱い282。周囲の植生、機器、塔を含むため屋根型の確定資料にはならない。建物番号237は建屋と通信塔に分割し、339は低い施設としてPLATEAU処理時の下限2 mを採用。各棟の検査値を再生成するには `roofs.py` と `profiles.py` を実行し、`.cache/reports/*-roofs.csv` と `aoga-profiles.csv` を参照する。

八丈町の一般家屋の屋根形、両島の窓、軒、壁面の意匠と点灯状態は推定。空港の独自造形は同地点のPLATEAUの建物7件を置き換えている。

## 集落と牧地の近景

青ヶ島北部の道路、牧地の縁、学校のグラウンド、プール、横断歩道を東京都の空中写真から配置。道路沿いの一部の支柱は航空レーザーの垂直方向の点のまとまりを参考にしている。牧柵、電柱、電線の経路と高さ、校庭の線、駐車車両、建物付属物、配色は演出や推定を含む。ゲームの接触判定を実際の障害物情報として利用しないこと。青ヶ島の建物と八丈島空港周辺の建物では、近距離のときに玄関・ひさし・窓台・配管などを街区ごとに描画する。

### 青宝トンネルと取付道路

[東京都八丈支庁の事業概要](https://www.soumu.metro.tokyo.lg.jp/documents/d/soumu/4955_04jigyougaiyou#page=74) と [三宝港側の資料写真](https://commons.wikimedia.org/wiki/File:Seiho_tonnel_open_scenery.jpg) を位置と向きの照合に使った。掲載画像の収録はない。東京都の標高グリッドとオルソ画像に合わせ、港からの折り返しや池之沢側の曲線を造形した。擁壁、ガードレール、照明、アーチの形と配色は推定。トンネルは両端の入口と奥行きの表現に限り、地山の内部や通行機能は含まない。

## 航路の船と波

海上の旅客船と漁船は独自造形。気象と同じ時間で動く波面を船首・船尾・両舷で拾い、船体の上下動や傾き、航跡に反映している。船名、運航時刻、航路は実在の運航を示さない。ヘリコプターの接水も長いうねりを共有するが、砕けた白波と微細なさざ波は描画に限る。

## 八丈島と八丈小島の近距離地形

東京都の0.5 m標高グリッド768図郭を2 mごとに集約した。8 m基準地形との差を青ヶ島と同じ方式で保持し、5 cm未満の補正は省略した。建物の基礎と空港の舗装部に近づくほど補正を弱める。一般道は補正後の地表に沿わせ、沿岸の切り立った壁を残した。167枚の近景データは計11,417,796バイト。視点からの近距離（画質に応じて144〜234 m）の区画は2 m、その外側は4 m、8 m以上の順で描画する。近景補正は368 mまでに徐々に弱め、基本地形へつなぐ。機体の下で読む地形は視点を動かしても維持する。

`cover.py` と `detail.py` の後で次を実行する。原本を変更したときは `.cache/reports/hachi-detail-2m.npy` も更新する。

```sh
.venv/bin/python scripts/geo/hachi_relief.py
node --import tsx scripts/qa/elevations.ts hachi
.venv/bin/python scripts/geo/verify_hachi.py
```

ゲーム内の高さを66,060,288地点でそれぞれ算出し、集約後の値が海抜2 mを超える17,880,457地点を比較した。[区画別の検査記録](./hachi-terrain.csv)は絶対差をmで表す。

| 高さの参照方法 | 平均 | 95パーセンタイル | 最大 |
|---|---:|---:|---:|
| 基準地形のみ | 0.474 | 1.594 | 30.467 |
| 全近景を読込済み | 0.089 | 0.317 | 12.424 |

最大差はゲーム座標 X=1,901、Z=−68,673 の急崖で発生した。2 m離れた標本の間で40 m以上変化する箇所があり、三角形の補間では垂直な面に誤差が残る。値は集約後のデータとゲームの計算の一致度を示す。東京都の測量自体の精度、写真とモデルの位置ずれ、未読込の地形を含めた実世界との誤差は測っていない。

## 八丈島の山頂・南側の斜面と空港付近

東京都の点群とオルソ画像のうち、三原山山頂の09UD7954・09UD7955、南側の09UD7995、空港周辺の09UD6847・09UD6858・09UD6868を追加照合した。上部の反射と地盤高を比較し、三原山の建物2346を低い建屋と鉄塔に分けた。近くのもう一基の塔、1487・1489の球形ドームと支柱、5858の煙突も個別に造形した。建物番号は変換後の配列の添字。点群の計測時点を参考にした外形で、材質、構造部材、塗り分け、灯火、接触範囲には推定がある。

位置の照合には[八丈島観光協会の三原山コース](https://www.hachijo.gr.jp/39rhf0e/wp-content/uploads/2018/07/02_mihara.pdf)も参照した。`.venv/bin/python scripts/geo/landmarks.py --download` で6図郭を取得し、標高帯別の分布を `.cache/reports/hachi-landmarks.csv` に書き出せる。空港の管制塔付近では屋根の標高約109 mを照合した。
