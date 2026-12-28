// Independent deterministic proof of the authored document; no gameplay code.
// Native browser export is a separate gate on the actual Studio after parent
// authoring/Studio/HUD integration. Never write runtime positions back to JSON.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnCharacter,fixedStep} from '@travessia/engine'
import {characterController} from '@travessia/engine/character-controller'
import {loadGLB,validateGLB} from '@travessia/engine/assets'
import {actorSpec,makeWorld,simulate,studioSpec,validate,movementProfile} from '../../studio/world.js'
import {compileLibrary} from '../../studio/authoring/library.js'
import {observers} from '../../studio/authoring/behavior.js'
import {constructionPlan} from '../../studio/authoring/construction.js'
import {resolvePlayerSpawn} from '../../studio/player-spawn.js'
import {studioInteractions} from '../../studio/world-interaction.js'
import {operationSteps} from '../../studio/operations-authoring.js'
import {studioMotion} from '../../studio/player-motion.js'

const doc=JSON.parse(readFileSync(new URL('./vigilia-marco-da-madrugada.json',import.meta.url),'utf8'))
const before=JSON.stringify(doc)
validate(doc)
assert.deepEqual(validate(JSON.parse(before)),doc)
const world=makeWorld(doc),plan=constructionPlan(doc,32)
assert.equal(world.climate.state.mode,'fog')
assert.equal(world.climate.state.fog,1)
assert.ok(world.climate.state.altitude<0&&world.climate.state.twilight>0,'native dawn climate')
assert.ok(world.water)
assert.ok(plan.elements.some(e=>e.id==='arch'))
assert.ok(doc.entities.length+plan.colliders.length<=120)
assert.deepEqual(operationSteps(doc).map(s=>s.kind==='interaction'?s.target.actionId:s.kind),['checkpoint-switch','hold','reach'])
assert.equal(Object.keys(doc.models).length,1)
const assets=new Map()
for(const [id,encoded] of Object.entries(doc.models)){
  const b=Buffer.from(encoded,'base64'),raw=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)
  assert.ok(validateGLB(raw))
  assets.set(id,{model:await loadGLB(raw),bytes:b.length})
}
assert.equal(doc.entities.filter(e=>e.kind==='glb').length,4)
assert.ok(doc.entities.filter(e=>e.kind==='glb').every(e=>!e.solid&&assets.has(e.asset)))
const sim=simulate(doc,world,assets)
const spawn=resolvePlayerSpawn(doc.playerSpawn,{field:world.field,obstacles:sim.colliders(),radius:studioSpec.character.radius,maxStep:studioSpec.character.maxStep})
assert.equal(spawn.legacy,false)
const physics=characterController(studioSpec,world.field,{splitSupport:false})
const body=spawnCharacter(studioSpec,spawn.position)
const actor=()=>({...body,y:world.field.height(body.x,body.z)+body.y+.9})
const agents=observers(compileLibrary(doc,actorSpec.actions),doc,sim,world.field,actorSpec.actions)
const interactions=studioInteractions(sim,{actor,clearSegment:(a,b,id)=>physics.clearSegment(a,b,id),document:doc,
  canReach:()=>body.grounded===true&&Math.abs(body.y)<=.45})
let ticks=0
const state=()=>interactions.status.operations.state
const step=(dx=0,dz=0,use=false,jump=false)=>{
  ticks++;physics.sync(sim.colliders());physics.step(body,fixedStep,{dx,dz,jump})
  interactions.step(use);agents.step(body);sim.step(fixedStep)
}
function reach(predicate,dx,dz,max=1800,label='route'){
  for(let i=0;i<max&&!predicate();i++)step(dx,dz)
  assert.ok(predicate(),label+': blocked at '+JSON.stringify({x:body.x,z:body.z,current:state().objective.current}))
}
try{
  step()
  assert.equal(agents.intents.get(2)?.capability,'idle')
  reach(()=>interactions.status.target===1,0,-.045,150,'checkpoint approach')
  step(0,0,true)
  for(let i=0;i<12;i++)step()
  assert.deepEqual(interactions.status.operations.switches,[1])
  assert.equal(interactions.status.committed,1)
  assert.equal(state().objective.current,'observe')
  reach(()=>body.z<=4.1,0,-.045,600,'observation zone')
  for(let i=0;i<20;i++)step()
  assert.ok(state().hold.elapsedTicks>0)
  assert.equal(agents.intents.get(2)?.capability,'interact','actual sight activates stationary posture')
  reach(()=>body.x>=1.5,.045,0,100,'leave zone')
  assert.equal(state().hold.elapsedTicks,0)
  reach(()=>body.x<=.04,-.045,0,100,'return to zone')
  assert.ok(state().hold.elapsedTicks>0)
  step(0,0,false,true)
  assert.equal(body.grounded,false)
  assert.equal(state().hold.elapsedTicks,0)
  for(let i=0;i<90&&!body.grounded;i++)step()
  assert.equal(body.grounded,true)
  const remaining=120-state().hold.elapsedTicks
  for(let i=1;i<remaining;i++)step()
  assert.equal(state().hold.elapsedTicks,119)
  step()
  assert.equal(state().objective.current,'extract')
  // The same KCC traverses the actual arch aperture, no teleport or invisible
  // support. Central sight ray clear; the real arch post blocks an offset ray.
  const z=-8,y=world.field.height(0,z)+.9
  assert.equal(physics.clearSegment({x:0,y,z:z+1},{x:0,y,z:z-1}),true)
  const side=1.85,sy=world.field.height(side,z)+.9
  assert.equal(physics.clearSegment({x:side,y:sy,z:z+1},{x:side,y:sy,z:z-1}),false)
  reach(()=>state().objective.current===null,0,-.045,600,'physical exit through arch')
  assert.ok(body.z<-11)
  assert.deepEqual(state().objective.completed,['reactivate','observe','extract'])
  assert.equal(interactions.status.committed,1)
  assert.equal(agents.intents.get(2)?.capability,'idle')
  assert.equal(JSON.stringify(doc),before)
  console.log(JSON.stringify({status:'native-cpu-pass',ticks,entities:doc.entities.length,architecture:plan.colliders.length,
    final:{x:body.x,z:body.z},objectives:state().objective.completed,acceptedCommits:interactions.status.committed,
    realArch:true,water:!!world.water,contextualPose:true,assetBytes:assets.get('glb-1').bytes,authoredIdentity:true},null,2))
}finally{interactions.dispose();agents.dispose();physics.dispose();sim.dispose()}

