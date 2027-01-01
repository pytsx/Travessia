import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {worldClimate} from '../engine/src/world.js'
import {regionalClimateSource,createRegionalMaterialState} from '../engine/src/regional-material-state.js'
const seed=234890,make=()=>new Game({...fresh('Material weather clock proof'),origin:'fire',seeds:{0:seed,1:seed+1}})
const dispose=g=>{g?.disposeForestVisit();g?.disposeMotion()}
test('native Divina material state rejects a stale backing field despite a current weather facade, then retries and reopens exactly',()=>{
 const a=make(),b=make();let reopened
 try{
  for(const g of [a,b]){g.time=152;g.climate.update(152,g.p.x,g.p.z,152)}
  assert.equal(b.climate.fieldTime,152)
  // Independent backing updates are an existing streaming interface.
  b.climate.field.update(0)
  assert.equal(b.climate.fieldTime,152);assert.equal(b.climate.field.fieldTime,0)
  const before=b.materialState.checkpoint()
  assert.throws(()=>b.materialState.step(),/weather backing clock/)
  assert.deepEqual(b.materialState.checkpoint(),before)
  b.climate.field.update(152)
  assert.equal(a.materialState.step().wet.updated,144)
  assert.equal(b.materialState.step().wet.updated,144)
  assert.deepEqual(a.materialState.checkpoint(),b.materialState.checkpoint())
  b.save();reopened=new Game(structuredClone(b.data))
  assert.deepEqual(reopened.materialState.checkpoint(),b.materialState.checkpoint())
  b.time=152.25;b.climate.update(152.25,b.p.x,b.p.z,152.25)
  reopened.time=.25;reopened.climate.update(.25,reopened.p.x,reopened.p.z,152.25)
  b.materialState.step();reopened.materialState.step()
  assert.deepEqual(reopened.materialState.checkpoint(),b.materialState.checkpoint())
 }finally{dispose(a);dispose(b);dispose(reopened)}
})
const spec={hour:12,daySeconds:1800,seed,weather:'auto'}
const climate=(z=0)=>worldClimate(spec,{spatial:{seed,originZ:z,frontProfile:'air-mass-v2',cell:26}})
test('only selected regional fields require current backing observations; a stale neighbor rejects full mixed parcel without prefix writes',()=>{
 const a=climate(),b=climate(-260)
 a.update(.25,0,0,.25);b.update(.25,0,0,.25)
 const source=regionalClimateSource(a,[b]),state=createRegionalMaterialState(),reference=createRegionalMaterialState()
 const boxes=[{minX:-10,maxX:0,minZ:0,maxZ:10},{minX:0,maxX:10,minZ:-250,maxZ:-240}]
 b.field.update(0)
 assert.equal(source.tick,15)
 assert.deepEqual(source.sampleAt(-5,5),a.sampleAt(-5,5))
 assert.throws(()=>source.sampleAt(5,-245),/weather backing clock/)
 const before=state.checkpoint()
 assert.throws(()=>state.step(15,boxes,source),/weather backing clock/)
 assert.deepEqual(state.checkpoint(),before)
 b.field.update(.25)
 assert.equal(state.step(15,boxes,source).updated,2)
 reference.step(15,boxes,regionalClimateSource(a,[b]))
 assert.deepEqual(state.checkpoint(),reference.checkpoint())
})
test('backing changes during sample are rejected, and an explicitly clocked legacy field adapter retains its contract',()=>{
 const a=climate(),b=climate(-260)
 a.update(.25,0,0,.25);b.update(.25,0,0,.25)
 const mutable={field:b.field,fieldTime:.25,sampleAt(x,z,out){const result=b.sampleAt(x,z,out);b.field.update(0);return result}}
 const source=regionalClimateSource(a,[mutable])
 assert.throws(()=>source.sampleAt(0,-245),/weather backing clock|weather changed during sample/)
 b.field.update(.25)
 // Older host adapter explicitly owns time; the field itself declares no
 // backing clock. Do not invent a new mandatory API for that adapter.
 const field={...b.field};delete field.fieldTime
 const legacy=regionalClimateSource(a,[{field,fieldTime:.25}])
 assert.deepEqual(legacy.sampleAt(0,-245),a.sampleAt(0,15,{},field))
})
