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
