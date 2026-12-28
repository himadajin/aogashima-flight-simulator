import type {Obstacles} from '../sim/flight'

export type GroundPoint=[number,number]
type XYZ=[number,number,number]
export interface Structure{
  rim:GroundPoint[]
  bottom:number
  top:number
  left:number
  right:number
  north:number
  south:number
  cable?:{a:XYZ;b:XYZ;r:number}
}
const cell=48
const bucket=(x:number,z:number)=>Math.floor(x/cell)+4096*Math.floor(z/cell)

function intersects(item:Structure,x:number,y:number,z:number,r:number){
  if(item.bottom>y+r||item.top<y-r||x+r<item.left||x-r>item.right||z+r<item.north||z-r>item.south)return false
  if(item.cable){
    const {a,b}=item.cable
    const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2]
    const px=x-a[0],py=y-a[1],pz=z-a[2]
    const t=Math.max(0,Math.min(1,(px*dx+py*dy+pz*dz)/(dx*dx+dy*dy+dz*dz||1)))
    return (px-t*dx)**2+(py-t*dy)**2+(pz-t*dz)**2<=(r+item.cable.r)**2
  }
  const ring=item.rim
  let inside=false
  let [px,pz]=ring[ring.length-1]
  for(let i=0;i<ring.length;i++){
    const [nx,nz]=ring[i],ex=nx-px,ez=nz-pz
    if((nz>z)!==(pz>z)&&x<(z-pz)*ex/ez+px)inside=!inside
    const along=Math.min(1,Math.max(0,((x-px)*ex+(z-pz)*ez)/(ex*ex+ez*ez||1)))
    const u=x-px-ex*along,v=z-pz-ez*along
    if(u*u+v*v<r*r)return true
    px=nx;pz=nz
  }
  return inside
}

/** Static ground footprints. A query only visits cells that overlap the rotor or fuselage. */
export class ObstaclesGrid implements Obstacles {
  private cells=new Map<number,Structure[]>()
  count=0
  add(rim:GroundPoint[],bottom:number,top:number){
    let left=Infinity,right=-Infinity,north=Infinity,south=-Infinity
    for(const [x,z] of rim){
      left=Math.min(x,left);right=Math.max(x,right)
      north=Math.min(z,north);south=Math.max(z,south)
    }
    const entry:Structure={rim,bottom,top,left,right,north,south}
    this.count++
    for(let j=Math.floor(north/cell);j<=Math.floor(south/cell);j++){
      for(let i=Math.floor(left/cell);i<=Math.floor(right/cell);i++){
        const key=i+4096*j,b=this.cells.get(key)
        if(b)b.push(entry)
        else this.cells.set(key,[entry])
      }
    }
    return entry
  }
  segment(a:XYZ,b:XYZ,r:number){
    const x0=Math.min(a[0],b[0])-r,z0=Math.min(a[2],b[2])-r
    const x1=Math.max(a[0],b[0])+r,z1=Math.max(a[2],b[2])+r
    const item=this.add([[x0,z0],[x1,z0],[x1,z1],[x0,z1]],Math.min(a[1],b[1])-r,Math.max(a[1],b[1])+r)
    item.cable={a,b,r}
  }
  hits(x:number,y:number,z:number,r:number){
    const min=bucket(x-r,z-r),max=bucket(x+r,z+r)
    const check=(k:number)=>{
      const q=this.cells.get(k)
      if(!q)return false
      for(let i=0;i<q.length;i++)if(intersects(q[i],x,y,z,r))return true
      return false
    }
    if(min===max)return check(min)
    return check(min)||check(max)||check(bucket(x+r,z-r))||check(bucket(x-r,z+r))
  }
}
