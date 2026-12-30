import {waterline} from './ocean'
import {cabinLoad,FUEL,pitchArm,rollArm,STANDARD_SEATS,standardSeats} from './load'
import { Euler, Quaternion, Vector3 } from 'three'
import { AW139, type Airframe } from './airframe'
import {clamp, damp, DEG, lerp, PI2, smoothstep, wrapAngle, type Weather} from './weather'
import { DESTINATIONS, type Island, type Surface } from '../world/terrain'

export type ControlMode='manual'|'hover'|'cruise'|'tour'|'route'
export type Start='ocean'|'aoga'|'hachi'|'approach'|'orbit'|'return'
export type Failure='water'|'impact'|'rotor'|'hull'|'obstacle'
export type Assist='relaxed'|'standard'|'direct'
// Start IDs are persisted in preferences. A departure selects a position,
// initial flight mode and destination, each of which may change independently.
export type StartPoint={
  label:string
  distanceLabel?:string
  position:[number,number,number] // east, altitude, south (m)
  headingDeg:number
  speedMps:number
  mode:ControlMode
  destination:Island
}
export const STARTS:Record<Start,StartPoint>={
  hachi:{label:'八丈島空港',position:[2172,90.565,-73129],headingDeg:160,speedMps:0,mode:'manual',destination:'aoga'},
  ocean:{label:'青ヶ島沖',distanceLabel:'12 km',position:[321,520,-13225],headingDeg:181.8,speedMps:59,mode:'cruise',destination:'aoga'},
  approach:{label:'北岸アプローチ',position:[-109,407,-2970],headingDeg:178.2,speedMps:28,mode:'cruise',destination:'aoga'},
  orbit:{label:'カルデラ遊覧',position:[2738,714,882],headingDeg:205,speedMps:40,mode:'tour',destination:'aoga'},
  aoga:{label:'青ヶ島ヘリポート',position:[-55,272.17,-1231.2],headingDeg:346,speedMps:0,mode:'manual',destination:'hachi'},
  return:{label:'八丈島沖',position:[-490,655,-60900],headingDeg:12.4,speedMps:56,mode:'cruise',destination:'hachi'},
}

export interface Input {
  forward:number
  right:number
  yaw:number
  lift:number
}
export const NEUTRAL:Readonly<Input>={forward:0,right:0,yaw:0,lift:0}
export const STEP=1/120
export const GRAVITY=9.80665
const UP=new Vector3(0,1,0)
const TURN=new Euler(0,0,0,'YXZ')
const AUTO_HEIGHT=640
export const TOUR={x:565,z:-85,radius:2360}
const YAW_RATE=52*DEG

export interface Snapshot {
  time:number
  pos:Vector3
  vel:Vector3
  q:Quaternion
  omega:Vector3
  collective:number
  gear:number
  grounded:boolean
  fuel:number
}
export interface FlightEvent {
  type:'contact'|'failed'|'safety'|'arrived'
  strength:number
}
export interface Obstacles {
  advance?(weather:Weather):void
  hits(x:number,y:number,z:number,radius:number):boolean
  disc(center:Vector3,axis:Vector3,radius:number):boolean
}

