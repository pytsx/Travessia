import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {environment} from '@travessia/engine'
import {surfacePool} from '@travessia/engine/pbr-surfaces'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {materialSiteAt,materialAffinity,materialResponseAt,responsiveSurface} from '@travessia/engine/material-relations'
import {proceduralTerrainMaterial} from '@travessia/engine/procedural-terrain'
import {studioSurfaceWeather,validateEnvironment,environmentDefaults} from '../studio/environment.js'

const recipe=k=>materialCatalogue[k].recipe
const wood=materialAffinity(recipe('split-oak')),stone=materialAffinity(recipe('split-shale'))
const dry=materialSiteAt(null,0,0)
function shaderOf(mat){
 const s={...T.ShaderLib.standard,uniforms:{}}
 mat.onBeforeCompile(s)
 return s
}

test('Genesis metres, local zeros and erosion remain distinct, projection is read only',()=>{
 const birth=Object.freeze({moisture:.53,moss:.29,wear:.08,exposure:.4,sediment:.06})
 const genesis={sampleAt:()=>birth}
 assert.deepEqual(materialSiteAt({genesis},1,2),{moisture:.53,moss:.29,rain:0,wear:.2,sediment:.5})
 const ecology={sample:(k,x,z)=>{assert.deepEqual([x,z],[1,2]);return k==='exposure'?.8:0}}
 assert.deepEqual(materialSiteAt({genesis,ecology},1,2,{rain:1}),{moisture:0,moss:0,rain:1,sediment:0,wear:.4})
 assert.throws(()=>materialSiteAt({ecology:{sample:()=>NaN}},0,0))
 assert.throws(()=>materialSiteAt(null,1,NaN))
 assert.throws(()=>materialSiteAt(null,0,0,{rain:1.01}))
 assert.throws(()=>materialAffinity(recipe('dry-loam')))
})

test('same shower, different materials, no instantaneous colonization, no synthetic clock',()=>{
 const host=environment()
 const read=p=>materialResponseAt(p,{...dry,moisture:host.wet},.85)
 assert.equal(read(stone).diffuse,1)
 host.update(6,.9)
 const saturated=read(wood)
 assert.ok(saturated.diffuse<read(stone).diffuse)
 assert.ok(saturated.film<read(stone).film)
 assert.equal(saturated.opportunity,0)
 assert.deepEqual(read(wood),saturated)
 host.update(10,0)
 assert.ok(read(wood).wet>0&&read(wood).wet<saturated.wet)
 const weather=studioSurfaceWeather({state:{time:0,rain:1},advance(t){return this.state={time:t,rain:0}}},true)
 const before=weather.wet
 weather.advance(3)
 assert.ok(before>weather.wet&&weather.wet>0)
 validateEnvironment({...environmentDefaults,materialResponse:true})
 assert.throws(()=>validateEnvironment({...environmentDefaults,materialResponse:1}))
})

test('cavities receive fines while shoulders wear, no organic layer from rainfall alone',()=>{
 const site={...dry,wear:.8,sediment:.86,moss:.64,moisture:.41}
 const low=materialResponseAt(stone,site,.35,.41),high=materialResponseAt(stone,site,1,.62)
 assert.ok(low.silt>.8&&low.heightM>0&&low.wear===0&&low.wet>high.wet)
 assert.ok(high.wear>.6&&high.silt===0&&high.heightM<0)
 assert.ok(low.opportunity>high.opportunity)
 const climate={sampleAt:()=>({humidity:.9,exposure:.35,precipitation:.8})}
 const shade=value=>materialSiteAt({climatology:climate},0,0,{shade:value})
 assert.ok(shade(1).moss>shade(0).moss)
 assert.equal(materialResponseAt(stone,dry,.3,.44).heightM,0)
})

