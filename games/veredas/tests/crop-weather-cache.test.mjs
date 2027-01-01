import test from 'node:test'
import assert from 'node:assert/strict'
import {farm,advanceBed,createCropWeatherCache,weatherGrid} from '../src/farming.js'
import {prepareEnvironmentalGarden,environmentSeed as seed} from './environment-reference.mjs'
test('ordinary native Veredas garden shares aligned weather grids without sharing crop or save state',async()=>{
 const initial=await prepareEnvironmentalGarden(),g=await farm(initial);let reopened
 try{
  await g.settle();g.update()
  const oracle=structuredClone(initial.beds),climatology=g.world.land.climatology.recipe
  const origins=new Set(oracle.map(b=>Math.round(b.x/10)+','+Math.round(b.z/10)))
  assert.equal(oracle.length,15);assert.equal(origins.size,4)
  for(let i=0;i<180;i++){
   assert(g.world.step(0,0));g.update()
   if(g.world.data.tick%60===0){
    for(const b of oracle)advanceBed(seed,b,g.world.data.tick,climatology)
    assert.deepEqual(g.world.snapshot().beds,oracle)
   }
  }
  const stats=g.cropWeatherStats()
  assert.equal(stats.created,4);assert.equal(stats.resident,4);assert.equal(stats.rewinds,0)
  assert.equal(stats.updates,12);assert.equal(stats.reused,41)
  const saved=g.world.snapshot()
  // Reopening rebuilds only disposable weather cache; no stored cache state,
  // no shared moisture channel and no reinterpretation of a legacy save.
  reopened=await farm(structuredClone(saved));await reopened.settle()
  assert.deepEqual(reopened.world.snapshot(),saved);assert.equal(reopened.cropWeatherStats().created,0)
  for(let i=0;i<60;i++){assert(g.world.step(0,0));assert(reopened.world.step(0,0));g.update();reopened.update()}
  assert.deepEqual(g.world.snapshot(),reopened.world.snapshot())
  console.log('native crop weather cache',JSON.stringify(stats))
 }finally{reopened?.world.dispose();g.world.dispose()}
})
test('bounded cache preserves historical rewind, per-bed moisture and growth, and rejects another recipe',async()=>{
 const initial=await prepareEnvironmentalGarden(),climatology=initial.climatology
 // The controlled arms start from independent, valid crop records, with
 // different moisture/irrigation contributions despite overlapping cells.
 const a=structuredClone(initial.beds),b=structuredClone(initial.beds),cache=createCropWeatherCache(seed,climatology,4)
 for(let i=0;i<a.length;i++){
  for(const bed of [a[i],b[i]]){bed.planted=true;bed.moisture=i%2?.95:.12}
 }
 const hydrate=(bed,tick)=>bed.x<2?.15:0
 for(let i=1;i<=65;i++){
  const tick=initial.tick+i*60
  const order=i%2?a.map((_,k)=>k):a.map((_,k)=>a.length-1-k)
  for(const k of order){advanceBed(seed,a[k],tick,climatology,hydrate);advanceBed(seed,b[k],tick,climatology,hydrate,cache)}
  assert.deepEqual(a,b)
 }
 assert.equal(cache.stats.created,4);assert.equal(cache.stats.resident,4)
 const lateA=structuredClone(initial.beds[0]),lateB=structuredClone(lateA)
 advanceBed(seed,lateA,initial.tick+900,climatology,hydrate)
 advanceBed(seed,lateB,initial.tick+900,climatology,hydrate,cache)
 assert.deepEqual(lateA,lateB);assert(cache.stats.rewinds>0)
 for(let i=1;i<18;i++){
  const x=100*i,z=-100*i,tick=i*60
  const got=cache.sourceAt(x,z,tick).sampleAt(x,z)
  const expected=weatherGrid(seed,x,z,4,climatology).update(tick).sampleAt(x,z)
  assert.deepEqual(got,expected)
 }
 assert(cache.stats.evicted>0&&cache.stats.resident<=4)
 assert.throws(()=>createCropWeatherCache(seed,climatology,33),/Cache climático inválido/)
 const wrong=createCropWeatherCache(seed+1,climatology)
 assert.throws(()=>advanceBed(seed,lateB,lateB.last+60,climatology,hydrate,wrong),/Cache climático incompatível/)
})