/** Fixed-step 6DOF model. Commands produce forces and moments, never displacements. */
export class Flight {
  readonly position=new Vector3()
  readonly velocity=new Vector3()
  readonly quaternion=new Quaternion()
  readonly rotorTilt=new Quaternion()
  private readonly tiltAngles=new Euler()
  readonly omega=new Vector3()
  readonly lastPosition=new Vector3()
  readonly lastQuaternion=new Quaternion()
  readonly acceleration=new Vector3()
  readonly airflow=new Vector3()
  readonly wind=new Vector3()
  readonly compression=[0,0,0]
  readonly inputs:Input={...NEUTRAL}
  readonly target=new Vector3()
  readonly gearOffset:Vector3[]
  readonly events:FlightEvent[]=[]
  obstacles?:Obstacles
  private readonly invQ=new Quaternion()
  private readonly deltaQ=new Quaternion()
  private readonly fwd=new Vector3()
  private readonly right=new Vector3()
  private readonly liftDir=new Vector3()
  private readonly bodyFlow=new Vector3()
  private readonly moment=new Vector3()
  private readonly inertia=new Vector3()
  private readonly tmp=new Vector3()
  private readonly hub=new Vector3()
  private readonly axis=new Vector3()
  private readonly contactOffset=new Vector3()
  private readonly wheelVelocity=new Vector3()
  private readonly groundForce=new Vector3()
  private readonly airForce=new Vector3()
  private readonly spin=new Vector3()
  private previousCollective=1
  private pitchDemand=0
  private bankDemand=0
  private yawDemand=0
  private liftDemand=0
  private autoLanding=false
  private navTimer=0
  private navFloor=0
  private stableTime=0
  private lastTouch=-100
  private prevContacts=0
  private settleTime=0
  private throttle=1
  mode:ControlMode='manual'
  assist:Assist='standard'
  destination:Island='aoga'
  start:Start='ocean'
  seats=STANDARD_SEATS
  get passengers(){return cabinLoad(this.seats).count}
  set passengers(n:number){this.seats=standardSeats(n)}
  initialFuel=FUEL.standard
  fuel=FUEL.standard
  readonly balance=new Vector3()
  mass=5560
  pitch=0
  bank=0
  heading=0 // radians, clockwise from north
  airspeed=0
  groundSpeed=0
  agl=0 // metres from the airframe datum to terrain or sea level
  verticalRate=0
  collective=1
  liftEfficiency=1
  rotorSpeedRatio=1 // 1 = rated revolutions per minute (frame.rpm)
  /** Normalized speed retained for renderers and recording scripts. */
  get rotorRPM(){return this.rotorSpeedRatio}
  rotorAngle=0
  gear=1
  gearDown=true
  grounded=false
  engine=true
  failed:Failure|null=null
  checkpoint?:Snapshot
  // Only the most recent altitude profile is retained, in memory.
  readonly profile:{time:number;alt:number;surface:number}[]=[]
  simTime=0
  holdHeading=0
  holdSpeed=0
  impact=0
  targetHeading=0
  targetAltitude=0
  targetSpeed=0
  totalDistance=0
  torque=0

  constructor(readonly surface:Surface,readonly frame:Airframe=AW139) {
    this.gearOffset=frame.feet.map(v=>v.clone())
    this.reset('ocean')
  }
  get goal(){return DESTINATIONS[this.destination]}
  get range(){return Math.hypot(this.goal.x-this.position.x,this.goal.z-this.position.z)}
  get bearing(){return Math.atan2(this.goal.x-this.position.x,this.position.z-this.goal.z)}
  get landing(){return this.autoLanding}
  private get densityRatio(){return Math.exp(-Math.max(this.position.y,0)/9000)}
  // Approximate the pitot reading from the same density used for forces.
  get indicatedSpeed(){return this.airspeed*Math.sqrt(this.densityRatio)}
  get targetIndicatedSpeed(){
    const x=Math.sin(this.targetHeading)*this.targetSpeed-this.wind.x
    const z=-Math.cos(this.targetHeading)*this.targetSpeed-this.wind.z
    return Math.hypot(x,z)*Math.sqrt(this.densityRatio)
  }

