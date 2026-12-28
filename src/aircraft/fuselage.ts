import * as T from 'three'
import { add, box, cable, drawTexture, finish, hull, loft, oval, prism, rod, type Section } from './parts'
import type { Atmosphere } from '../graphics/atmosphere'
import common from '../graphics/glsl/common.glsl?raw'

export const skin:Section[]=[
  [-4.405,.004,-.818,-.81,1],[-4.36,.24,-.914,-.723,1],
  [-4.23,.47,-1.012,-.603,1],[-3.97,.686,-1.084,-.512,1],
  [-3.56,.813,-1.14,-.454,.98],[-3.33,.879,-1.173,-.402,.96],
  [-3.19,.922,-1.188,-.282,.93],[-2.84,1.025,-1.219,.20,.89],
  [-2.49,1.086,-1.23,.547,.82],[-2.18,1.115,-1.231,.657,.74],
  [-1.83,1.14,-1.223,.736,.688],[-1.16,1.16,-1.206,.836,.637],
  [.4,1.16,-1.174,.875,.65],[1.58,1.125,-1.141,.801,.7],
  [2.24,1.05,-1.047,.753,.79],[2.94,.895,-.775,.694,.87],
  [3.82,.642,-.424,.617,.94],[4.65,.484,-.24,.59,1],
  [6.26,.346,-.034,.593,1],[7.11,.267,.057,.599,.96],
  [7.62,.185,.113,.629],[7.89,.014,.247,.482],
]

