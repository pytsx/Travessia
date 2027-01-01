import test from 'node:test'
import assert from 'node:assert/strict'
import {clamp} from '@travessia/engine'
import {createRegionalMaterialState,regionalMaterialCell} from '@travessia/engine/regional-material-state'
import {defineCropGrowthProfile,advanceCropBed} from '@travessia/engine/crop-growth'
import {advanceBed,bedAt,createCropWeatherCache,farm,stage,weatherGrid,wheat,yieldOf} from '../games/veredas/src/farming.js'
import {check} from '../games/veredas/src/world.js'
import {prepareEnvironmentalGarden,environmentSeed} from '../games/veredas/tests/environment-reference.mjs'

// Test-only frozen formula from preimage farming.js 5ad6d6e2533a993dd31359c32cf11fbc8991e8a7.
// Native weather and soil are the same real authorities on both arms.
const boundary=tick=>Math.floor(tick/60)*60
const unit=n=>Number.isFinite(n)&&n>=0&&n<=1
function storage(b) {
  // Each managed bed can be irrigated separately, even within a shared
  // meteorological cell. Keep only the authoritative scalar and its tick.
  const c=regionalMaterialCell(b.x,b.z)
  const checkpoint=b.last?{version:1,tick:b.last,cells:[[c.ix,c.iz,b.moisture,b.last]],active:[c.key]}:undefined
  return {soil:createRegionalMaterialState({initialMoisture:b.moisture,checkpoint,residentLimit:1,retainedLimit:1}),
    bounds:[{minX:c.x-1,maxX:c.x+1,minZ:c.z-1,maxZ:c.z+1}]}
}
function oracleAdvanceBed(seed,b,tick,climatology=null,soilHydrationAt=null,weatherCache=null) {
  const until=boundary(tick)
  if(until<=b.last)return
  if(weatherCache)check(weatherCache.seed===seed&&weatherCache.climatology===climatology,'Cache climático incompatível')
  const {soil,bounds}=storage(b), grid=weatherCache?null:weatherGrid(seed,b.x,b.z,4,climatology)
  // Moisture keeps evolving through harvest and fallow periods. The
  // slowest relaxation is .0675/s. After 600 s its memory is below 3e-18.
  while(b.last<until) {
    const growing=b.planted && b.growth<1
    const next=growing?b.last+60:Math.max(b.last+60,until-36000)
    const source=weatherCache?weatherCache.sourceAt(b.x,b.z,next):grid.update(next)
    soil.step(next,bounds,source)
    b.moisture=soil.moistureAt(b.x,b.z)
    b.last=next
    if(!growing)continue
    const warmth=source.sampleAt(b.x,b.z).temperature
    const thermal=clamp(1-1.55*Math.abs(warmth-wheat.temperature),.35,1)
    // The optional physical reservoir is a normalized contribution, not
    // the legacy weather moisture itself. No retroactive water injection.
    const extra=soilHydrationAt?.(b,next)??0
    check(unit(extra),'Umidade física inválida')
    const hydration=clamp((Math.min(1,b.moisture+extra)-wheat.waterMin)/(wheat.waterIdeal-wheat.waterMin),0,1)
    const suitability=thermal*wheat.soil[b.material]
    b.growth=Math.min(1,b.growth+suitability*(.09+.91*hydration)/wheat.seconds)
    b.quality+=suitability*hydration
    b.age++
  }
}

const profile=defineCropGrowthProfile({version:1,...wheat})
const receipt=(cache,events)=>({seed:cache.seed,climatology:cache.climatology,
 sourceAt(x,z,tick){events.push([x,z,tick]);return cache.sourceAt(x,z,tick)}})
