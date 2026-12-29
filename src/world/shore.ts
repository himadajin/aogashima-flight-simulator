import type {HeightField} from './terrain'

export interface Breaker {x:number;z:number;nx:number;nz:number;steep:number}

/** Intersect the two independent grid edges with mean sea level. Do not use
 * vegetation or imagery to infer a coastline under foam or tree shadows. */
export function shore(field:HeightField){
  const {spec:s,data}=field,points:Breaker[]=[]
  function edge(i:number,j:number,dx:number,dz:number,v:number,w:number){
    if((v>0)===(w>0))return
    const t=v/(v-w)
    const x=s.x+(i+.5+dx*t)*s.step,z=s.z+(j+.5+dz*t)*s.step
    if(x>-308&&x<-82&&z>978&&z<1245)return
    const e=s.step
    const ax=field.baseAt(x+e,z)-field.baseAt(x-e,z)
    const az=field.baseAt(x,z+e)-field.baseAt(x,z-e)
    const magnitude=Math.hypot(ax,az)
    const steep=Math.min(1,magnitude/(2.4*s.step))
    const nx=magnitude>1e-5?ax/magnitude:dx*Math.sign(w-v)
    const nz=magnitude>1e-5?az/magnitude:dz*Math.sign(w-v)
    points.push({x,z,nx,nz,steep})
  }
  for(let j=1;j<s.rows-2;j++)for(let i=1;i<s.cols-2;i++){
    const k=j*s.cols+i
    const a=data[k],b=data[k+1],c=data[k+s.cols]
    if((a>0)!==(b>0))edge(i,j,1,0,a,b)
    if((a>0)!==(c>0))edge(i,j,0,1,a,c)
  }
  return points
}
