import test from 'node:test'
import assert from 'node:assert/strict'
import {surfacePool} from '@travessia/engine/pbr-surfaces'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {responsiveSurface,materialSiteAt} from '@travessia/engine/material-relations'
import {terrainGrid} from '../engine/src/terrain.js'
import {territory,livingEnvironment} from '../engine/src/living-environment.js'
import {generateGenesis,genesisRecipe} from '../engine/src/world-genesis.js'
import {createRegionalClimatology} from '../engine/src/regional-climatology.js'

const position={x:1,z:2}
const capture=v=>({water:v.inputs.water.value.toArray(),moss:v.inputs.moss.value})
function expected(field){
 const s=materialSiteAt(field,position.x,position.z)
 return {water:[s.moisture,s.rain,s.sediment,s.wear],moss:s.moss}
}
async function receiver(field,run){
 const pool=surfacePool(),lease=pool.acquire(materialCatalogue['moss-schist'].recipe,0)
 const v=responsiveSurface(lease,{field:()=>field,position})
 try{
  await v.ready
  const maps=[v.material.map,v.material.normalMap,v.material.roughnessMap,v.material.aoMap]
  const key=v.material.customProgramCacheKey(),stats=pool.stats
  await run(v)
  assert.deepEqual(pool.stats,stats)
  assert.ok([v.material.map,v.material.normalMap,v.material.roughnessMap,v.material.aoMap].every((x,i)=>x===maps[i]))
  assert.equal(v.material.customProgramCacheKey(),key)
  assert.equal(v.signalBytes,0)
 }finally{v.dispose();lease.release();pool.dispose()}
}
function fieldFor(biome){
 const field=terrainGrid(32,128,()=>0)
 field.ecology=livingEnvironment({field,recipe:{...territory(42),biome},extent:32,readOnlyBed:true})
 return field
}
function observed(owner){
 let fail=false,reads=0
 const wrapped=owner.sample?{get revision(){return owner.revision},sample(...args){reads++;if(fail)throw Error('injected authority read');return owner.sample(...args)}}:
  {sampleAt(...args){reads++;if(fail)throw Error('injected authority read');return owner.sampleAt(...args)}}
 return {wrapped,fail(v){fail=v},get reads(){return reads}}
}
test('same native terrain wrapper and ecology revision cannot relabel a different ecology owner as the old material observation',async()=>{
 const field=fieldFor('arid'),humid=fieldFor('humid')
 const A=observed(field.ecology),B=observed(humid.ecology)
 field.ecology=A.wrapped
 assert.equal(A.wrapped.revision,B.wrapped.revision)
 await receiver(field,async v=>{
  v.material.onBeforeRender();const old=capture(v)
  assert.deepEqual(old,expected(field))
  const reads=A.reads;v.material.onBeforeRender();assert.equal(A.reads,reads)
  field.ecology=B.wrapped;B.fail(true)
  assert.throws(()=>v.material.onBeforeRender(),/injected authority read/)
  assert.deepEqual(capture(v),old)
  B.fail(false)
  v.material.onBeforeRender();const target=expected(field)
  assert.notDeepEqual(target,old);assert.deepEqual(capture(v),target)
  const cached=B.reads;v.material.onBeforeRender();assert.equal(B.reads,cached)
  field.ecology=A.wrapped;v.material.onBeforeRender();assert.deepEqual(capture(v),old)
 })
})
test('same field with different native genesis frame invalidates historical material at a fixed position',async()=>{
 const field=terrainGrid(32,128,()=>0)
 const settings={seed:4172,step:1.5,cells:24,x0:-18,z0:-18,heightAt:(x,z)=>.03*x*x+.03*z*z,waterAt:()=>0}
 const A=observed(generateGenesis({...settings,recipe:{...genesisRecipe(),age:0}}))
 const B=observed(generateGenesis({...settings,recipe:{...genesisRecipe(),age:630}}))
 field.genesis=A.wrapped
 await receiver(field,async v=>{
  v.material.onBeforeRender();const old=capture(v)
  assert.deepEqual(old,expected(field))
  field.genesis=B.wrapped;v.material.onBeforeRender()
  const target=expected(field)
  assert.notDeepEqual(target,old);assert.deepEqual(capture(v),target)
  const reads=B.reads;v.material.onBeforeRender();assert.equal(B.reads,reads)
  field.genesis=undefined;v.material.onBeforeRender();assert.deepEqual(capture(v),expected(field))
 })
})
test('same field climate fallback tracks native climate owner without fabricating material time',async()=>{
 const field=terrainGrid(32,128,()=>0),make=(humidity,precipitation,exposure)=>createRegionalClimatology({
  version:1,seed:42,scaleM:128,humidity:[humidity,0],precipitation:[precipitation,0],temperature:[.5,0],exposure:[exposure,0]
 })
 const A=observed(make(.1,.1,.9)),B=observed(make(.9,.9,.1))
 field.climatology=A.wrapped
 await receiver(field,async v=>{
  v.material.onBeforeRender();const old=capture(v);assert.deepEqual(old,expected(field))
  field.climatology=B.wrapped;v.material.onBeforeRender();const target=expected(field)
  assert.ok(target.moss>old.moss);assert.deepEqual(capture(v),target)
  const reads=B.reads;for(let i=0;i<20;i++)v.material.onBeforeRender();assert.equal(B.reads,reads)
  delete field.climatology;v.material.onBeforeRender();assert.deepEqual(capture(v),expected(field))
 })
})
