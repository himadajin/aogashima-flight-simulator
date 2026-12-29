import type {Flight} from '../sim/flight'

/** A seat change alone must never command a turn. Arm the offshore hold
 * only on an inbound cruise and allow time to return to the controls. */
export class PassengerApproach {
  private warningAt?:number
  reset(){this.warningAt=undefined}
  update(f:Flight,passenger:boolean):'notice'|'turn'|undefined{
    const p=f.position
    if(!passenger||f.mode!=='cruise'||f.destination!=='aoga'||p.z>=-1180||
      f.range>3650||f.range<245||f.holdSpeed<6||Math.cos(f.bearing-f.holdHeading)<.31){
      this.reset()
      return
    }
    if(this.warningAt===undefined){
      this.warningAt=f.simTime
      return 'notice'
    }
    if(f.range<2980&&f.simTime-this.warningAt>=5.2){
      this.reset()
      return 'turn'
    }
  }
}