  reset(start:Start){
    const spec=STARTS[start]
    const g=spec.speedMps===0
    this.start=start
    this.destination=spec.destination
    this.position.fromArray(spec.position)
    if(g)this.position.y=this.surface.height(this.position.x,this.position.z)+this.frame.datumHeightM.spawn
    this.heading=spec.headingDeg*DEG
    this.velocity.set(Math.sin(this.heading)*spec.speedMps,0,-Math.cos(this.heading)*spec.speedMps)
    this.airSpeedReset()
    this.pitch=-Math.atan(.00004*spec.speedMps*spec.speedMps)
    this.bank=0
    this.quaternion.setFromEuler(TURN.set(this.pitch,-this.heading,0))
    this.omega.set(0,0,0)
    this.collective=g?.49:1-.087*smoothstep(spec.speedMps,4,23)
    this.previousCollective=this.collective
    this.engine=true
    this.rotorSpeedRatio=1
    this.gearDown=g||start==='approach'
    this.gear=this.gearDown?1:0
    this.grounded=g
    this.fuel=this.initialFuel
    this.simTime=0
    this.totalDistance=0
    this.checkpoint=undefined
    this.resetMotion(spec.mode)
  }

  private airSpeedReset(){
    this.airspeed=this.groundSpeed=Math.hypot(this.velocity.x,this.velocity.z)
  }
  private resetMotion(mode:ControlMode){
    this.failed=null
    this.impact=0
    this.events.length=0
    this.throttle=this.engine?1:0
    this.stableTime=this.settleTime=this.navTimer=0
    this.lastTouch=-100
    this.prevContacts=this.grounded?3:0
    this.verticalRate=this.velocity.y
    this.lastPosition.copy(this.position)
    this.lastQuaternion.copy(this.quaternion)
    this.acceleration.set(0,0,0)
    this.compression.fill(this.grounded?.035:0)
    Object.assign(this.inputs,NEUTRAL)
    this.tiltRotor()
    this.readAttitude()
    this.airSpeedReset()
    this.setMode(mode)
    this.profile.length=0
    this.recordHeight()
  }

  snapshot():Snapshot{
    return {time:this.simTime,pos:this.position.clone(),vel:this.velocity.clone(),q:this.quaternion.clone(),omega:this.omega.clone(),
      collective:this.collective,gear:this.gear,grounded:this.grounded,fuel:this.fuel}
  }
  recover(){
    const s=this.checkpoint
    if(!s){this.reset(this.start);return}
    this.position.copy(s.pos)
    this.velocity.copy(s.vel)
    this.quaternion.copy(s.q)
    this.omega.copy(s.omega)
    this.previousCollective=this.collective=s.collective
    this.gear=s.gear
    this.gearDown=s.gear>.5
    this.grounded=s.grounded
    this.fuel=s.fuel
    this.engine=true
    this.rotorSpeedRatio=1
    this.resetMotion(s.grounded?'manual':'cruise')
  }
  setMode(mode:ControlMode){
    if(this.failed)return
    if(this.grounded&&mode!=='route'&&mode!=='tour')mode='manual'
    this.mode=mode
    this.holdHeading=this.heading
    this.holdSpeed=Math.max(0,this.velocity.x*Math.sin(this.heading)-this.velocity.z*Math.cos(this.heading))
    this.target.copy(this.position)
    this.targetHeading=this.holdHeading
    this.targetAltitude=this.position.y
    this.targetSpeed=this.holdSpeed
    this.navTimer=0
    this.autoLanding=false
    if(mode==='cruise'&&this.holdSpeed<4)this.mode='hover'
    if(this.mode==='hover'&&!this.grounded){
      // Capturing hover from forward flight first requires room to brake.
      const brakingTime=this.groundSpeed/7
      this.target.x+=this.velocity.x*brakingTime
      this.target.z+=this.velocity.z*brakingTime
    }
    if(mode==='route'||mode==='tour')this.engine=true
  }
  toggleGear(){
    if(!this.grounded&&this.agl>6)this.gearDown=!this.gearDown
  }
  private fail(why:Failure) {
    if(this.failed)return
    this.failed=why
    this.events.push({type:'failed',strength:1})
  }

