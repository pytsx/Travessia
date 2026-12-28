import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,makeWorld,simulate,studioSpec,validate} from '../studio/world.js'
import {studioInteractions} from '../studio/world-interaction.js'
import {characterController} from '@travessia/engine/character-controller'
import {spawnCharacter} from '@travessia/engine'
import {editStudioOperations} from '../studio/operations-authoring.js'
import {history} from '../studio/history.js'
const e=(id,x,z,dynamic=false)=>({id,kind:'block',x,z,y:0,scale:1,yaw:0,solid:true,dynamic})
const cue={id:'sound',asset:'noise',category:'effects',priority:2,gain:.5,rate:1,reference:4,cutoff:4000,loop:false,anchor:'world',offset:0,duration:.25}
const pos={x:0,y:1,z:5.4}
const recipe={version:1,cues:[cue],emitters:[{id:'push',cue:'sound',trigger:'push',target:'1',position:pos},
  {id:'contact',cue:'sound',trigger:'contact',target:'2',position:{x:3,y:1,z:0}}]}
function doc(){let d={...blank(),entities:[e(1,0,5.4,true),e(2,3,0)],audio:recipe}
  d.operations=editStudioOperations(d,{type:'add',step:{kind:'interaction',entityId:1,actionId:'push',label:'Caixa'}}).recipe
  return validate(d)}
test('real native accepted operation push once, no cancelled/held/duplicate, contact exact object',()=>{
  const d=doc(),terrain=makeWorld(d),sim=simulate(d,terrain),physics=characterController(studioSpec,terrain.field,{splitSupport:false}),body=spawnCharacter(studioSpec,{z:7})
  const actor=()=>({...body,y:terrain.field.height(body.x,body.z)+body.y+.9})
  const r=studioInteractions(sim,{actor,clearSegment:(a,b,id)=>physics.clearSegment(a,b,id),document:d,canReach:()=>body.grounded===true})
  const tick=(intent=false)=>{physics.sync(sim.colliders());physics.step(body,1/60,{dx:0,dz:0});r.step(intent);sim.step(1/60)}
  try{
    tick();tick(true);r.cancel();for(let k=0;k<18;k++)tick()
    assert.equal(r.status.committed,0);assert.deepEqual(sim.drainAudioFacts(),[])
    tick(true);for(let k=0;k<70;k++)tick()
    assert.equal(r.status.committed,1)
    const facts=sim.drainAudioFacts()
    assert.equal(facts.length,1);assert.equal(facts[0].trigger,'push');assert.equal(facts[0].target,'1')
    assert.ok(Number.isFinite(facts[0].at)&&facts[0].position.z>5)
    for(let k=0;k<30;k++)tick();assert.deepEqual(sim.drainAudioFacts(),[])
    sim.fire({x:3,y:.5,z:5},{x:0,y:0,z:-1},20,0)
    for(let k=0;k<60;k++)tick()
    const hit=sim.drainAudioFacts()
    assert.equal(hit.length,1);assert.equal(hit[0].trigger,'contact');assert.equal(hit[0].target,'2')
    assert.notEqual(hit[0].id,facts[0].id);assert.ok(hit[0].at>facts[0].at)
    assert.ok(Math.abs(hit[0].position.x-3)<.01&&hit[0].position.z<1)
  }finally{r.dispose();physics.dispose();sim.dispose()}
})
test('invalid audio target/unsupported scene rejected before history, old doc silence and static coordinates',()=>{
  const d=doc(),h=history(d,{load:validate,validate})
  assert.throws(()=>h.edit(next=>{next.entities=next.entities.filter(e=>e.id!==2)}),/alvo/)
  assert.equal(h.canUndo,false);assert.deepEqual(h.document,d)
  const old=blank();assert.equal(validate(old).audio,undefined)
  assert.throws(()=>validate({...blank(),worldSize:256,audio:recipe}),/estática/)
  const staticRecipe={version:1,cues:[cue],emitters:[{id:'manual',cue:'sound',trigger:'manual',position:{x:125,y:2,z:-125}}]}
  assert.doesNotThrow(()=>validate({...blank(),worldSize:256,audio:staticRecipe}))
  assert.throws(()=>validate({...blank(),audio:staticRecipe}),/fora/)
})

