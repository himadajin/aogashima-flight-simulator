/** AW139 game load stations, in metres and kg. The assigned masses, fuel
 * station and trim datum are tuning values, not operational limits. */
export const ROWS=[-.977,-.120,.686] as const
export const SEAT_X=.596
// min/max constrain the departure slider. The flight uses a lower reserve.
export const FUEL={min:200,max:1200,step:20,standard:720,reserveKg:80}
export const PERSON_KG=82
// Bits 0–2 are the front row (left to right), 3–5 the middle and 6–8 the rear.
// Allocate the centre first and then opposing seats to balance a given count.
const order=[4,0,8,2,6,3,5,1,7]
export const FULL_CABIN=(1<<order.length)-1
export function standardSeats(count:number){
  return order.slice(0,Math.max(0,Math.round(count))).reduce((seats,n)=>seats|(1<<n),0)
}
export const STANDARD_SEATS=standardSeats(5)
function seats(mask:number){
  let count=0,x=0,z=0
  for(let i=0;i<9;i++){
    if((mask&(1<<i))===0)continue
    x+=(i%3-1)*SEAT_X
    z+=ROWS[Math.floor(i/3)]
    count++
  }
  return {count,kg:count*PERSON_KG,lateral:x*PERSON_KG,longitudinal:(z+count*.477)*PERSON_KG}
}
const loads=Array.from({length:FULL_CABIN+1},(_,i)=>seats(i))
export const cabinLoad=(mask:number)=>loads[mask&FULL_CABIN]
const reference=loads[STANDARD_SEATS].longitudinal
export function pitchArm(mask:number,fuel:number,mass:number){
  return (cabinLoad(mask).longitudinal-reference+(fuel-FUEL.standard)*.17)/mass
}
export function rollArm(mask:number,mass:number){
  return cabinLoad(mask).lateral/mass
}