test('one resident atlas per bare source, independent sites, re-entry and deterministic release',async()=>{
 const pool=surfacePool(),a=pool.acquire(recipe('split-shale'),0),b=pool.acquire(recipe('split-shale'),0)
 const bare=a.material,initial=bare.customProgramCacheKey()
 const maps=[bare.map,bare.normalMap,bare.roughnessMap],before=maps.map(m=>m.image.data.slice())
 let calls=0
 const ecology={revision:0,sample:(k,x)=>{calls++;return k==='moisture'?x/10:.65}}
 const field={ecology},position={x:4,z:3}
 const first=responsiveSurface(a,{field,position}),second=responsiveSurface(b,{field,position:{x:1,z:2}})
 try{
  await Promise.all([first.ready,second.ready])
  assert.equal(a.material,b.material)
  assert.notEqual(first.material,second.material)
  assert.equal(first.material.map,bare.map)
  assert.equal(first.material.normalMap,bare.normalMap)
  const A=shaderOf(first.material),B=shaderOf(second.material)
  const atlas=A.uniforms.spatialMossSignals.value
  assert.equal(atlas,B.uniforms.spatialMossSignals.value)
  let frees=0
  atlas.addEventListener('dispose',()=>frees++)
  assert.equal(first.signalBytes,87380)
  first.material.onBeforeRender()
  const count=calls
  first.material.onBeforeRender()
  assert.equal(count,calls)
  second.material.onBeforeRender()
  assert.equal(A.uniforms.surfaceSite.value.x,.4)
  assert.equal(B.uniforms.surfaceSite.value.x,.1)
  position.x=6;first.material.onBeforeRender()
  assert.equal(A.uniforms.surfaceSite.value.x,.6)
  const moved=calls
  ecology.revision++;first.material.onBeforeRender()
  assert.ok(calls>moved)
  assert.equal(initial,bare.customProgramCacheKey())
  assert.deepEqual(maps.map(m=>m.image.data),before)
  first.dispose();first.dispose();assert.equal(frees,0)
  second.dispose();await Promise.resolve();assert.equal(frees,1)
 }finally{first.dispose();second.dispose();a.release();b.release();pool.dispose()}
})

test('authored coating cannot be covered twice, late completion does not resurrect a released view',async()=>{
 const pool=surfacePool()
 for(const id of ['moss-schist','split-oak']){
   const l=pool.acquire(recipe(id),0)
   const v=responsiveSurface(l,{field:{ecology:{revision:0,sample:()=>.9}},position:{x:0,z:0}})
   if(id==='split-oak')v.dispose()
   await v.ready
   assert.equal(v.signalBytes,0)
   assert.equal(shaderOf(v.material).uniforms.spatialMossSignals,undefined)
   v.dispose();l.release()
 }
 pool.dispose()
})

