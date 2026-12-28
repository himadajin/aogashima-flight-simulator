import { Vector3 } from 'three'

/** Dimensions in metres. +X starboard, +Y up, -Z nose. Inertias and force coefficients are game tuning. */
export interface Airframe {
  id:string
  rotor:number
  rpm:number
  emptyKg:number
  maxForce:number
  inertia:Vector3
  dragArea:Vector3
  feet:Vector3[]
  belly:number
  rotorHub:Vector3
  tail:Vector3
}

export const AW139:Airframe={
  id:'AW139',
  rotor:6.9,
  rpm:296,
  emptyKg:4430,
  maxForce:86_500,
  inertia:new Vector3(14200,17300,5400),
  dragArea:new Vector3(13,15,3.7),
  feet:[new Vector3(0,-1.71,-2.72),new Vector3(-1.23,-1.71,1.24),new Vector3(1.23,-1.71,1.24)],
  belly:1.03,
  rotorHub:new Vector3(0,2.28,0),
  tail:new Vector3(.18,1.71,8.39),
}