  step(input:Input,dt:number,w:Weather) {
    if(this.failed)return
    this.lastPosition.copy(this.position)
    this.lastQuaternion.copy(this.quaternion)
    this.simTime+=dt
    this.impact*=Math.exp(-6.8*dt)
    this.mass=this.frame.emptyKg+cabinLoad(this.seats).kg+this.fuel
    this.balance.set(rollArm(this.seats,this.mass),0,pitchArm(this.seats,this.fuel,this.mass))
    this.inertia.copy(this.frame.inertia).multiplyScalar(this.mass/5550)
    this.throttle=damp(this.throttle,this.engine?1:0,this.engine?.65:.4,dt)
    const ratioTarget=Math.sqrt(this.throttle)*clamp(1.012-(this.collective-.65)*.024,.96,1)
    this.rotorSpeedRatio=damp(this.rotorSpeedRatio,ratioTarget,1.24,dt)
    this.rotorAngle=(this.rotorAngle+dt*this.frame.rpm*this.rotorSpeedRatio*PI2/60)%PI2
    this.gear=clamp(this.gear+dt*(this.gearDown?.51:-.51),0,1)
    if(!this.engine && this.grounded && this.rotorSpeedRatio<.01)this.rotorSpeedRatio=0
    this.readAttitude()
    this.sampleAir(w)
    this.commands(input,dt)
    this.tiltRotor()
    this.applyForces(dt)
    this.contact(dt,w)
    if(this.failed){
      this.recordHeight()
      // The weather or nearby terrain detail may have changed since the save.
      if(this.checkpoint&&!this.clearPath(this.checkpoint.pos,this.checkpoint.vel,w))this.checkpoint=undefined
      return
    }
    this.integrate(dt)
    this.readAttitude()
    this.updateSafety(dt,w)
  }

  private readAttitude(){
    TURN.setFromQuaternion(this.quaternion,'YXZ')
    this.heading=-TURN.y
    this.pitch=TURN.x
    this.bank=-TURN.z
    this.agl=this.position.y-Math.max(0,this.surface.height(this.position.x,this.position.z))
    this.verticalRate=this.velocity.y
    this.groundSpeed=Math.hypot(this.velocity.x,this.velocity.z)
  }

  private sampleAir(w:Weather) {
    const p=this.position
    w.windAt(p.x,p.y,p.z,this.wind,this.surface)
    this.airflow.subVectors(this.velocity,this.wind)
    this.airspeed=Math.hypot(this.airflow.x,this.airflow.z)
    this.invQ.copy(this.quaternion).invert()
    this.fwd.set(Math.sin(this.heading),0,-Math.cos(this.heading))
    this.right.set(-this.fwd.z,0,this.fwd.x)
    this.liftDir.copy(UP).applyQuaternion(this.quaternion)
    this.bodyFlow.copy(this.airflow).applyQuaternion(this.invQ)
  }

  private commands(raw:Input,dt:number){
    const stick=this.inputs
    const active=Math.max(Math.abs(raw.right),Math.abs(raw.forward),Math.abs(raw.yaw),Math.abs(raw.lift))
    if(active>.10 && this.mode!=='manual')this.setMode('manual')
    for(const key of ['right','forward','lift','yaw'] as const)
      stick[key]=damp(stick[key],clamp(raw[key],-1,1),key==='lift'?6:7.6,dt)
    const easy=this.assist==='relaxed'
    if(this.mode==='manual'){
      const speed=this.velocity.dot(this.fwd)
      let pitch=-stick.forward*(stick.forward>=0?21:18)*DEG
      let bank=stick.right*(easy?21:29)*DEG
      const tiltDamping=easy?.21:.06
      pitch+=clamp((1-Math.abs(stick.forward))*speed*tiltDamping*DEG,-.15,.15)
      bank-=clamp((1-Math.abs(stick.right))*this.velocity.dot(this.right)*DEG*(easy?1.5:.34),-.22,.22)
      this.pitchDemand=pitch
      this.bankDemand=bank
      this.yawDemand=stick.yaw*YAW_RATE+Math.tan(this.bank)*GRAVITY*speed/(speed*speed+13*13)
      const descent=lerp(easy?1.1:1.65,7.5,smoothstep(this.agl,2.2,20))
      this.liftDemand=stick.lift*(stick.lift>0?9.7:descent)
      if(this.grounded&&stick.lift>.04&&this.rotorSpeedRatio>.88)this.grounded=false
    }else this.guide(dt)
    if(this.grounded){
      this.pitchDemand=this.bankDemand=this.yawDemand=0
      this.liftDemand=0
    }
  }

