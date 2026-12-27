import test from 'node:test'
import assert from 'node:assert/strict'
import {authoredOperations,validateAuthoredOperations} from '../engine/src/authored-operations.js'
import {defineInteractionActions} from '../engine/src/world-interaction.js'
import {spawnCharacter} from '../engine/src/game.js'
import {blank,makeWorld,simulate,studioSpec} from '../studio/world.js'
import {characterController} from '../engine/src/character-controller.js'

const actions=defineInteractionActions([
  {id:'push',range:2.25,height:1.15,halfAngle:Math.PI/3,durationTicks:18,commitTick:9},
  {id:'checkpoint-switch',range:2.25,height:1.15,halfAngle:Math.PI/3,durationTicks:8,commitTick:4}
])
const bounds={minX:-32,maxX:32,minZ:-32,maxZ:32}
const recipe=()=>({version:1,id:'observational-visit',initial:'move-crate',
  targets:[{id:'crate',entityId:1,actionId:'push',label:'Empurrar a caixa'},
    {id:'checkpoint',entityId:2,actionId:'checkpoint-switch',label:'Ativar checkpoint'}],
  markers:[{id:'arrival',x:2.4,z:9,radius:.5,label:'Chegar ao marco'}],
  objectives:[{id:'move-crate',kind:'interaction',targetId:'crate',next:'activate'},
    {id:'activate',kind:'interaction',targetId:'checkpoint',next:'arrive'},
    {id:'arrive',kind:'reach',markerId:'arrival',next:null}]
})
const config={actions,entities:[1,2,3],bounds}
test('strict versioned schema, stable entity/action IDs and immutable authored graph; no script or orphan data',()=>{
  const raw=recipe(),validated=validateAuthoredOperations(raw,config)
  raw.targets[0].label='outro';assert.equal(validated.targets[0].label,'Empurrar a caixa')
  assert.ok(Object.isFrozen(validated)&&Object.isFrozen(validated.targets[0]))
  assert.deepEqual(validateAuthoredOperations(JSON.parse(JSON.stringify(validated)),config),validated)
  const mutations=[
    r=>r.version=2,
    r=>r.targets[0].actionId='unregistered',
    r=>r.targets[0].entityId=9,
    r=>r.targets[1].entityId=1,
    r=>r.targets[1].id='crate',
    r=>r.targets[0].script='anything',
    r=>r.markers[0].x=32,
    r=>r.markers[0].radius=NaN,
    r=>r.objectives[0].next='unknown',
    r=>r.objectives[2].next='move-crate',
    r=>r.objectives[0].next='arrive',
    r=>r.objectives[1].targetId='unknown'
  ]
  for(const mutate of mutations){const r=recipe();mutate(r);assert.throws(()=>validateAuthoredOperations(r,config),/Invalid authored operations/)}
})

