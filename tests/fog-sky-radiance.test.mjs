import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {atmosphereDome,dispose} from '@travessia/engine/graphics'
import {sampleFogSkyTransfer,fogSkyUniforms,fogSkyVisibleUniforms,copyFogSkyUniforms,copyFogSkyVisibleUniforms,withFogSkyRadiance,fogSkyRadianceStats,fogSkyCaptureBudget} from '../engine/src/fog-sky-radiance.js'
import {withLayeredFog,configureAtmosphereOptics,enableLayeredAtmosphere} from '../engine/src/layered-fog.js'
import {withAtmosphereVisibility,atmosphereVisibilityProfile} from '../engine/src/atmosphere-visibility.js'
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10)
test('angular transfer has a single physical endpoint at every optical depth and exact transition tint',()=>{
 const local=[.23,.32,.40],sky=[.04,.06,.10],tint=[.12,.08,.02]
 for(let i=0;i<=100;i++){
  const x=i/100
  assert.deepEqual(sampleFogSkyTransfer(local,sky,x),sky)
  assert.deepEqual(sampleFogSkyTransfer(local,sky,x,1,tint),tint)
  sampleFogSkyTransfer(local,sky,x,.5,tint).forEach((v,j)=>near(v,(sky[j]+tint[j])*.5))
 }
 assert.throws(()=>sampleFogSkyTransfer(local,sky,-.1))
})
function fixture({half=true,failHalf=false,failAll=false}={}){
 const scene=new T.Scene();configureAtmosphereOptics(scene,'column-v1');enableLayeredAtmosphere(scene);scene.fog=new T.FogExp2(0x426679,.024)
 const clouds=new T.Data3DTexture(),sky=atmosphereDome(scene,{clouds,pole:0x071321,horizon:0x426679,glow:0xa5dfff,cloudDark:0x061120,cloudLight:0x50879b,starDir:[-.35,.55,-1]})
 const eye=new T.PerspectiveCamera();eye.updateMatrixWorld()
 const old=new T.WebGLRenderTarget(320,180),events=new EventTarget(),calls=[];let current=old
 const ctx={MAX_DRAW_BUFFERS:1,MAX_COLOR_ATTACHMENTS:2,MAX_TEXTURE_SIZE:3,FRAMEBUFFER:4,FRAMEBUFFER_COMPLETE:5,getParameter(k){return k===3?4096:4},checkFramebufferStatus(){return failAll||failHalf&&current?.texture?.type===T.HalfFloatType?0:5}}
 const renderer={domElement:events,extensions:{has:()=>half},xr:{enabled:true},getContext:()=>ctx,getRenderTarget:()=>current,getActiveCubeFace:()=>2,getActiveMipmapLevel:()=>3,getCurrentViewport:v=>v.copy(current.viewport),
  setRenderTarget(t,face,mip){current=t;calls.push(['target',t.texture.name,face,mip])},
  render(capture,camera){assert.equal(capture.children.length,1);assert.equal(renderer.xr.enabled,false);assert.equal(camera,eye);calls.push(['draw',current.texture.name,current])}
 }
 return {scene,clouds,sky,eye,renderer,calls,old,current:()=>current,scope(fn,options={}){return withLayeredFog({distance:85,transmittance:.015,layer:{near:.35,height:12,variation:.11,frequency:.065,far:115,optics:'column-v1'}},.7,{density:.024},{},()=>withFogSkyRadiance(scene,renderer,eye,fn,options))},dispose(){sky.dispose();old.dispose();dispose(scene);clouds.dispose()}}
}
test('angular source is tiny/scoped; same physical origin/source reuse, jitter stable, context invalidates; disposal',()=>{
 const f=fixture(),u=fogSkyUniforms(),v=fogSkyVisibleUniforms()
 const scope=fn=>f.scope(fn)
 try{
  assert.equal(u.fogSkyEnabled.value,0)
  let first
  scope(()=>{
   copyFogSkyUniforms(u,f.scene);copyFogSkyVisibleUniforms(v,f.scene)
   assert.equal(u.fogSkyEnabled.value,1);assert.equal(v.fogSkyVisibleEnabled.value,0)
   assert.notEqual(u.fogSkyMap.value,v.fogSkyVisibleMap.value)
   first=u.fogSkyMap.value;assert.equal(first.image.width,1);assert.equal(first.image.height,1)
  })
  copyFogSkyUniforms(u,f.scene);copyFogSkyVisibleUniforms(v,f.scene);assert.equal(u.fogSkyEnabled.value,0);assert.equal(v.fogSkyVisibleEnabled.value,0)
  assert.equal(f.current(),f.old);assert.equal(f.renderer.xr.enabled,true)
  const draws=()=>f.calls.filter(x=>x[0]==='draw')
  assert.equal(draws().length,1);assert.equal(draws()[0][2].textures.length,1)
  assert.deepEqual(fogSkyRadianceStats(f.scene).roles.main,{size:[1,1],bytes:8,encoded:false})
  scope(()=>{});assert.equal(draws().length,1)
  f.eye.projectionMatrix.elements[8]+=.0001;scope(()=>{});assert.equal(draws().length,1)
  f.sky.uniforms.drift.value+=.000001;scope(()=>{});assert.equal(draws().length,2)
  f.eye.position.x=.001;f.eye.updateMatrixWorld();scope(()=>{});assert.equal(draws().length,3)
  f.renderer.domElement.dispatchEvent(new Event('webglcontextrestored'));scope(()=>{});assert.equal(draws().length,4)
  const target=draws().at(-1)[2];let disposed=0;target.addEventListener('dispose',()=>disposed++)
  f.sky.dispose();assert.equal(disposed,1);assert.equal(fogSkyRadianceStats(f.scene),null)
 }finally{f.dispose()}
})
test('mirror single attachment is scoped independently, physical origin and target restore; no visible source or stale owner',()=>{
 const f=fixture(),u=fogSkyUniforms(),v=fogSkyVisibleUniforms()
 try{
  f.scope(()=>{
   copyFogSkyUniforms(u,f.scene);const main=u.fogSkyMap.value
   f.scope(()=>{copyFogSkyUniforms(u,f.scene);assert.equal(u.fogSkyEnabled.value,0)})
   copyFogSkyUniforms(u,f.scene);assert.equal(u.fogSkyMap.value,main)
   f.scope(()=>{
    copyFogSkyUniforms(u,f.scene);copyFogSkyVisibleUniforms(v,f.scene)
    assert.notEqual(u.fogSkyMap.value,main);assert.equal(v.fogSkyVisibleEnabled.value,0)
   },{role:'mirror',origin:new T.Vector3(2,3,4)})
   copyFogSkyUniforms(u,f.scene);copyFogSkyVisibleUniforms(v,f.scene)
   assert.equal(u.fogSkyMap.value,main);assert.equal(v.fogSkyVisibleEnabled.value,0)
  })
  const draws=f.calls.filter(x=>x[0]==='draw')
  assert.equal(draws[0][2].textures.length,1);assert.equal(draws[1][2].textures.length,1)
  assert.equal(f.current(),f.old)
  assert.equal(fogSkyRadianceStats(f.scene).roles.mirror.bytes,8)
  copyFogSkyUniforms(u,new T.Scene());assert.equal(u.fogSkyEnabled.value,0)
  const p=atmosphereVisibilityProfile({distance:5,color:0x341922,horizon:1})
  withAtmosphereVisibility(f.scene,p,1,()=>f.scope(()=>{copyFogSkyUniforms(u,f.scene);assert.equal(u.fogSkyMist.value,1);assert.equal(u.fogSkyTint.value.getHex(),0x341922)}))
 }finally{f.dispose()}
})
test('half format incomplete falls back to companded RGBA8; no source on no fog/oversize/incomplete; no feedback',()=>{
 for(const options of [{half:false},{half:true,failHalf:true},{half:true,failAll:true}]){
  const f=fixture(options),u=fogSkyUniforms(),v=fogSkyVisibleUniforms()
  try{
   f.scope(()=>{copyFogSkyUniforms(u,f.scene);copyFogSkyVisibleUniforms(v,f.scene);assert.equal(u.fogSkyEnabled.value,options.failAll?0:1);if(!options.failAll)assert.equal(u.fogSkyEncoded.value,1)})
   if(!options.failAll)assert.equal(fogSkyRadianceStats(f.scene).roles.main.bytes,4)
   f.scene.fog=null
   f.scope(()=>{copyFogSkyUniforms(u,f.scene);assert.equal(u.fogSkyEnabled.value,0)})
   assert.equal(f.current(),f.old)
  }finally{f.dispose()}
 }
 assert.equal(fogSkyCaptureBudget(960,640,true),8)
 assert.equal(fogSkyCaptureBudget(960,640,false,'mirror'),4)
})
test('native angular fog has one fragment fetch, no cloud code or vertex sampling; additive remains separate',async()=>{
 const {bindLayeredAtmosphere}=await import('../engine/src/layered-fog.js'),f=fixture()
 try{
  for(const additive of [false,true]){
   const m=new T.MeshStandardMaterial({blending:additive?T.AdditiveBlending:T.NormalBlending});bindLayeredAtmosphere(f.scene,m)
   const s={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};m.onBeforeCompile(s,{})
   assert.equal(s.fragmentShader.includes('uniform sampler2D fogSkyMap'),!additive)
   assert.doesNotMatch(s.vertexShader,/fogSkyMap/)
   assert.doesNotMatch(s.fragmentShader,/heavensDiffuse|CumulusGroup|fogExact_clouds/)
   assert.equal(s.fragmentShader.includes('texelFetch(fogSkyMap,ivec2(0),0)'),!additive)
   m.dispose()
  }
 }finally{f.dispose()}
})
