import {viewmodelMetricPoint} from './brasa-arm-contact.js'
import * as T from '@travessia/engine/three'
import {sphericalGraspSample} from '@travessia/engine/spell-hands'
import {brasaReleaseSource} from './brasa-ready-state.js'
import {fixedStep} from '@travessia/engine'
import {brasaSphereGrasp} from './spell-presentation.js'
import {createVfxEmberOrb} from '@travessia/engine/vfx'
const v=()=>new T.Vector3(),q=()=>new T.Quaternion(),ease=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)}
// A held slot changes ownership only on a real accepted paid projectile, and
// then lives until the authoritative shot disappears. Existing flight graph
// retains trail/embers; its duplicate head is disabled for adopted slots.
export function brasaReadyOrb(world,overlay,light,overlayLight,{capacity=10}={}){
 let geometrySource=null
 const slots=Array.from({length:capacity},(_,i)=>{
  const volume=createVfxEmberOrb({shareGeometryWith:geometrySource});geometrySource??=volume
  return {id:i,volume,from:v(),center:v(),local:v(),radius:0,gain:0,worldRadius:0}
 })
 const active=new Map(),normal=v(),quat=q(),measure=v(),proxyCenter=v(),scale=v(),metric=v(),metricMeasure=v(),eye=v(),desired=v()
 let held=null,known=new WeakSet(),lastTime=null,lastActor=null
 const free=()=>slots.find(s=>s!==held&&!s.volume.mesh.parent)
 function release(slot){slot.volume.hide();slot.volume.mesh.removeFromParent()}
 function begin(g,enabled=true){
  light.intensity=0
  if(lastActor&&lastActor!==g.p)hide()
  for(const [shot,s] of active)if(!g.shots.includes(shot)){release(s);active.delete(shot)}
  for(const shot of g.shots){
   if(known.has(shot))continue
   known.add(shot)
   const receipt=brasaReleaseSource(shot)
   if(!enabled||shot.from!==g.p||!receipt)continue
   const age=Math.max(0,3.5-shot.life)
   // Transfer only the source paid by this exact shot. A missing frame may
   // skip rendering invocation entirely: the logical source still owns the
   // flight. Never invent a past palm pose, or replay a previous shot's core
   // after presentation reset.
   let slot
   if(held?.source===receipt.source){
    slot=held;held=null;slot.from.copy(slot.center)
    slot.bornAge=age<=fixedStep+1e-8?age:0
    slot.initialRadius=slot.worldRadius;slot.initialGain=slot.gain;slot.direct=false
   }else if(lastActor===g.p&&lastTime!==null&&receipt.at>=lastTime-1e-8&&receipt.at<=g.time+1e-8){
    slot=free();if(!slot)continue
    slot.source=receipt.source;slot.serial=receipt.source.serial
    slot.from.copy(shot);slot.bornAge=0;slot.initialRadius=shot.heavy?.33:.155;slot.initialGain=1;slot.direct=true
   }else continue
   world.add(slot.volume.mesh);active.set(shot,slot)
  }
  lastTime=g.time;lastActor=g.p
 }
 function palm({socket,camera,worldCamera,gain,source,charge=0,t,worldContact=0,worldObstruction=null}){
  if(!(gain>0)||!socket||!source){hide();return false}
  // An unsupported rig/profile must never display an intersecting source.
  // The real ability still launches using its existing presentation fallback.
  if(socket.parent?.isBone&&!socket.parent.userData.sphereGraspContact?.valid){hide();return false}
  if(held&&held.source!==source)hide()
  if(!held){held=free();if(!held)return false;held.source=source;held.serial=source.serial}
  const slot=held,first=camera!==worldCamera
  const proxyRadius=sphericalGraspSample(brasaSphereGrasp,'r',charge,proxyCenter)
  const sourceScale=socket.parent?.isBone?socket.parent.getWorldScale(scale).x:1
  const radius=(proxyRadius-.004)*sourceScale*Math.sqrt(gain)
  socket.getWorldQuaternion(quat);normal.set(-1,0,0).applyQuaternion(quat).normalize()
  if(socket.parent?.isBone)slot.local.copy(proxyCenter).applyMatrix4(socket.parent.matrixWorld)
  else {socket.getWorldPosition(slot.local);slot.local.addScaledVector(normal,.025+radius*.77)}
  // Use actual wrist-frame palm center (not the former effect socket's
  // thumb-side offset). Raise the physical volume above the cupped palm.
  // The secondary hand approaches the same source; it must not move the
  // center away from the dominant hand's contact proxy.
  const parent=first?overlay:world
  if(slot.volume.mesh.parent!==parent)parent.add(slot.volume.mesh)
  slot.volume.update(slot.local,radius,gain,t)
  slot.center.copy(slot.local);slot.worldRadius=radius;slot.gain=gain;slot.radius=radius;slot.proxyRadius=proxyRadius*sourceScale*Math.sqrt(gain)
  if(first){
   measure.setFromMatrixColumn(camera.matrixWorld,0).multiplyScalar(radius).add(slot.local)
   const amount=T.MathUtils.clamp(worldContact,0,1)
   if(amount>0){viewmodelMetricPoint(metric,slot.local,camera,worldCamera);viewmodelMetricPoint(metricMeasure,measure,camera,worldCamera)}
   slot.center.project(camera).unproject(worldCamera);measure.project(camera).unproject(worldCamera)
   // Preserve the authored ray and apparent radius; use physical depth
   // as contact rises. Free presentation stays exactly as approved.
   if(amount>0){slot.center.lerp(metric,amount);measure.lerp(metricMeasure,amount)}
   slot.worldRadius=measure.distanceTo(slot.center)
   overlayLight.position.copy(slot.local);overlayLight.color.setHex(0xffa34c);overlayLight.intensity=.27*gain*(1+.25*charge)
  }
  // Actual native real-world source, not a camera-space overlay. Range and
  // intensity vary continuously with the same invocated orb.
  light.position.copy(slot.center)
  if(first&&worldObstruction){
   eye.setFromMatrixPosition(worldCamera.matrixWorld)
   desired.copy(slot.center)
   const distance=eye.distanceTo(desired)
   if(distance>1e-8){
    const clearance=Math.max(.01,Math.min(.5,slot.worldRadius)),hit=worldObstruction(eye,desired,clearance)
    if(hit?.blocking&&Number.isFinite(hit.fraction)&&hit.fraction>=0&&hit.fraction<=1){
     const blockedDepth=distance*(1-hit.fraction),skin=Math.min(.01,clearance*.1,blockedDepth)
     const sourceFraction=Math.max(0,hit.fraction-skin/distance)
     // The logical paid slot starts at the visible ray's clear depth, not
     // a source inside a solid. Scaling its world radius by the same
     // fraction preserves angular continuity on the overlay handoff.
     if(sourceFraction>1e-5){slot.center.lerpVectors(eye,desired,sourceFraction);slot.worldRadius*=sourceFraction}
     // Existing finite emitter idea: avoid placing a point light on the
     // blocked surface, without altering the strength/recharge curve.
     const emitterSetback=Math.min(clearance,blockedDepth)
     light.position.lerpVectors(eye,desired,Math.max(0,sourceFraction-emitterSetback/distance))
    }
   }
  }
  light.intensity=6.5*gain*(1+.45*charge)
  return true
 }
 function hide(){if(held){release(held);held=null}light.intensity=0}
 function sample(shot,target,t){
  const slot=active.get(shot);if(!slot)return false
  const age=Math.max(0,3.5-shot.life),u=ease((age-slot.bornAge)/.075)
  if(slot.direct)slot.center.copy(target);else slot.center.copy(slot.from).lerp(target,u)
  const r=T.MathUtils.lerp(slot.initialRadius,shot.heavy?.33:.155,ease((age-slot.bornAge)/.15))
  const gain=T.MathUtils.lerp(slot.initialGain,1,u)
  slot.volume.update(slot.center,r,gain,t);slot.radius=r;slot.gain=gain
  target.copy(slot.center);return true
 }
 function reset(){hide();for(const slot of active.values())release(slot);active.clear();known=new WeakSet();lastTime=null;lastActor=null}
 return {begin,palm,hide,sample,reset,dispose(){reset();for(const slot of slots)slot.volume.dispose()},rebaseZ(d){if(held){held.center.z+=d;if(held.volume.mesh.parent===world){held.local.z+=d;held.volume.mesh.position.z+=d}};for(const slot of active.values()){slot.from.z+=d;slot.center.z+=d;slot.volume.mesh.position.z+=d}},get held(){return held?{serial:held.serial,center:held.center.toArray(),radius:held.radius,worldRadius:held.worldRadius,gain:held.gain,local:held.local.toArray(),proxyRadius:held.proxyRadius}:null},inspect(shot){const s=active.get(shot);return s?{serial:s.serial,center:s.center.toArray(),radius:s.radius,gain:s.gain}:null},get count(){return active.size+Number(!!held)}}
}