  private guide(dt:number){
    const pos=this.position, mode=this.mode
    const isTour=mode==='tour',isRoute=mode==='route'
    const offsetX=this.goal.x-pos.x,offsetZ=this.goal.z-pos.z
    const distance=this.range
    let desired=this.holdHeading, speed=this.holdSpeed, altitude=this.target.y
    let vx=0,vz=0
    if(isRoute||isTour){
      if(this.grounded&&this.rotorSpeedRatio>.91)this.grounded=false
      if(isRoute){
        desired=distance<19?this.goal.bearing*DEG:this.bearing
        speed=Math.min(61,Math.sqrt(Math.max(0,distance-3)*2.05),distance*.32)
        altitude=Math.min(AUTO_HEIGHT,this.goal.y+23+distance*.14)
        if(distance<4 && this.groundSpeed<1.6)this.autoLanding=true
        if(this.autoLanding) {
          this.gearDown=true
          altitude=this.goal.y+this.frame.datumHeightM.landingTarget
          desired=this.goal.bearing*DEG
        }
        if(distance<750)this.gearDown=true
        else if(this.agl>38)this.gearDown=false
      }else{
        const radius=Math.hypot(pos.x-TOUR.x,pos.z-TOUR.z)
        const theta=Math.atan2(pos.x-TOUR.x,TOUR.z-pos.z)
        desired=theta+Math.PI/2+Math.atan((radius-TOUR.radius)/650)
        speed=radius>4500?58:40
        altitude=650+70*Math.sin(theta-.85)
        if(this.agl>42)this.gearDown=false
      }
    }
    if(!this.autoLanding&&mode!=='hover'){
      this.navTimer-=dt
      if(this.navTimer<=0){
        this.navTimer=.22
        const lookAhead=Math.min(isRoute?distance:4000,Math.max(330,this.groundSpeed*57))
        const sx=Math.sin(desired),sz=-Math.cos(desired)
        this.navFloor=0
        for(let i=0;i<=32;i++){
          const t=lookAhead*i/32
          const terrain=this.surface.height(pos.x+sx*t,pos.z+sz*t)
          const buffer=isRoute?clamp(distance*.12,18,110):125
          this.navFloor=Math.max(this.navFloor,terrain+buffer-t*.042)
        }
        if(this.mode==='cruise'&&this.navFloor>pos.y+10&&this.navFloor>this.target.y){
          this.events.push({type:'safety',strength:.6})
          this.target.y=this.navFloor+30
        }
      }
      altitude=Math.max(altitude,this.navFloor)
      if(isRoute||isTour){
        speed*=smoothstep(this.agl,3,42)
        if(pos.y+60<this.navFloor)speed=Math.min(speed,17)
      }
    }
    if(mode==='hover'){
      vx=clamp((this.target.x-pos.x)*.29,-13,13)
      vz=clamp((this.target.z-pos.z)*.29,-13,13)
      speed=0
    }else if(isRoute&&distance<24){
      vx=offsetX*.31
      vz=offsetZ*.31
    }else{
      vx=speed*Math.sin(desired)
      vz=-speed*Math.cos(desired)
    }
    this.targetAltitude=altitude
    this.targetHeading=desired
    this.targetSpeed=speed
    const headingError=wrapAngle(desired-this.heading)
    this.yawDemand=clamp(headingError*1.6,-.47,.47)
    const hold=mode==='hover'||(isRoute&&distance<48)
    const gain=hold?.98:.46
    const forwardError=(vx-this.velocity.x)*this.fwd.x+(vz-this.velocity.z)*this.fwd.z
    const lateralError=(vx-this.velocity.x)*this.right.x+(vz-this.velocity.z)*this.right.z
    const dragX=-.5*1.2*this.frame.dragArea.x*this.bodyFlow.x*Math.abs(this.bodyFlow.x)/this.mass
    const dragZ=-.5*1.2*this.frame.dragArea.z*this.bodyFlow.z*Math.abs(this.bodyFlow.z)/this.mass
    this.pitchDemand=clamp(-Math.atan((forwardError*gain+dragZ)/GRAVITY),-.32,.30)
    this.bankDemand=clamp(Math.atan((lateralError*gain-dragX)/GRAVITY),-.38,.38)
    const descent=this.autoLanding?lerp(.53,3.2,smoothstep(this.agl,2.6,18)):6.3
    this.liftDemand=clamp((altitude-pos.y)*.47,-descent,8.65)
    if(this.autoLanding&&this.agl<3)this.liftDemand=-.4
  }