// This is a new livery. It keeps the island shuttle's blue underside and uses our own island marks.
function livery(side:number,inner=false){
  const size=inner?2048:4096
  return drawTexture(size,size/4,c=>{
    const k=size/12.8
    c.setTransform(k,0,0,-k,4.6*k,1.7*k)
    c.fillStyle=inner?'#aababe':'#f1f4f4'
    c.fillRect(-4.6,-1.5,12.8,3.2)
    function path(pts:number[][]){
      c.beginPath()
      for(const [a,b] of pts)c.lineTo(a,b)
    }
    function line(pts:number[][],color:string,width=.008){
      path(pts); c.lineWidth=width;c.strokeStyle=color;c.stroke()
    }
    function text(value:string,x:number,y:number,s:number,color:string,bold=700){
      c.save();c.translate(x,y);c.scale((side>0?-1:1)*.001,-.001)
      c.fillStyle=color;c.font=bold+' '+(s*1000)+'px "Helvetica Neue", Arial, sans-serif'
      c.textAlign='center';c.textBaseline='middle';c.fillText(value,0,0);c.restore()
    }
    const edge=[[-4.63,-.86],[-3.48,-.596],[-2.3,-.443],[2.1,-.416],[3.85,-.221],[6.8,.182],[8.2,.32]]
    const seam=inner?'#374451':'#657382'
    if(!inner){
      const fill=c.createLinearGradient(0,-1.28,0,-.4)
      fill.addColorStop(0,'#06265a');fill.addColorStop(.4,'#084589');fill.addColorStop(1,'#166ac1')
      path([...edge,[8.2,-1.55],[-4.61,-1.55]])
      c.fillStyle=fill;c.fill()
      line(edge,'#e8f0f4',.111)
      line(edge,'#d14143',.046)
      line(edge.map(([x,y])=>[x,y+.087]),'#1179bc',.035)
      for(const x of [-3.37,-1.63,1.3,2.97,3.77,4.86,5.93,7.15]){
        line([[x,-1.3],[x+.013,.96]],'#2c384652',.006)
        c.fillStyle='#17273259'
        for(let y=-1.1;y<.88;y+=.061)c.fillRect(x+.014,y,.009,.01)
      }
      for(const y of [-1.09,-.949,.65]){
        line([[-3.46,y],[2.55,y+.02]],'#14243a63',.006)
        for(let i=0;i<95;i++) {
          c.fillStyle='#13243455'
          c.fillRect(-3.46+i*.063,y+.015,.011,.012)
        }
      }
      for(const [x,y,w,h] of [[-2.6,-.91,.926,1.49],[-.94,-.884,1.71,1.5],[.82,-.27,1.15,.78],[1.99,-.61,.89,.91]]){
        c.beginPath();c.roundRect(x,y,w,h,.064);c.strokeStyle=seam;c.lineWidth=.012;c.stroke()
        c.strokeStyle='#fcfcfcb5';c.lineWidth=.004;c.stroke()
      }
      text('AOGASHIMA',-.076,-.638,.163,'#f8ffff')
      text('I S L A N D   S H U T T L E',-.081,-.774,.065,'#bedbea')
      text('AW139',2.51,.415,.119,'#354254')
      const emblems=['#0879af','#e9952f','#d04453']
      for(let j=0;j<3;j++){
        const x=4.026+j*.83,y=.175+j*.079
        c.fillStyle=emblems[j]
        c.beginPath();c.arc(x,y,.191-j*.011,0,Math.PI*2);c.fill()
        path([[x-.13,y-.033],[x-.04,y+.066],[x+.01,y],[x+.049,y+.031],[x+.13,y-.041]])
        c.fillStyle='#fafaf7';c.fill()
        line([[x-.1,y-.078],[x+.092,y-.078]],'#f2f4f7',.014)
      }
      // Latches, inspection panels and markings.
      for(const x of [-1.84,-.783,.934,2.27]){
        c.fillStyle='#182a42';c.beginPath();c.roundRect(x,-.338,.153,.048,.015);c.fill()
        line([[x+.01,-.314],[x+.133,-.314]],'#c0c7c9',.014)
      }
      for(const z of [-3.16,-1.36,.49,.94,2.34,3.33]){
        c.fillStyle='#eaac29';c.fillRect(z,-.88,.064,.027)
      }
    }
    const pane=(window:()=>void)=>{
      window()
      c.lineJoin='round'
      for(const [width,color] of (inner?[[.158,'#4f5964'],[.15,'#8394a0'],[.135,'#cfcdbe'],[.119,'#8c9aa3'],[.094,'#46515d'],[.087,'#29353e'],[.047,'#151d22'],[.02,'#091015']]:[[.1,'#6b7175'],[.082,'#151e28'],[.024,'#070f13']]) as [number,string][]){
        c.strokeStyle=color;c.lineWidth=width;c.stroke()
      }
      c.globalCompositeOperation='destination-out'
      c.fill()
      c.globalCompositeOperation='source-over'
    }
    pane(()=>{
      c.beginPath()
      c.moveTo(-3.28,-.37)
      c.lineTo(-2.688,-.352)
      c.quadraticCurveTo(-2.63,-.34,-2.604,-.26)
      c.lineTo(-2.31,.56);c.lineTo(-2.32,.9);c.lineTo(-3.27,.9);c.closePath()
    })
    pane(()=>{
      c.beginPath()
      c.moveTo(-2.49,-.293)
      c.lineTo(-2.222,.431)
      c.quadraticCurveTo(-2.201,.50,-2.125,.50)
      c.lineTo(-1.899,.51)
      c.quadraticCurveTo(-1.801,.51,-1.802,.395)
      c.lineTo(-1.814,-.262)
      c.quadraticCurveTo(-1.816,-.323,-1.894,-.329)
      c.lineTo(-2.397,-.341);c.quadraticCurveTo(-2.49,-.339,-2.49,-.293);c.closePath()
    })
    for(const [x,w] of [[-1.57,.531],[-.829,.657],[-.048,.66]]){
      pane(()=>{c.beginPath();c.roundRect(x,-.231,w,.704,.108)})
    }
    pane(()=>{c.beginPath();c.roundRect(-2.497,-.727,.591,.173,.056)})
    pane(()=>{c.beginPath();c.roundRect(-3.13,-.91,.41,.28,.076)})
    if(!inner){
      c.fillStyle='#102236'
      c.beginPath();c.roundRect(-2.234,.557,.579,.206,.065);c.fill()
    }
  },8)
}

