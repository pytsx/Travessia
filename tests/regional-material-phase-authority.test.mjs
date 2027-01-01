import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {prepareCampaignLink} from '../games/divina-comedia/src/campaign-bridge-state.js'
import {worldClimate} from '../engine/src/world.js'
import {createWorld,fixedStep} from '../engine/src/core.js'
import {regionalClimateSource,createRegionalMaterialState} from '../engine/src/regional-material-state.js'
const start=205,seed=1024
const boxes=[{minX:-10,maxX:0,minZ:0,maxZ:10},{minX:0,maxX:10,minZ:-250,maxZ:-240}]
const dispose=g=>{g?.disposeForestVisit();g?.disposeMotion()}
function bridge(){
 const game=new Game({...fresh('Material absolute observation phase'),origin:'fire',seeds:{0:seed,1:seed+1}})
 game.mode='play';game.time=start;game.climate.update(start,game.p.x,game.p.z,start)
 const next=prepareCampaignLink(game).next;next.climate.update(0,0,117,start)
 return {game,next,dispose(){dispose(next);dispose(game)}}
}
function update(p,time,dest=time){p.game.time=time;p.game.climate.update(time,0,-143,time);p.next.climate.update(dest-start,0,117,dest)}
function aligned(p){return regionalClimateSource(p.game.climate,[p.next.climate])}

test('actual Divina prepared destination at stale same rounded tick cannot write a mixed climate/material parcel or coordinator; exact retry and save reopen',()=>{
 const a=bridge(),b=bridge();let reopened
 try{
  const target=205.25,old=205.2425;update(a,target,old);update(b,target)
  const source=aligned(a),reference=aligned(b),state=createRegionalMaterialState(),control=createRegionalMaterialState(),before=state.checkpoint()
  assert.equal(Math.round(old/fixedStep),Math.round(target/fixedStep));assert.equal(a.next.climate.field.fieldTime,old);assert.equal(a.game.climate.field.fieldTime,target);assert.equal(a.next.climate.fieldTime,old)
  assert.equal(source.tick,reference.tick);assert.deepEqual(source.sampleAt(-5,5),reference.sampleAt(-5,5))
  const lateSample=a.next.climate.sampleAt(5,15),freshSample=b.next.climate.sampleAt(5,15);assert.notEqual(lateSample.rain,freshSample.rain)
  assert.throws(()=>source.sampleAt(5,-245),/weather coverage\/clock/)
  assert.throws(()=>state.step(source.tick,boxes,source),/weather coverage\/clock/);assert.deepEqual(state.checkpoint(),before)
  for(const p of [a,b])assert(p.game.materialState.activate([p.game.materialRegion,p.next.materialRegion]))
  const prior=a.game.materialState.checkpoint();assert.throws(()=>a.game.materialState.step(),/weather coverage\/clock/);assert.deepEqual(a.game.materialState.checkpoint(),prior)
  a.next.climate.update(.25,0,117,target)
  assert.equal(state.step(source.tick,boxes,source).updated,2);assert.equal(control.step(reference.tick,boxes,reference).updated,2)
  assert.deepEqual(state.checkpoint(),control.checkpoint());assert.equal(state.moistureAt(5,-245),control.moistureAt(5,-245))
  assert(a.game.materialState.step().wet.updated>0);assert(b.game.materialState.step().wet.updated>0);assert.deepEqual(a.game.materialState.checkpoint(),b.game.materialState.checkpoint())
  a.game.save();reopened=new Game(structuredClone(a.game.data));assert.deepEqual(reopened.materialState.checkpoint(),a.game.materialState.checkpoint())
  console.log('Native material phase rejection',JSON.stringify({ticks:[source.tick,reference.tick],skewSeconds:target-old,wet:state.moistureAt(5,-245),lateRain:lateSample.rain,freshRain:freshSample.rain}))
 }finally{dispose(reopened);a.dispose();b.dispose()}
})

test('real two-region weather producers use the same absolute time under 30/60/144 frame grouping, not either local solar clock',()=>{
 const results=[]
 for(const fps of [30,60,144]){
  const p=bridge(),source=aligned(p),state=createRegionalMaterialState();let tick=0,time=start,ownerCalls=0
  const fixed=createWorld([{step(dt){
   time+=dt;tick++;p.game.time=time
   // Same absolute observation passed to both native facade owners, as in
   // campaign-bridge.update; destination local visit time is separate.
   p.game.climate.update(time,0,-143,time);p.next.climate.update(time-start,0,117,time)
   assert.equal(p.game.climate.fieldTime,p.next.climate.fieldTime);assert.equal(p.game.climate.field.fieldTime,p.next.climate.field.fieldTime)
   assert(Number.isFinite(source.sampleAt(5,-245).humidity));ownerCalls++;state.step(source.tick,boxes,source)
  }}])
  try{for(let i=0;i<2*fps;i++)fixed.step(1/fps);assert.equal(tick,120);assert.equal(ownerCalls,120);results.push({time,source:p.game.climate.checkpoint(),destination:p.next.climate.checkpoint(),material:state.checkpoint()})}finally{fixed.dispose();p.dispose()}
 }
 assert.deepEqual(results[0],results[1]);assert.deepEqual(results[1],results[2])
})

test('equivalent fixed-time arithmetic retains native and explicit legacy adapter clock contracts at machine roundoff',()=>{
 const spec={hour:12,daySeconds:1800,seed,weather:'auto'},make=z=>worldClimate(spec,{spatial:{seed,originZ:z,frontProfile:'air-mass-v2',cell:26}})
 const a=make(0),b=make(-260);let elapsed=0;for(let i=0;i<15;i++)elapsed+=fixedStep;assert.notEqual(elapsed,.25)
 a.update(elapsed,0,0,elapsed);b.update(.25,0,0,.25)
 const source=regionalClimateSource(a,[b]);assert.equal(source.tick,15);assert.deepEqual(source.sampleAt(5,-245),b.sampleAt(5,15))
 const state=createRegionalMaterialState();assert.equal(state.step(15,boxes,source).updated,2)
 const field={...b.field};delete field.fieldTime
 const legacy=regionalClimateSource(a,[{field,fieldTime:.25}]);assert.deepEqual(legacy.sampleAt(5,-245),a.sampleAt(5,15,{},field))
})