test('three packed terrain layers retain the same sampler and map budget with a physical deposit',()=>{
 const layers={}
 for(const k of ['soil','trail','rock'])layers[k]={morphology:{version:2,substrate:k==='rock'?'stone':'soil',coat:{kind:'moss'}}}
 const build=relations=>proceduralTerrainMaterial({recipe:{seed:23,layers},quality:0,depositMaterial:'dry-loam',
   regionalWetness:{bounds:{minX:-10,minZ:-10,maxX:10,maxZ:10},formationAt:()=>.8,relations}})
 const a=build(false),b=build(true)
 try{
  assert.equal(a.bytes,b.bytes)
  const A=shaderOf(a.material),B=shaderOf(b.material)
  assert.notEqual(a.material.customProgramCacheKey(),b.material.customProgramCacheKey())
  const textures=s=>Object.keys(s.uniforms).filter(k=>s.uniforms[k].value?.isTexture)
  assert.deepEqual(textures(A),textures(B))
  assert.match(B.fragmentShader,/terrainLayer\(2,trUV/)
  assert.match(B.fragmentShader,/textureGrad\(spatialMossSignals/)
  assert.doesNotMatch(A.fragmentShader,/surfaceWater/)
  assert.match(B.fragmentShader,/mix\(depositSample.a/)
 }finally{a.release();b.release()}
})

test('inactive terrain keeps v2, responsive program switches do not invalidate the pool',()=>{
 const layers=Object.fromEntries(['soil','trail','rock'].map(id=>[id,{morphology:{version:2,substrate:id==='rock'?'stone':'soil',coat:{kind:'moss'}}}]))
 const terrain=proceduralTerrainMaterial({recipe:{seed:3,layers},quality:0,
  regionalWetness:{bounds:{minX:-2,minZ:-2,maxX:2,maxZ:2},formationAt:()=>.3}})
 try{
  const key=terrain.material.customProgramCacheKey(),textures=terrain.maps.slice()
  terrain.setMaterialResponse(true)
  const version=terrain.material.version
  terrain.setMaterialResponse(true)
  assert.equal(terrain.material.version,version)
  assert.notEqual(terrain.material.customProgramCacheKey(),key)
  terrain.setMaterialResponse(false)
  assert.equal(terrain.material.customProgramCacheKey(),key)
  assert.ok(terrain.maps.every((t,i)=>t===textures[i]))
 }finally{terrain.release()}
 assert.throws(()=>terrain.setMaterialResponse(true))
})

test('Studio near residency preserves per-site uniforms, exact base, warm cache and cancellation',async()=>{
 const {studioSurfaceDetail}=await import('../studio/surface-detail.js')
 const detail=studioSurfaceDetail(),pool=surfacePool()
 const lease=pool.acquire(recipe('split-shale'),1),root=new T.Mesh(new T.BoxGeometry(),lease.material)
 const response=responsiveSurface(lease,{position:root.position})
 root.material=response.material
 const use=detail.register(root,lease,response),cam=new T.PerspectiveCamera(55,1,.1,100)
 let now=0
 const tick=()=>detail.update(cam,now+=260)
 async function approach(){
  cam.position.z=2
  for(let i=0;i<3000&&!detail.receipt.detail.key;i++){
   tick();await new Promise(resolve=>setTimeout(resolve,4))
  }
  assert.equal(response.material.map.image.width,512)
  assert.equal(response.material.normalMap.image.width,512)
  assert.equal(response.material.roughnessMap,response.material.aoMap)
  assert.equal(detail.receipt.maps.materials,1)
  assert.equal(detail.receipt.detail.rejected,0)
 }
 try{
   await approach()
   const uniforms=shaderOf(response.material).uniforms
   cam.position.z=12;tick()
   assert.equal(response.material.map,lease.material.map)
   assert.equal(detail.receipt.maps.bytes,0)
   await approach()
   assert.equal(detail.receipt.cache.hits,1)
   assert.equal(shaderOf(response.material).uniforms.surfaceSite,uniforms.surfaceSite)
   root.visible=false;tick()
   assert.equal(response.material.normalMap,lease.material.normalMap)
   root.visible=true;tick()
   use.dispose()
   // The cancelled promise must release its lease before a different
   // recipe uses this same one-recipe GPU budget, even on a hot hit.
   const other=pool.acquire(recipe('split-oak'),1)
   const view=responsiveSurface(other,{position:root.position})
   root.material=view.material
   const next=detail.register(root,other,view)
   try{
     tick()
     for(let i=0;i<3000&&!detail.receipt.detail.key;i++){
       await new Promise(resolve=>setTimeout(resolve,4));tick()
     }
     assert.equal(view.material.map.image.width,512)
     assert.equal(detail.receipt.detail.rejected,0)
   }finally{next.dispose();view.dispose();other.release()}
   assert.equal(detail.receipt.pending,0)
   assert.equal(detail.receipt.maps.bytes,0)
 }finally{use.dispose();response.dispose();lease.release();pool.dispose();root.geometry.dispose()}
})

test('living RGBA sediment has one optical application and cover remains authored',()=>{
 const layers=Object.fromEntries(['soil','trail','rock'].map(id=>[id,{morphology:{version:2,substrate:id==='rock'?'stone':'soil',coat:{kind:'moss'}}}]))
 const t=proceduralTerrainMaterial({recipe:{seed:3,layers},quality:0,regionalWetness:{living:true,bounds:{minX:-2,minZ:-2,maxX:2,maxZ:2},formationAt:()=>.3}})
 try{
  const A=shaderOf(t.material),key=t.material.customProgramCacheKey()
  t.setMaterialResponse(true)
  const B=shaderOf(t.material)
  assert.match(A.fragmentShader,/float alluvium=terrainClimate\.a/)
  assert.match(B.fragmentShader,/float alluvium=0\.;/)
  assert.match(B.fragmentShader,/float litter=smoothstep\(.+terrainClimate\.b/)
  assert.match(B.fragmentShader,/terrainLayer\(1,ttUV,4\.,terrainBlend\.y,relationSite,trailCoatProfile,ttBase\.a,terrainClimate\.a,/)
  t.setMaterialResponse(false);assert.equal(t.material.customProgramCacheKey(),key)
  assert.equal(shaderOf(t.material).fragmentShader,A.fragmentShader)
 }finally{t.release()}
})
