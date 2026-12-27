import { createCameraImpact } from './camera-impact.js'

// Convert an already accepted scalar consequence and actual travel (or known
// source position) into one bounded world-space impulse. Caller decides what
// counts as acceptance and supplies the units/reference; no combat semantics.
export function acceptedImpactImpulse({amount,body,origin,travel,reference,scale=1}={}){
  const d=travel??{x:body?.x-origin?.x,y:0,z:body?.z-origin?.z}
  const length=Math.hypot(d.x,d.y??0,d.z)
  if(![length,amount,reference,scale].every(Number.isFinite)||length<1e-6||amount<=0||reference<=0||scale<=0)return null
  return {direction:{x:d.x/length,y:(d.y??0)/length,z:d.z/length},strength:Math.min(1,Math.sqrt(amount/reference)*scale)}
}

// Immutable transient envelope: a true contact point, or an explicitly
// labelled pose fallback. No fabricated hitpoint and no live body reference.
export function acceptedImpactEvent(impulse,{pose,point,type,targetId}={}){
  const d=impulse?.direction,strength=impulse?.strength
  if(![d?.x,d?.y??0,d?.z,strength].every(Number.isFinite)||strength<=0||strength>1||Math.hypot(d.x,d.y??0,d.z)<1e-6)return null
  const copyPoint=p=>p&&[p.x,p.y,p.z].every(Number.isFinite)?Object.freeze({x:p.x,y:p.y,z:p.z}):null
  const position=copyPoint(pose)
  const snapshot=position&&[pose.yaw,pose.pitch].every(Number.isFinite)?
    Object.freeze({...position,yaw:pose.yaw,pitch:pose.pitch,kind:pose.kind??'body'}):position
  const actualPoint=copyPoint(point)
  return Object.freeze({direction:Object.freeze({x:d.x,y:d.y??0,z:d.z}),strength,type,targetId,
    pose:snapshot,point:actualPoint??position,pointKind:actualPoint?'contact':position?'pose-fallback':'unknown'})
}

// A host may explicitly make accepted impacts a temporary aim condition.
// Body heading remains read-only and presentation never advances this clock.
export function impactAim(sample, yaw, pitch, aimRadians) {
  if(!Math.hypot(sample.x,sample.y,sample.z))return {yaw,pitch,roll:0}
  const sy=Math.sin(yaw),cy=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch)
  const right=sample.x*cy+sample.z*sy
  const up=-sample.x*sy*sp+sample.y*cp+sample.z*cy*sp
  const back=-sample.x*sy*cp-sample.y*sp+sample.z*cy*cp
  const dyaw=right*aimRadians
  const dpitch=(back*.95+up*.30)*aimRadians
  return {yaw:yaw+dyaw,pitch:Math.max(-1.49,Math.min(1.49,pitch+dpitch)),
    roll:-right*.25*sample.maxRotation}
}

// Compose a render-clock cosmetic spring with the caller's simulation-clock
// accepted sample, preserving the exact aiming condition in reduced motion.
export function createComposedCameraImpact(cosmeticProfile,acceptedProfile) {
  if(!Number.isFinite(acceptedProfile?.maxTranslation)||acceptedProfile.maxTranslation<=0||acceptedProfile.maxTranslation>.5)throw new RangeError('accepted camera profile')
  const cosmetic=createCameraImpact(cosmeticProfile)
  let latest=cosmetic.sample()
  function reset(){cosmetic.reset();latest=cosmetic.sample()}
  function impulse(direction,strength){return cosmetic.impulse(direction,strength)}
  function update(dt,hit,aim,enabled=true){
    const other=cosmetic.update(dt)
    if(!hit || Math.hypot(hit.x,hit.y,hit.z)<1e-7){latest=other;return latest}
    if(!enabled){latest={...other,x:0,y:0,z:0,aimLock:true,roll:0};return latest}
    const max=acceptedProfile.maxTranslation
    const ratio=other.maxTranslation/max
    const x=hit.x+other.x*ratio,y=hit.y+other.y*ratio,z=hit.z+other.z*ratio
    const norm=Math.hypot(x,y,z)
    // Identity below the knee, smooth saturation near the physical visual
    // envelope. Opposing/concurrent hits and spells cancel/add naturally.
    const knee=.85
    const gain=norm>knee?(knee+(1-knee)*Math.tanh((norm-knee)/(1-knee)))/norm:1
    latest={x:x*gain,y:y*gain,z:z*gain,maxTranslation:max,
      maxRotation:other.maxRotation,rotation:{x:other.x,y:other.y,z:other.z},
      aimLock:true,roll:aim.roll}
    return latest
  }
  return {impulse,update,reset,sample:()=>latest}
}

// Stable contact IDs distinguish onset from sustained controller contact.
// Hosts supply the actual native contact velocity (toward the obstacle), not
// the input wish. One pulse per contiguous observed contact. No physics edits.
export function createContactCameraImpact({profile={},minimumSpeed=1.5,fullSpeed=8,onImpact}={}){
  if(![minimumSpeed,fullSpeed].every(Number.isFinite)||minimumSpeed<0||fullSpeed<=minimumSpeed)
    throw new RangeError('camera contact speed')
  const spring=createCameraImpact(profile)
  let previous=new Set(),current=new Set()
  function begin(){current.clear()}
  function contact(id,x,z,pose){
    const speed=Math.hypot(x,z)
    if(id==null||!Number.isFinite(speed))return false
    if(current.has(id))return false
    current.add(id)
    if(previous.has(id)||speed<minimumSpeed)return false
    const impulse={direction:{x:-x,y:0,z:-z},strength:Math.min(1,speed/fullSpeed)}
    const event=acceptedImpactEvent(impulse,{pose,targetId:id,type:'body-contact'})
    if(!event)return false
    const accepted=spring.impulse(event.direction,event.strength)
    if(accepted)onImpact?.(event)
    return accepted
  }
  function end(dt,enabled=true){
    const swap=previous;previous=current;current=swap
    if(!enabled){spring.reset();return spring.sample()}
    return spring.update(dt)
  }
  function reset(){previous.clear();current.clear();spring.reset()}
  return {begin,contact,end,reset,sample:spring.sample}
}
