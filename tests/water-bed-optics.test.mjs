import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {defineWaterBedOptics,sampleWaterBedOptics,waterSurface,volume,atmosphereDome,waveTexture} from '@travessia/engine/graphics'
import {campaignWaterBedOptics} from '../games/divina-comedia/src/water-presentation.js'
const recipe=defineWaterBedOptics({version:1,clarity:.93,absorption:.68,rainTurbidity:2.25,caustics:.29,causticScale:.10})
test('versioned bounded optical profile, stable legacy and deliberate chapter adoption',()=>{
 assert.ok(Object.isFrozen(recipe));assert.equal(defineWaterBedOptics(undefined),undefined)
 assert.deepEqual(Object.keys(recipe),['version','clarity','absorption','rainTurbidity','caustics','causticScale'])
 for(const bad of [null,{},[],{...recipe,version:3},{...recipe,clarity:1.1},{...recipe,clarity:NaN},{...recipe,absorption:0},{...recipe,rainTurbidity:4.01},{...recipe,caustics:1},{...recipe,causticScale:.001},{...recipe,script:'shader'}])assert.throws(()=>defineWaterBedOptics(bad),RangeError)
 assert.ok(campaignWaterBedOptics(1).clarity<recipe.clarity)
 assert.ok(campaignWaterBedOptics(1).caustics<recipe.caustics)
 assert.ok(campaignWaterBedOptics(5).clarity>=recipe.clarity)
 for(const i of [2,3,4,6,7])assert.equal(campaignWaterBedOptics(i),undefined)
})
test('optical budget reveals real shallow bed but keeps reflection and attenuates depth/rain/grazing/distance',()=>{
 const near=sampleWaterBedOptics(recipe,{depth:.08}),bed=sampleWaterBedOptics(recipe,{depth:.66})
 assert.ok(near.transmission>bed.transmission&&bed.transmission>.44)
 assert.ok(bed.caustics>.08&&bed.caustics<.2)
 for(const d of [.08,.3,.66,1.2,3,10,30]){
  const clear=sampleWaterBedOptics(recipe,{depth:d}),rain=sampleWaterBedOptics(recipe,{depth:d,rain:.55}),storm=sampleWaterBedOptics(recipe,{depth:d,rain:1,overcast:1}),grazing=sampleWaterBedOptics(recipe,{depth:d,fresnel:.98,refractedY:.8}),far=sampleWaterBedOptics(recipe,{depth:d,distance:80})
  assert.ok(clear.transmission>=rain.transmission&&rain.transmission>=storm.transmission)
  assert.ok(rain.caustics<=clear.caustics&&storm.caustics<=rain.caustics)
  assert.ok(grazing.reflection>clear.reflection&&grazing.transmission<clear.transmission)
  assert.ok(far.transmission<clear.transmission&&far.caustics===0)
  for(const result of [clear,rain,storm,grazing,far]){
   assert.ok(result.alpha>=result.reflection&&result.alpha<=1)
   assert.ok(result.transmission+result.reflection<=1)
   assert.ok(result.caustics>=0&&result.caustics<=.45*result.transmission)
  }
 }
 assert.ok(sampleWaterBedOptics(recipe,{depth:10}).transmission<.002)
 assert.equal(sampleWaterBedOptics(recipe,{depth:0}).caustics,0)
 assert.equal(sampleWaterBedOptics(recipe,{depth:.5,shadow:0}).caustics,0)
 assert.equal(sampleWaterBedOptics(recipe,{depth:.5,source:0}).caustics,0)
 assert.ok(sampleWaterBedOptics(recipe,{depth:.5,night:1,waterLight:.2}).caustics<bed.caustics*.05)
})
test('native water surface reuses actual bed geometry, mirror, ripple and weather; no extra resource or draw',()=>{
 const scene=new T.Scene(),clouds=volume(),ripples=waveTexture()
 const sky=atmosphereDome(scene,{clouds,pole:0x789abc,horizon:0x89abcd,glow:0xffffff,cloudDark:0x445566,cloudLight:0xb3d9e6,starDir:[1,1,-1]})
 const make=(bedOptics,frozen=false)=>{
  const geometry=new T.PlaneGeometry(2,2,2,2);geometry.rotateX(-Math.PI/2)
  geometry.setAttribute('depth',new T.Float32BufferAttribute(new Float32Array(9).fill(.6),1))
  return waterSurface(scene,{geometry,sky:sky.uniforms,ripples,roughness:.31,deep:0x08373d,shallow:0x61948e,bedOptics,frozen})
 }
 const legacy=make(undefined),clear=make(recipe),ice=make(recipe,true)
 try{
  assert.equal(scene.children.length,4,'exactly one mesh per surface plus sky')
  assert.deepEqual(legacy.mesh.geometry.attributes.depth.array,clear.mesh.geometry.attributes.depth.array)
  assert.deepEqual(legacy.mesh.geometry.attributes.position.array,clear.mesh.geometry.attributes.position.array)
  for(const surface of [legacy,clear,ice]){
   const m=surface.mesh.material,u=m.uniforms
   assert.equal(m.depthWrite,true);assert.equal(m.depthTest,true)
   assert.equal(u.ripples.value,ripples);assert.equal(u.waterLight,sky.uniforms.waterLight);assert.equal(u.rain,sky.uniforms.rain)
   assert.ok(u.mirrorMap.value?.isTexture)
   assert.equal(surface.mesh.userData.excludeReflection,true)
  }
  assert.equal(legacy.mesh.material.transparent,false);assert.equal(ice.mesh.material.transparent,false);assert.equal(clear.mesh.material.transparent,true)
  assert.equal(legacy.mesh.material.defines.WATER_BED_OPTICS,undefined);assert.equal(ice.mesh.material.defines.WATER_BED_OPTICS,undefined)
  assert.equal(clear.mesh.material.defines.WATER_BED_OPTICS,1)
  assert.equal(clear.mesh.renderOrder,-1);assert.equal(legacy.mesh.renderOrder,90)
  assert.deepEqual(clear.mesh.material.uniforms.waterBedOptics.value.toArray(),[recipe.clarity,recipe.absorption,recipe.rainTurbidity,recipe.caustics])
  assert.equal(clear.mesh.material.uniforms.causticScale.value,recipe.causticScale)
  const shader=clear.mesh.material.fragmentShader
  assert.match(shader,/refract\(dir,normal,1\.\/1\.333\)/)
  assert.match(shader,/c-=.*waterLight\*transmission/)
  assert.equal((shader.match(/textureGrad\(ripples,(?:at|at\.yx)/g)||[]).length,2)
  assert.match(shader,/causticGate\*causticShadow/)
  assert.match(shader,/transmission\*=1\.-clamp\(foam/)
  assert.match(shader,/vec3 waterAirlight=fogTint;/)
  assert.match(shader,/if\(fogSkyEnabled>\.5&&waterMist>0\.\)/)
  assert.match(shader,/vec3 sky=fogSkySample\(\);/)
  assert.match(shader,/waterAirlight=fogSkyTransfer\(fogTint,sky,waterMist\);/)
  assert.match(shader,/texelFetch\(fogSkyMap,ivec2\(0\),0\)/)
  assert.match(shader,/gl_FragColor=vec4\(mix\(c\/max\(\.08,waterAlpha\),waterAirlight,waterMist\),waterAlpha\)/)
  sky.uniforms.rain.value=.82;clear.update(3.37)
  assert.equal(clear.mesh.material.uniforms.clock.value,3.37)
  assert.equal(clear.mesh.material.uniforms.rain.value,.82)
 }finally{legacy.dispose();clear.dispose();ice.dispose();sky.dispose();clouds.dispose();ripples.dispose()}
 assert.equal(scene.children.length,0)
})
