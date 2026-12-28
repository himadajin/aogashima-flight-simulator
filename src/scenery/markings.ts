import type {Site,Paint} from './site'
import {circle, stripe, text} from './site'
import {random} from '../graphics/atmosphere'
import {DEG} from '../sim/weather'

const ivory='#e8e6d6',yellow='#eeb83e',pitch='#43494b'
function joints(c:Paint,x:number,z:number,w:number,h:number,grid:number){
  const rng=random(836)
  c.save()
  c.beginPath();c.rect(x,z,w,h);c.clip()
  for(let j=0;j<h/grid;j++){
    for(let i=0;i<w/grid;i++){
      const u=x+i*grid,v=z+j*grid
      const k=Math.round(140+rng()*18)
      c.fillStyle='rgb('+k+','+(k+1)+','+(k-2)+')';c.fillRect(u,v,grid+.02,grid+.02)
      c.strokeStyle='#424741c7';c.lineWidth=.053
      c.strokeRect(u,v,grid,grid)
      c.strokeStyle='#c1c2b9';c.lineWidth=.032
      c.strokeRect(u+.078,v+.078,grid-.156,grid-.156)
      for(let s=0;s<4;s++){
        const a=u+.12+(s%2)*(grid-.24),b=v+.12+Math.floor(s/2)*(grid-.24)
        c.fillStyle='#4947457a';c.fillRect(a,b,.066,.066)
      }
    }
  }
  c.restore()
}

/** 34 x 54 m apron, north-up lettering coordinates measured in the ortho image. */
export function aogaPaint(site:Site){
  site.surface(0,0,34.4,54.5,1024,2048,c=>{
    joints(c,-17.2,-27.25,34.4,54.5,4.3)
    c.strokeStyle=ivory;c.lineWidth=.2
    c.strokeRect(-16.84,-15.45,33.68,30.9)
    c.fillStyle='#4f8476';c.beginPath();c.arc(0,0,10,0,Math.PI*2);c.fill()
    circle(c,0,0,11.06,ivory,3.16)
    circle(c,0,0,4.43,ivory,.47)
    c.save()
    c.rotate(-Math.PI/2)
    for(const s of [-1,1]){c.fillStyle=ivory;c.fillRect(s*1.28-.25,-2.14,.50,4.28)}
    c.fillRect(-1.26,-.267,2.52,.534)
    c.restore()
    const letters='AOGASHIMA'
    for(const a of [0,Math.PI]){
      for(let i=0;i<letters.length;i++){
        const angle=a+(i-4)*.232
        text(c,letters[i],11.05*Math.sin(angle+Math.PI/2),-11.05*Math.cos(angle+Math.PI/2),2.71,'#485651',angle+Math.PI/2,900)
      }
    }
    // Worn edges, expansion cuts through the painted ring and aggregate peeking through.
    const rng=random(9154)
    for(let i=0;i<42000;i++){
      const x=rng()*26-13,z=rng()*26-13
      if(x*x+z*z>159)continue
      c.fillStyle=i%2?'#757b752c':'#35383535'
      c.fillRect(x,z,.012+rng()**4*.085,.017+rng()**5*.186)
    }
    for(let i=0;i<9;i++)stripe(c,[[-17.2+4.3*i,-13],[-17.2+4.3*i,13]],'#20202855',.042)
    for(let i=3;i<10;i++)stripe(c,[[-13,-27.25+4.3*i],[13,-27.25+4.3*i]],'#20202855',.042)
    for(const s of [-1,1]){
      c.fillStyle='#202e32'
      c.fillRect(-.7,s*19-.7,1.4,1.4)
      for(let i=0;i<11;i++)stripe(c,[[-.67+i*.131,s*19-.66],[-.67+i*.131,s*19+.66]],'#9fadae',.045)
      for(const t of [-1,1])circle(c,14.4*t,s*13.3,.176,'#ddd7c7',.08)
    }
  })
  site.surface(17,34,14,15,512,512,c=>joints(c,10,26.5,14,15,3.52),false,.024)
  site.surface(23.8,22.2,6.6,6.6,256,256,c=>{
    circle(c,23.8,22.2,2.19,'#d5d6c5',.63)
    circle(c,23.8,22.2,1.77,'#716d6a',3.51)
  })
}
function lightbar(c:Paint,x:number){
  c.fillStyle=ivory
  for(let i=-6;i<=6;i++)if(i)c.fillRect(x,Math.sign(i)*(Math.abs(i)*2.63-.3)-.95,31.5,1.9)
}

