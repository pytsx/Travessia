import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {defineToolAction,planToolContact} from '@travessia/engine/tool-actions'
import {beginToolSweep,sweptToolContacts,cylinderToolQuery} from '@travessia/engine/tool-sweep'
import {prepareCharacters,characterWorld} from '@travessia/engine/character-controller'
import {contactStimulus} from '@travessia/engine/physical-stimuli'
import {prototypePhysicalMaterials,prototypeResistance,physicalMaterialProfile,materialResistance,materialResponse} from '@travessia/engine/physical-materials'
import diagonal from '../games/divina-comedia/src/sword-diagonal-pose.js'
await prepareCharacters()

// Controlled engine fixture. Uses an actual authored rig/track and the
// conservative cutting segments inside Veredas #423's actual visible tool
// heads, not its cosmetic swing or a claim of integrated farm gameplay.
const tool=(base,tip)=>({joint:'hand_r',position:[0,0,0],quaternion:new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),1.53).toArray(),scale:[1,1,1],base,tip})
const tools={sword:diagonal.tool,axe:tool([.15,.415,0],[.15,.545,0]),
 hoe:tool([-.07,.5,.14],[.07,.5,.14]),pick:tool([-.21,.51,0],[.21,.51,0])}
const origin={x:0,y:0,z:0},yaw=0,duration=.39,fixedStep=1/60
const options={origin,yaw,duration,fixedStep,contactFraction:.65,maxError:.02}
function requested(id){
 const data={...diagonal,tool:tools[id]},original=defineToolAction(data)
 const originalPoint=original.toolPose(12*fixedStep/duration,origin,yaw)
 const target=originalPoint.base.lerp(originalPoint.tip,.65).add(new T.Vector3(.05,0,0))
 return {data,original,target,plan:planToolContact(data,{...options,target})}
}
function execute(plan,radius,query){
 const p=plan.pose,sweep=beginToolSweep({window:p.window.map(x=>x*duration),radius},0,p.toolPose(0,origin,yaw)),events=[]
 let obstruction=null
 for(let i=1;i<=Math.ceil(duration/fixedStep);i++){
  const t=i*fixedStep,result=sweep.advance(t,p.toolPose(Math.min(1,t/duration),origin,yaw),query)
  events.push(...result.contacts)
  if(result.obstruction)obstruction=result.obstruction
 }
 return {events,obstruction}
}
const near=(a,b,e=1e-5)=>assert(Math.abs(a-b)<e,JSON.stringify({a,b,e}))
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const material=(e,id,profile,resistance,energyJ,radiusM,volumeM3)=>{
 assert(e.contactPoint&&e.direction,'native moving surface contact required')
 const packet=contactStimulus({...e,contactId:'strike-'+id},{version:1,sourceId:id,tick:1,shape:'sphere',mode:'impact',durationTicks:0,energyJ,radiusM,
  direction:[e.direction.x,e.direction.y,e.direction.z]})
 assert.deepEqual(packet.positionM,[e.contactPoint.x,e.contactPoint.y,e.contactPoint.z])
 return materialResponse(packet,profile,resistance,{availableM3:volumeM3})
}
for(const id of Object.keys(tools))test('bounded anatomical '+id+' target correction reaches a real fixed-step native contact, not a preauthorized hit',()=>{
 const {data,original,target,plan}=requested(id),unchanged=JSON.stringify(data)
 assert(plan.reachable,JSON.stringify(plan));assert(plan.errorM<.002)
 near(plan.phase*duration/fixedStep,Math.round(plan.phase*duration/fixedStep))
 assert.deepEqual(plan.pose.window,original.window)
 assert.equal(JSON.stringify(data),unchanged)
 // All authored joint translations and non-arm quaternions (including
 // spine, pelvis, feet) remain the same; no second body controller.
 for(let i=0;i<=40;i++){
  const phase=original.window[0]+i/40*(original.window[1]-original.window[0]),a=original.sampleLocal(phase),b=plan.pose.sampleLocal(phase)
  near(a.rootY,b.rootY)
  for(let j=0;j<data.joints.length;j++){
   for(let k=0;k<3;k++)near(a.joints[j][k],b.joints[j][k])
   const q=new T.Quaternion().fromArray(a.joints[j],3),r=new T.Quaternion().fromArray(b.joints[j],3)
   if(!['upperarm_r','lowerarm_r','hand_r'].includes(data.joints[j].id))near(q.angleTo(r),0,1e-6)
   else assert(q.angleTo(r)<=.66)
  }
 }
 const again=planToolContact(data,{...options,target})
 assert.equal(again.phase,plan.phase);assert.equal(again.errorM,plan.errorM)
 assert.deepEqual(again.pose.sampleLocal(again.phase),plan.pose.sampleLocal(plan.phase))
 const radius=id==='sword'?.04:.02,c=plan.point,body={id,x:c.x,z:c.z,min:c.y-.08,max:c.y+.08,r:.027}
 const result=execute(plan,radius,cylinderToolQuery([body]))
 assert.equal(result.events.length,1);assert.equal(result.obstruction,null)
 const event=result.events[0];assert.equal(event.id,id);assert(event.contactPoint&&event.contactNormal&&event.direction)
 // Verify actual native witness is on this translated cylinder's surface.
 const w=event.contactPoint,radial=Math.hypot(w.x-c.x,w.z-c.z)
 assert(radial<=body.r+.0002);assert(w.y>=body.min-.0002&&w.y<=body.max+.0002)
 assert(Math.min(Math.abs(radial-body.r),Math.abs(w.y-body.min),Math.abs(w.y-body.max))<.0002)
 near(dist(event.point,w),radius,.0003);near(Math.hypot(...Object.values(event.direction)),1)
 const wrongNormal=planToolContact(data,{...options,target,normal:plan.direction})
 assert.equal(wrongNormal.reachable,false);assert.equal(wrongNormal.reason,'approach')
 assert.equal(planToolContact(data,{...options,target:{x:0,y:20,z:-10}}).reachable,false)
 assert.equal(execute(plan,radius,cylinderToolQuery([])).events.length,0)
 if(id==='axe'){
  const wood=physicalMaterialProfile({version:1,densityKgM3:680,friction:.61,restitution:.12,excavationJPerM3:5200,placementJPerM3:800}),
   bark=materialResistance({version:1,yieldJ:65,ruptureJ:380,damping:.14,cohesion:.3,moisture:.24})
  const remove=material(event,id,wood,bark,2450,.44,.07)
  assert.equal(remove.kind,'remove');assert.equal(remove.volumeM3,.07)
 }
 console.log('TOOL CONTACT',id,plan.errorM,event.contactPoint,event.direction)
})
test('native blocker wins before planned target, no material witness on stationary overlap, no unreachable standing ground promise',()=>{
 const {data,plan}=requested('sword'),c=plan.point,body={id:'target',x:c.x,z:c.z,min:c.y-.08,max:c.y+.08,r:.027}
 const earlier=plan.pose.toolPose(10*fixedStep/duration,origin,yaw),blocked=earlier.base.lerp(earlier.tip,.65)
 const wall=cylinderToolQuery([{id:'wall',x:blocked.x,z:blocked.z,min:blocked.y-.1,max:blocked.y+.1,r:.05}])
 const query=cylinderToolQuery([body],(a,b,r)=>{const h=wall(a,b,r);return h&&{...h,blocking:true}})
 const result=execute(plan,.04,query)
 assert.equal(result.events.length,0);assert.equal(result.obstruction?.id,'wall')
 const overlap={base:{x:c.x,y:c.y,z:c.z},tip:{x:c.x,y:c.y+.01,z:c.z}}
 const moving={base:{...overlap.base,x:overlap.base.x+.005},tip:{...overlap.tip,x:overlap.tip.x+.005}}
 const stationary=sweptToolContacts(overlap,overlap,cylinderToolQuery([body]),{radius:.04})
 assert(stationary.contacts.every(e=>!e.contactPoint&&!e.direction))
 const still=sweptToolContacts(overlap,moving,cylinderToolQuery([body]),{radius:.04})
 assert.equal(still.contacts.length,1);assert.equal(still.contacts[0].contactPoint,undefined);assert.equal(still.contacts[0].direction,undefined)
 for(const id of ['hoe','pick']){
  const f=requested(id),miss=planToolContact(f.data,{...options,target:{x:0,y:0,z:-1}})
  assert.equal(miss.reachable,false);assert.equal(miss.reason,'anatomical-reach')
 }
 assert.throws(()=>planToolContact(data,{...options,duration:1e6,target:c}),/intent/)
})
for(const [id,materialId,energyJ,radiusM] of [['hoe','dry-loam',2520,.49],['pick','fractured-scree',24500,.51]])test(id+' actual native terrain part receives economic stimulus only from finite swept head witness',()=>{
 const {plan}=requested(id),c=plan.point
 const world=characterWorld({height:()=>0},{extent:8,resolution:16,bounds:{x:8,z:8},streamedTerrain:true})
 try{
  // A real raised terrain ledge, not a plane synthesized from renderer hits.
  const y=c.y-.015,pad=.14,x=c.x,z=c.z
  world.addTerrain(id,new Float32Array([x-pad,y,z-pad,x+pad,y,z-pad,x+pad,y,z+pad,x-pad,y,z+pad]),new Uint32Array([0,2,1,0,3,2]))
  const query=(from,to,radius)=>{const hit=world.sweepTerrainContact(from,to,radius);return hit?{id:hit.body.id,fraction:hit.fraction,blocking:false,contactPoint:hit.contactPoint}:null}
  const {events}=execute(plan,.02,query)
  assert.equal(events.length,1);const hit=events[0]
  near(hit.contactPoint.y,y,.00001);assert(hit.direction.y<0)
  const volume=.75**3,p=prototypePhysicalMaterials[materialId],r=prototypeResistance[materialId]
  const response=material(hit,id,p,r,energyJ,radiusM,volume)
  assert.equal(response.kind,'remove');near(response.volumeM3,volume,1e-9);assert(response.workJ<energyJ)
  const denied=material(hit,id,p,r,10,radiusM,volume);assert.equal(denied.kind,'none')
  console.log('NATIVE TERRAIN TOOL',id,hit.contactPoint,response.volumeM3,response.workJ)
 }finally{world.dispose()}
})

