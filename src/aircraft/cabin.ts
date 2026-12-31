import * as T from 'three'
import {ROWS,SEAT_X} from '../sim/load'
import {add,box,cable,drawTexture,finish,ink,join,oval,rod} from './parts'
import {clamp,DEG,degrees,localTime,pad} from '../sim/weather'
import type { Flight } from '../sim/flight'
import type { Weather } from '../sim/weather'

const kts=1.943844,feet=3.28084
type Context=CanvasRenderingContext2D
function label(c:Context,s:string,x:number,y:number,size=16,color='#effdff',align:CanvasTextAlign='center'){
  c.fillStyle=color
  c.font='600 '+size+'px ui-monospace, monospace'
  c.textAlign=align
  c.textBaseline='middle'
  c.fillText(s,x,y)
}
function line(c:Context,x:number,y:number,x2:number,y2:number,color='#e9faff',width=2){
  c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke()
}
/** Copy the values, because the flight and weather keep changing until the
 * displays are painted. */
function read(f:Flight,w:Weather){
  return {
    bank:f.bank,pitch:f.pitch,heading:f.heading,bearing:f.bearing,
    indicatedSpeed:f.indicatedSpeed,groundSpeed:f.groundSpeed,
    altitude:f.position.y,radioAltitude:f.agl-f.frame.datumHeightM.radioAltimeter,
    mode:f.mode,destination:f.destination,range:f.range,
    fuel:f.fuel,rotorSpeedRatio:f.rotorSpeedRatio,hour:w.config.hour,
  }
}
type Readings=ReturnType<typeof read>
function pfd(c:Context,r:Readings) {
  c.save()
  c.beginPath();c.rect(9,39,364,350);c.clip()
  c.translate(191,207)
  c.rotate(-r.bank)
  c.translate(0,clamp(r.pitch/DEG*5,-102,102))
  c.fillStyle='#3175b3';c.fillRect(-370,-370,740,370)
  c.fillStyle='#81532b';c.fillRect(-370,0,740,370)
  for(let n=-5;n<=5;n++){
    const l=n===0?370:n%2?34:55
    line(c,-l,n*25,l,n*25)
    if(n&&n%2===0)label(c,''+Math.abs(n*5),-72,n*25,15)
  }
  c.restore()
  const yellow='#ffcc64'
  line(c,136,205,172,205,yellow,5);line(c,209,205,245,205,yellow,5)
  line(c,181,210,191,200,yellow,4);line(c,191,200,201,210,yellow,4)
  for(const side of [-1,1]){
    const x=side===-1?42:340
    c.fillStyle='#17293bd8';c.fillRect(x-32,66,64,284)
    const value=side===-1?r.indicatedSpeed*kts:r.altitude*feet
    const tick=side===-1?10:100
    for(let i=-4;i<=4;i++){
      const n=(Math.floor(value/tick)+i)*tick
      const y=205+(value-n)/tick*37
      if(n<0||y<69||y>346)continue
      label(c,''+n,x,y,15)
      line(c,x-side*29,y,x-side*23,y)
    }
    c.fillStyle='#081019';c.fillRect(x-37,187,74,37)
    c.strokeStyle='#dcf8ff';c.strokeRect(x-37,187,74,37)
    label(c,''+Math.round(value),x,207,22,'#bafca5')
  }
  label(c,pad(degrees(r.heading),3)+'°',191,370,22)
  label(c,'IAS',42,22,16,'#91f6fb')
  label(c,r.mode.toUpperCase(),191,22,16,'#89f7b0')
  label(c,'ALT',338,22,16,'#91f6fb')
  label(c,'RA  '+Math.max(0,Math.round(r.radioAltitude*feet)),191,417,21,yellow)
}
function navigation(c:Context,r:Readings){
  c.save()
  c.translate(192,207)
  c.rotate(-r.heading)
  for(let j=0;j<2;j++){
    c.beginPath();c.arc(0,0,153-j*73,0,Math.PI*2);c.strokeStyle='#789196';c.lineWidth=1.3;c.stroke()
  }
  for(let i=0;i<72;i++){
    line(c,0,-153,0,i%2?-147:-142,'#eef7ff',1.5)
    if(i%6===0)label(c,['N','3','6','E','12','15','S','21','24','W','30','33'][i/6],0,-127,16)
    c.rotate(5*DEG)
  }
  c.rotate(r.bearing)
  line(c,0,-146,0,120,'#f187e9',3.5)
  line(c,-8,-128,0,-143,'#f187e9',3.5)
  line(c,8,-128,0,-143,'#f187e9',3.5)
  c.restore()
  line(c,192,183,192,229,'#ffd479',5)
  line(c,170,202,214,202,'#ffd479',5)
  line(c,183,225,201,225,'#ffd479',4)
  label(c,'GS '+Math.round(r.groundSpeed*kts),12,22,17,'#a6f6bc','left')
  label(c,pad(degrees(r.heading),3)+'°',192,24,24)
  label(c,localTime(r.hour),369,22,17,'#b6efff','right')
  label(c,r.destination==='aoga'?'AOGASHIMA':'HACHIJO',13,388,18,'#cfaff2','left')
  label(c,(r.range/1000).toFixed(1)+' KM',370,388,18,'#cfaff2','right')
  label(c,'FUEL '+Math.round(r.fuel)+' KG',12,425,17,'#96e2ec','left')
  label(c,'NR '+Math.round(r.rotorSpeedRatio*100)+'%',369,425,17,'#96e2ec','right')
}
export class Cabin {
  readonly root=new T.Group()
  private readonly map=drawTexture(1536,448,()=>{},2)
  private readonly trim=finish(0x273341,.72)
  private readonly dash=finish(0x111c29,.68)
  private readonly edge=finish(0x72828f,.53)
  private readonly leather=finish(0x364957,.68)
  private readonly stitches=finish(0x9f9080,.61)
  private readonly light=ink(0xffd6a1)
  private readonly controls:T.Group[]=[]
  private lastTime=-1
  private unpainted?:Readings
  constructor(){
    const g=this.root,trim=this.trim,dash=this.dash,edge=this.edge
    box(g,trim,[0,-.905,-.183],[1.91,.087,5.4],.031)
    box(g,trim,[0,.693,-.046],[1.84,.106,4.14],.04)
    box(g,trim,[0,.063,1.94],[2.118,1.62,.139],.031)
    box(g,dash,[0,.572,-2.02],[.94,.11,1.186],.04)
    for(let n=0;n<3;n++)for(let m=0;m<9;m++){
      box(g,n===1&&m%3===0?this.light:edge,[(m-4)*.082,.506,-2.20+.13*n],[.031,.024,.064])
    }
    for(const s of [-1,1]){
      box(g,trim,[s*1.047,-.468,.098],[.104,.368,3.46],.03)
      box(g,edge,[s*1.041,.525,.188],[.081,.072,3.83],.031)
      box(g,edge,[s*1.034,-.304,-.28],[.095,.056,2.61],.018)
      for(const z of [-1.686,-.935,-.108,.72]){
        box(g,trim,[s*1.066,.117,z],[.079,.81,.074],.023)
        box(g,this.light,[s*.74,.602,z],[.051,.022,.36],.01)
        box(g,dash,[s*.74,.632,z],[.101,.06,.5],.021)
      }
      cable(g,dash,[[s*.934,-.339,-2.53],[s*.846,.086,-2.406],[s*.689,.49,-2.269],[s*.41,.595,-2.11]],.047)
      rod(g,edge,[s*.907,-.84,-1.696],[s*.95,.542,-1.696],.047)
      this.seat(.506*s,-1.93,true)
      for(const z of ROWS)this.seat(SEAT_X*s,z)
      const cyclic=new T.Group()
      cyclic.position.set(.509*s,-.809,-2.399)
      rod(cyclic,edge,[0,0,0],[0,.389,-.16],.023)
      rod(cyclic,dash,[0,.35,-.15],[0,.436,-.15],.039)
      box(cyclic,dash,[0,.435,-.15],[.12,.11,.09],.032)
      oval(cyclic,ink(0xdd392b),[0,.449,-.102],[.018,.018,.017],8)
      this.controls.push(cyclic)
    }
    for(const z of ROWS)this.seat(0,z)
    box(g,dash,[0,-.514,-2.963],[1.706,.742,.283],.096)
    box(g,dash,[0,-.132,-2.932],[1.695,.061,.381],.022)
    box(g,dash,[0,-.743,-2.059],[.303,.421,1.5],.038)
    // Coaming, glareshield edge and annunciators.
    box(g,trim,[0,-.143,-2.746],[1.653,.023,.026],.009)
    box(g,dash,[0,-.095,-2.913],[.43,.082,.176],.019)
    for(let i=0;i<8;i++){
      const x=(i-3.5)*.048
      box(g,trim,[x,-.098,-2.825],[.042,.047,.016],.004)
      box(g,i===2||i===6?ink(0x80eed4):edge,[x,-.093,-2.815],[.028,.007,.003])
    }
    for(const s of [-1,1]){
      for(let n=0;n<5;n++){
        box(g,dash,[s*(.316+n*.084),-.102,-2.81],[.077,.014,.057],.006)
        rod(g,trim,[s*(.316+n*.084),-.111,-2.843],[s*(.316+n*.084),-.111,-2.783],.018)
        box(g,edge,[s*(.316+n*.084),-.108,-2.783],[.003,.014,.003])
      }
      for(const z of [-1.686,-.935,-.108,.72]){
        for(let i=0;i<3;i++){
          const h=.438-i*.296
          rod(g,edge,[s*1.022,h,z],[s*1.031,h,z],.009,.009,10)
          box(g,dash,[s*1.021,h,z],[.002,.002,.011])
        }
      }
      rod(g,dash,[s*.937,-.393,-.08],[s*1.042,-.347,-.08],.024)
      rod(g,edge,[s*.937,-.393,-.08],[s*.937,-.393,.12],.016)
    }
    const displays=new T.MeshBasicMaterial({map:this.map})
    for(let i=0;i<4;i++){
      const x=(i-1.5)*.389
      box(g,trim,[x,-.397,-2.813],[.38,.483,.076],.028)
      const face=new T.PlaneGeometry(.337,.403)
      const uv=face.getAttribute('uv')
      for(let v=0;v<uv.count;v++)uv.setX(v,(uv.getX(v)+i)/4)
      add(g,face,displays,x,-.39,-2.769)
      for(const side of [-1,1]){
        rod(g,dash,[x+side*.153,-.62,-2.808],[x+side*.153,-.62,-2.728],.026)
        for(let j=0;j<5;j++){
          box(g,edge,[x+side*.178,-.25-j*.066,-2.769],[.012,.019,.012])
        }
      }
    }
    for(let row=0;row<8;row++)for(let col=0;col<4;col++){
      box(g,col===row?this.light:edge,[(col-1.5)*.061,-.526,-2.616+row*.091],[.037,.028,.06],.006)
    }
    join(g)
    // Called only when the displays pass the view culling of the main scene.
    // Shadow maps use onBeforeShadow instead.
    const screens=g.children.find(o=>o instanceof T.Mesh&&o.material===displays)!
    screens.onBeforeRender=()=>this.paint()
    g.add(...this.controls)
  }
  private seat(x:number,z:number,pilot=false){
    const group=this.root,w=pilot?.484:.451
    box(group,this.dash,[x,-.69,z],[w-.061,.31,.359],.043)
    box(group,this.leather,[x,-.517,z-.127],[w,.134,.51],.059)
    box(group,this.leather,[x,-.201,z+.091],[w,.681,.136],.064).rotation.x=.117
    box(group,this.leather,[x,.204,z+.121],[w*.737,.23,.141],.061)
    for(const s of [-1,1]){
      box(group,this.trim,[x+s*w*.46,-.305,z-.127],[.044,.06,.427],.017)
      rod(group,this.stitches,[x+s*w*.393,-.411,z-.006],[x+s*w*.393,.095,z+.051],.004)
      box(group,this.trim,[x+s*w*.331,-.211,z+.003],[.038,.51,.031]).rotation.x=.11
    }
  }
  update(f:Flight,w:Weather) {
    for(const c of this.controls)c.rotation.set(-f.inputs.forward*.2,0,-f.inputs.right*.22)
    if(Math.abs(this.lastTime-f.simTime)<.075)return
    const first=this.lastTime<0
    this.lastTime=f.simTime
    this.unpainted=read(f,w)
    // The first paint is much slower than the rest. Get it over with on
    // entering the cabin, not when the player turns to the displays.
    if(first)this.paint()
    this.light.color.setHex(w.daylight>.72?0xc0cdd4:0xffd19d)
  }
  private paint(){
    const r=this.unpainted
    if(!r)return
    this.unpainted=undefined
    const c=(this.map.image as HTMLCanvasElement).getContext('2d')!
    c.fillStyle='#081722';c.fillRect(0,0,1536,448)
    for(let i=0;i<4;i++){
      c.save()
      c.translate(i*384,0)
      if(i===1||i===2)navigation(c,r)
      else pfd(c,r)
      c.restore()
    }
    this.map.needsUpdate=true
  }
}
