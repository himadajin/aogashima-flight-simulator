import type {Action,ActionFamily} from '../player/actions'
import {chartPosition,insets} from './chart'
import {cabinLoad,FUEL,pitchArm,rollArm} from '../sim/load'
import {CAMERAS,type View} from '../player/camera'
import {padName,padSides,sticks} from './touch'
import {GRAPHICS,ASSIST,TOUCH_LAYOUTS,type TouchLayout,type Preferences} from '../player/options'
import {STARTS,TOUR,type ControlMode, type Flight, type Start} from '../sim/flight'
import {DEG,degrees,localTime,pad,skies,type Conditions,type Sky} from '../sim/weather'
import {ico,iconButton,skyIcon,type Icon} from './symbols'
import {distance,MODES} from './hud'

export const HEADINGS={
  locations:'出発地点',weather:'天候',wind:'風',time:'時刻',options:'設定',controls:'操作方法',payload:'搭乗設定',
  cameras:'視点',pause:'一時停止',assist:'飛行モード',map:'航路図',credits:'クレジット',crash:'飛行を再開',
  quit:'フライトを終了',restart:'出発地点に戻る'
}
export type Panel=keyof typeof HEADINGS

function row(id:Action,icon:Icon,name:string,detail='',disabled=false,checked=false){
  return `<button class="item" data-act="${id}" ${disabled?'disabled':''} ${checked?'aria-pressed="true"':''}>${ico(icon)}<b>${name}</b>
    ${detail?`<small>${detail}</small>`:''}${ico(checked?'Check':'ChevronRight')}</button>`
}
/** Pass pairs to choose the order of numeric keys, which objects always sort. */
function options(id:ActionFamily,set:Record<string,string>|[string,string][],active:string|number){
  return `<div class="segments">${(Array.isArray(set)?set:Object.entries(set)).map(([key,name])=>
    `<button data-act="${id}-${key}" aria-pressed="${String(active)===key}">${name}</button>`).join('')}</div>`
}
function range(id:string,label:string,low:number,high:number,step:number,value:number,unit:string){
  return `<label class="range">
    <span>${label}</span><output id="${id}-value">${value}${unit}</output>
    <input type="range" aria-label="${label}" data-input="${id}" min="${low}" max="${high}" step="${step}" value="${value}" />
  </label>`
}
function toggle(id:Action,name:string,on:boolean){
  return `<button class="toggle" role="switch" data-act="${id}" aria-checked="${on}">${name}<i></i></button>`
}
function startLabel(id:Start){
  const {label,distanceLabel}=STARTS[id]
  return distanceLabel?label+' '+distanceLabel:label
}
function routePoint(id:Start){
  const [x,,z]=STARTS[id].position
  return chartPosition(x,z)
}
const tour=Array.from({length:65},(_,i)=>{
  const a=Math.PI*i/32
  return chartPosition(TOUR.x+TOUR.radius*Math.sin(a),TOUR.z-TOUR.radius*Math.cos(a)).map(n=>n.toFixed(1)).join(',')
}).join(' ')
const yPoints:Record<Start,number>={hachi:31,return:92.5,ocean:154,approach:216,aoga:277.5,orbit:339}
const subtitles:Record<Start,string>={hachi:'青ヶ島まで 71.9 km',return:'八丈島まで 12.5 km',ocean:'巡航保持',approach:'北岸まで約 1 km',aoga:'八丈島まで 71.9 km',orbit:'右窓に青ヶ島'}
function chart(f:Flight,spot:Start,live:boolean){
  const order=Object.keys(yPoints) as Start[]
  const currentPos=`<g transform="translate(${chartPosition(f.position.x,f.position.z).join(' ')}) rotate(${f.heading/DEG})">
    <circle r="9" fill="#082338" fill-opacity=".55"/>
    <path d="M0 -10 6 6 0 3 -6 6Z" fill="#fff" stroke="#061e36" stroke-width="1"/></g>`
  return `<div class="map-box">
    <svg viewBox="0 0 338 370" preserveAspectRatio="none" aria-hidden="true">
      ${insets.map(r=>`<image href="geo/${r.id}-chart.svg" x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}"/>`).join('')}
      <path d="M${routePoint('hachi')} L${routePoint('aoga')}" fill="none" stroke="#c3f1fc" stroke-dasharray="4 4"/>
      <polyline points="${tour}" fill="none" stroke="#a1e5f2a6" stroke-width="1" stroke-dasharray="2 4"/>
      <path d="M15 146v-18M11 134l4 -6 4 6" stroke="currentColor" fill="none" stroke-width="1"/>
      <text x="15" y="123" font-size="9" text-anchor="middle" fill="currentColor">N</text>
      ${order.filter(id=>!live||id==='hachi'||id==='aoga').map(id=>{
        const [x,y]=routePoint(id),color=(live?id===f.destination:id===spot)?'#ffc27a':'#dfedf4'
        return `<g stroke="${color}" fill="${color}">
          <path d="M${x} ${y}H${Math.max(x,138-Math.abs(y-yPoints[id]))} L147 ${yPoints[id]} H155" fill="none" opacity=".56"/>
          <circle cx="${x}" cy="${y}" r="3.5"/>${color==='#ffc27a'?`<circle cx="${x}" cy="${y}" r="8" fill="none"/>`:''}</g>`
      }).join('')}
      ${live?currentPos:''}
    </svg>
    ${order.filter(id=>!live||id==='hachi'||id==='aoga').map(id=>`<button class="spot" style="--place-y:${100*yPoints[id]/370}%"
      data-act="${live?'destination':'start'}-${id}" aria-pressed="${live?f.destination===id:spot===id}">
      <b>${startLabel(id)}</b><span>${live?(f.destination===id?'目的地':'目的地にする'):subtitles[id]}</span></button>`).join('')}
    ${live?`<div class="map-distance"><b>${distance(f.range)}</b><span>${pad(Math.round(degrees(f.bearing))%360,3)}°</span></div>`:''}
  </div>`
}
export function loadSummary(p:Preferences,f:Flight){
  const load=cabinLoad(p.seats),mass=f.frame.emptyKg+load.kg+p.fuel
  const x=rollArm(p.seats,mass),z=pitchArm(p.seats,p.fuel,mass)
  return `<div class="payload-weight"><span>${ico('Users')} ${load.count} / 9</span>
      <strong id="total">${mass.toLocaleString('en-US')} kg</strong></div>
    <span class="balance" aria-label="重心位置"><svg viewBox="-32 -32 64 64" aria-hidden="true">
      <g fill="none" stroke="#d1effaac" stroke-width=".8"><circle r="27"/>
        <circle r="13" stroke-dasharray="2 3"/><path d="M-30 0H30M0-28V30m-4-54 4-5 4 5"/></g>
      <circle cx="${x*520}" cy="${z*270}" r="4" fill="#ffc27a" stroke="#092235" stroke-width="1.5"/>
    </svg>重心</span>`
}
function payload(p:Preferences,f:Flight){
  const labels=['左','中央','右']
  return `<div class="payload">
    <div class="seats" role="group" aria-label="客席の配置">
      ${Array.from({length:9},(_,i)=>`<button data-act="seat-${i}" aria-pressed="${!!(p.seats&(1<<i))}"
        aria-label="${Math.floor(i/3)+1}列目 ${labels[i%3]}席"><i></i></button>`).join('')}
    </div>
    <div class="load-data">
      <div id="load-summary" aria-live="polite">${loadSummary(p,f)}</div>
      ${range('fuel','燃料',FUEL.min,FUEL.max,FUEL.step,p.fuel,' kg')}
      <button class="seat-reset" data-act="seat-reset">${ico('RotateCcw')} 標準に戻す</button>
    </div>
  </div>`
}
function windDial(w:Conditions){
  const ticks=Array.from({length:36},(_,i)=>`<path transform="rotate(${i*10} 90 90)" d="M90 18v${i%9===0?9:4}"/>`).join('')
  return `<div class="wind-dial"><svg aria-hidden="true" viewBox="0 0 180 180"><g stroke="currentColor" opacity=".78" fill="none">
    <circle cx="90" cy="90" r="72"/>${ticks}</g>
    <g text-anchor="middle" fill="currentColor" font-size="11"><text x="90" y="12">N</text><text x="172" y="94">E</text>
    <text x="90" y="178">S</text><text x="7" y="94">W</text></g>
    <g id="wind-arrow" transform="rotate(${w.windFrom} 90 90)"><path d="M90 15v124M79 129l11 12 11-12" stroke="#ffc27a" stroke-width="2" fill="none"/>
    <circle cx="90" cy="18" r="5" fill="#ffc27a"/></g><circle cx="90" cy="90" r="4" fill="#fff"/></svg></div>
    ${range('windFrom','風向（吹いてくる方角）',0,359,1,Math.round(w.windFrom),'°')}
    ${range('windSpeed','風速',0,20,1,w.windSpeed,' m/s')}
    <p>矢印は風が吹いていく方向です。天候を選ぶと風速が変わるので、風速はその後に調整します。</p>`
}
const times=[['夜明け',5.2],['朝',8],['昼',12],['夕暮れ',18.45],['夜',22]] as const
export function solarPosition(hour:number){
  const x=18+hour*12,y=81+Math.cos(hour*DEG*15)*56
  return `left:${x/324*100}%;top:${y/153*100}%`
}
function sundial(w:Conditions){
  const arc=Array.from({length:97},(_,i)=>[18+i*3,81+Math.cos(i/4*15*DEG)*56].join(',')).join(' ')
  return `<div class="day-arc">
    <strong id="hour-value">${localTime(w.hour)}</strong>
    <div class="sun-track" aria-hidden="true"><svg viewBox="0 0 324 153" preserveAspectRatio="none"><defs><linearGradient id="dawn"><stop stop-color="#91b8e4"/>
      <stop offset=".26" stop-color="#ffb969"/><stop offset=".5" stop-color="#fff9dc"/><stop offset=".74" stop-color="#ffb969"/>
      <stop offset="1" stop-color="#91b8e4"/></linearGradient></defs>
      <path d="M8 81h308" stroke="#ffffff5c" stroke-dasharray="2 4"/>
      <polyline points="${arc}" stroke="url(#dawn)" stroke-width="1.7" vector-effect="non-scaling-stroke" fill="none"/>
    </svg>
      ${['00','06','12','18','24'].map((t,i)=>`<small style="left:${(18+i*72)/324*100}%">${t}</small>`).join('')}
      <i id="sun-handle" style="${solarPosition(w.hour)}"></i>
    </div>
    <input type="range" data-input="hour" aria-label="時刻" min="0" max="1439" step="1" value="${Math.round(w.hour*60)}"/>
    ${options('sethour',Object.fromEntries(times.map(([name],i)=>[i,name])),times.findIndex(([,h])=>Math.abs(h-w.hour)<.02))}
    <h3>時刻の進み方</h3>${options('rate',{'0':'停止','1':'等倍','10':'10×','60':'60×','360':'360×'},w.rate)}
  </div><p>時刻を停止しても飛行は続きます。</p>`
}
function conditions(w:Conditions){
  return `<div class="skies">${(Object.keys(skies) as Sky[]).map(id=>`<button data-act="sky-${id}" aria-pressed="${w.sky===id}">
    ${ico(skyIcon(id,w.hour))}<span>${skies[id].name}</span></button>`).join('')}</div>
    ${row('wind','Wind','風',pad(w.windFrom,3)+'°　'+w.windSpeed+' m/s')}`
}
export const hours=times.map(([,value])=>value)
function cabins(view:View) {
  const seats:[View,number,number][]=[['nose',50,6],['copilot',28,25],['pilot',72,25],
    ['left',18,44],['right',82,44],['gear',50,50],['tail',50,74],['chase',50,93]]
  return `<div class="view-map">
    <svg viewBox="0 0 340 348" aria-hidden="true">
      <g stroke="#c1ede6" fill="none" opacity=".29"><circle cx="170" cy="120" r="109" stroke-dasharray="2 5"/>
      <circle cx="170" cy="120" r="105" opacity=".31"/>
      ${Array.from({length:5},(_,i)=>`<path transform="rotate(${i*72+13} 170 120)" fill="#aee7f010" stroke-width=".6" d="M169 120l-4 -99 6 -6 2 80Z"/>`).join('')}</g>
      <g stroke="#beeaffc4" stroke-width="1.3" fill="#42718b77">
        <path d="M170 44Q137 44 135 87L135 155Q135 189 160 207L165 276H131V286H163L169 308H171L177 286H209V276H175L180 207Q205 189 205 155V87Q203 44 170 44Z"/>
        <path d="M140 90Q142 52 168 51V86ZM200 90Q198 52 172 51V86Z" fill="#08243a99"/>
        <rect x="147" y="101" width="46" height="80" rx="20"/><circle cx="170" cy="120" r="11"/>
        <path d="M131 108V155M209 108V155M176 262L185 301" stroke-width="3"/>
        <path d="M135 87H95M205 87H245M132 139L102 153H58M208 139L238 153H282M170 8V47" fill="none"/>
      </g>
    </svg>
    ${seats.map(([key,x,y])=>`<button style="left:${x}%;--seat-y:${y}%" data-act="view-${key}" aria-pressed="${view===key}"><i></i>${CAMERAS[key]}</button>`).join('')}
  </div><div class="segments">${(['ground','cinema','free'] as View[]).map(key=>`<button data-act="view-${key}" aria-pressed="${view===key}">${CAMERAS[key]}</button>`).join('')}</div>`
}


const help={
  keys:[
    ['前傾・後傾','W','S'],['左右へ傾ける','A','D'],['旋回','Q','E'],['上昇・下降','R','Z'],
    ['ホバー・脚の出し入れ','Space','G'],['飛行モード','J'],['巡航保持','F'],['遊覧・自動航行','T','N'],
    ['視点の選択・順送り','X','C'],['視点を直接選ぶ','1〜9','0'],['見回す・拡大','ドラッグ','ホイール'],
    ['正面に戻す','ダブルクリック'],['フォトモード','P'],['航路図・計器','M','H'],
    ['灯火・エンジン','L','B'],['操作方法・一時停止','I','Esc'],
  ],
  pad:[
    ['機体を傾ける','左スティック'],['見回す','右スティック'],['旋回','LB','RB'],['上昇・下降','RT','LT'],
    ['ホバー・脚','A','B'],['巡航保持・視点順送り','X','Y'],['自動航行','L3'],['正面に戻す','R3'],
    ['視点を選ぶ','↑'],['飛行モード','←'],['フォトモード','→'],['灯火','↓'],['計器','View'],
    ['一時停止','Menu'],
  ],
  touch:[
    ['見回す','景色をドラッグ'],['拡大・縮小','ピンチ'],['視点を戻す','ダブルタップ'],
    ['飛行モード','画面下の中央'],['視点を選ぶ','右上のカメラ'],
  ]
}
export type HelpTab=keyof typeof help
const photoHelp={
  keys:[['移動・昇降','WASD','R / Z'],['広角・望遠','[',']'],['時刻・天候','T','Y'],['撮影・グリッド','Space','G'],['飛行に戻る','Esc']],
  pad:[['広角・望遠','←','→'],['時刻・天候','Y','↑'],['撮影・グリッド','A','X'],['飛行に戻る','B']],
  touch:[['広角・望遠','−','＋'],['撮影','中央の白いボタン'],['飛行に戻る','左上の矢印']],
}
const menuHelp={
  keys:'矢印キーで移動、Enter で決定、Esc で戻ります。',
  pad:'十字キーで移動、A で決定、B で戻ります。操作方法は一時停止から開けます。',
  touch:'項目をタップして選びます。画面外の項目は上下にスクロールして表示します。',
}
function mappings(rows:string[][]){
  return `<div class="mappings">${rows.map(([label,...keys])=>`<div><span>${label}</span>${keys.map(k=>`<kbd>${k}</kbd>`).join('')}</div>`).join('')}</div>`
}
function howTo(tab:HelpTab,layout:TouchLayout){
  const sides=padSides[layout]
  const move=padName[sides.move],lift=padName[sides.lift]
  const flight=tab==='touch'?
    [['機体を傾ける',move],['上昇・下降',lift+' ↕'],['旋回',lift+' ↔'],...help.touch]:help[tab]
  const photo=tab==='touch'?
    [['カメラの移動',move],['昇降・旋回',lift],['見回す','景色をドラッグ'],...photoHelp.touch]:photoHelp[tab]
  return options('device',{keys:'キーボード',pad:'ゲームパッド',touch:'タッチ'},tab)+`
    <h3>飛行中の主な操作</h3>${mappings(flight)}
    <h3>メニュー</h3><p>${menuHelp[tab]}</p>
    <h3>客席</h3>
    <p>手動飛行中に「左の窓」「右の窓」を選ぶと、巡航保持に切り替わります。低速ではホバーになります。</p>
    <p>窓を選ぶと計器が消え、しばらくするとボタンも消えます。${tab==='touch'?'画面をタップしてボタンを表示し、「操縦へ」で追従視点へ。パッドを動かすと手動に戻ります。':'「操縦へ」で追従視点に戻ります。機体を操作すると手動に切り替わります。'}</p>
    <h3>着陸時の目盛り</h3>
    <p>白い点は地面に対して動く方向、水色の輪は選択中の着陸地点です。輪は水平距離85 m以内で現れます。</p>
    <p>昇降率は下降時にマイナスです。毎秒3.2 mを超えて下降するか、脚が収納されていると目盛りが橙色になります。</p>
    <h3>フォトモード</h3>
    <p>飛行を止めてフリーカメラを動かします。時刻と天候を変更できます。写真に計器やグリッドは写りません。</p>
    ${mappings(photo)}`
}
const credits=`<div class="attribution">
  <h3>地形・航空写真</h3>
  <a href="https://catalog.data.metro.tokyo.lg.jp/dataset/t000029d0000000019" target="_blank" rel="noopener">東京都デジタルサービス局　島しょ地域点群データ ${ico('ExternalLink')}</a>
  <p>東京都デジタルツインの地盤高とオルソ画像を切り出し、投影変換、縮小、色調補正、着陸面の調整を行いました。</p>
  <h3>建物・道路</h3>
  <a href="https://www.mlit.go.jp/plateau/" target="_blank" rel="noopener">東京都　3D都市モデル（Project PLATEAU）${ico('ExternalLink')}</a>
  <p>2024年度の青ケ島村・八丈町の建物形状と道路を加工。外観、植生、施設の細部には推定を含みます。</p>
  <a href="https://creativecommons.org/licenses/by/4.0/deed.ja" target="_blank" rel="noopener">地理データの利用条件　CC BY 4.0 ${ico('ExternalLink')}</a>
  <h3>機体・音響</h3><p>AW139を参考にした独自の機体モデルと塗装。環境音は OpenAI Sound と Web Audio による合成です。</p>
  <p>本作はフィクションです。運航会社・自治体・メーカーの公認作品ではありません。実際の操縦や航法には使用できません。</p>
  <a href="licenses.txt" target="_blank" rel="noopener">ライブラリと書体のライセンス ${ico('ExternalLink')}</a></div>`

const failure={water:'海面に接触',impact:'強い衝撃',rotor:'回転翼が接触',hull:'機体が接触',obstacle:'構造物に接触'}
function profile(f:Flight){
  const points=f.profile,first=points[0],save=f.checkpoint
  const last=points[points.length-1],old=save&&save.time<first.time
  const floor=Math.min(...points.map(p=>p.surface))
  const ceiling=Math.max(floor+10,save?.pos.y??0,...points.map(p=>p.alt))
  const left=old?38:10
  const y=(h:number)=>(73-(h-floor)*61/(ceiling-floor)).toFixed(1)
  const x=(t:number)=>(left+(t-first.time)*(310-left)/Math.max(.001,last.time-first.time)).toFixed(1)
  const line=(name:'alt'|'surface')=>points.map(p=>x(p.time)+','+y(p[name])).join(' ')
  return `<div class="trace">
    <span>${ico('Helicopter')}${failure[f.failed??'impact']}</span>
    <svg viewBox="0 0 320 86" role="img" aria-label="直前の高度と地表、接触地点">
      <path d="M${left} 78V${y(first.surface)} L${line('surface')} V78Z" fill="#9bdde542"/>
      <polyline points="${line('alt')}" stroke="#f3f6f4" stroke-width="1.6" fill="none"/>
      ${first.time===0?`<circle cx="10" cy="${y(first.alt)}" r="3" fill="white"/>`:''}
      ${old?`<path d="M10 ${y(save.pos.y)} L38 ${y(first.alt)}" stroke="#96dce4" stroke-dasharray="3 4"/>`:''}
      ${save?`<circle cx="${old?10:x(save.time)}" cy="${y(save.pos.y)}" r="5" fill="#092235" stroke="#96dce4" stroke-width="2"/>`:''}
      <path transform="translate(310 ${y(last.alt)})" d="M-4-4 4 4M-4 4 4-4" stroke="#ffc27a" stroke-width="2.6"/>
    </svg>
  </div>`
}
function choices(f:Flight){
  const names:Record<ControlMode,string>={manual:'',cruise:'針路・高度・速度',hover:'減速して静止',tour:'青ヶ島を右回り',route:f.goal.label+'へ着陸'}
  return (Object.keys(MODES) as ControlMode[]).map(id=>row(id,MODES[id][1],MODES[id][0],names[id],
    f.grounded&&(id==='hover'||id==='cruise'),f.mode===id)).join('')+
    '<h3>機体</h3>'+row('gear','CircleDot','脚',f.gearDown?'展開':'収納',f.grounded||f.agl<6)+
    row('engine','Power','エンジン',f.engine?'ON':'OFF',!f.grounded)+
    '<p>巡航保持は地形に合わせて上昇します。開始時の前進速度が毎秒4 m未満ならホバーになります。</p>'
}
function content(id:Panel,p:Preferences,w:Conditions,f:Flight,view:View,tab:HelpTab,lights:boolean){
  switch(id){
    case 'pause': return `<button class="go wide" data-act="resume">${ico('Play')} 飛行を続ける</button>`+
        row('map','Map','航路図',f.goal.label+'　'+distance(f.range))+row('photo','Camera','フォトモード')+
        row('time','Clock','時刻',localTime(w.hour))+row('weather',skyIcon(w.sky,w.hour),'天候',skies[w.sky].name)+
        row('controls','Gamepad2','操作方法')+row('options','Settings2','設定')+row('restart','RotateCcw','出発地点に戻る')+row('quit','Home','タイトルへ')
    case 'locations':return chart(f,p.departure,false)
    case 'map':return chart(f,p.departure,true)+row('route','Route','自動航行',f.mode==='route'?'解除':f.goal.label+'へ着陸')+
      '<p>自動航行中に目的地を選ぶと進路が変わります。目的地から20 m未満の地上で自動航行を開始すると、もう一方の島へ向かいます。</p>'
    case 'weather':return conditions(w)
    case 'wind':return windDial(w)
    case 'time':return sundial(w)
    case 'controls':return howTo(tab,p.touchLayout)
    case 'payload':return payload(p,f)
    case 'options':return '<h3>タッチ操作</h3>'+options('layout',TOUCH_LAYOUTS,p.touchLayout)+
      `<div class="pad-diagram">${sticks(p.touchLayout,'diagram')}</div>`+
      '<h3>描画品質</h3>'+options('quality',GRAPHICS,p.graphics)+'<h3>操縦補正</h3>'+options('response',ASSIST,p.assist)+
      '<h3>画面の速度・高度の単位</h3>'+options('metric',[['1','km/h  /  m'],['0','kt  /  ft']],Number(p.metric))+
      range('volume','音量',0,100,1,p.volume,'%')+toggle('mute','サウンド',!p.muted)+
      toggle('reduce','カメラの揺れを抑える',p.reducedMotion)+toggle('auto-center','視点を自動で戻す',p.autoCenter)+
      row('credits','Info','クレジット')+'<p>保存が許可されている場合、このブラウザに設定と出発・搭乗条件が残ります。</p>'
    case 'cameras':return cabins(view)
    case 'assist':return choices(f)+toggle('lights','灯火',lights)
    case 'credits':return credits
    case 'quit':case 'restart':return `<div class="confirm">${ico(id==='quit'?'Home':'RotateCcw')}<span>現在のフライトは終了します</span></div>
      <button class="go wide" data-act="confirm-${id}">${id==='quit'?'タイトルへ':'最初から飛ぶ'}</button>`
    case 'crash':return profile(f)+
      (f.checkpoint?row('recover','RotateCcw','直前の安定飛行','高度 '+Math.round(f.checkpoint.pos.y*(p.metric?1:3.28084))+(p.metric?' m':' ft')):'')+
      row('confirm-restart','MapPin','出発地点',startLabel(f.start))+row('confirm-quit','Home','タイトルへ')+
      (f.checkpoint?'<p>安定飛行への復帰では天候を維持し、飛行中は巡航保持またはホバーで再開します。</p>':'')
  }
}
export function panel(id:Panel,p:Preferences,w:Conditions,f:Flight,view:View,tab:HelpTab,lights:boolean) {
  const preview=['weather','time','wind'].includes(id)
  const confirm=preview||id==='locations'||id==='payload'
  const buttons=confirm?`<footer><button class="cancel" data-act="back">取消</button><button class="go" data-act="apply">${ico('Check')} 決定</button></footer>`:''
  return `<div class="surround ${preview?'preview':''} ${id==='crash'?'impact':''}">
    <div class="scrim" data-act="back"></div>
    <section role="dialog" aria-modal="true" aria-label="${HEADINGS[id]}" data-panel="${id}">
      <header><h2>${HEADINGS[id]}</h2>${id!=='crash'?iconButton('back','戻る','X'):''}</header>
      <div class="panel-body">${content(id,p,w,f,view,tab,lights)}</div>${buttons}
    </section>
  </div>`
}
