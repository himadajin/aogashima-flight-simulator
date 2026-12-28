import type {Obstacles} from '../sim/flight'

export type GroundPoint=[number,number]
export interface Structure{
  rim:GroundPoint[]
  bottom:number
  top:number
  left:number
  right:number
  north:number
  south:number
}
const cell=48
const bucket=(x:number,z:number)=>Math.floor(x/cell)+4096*Math.floor(z/cell)

function intersects(item:Structure,x:number,y:number,z:number,r:number){
  if(item.bottom>y+r||item.top<y-r||x+r<item.left||x-r>item.right||z+r<item.north||z-r>item.south)return false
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
    const entry={rim,bottom,top,left,right,north,south}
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
