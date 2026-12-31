import type {Action} from '../player/actions'
import {ico,iconButton,mark,skyIcon} from './symbols'
import type {Preferences} from '../player/options'
import {localTime,skies} from '../sim/weather'
import {STARTS} from '../sim/flight'
import {cabinLoad} from '../sim/load'

/** Whether the departure button has been pressed before the world is complete. */
export type Readiness='idle'|'waiting'|'failed'
const departure=(progress:number):Record<Readiness,string>=>({
  idle:'フライト開始 '+ico('ChevronsRight'),
  waiting:'<span>読み込み中</span><progress class="load-progress" value="'+progress+'" aria-label="読み込み"></progress>',
  failed:ico('RotateCcw')+' 再読み込み',
})

export function title(p:Preferences,readiness:Readiness='idle',progress=0){
  const w=p.weather,spot=STARTS[p.departure],north=spot.destination==='hachi'
  const timeIcon=w.hour<5||w.hour>19?'Moon':w.hour<8?'Sunrise':w.hour>17?'Sunset':'Sun'
  const field=(id:Action,icon:string,label:string,value:string)=>`
    <button data-act="${id}" class="field ${id}" aria-haspopup="dialog">
      <span class="insignia">${icon}</span>
      <span class="label">
        <small>${label}</small>
        <span class="field-value"><strong>${value}</strong>${ico('ChevronDown')}</span>
      </span>
    </button>`
  return `
    <div class="title-fade"></div>
    <header class="topline">
      <div class="route-title">${mark}<span>${north?'青ヶ島':'八丈島'}<i></i>${north?'八丈島':'青ヶ島'}</span></div>
      <nav aria-label="メニュー">
        ${iconButton('mute',p.muted?'音をオン':'音をオフ',p.muted?'VolumeX':'Volume2')}
        ${iconButton('controls','操作方法','Gamepad2')}
        ${iconButton('options','設定','Settings2')}
        ${document.fullscreenEnabled?iconButton('fullscreen',document.fullscreenElement?'全画面を終了':'全画面',document.fullscreenElement?'Minimize':'Maximize'):''}
      </nav>
    </header>
    <div class="wordmark">
      <h1>AOGASHIMA</h1>
      <div class="subtitle">FLIGHT SIMULATOR</div>
      <p>Beyond the clouds</p>
    </div>
    <div class="departure">
      <div class="ticket">
        ${field('locations',ico('MapPin'),'出発地点',spot.label+(spot.distanceLabel?' <span>'+spot.distanceLabel+'</span>':''))}
        ${field('time',ico(timeIcon),'時刻',localTime(w.hour))}
        ${field('weather',ico(skyIcon(w.sky,w.hour)),'天候',skies[w.sky].name)}
        ${field('wind','<i class="needle" style="transform:rotate('+((w.windFrom+180)%360)+'deg)">'+ico('Navigation2')+'</i>','風',w.windSpeed+' <span>m/s</span>')}
        <button class="go" data-act="depart" aria-busy="${readiness==='waiting'}">${departure(progress)[readiness]}</button>
      </div>
      <div class="under">
        <button class="machine" data-act="payload" aria-label="搭乗設定 AW139 乗客${cabinLoad(p.seats).count}名">${ico('Helicopter')} <span>AW139</span><i></i>${ico('Users')}<span>${cabinLoad(p.seats).count}</span>${ico('ChevronRight')}</button>
        <button class="sources" data-act="credits">${ico('Info')} クレジット</button>
      </div>
    </div>`
}
export const loading=`<div class="load">${mark}<progress class="load-progress" value="0" aria-label="読み込み"></progress><span>島と空を読み込み中</span></div>`
export function loadingFailed(reason:string){
  const el=document.querySelector<HTMLElement>('#ui')!
  el.innerHTML=`<div class="load">${mark}<b>起動できませんでした</b><span id="error"></span><button class="go" data-act="retry">${ico('RotateCcw')} 再試行</button></div>`
  el.querySelector('#error')!.textContent=reason
  el.querySelector('button')!.onclick=()=>location.reload()
}

export function renderInterrupted(reload:()=>void){
  const el=document.createElement('div')
  el.className='load'
  el.id='graphics-interruption'
  el.setAttribute('role','alert')
  el.innerHTML=`${mark}<b>3D描画の復帰を待っています</b><div class="bar"></div>
    <span>再開しない場合はタイトルから起動し直せます。</span>
    <button class="go" data-act="retry">${ico('RotateCcw')} 軽量画質で再起動</button>`
  el.querySelector('button')!.onclick=reload
  document.body.appendChild(el)
  return el
}
