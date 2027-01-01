import test from 'node:test'
import assert from 'node:assert/strict'
import {environment} from '@travessia/engine'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
const data=()=>({...fresh('Environment atomic'),origin:'fire',seeds:{0:41,1:42}})
const snap=e=>({time:e.time,wet:e.wet,objects:e.snapshot(),effects:structuredClone(e.effects)})
const dispose=(...games)=>{for(const g of games){g?.disposeMotion();g?.disposeForestVisit()}}
test('real Divina regional crate weather failure does not advance heat, wetness, marks or clock; corrected retry exact',()=>{
 const a=new Game(data()),b=new Game(data())
 try{
  for(const g of [a,b]){
   g.changeCrate('ignite')
   assert.equal(g.crate.heat,1)
   g.environment.react({type:'step',at:{x:1,y:0,z:1}})
  }
  const orig=a.climate.sampleAt,box=a.crate,e=a.environment,reference=b.environment,before=snap(e)
  assert.deepEqual(before,snap(reference))
  a.climate.sampleAt=(x,z,out,field)=>{if(x===box.x&&z===box.z)throw Error('regional weather unavailable');return orig(x,z,out,field)}
  assert.throws(()=>e.update(.25,.5),/regional weather unavailable/)
  assert.deepEqual(snap(e),before)
  a.climate.sampleAt=orig
  e.update(.25,.5);reference.update(.25,.5)
  assert.deepEqual(snap(e),snap(reference))
  // Timestamp originates from the committed receiver clock, not a failed
  // weather attempt. Both feet and effects retain their existing lifetime.
  for(const g of [a,b])g.environment.react({type:'step',at:{x:2,y:0,z:2}})
  assert.deepEqual(snap(e),snap(reference))
  assert.equal(e.effects.at(-1).start,.25)
 }finally{dispose(a,b)}
})
test('all burning registered receivers admit rain/moisture before effects; failure in the second never burns the first twice',()=>{
 let fault=null,reads=[]
 const make=()=>{
  const e=environment({regional:{
   rainAt(o){reads.push('rain:'+o.id);if(fault==='rain'&&o.id==='b')throw Error('rain sample');return o.id==='c'?1:0},
   moistureAt(o){reads.push('moisture:'+o.id);if(fault==='moisture'&&o.id==='b')throw Error('moisture sample');return 0},
  }})
  for(const [i,id] of ['a','b','c'].entries()){const o=e.register(id,{x:i,z:0});e.react({type:'ignite',object:o})}
  return e
 }
 const a=make(),b=make()
 for(const f of ['rain','moisture']){
  const before=snap(a);reads=[];fault=f
  assert.throws(()=>a.update(.5,.4),/sample/)
  assert.deepEqual(snap(a),before)
  assert.equal(reads.filter(x=>x==='rain:a').length,1)
  assert.equal(reads.filter(x=>x==='moisture:a').length,1)
  fault=null;reads=[];a.update(.5,.4)
  assert.equal(reads.filter(x=>x==='rain:b').length,1)
  assert.equal(reads.filter(x=>x==='moisture:b').length,1)
  assert.equal(reads.includes('moisture:c'),false)
  b.update(.5,.4);assert.deepEqual(snap(a),snap(b))
 }
})
test('regional fallback uses newly evolved wetness, preserves short-circuit and scalar legacy behavior',()=>{
 const saved={objects:[{id:'box',x:1,z:2,heat:1,strength:2}]}
 const make=regional=>{const e=environment({saved,initialWet:.9,regional});e.register('box',{x:1,z:2});return e}
 const legacy=make(null),fallback=make({rainAt:()=>undefined,moistureAt:()=>NaN})
 legacy.update(1,0);fallback.update(1,0)
 assert.deepEqual(snap(legacy),snap(fallback))
 assert.ok(legacy.wet<.85)
 assert.equal(legacy.snapshot().objects[0].strength,1.42)
 assert.equal(legacy.snapshot().objects[0].heat,1)
 const wet=make({rainAt:()=>.9,moistureAt(){throw Error('unused')}})
 wet.update(.5,0);assert.ok(wet.snapshot().objects[0].heat<1)
 assert.equal(wet.snapshot().objects[0].strength,2)
 const old=snap(wet);assert.throws(()=>wet.update(NaN,.4),/dt/);assert.deepEqual(snap(wet),old)
})
