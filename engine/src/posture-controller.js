import { awareness, observe } from './awareness.js'

const finitePositive=n=>Number.isFinite(n)&&n>0
// A horizontal capsule contact plus overlapping vertical intervals. The host
// supplies physical ground/support heights, not an expanded awareness radius.
export function bodyContact(a,b,{baseA,baseB,heightA,heightB}={}) {
  if (![a?.x,a?.z,a?.r,b?.x,b?.z,b?.r,baseA,baseB,heightA,heightB].every(Number.isFinite)||
      ![a.r,b.r,heightA,heightB].every(finitePositive)) return false
  return Math.hypot(a.x-b.x,a.z-b.z)<=a.r+b.r+1e-5 &&
    baseA < baseB+heightB && baseB < baseA+heightA
}

// The simulation owns state/transitions and one action marker. A motion
// provider consumes the same state; it can never author damage or movement.
export function postureController(profile,{initial='patrol',now=0}={}) {
  const {range,halfAngle,memory,patrolSeconds,seatSeconds,alertSeconds,attackSeconds,attackMarker,recoverySeconds}=profile
  if (![range,patrolSeconds,seatSeconds,alertSeconds,attackSeconds,recoverySeconds].every(finitePositive)||
      !Number.isFinite(attackMarker)||attackMarker<=0||attackMarker>=attackSeconds||
      !['patrol','seated'].includes(initial)||!Number.isFinite(now)) throw new RangeError('Invalid posture profile')
  let state=initial,entered=now,last=now,serial=0,released=false
  const perception=awareness({range,halfAngle,memory})
  function transition(next,when) { state=next;entered=when;if(next==='attack'){serial++;released=false} }
  function update(time,self,target,{clear,contact=false,alert=false,canAttack=false,interrupted=false}={}) {
    if(!Number.isFinite(time)||time<last)throw new RangeError('Posture clock must be monotonic')
    last=time;let marker=null
    // Damage can cause a pre-existing alert, but mere sight/noise cannot wake
    // a seated creature. Physical contact is an explicit host observation.
    if(state==='seated') {
      if(contact||alert){transition('alert',time);observe(perception,time,self,target,{alert:true,clear,noise:0})}
      else if(time-entered>=seatSeconds)transition('patrol',time)
      return snapshot(time,marker)
    }
    const sight=observe(perception,time,self,target,{clear,alert,noise:0})
    if(interrupted){if(state==='attack'||state==='alert')transition('recover',time);return snapshot(time,marker)}
    if(state==='patrol') {
      if(sight!=='idle')transition('alert',time)
      else if(time-entered>=patrolSeconds){transition('seated',time);perception.until=-Infinity;perception.mode='idle';perception.next=0}
    } else if(state==='alert') {
      if(time-entered>=alertSeconds)transition(sight==='idle'?'patrol':'chase',time)
    } else if(state==='chase') {
      if(sight==='idle')transition('patrol',time)
      else if(canAttack&&sight==='track')transition('attack',time)
    } else if(state==='attack') {
      if(!released&&time-entered>=attackMarker){released=true;marker={serial,at:entered+attackMarker}}
      if(time-entered>=attackSeconds)transition('recover',time)
    } else if(state==='recover'&&time-entered>=recoverySeconds)transition(sight==='idle'?'patrol':'chase',time)
    return snapshot(time,marker)
  }
  function snapshot(time=last,marker=null) {
    return {state,elapsed:Math.max(0,time-entered),progress:state==='attack'?Math.min(1,(time-entered)/attackSeconds):state==='alert'?Math.min(1,(time-entered)/alertSeconds):null,
      target:{...perception.point},observation:perception.mode,marker}
  }
  return {update,snapshot}
}

// Motion is visual-only. The host registers a trusted provider at startup;
// no URLs, downloads, encoded animation data or dynamic module names here.
export function posturePresentation(provider,rig) {
  if(!provider || typeof provider.create!=='function')throw new TypeError('Motion provider required')
  const player=provider.create(rig)
  if(!player||typeof player.sample!=='function')throw new TypeError('Invalid motion provider')
  let distance=0,last=null,disposed=false
  return { sample(snapshot,{dt=0,speed=0,distance:resolvedDistance}={}) {
    if(disposed)throw new Error('Motion presentation disposed')
    if(!snapshot||!['patrol','seated','alert','chase','attack','recover'].includes(snapshot.state)||
      ![dt,speed,snapshot.elapsed].every(Number.isFinite)||dt<0||speed<0)throw new TypeError('Invalid motion sample')
    if(last!==snapshot.state){distance=0;last=snapshot.state}
    if(resolvedDistance!=null){if(!Number.isFinite(resolvedDistance)||resolvedDistance<0)throw new TypeError('Invalid motion distance');distance=resolvedDistance}else distance+=dt*speed
    player.sample({state:last,elapsed:snapshot.elapsed,progress:snapshot.progress,distance,speed,dt})
  },dispose(){if(!disposed){disposed=true;player.dispose?.()}}}
}