test('world transform and 30/60/120 Hz fixed action clocks preserve reachable mounted contact; false witness denied',()=>{
 const f=requested('axe'),axis=new T.Vector3(0,1,0)
 for(const hz of [30,60,120])for(const yaw of [-.7,.4,1.6]){
  const origin={x:8,y:2,z:-13},goal=f.target.clone().applyAxisAngle(axis,-yaw).add(new T.Vector3(origin.x,origin.y,origin.z))
  const q=planToolContact(f.data,{...options,origin,yaw,target:goal,fixedStep:1/hz})
  assert(q.reachable,JSON.stringify({hz,yaw,q}));assert(q.errorM<.002)
  near(q.phase*duration*hz,Math.round(q.phase*duration*hz))
  const p=q.pose.toolPose(q.phase,origin,yaw);near(p.base.lerp(p.tip,q.fraction).distanceTo(goal),q.errorM)
 }
 const before={base:{x:0,y:0,z:0},tip:{x:0,y:.2,z:0}},after={base:{x:1,y:0,z:0},tip:{x:1,y:.2,z:0}}
 assert.throws(()=>sweptToolContacts(before,after,()=>({id:1,fraction:.5,blocking:false,contactPoint:{x:100,y:0,z:0}}),{radius:.04}),/witness radius/)
})
