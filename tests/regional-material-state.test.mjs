import test from 'node:test'
import assert from 'node:assert/strict'
import {regionalMaterialCell,regionalClimateSource,relaxMaterialMoisture,createRegionalMaterialState,regionalMaterialLimits} from '@travessia/engine/regional-material-state'
import {worldClimate} from '../engine/src/world.js'
import {fixedStep} from '../engine/src/core.js'
import {environment} from '../engine/src/environment.js'
import {materialResponse,prototypePhysicalMaterials,prototypeResistance} from '@travessia/engine/physical-materials'
const box=(minX,maxX,minZ,maxZ)=>({minX,maxX,minZ,maxZ})
const near=(a,b,e=1e-10)=>assert.ok(Math.abs(a-b)<=e,JSON.stringify({a,b,e}))
function sampler(fn){
 let tick=0,calls=[]
 return {source:{get tick(){return tick},sampleAt(x,z,out){calls.push([tick,x,z]);return Object.assign(out,fn(x,z,tick))}},set(t){tick=t},get calls(){return calls}}
}
const dry={rain:0,humidity:.05,temperature:.8},wet={rain:1,humidity:.9,temperature:.4}
test('canonical half-open global 10m lattice includes negative coordinates and bounded footprint union',()=>{
 assert.deepEqual(regionalMaterialCell(0,0),{ix:0,iz:0,key:'0,0',x:5,z:5})
 assert.deepEqual(regionalMaterialCell(-.01,-10),{ix:-1,iz:-1,key:'-1,-1',x:-5,z:-5})
 assert.equal(regionalMaterialCell(10,-10.01).key,'1,-2')
 for(const point of [[NaN,0],[0,Infinity],[1e6,0],[-1e6-1,0]])assert.throws(()=>regionalMaterialCell(...point))
 const s=sampler(()=>wet),a=createRegionalMaterialState(),b=createRegionalMaterialState()
 const boxes=[box(0,20,0,20),box(10,30,10,30)],reversed=boxes.slice().reverse()
 s.set(15)
 assert.equal(a.step(15,boxes,s.source).updated,7)
 assert.equal(b.step(15,reversed,s.source).updated,7)
 assert.deepEqual(a.checkpoint(),b.checkpoint())
 assert.deepEqual(s.calls.slice(0,7),s.calls.slice(7))
 assert.equal(new Set(s.calls.slice(0,7).map(x=>x.join(','))).size,7)
 assert.equal(a.moistureAt(30,10),undefined)
 assert.equal(a.sampleAt(10,10).key,'1,1')
 assert.ok(Object.isFrozen(a.sampleAt(10,10)))
 const before=a.checkpoint()
 assert.throws(()=>a.step(30,[box(-1e6,1e6,-1e6,1e6)],s.source))
 assert.deepEqual(a.checkpoint(),before)
 s.set(30)
 assert.throws(()=>a.step(30,[box(-1e6,1e6,-1e6,1e6)],s.source),/quota/)
 assert.deepEqual(a.checkpoint(),before)
})
test('updates use only fixed quarter-ticks after weather; observers, stale and duplicate ticks are read-only',()=>{
 const s=sampler((x)=>x>0?wet:dry),a=createRegionalMaterialState(),foot=[box(-10,10,0,10)]
 const old=a.checkpoint()
 assert.equal(a.step(15,foot,undefined).status,'unsupported')
 assert.deepEqual(a.checkpoint(),old)
 s.set(14);assert.equal(a.step(14,foot,s.source).status,'not-due')
 assert.throws(()=>a.step(15,foot,s.source),/weather must advance first/)
 assert.deepEqual(a.checkpoint(),old)
 s.set(15);assert.equal(a.step(15,foot,s.source).updated,2)
 const first=a.checkpoint()
 for(let i=0;i<1000;i++){a.sampleAt(-3,4);a.sampleAt(4,4);a.moistureAt(123,456)}
 assert.equal(s.calls.length,2);assert.deepEqual(a.checkpoint(),first)
 assert.equal(a.step(15,[box(30,40,30,40)],s.source).status,'duplicate')
 assert.equal(a.step(14,foot,s.source).status,'stale')
 assert.equal(s.calls.length,2);assert.deepEqual(a.checkpoint(),first)
 for(let tick=30;tick<=600;tick+=15){s.set(tick);a.step(tick,foot,s.source)}
 assert.ok(a.moistureAt(5,5)>.8)
 assert.ok(a.moistureAt(-5,5)<.09)
 assert.equal(a.stats.resident,2);assert.equal(a.stats.retained,2)
})
test('existing aligned spatial climate facade is observer independent; bridge sources choose stable covering grid',()=>{
 const spec={hour:12,daySeconds:1800,seed:234890,weather:'auto'}, make=(originX=0,originZ=0)=>worldClimate(spec,{spatial:{seed:234890,originX,originZ,frontProfile:'coherent-v1'}})
 const a=make(),b=make(0,-260),c=make(260,0),observer=make(),ob=make(0,-260),oc=make(260,0)
 const as=regionalClimateSource(a,[b,c]),bs=regionalClimateSource(observer,[oc,ob])
 const state1=createRegionalMaterialState(),state2=createRegionalMaterialState()
 // Cross chapter boundary in overlapping meteorology grid, plus a dry and
 // a wet patch seen in the same automatic front.
 const patches=[box(-50,-40,-150,-140),box(0,10,-60,-50),box(130,150,-140,-120)]
 for(let t=38;t<=41;t+=.25){
  for(const f of [a,b,c])f.update(t,-45,-145,t)
  for(const f of [observer,ob,oc])f.update(t,5,-55,t)
  const tick=Math.round(t/fixedStep)
  state1.step(tick,patches,as);state2.step(tick,patches.slice().reverse(),bs)
  assert.deepEqual(state1.checkpoint(),state2.checkpoint())
 }
 assert.notEqual(a.state.rain,observer.state.rain,'local player weather genuinely differs')
 assert.ok(state1.moistureAt(-45,-145)>state1.moistureAt(5,-55))
 const ca=as.sampleAt(5,-135),cb=a.sampleAt(5,-135,{},a.field),cd=a.sampleAt(5,125,{},b.field)
 for(const k of ['pressure','temperature','humidity','rain','windX','windZ','gust']){
  assert.equal(cb[k],cd[k],'overlap samples from same global continuum '+k)
  assert.equal(ca[k],cb[k])
 }
 assert.throws(()=>regionalClimateSource(a,[make()]),/ambiguous weather origin/)
 assert.throws(()=>regionalClimateSource(a,[b,{field:b.field,fieldTime:b.fieldTime}]),/ambiguous weather origin/)
 assert.deepEqual(regionalClimateSource(a,[b,b,c]).sampleAt(5,-135),ca)
 assert.throws(()=>as.sampleAt(900,900),/coverage/)
 a.update(41.25,0,0,41.25)
 // Nearest covering grid is the still-stale adjacent one.
 assert.throws(()=>as.sampleAt(5,-145),/clock/)
})
test('dormant retained cells relax analytically against current sample; deterministic eviction and re-admission',()=>{
 const s=sampler((_x,_z,t)=>t===15?wet:dry),store=createRegionalMaterialState({residentLimit:2,retainedLimit:3})
 s.set(15);store.step(15,[box(0,20,0,10)],s.source)
 const old=store.moistureAt(5,5)
 s.set(30);store.step(30,[box(20,30,0,10)],s.source)
 assert.equal(store.moistureAt(5,5),undefined,'dormant state not read as resident')
 const reads=s.calls.length
 s.set(45);const receipt=store.step(45,[box(0,10,0,10),box(30,40,0,10)],s.source)
 assert.equal(receipt.evicted,1);assert.equal(receipt.retained,3)
 near(store.moistureAt(5,5),relaxMaterialMoisture(old,dry,.5))
 assert.equal(s.calls.length-reads,2,'not replaying unavailable historical weather')
 assert.ok(!store.checkpoint().cells.some(v=>v[0]===1&&v[1]===0),'oldest dormant row evicted')
 s.set(60);store.step(60,[box(10,20,0,10)],s.source)
 near(store.moistureAt(15,5),relaxMaterialMoisture(.12,dry,.25))
 assert.ok(store.stats.retained<=store.stats.retainedLimit)
})
test('invalid regional checkpoint or sampler aborts atomically; legitimate save resumes exact deterministic state',()=>{
 const s=sampler(()=>wet),foot=[box(0,20,0,10)],a=createRegionalMaterialState()
 s.set(15);a.step(15,foot,s.source)
 const snapshot=a.checkpoint(),clone=structuredClone(snapshot)
 const invalid=[{...clone,version:2},{...clone,tick:14},{...clone,extra:1},{...clone,cells:[...clone.cells,clone.cells[0]]},
  {...clone,cells:[[0,0,NaN,15]]},{...clone,cells:[[0,0,.5,30]]},{...clone,active:[]},{...clone,active:['missing']},
  {...clone,cells:[[0,0,.5,0]],tick:0,active:['0,0']}]
 for(const bad of invalid){assert.throws(()=>a.restore(bad));assert.deepEqual(a.checkpoint(),snapshot)}
 let getterRead=false;const malicious={...clone};Object.defineProperty(malicious,'cells',{enumerable:true,get(){getterRead=true;return clone.cells}})
 assert.throws(()=>a.restore(malicious));assert.equal(getterRead,false);assert.deepEqual(a.checkpoint(),snapshot)
 assert.equal(a.restore(undefined),false);assert.deepEqual(a.checkpoint(),snapshot)
 let sampleCount=0
 assert.throws(()=>a.step(30,foot,{tick:30,sampleAt(x,z,out){if(++sampleCount===2)throw Error('weather unavailable');return Object.assign(out,wet)}}))
 assert.deepEqual(a.checkpoint(),snapshot,'no partial prefix update')
 const b=createRegionalMaterialState({checkpoint:JSON.parse(JSON.stringify(snapshot))})
 s.set(30);a.step(30,foot,s.source);b.step(30,foot,s.source)
 assert.deepEqual(a.checkpoint(),b.checkpoint())
})
test('existing material resolver accepts the local moisture sample without changing its authored default',()=>{
 const s=sampler(x=>x<0?dry:wet),store=createRegionalMaterialState(),foot=[box(-10,10,0,10)]
 for(let tick=15;tick<=600;tick+=15){s.set(tick);store.step(tick,foot,s.source)}
 const material=prototypePhysicalMaterials['dry-loam'],resistance=prototypeResistance['dry-loam']
 const hit={version:1,sourceId:'contact',eventId:'soil',tick:600,positionM:[0,0,0],direction:[0,-1,0],shape:'sphere',radiusM:1,durationTicks:0,mode:'impact',energyJ:180}
 const low=store.moistureAt(-5,5),high=store.moistureAt(5,5)
 const a=materialResponse(hit,material,resistance,{availableM3:1,moisture:low}),b=materialResponse(hit,material,resistance,{availableM3:1,moisture:high})
 assert.ok(high>low&&b.volumeM3<a.volumeM3)
 assert.ok(b.yieldJ>a.yieldJ)
 const outside=store.moistureAt(500,500)
 assert.equal(outside,undefined)
 assert.deepEqual(materialResponse(hit,material,resistance,{availableM3:1}),materialResponse(hit,material,resistance,{availableM3:1,moisture:resistance.moisture}))
})