function glass(atmo:Atmosphere) {
  return new T.ShaderMaterial({
    uniforms:atmo.uniforms,
    vertexShader:`
    #include <common>
    #include <logdepthbuf_pars_vertex>
    varying vec3 vNormal,vEye;
    void main(){
     vNormal=mat3(modelMatrix)*normal;
     vEye=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;
     gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
     #include <logdepthbuf_vertex>
    }`,
    fragmentShader:common+`
    #include <logdepthbuf_pars_fragment>
    varying vec3 vNormal,vEye;
    void main(){
      #include <logdepthbuf_fragment>
      vec3 n=normalize(vNormal),v=normalize(vEye);
      vec3 r=reflect(v,n);
      float f=.096+.68*pow(1.-abs(dot(v,n)),3.);
      float c=fbm(r.xz*6./max(.12,abs(r.y))+uWeatherOffset*.0003);
      vec3 glass=vec3(.037,.079,.115);
      vec3 ocean=vec3(.06,.125,.215)+.052*fbm(r.xz*60.);
      vec3 cloud=mix(skyBase(r),vec3(.96),smoothstep(.52,.74,c)*uDay*.9);
      vec3 col=mix(ocean,cloud,smoothstep(-.04,.01,r.y));
      glass+=col*(.27+f)*(.18+.82*uDay);
      glass+=sunRGB()*uDay*1.47*pow(max(dot(r,uSun),.0),1950.);
      gl_FragColor=vec4(glass,1.);
    }`,
  })
}

