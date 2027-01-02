import test from 'node:test'
import assert from 'node:assert/strict'
import {climate,spatialClimate,meteorology} from '@travessia/engine'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {prepareCampaignLink} from '../games/divina-comedia/src/campaign-bridge-state.js'
import {createCropWeatherCache,weatherGrid} from '../games/veredas/src/farming.js'
const snap=c=>({state:{...c.state},checkpoint:c.checkpoint(),fieldTime:c.fieldTime,backing:c.field.fieldTime,revision:c.field.revision,blend:c.field.blend,wind:c.field.windImage.slice(),sky:c.field.skyImage?.slice(),skyFrom:c.skyField()?.from.slice()})
const make=frontProfile=>spatialClimate(climate({seed:234890}),{seed:234890,cell:26,frontProfile,sky:true,phaseTime:100})
for(const profile of ['legacy','coherent-v1','air-mass-v2'])test(profile+' live absolute observation cannot rewind even when local simulation advances, historical fields remain independent',()=>{
 const a=make(profile),b=make(profile),wind=a.field.windImage,sky=a.field.skyImage
 for(const c of [a,b]){c.update(1,5,7,205);c.update(1,5,7,205.25)}
 const before=snap(a),other=meteorology({seed:234890,cell:26,frontProfile:profile})
 other.update(205);other.update(20);let reads=0
 const adapter={fieldTime:20,sample(x,z,out){reads++;return other.sample(x,z,out)}}
 assert.throws(()=>a.update(1.25,5,7,20),/Invalid field time/);assert.deepEqual(snap(a),before)
 assert.throws(()=>a.update(1.25,5,7,20,adapter),/Invalid field time/);assert.equal(reads,0);assert.deepEqual(snap(a),before)
 assert.throws(()=>a.update(1,5,7,205),/Invalid field time/);assert.deepEqual(snap(a),before)
 a.update(1.25,5,7,205.5);b.update(1.25,5,7,205.5)
 assert.deepEqual(snap(a),snap(b));assert.equal(a.field.windImage,wind);assert.equal(a.field.skyImage,sky)
 const historical=meteorology({seed:234890,cell:26,frontProfile:profile});historical.update(20)
 assert.deepEqual(other.windImage,historical.windImage);assert.deepEqual(other.sample(5,7),historical.sample(5,7))
})
const dispose=g=>{g?.disposeForestVisit();g?.disposeMotion()}
function campaign(){
 const g=new Game({...fresh('Absolute weather admission'),origin:'fire',seeds:{0:1024,1:1025}})
 g.mode='play';g.time=205;g.climate.update(205,g.p.x,g.p.z,205)
 const next=prepareCampaignLink(g).next
 next.climate.update(0,0,117,205)
 return {g,next,dispose(){dispose(next);dispose(g)}}
}
test('actual Divina source and parked destination retain the same authoritative phase; rejected global rewind is retryable and save reopens',()=>{
 const a=campaign(),b=campaign();let reopened
 try{
  assert(a.g.climate.state.rain>.6)
  const before=snap(a.g.climate),dest=snap(a.next.climate)
  assert.throws(()=>a.g.climate.update(205.25,a.g.p.x,a.g.p.z,20),/Invalid field time/)
  assert.throws(()=>a.next.climate.update(.25,0,117,20),/Invalid field time/)
  assert.deepEqual(snap(a.g.climate),before);assert.deepEqual(snap(a.next.climate),dest)
  for(const p of [a,b]){
   p.g.time=205.25;p.g.climate.update(205.25,p.g.p.x,p.g.p.z,205.25)
   p.next.climate.update(0,0,117,205.25) // destination's local clock stays parked
   assert.equal(p.next.climate.state.time,0);assert.equal(p.g.climate.fieldTime,p.next.climate.fieldTime)
   p.next.climate.update(.25,0,117,205.25)
  }
  assert.deepEqual(snap(a.g.climate),snap(b.g.climate));assert.deepEqual(snap(a.next.climate),snap(b.next.climate))
  a.g.save();reopened=new Game(structuredClone(a.g.data))
  assert.deepEqual(reopened.climate.checkpoint(),a.g.climate.checkpoint());assert.equal(reopened.climate.fieldTime,205.25)
  assert.deepEqual(reopened.climate.sampleAt(5,7),a.g.climate.sampleAt(5,7))
 }finally{dispose(reopened);a.dispose();b.dispose()}
})
test('actual Veredas historical weather cache uses a fresh authority on rewind; future/live weather remains exact',()=>{
 const seed=4172,x=2.25,z=1.5,cache=createCropWeatherCache(seed)
 const now=cache.sourceAt(x,z,12000).sampleAt(x,z),past=cache.sourceAt(x,z,600).sampleAt(x,z),freshPast=weatherGrid(seed,x,z,4).update(600,x,z).sampleAt(x,z)
 assert.deepEqual(past,freshPast);assert.equal(cache.stats.rewinds,1)
 assert.deepEqual(cache.sourceAt(x,z,12000).sampleAt(x,z),now)
})
