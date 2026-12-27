import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,makeWorld,simulate,studioSpec,validate} from '../studio/world.js'
import {studioInteractions} from '../studio/world-interaction.js'
import {characterController} from '@travessia/engine/character-controller'
import {spawnCharacter} from '@travessia/engine'
import {editStudioOperations} from '../studio/operations-authoring.js'
const entity=(id,extra={})=>({id,kind:'block',x:0,y:0,z:5.4,scale:1,yaw:0,solid:true,dynamic:false,...extra})
function document(wall=false){
  const d={...blank(),entities:[entity(1,{dynamic:true}),entity(2,{x:2.4}),...(wall?[entity(3,{x:2.4,z:6.1})]:[])]}
  for(const step of [
    {kind:'interaction',entityId:1,actionId:'push',label:'Caixa'},
    {kind:'interaction',entityId:2,actionId:'checkpoint-switch',label:'Checkpoint'},
    {kind:'reach',x:2.4,z:9,radius:.5,label:'Marco'}
  ])d.operations=editStudioOperations(d,{type:'add',step}).recipe
  return validate(d)
}
function fixture(doc){
  const terrain=makeWorld(doc),sim=simulate(doc,terrain),physics=characterController(studioSpec,terrain.field,{splitSupport:false}),body=spawnCharacter(studioSpec,{z:7})
  const actor=()=>({...body,y:terrain.field.height(body.x,body.z)+body.y+.9})
  const session=()=>studioInteractions(sim,{actor,clearSegment:(a,b,id)=>physics.clearSegment(a,b,id),document:doc,canReach:()=>body.grounded===true&&Math.abs(body.y)<=.45})
  let r=session()
  function tick(intent=false,dx=0,dz=0){physics.sync(sim.colliders());physics.step(body,1/60,{dx,dz});r.step(intent);sim.step(1/60)}
  return {sim,body,tick,get status(){return r.status},cancel(){r.cancel()},reset(){r.dispose();r=session()},dispose(){r.dispose();physics.dispose();sim.dispose()}}
}
test('real Studio host accepts physical push and stateful static switch, reach, repeat denial and new visit reset',()=>{
  const doc=document(),before=structuredClone(doc),f=fixture(doc)
  try{
    f.tick();assert.equal(f.status.target,1)
    const start=f.sim.interactionPosition(1)
    f.tick(true);f.cancel();for(let k=0;k<18;k++)f.tick()
    assert.equal(f.status.committed,0);assert.equal(f.status.cancelled,1)
    assert.equal(f.status.operations.state.objective.current,'objective-1')
    f.tick(true);for(let k=0;k<70;k++)f.tick()
    assert.equal(f.status.committed,1);assert.ok(start.z-f.sim.interactionPosition(1).z>.25)
    for(let k=0;k<30;k++)f.tick(false,.08,0)
    assert.equal(f.status.targetAction,'checkpoint-switch');assert.equal(f.status.target,2)
    f.tick(true);for(let k=0;k<12;k++)f.tick()
    assert.equal(f.status.committed,2);assert.deepEqual(f.status.operations.switches,[2])
    assert.equal(f.status.operations.state.objective.current,'objective-3')
    f.tick(true);for(let k=0;k<8;k++)f.tick()
    assert.equal(f.status.committed,2);assert.deepEqual(f.status.operations.switches,[2])
    for(let k=0;k<25;k++)f.tick(false,0,.08)
    assert.deepEqual(f.status.operations.state.objective.completed,['objective-1','objective-2','objective-3'])
    assert.deepEqual(f.status.operations.accepted.map(e=>e.actionId),['push','checkpoint-switch'])
    assert.deepEqual(doc,before)
    f.reset();f.tick();assert.equal(f.status.committed,0);assert.deepEqual(f.status.operations.switches,[])
    assert.equal(f.status.operations.state.objective.current,'objective-1')
  }finally{f.dispose()}
})
test('real Studio host wall denies switch, doc validation prevents dangling refs or invalid static push import at 256m',()=>{
  const doc=document(true),f=fixture(doc)
  try{
    f.tick();f.tick(true);for(let k=0;k<70;k++)f.tick()
    for(let k=0;k<30;k++)f.tick(false,.08,0)
    assert.equal(f.status.target,undefined)
    f.tick(true);for(let k=0;k<18;k++)f.tick()
    assert.equal(f.status.committed,1);assert.deepEqual(f.status.operations.switches,[])
    assert.equal(f.status.operations.state.objective.current,'objective-2')
  }finally{f.dispose()}
  assert.throws(()=>validate({...doc,entities:doc.entities.filter(e=>e.id!==2)}),/target/)
  assert.throws(()=>validate({...doc,worldSize:256,entities:doc.entities.map(e=>({...e,dynamic:false}))}),/não suporta/)
  assert.doesNotThrow(()=>validate({...doc,worldSize:256}))
  assert.doesNotThrow(()=>validate({...blank(),worldSize:256}))
})
