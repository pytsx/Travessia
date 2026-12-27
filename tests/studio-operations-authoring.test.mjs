import test from 'node:test'
import assert from 'node:assert/strict'
import {editStudioOperations,operationSteps,studioOperationActions,validateStudioOperations,entityOperationActions,operationConfig,operationTrace} from '../studio/operations-authoring.js'
import {history} from '../studio/history.js'
import {authoredOperations} from '../engine/src/authored-operations.js'

const world=()=>({worldSize:64,entities:[
  {id:1,kind:'block',solid:true,dynamic:true},
  {id:2,kind:'block',solid:true},
  {id:3,kind:'actor',solid:true},
  {id:4,kind:'ball',solid:true}
]})
const add=(doc,step)=>editStudioOperations(doc,{type:'add',step})
function commit(h,next){
  h.edit(doc=>{if(next.recipe===undefined)delete doc.operations;else doc.operations=next.recipe})
}
const codec={load:structuredClone,validate:validateStudioOperations}
test('authoring adds stable IDs, orders/updates/removes objective steps via existing document history',()=>{
  const h=history(world(),codec)
  const a=add(h.document,{kind:'interaction',entityId:1,actionId:'push',label:'Caixa'});commit(h,a)
  const b=add(h.document,{kind:'interaction',entityId:2,actionId:'checkpoint-switch',label:'Checkpoint'});commit(h,b)
  const c=add(h.document,{kind:'reach',x:2.4,z:9,radius:.5,label:'Marco'});commit(h,c)
  const original=h.document,steps=operationSteps(original)
  assert.deepEqual(steps.map(s=>s.id),[a.selection,b.selection,c.selection])
  assert.deepEqual(steps.map(s=>(s.target??s.marker).id),['target-1','target-2','marker-1'])
  const moved=editStudioOperations(h.document,{type:'move',id:c.selection,direction:-1});commit(h,moved)
  assert.deepEqual(operationSteps(h.document).map(s=>s.id),[a.selection,c.selection,b.selection])
  const updated=editStudioOperations(h.document,{type:'update',id:c.selection,step:{kind:'reach',x:7,z:9,radius:1,label:'Marco novo'}});commit(h,updated)
  assert.equal(operationSteps(h.document)[1].marker.id,'marker-1')
  assert.equal(operationSteps(h.document)[1].marker.x,7)
  const removed=editStudioOperations(h.document,{type:'remove',id:b.selection});commit(h,removed)
  assert.equal(h.document.operations.targets.length,1)
  h.undo();assert.equal(h.document.operations.targets.length,2)
  h.undo();h.undo();assert.deepEqual(h.document,original)
  const parsed=JSON.parse(JSON.stringify(h.document));assert.deepEqual(validateStudioOperations(parsed),original.operations)
})
test('invalid entity/action/marker/sector edits are rejected before history, no deletion or silent migration',()=>{
  const h=history(world(),codec)
  const snapshot=h.document
  assert.deepEqual(entityOperationActions(snapshot,snapshot.entities[0]),['push'])
  assert.deepEqual(entityOperationActions(snapshot,snapshot.entities[1]),['checkpoint-switch'])
  assert.deepEqual(entityOperationActions(snapshot,snapshot.entities[2]),[])
  assert.throws(()=>add(snapshot,{kind:'interaction',entityId:2,actionId:'push',label:'Errado'}),/não suporta/)
  assert.throws(()=>add(snapshot,{kind:'reach',x:32,z:0,radius:1,label:'Fora'}),/bounds/)
  assert.doesNotThrow(()=>add({...snapshot,worldSize:256},{kind:'reach',x:96,z:0,radius:1,label:'Setor'}))
  assert.throws(()=>add({...snapshot,worldSize:256},{kind:'reach',x:128,z:0,radius:1,label:'Fora'}),/bounds/)
  assert.deepEqual(h.document,snapshot);assert.equal(h.canUndo,false)
  const a=add(snapshot,{kind:'interaction',entityId:1,actionId:'push',label:'Caixa'});commit(h,a)
  const existing=h.document
  assert.throws(()=>h.edit(doc=>doc.entities.shift()),/target/)
  h.edit(doc=>{doc.worldSize=256});assert.equal(h.document.worldSize,256);h.undo();assert.deepEqual(h.document,existing)
  assert.throws(()=>add(existing,{kind:'interaction',entityId:1,actionId:'push',label:'Duplicado'}),/target/)
  assert.deepEqual(h.document,existing)
  const last=editStudioOperations(existing,{type:'remove',id:a.selection});commit(h,last)
  assert.equal(h.document.operations,undefined)
  h.edit(doc=>{doc.worldSize=256});assert.equal(h.document.worldSize,256)
})
test('trace shows only actual accepted commit records; authoring state remains separate',()=>{
  const doc=world()
  doc.operations=add(doc,{kind:'interaction',entityId:2,actionId:'checkpoint-switch',label:'Ativar'}).recipe
  let switched=false
  const r=authoredOperations(doc.operations,{...operationConfig(doc),visit:'ui-1',sourceId:'player',host:{
    actor:()=>({x:0,y:.9,z:7,yaw:0}),position:()=>({x:0,y:.9,z:5.4}),
    authorize:()=>!switched,visible:()=>true,canReach:()=>true,
    commit:()=>{switched=true;return true}
  }})
  try{
    r.request(1,r.resolve())
    let trace=operationTrace(r.authoring,r.status(),r.drainEvents())
    assert.equal(trace.progress,'0 / 1');assert.deepEqual(trace.trace,[])
    for(let i=0;i<studioOperationActions['checkpoint-switch'].commitTick;i++)r.step(r.tick+1)
    trace=operationTrace(r.authoring,r.status(),r.drainEvents())
    assert.equal(switched,true);assert.equal(trace.title,'Objetivos concluídos')
    assert.equal(trace.progress,'1 / 1');assert.deepEqual(trace.trace,[{tick:4,text:'Ativar · Ativar checkpoint'}])
    assert.equal(doc.operations.objectives.length,1)
  }finally{r.dispose()}
})
