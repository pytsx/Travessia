import test from 'node:test'
import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import * as T from '@travessia/engine/three'
import {terrainGrid,finishSteps,spawnCharacter} from '@travessia/engine'
import {createTerrainResidency,terrainSectorSteps} from '@travessia/engine/graphics'
import {characterWorld} from '@travessia/engine/character-controller'
import {captureNativeRigidBody,restoreNativeRigidBody,rigidSupportFootprint,terrainFootprintKeys,createTerrainPortGroup,createRigidResidence,planRigidResidence} from '../engine/src/rigid-residency.js'
const dt=1/60
const field=()=>terrainGrid(128,512,()=>0)
const close=(a,b,tolerance=1e-6)=>{for(const k of ['x','y','z'])assert.ok(Math.abs(a[k]-b[k])<=tolerance,`${k}: ${a[k]} != ${b[k]}`)}
const rigidWorld=()=>{const w=new R.World({x:0,y:-9.81,z:0});w.timestep=dt;return w}
function nativeTerrain(w){const terrain=new Map();return {addTerrain(id,vertices,indices){if(terrain.has(id))throw Error('duplicate');terrain.set(id,w.createCollider(R.ColliderDesc.trimesh(vertices,indices)))},removeTerrain(id){const c=terrain.get(id);if(!c)return false;w.removeCollider(c,false);terrain.delete(id);return true},get terrainCount(){return terrain.size}}}
function createBall(w,at={x:0,y:3,z:0}){const b=w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(at.x,at.y,at.z).setCcdEnabled(true));w.createCollider(R.ColliderDesc.ball(.5).setMass(1),b);return b}

test('native suspension retains exact pose, velocities, rotation and sleeping; no elapsed offscreen physics or duplicate identity',()=>{
 const w=rigidWorld(),native=new Map();let restores=0,removes=0
 const ledger=createRigidResidence({capacity:1,limit:2,capture(id){return captureNativeRigidBody(native.get(id))},remove(id){const b=native.get(id);if(!b)return false;w.removeRigidBody(b);native.delete(id);removes++;return true},restore(id,state){if(native.has(id))return false;const b=createBall(w,state.translation);restoreNativeRigidBody(b,state);native.set(id,b);restores++;return true}})
 const b=createBall(w,{x:63.7,y:3,z:2});b.setLinvel({x:5,y:2,z:.3},true);b.setAngvel({x:.1,y:1,z:.2},true);w.step()
 const initial=captureNativeRigidBody(b);w.removeRigidBody(b)
 const sleep=createBall(w,{x:-80,y:4,z:2});sleep.sleep();const sleeping=captureNativeRigidBody(sleep);w.removeRigidBody(sleep)
 try{
  ledger.register(7,initial);ledger.register(8,sleeping)
  assert.throws(()=>ledger.register(7,initial),/identity/)
  const fp=rigidSupportFootprint(initial,.5,.25),pins=terrainFootprintKeys(fp,{extent:128,size:64})
  assert.deepEqual(pins,['0,0','1,0']);assert.equal(ledger.activate(7,()=>false),false)
  assert.equal(ledger.activate(7,()=>true),true);assert.equal(ledger.activate(7,()=>true),false);assert.equal(ledger.activate(8,()=>true),false)
  w.step();const state=ledger.state(7);assert.equal(ledger.suspend(7),true);assert.equal(ledger.suspend(7),false)
  for(let i=0;i<120;i++)w.step();assert.deepEqual(ledger.state(7),state);assert.deepEqual(ledger.stats,{total:2,active:0,suspended:2})
  assert.equal(ledger.activate(8,()=>true),true);assert.equal(native.get(8).isSleeping(),true);assert.deepEqual(ledger.state(8),sleeping);assert.equal(ledger.suspend(8),true)
  assert.equal(ledger.activate(7,()=>true),true);const restored=ledger.state(7);close(restored.translation,state.translation);close(restored.linear,state.linear);close(restored.angular,state.angular);for(const k of ['x','y','z','w'])assert.ok(Math.abs(restored.rotation[k]-state.rotation[k])<1e-6)
  const malformed={...state,linear:{x:Infinity,y:0,z:0}};assert.throws(()=>restoreNativeRigidBody(native.get(7),malformed),/vector/);assert.deepEqual(ledger.state(7),restored)
  w.step();assert.ok(ledger.state(7).translation.x>restored.translation.x);assert.equal(ledger.unregister(7),true);assert.equal(restores,3);assert.equal(removes,3)
 }finally{ledger.dispose();w.free()}
 assert.deepEqual(ledger.stats,{total:0,active:0,suspended:0});assert.equal(native.size,0)
})

