import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {strike} from './prova.mjs'
import {angle} from '../src/mundo.js'
import {prepareCampaignLink} from '../src/campaign-bridge-state.js'
import {persistPreparedMaterialRegion} from '../src/campaign-material-state.js'
import {environment} from '@travessia/engine'
const data=()=>({...fresh('Material real'),origin:'fire',seeds:{0:41,1:42}})
const run=(g,ticks,input={})=>{for(let i=0;i<ticks;i++)g.tick(1/60,input)}
test('local material response is authoritative without duplicating wetness or observer updates',()=>{
 const localWet=environment({regional:{moistureAt:({x})=>x>0?.9:.1,rainAt:({x})=>x>0?1:0}})
 const dry=localWet.register('dry',{x:-1,z:0}),wet=localWet.register('wet',{x:1,z:0})
 assert.equal(localWet.react({type:'step',at:dry}),'soil')
 assert.equal(localWet.react({type:'step',at:wet}),'mud')
 assert.equal(localWet.react({type:'ignite',object:dry}),true)
 assert.equal(localWet.react({type:'ignite',object:wet}),false)
 localWet.update(1,1)
 assert.equal(dry.heat,1) // this stationary object stays dry despite player rain
 assert.ok(dry.strength<2)
 assert.equal(wet.strength,2)
})
test('actual normal campaign advances regional wetness, independent of observer, and reopens checkpoint',async()=>{
 const g=new Game({...data(),seeds:{0:1024,1:1025}});let copy
 try{
  g.mode='play';g.time=205;g.climate.update(205,g.p.x,g.p.z,205);await g.prepareMotion()
  const initial={x:g.p.x,z:g.p.z}
  run(g,120)
  const before=g.materialState.checkpoint()
  for(let i=0;i<40;i++)g.environment.sampleSurface(initial)
  assert.deepEqual(g.materialState.checkpoint(),before)
  run(g,600,{z:1})
  const a=g.materialRegion.port.moistureAt(initial),b=g.materialRegion.port.moistureAt(g.p)
  assert.ok(a>b+.15,JSON.stringify({a,b,position:g.p.z}))
  assert.equal(g.materialState.thermal.tick,Math.round(g.climate.fieldTime*60))
  g.save();copy=new Game(structuredClone(g.data))
  assert.deepEqual(copy.materialState.checkpoint(),g.materialState.checkpoint())
  console.log('normal actual wetness', {start:a,end:b,distance:initial.z-g.p.z})
 }finally{copy?.disposeMotion();g.disposeMotion()}
})
test('normal accepted Brasa contacts actual crate once with explicit thermal joules; reload preserves ledger',async()=>{
 const g=new Game(data());let copy
 try{
  g.mode='play';g.climate.set('clear');await g.prepareMotion();run(g,120)
  const o=g.crate
  assert.ok(o?.strength)
  Object.assign(g.p,{x:o.x,z:o.z+1.6,yaw:0});g.p.yaw=angle(g.p,o);g.p.pitch=-.25
  strike(g,'fire');run(g,20)
  const records=g.materialState.receipts
  assert.equal(records.length,1,JSON.stringify(records));const r=records[0]
  assert.equal(r.status,'committed');assert.equal(r.inputJ,600)
  assert.ok(Math.abs(r.inputJ-r.retainedJ-r.rejectedJ)<1e-9)
  assert.ok(g.materialState.thermal.sample(g.materialRegion.receiverId).heatJ>0)
  assert.ok(o.heat)
  g.save();copy=new Game(structuredClone(g.data))
  assert.deepEqual(copy.materialState.checkpoint(),g.materialState.checkpoint())
  assert.notEqual(copy.materialState.sourceId,g.materialState.sourceId)
  console.log('normal actual thermal contact',r)
 }finally{copy?.disposeMotion();g.disposeMotion()}
})
test('actual prepared destination does not advance live store; activation deduplicates aligned fields; old/nonspatial and invalid saves do not invent state',()=>{
 const g=new Game(data());let next,legacy,invalid
 try{
  g.mode='play';run(g,30)
  const before=g.materialState.checkpoint()
  next=prepareCampaignLink(g).next
  assert.deepEqual(g.materialState.checkpoint(),before)
  next.climate.update(0,0,117,g.climate.fieldTime)
  g.materialState.activate([g.materialRegion,next.materialRegion])
  g.climate.update(g.time+1/60,0,0,g.time+1/60)
  next.climate.update(1/60,0,0,g.climate.fieldTime)
  g.materialState.step()
  assert.equal(g.materialState.regions.length,2)
  assert.ok(g.materialState.thermal.stats.receivers>=1)
  legacy=new Game({...data(),free:true});assert.equal(legacy.materialRegion,null)
  invalid=new Game({...data(),regionalMaterialState:{version:999}})
  assert.equal(invalid.materialRegion,null);invalid.save();assert.deepEqual(invalid.data.regionalMaterialState,{version:999})
 }finally{legacy?.disposeMotion();invalid?.disposeMotion();next?.disposeMotion();g.disposeMotion()}
})
test('valid numbers in a mismatched authored thermal recipe reject just the sidecar without mutating saved campaign',()=>{
 const g=new Game(data());let copy
 try{
  g.mode='play';run(g,20);g.save()
  const saved=structuredClone(g.data);saved.regionalMaterialState.thermal.receivers[0].profile.heatCapacityJPerK=121
  copy=new Game(saved);assert.equal(copy.materialRegion,null);copy.save()
  assert.equal(copy.data.regionalMaterialState.thermal.receivers[0].profile.heatCapacityJPerK,121)
 }finally{copy?.disposeMotion();g.disposeMotion()}
})

test('actual prepared destination partial burn persists canonical first-visit level and reopens exact state without mutating mission metadata',()=>{
 const g=new Game(data());let next,copy,reopened
 try{
  g.mode='play';g.climate.set('clear');run(g,180)
  next=prepareCampaignLink(g).next
  next.climate.update(0,0,0,g.climate.fieldTime)
  g.materialState.activate([g.materialRegion,next.materialRegion])
  assert.ok(next.crate?.strength)
  assert.equal(next.environment.react({type:'ignite',object:next.crate}),true)
  next.environment.update(.4,0)
  assert.ok(next.crate.strength>0&&next.crate.strength<2)
  // Actual bridge callback uses this exact persistence helper.
  persistPreparedMaterialRegion(g,next);g.save()
  assert.deepEqual(g.data.levels[1].taken,[]);assert.deepEqual(g.data.levels[1].dead,[]);assert.equal(g.data.levels[1].heard,false)
  const partial=next.environment.snapshot()
  copy=new Game(structuredClone(g.data))
  reopened=prepareCampaignLink(copy).next
  assert.ok(copy.materialState)
  assert.deepEqual(reopened.environment.snapshot(),partial)
  assert.deepEqual(copy.materialState.checkpoint(),g.materialState.checkpoint())
  g.data.levels[1].heard=true;g.data.levels[1].customMetadata='keep'
  persistPreparedMaterialRegion(g,next)
  assert.equal(g.data.levels[1].heard,true);assert.equal(g.data.levels[1].customMetadata,'keep')
 }finally{reopened?.disposeMotion();copy?.disposeMotion();next?.disposeMotion();g.disposeMotion()}
})
