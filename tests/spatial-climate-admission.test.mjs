import test from 'node:test'
import assert from 'node:assert/strict'
import {climate,spatialClimate,meteorology,worldClimate} from '@travessia/engine'
const snap=c=>({state:{...c.state},checkpoint:c.checkpoint(),fieldTime:c.fieldTime,backing:c.field.fieldTime,revision:c.field.revision,blend:c.field.blend,wind:c.field.windImage.slice(),sky:c.field.skyImage?.slice(),skyFrom:c.skyField()?.from.slice()})
const make=frontProfile=>spatialClimate(climate({seed:234890}),{seed:234890,cell:26,frontProfile,sky:true})
for(const profile of ['legacy','coherent-v1','air-mass-v2'])test(profile+' invalid observer/clock/alternate fields leave state and backing bytes intact; retry consumes exactly the valid interval',()=>{
 const a=make(profile),b=make(profile)
 const wind=a.field.windImage,sky=a.field.skyImage
 a.update(3,5,7,3);b.update(3,5,7,3)
 const bad=[
  (c,t)=>c.update(t,NaN,7,t),
  (c,t)=>c.update(t,5,Infinity,t),
  (c,t)=>c.update(t,5,7,NaN),
  (c,t)=>c.update(t,5,7,-1),
  (c,t)=>c.update(t,5,7,t,c.field,NaN),
  (c,t)=>c.update(t,5,Number.MAX_VALUE,t,c.field,Number.MAX_VALUE),
  (c,t)=>c.update(t,5,7,t,null),
  (c,t)=>c.update(t,5,7,t,{sample(){throw Error('sample failed')}}),
  (c,t)=>c.update(t,5,7,t,{sample(x,z,out){out.humidity=.6}}),
  (c,t)=>c.update(t,5,7,t,meteorology({seed:234890,cell:26,frontProfile:profile})),
  (c,t)=>c.update(t,5,7,t,{fieldTime:t,sample(x,z,out){c.field.sample(x,z,out);this.fieldTime=t-1}}),
  (c,t)=>c.update(t-2,5,7,t),
 ]
 for(let i=0;i<bad.length;i++){
  const t=i+4,before=snap(a)
  assert.throws(()=>bad[i](a,t))
  assert.deepEqual(snap(a),before)
  assert.equal(a.field.windImage,wind);assert.equal(a.field.skyImage,sky)
  // Defaults are the last successfully admitted observer, not a failed input.
  a.update(t);b.update(t)
  assert.deepEqual(snap(a),snap(b))
 }
 // A clockless authorized sampler remains compatible, but it must supply
 // every meteorological channel. No duplicate sample on the valid path.
 const time=16,other=meteorology({seed:234890,cell:26,frontProfile:profile})
 other.update(time);let reads=0
 const adapter={sample(x,z,out){reads++;return other.sample(x,z,out)}}
 a.update(time,5,7,time,adapter);b.update(time,5,7,time,other)
 assert.equal(reads,1);assert.deepEqual(snap(a),snap(b))
})
test('all seven Divina aligned chapter pairs follow the production pre-update order and consume the current alternate field; stale rejection is retryable',()=>{
 const seed=234890,shift=-260
 for(let pair=0;pair<7;pair++){
  const pairOf=()=>[pair,pair+1].map(i=>worldClimate({seed:seed+i,weather:'auto',hour:9+i,daySeconds:360},{spatial:{seed,originZ:-260*i,cell:26,frontProfile:'air-mass-v2',sky:true}}))
  const [a,b]=pairOf(),[refA,refB]=pairOf()
  // Production order from campaign-bridge: advance both backing fields
  // first; select by midpoint in native overlapping lattice.
  const tick=(source,destination,t,z,time=t+24)=>{
   source.field.update(time);destination.field.update(time)
   const nearSource=z>=shift*.5,selected=nearSource?source.field:destination.field
   source.update(t+24,3,z,time,selected,nearSource?0:-shift)
   destination.update(t,3,z-shift,time,selected,nearSource?shift:0)
  }
  tick(a,b,0,-100);tick(refA,refB,0,-100)
  const before=snap(a)
  assert.throws(()=>a.update(25,3,-160,25,b.field,-shift),/alternate weather field/)
  assert.deepEqual(snap(a),before)
  for(const [i,z] of [-100,-129,-131,-160,-131,-129,-100].entries()){
   tick(a,b,i+1,z);tick(refA,refB,i+1,z)
   assert.deepEqual(snap(a),snap(refA));assert.deepEqual(snap(b),snap(refB))
   const ra=a.sampleAt(3,z),rb=b.sampleAt(3,z-shift)
   for(const k of ['pressure','humidity','temperature','windX','windZ'])assert.ok(Math.abs(ra[k]-rb[k])<1e-6,k)
  }
 }
})
test('raw meteorology keeps independent chronological rewind semantics for historical queries',()=>{
 const a=meteorology({seed:4172,frontProfile:'coherent-v1'}),b=meteorology({seed:4172,frontProfile:'coherent-v1'})
 a.update(60);a.update(12.75);b.update(12.75)
 assert.equal(a.fieldTime,12.75);assert.deepEqual(a.windImage,b.windImage)
 assert.deepEqual(a.sample(11,-4),b.sample(11,-4))
})
