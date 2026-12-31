import type {HeightField} from '../world/terrain'
import type {Breaker} from '../world/shore'

type Point={x:number;y:number;z:number}
/** low and high bound the origins of the rocks, not their surfaces. */
export interface Chunk {x:number;z:number;rocks:number[];mist:number[];low:number[];high:number[]}

/** Floats per rock, and the most rocks a selection can hold. */
export const ROCK=8,ROCKS=8300
/** Distance the camera moves before the coast is selected again. */
export const TRAVEL=24
/** The vertex shader shrinks a rock to nothing at this distance from its
 * origin: a base plus a part proportional to the quality. */
export const VANISH=[660,510] as const
/** Allowance for 32-bit positions and for distances computed on the GPU. */
const ROUNDING=1

export function anchors(field:HeightField,blocks:Map<number,Chunk>,result:Breaker[],rng:()=>number){
  for(const p of result){
    const i=Math.floor(p.x/256),j=Math.floor(p.z/256),id=i+j*256
    let b=blocks.get(id)
    if(!b){
      b={x:256*i+128,z:256*j+128,rocks:[],mist:[],
        low:[Infinity,Infinity,Infinity],high:[-Infinity,-Infinity,-Infinity]}
      blocks.set(id,b)
    }
    const size=.67+Math.sin(p.x*.038-p.z*.023)*.26+.17*Math.cos(p.z*.177)
    if(rng()<(field.spec.step===2?.53:.94))b.mist.push(p.x,.02,p.z,p.nx,p.nz,
      (p.x*.073+p.z*.052)%7+rng()*.21,p.steep*.58+rng()*.38)
    const n=field.spec.step===2?2:4
    for(let k=0;k<n;k++){
      if(rng()>.28+size*.66)continue
      const reach=(rng()-.46)*(k?8.6:3.1),side=(rng()-.5)*field.spec.step
      const x=p.x+p.nx*reach-p.nz*side,z=p.z+p.nz*reach+p.nx*side
      const y=field.baseAt(x,z)
      const rad=(.27+rng()**2*1.923)*(.51+size*.69)
      if(y<-rad||y>6)continue
      const origin=[x,y-rad*.151,z]
      for(let a=0;a<3;a++){
        b.low[a]=Math.min(b.low[a],origin[a])
        b.high[a]=Math.max(b.high[a],origin[a])
      }
      b.rocks.push(...origin,rad,.86+rng()*.96,.59+rng()*.714,rng(),rng())
    }
  }
}

/** Blocks of coast within range of the camera, nearest first. */
export function near(blocks:Iterable<Chunk>,p:Point,range:number){
  const distance=(b:Chunk)=>(p.x-b.x)**2+p.y*p.y+(p.z-b.z)**2
  return Array.from(blocks,b=>({b,d:distance(b)})).filter(({d})=>d<range**2)
    .sort((a,b)=>a.d-b.d)
}

/** Packs the rocks around a camera position, without the blocks where every
 * rock has vanished. */
export class Rocks {
  readonly data=new Float32Array(ROCKS*ROCK)
  count=0
  private blocks:{rocks:number[];distance:number}[]=[]
  /** Distance to the nearest block left out. */
  private hidden=Infinity
  /** Choose blocks for a new camera position. Hidden rocks still take up
   * capacity, so leaving them out never lets a farther block in. */
  select(sorted:ReturnType<typeof near>,p:Point,quality:number){
    let reserved=0
    this.blocks=[]
    for(const {b,d} of sorted){
      if(!b.rocks.length||d>=1370**2||reserved+b.rocks.length>this.data.length)continue
      reserved+=b.rocks.length
      const gap=(v:number,k:number)=>Math.max(b.low[k]-v,0,v-b.high[k])
      this.blocks.push({rocks:b.rocks,distance:Math.hypot(gap(p.x,0),gap(p.y,1),gap(p.z,2))})
    }
    this.pack(quality)
  }
  /** Bring back blocks that a higher quality makes visible. The camera may be
   * anywhere within TRAVEL of the position passed to select. */
  refresh(quality:number){
    if(this.hidden>this.reach(quality))return false
    this.pack(quality)
    return true
  }
  private reach(quality:number){return VANISH[0]+VANISH[1]*quality+TRAVEL+ROUNDING}
  private pack(quality:number){
    const reach=this.reach(quality)
    let end=0
    this.hidden=Infinity
    for(const {rocks,distance} of this.blocks){
      if(distance>reach)this.hidden=Math.min(this.hidden,distance)
      else{this.data.set(rocks,end);end+=rocks.length}
    }
    this.count=end/ROCK
  }
}
