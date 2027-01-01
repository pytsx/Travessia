import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,makeWorld,simulate,studioSpec} from '../studio/world.js'
import {sceneInfo} from '../studio/authoring/scene-actions.js'
import {editStudioOperations,operationSteps} from '../studio/operations-authoring.js'
import {studioInteractions} from '../studio/world-interaction.js'
import {characterController} from '@travessia/engine/character-controller'
import {spawnCharacter} from '@travessia/engine'

const labels=['Entrar','Ativar','Aguardar']
function document(){
 const d={...blank(),entities:[{id:1,kind:'block',x:0,y:0,z:5.4,scale:1,yaw:0,solid:true}]}
 for(const step of [{kind:'reach',x:0,z:7,radius:.75,label:labels[0]},
  {kind:'interaction',entityId:1,actionId:'checkpoint-switch',label:labels[1]},
  {kind:'hold',x:0,z:7,radius:.75,durationTicks:25,label:labels[2]}])
  d.operations=editStudioOperations(d,{type:'add',step}).recipe
 return validate(d)
}
const order=[['0','1','2'],['0','2','1'],['1','0','2'],['1','2','0'],['2','0','1'],['2','1','0']]
const permuted=(d,indices)=>{const x=structuredClone(d),rows=x.operations.objectives;x.operations.objectives=indices.map(i=>rows[i]);return validate(JSON.parse(JSON.stringify(x)))}
const graphLabels=d=>operationSteps(d).map(o=>(o.target??o.marker).label)
test('canvas author scene projection follows the initial/next path for every valid serialized array order',()=>{
 const canonical=document()
 for(const indices of order){
  const imported=permuted(canonical,indices),before=JSON.stringify(imported)
  assert.deepEqual(sceneInfo(imported).steps,labels)
  assert.equal(sceneInfo(imported).goals,3)
  assert.deepEqual(sceneInfo(imported).steps,graphLabels(imported))
  assert.equal(JSON.stringify(imported),before)
  // Reopening must not normalize or rewrite the authored JSON merely to
  // obtain its presentation order.
  assert.equal(JSON.stringify(validate(JSON.parse(before))),before)
 }
 const empty=sceneInfo(blank());assert.equal(empty.goals,0);assert.deepEqual(empty.steps,[])
})
test('explicit authoring reorder changes the actual path and canvas projection together without renaming nodes',()=>{
 const d=permuted(document(),['2','0','1'])
 const prior=new Map(d.operations.objectives.map(o=>[o.id,{...o,next:null}]))
 d.operations=editStudioOperations(d,{type:'move',id:'objective-3',direction:-1}).recipe
 const expected=['Entrar','Aguardar','Ativar'],saved=validate(JSON.parse(JSON.stringify(d)))
 assert.deepEqual(saved.operations.objectives.map(o=>({...o,next:null})),['objective-1','objective-3','objective-2'].map(id=>prior.get(id)))
 assert.deepEqual(sceneInfo(saved).steps,expected)
 assert.deepEqual(graphLabels(saved),expected)
})
function fixture(doc,saved){
 const terrain=makeWorld(doc),sim=simulate(doc,terrain),physics=characterController(studioSpec,terrain.field,{splitSupport:false}),body=spawnCharacter(studioSpec,{z:7})
 const actor=()=>({...body,y:terrain.field.height(body.x,body.z)+body.y+.9})
 const r=studioInteractions(sim,{actor,clearSegment:(a,b,id)=>physics.clearSegment(a,b,id),document:doc,canReach:()=>body.grounded===true,saved})
 function tick(intent=false){physics.sync(sim.colliders());physics.step(body,1/60,{dx:0,dz:0});r.step(intent);sim.step(1/60)}
 return {r,tick,close(){r.dispose();physics.dispose();sim.dispose()}}
}
function play(doc){
 const f=fixture(doc);let saved
 try{
  assert.equal(f.r.status.operations.state.objective.current,'objective-1')
  f.tick()
  assert.equal(f.r.status.operations.state.objective.current,'objective-2')
  f.tick(true);for(let k=0;k<12;k++)f.tick()
  saved=JSON.parse(JSON.stringify(f.r.checkpoint()))
  assert.deepEqual(saved.progress.objective.completed,['objective-1','objective-2']);assert.deepEqual(saved.switches,[1])
  assert.equal(saved.progress.hold,9)
 }finally{f.close()}
 const resumed=fixture(doc,saved)
 try{
  assert.deepEqual(resumed.r.checkpoint(),saved)
  for(let k=0;k<16;k++)resumed.tick()
  const completed=resumed.r.checkpoint()
  assert.deepEqual(completed.progress.objective.completed,['objective-1','objective-2','objective-3'])
  assert.equal(completed.progress.objective.current,null)
  assert.deepEqual(completed.switches,[1])
  assert.equal(resumed.r.status.committed,0)
  return {saved,completed}
 }finally{resumed.close()}
}
test('actual Studio KCC, switch and hold progression stays byte-identical after serialized permutation and checkpoint reopen',()=>{
 const canonical=document(),imported=permuted(canonical,['2','1','0'])
 const first=play(canonical),second=play(imported)
 assert.deepEqual(second,first)
})
