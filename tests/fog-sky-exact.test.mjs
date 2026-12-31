import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {atmosphere,atmosphereDome} from '../engine/src/sky.js'
import {fogSkyExactWeight} from '../engine/src/fog-sky-radiance.js'
import {bindLayeredAtmosphere,configureAtmosphereOptics} from '../engine/src/layered-fog.js'
import {proceduralTerrainMaterial} from '../engine/src/terrain-procedural.js'
import {surfacePool,surfaceBytes} from '../engine/src/pbr-surfaces.js'
const shader=()=>({uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader})
const dome=scene=>{configureAtmosphereOptics(scene,'column-v1');return atmosphereDome(scene,{clouds:new T.Data3DTexture(),pole:0x213032,horizon:0x445566,glow:0xe9d4a3,cloudDark:0x131e2c,cloudLight:0x335463,starDir:[0,.6,-1]})}
test('visible and diffuse presentation share single cloud formation code',()=>{
 assert.match(atmosphere,/vec3 heavensRadiance\(vec3 d,vec3 origin,bool direct\)/)
 assert.match(atmosphere,/spatialHeavens\(d,origin,direct\)/)
 assert.match(atmosphere,/sky=mix\(sky,lowLight/)
 assert.equal((atmosphere.match(/CloudLayer low=spatialLayer\(/g)??[]).length,1)
 assert.equal((atmosphere.match(/float lowBody=mistNoise\(/g)??[]).length,1)
 const scene=new T.Scene();scene.fog=new T.FogExp2(0x445566,.024);const sky=dome(scene)
 const material=scene.children.find(o=>o.material?.userData.sky).material
 assert.match(material.fragmentShader,/visible=mix\(visible,fogSkySample\(\),infiniteFogFactor\(cameraPosition,d\)\)/)
 assert.match(material.fragmentShader,/visible=heavens\(d,cameraPosition\)/)
 assert.equal(fogSkyExactWeight(0),0);assert.equal(fogSkyExactWeight(1),1)
 sky.dispose();sky.uniforms.clouds.value.dispose()
})
test('borrowed mineral deposit derives private packed views before screen fog binding, no leased data mutation',()=>{
 const p=surfacePool({budgetBytes:surfaceBytes(0)*4}),opts={recipe:{seed:81},quality:0,depositMaterial:'river-sand',regionalWetness:{bounds:{minX:-20,maxX:20,minZ:-20,maxZ:20}}},borrow=proceduralTerrainMaterial({...opts,pool:p}),owned=proceduralTerrainMaterial(opts),scene=new T.Scene()
 scene.fog=new T.FogExp2(0x334455,.024);const sky=dome(scene)
 try{
  const raw=borrow.maps.map(t=>new Uint8Array(t.image.data)),before=borrow.bytes,stats={...p.stats}
  const old=shader();borrow.material.onBeforeCompile(old);assert.match(old.fragmentShader,/textureGrad\(terrainDepositRoughness,/)
  bindLayeredAtmosphere(scene,borrow.material);bindLayeredAtmosphere(scene,owned.material)
  const a=shader(),b=shader();borrow.material.onBeforeCompile(a,{capabilities:{maxTextures:16}});owned.material.onBeforeCompile(b,{capabilities:{maxTextures:16}})
  const packed=[borrow.material.normalMap,a.uniforms.terrainTrailNormal.value,a.uniforms.terrainRockNormal.value,a.uniforms.terrainDepositNormal.value]
  for(let i=0;i<4;i++){assert.notEqual(packed[i].source,borrow.maps[i*3+1].source);assert.deepEqual(packed[i].image.data,owned.maps[i*3+1].image.data)}
  borrow.maps.forEach((t,i)=>assert.deepEqual(t.image.data,raw[i]));assert.deepEqual(p.stats,stats);assert.ok(borrow.bytes>before)
  assert.doesNotMatch(a.fragmentShader,/texture(?:Grad|2D)\((?:roughnessMap|terrain\w+Roughness),/)
  assert.match(a.fragmentShader,/texelFetch\(fogSkyMap,ivec2\(0\),0\)/)
  assert.doesNotMatch(a.fragmentShader,/fogExact_clouds|heavensDiffuse/)
  assert.equal(a.uniforms.terrainDepositColor.value,borrow.maps[9])
  let released=0,original=0;for(const t of packed)t.addEventListener('dispose',()=>released++);for(const t of borrow.maps.slice(0,12))t.addEventListener('dispose',()=>original++)
  const additional=proceduralTerrainMaterial({...opts,pool:p})
  try{borrow.release();borrow.release();assert.equal(released,4);assert.equal(original,0)}finally{additional.release()}
 }finally{borrow.release();owned.release();p.dispose();sky.dispose();sky.uniforms.clouds.value.dispose()}
})

import {fogPathHeightMean,layerFogGLSL} from '../engine/src/layered-fog.js'
test('authored vertical fog column uses analytic finite distance, preserving homogeneous lower ground path',()=>{
 const h=36
 assert.equal(fogPathHeightMean(-2,-8,h),1);assert.equal(fogPathHeightMean(0,0,h),1)
 assert.ok(Math.abs(fogPathHeightMean(1.7,1.7,h)-Math.exp(-1.7/h))<1e-12)
 assert.ok(Math.abs(fogPathHeightMean(0,h,h)-(1-Math.exp(-1)))<1e-12)
 assert.ok(Math.abs(fogPathHeightMean(-h,h,h)-(2-Math.exp(-1))/2)<1e-12)
 assert.equal(fogPathHeightMean(0,h,h),fogPathHeightMean(h,0,h))
 assert(fogPathHeightMean(1.7,48,h)<fogPathHeightMean(1.7,12,h))
 assert.match(layerFogGLSL,/opticalDistance=length\(ray\)\*fogPathHeightMean/)
 assert.throws(()=>fogPathHeightMean(0,0,0))
 assert.match(atmosphere,/spatialHeavens\(d,origin,direct\)/)
 assert.match(atmosphere,/heavensDiffuse\(vec3 d,vec3 origin\)\{return heavensRadiance\(d,origin,false\);\}/)
 assert.doesNotMatch(atmosphere,/MeanCloudAirlight|SKY_RADIANCE_PAIR/)
 assert.match(atmosphere,/if\(!direct\)stars=0\.;/)
})

import {configureSceneAtmosphere} from '../engine/src/atmosphere-runtime.js'
import {ownSceneLease,dispose} from '../engine/src/meshes.js'
test('structured borrowed mineral late derived visibility maps are disposed exactly once by dynamic scene lease',()=>{
 const p=surfacePool({budgetBytes:surfaceBytes(0)*4}),scene=new T.Scene()
 const recipe={seed:81,layers:{soil:{morphology:{version:2,substrate:'soil'}},trail:{morphology:{version:2,substrate:'soil'}},rock:{morphology:{version:2,substrate:'stone'}}}}
 const surface=proceduralTerrainMaterial({recipe,pool:p,quality:0,depositMaterial:'river-sand',regionalWetness:{bounds:{minX:-20,maxX:20,minZ:-20,maxZ:20}}})
 const original=[...surface.maps],counts=new Map(original.map(t=>[t,0]))
 for(const t of original)t.addEventListener('dispose',()=>counts.set(t,counts.get(t)+1))
 const mesh=new T.Mesh(new T.BufferGeometry(),surface.material);scene.add(mesh)
 // The real Divina registration happens before angular shader binding.
 ownSceneLease(scene,()=>surface.ownedResources,surface.release)
 const initial=surface.ownedResources.length
 configureSceneAtmosphere(scene,{color:0x445566,density:.024,layer:{height:36,dryHeight:12,optics:'column-v1'}})
 bindLayeredAtmosphere(scene,surface.material)
 const derived=surface.ownedResources.slice(initial)
 assert.equal(derived.length,7);assert.notEqual(surface.material.map,original[0])
 for(const t of derived){counts.set(t,0);t.addEventListener('dispose',()=>counts.set(t,counts.get(t)+1))}
 // Another legitimate borrower protects the shared pool maps even when
 // cache eviction is permitted. Its identity must remain the original.
 const keeper=proceduralTerrainMaterial({recipe,pool:p,quality:0,depositMaterial:'river-sand'})
 for(let i=0;i<12;i++)assert.equal(keeper.maps[i],original[i])
 // Both private color and normal maps, including the live mat.map,
 // belong exclusively to the lease; generic scene dispose skips all.
 dispose(scene)
 for(const t of derived)assert.equal(counts.get(t),1,'private derived texture disposed exactly once')
 for(const t of original.slice(0,12))assert.equal(counts.get(t),0,'borrowed pool texture remains resident')
 for(const t of original.slice(12))assert.equal(counts.get(t),1,'private regional texture released once')
 surface.release();for(const t of derived)assert.equal(counts.get(t),1)
 keeper.release();p.dispose()
})
