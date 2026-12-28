import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {MeshBasicMaterial} from 'three'
import {actor,data,humans} from './body-rig.mjs'
import {calibrateFluidMesh} from './calibrate-fluid-mesh.mjs'
import {rigidWorld} from '../engine/src/rigid-bodies.js'
import {characterWorld} from '../engine/src/character-controller.js'
import {createIntentBody,createArticulatedContacts} from '../engine/src/articulation/public.js'
const recipe=JSON.parse(readFileSync(new URL('./fixtures/impact-stance.json',import.meta.url),'utf8')).recipe,dt=1/60
const field={step:1,resolution:32,height:()=>0}
function run(blocked){
 const {rig,parent,clips}=actor(),source=data.man
 const mesh=humans.skin(rig.root,rig.skeleton,source.points,source.joints,source.weights,source.indices,null,new MeshBasicMaterial())
 const contacts=createArticulatedContacts({rig,mesh}),cal=calibrateFluidMesh({source,rig,recipe,cell:.005}),profile={version:1,scale:1,segments:Object.fromEntries(recipe.segments.map(s=>[s.id,{displacedVolume:cal.volume[s.id],dragCoefficient:0}]))}
 const mass=recipe.segments.reduce((s,r)=>s+r.mass,0),density=mass/cal.total*1.002
 let flooded=false,tick=0
 // Authored test fluid chamber, nearly neutral actual buoyancy. Changing the
 // environment does not edit any body/velocity, gate or native state.
 const physics=rigidWorld(field,{contactHz:120,bodyLimit:24,jointLimit:23,articulatedFluid:{sample:()=>flooded?{surface:3,density,velocity:{x:0,y:0,z:0}}:null}})
 const character=characterWorld(field,{splitSupport:true});character.sync([])
 let probes=[],moves=0,places=0
 const nativeStep=character.step,nativeProbe=character.probeAdoption
 character.step=(...args)=>{moves++;return nativeStep(...args)}
 character.probeAdoption=(body,...args)=>{const before=structuredClone(body),candidate=nativeProbe(body,...args);assert.deepEqual(body,before);probes.push(!!candidate);return candidate}
 const body={x:0,y:0,z:0,r:.21,yaw:Math.PI,grounded:true,moving:0,vy:0}
 const pose=humans.groundActionMotion(rig,clips,{floor:field.height})
 const model=createIntentBody({id:1,rig,recipe,contacts,physics,character,body,fluidProfile:profile,aquaticRecovery:true,
  place:b=>{places++;parent.position.set(b.x,b.y+(b.support??0),b.z)}})
 const sample=(b,dt)=>pose(dt,b,{walking:b.moving>.025})
 const step=()=>physics.step(undefined,{time:tick++*dt,swell:1})
 try{
  for(let i=0;i<900;i++){
   model.step({recover:true,...(i>=36?{impact:{serial:1,segment:'pelvis',impulse:{x:0,y:0,z:100}}}:{})},sample);step()
   if(model.dynamic&&model.frame?.state==='controlled')break
  }
  assert.ok(model.dynamic&&model.frame.state==='controlled','actual dry native recovery must reach controlled')
  assert.equal(model.aquaticReceipt.adoptionDecision,'legacy')
  const anchor=structuredClone(body),beforeMoves=moves,beforePlaces=places
  flooded=true;step()
  // A near-neutral fluid has essentially the same initial pose for one
  // integration, but actual fluid dominates support. It may remain in the
  // old controlled solver state until its next contact update; specifically
  // verify this real state so the pre-adopt gate, not old phase, is tested.
  assert.equal(model.frame.state,'controlled','fixture must witness a real stale controlled state in fluid')
  assert.equal(model.aquaticReceipt.mode,'floating');assert.equal(model.aquaticReceipt.adoptionDecision,'defer')
  model.step({recover:true},sample)
  assert.ok(model.dynamic);assert.equal(model.state.owner,'rapier');assert.equal(model.state.returns,0)
  assert.deepEqual(probes,[]);assert.equal(moves,beforeMoves);assert.equal(places,beforePlaces);assert.deepEqual(body,anchor)
  assert.equal(physics.articulatedJoints,recipe.segments.length-1)
  // Drain the authored test chamber; real terrain and native solver must
  // establish support again. No synthetic change to the body state.
  flooded=false;step()
  for(let i=0;i<240&&(model.frame.state!=='controlled'||model.aquaticReceipt.adoptionDecision!=='existing-probe-required');i++){
   model.step({recover:true},sample);step()
  }
  assert.equal(model.frame.state,'controlled');assert.equal(model.aquaticReceipt.adoptionDecision,'existing-probe-required')
  const delta=model.frame.displacement
  assert.ok(delta.length()>.1)
  const old=structuredClone(body),oldMoves=moves,oldPlaces=places
  if(blocked){
   character.sync([{id:'closing-gate',x:body.x+delta.x,z:body.z+delta.z,r:.5,bottom:0,top:2}])
   model.step({recover:true},sample)
   assert.deepEqual(probes,[false]);assert.deepEqual(body,old);assert.equal(moves,oldMoves);assert.equal(places,oldPlaces)
   assert.ok(model.dynamic);assert.equal(model.state.returns,0);assert.equal(physics.articulatedJoints,recipe.segments.length-1)
   step();character.sync([])
   // Refusal retains the real physical lease even if its native posture
   // subsequently loses control. Do not force it upright for a positive
   // fixture; test the independent identical clear route below.
   assert.ok(model.dynamic);assert.deepEqual(body,old);assert.equal(physics.articulatedJoints,recipe.segments.length-1)
   console.log({floodedPermission:'deferred before probe',blockedProbe:probes,returns:model.state.returns,afterRefusal:model.frame.state})
   return
  }
  const pelvis=rig.bones.pelvis,before=pelvis.getWorldPosition(pelvis.position.clone())
  model.step({recover:true},sample)
  assert.deepEqual(probes,[true]);assert.equal(moves,oldMoves);assert.equal(places,oldPlaces+1)
  assert.equal(model.state.owner,'kcc');assert.equal(model.state.returns,1);assert.equal(physics.articulatedJoints,0)
  assert.ok(before.distanceTo(pelvis.getWorldPosition(pelvis.position.clone()))<1e-5)
  step();model.step({z:.5},sample);assert.equal(moves,oldMoves+1);assert.deepEqual(probes,[true])
  console.log({floodedPermission:'deferred before probe',probes,returns:model.state.returns,ordinaryMovesAfterHandoff:moves-oldMoves})
 }finally{model.dispose();assert.equal(physics.articulatedCount+physics.articulatedJoints,0);physics.dispose();character.dispose();mesh.geometry.dispose();mesh.material.dispose();rig.skeleton.dispose()}
}

test('native fluid-dominant controlled frame never queries KCC; supported wall refusal keeps the lease',()=>run(true))
test('independent native dry support re-entry requires one real accepted KCC probe, then locomotion',()=>run(false))
