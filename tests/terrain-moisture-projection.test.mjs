import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {createRegionalMaterialState} from '@travessia/engine/regional-material-state'
import {terrainMoistureProjection,proceduralTerrainMaterial} from '@travessia/engine/procedural-terrain'
import {ownSceneLease,dispose} from '@travessia/engine/graphics'
const b=(minX,maxX,minZ,maxZ)=>({minX,maxX,minZ,maxZ})
const near=(a,b,t=.0021)=>assert.ok(Math.abs(a-b)<=t,`${a} != ${b}`)
function state(wet=true){
 const s=createRegionalMaterialState(),foot=[b(-20,30,-20,20),b(20,30,-10,10)]
 for(let t=15;t<=900;t+=15)s.step(t,foot,{tick:t,sampleAt(x,z){return {rain:wet&&x>=0?1:0,humidity:wet&&x>=0?1:.1,temperature:.5}}})
 return s
}
test('actual canonical physical cells, shared halo and unknown baseline map to linearly sampled R8 centers',()=>{
 const s=state(),p=terrainMoistureProjection({bounds:b(-20,20,-20,20)})
 try{
  const before=s.checkpoint(),data=p.texture.image.data
  assert.ok(p.update(s));assert.deepEqual(s.checkpoint(),before)
  assert.equal(p.texture.format,T.RedFormat);assert.equal(p.texture.type,T.UnsignedByteType)
  assert.equal(p.texture.colorSpace,T.NoColorSpace);assert.equal(p.texture.minFilter,T.LinearFilter);assert.equal(p.texture.magFilter,T.LinearFilter)
  assert.equal(p.texture.generateMipmaps,false);assert.equal(p.texture.wrapS,T.ClampToEdgeWrapping)
  assert.equal(p.texture.flipY,false)
  near(p.sampleAtGlobal(-5,5),s.moistureAt(-5,5));near(p.sampleAtGlobal(5,5),s.moistureAt(5,5))
  // Actual active halo at x=25 belongs to adjacent receiver, never faked baseline.
  near(p.sampleAtGlobal(25,5),s.moistureAt(25,5))
  assert.ok(p.sampleAtGlobal(25,5)>.9)
  near(p.sampleAtGlobal(0,5),(s.moistureAt(-5,5)+s.moistureAt(5,5))/2)
  near(p.sampleAtGlobal(-25,5),.12)
  assert.equal(p.sampleAtGlobal(99,0),.12)
  const stats=p.stats,version=p.texture.version
  for(let i=0;i<120;i++)assert.ok(p.update(s))
  assert.equal(p.texture.image.data,data);assert.deepEqual(p.stats,stats);assert.equal(p.texture.version,version)
  assert.deepEqual(s.checkpoint(),before)
  const uv=new T.Vector2(5/5,5/5),tr=p.transform.value
  uv.multiply(new T.Vector2(tr.x,tr.y)).add(new T.Vector2(tr.z,tr.w))
  near(uv.x*p.stats.width,3.5,1e-12);near(uv.y*p.stats.height,3.5,1e-12)
 }finally{p.dispose()}
})
test('owner rebind and same-tick checkpoint restore invalidate without texture allocation; corrupt port is scalar fallback',()=>{
 const a=state(),b=state(false),p=terrainMoistureProjection({bounds:bounds(),originZ:-260})
 function bounds(){return {minX:-20,maxX:20,minZ:-20,maxZ:20}}
 try{
  const tex=p.texture,bytes=tex.image.data
  p.update(a);const wet=p.sampleAtGlobal(5,5),oldReads=p.stats.reads
  p.update(b);assert.ok(p.sampleAtGlobal(5,5)<wet-.5);assert.ok(p.stats.reads>oldReads)
  const saved=a.checkpoint();saved.cells=saved.cells.map(r=>[r[0],r[1],r[0]>=0?.42:r[2],r[3]])
  p.update(a);const oldTick=a.tick;assert.ok(a.restore(saved));assert.equal(a.tick,oldTick)
  p.update(a);near(p.sampleAtGlobal(5,5),.42)
  assert.equal(p.texture,tex);assert.equal(p.texture.image.data,bytes)
  const copy=bytes.slice(),version=tex.version
  assert.equal(p.update({tick:15,sampleAt(){return {ix:0,iz:0,tick:15,moisture:NaN}}}),false)
  assert.equal(p.enabled.value,0);assert.deepEqual(bytes,copy);assert.equal(tex.version,version)
  assert.equal(p.update(null),false)
  p.update(a);assert.equal(p.enabled.value,1)
  // Global x/z are independent of a region origin; GPU UV transform includes it.
  const tr=p.transform.value;near(tr.w,(-260-(-30))/60,1e-12)
  assert.throws(()=>terrainMoistureProjection({bounds:{minX:-1000,maxX:1000,minZ:-1000,maxZ:1000}}),/budget/)
 }finally{p.dispose()}
})
test('optional PBR branch uses one texture sample for both existing wetness effects; old material/lease stays exact',()=>{
 const scene=new T.Scene(),base=proceduralTerrainMaterial({recipe:{seed:7},quality:0}),
  regional=proceduralTerrainMaterial({recipe:{seed:7},quality:0,regionalWetness:{bounds:b(-20,20,-20,20)}})
 const compile=m=>{const shader={uniforms:{},fragmentShader:'#include <map_fragment>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>'};m.onBeforeCompile(shader);return shader}
 try{
  const legacy=compile(base.material),live=compile(regional.material)
  assert.equal(base.maps.length,9);assert.equal(regional.maps.length,10);assert.equal(regional.bytes-base.bytes,36)
  assert.equal(legacy.uniforms.terrainMoistureGrid,undefined)
  assert.equal((live.fragmentShader.match(/texture2D\(terrainMoistureGrid/g)||[]).length,1)
  assert.match(live.fragmentShader,/float terrainSurfaceWetness=terrainWetness/)
  assert.match(live.fragmentShader,/1\.-\.28\*terrainSurfaceWetness/)
  assert.match(live.fragmentShader,/dryRoughness\*\.79\),terrainSurfaceWetness/)
  assert.notEqual(base.material.customProgramCacheKey(),regional.material.customProgramCacheKey())
  regional.setWetness(.64);assert.equal(regional.setRegionalMoisture(null),false)
  assert.equal(live.uniforms.terrainWetness.value,.64);assert.equal(live.uniforms.terrainMoistureEnabled.value,0)
  assert.ok(regional.setRegionalMoisture(state()));assert.equal(live.uniforms.terrainMoistureEnabled.value,1)
  const disposed=[];for(const r of [regional.material,...regional.maps])r.addEventListener('dispose',()=>disposed.push(r))
  ownSceneLease(scene,[regional.material,...regional.maps],regional.release)
  scene.add(new T.Mesh(new T.PlaneGeometry(),regional.material))
  dispose(scene);regional.release();assert.equal(disposed.length,11);assert.equal(new Set(disposed).size,11)
 }finally{base.release();regional.release()}
})
