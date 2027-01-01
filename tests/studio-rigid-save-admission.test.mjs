import test from 'node:test'
import assert from 'node:assert/strict'
import {checkpointJSON,checkpointChecksum} from '@travessia/engine'
import {validateRigidResidenceState} from '../engine/src/rigid-residency.js'
import {blank,validate,makeWorld,simulate} from '../studio/world.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {campaignData,campaignVisit,sceneDoc} from '../studio/campaign.js'
import {runStore} from '../studio/run-save.js'

function fixture(){
 const d=blank()
 d.entities.push({id:1,kind:'ball',x:4,z:3,y:1,scale:1,yaw:0,solid:true},
  {id:2,kind:'block',x:-4,z:3,y:.5,scale:1,yaw:17,solid:true,dynamic:true})
 const command=type=>authorChapter(d,{type,id:'rigid-save-admission',title:'Jornada',chapter:'Primeira',mission:{when:'reach',title:'Saída',x:0,z:-3,radius:1,reward:'Luz'}})
 command('start');command('mission')
 const data=campaignData(validate(d)),world=sceneDoc(data.document,data.active).world
 const cells=new Map(),storage={getItem:k=>cells.get(k),setItem:(k,v)=>cells.set(k,v),removeItem:k=>cells.delete(k)}
 const open=(restore=false)=>campaignVisit(data,{storage,restore})
 const entry=()=>runStore(data,storage,id=>sceneDoc(data.document,id).world).entry
 const owner=open(),sim=simulate(world,makeWorld(world))
 let runtime
 try{
  for(let i=0;i<30;i++)sim.step(1/60)
  runtime={time:.5,player:{x:0,y:0,z:7,yaw:0,pitch:0},objects:sim.saveObjects(),observers:{},patrol:{}}
 }finally{sim.dispose()}
 assert.equal(owner.save(runtime),true)
 return {data,world,cells,storage,open,entry,owner,runtime}
}
const faults=[
 ['rotation',s=>{s.rotation={x:0,y:0,z:0,w:0}}],
 ['velocity',s=>{delete s.linear}],
 ['outside',s=>{s.translation.x=120}],
 ['sleeping',s=>{s.sleeping='false'}],
 ['angular',s=>{s.angular.z=null}]
]
test('invalid native dynamic state cannot replace a valid published campaign checkpoint',()=>{
 const f=fixture(),before=[...f.cells],entry=f.entry()
 assert.equal(entry.serial,1)
 for(const [name,mutate] of faults){
  const bad=structuredClone(f.runtime);mutate(bad.objects[1])
  if(name!=='outside')assert.throws(()=>validateRigidResidenceState(bad.objects[1]),/Invalid native rigid/)
  // This is the actual runtime port, not a fake codec. Every invalid value
  // is observationally compared against the untouched native predecessor.
  assert.equal(f.owner.save(bad),false,name)
  assert.deepEqual([...f.cells],before,name)
  assert.equal(f.entry().serial,1)
 }
 const reopened=f.open(true);assert.deepEqual(reopened.resume,f.runtime)
 const sim=simulate(reopened.world,makeWorld(reopened.world),undefined,reopened.resume)
 try{
  assert.deepEqual(sim.saveObjects(),f.runtime.objects)
  sim.step(1/60)
  const next={...reopened.resume,time:f.runtime.time+1/60,objects:sim.saveObjects()}
  assert.equal(reopened.save(next),true)
  assert.equal(f.entry().serial,2)
  assert.deepEqual(f.open(true).resume,next)
 }finally{sim.dispose()}
})
test('already persisted malformed residence payload fails closed before native reinitialization and stays intact',()=>{
 const f=fixture(),[key,raw]=[...f.cells][0],envelope=JSON.parse(raw)
 envelope.payload.runtime.objects[2].rotation={x:0,y:0,z:0,w:0}
 delete envelope.checksum
 const bad=checkpointJSON({...envelope,checksum:checkpointChecksum(checkpointJSON(envelope))})
 f.cells.set(key,bad)
 // Checksum is authentic for this malformed representation; semantic
 // admission alone must reject it rather than delete or restart its slot.
 assert.equal(f.entry().status,'corrupt')
 const reopened=f.open(true);assert.equal(reopened.resume,undefined)
 assert.match(reopened.message,/progresso preservado/)
 assert.equal(reopened.save(f.runtime),false)
 assert.equal(f.cells.get(key),bad)
})
