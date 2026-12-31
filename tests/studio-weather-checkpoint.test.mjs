import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,makeWorld,validate,studioSpec} from '../studio/world.js'
import * as T from '@travessia/engine/three'
import {studioClimate,environmentDefaults,validStudioWeatherCheckpoint,createOutdoorEnvironment} from '../studio/environment.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {campaignData,campaignWorld,campaignVisit,sceneDoc} from '../studio/campaign.js'
import {runStore} from '../studio/run-save.js'
const dt=1/60
function world(weather='auto'){
 const d=blank();d.environment={...environmentDefaults,mode:'outdoor',hour:15,weather};return d
}
function until(clock,ticks){let time=0;for(let i=0;i<ticks;i++){time+=dt;clock.advance(time)}return time}
const stores=()=>{const map=new Map();return {map,getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}}
const mission={title:'Chegar',when:'reach',x:0,z:1,radius:1,reward:'Luz',actor:0}
const edit=(d,type,extra={})=>authorChapter(d,{type,title:'Clima persistente',chapter:'Vale',id:'clock-123456',mission,...extra})
function campaign(){const d=world();edit(d,'start');edit(d,'mission');edit(d,'append',{chapter:'Bosque'});d.environment={...environmentDefaults,mode:'outdoor',hour:4,weather:'storm'};edit(d,'mission',{chapter:'Bosque'});const data=campaignData(d);return campaignWorld(data,data.document.entry)}
function runtime(time,sky){return {time,player:{x:0,y:0,z:7,yaw:0,pitch:0},objects:{},observers:{},patrol:{},...(sky!==undefined?{sky}: {})}}
test('native outdoor clock restored before first frame and next tick with exact accumulated wind',()=>{
 const d=world(),clock=studioClimate(d,studioSpec),time=until(clock,9600),sky=clock.checkpoint(),reference={...clock.state}
 assert.ok(reference.rain>.5&&reference.windTravel>200);assert.ok(validStudioWeatherCheckpoint(d,time,sky))
 const restored=makeWorld(d,null,runtime(time,JSON.parse(JSON.stringify(sky)))).climate
 assert.deepEqual(restored.state,reference);assert.deepEqual(restored.checkpoint(),sky)
 const a=new T.Scene(),b=new T.Scene(),before=createOutdoorEnvironment(a,studioSpec,d),after=createOutdoorEnvironment(b,studioSpec,d)
 try{
  assert.deepEqual({...before.update(time,clock.state)},{...after.update(time,restored.state)})
  assert.equal(a.fog.density,b.fog.density);assert.equal(a.fog.color.getHex(),b.fog.color.getHex())
  assert.ok(a.getObjectByName('Rain').visible&&b.getObjectByName('Rain').visible)
 }finally{before.dispose();after.dispose()}
 clock.advance(time+dt);restored.advance(time+dt);assert.deepEqual(restored.state,clock.state)
 // The legacy visit contains elapsed time only, so restore the authored
 // clock without a fictitious restart or an unbounded catch-up.
 const legacy=makeWorld(d,null,runtime(time)).climate;assert.deepEqual(legacy.checkpoint(),sky)
 assert.throws(()=>makeWorld(d,null,runtime(time,{...sky,time:sky.time+1})),/Relógio/)
})
test('sequence campaign exported from an inactive chapter restores runtime sky and resets only at a discrete authored boundary',()=>{
 const project=campaign(),data=campaignData(validate(JSON.parse(JSON.stringify(project)))),[entry,destination]=data.collection.order,s=stores()
 const exported=campaignWorld(data,data.document.entry),original=JSON.stringify(exported),published=campaignData(validate(JSON.parse(original)))
 const v=campaignVisit(published,{storage:s}),first=v.world,clock=makeWorld(first).climate,t=until(clock,9600)
 assert(v.save(runtime(t,clock.checkpoint())))
 const resumed=campaignVisit(published,{storage:s,restore:true});assert.equal(resumed.id,entry);assert.deepEqual(resumed.resume.sky,clock.checkpoint())
 const restored=makeWorld(resumed.world,null,resumed.resume).climate;assert.deepEqual(restored.state,clock.state)
 clock.advance(t+dt);restored.advance(t+dt);assert.deepEqual(restored.state,clock.state)
 assert.equal(resumed.step({x:0,z:1,grounded:true}),destination);resumed.enter(destination)
 // A discrete chapter starts in its authored storm/time; no inherited clock.
 assert.deepEqual(resumed.items,['Luz']);assert.equal(resumed.resume,undefined);const next=makeWorld(resumed.world).climate
 assert.equal(next.state.time,2.4);assert.equal(next.state.mode,'storm');assert.equal(next.state.storm,1)
 assert.equal(runStore(published,s,id=>sceneDoc(published.document,id).world).entry.value.runtime,null)
 const n=until(next,120);assert(resumed.save(runtime(n,next.checkpoint())))
 const recovered=campaignVisit(published,{storage:s,restore:true});assert.equal(recovered.id,destination);assert.deepEqual(makeWorld(recovered.world,null,recovered.resume).climate.state,next.state)
 assert.equal(JSON.stringify(exported),original)
})
test('legacy save without sky remains readable; altered-time or incorrect-mode weather state rejected',()=>{
 const data=campaignData(campaign()),s=stores(),v=campaignVisit(data,{storage:s}),terrain=makeWorld(v.world),time=until(terrain.climate,600),sky=terrain.climate.checkpoint()
 assert(v.save(runtime(time)));const store=runStore(data,s,id=>sceneDoc(data.document,id).world),old=store.entry.value
 assert.equal(store.entry.status,'ok');assert.equal(old.runtime.sky,undefined)
 assert.equal(store.write({...old,runtime:runtime(time,{...sky,time:sky.time+1})}),'invalid')
 assert.equal(store.write({...old,runtime:runtime(time,{...sky,mode:'storm'})}),'invalid')
 assert.equal(store.write({...old,runtime:runtime(time,{...sky,windTravel:-1})}),'invalid')
 assert.equal(store.write({...old,runtime:runtime(time,sky)}),'ok')
})