export function fuselage(atmo:Atmosphere,parts:T.Group,liner:T.Group) {
  const white=finish(0xe4e9ed,.255,.12),black=finish(0x121c26,.56,.24)
  const metal=finish(0x929ea6,.263,.71), steel=finish(0x435462,.44,.64)
  const dark=finish(0x162d41,.21,.42), blue=finish(0x105ab0,.263,.12)
  const glassMat=glass(atmo)
  const insideTex=livery(-1,true)
  const inside=new T.MeshStandardMaterial({map:insideTex,color:0x929da6,alphaTest:.5,side:T.BackSide})
  const windscreen:PointArray=[[-.007,-.398,-3.34],[0,-.278,-3.185],[0,.21,-2.84],[0,.56,-2.48],[0,.653,-2.23]]
  cable(parts,black,windscreen,.046)
  cable(parts,white,windscreen,.026)
  cable(liner,black,windscreen,.049)
  for(const side of [-1,1] as const){
    const g=loft(skin,side,40,5)
    const mat=new T.MeshStandardMaterial({map:livery(side),alphaTest:.47,metalness:.145,roughness:.24})
    add(parts,g,mat)
    const windows=g.clone()
    const pos=windows.getAttribute('position'),normal=windows.getAttribute('normal')
    for(let i=0;i<pos.count;i++){
      pos.setXYZ(i,pos.getX(i)-.009*normal.getX(i),pos.getY(i)-.009*normal.getY(i),pos.getZ(i)-.009*normal.getZ(i))
    }
    add(parts,windows,glassMat)
    add(liner,g,inside).scale.set(.973,.986,.996)
    for(const [z,y,w] of [[-.13,.58,1.58],[.24,-.884,1.24]]){
      box(parts,metal,[side*1.108,y,z],[.05,.034,w],.014)
    }
    cable(parts,steel,[[side*1.02,-1.03,-.91],[side*1.207,-1.23,-.85],
      [side*1.279,-1.242,-.61],[side*1.28,-1.242,.574],[side*1.197,-1.22,.662],[side*1.02,-1.01,.68]],.027)
    box(parts,black,[side*1.222,-1.221,-.11],[.14,.032,1.32],.014)
    // Paired windscreen wipers.
    rod(parts,black,[side*.68,-.39,-3.128],[side*.162,-.078,-3.103],.019)
    rod(parts,black,[side*.13,-.22,-3.195],[side*.29,.212,-2.865],.022)
    rod(parts,steel,[side*.796,-.501,-3.45],[side*.855,-.485,-3.89],.017,.011)
    // Main gear fairings and the climbing tail boom.
    hull(parts,blue,[[.621,.015,-1.038,-1.015],[.94,.209,-1.166,-.82,.72],[1.84,.238,-1.146,-.663,.74],
      [2.28,.194,-1.01,-.56],[2.96,.001,-.709,-.704]]).position.x=1.022*side
    box(parts,steel,[side*1.224,-1.062,1.32],[.072,.043,.77],.018)
    // Twin turboshaft cowls.
    const nacelle=hull(parts,white,[[-.81,.01,.721,.732],[-.52,.193,.626,1.102],
      [-.064,.332,.57,1.384],[.49,.431,.604,1.493,.82],[1.48,.451,.563,1.421,.75],
      [1.976,.398,.512,1.269],[2.45,.351,.501,1.119],[2.756,.278,.551,1.034],[2.95,.011,.762,.81]],18)
    nacelle.position.x=side*.544
    oval(parts,black,[side*.636,1.019,-.34],[.238,.243,.099]).rotation.x=.482
    box(parts,black,[side*.976,1.064,1.511],[.032,.337,.684],.014)
    for(let n=0;n<11;n++)
      box(parts,steel,[side*.994,.929+.026*n,1.511],[.016,.014,.668]).rotation.z=.14
    for(let i=0;i<6;i++)
      box(parts,black,[side*.833,1.361,.803+i*.065],[.129,.018,.031]).rotation.z=-side*.84
    const end: [number,number,number]=[side*.81,.968,2.903]
    rod(parts,metal,[side*.61,1.,2.334],end,.26,.207,30)
    rod(parts,black,end,[side*.822,.968,2.921],.178,.183,30)
    rod(parts,steel,[side*.64,.969,2.66],[side*.764,.971,2.815],.225,.224,30)
    const tag=drawTexture(512,96,c=>{
      c.fillStyle='#112e46';c.textAlign='center';c.font='italic 800 80px Arial';c.fillText('JA239A',256,78)
    })
    const tagMat=new T.MeshStandardMaterial({map:tag,alphaTest:.32,roughness:.32})
    const name=add(parts,new T.PlaneGeometry(.877,.178),tagMat,side*.981,.955,.473)
    name.rotation.order='YXZ'
    name.rotation.y=side*Math.PI/2
    name.rotation.x=-.262
  }
  hull(parts,white,[[-1.99,.005,.63,.66],[-1.046,.511,.616,1.159],
    [-.437,.761,.63,1.362],[-.13,.781,.674,1.503],[.808,.81,.568,1.466],
    [1.705,.708,.521,1.362],[2.93,.447,.545,.967],[3.584,.024,.56,.652]],20)
  rod(parts,white,[0,1.349,0],[0,1.731,0],.652,.421,32)
  rod(parts,dark,[0,1.727,0],[0,1.755,0],.422,.411,32)
  rod(parts,steel,[0,1.754,0],[0,2.252,0],.124,.103,24)
  // Longitudinal aerials, radio altimeter and belly beacon bases.
  prism(parts,white,[[3.31,.665],[3.81,.54],[3.72,1.084],[3.63,1.071]],.035)
  prism(parts,blue,[[2.09,-.94],[2.318,-.86],[2.33,-1.44],[2.226,-1.513]],.034)
  oval(parts,white,[0,-.45,-3.694],[.291,.074,.221])
  oval(parts,black,[0,-1.092,-3.25],[.243,.199,.215])
  cable(parts,metal,[[0,.651,3.29],[0,.773,3.945],[0,.774,4.18],[0,.806,6.63],[0,.676,7.41]],.052)
  // Swept rear fin and stabilizers.
  prism(parts,white,[[6.658,.549],[7.143,.758],[8.38,2.293],[8.928,2.16],[8.736,1.668],
    [7.965,.252],[7.53,.154],[7.179,.19]],.194,.061)
  box(parts,white,[0,.184,7.42],[4.13,.109,.614],.051).rotation.x=.04
  for(const s of [-1,1]){
    box(parts,white,[s*2.031,.198,7.442],[.11,.254,.646],.041)
    const mark=drawTexture(512,256,c=>{
      c.fillStyle='#004d99'
      c.font='italic 900 186px Helvetica Neue, Arial'
      c.textAlign='center';c.fillText('AO',256,203)
      c.fillStyle='#d24240';c.fillRect(74,211,348,14)
    })
    const emblem=add(parts,new T.PlaneGeometry(.94,.48),new T.MeshStandardMaterial({map:mark,alphaTest:.44}),.171*s,1.312,8.061)
    emblem.rotation.order='YXZ'
    emblem.rotation.y=s*Math.PI/2
    emblem.rotation.z=-s*.98
    cable(parts,steel,[[s*.12,.367,7.384],[s*.218,.53,7.46],[s*.143,1.595,8.4]],.018)
  }
  rod(parts,white,[.30,1.996,8.567],[-.27,1.996,8.567],.137,.195,24)
}
type PointArray=[number,number,number][]