  private applyForces(dt:number){
    const body=this.bodyFlow,air=this.frame, mass=this.mass
    const densityRatio=this.densityRatio
    const density=1.225*densityRatio
    const etl=.116*smoothstep(this.airspeed,4.5,22)
    const cushion=.155*Math.exp(-Math.max(0,this.agl-1.5)/3.9)*(1.-smoothstep(this.airspeed,2,24))
    this.liftEfficiency=(1+etl+cushion)*densityRatio**.32
    const assisted=this.mode!=='manual'||this.assist!=='direct'
    const controller=assisted?1.72:1.19
    const verticalError=Math.min(this.liftDemand,Math.max(-2,(4600-this.position.y)*.5))-this.velocity.y
    const airTarget=GRAVITY+controller*verticalError+this.wind.y*.66
    const correction=assisted?.99:.57
    const compensator=lerp(1,this.liftEfficiency*Math.max(.66,this.liftDir.y),correction)
    let needed=airTarget/(GRAVITY*compensator)
    if(this.grounded)needed=.46
    this.previousCollective=this.collective
    this.collective=damp(this.collective,clamp(needed,.22,air.maxForce*densityRatio**.6/(mass*GRAVITY)),5.4,dt)
    const thrust=mass*GRAVITY*this.collective*this.rotorSpeedRatio**2*this.liftEfficiency
    this.torque=thrust/air.maxForce
    // Weathercock effect, rotor thrust, and body-frame drag.
    this.airForce.copy(this.liftDir).multiplyScalar(thrust)
    this.tmp.set(body.x*Math.abs(body.x), body.y*Math.abs(body.y),body.z*Math.abs(body.z))
      .multiply(air.dragArea).multiplyScalar(-.5*density).applyQuaternion(this.quaternion)
    this.airForce.add(this.tmp)
    this.airForce.y-=mass*GRAVITY
    this.airForce.addScaledVector(this.airflow,-mass*.0045)
    const powerRate=(this.collective-this.previousCollective)/dt
    const antiTorque=assisted?.045:.47
    const lateral=clamp(body.x/40,-1,1)
    // Cyclic servo moments, yaw damping, power change and small CG offset for payload.
    const pitchError=this.pitchDemand-this.pitch, bankError=this.bankDemand-this.bank
    const motor=this.rotorSpeedRatio**2
    const untrimmed=thrust*(assisted?.24:1)
    this.moment.set(
      (pitchError*23-this.omega.x*8.6)*14200*motor+this.balance.z*untrimmed,
      ((-this.yawDemand-this.omega.y)*5.5+powerRate*antiTorque-lateral*.19)*17300*motor,
      (-bankError*28-this.omega.z*9.3)*5400*motor-this.balance.x*untrimmed
    )
    this.moment.addScaledVector(this.omega,-1650)
    // Stop consumption at the reserve so the flight can continue indefinitely.
    if(this.engine)this.fuel=Math.max(FUEL.reserveKg,this.fuel-(.029+.066*this.torque)*dt)
  }

