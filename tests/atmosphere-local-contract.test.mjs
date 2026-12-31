import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {gameSpec} from '../games/divina-comedia/game.js'
import {riverLoopFog} from '../games/divina-comedia/src/river-loop.js'
import {atmosphereVisibilityProfile,withAtmosphereVisibility} from '../engine/src/atmosphere-visibility.js'
import {configureSceneAtmosphere,renderSceneAtmosphere,setSceneAtmosphereEnvelope,updateSceneAtmosphere} from '../engine/src/atmosphere-runtime.js'
import {legacyFogOpacity,layerFogUniforms,layerFogGLSL,bindLayeredAtmosphere,usesAngularAirlight,syncAngularAtmosphereVariant} from '../engine/src/layered-fog.js'
import {hasFogSkyRadiance,withFogSkyRadiance,copyFogSkyUniforms,fogSkyUniforms} from '../engine/src/fog-sky-radiance.js'
import {atmosphereDome} from '../engine/src/sky.js'
const rank=atmosphereVisibilityProfile(gameSpec.visuals.atmosphereProfiles.rank),bridge=atmosphereVisibilityProfile(gameSpec.visuals.atmosphereProfiles.bridge)
const profiles=[rank,bridge,riverLoopFog],close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} != ${b}`)
test('actual authored rank/bridge/river envelopes preserve geometric far at any elevation; spatial drift and world rebase retained',()=>{
 for(const profile of profiles){
  assert.equal(profile.layer.optics,undefined)
  const {far,near}=profile.layer
  for(const ray of [[far,0,0],[0,far,0],[0,-far,0],[far,far,far],[0,far*2,-1]]){
   const args={world:ray,eye:[0,0,0],nativeDepth:Math.hypot(...ray)}
   assert.equal(legacyFogOpacity(profile,1,{density:.024},args),1,`far cut ${far}, ${ray}`)
  }
  const args={world:[near+.01,0,-.01],eye:[0,0,0],nativeDepth:near+.015}
  assert(legacyFogOpacity(profile,1,{density:.024},args)<1)
  const mid={world:[0,1,-far*.5],eye:[.1,0,.2],nativeDepth:far*.5,time:0,heightOrigin:0,worldOffset:[0,0,0]}
  const a=legacyFogOpacity(profile,.8,{density:.024},mid)
  assert.notEqual(a,legacyFogOpacity(profile,.8,{density:.024},{...mid,time:8.2}))
  const shift=[13,4,-17],rebase={...mid,world:mid.world.map((n,i)=>n-shift[i]),eye:mid.eye.map((n,i)=>n-shift[i]),heightOrigin:mid.heightOrigin-shift[1],worldOffset:shift}
  close(a,legacyFogOpacity(profile,.8,{density:.024},rebase))
 }
 assert.match(layerFogGLSL,/if\(distanceToEye>=layerFogBase.y\)return mix\(normal,1\.,layerFogShape.x\)/)
 assert.match(layerFogGLSL,/vec3 q=\(midpoint\+layerFogOffset\)\*layerFogField.z/)
 assert.match(layerFogGLSL,/layerFogField.w\*\.21/)
})
const scoped=()=>({optics:layerFogUniforms.layerFogOptics.value.toArray(),shape:layerFogUniforms.layerFogShape.value.toArray(),field:layerFogUniforms.layerFogField.value.toArray(),base:layerFogUniforms.layerFogBase.value.toArray(),offset:layerFogUniforms.layerFogOffset.value.toArray()})
test('global column explicitly opt-in; direct rank/river and blended bridge are legacy at full, angular source shared, mode continuous and restored',()=>{
 const scene=new T.Scene(),initial=scoped()
 configureSceneAtmosphere(scene,{color:0x223e49,density:.024,layer:{height:36,dryHeight:12,optics:'column-v1',variation:.11,frequency:.065,strength:.7,clear:.35}})
 assert(usesAngularAirlight(scene));updateSceneAtmosphere(scene,{fogAmount:.48,heightOrigin:-1,time:5,worldOffset:[12,0,6]})
 const normal=renderSceneAtmosphere(scene,scoped);assert.deepEqual(normal.optics,[1,1]);assert.deepEqual(scoped(),initial)
 for(const profile of [rank,riverLoopFog]){
  const got=withAtmosphereVisibility(scene,profile,1,scoped,{heightOrigin:-1.3,time:7,worldOffset:[22,0,-9]})
  assert.deepEqual(got.optics,[0,1]);assert.equal(got.shape[0],1);assert.equal(got.base[1],profile.layer.far);assert.equal(got.field[1],profile.layer.variation);assert.equal(got.field[2],profile.layer.frequency);assert.equal(got.field[3],7);assert.deepEqual(got.offset,[22,0,-9]);assert.deepEqual(scoped(),initial)
 }
 for(const amount of [0,.001,.1,.5,.99,1,.5,0]){
  setSceneAtmosphereEnvelope(scene,bridge,amount)
  const got=renderSceneAtmosphere(scene,scoped)
  close(got.optics[0],1-amount);assert.equal(got.optics[1],1)
  if(amount===1){assert.equal(got.shape[0],1);assert.equal(got.base[1],bridge.layer.far);assert.equal(got.field[1],bridge.layer.variation)}
 }
 assert.deepEqual(scoped(),initial)
 assert.throws(()=>atmosphereVisibilityProfile({...gameSpec.visuals.atmosphereProfiles.rank,layer:{...rank.layer,optics:'castle-special'}}))
 const legacy=new T.Scene();configureSceneAtmosphere(legacy,{color:0x223e49,density:.024,layer:{height:36}})
 assert(!usesAngularAirlight(legacy));const ordinary=renderSceneAtmosphere(legacy,scoped);assert.deepEqual(ordinary.optics,[0,0])
 const mat=new T.MeshStandardMaterial();bindLayeredAtmosphere(legacy,mat);const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};mat.onBeforeCompile(shader,{})
 assert.doesNotMatch(shader.fragmentShader,/uniform sampler2D fogSkyMap/)
 const hook=mat.onBeforeCompile,oldKey=mat.customProgramCacheKey()
 bindLayeredAtmosphere(scene,mat)
 assert.equal(mat.onBeforeCompile,hook);assert.notEqual(mat.customProgramCacheKey(),oldKey)
 const upgraded={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};mat.onBeforeCompile(upgraded,{})
 assert.match(upgraded.fragmentShader,/uniform sampler2D fogSkyMap/);assert.equal((upgraded.fragmentShader.match(/uniform sampler2D fogSkyMap/g)??[]).length,1)
 // Actual per-draw scene is authoritative even if material owner changes
 // without a new bind call, including a scene without a layered profile.
 const bare=new T.Scene(),renderer={getRenderTarget:()=>null,outputColorSpace:T.SRGBColorSpace}
 mat.onBeforeRender(renderer,bare)
 assert.equal(mat.customProgramCacheKey(),oldKey);assert.equal(mat.onBeforeCompile,hook)
 const downgraded={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};mat.onBeforeCompile(downgraded,{})
 assert.doesNotMatch(downgraded.fragmentShader,/uniform sampler2D fogSkyMap/)
 bindLayeredAtmosphere(scene,mat);assert.notEqual(mat.customProgramCacheKey(),oldKey)
 bindLayeredAtmosphere(legacy,mat);assert.equal(mat.customProgramCacheKey(),oldKey)
 mat.dispose()
})
test('unavailable angular target falls back to original legacy optical envelope and restores exact outer scope',()=>{
 const scene=new T.Scene(),clouds=new T.Data3DTexture(),dome=atmosphereDome(scene,{clouds,pole:0x123456,horizon:0x445566,glow:0xffffff,cloudDark:0x112233,cloudLight:0x667788,starDir:[0,1,-1]})
 configureSceneAtmosphere(scene,{color:0x445566,density:.024,layer:{height:36,dryHeight:12,optics:'column-v1'}})
 const eye=new T.PerspectiveCamera(),rt=new T.WebGLRenderTarget(64,64),events=new EventTarget();let current=rt,draws=0
 const ctx={MAX_DRAW_BUFFERS:1,MAX_COLOR_ATTACHMENTS:2,MAX_TEXTURE_SIZE:3,FRAMEBUFFER:4,FRAMEBUFFER_COMPLETE:5,getParameter:k=>k===3?4096:4,checkFramebufferStatus:()=>0}
 const renderer={domElement:events,extensions:{has:()=>true},xr:{enabled:true},getContext:()=>ctx,getRenderTarget:()=>current,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,getCurrentViewport:v=>v.copy(current.viewport),setRenderTarget:t=>current=t,render:()=>draws++}
 const u=fogSkyUniforms()
 try{
  assert(hasFogSkyRadiance(scene))
  renderSceneAtmosphere(scene,()=>{
   assert.deepEqual(scoped().optics,[1,1])
   withFogSkyRadiance(scene,renderer,eye,()=>{assert.deepEqual(scoped().optics,[0,0]);copyFogSkyUniforms(u,scene);assert.equal(u.fogSkyEnabled.value,0)})
   assert.deepEqual(scoped().optics,[1,1]);assert.equal(current,rt)
  })
  assert.equal(draws,0)
 }finally{dome.dispose();clouds.dispose();rt.dispose()}
})

import {waterSurface} from '../engine/src/water.js'
import {waveTexture} from '../engine/src/ripples.js'
import {waves} from '../engine/src/waves.js'
test('custom sky and water only link angular sampler in explicit scene variant; no other define changes',()=>{
 const scene=new T.Scene(),clouds=new T.Data3DTexture(),ripples=waveTexture()
 const dome=atmosphereDome(scene,{clouds,pole:0x123456,horizon:0x445566,glow:0xffffff,cloudDark:0x112233,cloudLight:0x667788,starDir:[0,1,-1]})
 const sky=scene.children[0].material,geom=new T.PlaneGeometry(2,2).rotateX(-Math.PI/2);geom.setAttribute('depth',new T.BufferAttribute(new Float32Array(4).fill(1),1))
 const surface=waterSurface(scene,{geometry:geom,sky:dome.uniforms,ripples,field:waves([[1,0,2,.1]])}),water=surface.mesh.material
 try{
  for(const m of [sky,water]){
   assert.equal(m.defines.ANGULAR_ATMOSPHERE,undefined)
   assert.match(m.fragmentShader,/#ifdef ANGULAR_ATMOSPHERE[\s\S]*?uniform sampler2D fogSkyMap/)
  }
  const prior={...water.defines}
  configureSceneAtmosphere(scene,{color:0x445566,density:.024,layer:{height:36,dryHeight:12,optics:'column-v1'}})
  for(const m of [sky,water]){assert(syncAngularAtmosphereVariant(m,scene));assert.equal(m.defines.ANGULAR_ATMOSPHERE,1);assert(!syncAngularAtmosphereVariant(m,scene))}
  assert.deepEqual({...water.defines,ANGULAR_ATMOSPHERE:undefined},{...prior,ANGULAR_ATMOSPHERE:undefined})
  const legacy=new T.Scene()
  for(const m of [sky,water]){assert(syncAngularAtmosphereVariant(m,legacy));assert.equal(m.defines.ANGULAR_ATMOSPHERE,undefined)}
 }finally{surface.dispose();dome.dispose();clouds.dispose();ripples.dispose()}
})

test('missing or retired dome uses legacy fallback for opted scene and restores exact outer scope',()=>{
 const scene=new T.Scene(),eye=new T.PerspectiveCamera(),prior=scoped()
 configureSceneAtmosphere(scene,{color:0x334455,density:.024,layer:{height:36,dryHeight:12,optics:'column-v1'}})
 const check=()=>renderSceneAtmosphere(scene,()=>{
  assert.deepEqual(scoped().optics,[1,1])
  withFogSkyRadiance(scene,{},eye,()=>assert.deepEqual(scoped().optics,[0,0]))
  assert.deepEqual(scoped().optics,[1,1])
  assert.throws(()=>withFogSkyRadiance(scene,{},eye,()=>{throw Error('native render failure')}))
  assert.deepEqual(scoped().optics,[1,1])
 })
 assert(!hasFogSkyRadiance(scene));check()
 const clouds=new T.Data3DTexture(),dome=atmosphereDome(scene,{clouds,pole:0x123456,horizon:0x445566,glow:0xffffff,cloudDark:0x112233,cloudLight:0x667788,starDir:[0,1,-1]});assert(hasFogSkyRadiance(scene));dome.dispose();clouds.dispose()
 assert(!hasFogSkyRadiance(scene));check();assert.deepEqual(scoped(),prior)
})
