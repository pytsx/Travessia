import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,makeWorld,simulate,studioSpec,validate} from '../studio/world.js'
import {studioInteractions} from '../studio/world-interaction.js'
import {characterController} from '@travessia/engine/character-controller'
import {spawnCharacter,validateAuthoredOperations} from '@travessia/engine'
import {editStudioOperations,operationConfig} from '../studio/operations-authoring.js'
import {history} from '../studio/history.js'
const block=(id,extra={})=>({id,kind:'block',x:0,y:0,z:5.4,scale:1,yaw:0,solid:true,dynamic:false,...extra})
const step=(entityId,actionId)=>({kind:'interaction',entityId,actionId,label:'Objeto '+entityId})
function document(entities,steps){
 const doc={...blank(),entities}
 for(const item of steps)doc.operations=editStudioOperations(doc,{type:'add',step:item}).recipe
 return validate(doc)
}
function repeat(doc){
 const next=structuredClone(doc),first=next.operations.objectives[0]
 first.next='objective-2';next.operations.objectives.push({...first,id:'objective-2',next:null})
 return next
}
function fixture(doc,saved){
 const terrain=makeWorld(doc),sim=simulate(doc,terrain),physics=characterController(studioSpec,terrain.field,{splitSupport:false}),body=spawnCharacter(studioSpec,{z:7})
 const actor=()=>({...body,y:terrain.field.height(body.x,body.z)+body.y+.9})
 const r=studioInteractions(sim,{actor,clearSegment:(a,b,id)=>physics.clearSegment(a,b,id),document:doc,canReach:()=>body.grounded===true&&Math.abs(body.y)<=.45,saved})
 function tick(intent=false,dx=0,dz=0){physics.sync(sim.colliders());physics.step(body,1/60,{dx,dz});r.step(intent);sim.step(1/60)}
 return {sim,r,body,tick,close(){r.dispose();physics.dispose();sim.dispose()}}
}

test('authored import and history reject an objective that would consume an already activated static switch again',()=>{
 const valid=document([block(1)],[step(1,'checkpoint-switch')]),bad=repeat(valid)
 // The shared graph is capable of a repeating interaction. The Studio
 // host alone declares checkpoint-switch irrevocable within this visit.
 assert.doesNotThrow(()=>validateAuthoredOperations(bad.operations,operationConfig(bad)))
 const h=history(valid,{load:validate,validate}),before=structuredClone(h.document),raw=JSON.stringify(bad)
 assert.throws(()=>validate(JSON.parse(raw)),/Checkpoint.*uma vez por visita/)
 assert.throws(()=>h.edit(draft=>{draft.operations=structuredClone(bad.operations)}),/Checkpoint.*uma vez por visita/)
 assert.equal(JSON.stringify(bad),raw);assert.deepEqual(h.document,before);assert.equal(h.canUndo,false)
 // The file is not rewritten or stripped. Explicitly repairing the
 // impossible second step retains the original stable target and objective.
 const repaired=JSON.parse(raw);repaired.operations.objectives.splice(1);repaired.operations.objectives[0].next=null
 assert.deepEqual(validate(repaired),valid)
})

test('two distinct static checkpoints both commit, reopen after the first, and complete without duplicate authorization',()=>{
 const d=document([block(1),block(2,{x:1.35})],[step(1,'checkpoint-switch'),step(2,'checkpoint-switch')])
 assert.deepEqual(validate(JSON.parse(JSON.stringify(d))),d)
 let saved;const f=fixture(d)
 try{
  f.tick();assert.equal(f.r.status.target,1)
  f.tick(true);for(let i=0;i<12;i++)f.tick()
  assert.equal(f.r.status.committed,1);assert.deepEqual(f.r.status.operations.switches,[1])
  assert.equal(f.r.status.operations.state.objective.current,'objective-2')
  saved=JSON.parse(JSON.stringify(f.r.checkpoint()))
 }finally{f.close()}
 const g=fixture(d,saved)
 try{
  g.tick();assert.equal(g.r.status.target,2)
  g.tick(true);for(let i=0;i<12;i++)g.tick()
  assert.equal(g.r.status.committed,1);assert.deepEqual(g.r.status.operations.switches,[1,2])
  assert.deepEqual(g.r.status.operations.state.objective.completed,['objective-1','objective-2'])
  assert.equal(g.r.status.operations.state.objective.current,null)
  for(let i=0;i<12;i++)g.tick(i===0)
  assert.equal(g.r.status.committed,1);assert.deepEqual(g.r.status.operations.switches,[1,2])
 }finally{g.close()}
})

test('repeated target remains valid for a repeatable physical push and commits twice through the same native resolver',()=>{
 const d=validate(repeat(document([block(1,{dynamic:true})],[step(1,'push')])))
 assert.deepEqual(validate(JSON.parse(JSON.stringify(d))),d)
 const f=fixture(d)
 try{
  f.tick();assert.equal(f.r.status.target,1)
  const initial=f.sim.interactionPosition(1).z
  f.tick(true);for(let i=0;i<24;i++)f.tick()
  assert.equal(f.r.status.committed,1);assert.equal(f.r.status.operations.state.objective.current,'objective-2')
  for(let i=0;i<100&&f.r.status.target!==1;i++)f.tick(false,0,-.04)
  assert.equal(f.r.status.target,1)
  f.tick(true);for(let i=0;i<24;i++)f.tick()
  assert.equal(f.r.status.committed,2)
  assert.deepEqual(f.r.status.operations.state.objective.completed,['objective-1','objective-2'])
  assert.ok(f.sim.interactionPosition(1).z<initial-.1);assert.deepEqual(f.r.status.operations.switches,[])
 }finally{f.close()}
})
