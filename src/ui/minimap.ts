import type {Flight} from '../sim/flight'
import {clamp} from '../sim/weather'
import {GRIDS,type Island} from '../world/terrain'

const islands=(Object.keys(GRIDS) as Island[]).map(id=>{
  const {x,z,step,cols,rows}=GRIDS[id]
  return {id,west:x,north:z,width:(cols-1)*step,x:x+(cols-1)*step/2,z:z+(rows-1)*step/2}
})
const CLOSEST=3000
/** Metres from the aircraft to the rim. Keep the nearest island in sight. */
export function minimapRange(x:number,z:number){
  return Math.max(CLOSEST,1.2*Math.min(...islands.map(i=>Math.hypot(i.x-x,i.z-z))))
}

type Relief={paths:Path2D[];units:number}
const relief:Partial<Record<Island,Relief>>={}
let requested=false
/** Take the contours from the chart so their line width can stay constant on screen. */
function loadRelief(){
  if(requested)return
  requested=true
  for(const {id} of islands)fetch(`geo/${id}-chart.svg`).then(async r=>{
    if(!r.ok)throw new Error(`${r.status} ${r.url}`)
    const svg=new DOMParser().parseFromString(await r.text(),'image/svg+xml')
    relief[id]={
      paths:Array.from(svg.querySelectorAll('path'),p=>new Path2D(p.getAttribute('d')!)),
      units:Number(svg.documentElement.getAttribute('viewBox')!.split(' ')[2]),
    }
  }).catch(e=>{
    // Flying on without the outline is fine. The next flight asks again.
    requested=false
    console.warn(e)
  })
}

export const minimap=`<button class="minimap" data-act="map" aria-label="航路図を開く">
  <span id="minimap-turn"><canvas></canvas><b>N</b></span>
  <svg viewBox="-12 -12 24 24" aria-hidden="true"><path d="M0 -10 6 6 0 3 -6 6Z" fill="#fff" stroke="#061e36"/></svg>
</button>`

/** The canvas stays north up and is painted only after visible movement.
 * Turning with the aircraft costs a single transform. */
export class Minimap {
  private readonly turn=document.getElementById('minimap-turn')!
  private readonly canvas=this.turn.querySelector('canvas')!
  private readonly ctx=this.canvas.getContext('2d')
  private size=0
  private painted=''
  constructor(private readonly flight:Flight){
    loadRelief()
    // The size is zero while a camera view hides the map.
    new ResizeObserver(([entry])=>{
      this.size=entry.contentRect.width
      this.painted=''
      this.paint()
    }).observe(this.canvas)
  }
  rotate(){
    if(this.size)this.turn.style.transform=`rotate(${-this.flight.heading}rad)`
  }
  paint(){
    const {ctx,size,flight:f}=this
    if(!ctx||!size)return
    const {x,z}=f.position,radius=size/2
    const range=minimapRange(x,z),scale=radius/range
    const key=[f.destination,Object.keys(relief).length,Math.round(x*scale*4),Math.round(z*scale*4),Math.round(Math.log(range)*200)].join()
    if(key===this.painted)return
    this.painted=key
    const density=Math.min(devicePixelRatio,2),pixels=Math.round(size*density)
    if(this.canvas.width!==pixels)this.canvas.width=this.canvas.height=pixels
    const base=()=>ctx.setTransform(density,0,0,density,pixels/2,pixels/2)
    base()
    ctx.clearRect(-radius,-radius,size,size)
    ctx.fillStyle='#bce5e5'
    ctx.strokeStyle='#b8f4ff'
    ctx.lineJoin='round'
    for(const island of islands){
      const land=relief[island.id]
      if(!land)continue
      const unit=scale*island.width/land.units
      ctx.translate((island.west-x)*scale,(island.north-z)*scale)
      ctx.scale(unit,unit)
      land.paths.forEach((path,level)=>{
        ctx.globalAlpha=level?.09:.24
        ctx.fill(path)
        // Contours would merge into a blot once the island is small.
        if(level&&range>CLOSEST*2.5)return
        ctx.globalAlpha=level?.3:.9
        ctx.lineWidth=(level?.7:1.2)/unit
        ctx.stroke(path)
      })
      base()
    }
    ctx.globalAlpha=1
    const dx=(f.goal.x-x)*scale,dz=(f.goal.z-z)*scale,length=Math.hypot(dx,dz)
    const k=clamp((radius-11)/Math.max(length,.001),0,1)
    ctx.lineWidth=1
    ctx.strokeStyle='#c3f1fc'
    ctx.setLineDash([3,3])
    ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(dx*k,dz*k);ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle='#ffc27a'
    ctx.strokeStyle='#453e2e'
    ctx.beginPath();ctx.arc(dx*k,dz*k,4,0,2*Math.PI);ctx.fill();ctx.stroke()
  }
}
