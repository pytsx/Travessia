import test from 'node:test'
import assert from 'node:assert/strict'
import {defineToolAction,beginToolActionTrack,toolActionPhase} from '@travessia/engine/tool-actions'
import {beginToolSweep,cylinderToolQuery} from '@travessia/engine/tool-sweep'
import {characterWorld} from '@travessia/engine/character-controller'
import diagonal from '../games/divina-comedia/src/sword-diagonal-pose.js'

const dt=1/60,duration=.39,start=3,radius=.04,pose=defineToolAction(diagonal)
const window=pose.window.map(v=>v*duration)
function state(i,zOffset=0){
 const time=i*dt
 return {origin:{x:.25*time,y:0,z:-Math.min(.846,.846*time/.14625)+zOffset},yaw:.1*time}
}
function at(i,zOffset=0){
 const {origin,yaw}=state(i,zOffset)
 return pose.toolPose(toolActionPhase(start+i*dt,start,duration),origin,yaw)
}
const targetPoint=at(12).base.lerp(at(12).tip,.7)
const target={id:'target',x:targetPoint.x,z:targetPoint.z,min:targetPoint.y-.14,max:targetPoint.y+.14,r:.08}
test('shared track exactly reproduces native mounted sweep including live origin/yaw, contact witness and cancellation',()=>{
 const {origin,yaw}=state(0),track=beginToolActionTrack(pose,{window,radius},start,origin,yaw)
 const legacy=beginToolSweep({window,radius},start,at(0)),query=cylinderToolQuery([target])
 let contacts=0,priorEvent=null
 for(let i=1;i<=24;i++){
  const now=start+i*dt,phase=toolActionPhase(now,start,duration),{origin,yaw}=state(i)
  const expected=legacy.advance(now,at(i),query),actual=track.advance(now,phase,origin,yaw,query)
  assert.deepEqual(actual,expected)
  if(priorEvent)assert.equal(track.trajectory(priorEvent),null,'a receipt from an earlier interval is not current')
  for(const event of actual.contacts){
   contacts++
   if(event.contactPoint){
    const t=track.trajectory(event)
    assert(t)
    const center=Object.fromEntries(['x','y','z'].map(k=>[k,t.from[k]+event.fraction*(t.to[k]-t.from[k])]))
    assert(Math.hypot(...['x','y','z'].map(k=>center[k]-event.point[k]))<1e-10)
    assert.equal(t.radius,radius)
    assert.equal(track.trajectory({...event}),null,'copied event has no receipt authority')
    priorEvent=event
   }
  }
 }
 assert.equal(contacts,1);assert(priorEvent,'actual moving native surface witness')
 track.cancel();assert.equal(track.trajectory(priorEvent),null)
 assert.equal(track.advance(start+.5,1,state(24).origin,0,()=>{throw Error('cancelled')}).active,false)
})
test('shared track preserves actual Rapier obstruction and rebased trajectory without artificial cross-world hit',()=>{
 const world=characterWorld({height:()=>0},{extent:8,resolution:16,bounds:{x:8,z:8}})
 try{
  world.sync([{id:'wall',x:targetPoint.x,z:targetPoint.z,halfX:.2,halfZ:.2,bottom:targetPoint.y-.25,top:targetPoint.y+.25}])
  const {origin,yaw}=state(0),track=beginToolActionTrack(pose,{window,radius},start,origin,yaw)
  const raw=beginToolSweep({window,radius},start,at(0)),query=cylinderToolQuery([target],(...args)=>world.toolOcclusion(...args))
  let occluded=false
  for(let i=1;i<=24;i++){
   const now=start+i*dt,phase=toolActionPhase(now,start,duration),{origin,yaw}=state(i)
   const actual=track.advance(now,phase,origin,yaw,query),expected=raw.advance(now,at(i),query)
   assert.deepEqual(actual,expected)
   if(actual.obstruction){occluded=true;assert.equal(actual.obstruction.id,'wall');assert.equal(track.trajectory(actual.obstruction),null)}
  }
  assert(occluded)
  const rebased=beginToolActionTrack(pose,{window,radius},start,state(0).origin,state(0).yaw)
  for(let i=1;i<=8;i++)rebased.advance(start+i*dt,toolActionPhase(start+i*dt,start,duration),state(i).origin,state(i).yaw,()=>null)
  rebased.translate({x:0,y:0,z:260})
  let calls=0
  const i=10,shifted=state(i,260)
  rebased.advance(start+i*dt,toolActionPhase(start+i*dt,start,duration),shifted.origin,shifted.yaw,(a,b)=>{calls++;assert(a.z>256&&b.z>256&&Math.abs(b.z-a.z)<2);return null})
  assert(calls>0)
 }finally{world.dispose()}
})
test('shared phase clock keeps fractional-second and integral-tick authored timing',()=>{
 assert.equal(toolActionPhase(12,0,24),.5)
 assert.equal(toolActionPhase(3+.2,3,.39),(3+.2-3)/.39)
 assert.equal(toolActionPhase(4,3,.39),1)
 assert.equal(toolActionPhase(2,3,.39),0)
 assert.throws(()=>toolActionPhase(1,0,0),/clock/)
})
