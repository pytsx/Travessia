import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {consumeFixedStep,fixedStep,spawnCharacter} from '@travessia/engine'
import {characterController} from '@travessia/engine/character-controller'
import {territory} from '@travessia/engine/living-environment'
import {blank,validate,makeWorld,simulate,studioSpec,physicalTerrainExtent,movementProfile} from '../studio/world.js'
import {studioMotion} from '../studio/player-motion.js'
import {resolveCampaignCheckpoint} from '../studio/player-spawn.js'
import {environmentDefaults,studioSurfaceWeather} from '../studio/environment.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {campaignData,campaignVisit} from '../studio/campaign.js'
import {livingSession} from '../studio/living-session.js'

const source=readFileSync(new URL('../studio/lab.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
const start=source.indexOf('}else if (running) {'),end=source.indexOf('    if (now >= metricAt)',start)
assert.ok(start>=0&&end>start)
const clock=new Function('consumeFixedStep','accumulator','elapsed','running','step',
  source.slice(start+6,end)+'\nreturn accumulator')
assert.match(source,/Math\.min\(0\.1,wall\)/)
assert.match(source,/function setRunning\(run\)[\s\S]*?accumulator = 0/)
assert.match(source,/time = saved\?\.time\?\?0/)
assert.match(source,/const next=time\+dt\s+climate\?\.advance\(next\)/)
assert.match(source,/trip\.save\(\{time,.*sky:climate\.checkpoint\(\).*elapsed:climate\.elapsed.*player:pose,objects:sim\.saveObjects\(\)/)
const dt=fixedStep,tick=t=>Math.round(t/dt),anchor=65000
const document=()=>({...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'procedural',weather:'auto'},
 ecology:{...territory(42),strokes:[{kind:'stone',points:[[8,8]],radius:3,strength:1,softness:.4,erase:false}]}})
const storage=()=>{const map=new Map();let refuse=false;const port={getItem:k=>map.get(k)??null,setItem(k,v){
 if(refuse)throw Object.assign(Error('quota before mutation'),{name:'QuotaExceededError'})
 map.set(k,v)
 },removeItem:k=>map.delete(k)}
 return {port,raw:()=>[...map.values()][0],deny:value=>{refuse=value}}
}
function close(a,b,path='state'){
 if(typeof a==='number'){assert.ok(Number.isFinite(b)&&Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(b)),path+': '+a+' != '+b);return}
 if(a&&typeof a==='object'){assert.deepEqual(Object.keys(a),Object.keys(b),path);for(const k of Object.keys(a))close(a[k],b[k],path+'.'+k);return}
 assert.equal(a,b,path)
}
function host(doc,saved,visit){
 const terrain=makeWorld(doc,saved?.ecology,saved),climate=terrain.climate=studioSurfaceWeather(terrain.climate,doc.environment?.materialResponse)
 const sim=simulate(doc,terrain,undefined,visit?saved:undefined),physics=characterController(studioSpec,terrain.field,{extent:physicalTerrainExtent(doc),splitSupport:false})
 const spawn=visit&&saved?.player||doc.playerSpawn||{x:0,z:7,yaw:0}
 const body=Object.assign(spawnCharacter(studioSpec,spawn),{pitch:0},visit&&saved?.player?{...saved.player,grounded:true,support:saved.player.y}:{})
 const motion=studioMotion(movementProfile(doc.movementProfile))
 let time=visit?saved?.time??0:0,last=undefined,acc=0,running=false,count=0
 const ecological=()=>({ecology:terrain.field.ecology.checkpoint(),sky:climate.checkpoint(),elapsed:climate.elapsed})
 const options=()=>({field:terrain.field,obstacles:sim.colliders(),physics})
 const pose=()=>resolveCampaignCheckpoint(body,options())
 const runtime=()=>({time,...ecological(),player:pose(),objects:sim.saveObjects(),observers:{},patrol:{}})
 return {
  ecological,runtime,body,climate,ecology:terrain.field.ecology,get time(){return time},get count(){return count},get accumulator(){return acc},
  play(v){running=v;acc=0},
  frame(now){
   const elapsed=Math.min(.1,(now-(last??now))/1000);last=now
   acc=clock(consumeFixedStep,acc,elapsed,running,()=>{
    const next=time+dt;climate.advance(next);terrain.field.ecology.step(climate.sampleAt)
    physics.sync(sim.colliders());motion.step(body,dt,{z:0},terrain.field,physics);sim.step(dt)
    if(visit)assert.equal(visit.step(body),undefined)
    time=next;count++
   })
  },
  dispose(){physics.dispose();sim.dispose()}
 }
}
function frames(h,hz,from){for(let i=1;i<=hz;i++)h.frame(from+i*1000/hz)}
function pause(h){
 h.frame(1005);assert.equal(h.count,60);assert.ok(h.accumulator>0&&h.accumulator<dt)
 h.play(false);assert.equal(h.accumulator,0);h.frame(anchor);assert.equal(h.count,60)
}
function take(h){
 const stone=h.ecology.points.find(r=>r.kind==='boulder');assert.ok(stone)
 assert.ok(h.ecology.interact(stone,'take'));assert.equal(h.ecology.carried,1)
}
test('published Studio campaign preserves native supported pose, fixed clock and ecology through pause, reload, quota and valid retry at 30/60/144 cadence',()=>{
 const d=document();const edit=(type,extra={})=>authorChapter(d,{type,id:'clock-save',title:'Relógio',chapter:'Vale',mission:{title:'Chegar',when:'reach',x:0,z:-10,radius:1,reward:'Luz'},...extra})
 edit('start');edit('mission')
 const data=campaignData(d)
 function replay(hz,reopen){
  const s=storage();let v=campaignVisit(data,{storage:s.port}),h=host(v.world,null,v)
  try{
   h.frame(0);h.play(true);frames(h,hz,0);assert.equal(tick(h.time),60)
   pause(h);const before=h.runtime();assert(v.save(before));const raw=s.raw()
   h.frame(anchor+60000);assert.deepEqual(h.runtime(),before);assert.equal(s.raw(),raw)
   if(reopen){
    h.dispose();h=null;v=campaignVisit(data,{storage:s.port,restore:true})
    assert.deepEqual(v.resume,before);h=host(v.world,v.resume,v)
    assert.deepEqual(h.runtime(),before)
    h.frame(anchor+60000);assert.equal(h.count,0);assert.equal(tick(h.time),60)
   }
   h.play(true);frames(h,hz,anchor+60000);assert.equal(tick(h.time),120)
   const next=h.runtime();assert.ok(h.body.grounded);assert.ok(Math.hypot(next.player.x-before.player.x,next.player.z-before.player.z)<.005)
   s.deny(true);assert.equal(v.save(next),false);assert.match(v.message,/Não foi possível salvar/);assert.equal(s.raw(),raw)
   s.deny(false);frames(h,hz,anchor+61000);assert.equal(tick(h.time),180)
   const final=h.runtime();assert(v.save(final));assert.deepEqual(v.items,[])
   const restored=campaignVisit(data,{storage:s.port,restore:true});assert.deepEqual(restored.resume,final)
   assert.equal(restored.stage,v.stage);assert.deepEqual(restored.items,v.items)
   return final
  }finally{h?.dispose()}
 }
 const control=replay(60,false)
 for(const hz of [30,60,144])close(replay(hz,true),control)
})
test('standalone Studio ecology keeps durable elapsed but resets local clock, preserves action on quota and resumes through a fresh owner at 30/60/144',()=>{
 const doc=validate(document())
 function replay(hz,reopen){
  const s=storage();let owner=livingSession(doc,()=>s.port),h=host(doc)
  try{
   const settled=tick(h.climate.elapsed)
   h.frame(0);h.play(true);frames(h,hz,0);assert.equal(tick(h.climate.elapsed),settled+60)
   take(h);pause(h);const before=h.ecological();assert(owner.save(h.ecology,h.climate));const raw=s.raw()
   h.frame(anchor+60000);assert.deepEqual(h.ecological(),before);assert.equal(s.raw(),raw)
   if(reopen){
    h.dispose();h=null;owner=livingSession(doc,()=>s.port);assert.deepEqual(owner.initial,before)
    h=host(doc,owner.initial);assert.equal(h.time,0);assert.deepEqual(h.ecological(),before)
    h.frame(anchor+60000);assert.equal(h.count,0)
   }
   h.play(true);frames(h,hz,anchor+60000);assert.equal(tick(h.climate.elapsed),settled+120)
   s.deny(true);assert.equal(owner.save(h.ecology,h.climate),false);assert.equal(owner.status,'unavailable');assert.equal(s.raw(),raw)
   s.deny(false);assert.equal(owner.save(h.ecology,h.climate),false);assert.equal(s.raw(),raw)
   // A standalone unavailable owner is fenced. Explicit reopen retains the
   // previous durable action/time; the unsaved second is not fabricated.
   h.dispose();h=null;owner=livingSession(doc,()=>s.port);assert.deepEqual(owner.initial,before)
   h=host(doc,owner.initial);assert.equal(h.time,0);assert.equal(h.ecology.carried,1)
   h.frame(anchor+61000);h.play(true);frames(h,hz,anchor+61000);assert.equal(tick(h.climate.elapsed),settled+120)
   assert(owner.save(h.ecology,h.climate));const final=h.ecological()
   assert.equal(h.ecology.carried,1);assert.deepEqual(livingSession(doc,()=>s.port).initial,final)
   return final
  }finally{h?.dispose()}
 }
 const control=replay(60,false)
 for(const hz of [30,60,144])close(replay(hz,true),control)
})
