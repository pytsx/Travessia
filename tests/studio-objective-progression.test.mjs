import test from 'node:test'
import assert from 'node:assert/strict'
import {Channel,authoredOperations,spawnCharacter,validateAuthoredOperations} from '@travessia/engine'
import {characterController} from '@travessia/engine/character-controller'
import {blank,makeWorld,simulate,studioSpec,validate} from '../studio/world.js'
import {studioInteractions} from '../studio/world-interaction.js'
import {editStudioOperations,operationConfig,operationSteps,operationTrace} from '../studio/operations-authoring.js'
import {history} from '../studio/history.js'
import {assertJumpReceipt} from '../studio/workspace/hold-reset-browser.mjs'

const add=(doc,step)=>editStudioOperations(doc,{type:'add',step})
const hold=(extra={})=>({kind:'hold',x:0,z:7,radius:1,label:'Manter posição',durationTicks:120,...extra})
const reach={kind:'reach',x:0,z:8,radius:1,label:'Chegar'}
const edit=(doc,step)=>({...doc,operations:add(doc,step).recipe})

test('v2 is explicit and strict, legacy v1 untouched, history and reference cleanup atomic',()=>{
  const legacy=edit(blank(),reach),before=JSON.stringify(legacy.operations)
  const h=history(legacy,{load:structuredClone,validate})
  const write=recipe=>h.edit(doc=>{doc.operations=recipe})
  const next=add(h.document,hold())
  write(next.recipe)
  assert.equal(h.document.operations.version,2)
  assert.equal(operationSteps(h.document)[1].durationTicks,120)
  const saved=JSON.parse(JSON.stringify(h.document))
  assert.deepEqual(validate(saved),h.document)
  for(const invalid of [0,-1,1.5,36001,NaN,undefined,'120']){
    assert.throws(()=>add(h.document,hold({durationTicks:invalid})),/hold duration/)
  }
  for(const mutate of [
    r=>r.version=1,
    r=>r.objectives[1].markerId='missing',
    r=>r.objectives[1].script='eval',
    r=>r.objectives[1].next='objective-1',
  ]){
    const r=structuredClone(h.document.operations);mutate(r)
    assert.throws(()=>validateAuthoredOperations(r,operationConfig(h.document)),/Invalid authored operations/)
  }
  const updated=editStudioOperations(h.document,{type:'update',id:next.selection,step:hold({durationTicks:180})})
  assert.equal(updated.recipe.objectives[1].durationTicks,180)
  assert.equal(updated.recipe.objectives[1].markerId,next.recipe.objectives[1].markerId)
  const removed=editStudioOperations(h.document,{type:'remove',id:next.selection})
  assert.equal(JSON.stringify(removed.recipe),before)
  h.undo();assert.equal(JSON.stringify(h.document.operations),before)
  h.redo();assert.deepEqual(h.document.operations,next.recipe)
})

test('one existing Channel, authoritative readiness, exact integral ticks, no carry or fabricated commit',()=>{
  let actor={x:0,z:7},allowed=true,commits=0
  const d=edit(edit(blank(),hold({durationTicks:4})),hold({durationTicks:2}))
  const before=JSON.stringify(d)
  const config={...operationConfig(d),visit:'proof',sourceId:'player',
    host:{actor:()=>actor,position:()=>null,authorize:()=>false,visible:()=>false,
      commit:()=>{commits++;return false},canReach:()=>allowed}}
  const r=authoredOperations(d.operations,config),c=new Channel()
  const step=()=>r.step(r.tick+1)
  try{
    assert.deepEqual(r.status().hold,{elapsedTicks:0,durationTicks:4,fraction:0})
    for(let i=0;i<3;i++){
      assert.equal(step(),null)
      assert.equal(r.status().hold.fraction,c.update('objective-1',1,4))
    }
    assert.throws(()=>r.step(r.tick+2),/exactly once/)
    assert.equal(r.status().hold.elapsedTicks,3)
    allowed=false;assert.equal(step(),null)
    assert.equal(r.status().hold.fraction,c.update(null,1,4))
    allowed=true;step();actor={x:0,z:9};step()
    assert.equal(r.status().hold.elapsedTicks,0,'outside resets even after eligible tick')
    actor={x:0,z:7};step();actor=null;step()
    assert.equal(r.status().hold.elapsedTicks,0,'absent actor denied')
    actor={x:0,z:7};for(let i=0;i<3;i++)assert.equal(step(),null)
    assert.ok(Object.isFrozen(r.status().hold))
    const trace=operationTrace(r.authoring,r.status(),[])
    assert.equal(trace.hold.fraction,.75);assert.equal(trace.title,'Manter posição')
    assert.equal(step().from,'objective-1')
    assert.equal(r.status().hold.elapsedTicks,0,'next objective has fresh continuous channel')
    assert.equal(step(),null);assert.equal(step().from,'objective-2')
    assert.equal(r.status().goal,null);assert.ok(!Object.hasOwn(r.status(),'hold'))
    assert.equal(step(),null)
    assert.equal(commits,0);assert.deepEqual(r.drainEvents(),[])
    assert.equal(JSON.stringify(d),before)
    const fresh=authoredOperations(d.operations,config)
    assert.equal(fresh.status().hold.elapsedTicks,0);fresh.dispose()
  }finally{r.dispose()}
})