const sameBed=(a,b)=>{
 assert.deepEqual(a,b);assert.equal(JSON.stringify(a),JSON.stringify(b))
 assert.equal(stage(a),stage(b));assert.equal(yieldOf(a),yieldOf(b))
}
test('extracted Veredas growth equals the native preimage across phases, soil, tick boundary, hydration and weather cache rewind',()=>{
 const scenarios=[
  [18,'dry-loam',false,0,.12,null], [4172,'river-sand',false,0,.95,null],
  [4172,'dry-loam',true,0,.12,(b,t)=>t%120===0?.17:0],
  [70,'river-sand',true,0,.95,(b,t)=>b.moisture<.4?.21:0],
  [321,'dry-loam',true,1,.9,null], [5523,'river-sand',true,1,.4,null]
 ]
 let observations=0,weatherCalls=0,rewinds=0
 for(const [seed,material,planted,growth,moisture,hydration] of scenarios){
  const a={x:-2.25,y:3,z:5.1,material,last:0,moisture,planted,growth,quality:growth?4:0,age:growth?6:0}
  const b=structuredClone(a),ca=createCropWeatherCache(seed),cb=createCropWeatherCache(seed),sa=[],sb=[],ha=[],hb=[]
  const hydrate=events=>hydration?((bed,tick)=>{events.push([tick,bed.last,bed.moisture,bed.growth,bed.age]);return hydration(bed,tick)}):null
  const wa=receipt(ca,sa),wb=receipt(cb,sb)
  for(const tick of [0,59,60,61,119,120,600,599,1200,7200,7201,42060]){
   oracleAdvanceBed(seed,a,tick,null,hydrate(ha),wa);advanceBed(seed,b,tick,null,hydrate(hb),wb)
   sameBed(a,b);assert.deepEqual(sa,sb);assert.deepEqual(ha,hb);observations++
  }
  // A different bed owns its moisture independently in the same aligned
  // cache cell. Its history rewinds the shared disposable weather cache.
  const c={...a,last:60,moisture:.37,planted:true,growth:0,quality:0,age:0},d=structuredClone(c)
  oracleAdvanceBed(seed,c,660,null,hydrate(ha),wa);advanceBed(seed,d,660,null,hydrate(hb),wb)
  sameBed(c,d);assert.deepEqual(sa,sb);assert.deepEqual(ha,hb);assert.deepEqual(ca.stats,cb.stats)
  assert.ok(ca.stats.rewinds>0);rewinds+=ca.stats.rewinds;weatherCalls+=sa.length;observations++
 }
 console.log('crop growth legacy parity',JSON.stringify({observations,weatherCalls,rewinds,serialized:true}))
})

test('generic engine profile consumes the actual native source and preserves exact uncached host initialization/replay',()=>{
 const seed=4172,original={x:2.25,y:3,z:1.5,material:'dry-loam',last:0,moisture:.12,planted:true,growth:0,quality:0,age:0}
 const a=structuredClone(original),b=structuredClone(original),c=structuredClone(original)
 // Independent real weather grid for the generic engine port, no fallback
 // sample or additional weather simulator in the kernel.
 const grid=weatherGrid(seed,c.x,c.z,4),ticks=[]
 const sourceAt=(x,z,tick)=>{assert.equal(x,c.x);assert.equal(z,c.z);ticks.push(tick);return grid.update(tick)}
 for(const tick of [59,60,121,900,1800,36000]){
  oracleAdvanceBed(seed,a,tick);advanceBed(seed,b,tick);advanceCropBed(profile,c,tick,{sourceAt})
  sameBed(a,b);sameBed(a,c)
 }
 assert.ok(ticks.length>0&&ticks.every((n,i)=>!i||n>ticks[i-1]))
 const before=structuredClone(c);advanceCropBed(profile,c,c.last-1,{sourceAt(){throw Error('must not request weather for past tick')}});sameBed(before,c)
 // The actual host's initial fallow history is unchanged as well.
 const initial={x:2.25,y:3,z:1.5,material:'dry-loam',last:Math.max(0,boundary(2460)-900),moisture:.12,planted:false,growth:0,quality:0,age:0}
 oracleAdvanceBed(seed,initial,2460);sameBed(initial,bedAt(seed,initial.x,initial.y,initial.z,initial.material,2460))
})

