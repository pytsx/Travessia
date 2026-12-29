import assert from 'node:assert/strict'
import test from 'node:test'
import {Scene,Vector3} from '@travessia/engine/three'
import {createVfx} from '@travessia/engine/vfx'
import {authoredOperations} from '@travessia/engine'
import {blank,validate,actorSpec} from '../studio/world.js'
import {history} from '../studio/history.js'
import {compileLibrary,saveRecipe,bindRecipe} from '../studio/authoring/library.js'
import {editStudioOperations,operationConfig,validateStudioOperations} from '../studio/operations-authoring.js'
import {operationPresentation} from '../studio/operation-presentation.js'
import {operationVfxTarget,operationVfxTargets,operationVfxRouter} from '../studio/operation-vfx.js'
import dust from '../studio/vfx/dust.json' with {type:'json'}

const block={id:1,kind:'block',x:0,y:0,z:5.4,yaw:0,scale:1,solid:true}
const effect={version:1,seed:10,components:[{type:'ring',duration:.2,size:.5}]}
function doc(){
  const plain={...blank(),entities:[block]}
  const operations=editStudioOperations(plain,{type:'add',step:{kind:'interaction',entityId:1,actionId:'checkpoint-switch',label:'Marco'}}).recipe
  const result={...plain,operations}
  saveRecipe(result,'vfx','signal',effect)
  return result
}
test('existing library compiles operation target as one-shot point link outside autoplay bindings, JSON/history stable',()=>{
  const d=doc()
  saveRecipe(d,'vfx','dust',dust);bindRecipe(d,'dust','floor','root',true)
  const legacy=compileLibrary(d,actorSpec.actions)
  assert.equal(legacy.operationBindings,undefined)
  assert.equal(legacy.bindings.length,1)
  assert.deepEqual(operationVfxTargets(d),[{target:'operation:target-1',label:'Marco · operação aceita'}])
  assert.equal(operationVfxTarget(1),undefined)
  assert.throws(()=>operationVfxTarget('operation:1'),/ID/)
  bindRecipe(d,'signal','operation:target-1')
  assert.equal(d.studioRecipes.links[1].loop,false)
  const compiled=compileLibrary(d,actorSpec.actions)
  assert.deepEqual(compiled.bindings,legacy.bindings)
  assert.equal(compiled.operationBindings.length,1)
  assert.equal(compiled.operationBindings[0].targetId,'target-1')
  assert.equal(compiled.operationBindings[0].plan,compiled.byKey.get('signal').plan)
  const source=JSON.stringify(d)
  assert.deepEqual(validate(JSON.parse(source)),d)
  assert.deepEqual(compileLibrary(JSON.parse(source),actorSpec.actions).operationBindings,compiled.operationBindings)
  const h=history(d,{load:validate,validate})
  for(const mutation of [
    next=>next.studioRecipes.links[1].target='operation:other',
    next=>next.studioRecipes.links[1].target='operation:1',
    next=>next.studioRecipes.links[1].anchor='hand_l',
    next=>next.studioRecipes.links[1].loop=true,
    next=>delete next.operations,
    next=>next.studioRecipes.items=next.studioRecipes.items.filter(item=>item.key!=='signal'),
    next=>next.studioRecipes.items.find(item=>item.key==='signal').data={version:1,components:[{type:'ring',socket:'hand_l'}]},
    next=>next.studioRecipes.links.push({...next.studioRecipes.links[1]})
  ]){
    assert.throws(()=>h.edit(mutation));assert.equal(h.canUndo,false);assert.deepEqual(h.document,d)
  }
  h.edit(next=>{next.studioRecipes.links.pop();delete next.operations})
  h.undo();assert.deepEqual(h.document,d)
  h.redo();assert.equal(h.document.operations,undefined)
  assert.equal(JSON.stringify(d),source)
})

