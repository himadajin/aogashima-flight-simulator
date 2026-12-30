# 開発版での飛行と固定視点の検査

`npm ci` の後、`npm run dev -- --port 5188 --strictPort` を実行する。
以下のURL引数とブラウザからの参照は [開発用の入口](../src/main.ts) だけで有効になる。
配信版は画面の操作と表示を使って検査する。

## 飛行を開始する

[青ヶ島沖から右の窓で開始](http://127.0.0.1:5188/?start=ocean&view=right&weather=fair&hour=11&wind=0)

`start` または `view` を指定すると飛行を開始する。出発地点の省略時や未知の値では
`orbit` から始まる。風速・搭乗条件・画質など、省略した値には保存済みの設定が影響する。
条件を揃えるには新しいブラウザプロファイルを使う。

| start | 出発地点 | 初期モード | 目的地 |
|---|---|---|---|
| hachi | 八丈島空港 | manual 手動 | aoga 青ヶ島 |
| ocean | 青ヶ島沖 12 km | cruise 巡航保持 | aoga 青ヶ島 |
| approach | 北岸アプローチ | cruise 巡航保持 | aoga 青ヶ島 |
| orbit | カルデラ遊覧 | tour 遊覧 | aoga 青ヶ島 |
| aoga | 青ヶ島ヘリポート | manual 手動 | hachi 八丈島 |
| return | 八丈島沖 | cruise 巡航保持 | hachi 八丈島 |

[出発地点の定義](../src/sim/flight.ts)の方位は北を0°として時計回り、速度は m/s。
飛行中の角度はラジアン。青ヶ島沖の12 kmはヘリポートまでの概算水平距離で、北岸までの距離とは異なる。

| 引数 | 内容 |
|---|---|
| view | [カメラID](../src/player/camera.ts)。例は追従の chase、右の窓の right。カメラを直接選ぶため、画面操作に伴う自動切替は別途検査する |
| mode | manual、hover、cruise、tour、route（自動航行）。接地中や低速時のモード制限も適用する |
| hour、weather、wind | 時刻は0〜24未満の小数時。天候は clear、fair、cumulus、overcast、rain、mist。風速は m/s。天候の指定だけでは風速は変わらない |
| q | 初期の描画品質。0〜1の値を指定する。設定が自動の場合、開始後に変動する |
| panel | [パネルID](../src/ui/panels.ts)などをゲームの操作として実行。例は controls、options |
| off、touch | 指定すると、それぞれ計器の表示を切り替え、操作表示をタッチ用にする。値が0でも有効。touch は端末やタッチイベントを模擬しない |

## 構図を固定する

[上空からカルデラ付近を見る](http://127.0.0.1:5188/?from=1750,1160,2670&at=360,200,20&hour=12&elapsed=30)

`from` か `heli` を指定すると、[描画前の処理](../src/inspect.ts)でカメラ位置を毎フレーム上書きする。
この処理で計器の表示が一度切り替わるため、非表示で撮る場合は `off` を重ねて指定しない。
座標は東・標高・南の順にメートル単位で、カンマで区切る。

| 引数 | 内容 |
|---|---|
| from、at | 視点と注視点の絶対座標。heli を省くと機体は非表示 |
| heli、rotate | 機体の絶対座標と機体の回転角。角度は X,Y,Z の順に度で入力し、YXZ 順のオイラー角として適用 |
| cam、target | heli を指定し from を省いたときに使う。機体位置から視点・注視点までの差を世界座標で指定 |
| fov、inside | 縦画角は度。inside は指定の有無で室内表示と近クリップ面を切り替える |
| gear、rpm | 脚の展開率とローターの定格回転数に対する比。1は全展開、定格回転。実際の毎分回転数は機体の frame.rpm と比の積 |
| elapsed | 気象の経過秒を指定値に固定。飛行の早送りには [journey.mjs](../scripts/qa/journey.mjs) の固定刻み計算を使う |

## 検査スクリプトが参照する状態

開発版の `window.game` はプレイヤーの実体であり、`window.world` は描画対象、
`window.weather` は `game.weather` を指す。保存した操作手順やスクリプトとの互換性のため、
開発版では `game.preferences`、`game.flight`、`game.weather` にそれぞれ `p`、`f`、`w` の別名を付ける。

- 飛行開始は `game.depart(start)`、自動更新の停止は `game.stop()`。画面・キーボード・ゲームパッドと共通の操作名は [actions.ts](../src/player/actions.ts) にある。`game.action('destination-aoga')` は目的地の選択、`game.action('route')` は自動航行の切替。
- [着陸表示](../scripts/qa/drift.mjs)と[収録](../scripts/qa/journey.mjs)は `game.input.value` に入力を書き、内部の `flightStep(dt)` を秒単位で呼ぶ。収録はタイトルの経過秒 `titleTime` と無操作時間 `sinceInput` も制御する。
- [タッチ操作](../scripts/qa/touch.mjs)はカメラの目標角 `rig.desiredOffset` と `rig.desiredTilt` を読む。近景を待つ検査では `world.islands[島ID].detail` の読込状態も使う。

これらの内部名を変更した場合は、該当のブラウザ検査も実行する。TypeScriptの型検査だけでは JavaScript からの参照を確認できない。