test('profile rejects invalid bounds and engine hydration rejection preserves preimage callback timing and state',()=>{
 for(const change of [{version:2},{seconds:0},{waterIdeal:.1},{temperature:2},{soil:{invalid:1.1}},{soil:{rock:0}}])
  assert.throws(()=>defineCropGrowthProfile({version:1,...wheat,...change}),/Perfil de cultivo inválido/)
 assert.ok(Object.isFrozen(profile)&&Object.isFrozen(profile.soil))
 const a={x:2.25,y:3,z:1.5,material:'dry-loam',last:0,moisture:.12,planted:true,growth:0,quality:0,age:0},b=structuredClone(a)
 const ca=[],cb=[],bad=events=>(bed,tick)=>{events.push([bed.last,tick,bed.moisture,bed.growth]);return -1}
 assert.throws(()=>oracleAdvanceBed(4172,a,60,null,bad(ca)),{name:'RangeError',message:'Umidade física inválida'})
 assert.throws(()=>advanceBed(4172,b,60,null,bad(cb)),{name:'RangeError',message:'Umidade física inválida'})
 assert.deepEqual(ca,cb);sameBed(a,b);assert.equal(b.last,60);assert.equal(b.age,0)
})

test('generic crop preflight rejects invalid clocks, material and stored state before callbacks or mutation',()=>{
 const valid={x:2.25,y:3,z:1.5,material:'dry-loam',last:60,moisture:.12,planted:true,growth:.1,quality:.1,age:1}
 let calls=0
 const ports={sourceAt(){calls++;throw Error('invalid state requested weather')},soilHydrationAt(){calls++;return .1}}
 const cases=[
  ...[Infinity,-Infinity,NaN,-1,120.5,Number.MAX_SAFE_INTEGER+1,Number.MAX_SAFE_INTEGER].map(tick=>[valid,tick]),
  ...[{last:Infinity},{last:61},{last:-60},{last:Number.MAX_SAFE_INTEGER},{x:NaN},{z:Infinity},{x:Number.MAX_VALUE},
    {y:Infinity},{material:'missing'},{material:'toString'},{material:'fractured-scree'},
    {moisture:NaN},{moisture:1.1},{growth:-.1},{growth:Infinity},{planted:1},
    {quality:NaN},{quality:-1},{quality:2},{age:1.5},{age:Infinity},{age:Number.MAX_SAFE_INTEGER},{age:-1}].map(changes=>[{...valid,...changes},120]),
  [null,120],[[],120],[{...valid,material:'missing'},60]
 ]
 for(const [value,tick] of cases){
  const copy=structuredClone(value),before=structuredClone(copy)
  assert.throws(()=>advanceCropBed(profile,copy,tick,ports),RangeError)
  assert.deepEqual(copy,before);assert.equal(calls,0)
 }
 // Rewind and the valid legacy ripe snapshot used by existing replay tests
 // stay supported; no tightened game-specific age/growth relation.
 const ripe={...valid,growth:1,age:0,quality:0}
 advanceCropBed(profile,ripe,59,ports);assert.equal(calls,0)
 console.log('crop preflight rejection',JSON.stringify({cases:cases.length,callbacks:calls,unchanged:true}))
})

test('native Veredas transaction rolls back selected crop catch-up on invalid hydration, preserves save bytes and reopens',async()=>{
 const initial=await prepareEnvironmentalGarden({single:true}),g=await farm(initial,{soilHydrationAt:()=>-1}),w=g.world
 let reopened
 try{
  await g.settle()
  const b=w.data.beds[0]
  // Advance the actual owner clock without the optional passive crop update.
  for(let i=0;i<60;i++)assert(w.step(0,0))
  const before=w.snapshot(),bytes=JSON.stringify(before);assert.ok(b.last<w.data.tick)
  assert.throws(()=>w.atomic(()=>g.tend(b,'water')),/Umidade física inválida/)
  assert.equal(JSON.stringify(w.snapshot()),bytes);assert.equal(w.data.beds[0],b)
  reopened=await farm(JSON.parse(bytes));await reopened.settle();assert.equal(JSON.stringify(reopened.world.snapshot()),bytes)
  const expected=structuredClone(before.beds[0]);oracleAdvanceBed(environmentSeed,expected,before.tick,before.climatology)
  advanceBed(environmentSeed,reopened.world.data.beds[0],before.tick,before.climatology);sameBed(expected,reopened.world.data.beds[0])
 }finally{reopened?.world.dispose();w.dispose()}
})
