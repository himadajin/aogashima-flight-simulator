import type {TouchLayout} from '../player/options'

export const padName={left:'左パッド',right:'右パッド'}
export const padSides={
  game:{move:'left',lift:'right'},
  drone:{move:'right',lift:'left'},
} as const

// The diagram uses the same markings as the live pads, without input targets.
export function sticks(layout:TouchLayout,mode:'flight'|'photo'|'diagram'='flight'){
  const {move}=padSides[layout]
  return (['left','right'] as const).map(side=>{
    const moving=side===move
    const [up,right,down,left]=moving?['前進','右','後退','左']:['上昇','右旋','下降','左旋']
    const action=moving?(mode==='photo'?'カメラを移動':'前後左右に傾ける'):'昇降と旋回'
    const target=mode==='diagram'?'':`data-stick="${side}" data-axis="${moving?'move':'lift'}"`
    const pad=`<div class="stick" ${target} role="img" aria-label="${padName[side]}　${action}">
    <svg viewBox="0 0 120 120" fill="none" stroke="currentColor" class="gate" aria-hidden="true">
      <circle cx="60" cy="60" r="45" opacity=".72"/>
      <path d="M60 15v11m0 68v11M15 60h11m68 0h11" stroke-width="2"/>
      <path d="M56 19l4-4 4 4m-8 82 4 4 4-4M19 56l-4 4 4 4m82-8 4 4-4 4"/>
    </svg>
    <i></i>
    <span>${up}</span><span>${right}</span><span>${down}</span><span>${left}</span>
    </div>`
    return mode==='diagram'?`<div>${pad}<b>${padName[side]}</b></div>`:pad
  }).join('')
}