// Independent actual Studio motion-profile proof for the browser's sprint
// route. The first run above checks exact KCC hold boundaries; this one
// proves acceleration/deceleration and safe release positions via the
// production motion port, without input/time/position injection.
const secondWorld=makeWorld(doc),secondSim=simulate(doc,secondWorld,assets)
const secondPhysics=characterController(studioSpec,secondWorld.field,{splitSupport:false})
const p=spawnCharacter(studioSpec,spawn.position)
const m=studioMotion(movementProfile(doc.movementProfile))
const secondActor=()=>({...p,y:secondWorld.field.height(p.x,p.z)+p.y+.9})
const r=studioInteractions(secondSim,{actor:secondActor,clearSegment:(a,b,id)=>secondPhysics.clearSegment(a,b,id),document:doc,
  canReach:()=>p.grounded===true&&Math.abs(p.y)<=.45})
let t=0
const tick=(input={},use=false)=>{
  t++;secondPhysics.sync(secondSim.colliders())
  const climate=secondWorld.climate.advance(t*fixedStep)
  m.step(p,fixedStep,input,secondWorld.field,secondPhysics,undefined,climate)
  r.step(use);secondSim.step(fixedStep)
}
const status=()=>r.status.operations.state
function until(predicate,input={},limit=1500,label='route'){
  for(let i=0;i<limit&&!predicate();i++)tick(input)
  assert.ok(predicate(),label+' at '+JSON.stringify({x:p.x,z:p.z,mode:m.stats.mode}))
}
function walkTo(z,fast=false){
  until(()=>p.z<=z,{z:1,fast},1000,'native motion approach')
  until(()=>m.stats.mode==='idle',{},120,'native motion release')
  return p.z
}
try{
  tick();const checkpointStop=walkTo(16)
  assert.equal(r.status.target,1)
  tick({},true);until(()=>status().objective.current==='observe',{},60)
  const sprintStop=walkTo(7,true)
  const observationStop=p.z>4.7?walkTo(4.7):p.z
  assert.ok(Math.hypot(p.x,p.z-4)<1.3,'sprint release and normal approach inside same radius')
  until(()=>status().hold?.elapsedTicks>=8,{},60)
  tick({jump:true})
  assert.equal(p.grounded,false)
  assert.equal(status().hold.elapsedTicks,0)
  until(()=>p.grounded,{},120)
  until(()=>status().objective.current==='extract',{},150)
  const archApproach=walkTo(-4,true)
  const exitStop=walkTo(-12,true)
  assert.equal(status().objective.current,null)
  assert.deepEqual(status().objective.completed,['reactivate','observe','extract'])
  assert.equal(r.status.committed,1)
  assert.equal(JSON.stringify(doc),before)
  console.log(JSON.stringify({status:'native-motion-pass',ticks:t,checkpointStop,sprintStop,observationStop,archApproach,exitStop,
    objectives:status().objective.completed,acceptedCommits:r.status.committed},null,2))
}finally{
  r.dispose();secondPhysics.dispose();secondSim.dispose()
  for(const {model} of assets.values())model.traverse(n=>{n.geometry?.dispose();for(const mat of Array.isArray(n.material)?n.material:[n.material])mat?.dispose()})
}
