import * as T from 'three'
import type {Building} from '../world/city'
import {random} from '../graphics/atmosphere'
import type {World} from '../graphics/world'
import type {GroundPoint} from '../world/obstacles'

const distance=(p:GroundPoint,q:GroundPoint)=>Math.hypot(p[0]-q[0],p[1]-q[1])

/** Trim and equipment only occupy a few pixels in flight. Keep them separate
 * from the skyline so that a whole neighbourhood costs one draw nearby. */
export class Fittings {
  readonly group=new T.Group()
  private readonly blocks:T.InstancedMesh[]=[]
  constructor(world:World,buildings:Building[][]){
    const buckets=new Map<number,number[]>()
    const shape=new T.BoxGeometry()
    const paint=new T.MeshStandardMaterial({color:0xffffff,metalness:.169,roughness:.676})
    for(const city of buildings)for(const b of city){
      if(b.z<-4000&&Math.hypot(b.x-2160,b.z+73100)>955)continue
      const key=Math.floor(b.x/155)+Math.floor(b.z/155)*1024
      let data=buckets.get(key)
      if(!data){data=[];buckets.set(key,data)}
      fit(b,data)
    }
    const matrix=new T.Matrix4(),color=new T.Color(),scale=new T.Vector3()
    for(const items of buckets.values()){
      if(!items.length)continue
      const batch=new T.InstancedMesh(shape,paint,items.length/8)
      for(let i=0;i<items.length;i+=8){
        matrix.makeRotationY(items[i+6])
        matrix.scale(scale.fromArray(items,i+3))
        matrix.setPosition(items[i],items[i+1],items[i+2])
        batch.setMatrixAt(i/8,matrix)
        batch.setColorAt(i/8,color.setHex(items[i+7]))
      }
      batch.computeBoundingSphere()
      this.blocks.push(batch)
      this.group.add(batch)
    }
    world.atmo.shadows.receive(this.group)
  }
  update(cam:T.PerspectiveCamera,q:number){
    const far=135+q*237
    for(const item of this.blocks){
      const bound=item.boundingSphere!
      item.visible=bound.center.distanceToSquared(cam.position)<(far+bound.radius)**2
    }
  }
}

function fit(b:Building,out:number[]){
  const points=b.corners,n=points.length
  let entry=0,area=0
  for(let i=0;i<n;i++){
    const p=points[i],r=points[(i+1)%n]
    area+=p[0]*r[1]-r[0]*p[1]
    if(distance(p,r)>distance(points[entry],points[(entry+1)%n]))entry=i
  }
  const sign=area>0?1:-1
  const rng=random(4681*b.id+957523)
  const ivory=0xdee2db,aluminium=0x85888a,iron=0x404b54,glass=0x233f58
  const trim=[ivory,aluminium,iron,0x897464,0x9babad][Math.floor(rng()*5)]
  const drop=b.rise
  const eave=b.top-drop
  const floor=(eave-b.ground)/b.floors
  for(let i=0;i<n;i++){
    const p=points[i],r=points[(i+1)%n]
    const length=distance(p,r)
    if(length<1.52||b.height<2.48)continue
    const dx=(r[0]-p[0])/length,dz=(r[1]-p[1])/length,angle=Math.atan2(-dz,dx)
    const piece=(u:number,y:number,v:number,w:number,h:number,d:number,c:number)=>{
      out.push(p[0]+dx*u+dz*sign*v,y,p[1]+dz*u-dx*sign*v,w,h,d,angle,c)
    }
    const cols=Math.max(1,Math.round(length/3.5)),width=length/cols
    if(i===entry){
      // Porch, step and a pair of steel brackets on the primary elevation.
      const y=b.ground+.78*floor
      piece(width*.5,y,.51,width*.59,.113,1.13,trim)
      for(const s of [-.216,.216])piece(width*(.5+s),y-.118,.254,.063,.179,.562,iron)
      piece(width*.5,b.ground-.36,.425,width*.53,.79,.88,aluminium)
      piece(width*.5,b.ground-.405,.91,width*.599,.633,.29,0x8e9088)
      piece(width*.198,b.ground+1.05,.074,.282,.385,.168,0x7b4736)
      if(length>5.25&&rng()>.21){
        // Condenser and slatted cover, mounted under the adjacent window.
        const u=width*1.54
        piece(u,b.ground+.444,.213,.858,.612,.446,ivory)
        piece(u-.05,b.ground+.449,.454,.604,.451,.02,iron)
        for(let j=0;j<5;j++)piece(u-.05,b.ground+.274+j*.088,.47,.626,.031,.019,aluminium)
        for(const k of [-1,1])piece(u+.31*k,b.ground-.143,.244,.087,.59,.392,0x686862)
      }
      // Low roof cabinets and air grilles on selected flat-roof sites.
      if(b.profile&&drop===0&&Math.abs(area)>185&&b.height>4.5&&rng()>.27){
        const c=length*.48
        piece(c,b.top+.12,-1.83,2.3,.257,1.22,iron)
        piece(c,b.top+.526,-1.83,2.12,.655,1.12,0xb1b6b6)
        for(let j=-1;j<=1;j++)piece(c+j*.633,b.top+.87,-1.83,.493,.024,.787,iron)
      }
    }
    if(i%2===0){
      piece(length-.176,(eave+b.ground)*.5,.067,.085,eave-b.ground+.09,.086,aluminium)
      piece(length-.176,b.ground+.222,.103,.135,.447,.181,iron)
    }
    if(b.profile&&drop===0){
      piece(length*.5,eave+.046,0,length,.161,.171,trim)
    }
    for(let c=0;c<cols;c++)for(let k=0;k<b.floors;k++){
      if((c===0&&i===entry&&k===0)||k>5)continue
      const u=(c+.5)*width,y=b.ground+floor*k
      piece(u,y+floor*.294,.066,width*.601,.081,.181,trim)
      if(b.floors>1||i%2===0)piece(u,y+floor*.752,.112,width*.626,.095,.301,trim)
      if(c%2===0&&k===1&&width>3.1&&rng()>.53){
        piece(u,y+floor*.253,.389,width*.793,.121,.81,ivory)
        piece(u,y+floor*.253+.346,.775,width*.752,.62,.057,glass)
        for(const s of [-1,1])piece(u+width*.363*s,y+floor*.253+.368,.386,.062,.749,.795,trim)
        piece(u,y+floor*.253+.732,.774,width*.786,.068,.073,trim)
      }
    }
  }
}
