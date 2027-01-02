import test from 'node:test'
import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import * as T from '@travessia/engine/three'
import {blank,validate,makeWorld,simulate} from '../studio/world.js'
import {createTerrainResidency} from '@travessia/engine/graphics'
const dt=1/60,block=(id,x,z)=>({id,kind:'block',x,z,y:0,scale:1,yaw:0,solid:true,dynamic:true})
const from={x:-4,y:1,z:0},to={x:4,y:1,z:0}
function assertClosed(sim){
 for(const call of [()=>sim.colliders(),()=>sim.positions(),()=>sim.step(dt),()=>sim.saveObjects(),
  ()=>sim.canPush(1),()=>sim.contextualPush(1,from),()=>sim.push(1,4,0),()=>sim.impulse(1,4,0),
  ()=>sim.interactionTargets(from),()=>sim.interactionPosition(1),()=>sim.interactionSocket(1,from),
  ()=>sim.openOperationSession(),()=>sim.retireActor(1),()=>sim.claimNpcPose(1),
  ()=>sim.fire(from,{x:1,y:0,z:0},2,0),()=>sim.prepareSectorBodies(from,{}),()=>sim.releaseSectorBodies(),
  ()=>sim.beginVoxelPlay(),()=>sim.attachRiverTerrain({},{}),()=>sim.acceptedPushAudio(1),
  ()=>sim.acceptedOperationAudio({trigger:'operation',target:'target-1'}),()=>sim.drainAudioFacts()])assert.throws(call,/Simulação encerrada/)
 assert.equal(sim.clearSegment(from,to),false)
 assert.equal(sim.sectorBodyState(1),null);assert.equal(sim.riverActive,false);sim.endVoxelPlay()
}
test('actual Studio sector host closes authority before retiring independent native bodies and retries only the retained refusal',async()=>{
 const document=validate({...blank(),worldSize:256,entities:[block(1,-2,0),block(2,2,0),block(3,100,0)]}),originalDoc=structuredClone(document)
 const terrain=makeWorld(document),sim=simulate(document,terrain),scene=new T.Scene(),material=new T.MeshStandardMaterial()
 const port=sim.sectorPort,resident=createTerrainResidency({field:terrain.field,scene,material,physics:port,radius:1,budget:2,frameBudget:3}),focus={x:0,z:0}
 const original=R.World.prototype.removeRigidBody,originalFree=R.World.prototype.free,fault=new Error('first native removal refused before mutation')
 let calls=0,frees=0,changedDuringClose,before
 try{
  for(let i=0;i<1000&&(sim.sectorBodies.active!==2||i<62);i++){
   resident.update(focus,sim.prepareSectorBodies(focus,resident));await new Promise(r=>setImmediate(r));sim.step(dt)
  }
  assert.equal(sim.sectorBodies.active,2);assert.equal(sim.sectorBodies.suspended,1);assert.equal(port.size,2)
  assert.equal(sim.canPush(1),true)
  before=port.capture(1);assert.equal(before.linear.x,0)
  R.World.prototype.free=function(...args){frees++;return originalFree.apply(this,args)}
  R.World.prototype.removeRigidBody=function(...args){
   calls++
   if(calls===1){
    // Real native call has not mutated. Closing rejects host callbacks, even
    // while the native resource and its terrain lease remain physically live.
    try{assertClosed(sim);sim.dispose();changedDuringClose=false}catch{changedDuringClose=true}
    throw fault
   }
   return original.apply(this,args)
  }
  assert.throws(()=>sim.dispose(),e=>e===fault)
  assert.equal(changedDuringClose,false);assert.equal(calls,2);assert.equal(frees,0)
  assert.deepEqual(sim.sectorBodies,{total:1,active:1,suspended:0,waiting:0});assert.equal(port.size,1)
  assertClosed(sim)
  assert.deepEqual(port.capture(1),before);assert.equal(port.capture(2),null)
  // The external terrain registration owner can still release its own
  // leases, before explicit retirement retry frees the native world.
  resident.dispose();assert.equal(port.terrainCount,0)
  sim.dispose();assert.equal(calls,3);assert.equal(frees,1);assert.equal(port.size,0)
  sim.dispose();assert.equal(calls,3);assert.equal(frees,1);assertClosed(sim)
  assert.deepEqual(document,originalDoc)
 }finally{
  R.World.prototype.removeRigidBody=original;R.World.prototype.free=originalFree
  try{resident.dispose()}finally{sim.dispose();material.dispose()}
 }
})
test('ordinary live native push/step/save remain supported, ordinary close is final and idempotent',()=>{
 const doc=validate({...blank(),entities:[block(1,-2,0)]}),sim=simulate(doc,makeWorld(doc)),originalFree=R.World.prototype.free
 let frees=0
 try{
  for(let i=0;i<62;i++)sim.step(dt)
  const before=sim.saveObjects();assert.equal(sim.canPush(1),true);assert.equal(sim.contextualPush(1,from),true);sim.step(dt)
  const saved=sim.saveObjects();assert.notDeepEqual(saved,before)
  R.World.prototype.free=function(...args){frees++;sim.dispose();return originalFree.apply(this,args)}
  sim.dispose();sim.dispose();assert.equal(frees,1);assertClosed(sim)
  const fresh=simulate(doc,makeWorld(doc),undefined,{time:0,objects:saved,patrol:{}})
  try{assert.deepEqual(fresh.saveObjects(),saved);fresh.step(dt)}finally{R.World.prototype.free=originalFree;fresh.dispose()}
 }finally{R.World.prototype.free=originalFree;sim.dispose()}
})