const entity=(id,extra={})=>({id,kind:'block',x:0,y:0,z:5.4,scale:1,yaw:0,solid:true,dynamic:false,...extra})
function native({wall=false}={}){
  const doc={...blank(),entities:[entity(1,{dynamic:true}),entity(2,{x:2.4}),...(wall?[entity(3,{x:2.4,z:6.1})]:[])]}
  const source=structuredClone(doc), authored=recipe(),savedRecipe=structuredClone(authored)
  const terrain=makeWorld(doc),sim=simulate(doc,terrain),physics=characterController(studioSpec,terrain.field,{splitSupport:false})
  const player=spawnCharacter(studioSpec,{z:7})
  const actor=()=>({...player,y:terrain.field.height(player.x,player.z)+player.y+.9})
  const switches=new Set(),commits=[]
  let allowed=true,accept=true,reachAllowed=true
  const runtime=authoredOperations(authored,{actions,entities:doc.entities.map(e=>e.id),bounds,visit:'sandbox-1',sourceId:'player',eventCapacity:1,
    host:{
      actor,
      position(id){const p=sim.interactionPosition(id);return p&&{...p,y:p.y+.65}},
      authorize(_,target){return allowed&&(target.actionId==='push'?sim.canPush(target.entityId):!switches.has(target.entityId))},
      visible(_,from,target,to){return physics.clearSegment(from,to,target.entityId)},
      commit(e,t){
        if(!accept)return false
        if(t.actionId==='push'){
          if(!sim.contextualPush(t.entityId,actor()))return false
        }else{
          if(switches.has(t.entityId)||!sim.interactionPosition(t.entityId))return false
          switches.add(t.entityId) // one host-owned checkpoint, no physics effect or reward
        }
        commits.push(e);return true
      },
      canReach(_,body){return reachAllowed&&body.grounded===true}
    }})
  const dt=1/60
  function tick(dx=0,dz=0){
    physics.sync(sim.colliders());physics.step(player,dt,{dx,dz})
    const changed=runtime.step(runtime.tick+1)
    sim.step(dt);physics.sync(sim.colliders())
    return changed
  }
  const ticks=n=>Array.from({length:n},()=>tick()).filter(Boolean)
  return {doc,source,authored,savedRecipe,sim,player,physics,runtime,switches,commits,tick,ticks,
    setAllowed:v=>allowed=v,setAccept:v=>accept=v,setReach:v=>reachAllowed=v,
    dispose(){runtime.dispose();physics.dispose();sim.dispose()}}
}
test('actual Rapier push and checkpoint switch advance accepted objectives once; native reach and authoring separate',()=>{
  const f=native()
  try{
    f.tick();const start=f.sim.interactionPosition(1),r=f.runtime
    const focus=r.resolve();assert.equal(focus.targetId,'crate')
    assert.ok(r.request(1,focus).accepted)
    assert.equal(r.request(1,focus).reason,'duplicate')
    assert.equal(f.ticks(8).length,0);assert.equal(r.status().objective.current,'move-crate')
    assert.equal(f.tick().from,'move-crate')
    assert.equal(r.status().objective.current,'activate')
    f.ticks(50)
    assert.ok(start.z-f.sim.interactionPosition(1).z>.25)
    // Cross the actual ground with KCC; do not place the character at a
    // desired result coordinate or invoke the host commit directly.
    for(let i=0;i<30;i++)f.tick(.08,0)
    const switchFocus=r.resolve()
    assert.equal(switchFocus.targetId,'checkpoint')
    assert.ok(r.request(2,switchFocus).accepted)
    assert.equal(f.ticks(3).length,0);assert.equal(f.switches.size,0)
    assert.equal(f.tick().from,'activate')
    assert.equal(f.switches.size,1);assert.equal(f.commits.length,2)
    assert.equal(r.status().objective.current,'arrive');assert.equal(r.status().marker.id,'arrival')
    f.ticks(10);assert.equal(r.resolve(),null)
    f.setReach(false)
    for(let i=0;i<25;i++)f.tick(0,.08)
    assert.equal(r.status().objective.current,'arrive')
    f.setReach(true)
    assert.equal(f.tick().from,'arrive')
    assert.deepEqual(r.status().objective.completed,['move-crate','activate','arrive'])
    assert.equal(r.status().marker,null);assert.equal(f.tick(),null)
    // Tiny presentation ring overflow cannot lose authoritative progress.
    assert.ok(r.drainEvents().length<=1)
    assert.deepEqual(f.doc,f.source);assert.deepEqual(f.authored,f.savedRecipe)
  }finally{f.dispose()}
})
test('native LOS, distance, host rejection and cancelled claim cannot record a checkpoint fact',()=>{
  const f=native({wall:true})
  try{
    f.tick()
    const r=f.runtime,focus=r.resolve()
    f.setAccept(false)
    assert.ok(r.request(1,focus).accepted);f.ticks(18)
    assert.equal(f.commits.length,0);assert.equal(r.status().objective.current,'move-crate')
    f.setAccept(true)
    assert.ok(r.request(2,r.resolve()).accepted);r.cancel('input-lost');f.ticks(18)
    assert.equal(f.commits.length,0)
    assert.ok(r.request(3,r.resolve()).accepted);f.setAllowed(false);f.ticks(18)
    assert.equal(f.commits.length,0)
    f.setAllowed(true)
    assert.ok(r.request(4,r.resolve()).accepted);f.ticks(60)
    assert.equal(r.status().objective.current,'activate')
    for(let i=0;i<30;i++)f.tick(.08,0)
    assert.equal(r.resolve(),null,'real wall denies checkpoint ray')
    assert.equal(r.request(5,{targetId:'checkpoint',actionId:'checkpoint-switch'}).accepted,false)
    f.ticks(10);assert.equal(f.switches.size,0);assert.equal(r.status().objective.current,'activate')
  }finally{f.dispose()}
})