export function hachiPaint(site:Site){
  // The taxiway centre is local X=0, the runway midpoint lies about 221 m to the east.
  // Service road, apron equipment area and the parking decks on the high side.
  site.surface(24,-66.5,292,32,2048,256,c=>{
    c.fillStyle='#555c60';c.fillRect(-122,-82.5,292,32)
    c.fillStyle='#656c6e';c.fillRect(-122,-62,292,5.7)
    for(let x=-96;x<156;x+=4.5)stripe(c,[[x,-62],[x,-54]],'#c5ccc5',.11)
    stripe(c,[[-122,-53],[170,-53]],'#f5dfaf',.15)
    c.setLineDash([2,1.4]);stripe(c,[[-122,-64],[170,-64]],'#e0e0dd',.13)
  },true)
  site.surface(4,-137.3,201,48,2048,512,c=>{
    c.fillStyle='#4a5256';c.fillRect(-97,-162,202,50)
    for(const z of [-157,-145,-132,-121]){
      for(let x=-89;x<92;x+=2.98){
        if(Math.abs(x+12)<6||Math.abs(x-52)<6)continue
        stripe(c,[[x,z+4.8],[x,z],[x+2.98,z]],'#babcbe',.104)
      }
    }
    for(let i=-6;i<=6;i++)stripe(c,[[-14,-139+i*.61],[-10,-139+i*.61]],'#dce0df',.3)
  },true)
  const axis=159
  for(const sign of [-1,1]){
    site.surface(221+sign*530,axis,1061.4,45.6,4096,256,c=>{
      const left=sign<0?-839:221
      c.fillStyle=pitch;c.fillRect(left-.8,axis-22.8,1062,45.6)
      c.save()
      c.translate(221+sign*1000,axis)
      if(sign>0)c.rotate(Math.PI)
      c.fillStyle='#4b5050'
      c.fillRect(-60,-22.6,60,45.2)
      for(const x of [-55,-28]){
        stripe(c,[[x+13,-18],[x,0],[x+13,18]],yellow,.73)
      }
      for(const side of [-1,1]){
        stripe(c,[[0,side*21.4],[1000,side*21.4]],ivory,.67)
        c.fillStyle=ivory
        c.fillRect(310,side*10.75-3.2,52,6.4)
        for(const x of [141,450,590]){
          for(let k=0;k<(x>400?1:2);k++)c.fillRect(x,side*(9+3.3*k)-.86,20,1.72)
        }
        for(let j=0;j<21;j++){
          const rng=random(3342*j+125)
          c.strokeStyle='#13161b0a';c.lineWidth=1.48
          c.beginPath();c.moveTo(136,side*(2.5+rng()*3))
          c.quadraticCurveTo(310,side*(1.9+rng()*4.5),547,side*(2.4+rng()*2.1));c.stroke()
        }
      }
      lightbar(c,6)
      text(c,sign<0?'08':'26',58,0,21,ivory,90*DEG,700)
      for(let x=86;x<985;x+=53)stripe(c,[[x,0],[x+29,0]],ivory,.7)
      stripe(c,[[2,-21.4],[2,21.4]],ivory,1.57)
      c.restore()
    },true)
  }
  site.surface(0,77.5,133,164,1536,2048,c=>{
    c.fillStyle='#505454'
    c.beginPath();c.moveTo(-56,0);c.lineTo(-56,49)
    c.quadraticCurveTo(-13,49,-13,80);c.lineTo(-13,106)
    c.quadraticCurveTo(-13,137,-53,137)
    c.lineTo(53,137);c.quadraticCurveTo(13,137,13,106)
    c.lineTo(13,80);c.quadraticCurveTo(13,49,56,49);c.lineTo(56,0);c.fill()
    c.strokeStyle=yellow;c.lineWidth=.22
    for(const s of [-1,1]){
      c.beginPath();c.moveTo(s*35,48);c.bezierCurveTo(s*3,51,0,61,0,82)
      c.lineTo(0,118);c.quadraticCurveTo(0,150,s*32,157);c.stroke()
      const outer=12.1*s
      stripe(c,[[outer,71],[outer,112]],yellow,.23)
      for(const z of [75,94,107])stripe(c,[[outer,z],[9*s,z]],yellow,.4)
    }
    for(let i=0;i<4;i++){
      if(i>1)c.setLineDash([.78,.43])
      stripe(c,[[-12,71+i*.6],[12,71+i*.6]],yellow,.22)
    }
  },true,.022)
  site.surface(.25,-1,182,105,2048,1536,c=>{
    joints(c,-91,-54,182,106,7.5)
    c.clearRect(-45,22,90,31)
    c.strokeStyle=yellow;c.lineWidth=.22
    c.strokeRect(-89.5,-35,179.5,84.8)
    c.fillStyle='#1e272b66';c.fillRect(-91,-54,182,18)
    for(let i=0;i<18;i++)stripe(c,[[-89+i*9.9,-53],[-89+i*9.9,-38]],'#e0e3da55',.073)
    for(const s of [-1,1]){
      const x=s*31
      stripe(c,[[x,-24],[x,16],[s*36,24]],yellow,.23)
      for(const t of [-1,1]){
        stripe(c,[[x-1.2,-20+t*1.5],[x+1.2,-20+t*1.5]],yellow,.19)
      }
      text(c,s<0?'1':'2',x+3,16,2.3,yellow,Math.PI)
    }
    stripe(c,[[-82,-31],[-67,-31],[-67,-12]],yellow,.24)
    stripe(c,[[77,-32],[77,-21]],yellow,.22)
    stripe(c,[[75.6,-27],[78.4,-27]],yellow,.22)
    text(c,'H',80,-27,1.52,yellow,Math.PI)
    for(const x of [-58,-2,60]){
      c.fillStyle='#4a5256'
      c.fillRect(x,-36,1.3,.7)
      for(let a=0;a<13;a++)stripe(c,[[x+a*.1,-36],[x+a*.1,-35.3]],'#939895',.038)
    }
  },false,.035)
}
