import {fetchBinary,type HeightField} from './terrain'
import {type GroundPoint,ObstaclesGrid} from './obstacles'

// These parallel massing volumes are replaced by the detailed terminal, control tower,
// bridge and hangar meshes. Identifiers refer to the checked-in 2024 footprint stream.
export const AIRPORT_MODELS=new Set([4405,4443,4451,4489,5751,5768,5871])
export type Building={
  id:number
  corners:GroundPoint[]
  floors:number
  top:number
  ground:number
  bottom:number
  height:number
  x:number
  z:number
}

export function placeBuildings(field:HeightField,rows:number[][],obstacles:ObstaclesGrid){
  const buildings:Building[]=[]
  for(let i=0;i<rows.length;i++){
    const row=rows[i]
    const mast=field.spec.id==='aoga'&&i===237
    const h=mast?5.25:row[0]*.1
    const corners:GroundPoint[]=[]
    let x=0,z=0,low=Infinity
    const elevations=[]
    for(let k=2;k<row.length;k+=2){
      const px=row[k]*.1,pz=row[k+1]*.1
      const y=field.at(px,pz)
      x+=px;z+=pz
      low=Math.min(y,low)
      elevations.push(y)
      corners.push([px,pz])
    }
    x/=corners.length;z/=corners.length
    if(field.spec.id==='hachi'&&AIRPORT_MODELS.has(i)&&Math.hypot(x-2110,z+73075)<240)continue
    const center=field.at(x,z)
    elevations.sort((a,b)=>a-b)
    const median=elevations[Math.floor(elevations.length/2)]
    const ground=Math.max(1,(median+center)*.5)
    // A few island buildings rest on retaining walls. Sink the foundation into
    // the lowest corner, keeping the measured roof height relative to the middle.
    const bottom=Math.min(center,low)-1.13,top=ground+h
    const floors=row[1]===9999||row[1]<1||h/row[1]<1.98?Math.max(1,Math.round(h/3.39)):row[1]
    obstacles.add(corners,bottom,top)
    buildings.push({id:i,top,bottom,ground,height:h,floors,corners,x,z})
  }
  return buildings
}
export async function readCity(field:HeightField,obstacles:ObstaclesGrid){
  const bytes=await fetchBinary(field.spec.id+'-city.bin')
  return placeBuildings(field,JSON.parse(new TextDecoder().decode(bytes)),obstacles)
}