test('absent regional port preserves old environment behavior exactly, not another wetness clock',()=>{
 const a=environment(),b=environment(),r=createRegionalMaterialState({checkpoint:undefined})
 const one=a.register('crate',{x:2,z:4}),two=b.register('crate',{x:2,z:4})
 a.react({type:'ignite',object:one,at:one});b.react({type:'ignite',object:two,at:two})
 for(let i=1;i<=180;i++){
  const rain=i<90?.1:.84
  a.update(fixedStep,rain);r.step(i,[],undefined);b.update(fixedStep,rain)
  assert.equal(a.wet,b.wet)
 }
 assert.deepEqual(a.snapshot(),b.snapshot());assert.equal(r.stats.resident,0)
 assert.deepEqual(regionalMaterialLimits.intervalTicks,15)
})
test('actual selected weather owner preserves destination forcing on adoption at same absolute clock',()=>{
 const spec={hour:12,daySeconds:1800,seed:41,weather:'auto'}
 const src=worldClimate(spec,{spatial:{seed:41,originZ:0}}),
   dst=worldClimate(spec,{spatial:{seed:41,originZ:-260}})
 src.set('clear');dst.set('storm')
 for(let t=0;t<=8;t+=.25){src.update(t,0,0,t);dst.update(t,0,0,t)}
 const both=regionalClimateSource(src,[dst]),alone=regionalClimateSource(dst)
 const p=[0,-240]
 const before=both.sampleAt(...p),after=alone.sampleAt(...p)
 assert.deepEqual(before,after)
 assert.ok(before.rain>src.sampleAt(0,20,{},dst.field).rain+.3)
})