test('operation event links share existing eight VFX budget and cannot masquerade as other recipe families',()=>{
  const d=doc()
  bindRecipe(d,'signal','operation:target-1')
  for(let i=0;i<7;i++){saveRecipe(d,'vfx','effect'+i,effect);bindRecipe(d,'effect'+i,'floor')}
  assert.equal(compileLibrary(d).bindings.length,7)
  assert.equal(compileLibrary(d).operationBindings.length,1)
  saveRecipe(d,'vfx','over',effect);bindRecipe(d,'over','operation:target-1')
  assert.throws(()=>compileLibrary(d),/oito efeitos/)
  d.studioRecipes.links.pop()
  saveRecipe(d,'surface','stone',{version:1,preset:'stone'})
  bindRecipe(d,'stone','operation:target-1')
  assert.throws(()=>compileLibrary(d),/oito efeitos|Efeito de operação/)
  d.studioRecipes.links.pop();d.studioRecipes.links.shift()
  bindRecipe(d,'stone','operation:target-1')
  assert.throws(()=>compileLibrary(d),/Efeito de operação/)
})

test('real native authoredOperations events route once to actual VFX factory at committed world point; no autoplay or failed/cancelled/replayed receipts',()=>{
  const d=doc();bindRecipe(d,'signal','operation:target-1')
  const compiled=compileLibrary(d),projector=operationPresentation(validateStudioOperations(d)),route=operationVfxRouter(compiled.operationBindings)
  assert.equal(compiled.bindings.length,0)
  const scene=new Scene(),fx=createVfx(scene,{particles:128,effects:4,segments:192,spheres:4})
  let permitted=true,accepted=false,visible=true,sequence=0
  const pos={x:0,y:.5,z:5.4}
  const runtime=authoredOperations(d.operations,{...operationConfig(d),visit:'studio-preview',sourceId:'player',
    host:{actor:()=>({x:0,y:.9,z:7,yaw:0}),position:()=>pos,authorize:()=>!accepted,visible:()=>visible,
      commit:()=>{if(!permitted)return false;accepted=true;return true},canReach:()=>true}})
  const request=()=>runtime.request(++sequence,runtime.resolve())
  const tick=n=>{for(let i=0;i<n;i++)runtime.step(runtime.tick+1)}
  const drain=()=>runtime.drainEvents().flatMap(e=>route(projector.accept(e)))
  try{
    for(let i=0;i<60;i++)fx.update(1/60,new Vector3(0,1,7))
    assert.equal(fx.stats.effects,0)
    visible=false;assert.equal(request().accepted,false);tick(8);assert.deepEqual(drain(),[])
    visible=true;request();tick(2);assert.deepEqual(drain(),[]);runtime.cancel('input-lost');tick(8);assert.deepEqual(drain(),[])
    permitted=false;request();tick(4);assert.deepEqual(drain(),[]);assert.equal(fx.stats.effects,0)
    tick(8);permitted=true;request();tick(3);assert.deepEqual(drain(),[]);tick(1)
    const event=runtime.drainEvents().find(e=>e.phase==='committed')
    const receipt=projector.accept(event),cues=route(receipt)
    assert.equal(cues.length,1);assert.equal(cues[0].key,'signal');assert.deepEqual(cues[0].position,pos)
    assert.ok(Object.isFrozen(cues)&&Object.isFrozen(cues[0]))
    const handles=cues.map(c=>fx.play(compiled.byKey.get(c.key).plan,{position:c.position,event:c.event}))
    assert.ok(handles[0]);assert.equal(fx.stats.effects,1)
    // The existing native factory dedups even if a live handle is requested
    // twice, while the shared projection prevents replay after expiration.
    assert.equal(fx.play(compiled.byKey.get(cues[0].key).plan,{position:cues[0].position,event:cues[0].event}),handles[0])
    assert.equal(fx.stats.effects,1)
    fx.update(1/60,new Vector3(0,1,7))
    assert.ok(fx.stats.drawCalls>0)
    for(let i=0;i<180;i++)fx.update(1/60,new Vector3(0,1,7))
    assert.equal(fx.stats.effects,0)
    assert.deepEqual(route(receipt),[],'retained projected receipt cannot replay after effect slot expires')
    assert.deepEqual(route(projector.accept(event)),[])
    tick(8);assert.equal(request().accepted,false);tick(12);assert.deepEqual(drain(),[])
    assert.equal(runtime.status().objective.current,null)
  }finally{runtime.dispose();fx.dispose()}
  assert.equal(scene.children.length,0)
})