  private contact(dt:number,w:Weather){
    const p=this.position
    if(this.agl<this.frame.belly&&this.surface.height(p.x,p.z)>0)return this.fail('hull')
    if(this.agl>125){
      this.prevContacts=0
      this.compression.fill(0)
      return
    }
    let contacts=0,impact=0
    const activeGear=this.gear>.88
    const angular=this.spin.copy(this.omega).applyQuaternion(this.quaternion)
    for(let i=0;i<3;i++){
      const leg=this.gearOffset[i]
      leg.copy(this.frame.feet[i])
      const offset=this.contactOffset.copy(leg).applyQuaternion(this.quaternion)
      const x=p.x+offset.x,z=p.z+offset.z
      const ground=this.surface.height(x,z)
      const compression=ground-p.y-offset.y
      this.compression[i]=activeGear?clamp(compression,0,.24):0
      if(ground<=0||compression<=0)continue
      if(!activeGear){this.fail('hull');return}
      const v=this.wheelVelocity.crossVectors(angular,offset).add(this.velocity)
      impact=Math.max(impact,-v.y)
      if(-v.y>4.15 || this.groundSpeed>11.5|| Math.abs(this.bank)>.43||Math.abs(this.pitch)>.41){
        this.fail('impact');return
      }
      contacts++
      const normal=clamp(compression*275000-v.y*29500,0,130000)
      const friction=Math.min(normal*.74/Math.max(.01,Math.hypot(v.x,v.z)),7200)
      const force=this.groundForce.set(-v.x*friction,normal,-v.z*friction)
      this.airForce.add(force)
      // Vertical and braking reactions act about the loaded centre of mass.
      this.tmp.copy(leg).sub(this.balance)
      this.moment.add(this.tmp.cross(force.applyQuaternion(this.invQ)))
    }
    if(contacts>0&&this.prevContacts===0&&this.simTime-this.lastTouch>.55){
      this.impact=clamp(.09+impact*.29,.10,1)
      this.lastTouch=this.simTime
      this.events.push({type:'contact',strength:this.impact})
    }
    this.prevContacts=contacts
    if(contacts>0&&this.liftDemand<=.01&&(!this.grounded||this.autoLanding)){
      this.settleTime+=dt
      if(contacts>=2||this.settleTime>.08){
        this.grounded=true
        if(this.autoLanding)this.events.push({type:'arrived',strength:1})
        this.setMode('manual')
      }
    }else this.settleTime=0
    if(contacts===0&&this.agl>2)this.grounded=false
    if(this.grounded && contacts>=2 && this.groundSpeed<.32) {
      // Static tyre friction cancels small lateral forces up to the brake limit.
      const limit=this.mass*GRAVITY*.37
      this.airForce.x-=clamp(this.airForce.x+this.mass*this.velocity.x*28,-limit,limit)
      this.airForce.z-=clamp(this.airForce.z+this.mass*this.velocity.z*28,-limit,limit)
      this.moment.y-=clamp(this.moment.y+this.inertia.y*this.omega.y*25,-limit,limit)
    }
    this.obstacles?.advance?.(w)
    this.checkAirframe(w)
  }

  private tiltRotor(){
    this.rotorTilt.setFromEuler(this.tiltAngles.set(-.023-this.inputs.forward*.04,0,-this.inputs.right*.055))
  }

