import {fetchBinary,type HeightField} from './terrain'
import {type GroundPoint,ObstaclesGrid} from './obstacles'

// These parallel massing volumes are replaced by the detailed terminal, control tower,
// bridge and hangar meshes. Identifiers refer to the checked-in 2024 footprint stream.
export const AIRPORT_MODELS=new Set([4405,4443,4451,4489,5751,5768,5871])
// Shape code and ridge rise, then the gable edges and planar panels.
// All triples in the compressed stream are east, south, drop from ridge in cm.
export type RoofProfile=[number,number,number[][],number[][]]
export type Building={
  id:number
  corners:GroundPoint[]
  floors:number
  top:number
  rise:number
  paint?:number
  profile?:RoofProfile
  ground:number
  bottom:number
  height:number
  x:number
  z:number
}

export function placeBuildings(field:HeightField,rows:number[][],obstacles:ObstaclesGrid,
  colors?:Uint8Array,profiles?:RoofProfile[]){
  if(colors&&colors.length!==rows.length*3||profiles&&profiles.length!==rows.length)
    throw new Error('屋根データの件数が一致しません')
  const buildings:Building[]=[]
  for(let i=0;i<rows.length;i++){
    const row=rows[i]
    const mast=field.spec.id==='aoga'&&i===237
    const roofOnly=field.spec.id==='hachi'&&i===2346
    const h=mast?5.25:roofOnly?4.43:row[0]*.1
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
    if(field.spec.id==='hachi'){
      if(AIRPORT_MODELS.has(i)&&Math.hypot(x-2110,z+73075)<240)continue
      // Replaced by the lattice supports and spherical radomes, and one stack.
      if((i===1487||i===1489)&&Math.hypot(x-5050,z+69028)<24)continue
      if(i===5858&&Math.hypot(x-1655,z+73666)<4)continue
    }
    const center=field.at(x,z)
    elevations.sort((a,b)=>a-b)
    const median=elevations[Math.floor(elevations.length/2)]
    const ground=Math.max(1,(median+center)*.5)
    // A few island buildings rest on retaining walls. Sink the foundation into
    // the lowest corner, keeping the measured roof height relative to the middle.
    const bottom=Math.min(center,low)-1.13,top=ground+h
    const floors=row[1]===9999||row[1]<1||h/row[1]<1.98?Math.max(1,Math.round(h/3.39)):row[1]
    obstacles.add(corners,bottom,top)
    const edge=(a:GroundPoint,b:GroundPoint)=>Math.hypot(a[0]-b[0],a[1]-b[1])
    const w=edge(corners[0],corners[1]),l=edge(corners[1],corners[2])
    const gable=!roofOnly&&corners.length===4&&w>3&&l>3&&Math.max(w,l)<28&&h<10.9&&(i*271%319)<274
    const rise=profiles?profiles[i][1]*.01:gable?Math.min(h*.269,Math.max(.68,Math.min(w,l)*.16)):0
    const n=i*3
    const paint=colors?(colors[n]<<16)|(colors[n+1]<<8)|colors[n+2]:undefined
    buildings.push({id:i,top,bottom,ground,height:h,floors,corners,x,z,rise,paint,profile:profiles?.[i]})
  }
  return buildings
}
export async function readCity(field:HeightField,obstacles:ObstaclesGrid){
  const id=field.spec.id
  const [bytes,colors,profiles]=await Promise.all([
    fetchBinary(id+'-city.bin'),fetchBinary(id+'-roofs.bin'),
    id==='aoga'?fetchBinary('aoga-profiles.bin'):undefined,
  ])
  const decode=(data:ArrayBuffer)=>JSON.parse(new TextDecoder().decode(data))
  return placeBuildings(field,decode(bytes),obstacles,new Uint8Array(colors),profiles&&decode(profiles))
}