test('operation cue document history refuses removing linked operation, preserves v1 and roundtrips stable target',()=>{
  const old={...blank(),worldSize:256,entities:[e(1,0,5.4)]}
  const operations=editStudioOperations(old,{type:'add',step:{kind:'interaction',entityId:1,actionId:'checkpoint-switch',label:'Marco'}}).recipe
  const audio={version:1,cues:[cue],emitters:[{id:'confirm',cue:'sound',trigger:'operation',target:'target-1',position:pos}]}
  const d=validate({...old,operations,audio}),h=history(d,{load:validate,validate})
  assert.deepEqual(validate(JSON.parse(JSON.stringify(d))),d)
  assert.throws(()=>h.edit(next=>{delete next.operations}),/alvo/)
  assert.equal(h.canUndo,false);assert.deepEqual(h.document,d)
  assert.throws(()=>h.edit(next=>{next.operations.targets[0].id='target-2';next.operations.objectives[0].targetId='target-2'}),/alvo/)
  assert.equal(h.canUndo,false);assert.deepEqual(h.document,d)
  h.edit(next=>{next.audio.emitters[0].trigger='manual';delete next.audio.emitters[0].target;delete next.operations})
  assert.equal(h.canUndo,true);assert.equal(h.document.operations,undefined)
  h.undo();assert.deepEqual(h.document,d)
  h.redo();assert.equal(h.document.operations,undefined)
})

test('production Studio KCC commits actual operation audio once: wall, cancel, held/repeat and fresh visit',()=>{
  const plain={...blank(),entities:[e(1,0,5.4)]}
  const operations=editStudioOperations(plain,{type:'add',step:{kind:'interaction',entityId:1,actionId:'checkpoint-switch',label:'Marco'}}).recipe
  const audio={version:1,cues:[cue],emitters:[{id:'confirm',cue:'sound',trigger:'operation',target:'target-1',position:{x:88,y:0,z:88}}]}
  // Emitter authored point must be valid, but not used for accepted event.
  audio.emitters[0].position={x:20,y:0,z:20}
  const d=validate({...plain,operations,audio}),snapshot=structuredClone(d)
  function native(doc){
    const terrain=makeWorld(doc),sim=simulate(doc,terrain),physics=characterController(studioSpec,terrain.field,{splitSupport:false}),body=spawnCharacter(studioSpec,{z:7})
    const actor=()=>({...body,y:terrain.field.height(body.x,body.z)+body.y+.9})
    const make=()=>studioInteractions(sim,{actor,clearSegment:(a,b,id)=>physics.clearSegment(a,b,id),document:doc,canReach:()=>body.grounded===true})
    let r=make()
    function tick(intent=false){physics.sync(sim.colliders());physics.step(body,1/60,{dx:0,dz:0});r.step(intent);sim.step(1/60)}
    return {sim,tick,get status(){return r.status},cancel(){r.cancel()},reset(){r.dispose();r=make()},dispose(){r.dispose();physics.dispose();sim.dispose()}}
  }
  const blocked=native(validate({...d,entities:[...d.entities,e(2,0,6.1)]}))
  try{blocked.tick();assert.equal(blocked.status.target,undefined);blocked.tick(true);for(let i=0;i<12;i++)blocked.tick();assert.deepEqual(blocked.sim.drainAudioFacts(),[]);assert.equal(blocked.status.committed,0)}
  finally{blocked.dispose()}
  const f=native(d)
  try{
    f.tick();assert.equal(f.status.target,1)
    f.tick(true);f.cancel();for(let i=0;i<12;i++)f.tick()
    assert.deepEqual(f.sim.drainAudioFacts(),[]);assert.equal(f.status.committed,0)
    f.tick(true);for(let i=0;i<2;i++){f.tick(true);assert.deepEqual(f.sim.drainAudioFacts(),[])}
    f.tick(true)
    const facts=f.sim.drainAudioFacts();assert.equal(facts.length,1)
    assert.equal(facts[0].trigger,'operation');assert.equal(facts[0].target,'target-1')
    assert.deepEqual(facts[0].position,f.status.operations.accepted.at(-1).position)
    assert.equal(facts[0].position.z,5.4);assert.notDeepEqual(facts[0].position,audio.emitters[0].position)
    assert.equal(f.status.committed,1);assert.deepEqual(f.status.operations.switches,[1])
    for(let i=0;i<12;i++)f.tick(true)
    assert.deepEqual(f.sim.drainAudioFacts(),[])
    // A fresh visit is allowed, but the same sim assigns a new fact ID/time.
    f.reset();f.tick();f.tick(true);for(let i=0;i<3;i++)f.tick()
    const fresh=f.sim.drainAudioFacts();assert.equal(fresh.length,1);assert.notEqual(fresh[0].id,facts[0].id);assert.ok(fresh[0].at>facts[0].at)
    assert.deepEqual(d,snapshot)
  }finally{f.dispose()}
})
