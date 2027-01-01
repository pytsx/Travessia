import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,makeWorld,validate} from '../studio/world.js'
import {environmentDefaults,validStudioSpatialWeatherCheckpoint} from '../studio/environment.js'
import {livingSession} from '../studio/living-session.js'
import {territory} from '@travessia/engine/living-environment'
import {checkpointJSON,checkpointChecksum} from '@travessia/engine'
import {authorChapter} from '../studio/authoring/chapters.js'
import {campaignData,campaignVisit,sceneDoc} from '../studio/campaign.js'
import {runStore} from '../studio/run-save.js'
const document=weather=>({...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'procedural',weather},ecology:territory(42)})
const storage=()=>{let map=new Map;return {map,getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}}
const advance=(world,time,ticks)=>{for(let i=0;i<ticks;i++){time+=1/60;world.climate.advance(time);world.field.ecology.step(world.climate.sampleAt)}return time}
const saveOf=(world,time)=>({time,ecology:world.field.ecology.checkpoint(),sky:world.climate.checkpoint(),elapsed:world.climate.elapsed})
function invalid(s){
 const sky=s.sky,elapsed=s.elapsed
 return [
  {...s,sky:{...sky,base:{...sky.base,windTravel:-1}}},
  {...s,sky:{...sky,base:{...sky.base,time:elapsed+1}}},
  {...s,sky:{...sky,base:{...sky.base,mode:sky.base.mode==='storm'?'clear':'storm'}}},
  {...s,sky:{...sky,base:{...sky.base,transition:elapsed+1}}},
  {...s,sky:{...sky,base:{...sky.base,source:[0,2,0]}}},
  {...s,sky:{...sky,from:2}},
  {...s,sky:{...sky,target:-1}},
  {...s,sky:{...sky,transition:elapsed+1}},
  {...s,sky:{...sky,windTravelX:null}},
  {...s,sky:{...sky,windTravelZ:1e10}},
  {...s,elapsed:elapsed+4},
  {...s,elapsed:-1},
  {...s,sky:null},
 ]
}
// Simulate a previously admitted semantically invalid save, not a checksum
// error. Production readers must not rewrite durable bytes on rejection.
function corrupt(store,raw,mutate){
 const key=[...store.map.keys()][0],{checksum,...envelope}=JSON.parse(raw)
 mutate(envelope.payload)
 const bytes=checkpointJSON({...envelope,checksum:checkpointChecksum(checkpointJSON(envelope))})
 store.map.set(key,bytes);return bytes
}
const raw=s=>[...s.map.values()][0]
// Reopening rebases the next local dt before adding it to the saved
// fractional time. The pre-existing accumulation differs by float64
// roundoff only; restore itself is exact and ecological bytes must match.
function close(a,b){
 if(typeof a==='number'){assert.ok(Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(b)),`${a} vs ${b}`);return}
 if(a&&typeof a==='object'){assert.deepEqual(Object.keys(a),Object.keys(b));for(const k of Object.keys(a))close(a[k],b[k]);return}
 assert.equal(a,b)
}
test('standalone living world rejects mismatched spatial clock before writing/reading and restoring; valid replay is exact',()=>{
 const doc=validate(document('auto')),s=storage(),world=makeWorld(doc),time=advance(world,0,1800),native=saveOf(world,time)
 assert.equal(native.elapsed,native.sky.base.time);assert(native.sky.base.windTravel>20)
 assert.ok(validStudioSpatialWeatherCheckpoint(doc,native.elapsed,native.sky))
 assert(livingSession(doc,()=>s).save(world.field.ecology,world.climate))
 const good=raw(s)
 const restored=livingSession(doc,()=>s).initial
 const again=makeWorld(doc,restored.ecology,restored)
 assert.deepEqual(again.climate.checkpoint(),native.sky)
 assert.deepEqual(again.climate.state,world.climate.state)
 for(const bad of invalid(native)){
  assert.equal(livingSession(doc,()=>s).save(world.field.ecology,{checkpoint:()=>bad.sky,elapsed:bad.elapsed}),false)
  assert.equal(raw(s),good)
  const malformed=corrupt(s,good,p=>{p.sky=bad.sky;p.elapsed=bad.elapsed})
  assert.equal(livingSession(doc,()=>s).status,'corrupt')
  assert.equal(raw(s),malformed)
  assert.throws(()=>makeWorld(doc,bad.ecology,bad),/Relógio/)
  s.map.set([...s.map.keys()][0],good)
  assert.equal(livingSession(doc,()=>s).status,'ok')
 }
 // Standalone reload starts a local 0 clock, unlike a campaign's time.
 advance(again,0,120);advance(world,time,120)
 close(again.climate.state,world.climate.state)
 close(again.climate.checkpoint(),world.climate.checkpoint())
 assert.deepEqual(again.field.ecology.checkpoint(),world.field.ecology.checkpoint())
 assert(livingSession(doc,()=>s).save(again.field.ecology,again.climate))
})
test('published campaign spatial save rejects stale/invalid clock, supports exact reopen and valid retry',()=>{
 const d=document('storm'),edit=(type,extra={})=>authorChapter(d,{type,title:'Clima',chapter:'Vale',id:'climate-12345',mission:{title:'Chegar',when:'reach',x:0,z:1,radius:1,reward:'Luz',actor:0},...extra})
 edit('start');edit('mission')
 const data=campaignData(d),s=storage(),v=campaignVisit(data,{storage:s}),world=makeWorld(v.world),time=advance(world,0,360)
 const native=saveOf(world,time)
 const runtime={...native,player:{x:0,y:0,z:7,yaw:0,pitch:0},objects:{},observers:{},patrol:{}}
 assert(v.save(runtime))
 const open=()=>runStore(data,s,id=>sceneDoc(data.document,id).world)
 const good=raw(s),current=open().entry.value
 for(const bad of invalid(native)){
  assert.equal(open().write({...current,runtime:{...runtime,sky:bad.sky,elapsed:bad.elapsed}}),'invalid')
  assert.equal(raw(s),good)
  const malformed=corrupt(s,good,p=>{p.runtime.sky=bad.sky;p.runtime.elapsed=bad.elapsed})
  assert.equal(open().entry.status,'corrupt');assert.equal(raw(s),malformed)
  s.map.set([...s.map.keys()][0],good)
  assert.equal(open().entry.status,'ok')
 }
 const resumed=campaignVisit(data,{storage:s,restore:true})
 assert.deepEqual(resumed.resume,runtime)
 const again=makeWorld(resumed.world,resumed.resume.ecology,resumed.resume)
 assert.deepEqual(again.climate.state,world.climate.state)
 assert.deepEqual(again.climate.checkpoint(),world.climate.checkpoint())
 const next=advance(world,time,120);advance(again,time,120)
 close(again.climate.state,world.climate.state)
 close(again.climate.checkpoint(),world.climate.checkpoint())
 assert.deepEqual(again.field.ecology.checkpoint(),world.field.ecology.checkpoint())
 assert(resumed.save({...runtime,...saveOf(again,next)}))
})
test('valid authored modes, fractional base clocks and repeated standalone reloads remain admitted without new metadata',()=>{
 for(const weather of ['auto','clear','rain','storm','fog']){
  const doc=validate(document(weather));let world=makeWorld(doc)
  for(let i=0;i<3;i++){
   const time=advance(world,0,31+i);const s=saveOf(world,time)
   assert.ok(validStudioSpatialWeatherCheckpoint(doc,s.elapsed,s.sky))
   const reopened=makeWorld(doc,s.ecology,{ecology:s.ecology,sky:JSON.parse(JSON.stringify(s.sky)),elapsed:s.elapsed})
   assert.deepEqual(reopened.climate.checkpoint(),world.climate.checkpoint())
   assert.deepEqual(reopened.climate.state,world.climate.state)
   world=reopened
  }
 }
})
