/** Estimate the compositor's cadence while the loading screen is still static.
 * Low-power browsers may cap animation frames even with no 3D work. */
export function cadence(samples:number[],touch:boolean){
  if(touch)return 1/30
  const sorted=samples.filter(t=>t>.003&&t<.06).sort((a,b)=>a-b)
  const interval=sorted.length>=5?sorted[Math.floor(sorted.length*.2)]:1/60
  return Math.min(1/30,Math.max(1/60,interval))
}

export function measureCadence(){
  const samples:number[]=[]
  let last=0,id=0
  const observe=(now:number)=>{
    if(last)samples.push((now-last)*.001)
    last=now
    if(samples.length<24)id=requestAnimationFrame(observe)
  }
  id=requestAnimationFrame(observe)
  return ()=>{
    cancelAnimationFrame(id)
    return cadence(samples,matchMedia('(any-pointer:coarse)').matches)
  }
}

/** Only prolonged misses should drop resolution. Require a longer recovery
 * period to avoid oscillating on the edge of the graphics budget. */
export class FrameBudget {
  private readonly samples:number[]=[]
  private until=4
  private stable=0
  constructor(private readonly target:number){}
  reset(){
    this.samples.length=0
    this.until=4
    this.stable=0
  }
  evaluate(dt:number,quality:number,ceiling:number){
    if(dt<=0||dt>.5)return quality
    this.samples.push(dt)
    this.until-=dt
    if(this.until>0)return quality
    const samples=this.samples.sort((a,b)=>a-b)
    const ratio=samples[Math.floor(samples.length*.9)]/this.target
    this.until=4
    samples.length=0
    if(ratio>1.34){
      this.stable=0
      return Math.max(.025,quality-(ratio>1.9?.18:.09))
    }
    if(ratio<1.085){
      if(++this.stable>=2){
        this.stable=0
        return Math.min(ceiling,quality+.075)
      }
    }else this.stable=0
    return quality
  }
}