test('native Studio KCC and same interaction host: checkpoint then hold resets after actual exit',()=>{
  const doc=validate(edit(edit({...blank(),entities:[{id:1,kind:'block',x:0,y:0,z:5.4,scale:1,yaw:0,solid:true,dynamic:false}]},
    {kind:'interaction',entityId:1,actionId:'checkpoint-switch',label:'Confirmar retransmissor'}),
    hold({durationTicks:120})))
  const before=JSON.stringify(doc)
  const terrain=makeWorld(doc),sim=simulate(doc,terrain),physics=characterController(studioSpec,terrain.field,{splitSupport:false})
  const body=spawnCharacter(studioSpec,{z:7})
  const actor=()=>({...body,y:terrain.field.height(body.x,body.z)+body.y+.9})
  let resident=true
  const r=studioInteractions(sim,{actor,clearSegment:(a,b,id)=>physics.clearSegment(a,b,id),document:doc,
    canReach:()=>resident&&body.grounded===true&&Math.abs(body.y)<=.45})
  const step=(intent=false,dx=0,dz=0,jump=false)=>{
    physics.sync(sim.colliders());physics.step(body,1/60,{dx,dz,jump});r.step(intent);sim.step(1/60)
  }
  const state=()=>r.status.operations.state
  try{
    step();assert.equal(r.status.targetAction,'checkpoint-switch')
    step(true);for(let i=0;i<8;i++)step()
    assert.deepEqual(r.status.operations.switches,[1])
    assert.equal(state().goal.kind,'hold')
    for(let i=0;i<12;i++)step()
    assert.ok(state().hold.elapsedTicks>0)
    step(false,0,0,true)
    assert.equal(body.grounded,false,'actual capsule jump leaves support')
    assert.equal(state().hold.elapsedTicks,0)
    for(let i=0;i<90&&!body.grounded;i++)step()
    assert.equal(body.grounded,true)
    resident=false;step();assert.equal(state().hold.elapsedTicks,0)
    resident=true;for(let i=0;i<20;i++)step(false,.08,0)
    assert.ok(Math.abs(body.x)>1);assert.equal(state().hold.elapsedTicks,0)
    for(let i=0;i<20;i++)step(false,-.08,0)
    assert.ok(Math.abs(body.x)<.1);assert.ok(state().hold.elapsedTicks>0)
    resident=false;step();resident=true
    for(let i=0;i<119;i++)step()
    assert.equal(state().hold.elapsedTicks,119)
    step();assert.deepEqual(state().objective.completed,['objective-1','objective-2'])
    assert.equal(r.status.committed,1);assert.equal(JSON.stringify(doc),before)
  }finally{r.dispose();physics.dispose();sim.dispose()}
})


test('atomic jump receipt rejects positive airborne hold, fake/absent input, leaving zone or missing reaccumulation',()=>{
  const frame={tick:20,mode:'idle',grounded:true,x:0,z:7,value:14,max:240,hidden:false}
  const receipt={trusted:true,overflow:false,before:frame,frames:[
    {...frame,tick:21,mode:'air',grounded:false,value:0},
    {...frame,tick:25,mode:'air',grounded:false,value:0},
    {...frame,tick:42,value:8}
  ]}
  const marker={x:0,z:7,radius:.75,max:240}
  assert.equal(assertJumpReceipt(receipt,marker).airFrames,2)
  for(const mutate of [
    r=>r.trusted=false,
    r=>r.overflow=true,
    r=>r.before.value=0,
    r=>r.frames[1].value=1,
    r=>r.frames[0].x=2,
    r=>r.frames.splice(2),
    r=>r.frames.splice(0,2)
  ]){
    const bad=structuredClone(receipt);mutate(bad)
    assert.throws(()=>assertJumpReceipt(bad,marker))
  }
})
