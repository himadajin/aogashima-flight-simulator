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

type Vec={x:number;y:number;z:number}
const clamp=(n:number,lo:number,hi:number)=>n<lo?lo:n>hi?hi:n
/** Intersection of a finite, tilted rotor disc and an obstacle prism.
 * Coordinates below are relative to the hub. This also handles a nearly
 * vertical disc (tail rotor), not just axial columns through a horizontal one. */
function touchesDisc(s:Structure,c:Vec,n:Vec,r:number){
  if(c.x+r<s.left||c.x-r>s.right||c.z+r<s.north||c.z-r>s.south)return false
  const horizontal=n.x*n.x+n.z*n.z
  const span=r*Math.sqrt(horizontal)+.12
  if(c.y+span<s.bottom||c.y-span>s.top)return false
  if(s.cable){
    const {a,b}=s.cable
    const x=a[0]-c.x,y=a[1]-c.y,z=a[2]-c.z
    const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2]
    const offset=x*n.x+y*n.y+z*n.z,slope=dx*n.x+dy*n.y+dz*n.z
    const pad=s.cable.r+.115
    if(dx===0&&dy===0&&dz===0){
      const radial=Math.sqrt(Math.max(0,x*x+y*y+z*z-offset*offset))
      return offset**2+Math.max(0,radial-r)**2<=pad**2
    }
    // Clip the actual segment to a thin slab around the rotor plane. A long
    // oblique wire may cross the plane far from its nearest point to the hub.
    let low=0,high=1
    if(Math.abs(slope)<1e-10){
      if(Math.abs(offset)>pad)return false
    }else{
      const t=-offset/slope,m=pad/Math.abs(slope)
      low=Math.max(0,t-m);high=Math.min(1,t+m)
      if(low>high)return false
    }
    const t=clamp(-(x*dx+y*dy+z*dz)/(dx*dx+dy*dy+dz*dz||1),low,high)
    return (x+t*dx)**2+(y+t*dy)**2+(z+t*dz)**2<=(r+s.cable.r)**2
  }
  const bottom=s.bottom-c.y-.10,top=s.top-c.y+.10
  const ring=s.rim
  const rr=r*r
  // If the centre is above or below a broad roof, the nearest point may be
  // in the interior of its face, without an edge crossing the rotor.
  const level=clamp(0,bottom,top)
  if(!level||horizontal>1e-10){
    const factor=-n.y*level/(horizontal||1)
    const x=n.x*factor,z=n.z*factor
    if(x*x+level*level+z*z<=rr&&intersects(s,c.x+x,clamp(c.y+level,s.bottom,s.top),c.z+z,.001))return true
  }
  let px=ring[ring.length-1][0]-c.x,pz=ring[ring.length-1][1]-c.z
  for(let i=0;i<ring.length;i++){
    const qx=ring[i][0]-c.x,qz=ring[i][1]-c.z
    const dx=qx-px,dz=qz-pz,len=Math.hypot(dx,dz)
    if(len<.0001)continue
    const u=dx/len,v=dz/len
    const front=px*v-pz*u
    if(Math.abs(front)<=r){
      // On this wall the rotor plane is a line in (edge distance, height).
      const start=px*u+pz*v,end=start+len
      const along=n.x*u+n.z*v,rhs=-front*(n.x*v-n.z*u)
      const length2=along*along+n.y*n.y
      let x=clamp(0,start,end),y=level
      if(length2>1e-12){
        if(Math.abs(n.y)>Math.abs(along)){
          let a=start,b=end
          if(Math.abs(along)>1e-9){
            const m=(rhs-bottom*n.y)/along,k=(rhs-top*n.y)/along
            a=Math.max(a,Math.min(m,k));b=Math.min(b,Math.max(m,k))
          }
          x=clamp(rhs*along/length2,a,b)
          y=(rhs-x*along)/n.y
        }else{
          let a=bottom,b=top
          if(Math.abs(n.y)>1e-9){
            const m=(rhs-start*along)/n.y,k=(rhs-end*along)/n.y
            a=Math.max(bottom,Math.min(m,k));b=Math.min(top,Math.max(m,k))
          }
          y=clamp(rhs*n.y/length2,a,b)
          x=(rhs-y*n.y)/along
        }
      }
      if((length2>1e-12||Math.abs(rhs)<.095)&&
         x>=start-1e-6&&x<=end+1e-6&&y>=bottom-1e-6&&y<=top+1e-6&&
         front*front+x*x+y*y<=rr)return true
    }
    px=qx;pz=qz
  }
  return false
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
  disc(center:Vec,normal:Vec,r:number){
    const i0=Math.floor((center.x-r)/cell),i1=Math.floor((center.x+r)/cell)
    const j0=Math.floor((center.z-r)/cell),j1=Math.floor((center.z+r)/cell)
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const candidates=this.cells.get(i+4096*j)
      if(!candidates)continue
      for(let k=0;k<candidates.length;k++)if(touchesDisc(candidates[k],center,normal,r))return true
    }
    return false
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
