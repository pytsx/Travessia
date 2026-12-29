import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {daylight,atmosphereDome,Display,dispose} from '@travessia/engine/graphics'
import {unlitByPoints} from '../engine/src/lighting.js'
import {defineShadowShade} from '../engine/src/daylight.js'
const profile={version:1,directResidual:.05,hemisphereFloor:.25}
function fixture(material,shadowShade,quality=1){
 const scene=new T.Scene(),sky=atmosphereDome(scene,{clouds:new T.Data3DTexture(),starDir:[-.3,.5,-1]})
 const rig=daylight(scene,{sky:sky.uniforms,quality,shadowShade}),cube=new T.Mesh(new T.BoxGeometry(),material);cube.castShadow=cube.receiveShadow=true;scene.add(cube)
 const cam=new T.PerspectiveCamera(65,16/9,.045,300);cam.position.set(0,2,5);cam.lookAt(0,0,0)
 let target=null;const passes=[]
 const gl={domElement:{width:1280,height:720},shadowMap:{autoUpdate:true},xr:{enabled:false},state:{buffers:{depth:{setMask(){}}}},getRenderTarget:()=>target,setRenderTarget:t=>target=t,clear(){},getClearAlpha(){return 1},getClearColor(){},setClearColor(){},render(scene){passes.push(target?.texture.name??'world')}}
 return {scene,rig,passes,draw(){rig.update(0);Display.prototype.present.call({gl,cam,quality},scene)}}
}
const compile=mat=>{const shader={uniforms:{},vertexShader:'#include <worldpos_vertex>\n#include <fog_vertex>',fragmentShader:'#include <lights_fragment_begin>\n#include <colorspace_fragment>'};mat.onBeforeCompile(shader,{});return shader}
test('bounded optional native shade profile; legacy and no receiver keep exact unoccluded evaluation',()=>{
 assert.deepEqual(defineShadowShade(),{version:1,directResidual:.12,hemisphereFloor:1});assert.deepEqual(defineShadowShade(profile),profile)
 for(const bad of [null,{...profile,directResidual:.2},{...profile,hemisphereFloor:Infinity},{...profile,hemisphereFloor:-.1},{...profile,unknown:1},{...profile,version:2}])assert.throws(()=>defineShadowShade(bad))
 const factor=(floor,visibility)=>floor+(1-floor)*visibility
 assert.equal(factor(.05,1),1);assert.equal(factor(.25,1),1);assert.equal(factor(.05,0),.05);assert.equal(factor(.25,0),.25)
})
for(const [type,quality] of [['fragment',1],['vertex',1],['high',2]])test(`real daylight shader ${type} shares one native visibility, no new pass or scene key`,()=>{
 const material=new T.MeshLambertMaterial();if(type==='vertex')material.userData.vertexDaylight=true
 const a=fixture(material,undefined,quality),b=fixture(material,profile,quality)
 try{
  a.draw();const original=compile(material),key=material.customProgramCacheKey(),holder=original.uniforms.solarShadeFloor
  assert.deepEqual(holder.value.toArray(),[.12,1]);assert.match(original.fragmentShader,/travessiaSolarVisibility=1\./)
  assert.match(original.fragmentShader,/\.12\+\.88\*travessiaSolarVisibility/)
  assert.match(original.fragmentShader,/irradiance \+= getHemisphereLightIrradiance[^;]+solarShadeFloor\.y<1\./)
  assert.equal((original.fragmentShader.match(/travessiaSolarVisibility=sunlight\(sunP\)/g)??[]).length,type==='vertex'?0:1)
  assert.equal((original.fragmentShader.match(/travessiaSolarVisibility=canopy\.a/g)??[]).length,type==='vertex'?1:0)
  assert.match(original.fragmentShader,/getPointLightInfo\( pointLight, geometryPosition, directLight \);/)
  assert.match(original.fragmentShader,/getAmbientLightIrradiance\( ambientLightColor \)/)
  b.draw();const candidate=compile(material)
  assert.equal(material.customProgramCacheKey(),key);assert.equal(candidate.fragmentShader,original.fragmentShader);assert.equal(candidate.vertexShader,original.vertexShader)
  assert.equal(candidate.uniforms.solarShadeFloor,holder);assert.deepEqual(holder.value.toArray(),[.05,.25]);assert.deepEqual(a.passes,b.passes)
  a.draw();assert.deepEqual(holder.value.toArray(),[.12,1]);assert.equal(material.customProgramCacheKey(),key)
 }finally{dispose(a.scene);dispose(b.scene)}
})

// Real upstream point-light-volume material hook already expands the lights
// chunk. The daylight receiver must declare its shared solar visibility
// even when the original #include is no longer present at hook time.
for(const materialType of [T.MeshStandardMaterial,T.MeshLambertMaterial])test(`pre-expanded native ${materialType.name} shader retains solar declaration across material ownership`,()=>{
 const source=new materialType();if(materialType===T.MeshLambertMaterial)source.userData.vertexDaylight=true
 const material=unlitByPoints(source),a=fixture(material,undefined),b=fixture(material,profile)
 try{
  a.draw();const first=compile(material),key=material.customProgramCacheKey(),holder=first.uniforms.solarShadeFloor
  assert.match(first.fragmentShader,/float travessiaSolarVisibility=1\./);assert.equal((first.fragmentShader.match(/float travessiaSolarVisibility=1\./g)??[]).length,1)
  assert.match(first.fragmentShader,/travessiaSolarVisibility=(sunlight\(sunP\)|canopy\.a)/);assert.match(first.fragmentShader,/#if 0/);assert.match(first.fragmentShader,/getHemisphereLightIrradiance[^;]+travessiaSolarVisibility/)
  b.draw();const second=compile(material);assert.equal(second.fragmentShader,first.fragmentShader);assert.equal(second.uniforms.solarShadeFloor,holder);assert.deepEqual(holder.value.toArray(),[.05,.25]);assert.equal(material.customProgramCacheKey(),key)
  a.draw();assert.deepEqual(holder.value.toArray(),[.12,1]);assert.equal(material.customProgramCacheKey(),key)
 }finally{dispose(a.scene);dispose(b.scene);source.dispose()}
})
