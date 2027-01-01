import test from 'node:test'
import assert from 'node:assert/strict'
import {checkpointJSON,checkpointChecksum} from '@travessia/engine'
import {actorSpec,blank,validate,makeWorld,simulate} from '../studio/world.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {campaignData,campaignVisit,sceneDoc} from '../studio/campaign.js'
import {runStore} from '../studio/run-save.js'
import {compileLibrary,saveRecipe} from '../studio/authoring/library.js'
import {performanceDraft,playerActions,commitPerformanceToolPush} from '../studio/authoring/performance.js'
import hands from '../engine/examples/hand-sequence.json' with {type:'json'}
import ember from '../studio/vfx/ember.json' with {type:'json'}

function fixture(version=2){
 const doc=blank()
 doc.entities.push({id:1,kind:'ball',x:0,z:5,y:0,scale:1,yaw:0,solid:true})
 saveRecipe(doc,'hands','gesture',hands);saveRecipe(doc,'vfx','effect',ember)
 doc.studioRecipes.performance={...performanceDraft(),hands:'gesture',vfx:'effect',tool:1,charge:12,recovery:12,cooldown:25,
  version,...(version===2?{toolCharge:{initial:20,cost:10}}:{})}
 const command=type=>authorChapter(doc,{type,id:'tool-save-admission',title:'Jornada',chapter:'Primeira',
  mission:{when:'reach',title:'Saída',x:0,z:-3,radius:1,reward:'Luz'}})
 command('start');command('mission')
 const data=campaignData(validate(doc)),world=sceneDoc(data.document,data.active).world
 const cells=new Map(),storage={getItem:k=>cells.get(k),setItem:(k,v)=>cells.set(k,v),removeItem:k=>cells.delete(k)}
 const open=(restore=false)=>campaignVisit(data,{storage,restore})
 const entry=()=>runStore(data,storage,id=>sceneDoc(data.document,id).world).entry
 const owner=open(),original=JSON.stringify(world),config=compileLibrary(world,actorSpec.actions).performance
 function live(saved){
  const terrain=makeWorld(world),sim=simulate(world,terrain,undefined,saved)
  const body=saved?.player??{x:0,y:0,z:6,yaw:0,pitch:0}
  let time=saved?.time??0,actions
  try{actions=playerActions(config,{targetPresent:id=>sim.interactionSocket(id)!==null,push:id=>commitPerformanceToolPush(sim,terrain.field,body,id)},saved?.actions)}
  catch(error){sim.dispose();throw error}
  return {actions,sim,step(n){for(let i=0;i<n;i++){sim.step(1/60);actions.step();time+=1/60}},runtime:()=>({time,player:body,objects:sim.saveObjects(),observers:{},patrol:{},actions:actions.checkpoint()}),
   dispose(){actions.dispose();sim.dispose()}}
 }
 const one=live()
 let runtime
 try{
  one.step(40);const at=one.sim.interactionPosition(1)
  assert.equal(one.actions.start('tool'),true)
  one.step(30)
  assert.ok(Math.abs(one.sim.interactionPosition(1).z-at.z)>.1,'actual native impulse paid')
  assert.equal(one.actions.inspect().speed,24)
  assert.equal(one.actions.inspect().target?.current,version===2?10:undefined)
  assert.ok(one.actions.inspect().remaining>0,'nonzero cooldown is durable')
  runtime=one.runtime()
  assert.equal(owner.save(runtime),true)
 }finally{one.dispose()}
 assert.equal(JSON.stringify(world),original)
 return {data,world,cells,owner,open,entry,live,runtime,original}
}
const faults=[
 ['clock',s=>{s.tick=-1}],
 ['recipe',s=>{s.recipeId='not-the-authored-recipe'}],
 ['session',s=>{s.session='different'}],
 ['unknown field',s=>{s.extra=1}],
 ['duplicate receipt',s=>{s.seen.push(s.seen[0])}],
 ['resource',s=>{s.entities.find(e=>e.id==='player').current.energia=-1}],
 ['effect lifetime',s=>{s.entities.find(e=>e.id==='player').active[0].start=s.tick+1}],
 ['target owner',s=>{s.entities.find(e=>e.id==='player').active[0].target='missing'}],
]
test('the actual action authority refuses every corrupt checkpoint before replacing the native durable predecessor',()=>{
 const f=fixture(),baseline=[...f.cells],record=f.entry()
 assert.equal(record.serial,1)
 for(const [name,mutate] of faults){
  const bad=structuredClone(f.runtime);mutate(bad.actions.service)
  assert.throws(()=>f.live(bad),/Invalid attributes/,name)
  assert.equal(f.owner.save(bad),false,name)
  assert.deepEqual([...f.cells],baseline,name)
  assert.equal(f.entry().serial,record.serial,name)
 }
 const reopened=f.open(true);assert.deepEqual(reopened.resume,f.runtime)
 const a=f.live(reopened.resume)
 try{assert.deepEqual(a.runtime(),f.runtime)}finally{a.dispose()}
})
test('an already persisted semantically invalid action slot stays intact and is rejected before native restore',()=>{
 const f=fixture(),[key,raw]=[...f.cells][0],envelope=JSON.parse(raw)
 envelope.payload.runtime.actions.service.tick=-1
 delete envelope.checksum
 const bad=checkpointJSON({...envelope,checksum:checkpointChecksum(checkpointJSON(envelope))})
 f.cells.set(key,bad)
 assert.equal(f.entry().status,'corrupt')
 const restored=f.open(true)
 assert.equal(restored.resume,undefined)
 assert.match(restored.message,/progresso preservado/)
 assert.equal(restored.save(f.runtime),false)
 assert.equal(f.cells.get(key),bad)
})
for(const version of [1,2])test('actual native tool v'+version+' paid balance, impulse and cooldown survive save/reopen and next accepted F exactly',()=>{
 const f=fixture(version),fresh=f.open(true)
 assert.deepEqual(fresh.resume,f.runtime)
 const a=f.live(f.runtime),b=f.live(fresh.resume)
 try{
  for(const live of [a,b]){
   assert.deepEqual(live.runtime(),f.runtime)
   assert.equal(live.actions.start('tool'),false)
   live.step(live.actions.inspect().remaining)
   assert.equal(live.actions.start('tool'),true)
   live.step(30)
   assert.equal(live.actions.inspect().target?.current,version===2?0:undefined)
   assert.ok(live.sim.interactionPosition(1).z<f.runtime.objects[1].translation.z-.1)
  }
  const next=b.runtime()
  assert.deepEqual(a.runtime(),next)
  assert.equal(fresh.save(next),true)
  assert.equal(f.entry().serial,2)
  assert.deepEqual(f.open(true).resume,next)
  assert.equal(f.owner.save(next),false,'old actual owner cannot replace current')
  assert.equal(JSON.stringify(f.world),f.original)
 }finally{a.dispose();b.dispose()}
})