test('coarser meteorological lattices retain independent soil cells and exact overlapping bridge samples',()=>{
 const spec={hour:23,daySeconds:1800,seed:1024,weather:'auto'},base={seed:1024,cell:26,frontProfile:'air-mass-v2',sky:true}
 const a=worldClimate(spec,{spatial:base}),b=worldClimate({...spec,seed:1025},{spatial:{...base,originZ:-260}})
 a.update(205,0,-143,205);b.update(0,0,117,205)
 const source=regionalClimateSource(a,[b])
 const va=a.sampleAt(5,-135),vb=b.sampleAt(5,125)
 for(const k of ['humidity','pressure','temperature','rain','fog','storm','cloud','windX','windZ'])assert.ok(Math.abs(va[k]-vb[k])<1e-6,k)
 const got=source.sampleAt(5,-135);for(const k of ['humidity','pressure','rain','fog','cloud'])assert.ok(Math.abs(got[k]-va[k])<1e-6,k)
 const moisture=createRegionalMaterialState(),foot=[box(-5,5,-145,-135)];moisture.step(205*60,foot,source)
 assert.equal(moisture.stats.resident,4)
 for(const invalid of [{...base,originZ:-250},{...base,originZ:-260,cell:13},{...base,originZ:-260,size:31}]){
  const q=worldClimate(spec,{spatial:invalid});assert.throws(()=>regionalClimateSource(a,[q]),/aligned weather field/)
 }
})