  private checkAirframe(w:Weather){
    const p=this.position,q=this.quaternion,m=this.frame
    const hub=this.hub.copy(m.rotorHub).applyQuaternion(q).add(p)
    const mainAxis=this.axis.copy(UP).applyQuaternion(this.rotorTilt).applyQuaternion(q)
    if(this.obstacles?.disc(hub,mainAxis,m.rotor))return this.fail('rotor')
    const tail=this.hub.copy(m.tail).applyQuaternion(q).add(p)
    const axis=this.axis.set(1,0,0).applyQuaternion(q)
    if(this.obstacles?.disc(tail,axis,m.tailRadius))return this.fail('rotor')
    const near=this.agl<52
    for(const [x,y,z,r] of m.shell){
      const s=this.tmp.set(x,y,z).applyQuaternion(q).add(p)
      if(this.obstacles?.hits(s.x,s.y,s.z,r))return this.fail('obstacle')
      if(near){
        const ground=this.surface.height(s.x,s.z)
        if(ground<=0){
          if(s.y-r<3&&s.y-r<waterline(w,s.x,s.z,p,this.rotorSpeedRatio))return this.fail('water')
        }else if(s.y-r<ground)return this.fail('hull')
      }
    }
    if(!near)return
    // The ground is a height field, independent of the obstacle grid.
    // Probe the full rim, a second inner ring, and the lower tail arc.
    for(let i=0;i<48;i++){
      const radius=i<24?m.rotor:i<36?m.rotor*.53:m.tailRadius
      const a=i*PI2/(i<24?24:12)
      const x=Math.sin(a)*radius,z=Math.cos(a)*radius
      const tip=i<36?this.tmp.set(x,0,z).applyQuaternion(this.rotorTilt).add(m.rotorHub):this.tmp.set(0,x,z).add(m.tail)
      tip.applyQuaternion(q).add(p)
      const ground=this.surface.height(tip.x,tip.z)
      if(ground>0?tip.y<ground:tip.y<3&&tip.y<waterline(w,tip.x,tip.z,p,this.rotorSpeedRatio))return this.fail('rotor')
    }
  }
  private integrate(dt:number){
    this.acceleration.copy(this.airForce).divideScalar(this.mass)
    this.velocity.addScaledVector(this.acceleration,dt)
    this.position.addScaledVector(this.velocity,dt)
    this.totalDistance+=this.groundSpeed*dt
    // Body angular momentum: I*w' = M - w x (I*w).
    const gyro=this.tmp.copy(this.omega).multiply(this.inertia).cross(this.omega)
    this.moment.add(gyro).divide(this.inertia)
    this.omega.addScaledVector(this.moment,dt).clampLength(0,3.5)
    const rate=this.omega.length()
    if(rate>1e-8){
      this.deltaQ.setFromAxisAngle(this.tmp.copy(this.omega).divideScalar(rate),rate*dt)
      this.quaternion.multiply(this.deltaQ).normalize()
    }
  }
  private recordHeight(){
    this.profile.push({time:this.simTime,alt:this.position.y,surface:this.position.y-this.agl})
    if(this.profile.length>151)this.profile.shift()
  }
  private clearPath(pos:Vector3,vel:Vector3,w:Weather){
    for(let i=0;i<=12;i++){
      const t=i*.5,x=pos.x+t*vel.x,z=pos.z+t*vel.z,y=pos.y+t*vel.y
      if(y<Math.max(0,this.surface.height(x,z))+36||w.cloudAt(x,y,z)||this.obstacles?.hits(x,y,z,9))return false
    }
    return true
  }
  private updateSafety(dt:number,w:Weather){
    if(this.simTime-this.profile[this.profile.length-1].time>=.4-1e-6)this.recordHeight()
    const p=this.position
    const obscured=p.y>w.cloudBase-20 && p.y<w.cloudBase+w.cloudDepth && w.cover>.48
    if(this.agl>50&&!obscured&&Math.abs(this.bank)<.28&&Math.abs(this.pitch)<.34&&Math.abs(this.velocity.y)<4.5){
      this.stableTime+=dt
      if(this.stableTime>3.5){
        if(this.clearPath(p,this.velocity,w))this.checkpoint=this.snapshot()
        this.stableTime=0
      }
    }else this.stableTime=0
  }
}
