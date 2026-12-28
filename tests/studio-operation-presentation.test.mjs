import test from 'node:test'
import assert from 'node:assert/strict'
import {authoredOperations} from '@travessia/engine'
import {validateStudioOperations,editStudioOperations,operationConfig} from '../studio/operations-authoring.js'
import {operationPresentationTargets,operationPresentation} from '../studio/operation-presentation.js'

const block={id:1,kind:'block',x:0,y:0,z:5.4,yaw:0,scale:1,solid:true}
const original={version:1,world:'travessia-studio',relief:'flat',seed:42,amplitude:3,entities:[block]}
const authored=()=>{
  const operations=editStudioOperations(original,{type:'add',step:{kind:'interaction',entityId:1,actionId:'checkpoint-switch',label:'Confirmar marco'}}).recipe
  return {...structuredClone(original),operations}
}
function native(doc){
  let allowed=true,visible=true,accept=true,active=false,n=0,seq=0
  const pos={x:0,y:.5,z:5.4}
  const runtime=authoredOperations(doc.operations,{...operationConfig(doc),visit:'studio-preview',sourceId:'player',
    host:{actor:()=>({x:0,y:.9,z:7,yaw:0}),position:()=>pos,authorize:()=>allowed&&!active,visible:()=>visible,
      commit:()=>{n++;if(!accept)return false;active=true;return true},canReach:()=>true}})
  return {runtime,pos,get calls(){return n},set allowed(v){allowed=v},set visible(v){visible=v},set accept(v){accept=v},
    request:()=>runtime.request(++seq,runtime.resolve()),step:n=>{for(let i=0;i<n;i++)runtime.step(runtime.tick+1)},dispose:()=>runtime.dispose()}
}

test('stable operation target choices roundtrip authored graph, legacy absence and immutable data',()=>{
  assert.deepEqual(operationPresentationTargets(undefined),[])
  const doc=authored(),recipe=validateStudioOperations(doc),before=JSON.stringify(doc)
  const choices=operationPresentationTargets(recipe)
  assert.deepEqual(choices,[{id:'target-1',label:'Confirmar marco · checkpoint-switch',triggers:['operation']}])
  assert.ok(Object.isFrozen(choices)&&Object.isFrozen(choices[0]))
  assert.deepEqual(operationPresentationTargets(validateStudioOperations(JSON.parse(before))),choices)
  assert.equal(JSON.stringify(doc),before)
  // Native asset key and entity IDs are intentionally NOT target IDs.
  assert.notEqual(choices[0].id,String(block.id))
})

test('actual authoredOperations stream: denied LOS, cancellation, rejected host, then one accepted fact at native fixed marker',()=>{
  const doc=authored(),before=structuredClone(doc),f=native(doc),p=operationPresentation(validateStudioOperations(doc))
  const project=()=>f.runtime.drainEvents().map(e=>p.accept(e)).filter(Boolean)
  try{
    f.visible=false;assert.equal(f.request().accepted,false);f.step(8);assert.deepEqual(project(),[]);assert.equal(f.calls,0)
    f.visible=true;assert.equal(f.request().accepted,true);f.step(2);assert.deepEqual(project(),[])
    f.runtime.cancel('input-lost');f.step(8);assert.deepEqual(project(),[]);assert.equal(f.calls,0)
    f.accept=false;assert.equal(f.request().accepted,true);f.step(4);assert.deepEqual(project(),[]);assert.equal(f.calls,1)
    f.step(8);f.accept=true
    assert.equal(f.request().accepted,true)
    f.step(3);assert.deepEqual(project(),[])
    f.step(1);const raw=f.runtime.drainEvents(),committed=raw.find(e=>e.phase==='committed')
    assert.ok(committed)
    const fact=p.accept(committed)
    assert.deepEqual(fact,{trigger:'operation',target:'target-1',token:committed.token,tick:committed.tick,position:f.pos})
    assert.ok(Object.isFrozen(fact)&&Object.isFrozen(fact.position))
    assert.equal(p.accept(committed),null)
    assert.equal(f.runtime.status().objective.current,null)
    f.step(8);assert.deepEqual(project(),[])
    assert.equal(f.request().accepted,false);f.step(10);assert.deepEqual(project(),[])
    assert.equal(f.calls,2);assert.deepEqual(doc,before)
    // New native visit is explicitly new authority, not a repeat of old HUD.
    const reopened=native(JSON.parse(JSON.stringify(doc))),next=operationPresentation(validateStudioOperations(doc))
    try{reopened.request();reopened.step(4);assert.equal(reopened.runtime.drainEvents().map(e=>next.accept(e)).filter(Boolean).length,1)}
    finally{reopened.dispose()}
  }finally{f.dispose()}
})

test('presentation rejects incomplete/unmatched/stale/preview receipts, does not poison token for later actual valid event',()=>{
  const p=operationPresentation(validateStudioOperations(authored())),valid={phase:'committed',sourceId:'player',targetId:'target-1',actionId:'checkpoint-switch',token:5,tick:12,position:{x:3,y:2,z:1}}
  for(const change of [
    {phase:'started'},{phase:'cancelled'},{phase:'ended'},{phase:'preview'},
    {sourceId:'other'},{targetId:'other-target'},{actionId:'push'},
    {token:0},{token:Infinity},{tick:-1},{tick:1.5},{position:{x:0,y:NaN,z:0}}
  ])assert.equal(p.accept({...valid,...change}),null)
  const projected=p.accept(valid);assert.ok(projected);valid.position.x=100
  assert.equal(projected.position.x,3)
  assert.equal(p.accept(valid),null)
  assert.equal(p.accept({...valid,token:4,tick:15}),null)
  assert.equal(p.accept({...valid,token:6,tick:11}),null)
  assert.ok(p.accept({...valid,token:6,tick:16}))
  assert.equal(operationPresentation(undefined).accept(valid),null)
})