import {Group} from '@travessia/engine/three'
import {makeWorld,simulate,studioSpec} from '../studio/world.js'
import {studioInteractions} from '../studio/world-interaction.js'
import {characterController} from '@travessia/engine/character-controller'
import {spawnCharacter} from '@travessia/engine'
import {playback} from '../studio/authoring/playback.js'

test('actual Studio interaction host and same shared playback: no edit autoplay, denied/cancelled zero, accepted one and retiring, next visit fresh',()=>{
  const d=doc();bindRecipe(d,'signal','operation:target-1')
  // Also configure a native audio cue so both presentations must share the
  // same accepted receipt, not separate world interaction engines.
  d.audio={version:1,cues:[{id:'signal',asset:'bell',category:'signal',priority:2,gain:.5,rate:1,reference:4,cutoff:4000,loop:false,anchor:'world',offset:0,duration:1}],emitters:[{id:'operation',cue:'signal',trigger:'operation',target:'target-1',position:{x:20,y:0,z:20}}]}
  validate(d);const before=structuredClone(d)
  const terrain=makeWorld(d),sim=simulate(d,terrain),physics=characterController(studioSpec,terrain.field,{splitSupport:false}),body=spawnCharacter(studioSpec,{z:7})
  const scene=new Scene(),cam=new Group();cam.position.set(0,1,7)
  const library=compileLibrary(d),opts={scene,cam,height:(x,z)=>terrain.field.height(x,z),visuals:new Map(),particles:128}
  const editing=playback(library,opts)
  editing.draw(sim,1);assert.equal(editing.inspect().effects,0)
  assert.equal(scene.children.length,0);editing.dispose()
  const player={root:new Group()}
  let shown=playback(library,{...opts,player}),visible=false,t=0
  const actor=()=>({...body,y:terrain.field.height(body.x,body.z)+body.y+.9})
  const session=()=>studioInteractions(sim,{actor,clearSegment:(a,b,id)=>visible&&physics.clearSegment(a,b,id),document:d,canReach:()=>body.grounded===true,onOperationPresentation:receipt=>shown.operationCue(receipt)})
  let op=session()
  const step=(use=false)=>{physics.sync(sim.colliders());physics.step(body,1/60,{dx:0,dz:0});op.step(use);sim.step(1/60);t+=1/60;shown.draw(sim,t)}
  try{
    step();assert.equal(op.status.target,undefined);step(true);for(let i=0;i<12;i++)step()
    assert.deepEqual(sim.drainAudioFacts(),[]);assert.equal(shown.inspect().effects,0)
    visible=true;step();assert.equal(op.status.target,1);step(true);op.cancel();for(let i=0;i<12;i++)step()
    assert.deepEqual(sim.drainAudioFacts(),[]);assert.equal(shown.inspect().effects,0)
    step(true);for(let i=0;i<2;i++){step(true);assert.equal(shown.inspect().effects,0)}
    step(true);assert.equal(op.status.committed,1);assert.equal(shown.inspect().effects,1)
    const facts=sim.drainAudioFacts();assert.equal(facts.length,1);assert.equal(facts[0].target,'target-1')
    assert.deepEqual(facts[0].position,op.status.operations.accepted[0].position)
    for(let i=0;i<180;i++)step(true)
    assert.equal(shown.inspect().effects,0);assert.deepEqual(sim.drainAudioFacts(),[])
    assert.equal(op.status.committed,1)
    shown.dispose();assert.equal(scene.children.length,0);op.dispose()
    // A new play visit uses exactly the same common factory lifecycle.
    shown=playback(library,{...opts,player});op=session();step();step(true);for(let i=0;i<3;i++)step()
    assert.equal(shown.inspect().effects,1);assert.equal(op.status.committed,1)
    assert.equal(sim.drainAudioFacts().length,1)
    assert.deepEqual(d,before)
  }finally{op.dispose();shown.dispose();physics.dispose();sim.dispose()}
  assert.equal(scene.children.length,0)
})