test('same resident actual Three terrain triangles feed native capsule and rigid solver, support stays at seam and disposal releases both',async()=>{
 const f=field(),scene=new T.Scene(),material=new T.MeshStandardMaterial(),capsule=characterWorld(f,{streamedTerrain:true,extent:128,resolution:512,bounds:{x:128,z:128},splitSupport:false}),w=rigidWorld(),terrain=nativeTerrain(w)
 const group=createTerrainPortGroup([capsule,terrain]),resident=createTerrainResidency({field:f,scene,material,physics:group,radius:1,budget:2,frameBudget:3})
 const at={x:63.9,z:10},ready=()=>resident.ready(at,{x:65,z:10},.6)
 try{
  for(let i=0;i<1000&&!ready();i++){resident.update(at);await new Promise(r=>setImmediate(r))}
  assert.ok(ready());assert.equal(capsule.terrainCount,terrain.terrainCount);assert.equal(resident.stats.render,group.terrainCount)
  const body=createBall(w,{x:62.8,y:1,z:10});body.setLinvel({x:2,y:0,z:0},true)
  for(let i=0;i<120;i++)w.step()
  assert.ok(body.translation().x>64,'real dynamic crosses native terrain seam');assert.ok(Math.abs(body.translation().y-.5)<.04,'native gravity/contact remains supported')
  const actor={x:63.5,z:10,y:0,r:.36,height:1.8,vx:1,vz:0,vy:0,grounded:true}
  for(let i=0;i<60;i++)capsule.step(actor,dt,{dx:dt,dz:0})
  assert.ok(actor.x>64);assert.ok(Math.abs(actor.y)<.04)
  console.log('native simultaneous support',{ball:body.translation(),actor:{x:actor.x,y:actor.y},terrain:resident.stats})
 }finally{resident.dispose();group.dispose();capsule.dispose();w.free();material.dispose()}
 assert.equal(resident.stats.render,0);assert.equal(group.terrainCount,0);assert.equal(terrain.terrainCount,0)
})

test('terrain group failure rolls back exact native first collider and never reports false residence',()=>{
 const f=field(),w=rigidWorld(),a=nativeTerrain(w),b={addTerrain(){throw Error('second native port refused')},removeTerrain(){return false}},group=createTerrainPortGroup([a,b]),tile=finishSteps(terrainSectorSteps({field:f,x:1,z:1}))
 try{assert.throws(()=>group.addTerrain('a',tile.vertices,tile.indices),/second native port refused/);assert.equal(a.terrainCount,0);assert.equal(group.terrainCount,0);assert.equal(group.failed,null);group.dispose()}finally{tile.geometry.dispose();w.free()}
})

test('incomplete native removal remains explicit and cleanup retries only remaining port',()=>{
 const f=field(),w=rigidWorld(),a=nativeTerrain(w),other=rigidWorld(),native=nativeTerrain(other);let denied=true,removes=0
 const b={addTerrain:native.addTerrain,removeTerrain(id){removes++;if(denied)return false;return native.removeTerrain(id)}}
 const group=createTerrainPortGroup([a,b]),tile=finishSteps(terrainSectorSteps({field:f,x:1,z:1}))
 try{
  group.addTerrain('a',tile.vertices,tile.indices);assert.equal(group.terrainCount,1)
  assert.throws(()=>group.removeTerrain('a'),/incomplete/);assert.equal(group.terrainCount,0);assert.equal(group.pendingCleanup,1)
  assert.equal(a.terrainCount,0);assert.equal(native.terrainCount,1);assert.ok(group.failed)
  assert.throws(()=>group.addTerrain('b',tile.vertices,tile.indices),/unavailable/)
  denied=false;group.dispose();assert.equal(group.pendingCleanup,0);assert.equal(native.terrainCount,0);assert.equal(removes,2)
 }finally{tile.geometry.dispose();w.free();other.free()}
})

test('real body state makes deterministic bounded admission and pin set; active body missing swept terrain suspends before release',()=>{
 const w=rigidWorld(),make=(id,x,z,active,velocity=0)=>{const body=createBall(w,{x,y:2,z});body.setLinvel({x:velocity,y:0,z:0},true);return {id,active,state:captureNativeRigidBody(body),radius:.5}}
 try{
  // focus near x64 seam, existing footprint extends into next tile. Actual
  // native 120m/s state pin is required before a fixed step, never guessed.
  const near=make(1,63.7,4,true,120),rest=make(2,58,4,false),far=make(3,-100,-100,true),other=make(4,63,5,false)
  const params={focus:{x:60,z:4},bounds:{extent:128,size:64},candidates:[far,other,rest,near],baseKeys:['0,0'],readyKeys:['0,0'],maxTiles:2,maxBodies:2,enter:20,retain:30}
  const plan=planRigidResidence(params)
  assert.deepEqual(plan.wanted,['0,0','1,0']);assert.deepEqual(plan.selected,[1,2]);assert.deepEqual(plan.suspend,[1,3]);assert.deepEqual(plan.activate,[2]);assert.deepEqual(plan.waiting,[1])
  assert.deepEqual(planRigidResidence({...params,candidates:[near,rest,other,far]}),plan)
  const ready=planRigidResidence({...params,readyKeys:['0,0','1,0']});assert.deepEqual(ready.suspend,[3]);assert.deepEqual(ready.waiting,[])
  const bounded=planRigidResidence({...params,maxTiles:1});assert.deepEqual(bounded.wanted,['0,0']);assert.ok(bounded.suspend.includes(1));assert.ok(!bounded.selected.includes(1))
  assert.throws(()=>planRigidResidence({...params,baseKeys:['0,0','1,0'],maxTiles:1}),/budget/)
 }finally{w.free()}
})
