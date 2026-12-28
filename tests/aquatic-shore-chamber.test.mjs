import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {MeshBasicMaterial} from 'three'
import {actor,data,humans} from './body-rig.mjs'
import {calibrateFluidMesh} from './calibrate-fluid-mesh.mjs'
import {rigidWorld} from '../engine/src/rigid-bodies.js'
import {characterWorld} from '../engine/src/character-controller.js'
import {createArticulatedContacts,createIntentBody} from '../engine/src/articulation/public.js'
const recipe=JSON.parse(readFileSync(new URL('./fixtures/impact-stance.json',import.meta.url),'utf8')).recipe,dt=1/60
const field={step:1,resolution:32,height:()=>0}
test('actual native chamber: denied probe, physical unsupported island, actual loaded rest and one new request/probe if naturally supported',()=>{
 const {rig,parent,clips}=actor(),source=data.man
 const mesh=humans.skin(rig.root,rig.skeleton,source.points,source.joints,source.weights,source.indices,null,new MeshBasicMaterial())
 const contacts=createArticulatedContacts({rig,mesh}),cal=calibrateFluidMesh({source,rig,recipe,cell:.005}),profile={version:1,scale:1,segments:Object.fromEntries(recipe.segments.map(s=>[s.id,{displacedVolume:cal.volume[s.id],dragCoefficient:0}]))}
 const mass=recipe.segments.reduce((s,r)=>s+r.mass,0),neutral=mass/cal.total*1.002
 let water=0,tick=0,phase='dry',probes=[],moves=0,places=0,receipts=[]
 const physics=rigidWorld(field,{contactHz:120,bodyLimit:24,jointLimit:23,articulatedFluid:{sample:()=>water?{surface:3,density:water,velocity:{x:0,y:0,z:0}}:null}})
 const character=characterWorld(field,{splitSupport:true});character.sync([])
 const nativeStep=character.step,nativeProbe=character.probeAdoption
 character.step=(...args)=>{moves++;return nativeStep(...args)}
 character.probeAdoption=(body,...args)=>{const before=structuredClone(body),candidate=nativeProbe(body,...args);assert.deepEqual(body,before);probes.push({tick,phase,accepted:!!candidate,generation:model.aquaticReceipt.generation,root:rig.bones.pelvis.getWorldPosition(rig.bones.pelvis.position.clone()).toArray()});return candidate}
 const body={x:0,y:0,z:0,r:.21,yaw:Math.PI,grounded:true,moving:0,vy:0}
 const pose=humans.groundActionMotion(rig,clips,{floor:field.height})
 const model=createIntentBody({id:1,rig,recipe,contacts,physics,character,body,fluidProfile:profile,aquaticRecovery:true,
  place:b=>{places++;parent.position.set(b.x,b.y+(b.support??0),b.z)}})
 const sample=(b,dt)=>pose(dt,b,{walking:b.moving>.025})
 const step=()=>{physics.step(undefined,{time:tick++*dt,swell:1});const f=model.frame,r=model.aquaticReceipt;receipts.push({tick,phase,state:f?.state,center:f?.center?.toArray(),velocity:f?.velocity?.toArray(),spin:f?.spin,tilt:f?.tilt,margin:f?.margin,stage:f?.control?.stage,mode:r?.mode,groundNs:r?.groundNs,generation:r?.generation,rest:r?.loadedRestTicks,decision:r?.decision,adoption:r?.adoptionDecision,recovery:model.state.recovery,owner:model.state.owner,joints:physics.articulatedJoints,moves,places,returns:model.state.returns})}
 const advance=()=>{const before=moves,dynamic=model.dynamic;model.step({recover:true},sample);if(dynamic)assert.equal(moves,before,'no ordinary movement while native lease owns actor');if(dynamic&&!model.dynamic){const root=rig.bones.pelvis.getWorldPosition(rig.bones.pelvis.position.clone());const prior=probes.at(-1).root;assert.ok(Math.hypot(root.x-prior[0],root.y-prior[1],root.z-prior[2])<1e-5,'continuous native root at accepted handoff')}step()}
 try{
  for(let i=0;i<900;i++){
   model.step({recover:true,...(i>=36?{impact:{serial:1,segment:'pelvis',impulse:{x:0,y:0,z:100}}}:{})},sample);step()
   if(model.dynamic&&model.frame?.state==='controlled')break
  }
  assert.ok(model.dynamic&&model.frame.state==='controlled')
  // Enter wet history via the exact prior #326 near-neutral chamber.
  phase='initial-flood';water=neutral;step()
  assert.equal(model.aquaticReceipt.mode,'floating');assert.equal(model.aquaticReceipt.adoptionDecision,'defer')
  advance();assert.equal(probes.length,0)
  phase='initial-drain';water=0;step()
  for(let i=0;i<240&&(model.frame.state!=='controlled'||model.aquaticReceipt.adoptionDecision!=='existing-probe-required');i++)advance()
  assert.equal(model.frame.state,'controlled');assert.equal(model.aquaticReceipt.adoptionDecision,'existing-probe-required')
  const anchor=structuredClone(body),oldMoves=moves,oldPlaces=places,delta=model.frame.displacement
  phase='wall-denial';character.sync([{id:'closing-gate',x:body.x+delta.x,z:body.z+delta.z,r:.5,bottom:0,top:2}])
  advance();assert.equal(probes.length,1);assert.equal(probes[0].accepted,false);assert.deepEqual(body,anchor)
  assert.equal(physics.articulatedJoints,recipe.segments.length-1);assert.equal(moves,oldMoves);assert.equal(places,oldPlaces)
  character.sync([])
  // No arbitrary impulses/poses. Real fluid at authored density1000
  // must actually unload/floor detach; drain only after that witness.
  phase='actual-flood';water=1000
  let unsupported=0
  for(let i=0;i<360;i++){
   advance()
   if(model.aquaticReceipt.mode==='floating'&&model.aquaticReceipt.groundNs===0&&model.frame.contacts.length===0)unsupported++
   else unsupported=0
   if(unsupported>=24)break
  }
  assert.equal(probes.length,1);assert.ok(unsupported>=24,'actual floor detach must be witnessed for 24 consecutive ticks')
  phase='actual-drain';water=0
  const start=tick
  for(let i=0;i<1200&&model.dynamic;i++)advance()
  const req=receipts.filter(r=>r.phase==='actual-drain'&&r.recovery==='assisted'&&r.state==='rising')
  console.log('CHAMBER RESULT',JSON.stringify({probes,firstDenial:probes[0],unsupportedTicks:unsupported,drainDuration:tick-start,newAssistance:req[0],last:receipts.at(-1)}))
  assert.ok(req.length>0,'actual new native recovery requested')
  const admitted=receipts.find(r=>r.tick===req[0].tick-1)
  assert.equal(admitted.rest,24);assert.ok(admitted.groundNs>0);assert.equal(admitted.generation,probes[1]?.generation)
  assert.equal(receipts.filter((r,i)=>r.phase==='actual-drain'&&r.recovery==='assisted'&&receipts[i-1]?.recovery!=='assisted').length,1)
  assert.equal(probes.length,2,'at most one newly witnessed generation may query; if recovery fails this assertion must remain red')
  assert.ok(probes[1].generation>probes[0].generation)
  assert.equal(probes[1].accepted,true)
  assert.equal(model.state.returns,1);assert.equal(model.dynamic,false);assert.equal(physics.articulatedJoints,0)
  assert.equal(moves,oldMoves);assert.equal(places,oldPlaces+1)
  model.step({z:.5},sample);assert.equal(moves,oldMoves+1);assert.equal(probes.length,2);assert.equal(physics.articulatedJoints,0);step()
 }finally{model.dispose();assert.equal(physics.articulatedCount+physics.articulatedJoints,0);physics.dispose();character.dispose();mesh.geometry.dispose();mesh.material.dispose();rig.skeleton.dispose()}
})
