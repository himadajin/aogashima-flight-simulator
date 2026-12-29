import type {GridSpec} from '../world/terrain'

/** Map each visible patch to cells of the smallest possible patch size.
 * The mesh is aligned to a power-of-two lattice. A coarser neighbour will
 * cover the whole edge, so we only need a single lookup per direction. */
export class PatchEdges {
  private readonly unit:number
  private readonly stride:number
  private readonly sizes:Uint8Array
  private readonly origins:Uint32Array
  readonly steps:Uint8Array
  constructor(private spec:GridSpec,maxPatches:number){
    this.unit=spec.step*8
    // Leave an empty cell around the outside for neighbours off the island.
    this.stride=(spec.cols-1)/8+2
    this.sizes=new Uint8Array(this.stride*((spec.rows-1)/8+2))
    this.origins=new Uint32Array(maxPatches)
    this.steps=new Uint8Array(4*maxPatches)
  }

  begin(){this.sizes.fill(0)}

  add(index:number,x:number,z:number,side:number){
    const {x:x0,z:z0,step}=this.spec
    const col=(x-x0-step*.5)/this.unit+1
    const row=(z-z0-step*.5)/this.unit+1
    const width=side/this.unit
    const start=row*this.stride+col
    this.origins[index]=start
    for(let j=0;j<width;j++){
      const first=start+j*this.stride
      this.sizes.fill(width,first,first+width)
    }
  }

  finish(count:number){
    const {steps,sizes,origins,stride}=this
    for(let i=0;i<count;i++){
      const first=origins[i],width=sizes[first]
      // The coarse mesh is left intact. Only vertices on the finer side snap.
      steps[i*4]=Math.max(1,sizes[first-1]/width)
      steps[i*4+1]=Math.max(1,sizes[first+width]/width)
      steps[i*4+2]=Math.max(1,sizes[first-stride]/width)
      steps[i*4+3]=Math.max(1,sizes[first+stride*width]/width)
    }
  }
}
