import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {createVegetationWindClock,defineVegetationWind,dispose,splitInstances} from '@travessia/engine/graphics'
import {campaignBarkRecipe,campaignBarkMaterial} from '../src/tree-bark-material.js'
import {materialCatalogue} from '@travessia/engine/material-catalogue'

test('campaign borrows factory bark once and its existing mirrored/light-partition material clones share the same texture set',()=>{
  const scene=new T.Scene(),clock=createVegetationWindClock({spatial:true}),wind=defineVegetationWind({amplitude:.09,flutter:false,space:'batch'})
  const source=campaignBarkMaterial(scene,clock,wind)
  assert.equal(campaignBarkRecipe,materialCatalogue['forest-bark'].recipe)
  assert.ok(source.isMeshStandardMaterial);assert.equal(source.side,T.DoubleSide);assert.equal(source.userData.vertexDaylight,true)
  const geometry=new T.CylinderGeometry(.2,.25,2,8)
  const mesh=new T.InstancedMesh(geometry,source,2),second=new T.InstancedMesh(geometry,source,3)
  const {outside}=splitInstances(mesh,{overlaps:()=>false})
  scene.add(mesh,second,outside)
  for(const key of ['map','normalMap','roughnessMap','metalnessMap'])assert.equal(source[key],outside.material[key])
  assert.equal(source.roughnessMap,source.metalnessMap)
  assert.match(source.customProgramCacheKey(),/-vegetation-/)
  assert.match(outside.material.customProgramCacheKey(),/-vegetation-.*-outside-point-lights$/)
  const events=new Map()
  for(const obj of [source,outside.material,source.map,source.normalMap,source.roughnessMap]){
    events.set(obj,0);obj.addEventListener('dispose',()=>events.set(obj,events.get(obj)+1))
  }
  dispose(scene);for(const count of events.values())assert.equal(count,1,'pooled maps and clones released exactly once')
  clock.field.texture.value.dispose()
})

test('two species profiles share their own maps and match the geometry recipe without per-tree leases',async()=>{
  const {campaignBarkRecipeFor}=await import('../src/tree-bark-material.js')
  const {barkMorphology}=await import('@travessia/engine/bark-morphology')
  const scene=new T.Scene(),clock=createVegetationWindClock(),wind=defineVegetationWind({amplitude:.09,flutter:false,space:'batch'})
  assert.deepEqual(campaignBarkRecipeFor(),campaignBarkRecipe)
  const young=barkMorphology({density:1.15}).profile,mature=barkMorphology({density:.85}).profile
  const a=campaignBarkMaterial(scene,clock,wind,young),b=campaignBarkMaterial(scene,clock,wind,mature)
  assert.equal(a,campaignBarkMaterial(scene,clock,wind,{...young}))
  assert.equal(b,campaignBarkMaterial(scene,clock,wind,{...mature}))
  assert.notEqual(a.map,b.map)
  assert.equal(campaignBarkRecipeFor(young).detail.barkDensity,young.density)
  assert.equal(campaignBarkRecipeFor(mature).seed,mature.seed)
  assert.throws(()=>campaignBarkMaterial(scene,clock,wind,{density:1}),/Orçamento/)
  const events=new Map()
  for(const m of [a,b])for(const o of [m,m.map,m.normalMap,m.roughnessMap]){events.set(o,0);o.addEventListener('dispose',()=>events.set(o,events.get(o)+1))}
  dispose(scene)
  for(const count of events.values())assert.equal(count,1)
})

test('weathered trees share one exposed wood factory material, retain shader under point-light split and dispose once',async()=>{
 const {barkMorphology}=await import('@travessia/engine/bark-morphology')
 const scene=new T.Scene(),clock=createVegetationWindClock({spatial:true}),wind=defineVegetationWind({amplitude:.09,flutter:false,space:'batch'})
 const a=campaignBarkMaterial(scene,clock,wind,barkMorphology({density:1.15}).profile,true),b=campaignBarkMaterial(scene,clock,wind,barkMorphology({density:.85}).profile,true)
 const shader=m=>{const s={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}};m.onBeforeCompile(s);return s}
 const x=shader(a),y=shader(b)
 for(const key of ['exposedWoodMap','exposedWoodNormal','exposedWoodRoughness'])assert.equal(x.uniforms[key].value,y.uniforms[key].value)
 assert.notEqual(a.map,b.map)
 assert.match(x.vertexShader,/vBarkExposure=barkExposure/);assert.match(x.fragmentShader,/woodWear\(vMapUv\)/);assert.match(x.fragmentShader,/woodNormal\(vNormalMapUv\)/)
 const g=new T.CylinderGeometry(.2,.25,2,8),mesh=new T.InstancedMesh(g,a,2),other=new T.InstancedMesh(g,b,3),{outside}=splitInstances(mesh,{overlaps:()=>false})
 scene.add(mesh,other,outside);const z=shader(outside.material)
 for(const key of ['exposedWoodMap','exposedWoodNormal','exposedWoodRoughness'])assert.equal(z.uniforms[key].value,x.uniforms[key].value)
 assert.match(outside.material.customProgramCacheKey(),/weathered-bark-v2.*outside-point-lights$/)
 assert.throws(()=>campaignBarkMaterial(scene,clock,wind,{density:1},false),/mismatch/)
 assert.throws(()=>campaignBarkMaterial(scene,clock,wind,{density:1},true),/Orçamento/)
 // The approved close detail must not grow per variant/LOD; all distant
 // draws use the same trilinear mip chains. Exposed wood remains untouched.
 for(const material of [a,b])for(const key of ['map','normalMap','roughnessMap']){
   const map=material[key]
   assert.equal(map.image.width,512);assert.equal(map.image.height,512)
   assert.equal(map.minFilter,T.LinearMipmapLinearFilter);assert.equal(map.generateMipmaps,true)
 }
 for(const key of ['exposedWoodMap','exposedWoodNormal','exposedWoodRoughness']){
   const map=x.uniforms[key].value
   assert.equal(map.image.width,256);assert.equal(map.image.height,256)
 }
 assert.equal(outside.material.map,a.map)
 const maps=[a.map,a.normalMap,a.roughnessMap,b.map,b.normalMap,b.roughnessMap,...['exposedWoodMap','exposedWoodNormal','exposedWoodRoughness'].map(k=>x.uniforms[k].value)],events=new Map()
 for(const obj of maps){events.set(obj,0);obj.addEventListener('dispose',()=>events.set(obj,events.get(obj)+1))}
 dispose(scene);for(const count of events.values())assert.equal(count,1)
 clock.field.texture.value.dispose()
})
