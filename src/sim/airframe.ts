import { Vector3 } from 'three'

/** Dimensions in metres. +X starboard, +Y up, -Z nose. Inertias and force coefficients are game tuning. */
export interface Airframe {
  id:string
  rotor:number
  rpm:number // rated main rotor speed
  emptyKg:number
  maxForce:number
  inertia:Vector3
  dragArea:Vector3
  feet:Vector3[]
  datumHeightM:{spawn:number;landingTarget:number;hud:number;radioAltimeter:number}
  belly:number
  rotorHub:Vector3
  tail:Vector3
  tailRadius:number
  shell:readonly [number,number,number,number][]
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
  // Datum above the landing surface at spawn, the commanded touchdown
  // height and the independent zero offsets used by each display.
  datumHeightM:{spawn:1.674,landingTarget:1.65,hud:1.67,radioAltimeter:1.68},
  belly:1.03,
  rotorHub:new Vector3(0,2.28,0),
  tail:new Vector3(-.356,1.988,8.56),
  tailRadius:1.205,
  shell:[
    [0,-.79,-3.966,.387],[0,-.68,-3.24,.527],[0,-.3,-2.39,.938],
    [0,-.16,-1.28,1.046],[0,-.131,0,1.061],[0,-.105,1.33,1.037],
    [0,-.04,2.49,.881],[0,.085,3.56,.587],[0,.139,4.53,.427],
    [0,.264,5.36,.373],[0,.278,6.13,.334],[0,.342,6.87,.283],
    [0,.369,7.49,.297],[0,1.02,7.948,.416],[0,1.584,8.299,.364],
  ],
}
