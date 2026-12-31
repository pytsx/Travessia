import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {prepareCampaignLink,planCampaignLink,readCampaignLink,captureCampaignPlayer,recordCampaignDestinationWeather} from '../src/campaign-bridge-state.js'
import {completedCampaignFixture} from './campaign-link-fixtures.mjs'
const dispose=(...games)=>{for(const g of games){g?.disposeMotion();g?.disposeForestVisit()}}
const sample=c=>({mode:c.state.mode,hour:c.state.hour,time:c.state.time,fieldTime:c.fieldTime,rain:c.state.rain,windX:c.state.windTravelX,windZ:c.state.windTravelZ})
const compare=(a,b)=>{for(const k of Object.keys(a))if(typeof a[k]==='number')assert.ok(Math.abs(a[k]-b[k])<1e-8,`${k}: ${a[k]} ≠ ${b[k]}`);else assert.equal(a[k],b[k],k)}
function active({both=true}={}){
 let stored
 const g=new Game(completedCampaignFixture(0),(type,d)=>{if(type==='save')stored=structuredClone(d)})
 g.mode='play';g.time=30;g.climate.update(30,g.p.x,g.p.z,30)
 const prepared=prepareCampaignLink(g),next=prepared.next,source=g.climate,destination=next.climate
 // The real bridge controls: G uses source.next() then destination.set(),
 // H advances both. If it happened before bridge activation, the destination
 // legitimately retains its own authored weather; never copy source mode.
 const chosen=source.next();if(both)destination.set(chosen)
 source.advance();if(both)destination.advance()
 g.time=60;source.update(60,0,-100,60);destination.update(30,0,160,60)
 g.climate={state:{...source.state},checkpoint:()=>source.checkpoint()}
 const checkpoint={id:prepared.link.id,version:1,seeds:[g.seed,next.seed],checkpoint:'cleared',defeated:prepared.link.encounter.map(e=>e.id)}
 g.data.connection=checkpoint
 // Same Game.save order and checkpoint-recording owner as the native bridge.
 g.connection={active:true,recordCheckpoint(){
   checkpoint.player=captureCampaignPlayer(g)
   recordCampaignDestinationWeather(g,next,checkpoint,prepared.link)
 }}
 g.save()
 return {g,next,prepared,source,destination,checkpoint,stored}
}
function reopen(data){
 const g=new Game(structuredClone(data));const p=prepareCampaignLink(g)
 return {g,next:p.next}
}

test('living bridge checkpoint resumes both local clocks after real authored G/H behavior, independent global field and no repeated control event',()=>{
 const f=active(),{g,next,source,destination,stored}=f;let r
 try{
  const check=readCampaignLink(stored),receipt=check.destinationWeather
  assert.equal(receipt.chapter,1);assert.equal(receipt.linkId,f.prepared.link.id);assert.equal(receipt.seed,next.seed);assert.equal(receipt.weatherSeed,stored.seeds[0]);assert.equal(receipt.fieldTime,stored.weatherFieldTime)
  assert.equal(stored.weatherFieldCheckpoint.chapter,0)
  assert.equal(source.state.mode,'rain');assert.equal(destination.state.mode,'rain')
  assert.notEqual(source.state.hour,destination.state.hour,'preserve distinct authored solar clock')
  r=reopen(stored)
  compare(sample(source),sample(r.g.climate));compare(sample(destination),sample(r.next.climate))
  assert.deepEqual(r.next.climate.checkpoint(),destination.checkpoint())
  assert.equal(r.next.data.chapter,1);assert.equal(r.next.data.weatherFieldCheckpoint.chapter,1);assert.equal(r.next.data.weatherFieldCheckpoint.seed,stored.seeds[0])
  // Continued travel after the living reload advances both offsets by exactly
  // the same new local interval and samples the same global fields.
  source.update(65,0,-100,65);destination.update(35,0,160,65)
  r.g.climate.update(5,0,-100,65);r.next.climate.update(5,0,160,65)
  compare(sample(source),sample(r.g.climate));compare(sample(destination),sample(r.next.climate))
  for(const k of ['rain','fog','storm','humidity','windX','windZ'])
   assert.ok(Math.abs(destination.sampleAt(0,160)[k]-r.next.climate.sampleAt(0,160)[k])<1e-8,k)
 }finally{dispose(g,next,r?.g,r?.next)}
})

test('a valid destination checkpoint keeps its own automatic mode when source was changed before activation; future link cannot inherit it',()=>{
 const f=active({both:false}),{g,next,source,destination,stored}=f;let r,later
 try{
  assert.equal(source.state.mode,'rain');assert.equal(destination.state.mode,'auto')
  r=reopen(stored);r.next.climate.update(0,0,160,60);compare(sample(destination),sample(r.next.climate));assert.equal(r.next.climate.state.mode,'auto')
  later=planCampaignLink(g,1);assert.equal(later.next.i,2);assert.equal(later.next.climate.state.time,0);assert.equal(later.next.climate.state.mode,'auto')
 }finally{dispose(g,next,r?.g,r?.next,later?.next)}
})

test('retains previous valid destination observation if a new field is stale; malformed envelopes degrade to authored destination without touching source/player',()=>{
 const f=active(),{g,next,destination,checkpoint,stored}=f
 try{
  const original=structuredClone(checkpoint.destinationWeather)
  destination.update(31,0,160,61);recordCampaignDestinationWeather(g,next,checkpoint,f.prepared.link)
  assert.deepEqual(checkpoint.destinationWeather,original,'cannot overwrite a valid clock with mismatched sample')
  const legacy=structuredClone(stored);delete legacy.connection.destinationWeather
  const corrupt=[
   v=>{v.linkId='foreign'},
   v=>{v.chapter=2},
   v=>{v.seed++},
   v=>{v.weatherSeed++},
   v=>{v.fieldTime+=1},
   v=>{v.value.base.mode='foreign'},
   v=>{v.value.base.time=61},
   v=>{v.value.base.windTravel=-1},
   v=>{v.value.windTravelX=1e12},
   v=>{v.value.transition=100},
   v=>{v.value.from=2},
  ]
  for(const data of [legacy,...corrupt.map(m=>{const d=structuredClone(stored);m(d.connection.destinationWeather);return d})]){
   const c=readCampaignLink(data)
   assert.ok(c);assert.equal(c.destinationWeather,undefined);assert.deepEqual(c.player,stored.connection.player)
   const r=reopen(data)
   try{
    compare(sample(f.source),sample(r.g.climate))
    assert.equal(r.next.climate.state.time,0);assert.equal(r.next.climate.state.mode,'auto');assert.equal(r.next.climate.state.hour,17)
    assert.equal(r.next.climate.fieldTime,stored.weatherFieldTime)
   }finally{dispose(r.g,r.next)}
  }
 }finally{dispose(g,next)}
})

test('dead checkpoint never rehydrates destination clock or changes canonical restart policy',()=>{
 const f=active(),{g,next,checkpoint,stored}=f;let r
 try{
  const dead=structuredClone(stored);dead.connection.player.hp=0
  assert.equal(readCampaignLink(dead).destinationWeather,undefined)
  r=reopen(dead);assert.equal(r.next.climate.state.time,0);assert.equal(r.next.climate.state.mode,'auto');assert.equal(r.next.climate.state.hour,17)
  g.p.hp=0;recordCampaignDestinationWeather(g,next,checkpoint,f.prepared.link)
  assert.equal(checkpoint.destinationWeather,undefined)
 }finally{dispose(g,next,r?.g,r?.next)}
})
