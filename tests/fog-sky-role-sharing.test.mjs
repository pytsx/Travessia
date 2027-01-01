import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {atmosphereDome,waterSurface,dispose} from '@travessia/engine/graphics'
import {renderWorld} from '../engine/src/reflection.js'
import {configureAtmosphereOptics,enableLayeredAtmosphere,withLayeredFog} from '../engine/src/layered-fog.js'
import {copyFogSkyUniforms,fogSkyUniforms,fogSkyRadianceStats,withFogSkyRadiance} from '../engine/src/fog-sky-radiance.js'

function fixture({half=true,spatial=false}={}){
 const scene=new T.Scene();configureAtmosphereOptics(scene,'column-v1');enableLayeredAtmosphere(scene);scene.fog=new T.FogExp2(0x426679,.024)
 const clouds=new T.Data3DTexture()
 const sky=atmosphereDome(scene,{clouds,pole:0x071321,horizon:0x426679,glow:0xa5dfff,cloudDark:0x061120,cloudLight:0x50879b,starDir:[-.35,.55,-1],...(spatial?{spatialWeather:{version:1,layers:[{height:70,speed:1},{height:116,speed:.55}],edgeCells:2,cumulus:true,composition:true},cloudDetail:3}:{})})
 const field={size:32,skyImage:new Uint8Array(32*32*4).fill(128),revision:0,min:-64,cell:4,originX:0,originZ:0,skyNoiseOffset:.13,blend:1,advection:[.04,.08],fieldTime:0}
 function spatialStep(i){if(!spatial)return;field.revision=i;field.skyImage[4]=128+i;field.fieldTime=i;sky.updateSpatialWeather({field,from:[.9,.4,.7,1],to:[.7,.4,.2,1],mix:.2})}
 const eye=new T.PerspectiveCamera(60,16/9,.1,500);eye.position.set(0,4,4);eye.lookAt(0,0,-4);eye.updateMatrixWorld()
 const geometry=new T.PlaneGeometry(10,10);geometry.rotateX(-Math.PI/2).translate(0,0,-5)
 geometry.setAttribute('depth',new T.Float32BufferAttribute([1,1,1,1],1))
 const ripples=new T.Texture(),water=waterSurface(scene,{geometry,plane:new T.Plane(new T.Vector3(0,1,0),0),sky:sky.uniforms,ripples})
 const old=new T.WebGLRenderTarget(640,360),events=new EventTarget(),draws=[],captures=[],captured=new Map(),u=fogSkyUniforms()
 events.width=1280;events.height=720
 const ctx={MAX_DRAW_BUFFERS:1,MAX_COLOR_ATTACHMENTS:2,MAX_TEXTURE_SIZE:3,FRAMEBUFFER:4,FRAMEBUFFER_COMPLETE:5,getParameter:k=>k===3?4096:4,checkFramebufferStatus:()=>failHalf&&current.texture.type===T.HalfFloatType?0:5}
 let current=old,alpha=.71,clearColor=new T.Color(0x426679),failHalf=false,captureHook=null
 const renderer={
  domElement:events,extensions:{has:()=>half},xr:{enabled:true},shadowMap:{autoUpdate:true},getContext:()=>ctx,
  getRenderTarget:()=>current,getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,getCurrentViewport:v=>v.copy(current.viewport),
  getClearColor:c=>c.copy(clearColor),getClearAlpha:()=>alpha,setClearColor(c,a){clearColor.set(c);alpha=a},
  setRenderTarget:t=>{current=t},clear(){},state:{buffers:{depth:{setMask(){}}}},
  render(s,c){
   if(s===scene){
    copyFogSkyUniforms(u,scene)
    draws.push({role:c===eye?'main':'mirror',texture:u.fogSkyMap.value,sample:captured.get(u.fogSkyMap.value),enabled:u.fogSkyEnabled.value})
    return
   }
   assert.equal(s.children.length,1);assert.equal(this.xr.enabled,false)
   const m=s.children[0].material
   assert.equal(current.width,1);assert.equal(current.height,1);assert.equal(current.textures.length,1)
   assert.match(m.fragmentShader,/total\+=heavensDiffuse\(d,fogCaptureOrigin\)/)
   // Actual Three layer predicate: a zero layer mask would emit no fragments.
   if(!s.children[0].layers.test(c.layers))return
   const encode=v=>{
    if(v?.isTexture)return [v.uuid,v.version,v.source?.version]
    if(v?.isColor||v?.isVector2||v?.isVector3||v?.isVector4||v?.isMatrix4)return v.toArray()
    if(Array.isArray(v))return v.map(encode)
    return v
   }
   // The actual 1-texel fragment/clip-space triangle have no camera
   // dependency; the explicit physical origin is the sole spatial input.
   assert.doesNotMatch(m.fragmentShader,/\b(cameraPosition|viewMatrix|projectionMatrix|gl_FragCoord)\b/)
   assert.equal(m.vertexShader,'void main(){gl_Position=vec4(position.xy,0.,1.);}')
   const inputs=Object.fromEntries(Object.entries(m.uniforms).filter(([k])=>!k.startsWith('fogSky')&&!k.startsWith('layerFog')&&
    !['transitionMist','transitionTint','rain','swell','waterLight','fogProofDiffuseOnly'].includes(k)).map(([k,v])=>[k,encode(v.value)]))
   const sample={origin:m.uniforms.fogCaptureOrigin.value.toArray(),drift:m.uniforms.drift.value,glow:m.uniforms.glow.value.toArray(),
    cloudVersion:m.uniforms.clouds.value.version,fragment:m.fragmentShader,defines:{...m.defines},inputs,format:current.texture.type}
   captured.set(current.texture,sample);captures.push({target:current,sample});captureHook?.()
  }
 }
 const layered=fn=>withLayeredFog({distance:85,transmittance:.015,layer:{near:.35,height:12,variation:.11,frequency:.065,far:115,optics:'column-v1'}},.7,{density:.024},{},fn)
 function read(){copyFogSkyUniforms(u,scene);return {texture:u.fogSkyMap.value,enabled:u.fogSkyEnabled.value,sample:captured.get(u.fogSkyMap.value)}}
 function scope(role,origin,fn){return layered(()=>withFogSkyRadiance(scene,renderer,eye,fn,{role,origin}))}
 function frame(){return layered(()=>renderWorld(scene,renderer,eye,2))}
 function close(){water.dispose();sky.dispose();old.dispose();dispose(scene);clouds.dispose();ripples.dispose()}
 return {scene,eye,sky,water,renderer,read,scope,frame,close,draws,captures,captured,old,current:()=>current,failHalf:x=>{failHalf=x},hook:fn=>{captureHook=fn},spatialStep}
}

for(const half of [true,false])for(const spatial of [false,true])test('reflection and main share one exact 32-direction capture per frame; half='+half+' spatial='+spatial,()=>{
 const f=fixture({half,spatial})
 try{
  for(let i=0;i<12;i++){
   f.sky.uniforms.drift.value=i*.01;f.spatialStep(i)
   f.eye.position.x=i*.03
   f.frame()
   const [mirror,main]=f.draws.slice(-2)
   assert.equal(mirror.role,'mirror');assert.equal(main.role,'main')
   assert.equal(mirror.enabled,1);assert.equal(main.enabled,1)
   assert.deepEqual(mirror.sample,main.sample,'same shader and physical input')
   if(spatial){assert.equal(main.sample.defines.SPATIAL_SKY,1);assert.equal(main.sample.defines.SPATIAL_SKY_CUMULUS,1);assert.equal(main.sample.inputs.spatialSkyEnabled,1);assert.equal(main.sample.inputs.spatialSkyTime,i)}
   assert.equal(mirror.texture,main.texture,'sequential roles must consume the same completed attachment')
   assert.equal(f.current(),f.old)
  }
  assert.equal(f.captures.length,12)
  assert.equal(f.draws.length,24)
  assert.equal(f.water.mesh.userData.captures,12)
 }finally{f.close()}
})
test('different origins and changed uniform/texture/defines get a new exact source; no stale reuse',()=>{
 const f=fixture(),a=new T.Vector3(0,4,4),b=new T.Vector3(4,4,4)
 try{
  let first,other
  f.scope('main',a,()=>first=f.read())
  f.scope('mirror',b,()=>other=f.read())
  assert.notEqual(first.texture,other.texture);assert.notDeepEqual(first.sample.origin,other.sample.origin)
  f.scope('main',a,()=>assert.deepEqual(f.read(),first));assert.equal(f.captures.length,2)
  f.sky.uniforms.drift.value+=.1;f.scope('mirror',a,()=>assert.equal(f.read().sample.drift,.1));assert.equal(f.captures.length,3)
  f.scope('main',a,()=>assert.equal(f.read().sample.drift,.1));assert.equal(f.captures.length,3)
  f.sky.uniforms.clouds.value.needsUpdate=true;f.scope('mirror',a,()=>assert.equal(f.read().sample.cloudVersion,1));assert.equal(f.captures.length,4)
  const mat=f.scene.children.find(o=>o.material?.userData.sky).material;mat.defines.NEW_SOURCE=1
  f.scope('main',a,()=>assert.equal(f.read().sample.defines.NEW_SOURCE,1));assert.equal(f.captures.length,5)
 }finally{f.close()}
})
test('deeply nested repeated role cannot overwrite an ancestor attachment; independent nested mirror still works',()=>{
 const f=fixture(),a=new T.Vector3(0,4,4),b=new T.Vector3(4,4,4),c=new T.Vector3(8,4,4)
 try{
  f.scope('main',a,()=>{
   const first=f.read();assert.equal(first.enabled,1)
   f.scope('mirror',b,()=>{
    const second=f.read();assert.notEqual(second.texture,first.texture)
    f.scope('main',c,()=>assert.equal(f.read().enabled,0,'ancestor main role already active'))
    assert.deepEqual(f.read(),second)
   })
   assert.deepEqual(f.read(),first)
   assert.deepEqual(f.captured.get(first.texture),first.sample)
  })
  assert.equal(f.captures.length,2);assert.equal(f.read().enabled,0)
 }finally{f.close()}
})
test('a nested fallback does not release the ancestor, and exceptions release only the owning role',()=>{
 const f=fixture(),a=new T.Vector3(0,4,4),b=new T.Vector3(4,4,4)
 try{
  f.scope('main',a,()=>{
   const first=f.read()
   assert.throws(()=>f.scope('main',b,()=>{
    assert.equal(f.read().enabled,0)
    f.scope('main',b,()=>assert.equal(f.read().enabled,0,'fallback must not allow reentry'))
    throw Error('nested failure')
   }),/nested failure/)
   assert.deepEqual(f.read(),first)
  })
  f.scope('main',b,()=>assert.equal(f.read().enabled,1))
  assert.equal(f.captures.length,2)
 }finally{f.close()}
})
test('context restore disposes each actual source once, never resurrects an active ancestor, and recaptures',()=>{
 const f=fixture(),a=new T.Vector3(0,4,4),b=new T.Vector3(4,4,4)
 try{
  f.scope('main',a,()=>{
   const first=f.read()
   f.scope('mirror',b,()=>{
    const second=f.read(),count=new Map(f.captures.map(v=>[v.target,0]))
    for(const target of count.keys())target.addEventListener('dispose',()=>count.set(target,count.get(target)+1))
    assert.notEqual(first.texture,second.texture)
    f.renderer.domElement.dispatchEvent(new Event('webglcontextrestored'))
    assert.deepEqual([...count.values()],[1,1]);assert.equal(f.read().enabled,0)
   })
   assert.equal(f.read().enabled,0,'no active ancestor may point to disposed target')
  })
  f.scope('main',a,()=>assert.equal(f.read().enabled,1))
  assert.equal(fogSkyRadianceStats(f.scene).updates,3)
 }finally{f.close()}
})
test('zero-layer eye cannot mark an empty angular capture as a valid source',()=>{
 const f=fixture(),a=new T.Vector3(0,4,4)
 try{
  f.eye.layers.disableAll();f.scope('main',a,()=>assert.equal(f.read().enabled,0))
  assert.equal(f.captures.length,0)
  f.eye.layers.enable(2);f.scope('main',a,()=>assert.equal(f.read().enabled,1))
  assert.equal(f.captures.length,1)
 }finally{f.close()}
})

test('sequential reuse keeps nested storage independent and does not downgrade half-float format',()=>{
 const f=fixture(),a=new T.Vector3(0,4,4),b=new T.Vector3(4,4,4)
 try{
  f.failHalf(true);f.scope('mirror',a,()=>assert.equal(f.read().sample.format,T.UnsignedByteType))
  f.failHalf(false);f.scope('main',a,()=>{
   const first=f.read();assert.equal(first.sample.format,T.HalfFloatType)
   f.scope('mirror',b,()=>assert.notEqual(first.texture,f.read().texture))
   assert.deepEqual(f.read(),first);assert.deepEqual(f.captured.get(first.texture),first.sample)
  })
  // Equal stamps but different actual formats cannot be shared.
  f.scope('mirror',a,()=>assert.equal(f.read().sample.format,T.UnsignedByteType))
  assert.equal(f.captures.length,4)
 }finally{f.close()}
 const g=fixture()
 try{
  let initial
  g.scope('mirror',a,()=>initial=g.read())
  g.scope('main',a,()=>{
   assert.equal(g.read().texture,initial.texture)
   g.scope('mirror',b,()=>assert.notEqual(g.read().texture,initial.texture))
   assert.deepEqual(g.read(),initial)
   assert.deepEqual(g.captured.get(initial.texture),initial.sample)
  })
  assert.equal(g.captures.length,2)
 }finally{g.close()}
})
test('failed overwrite never republishes the previous valid stamp when the source returns',()=>{
 const f=fixture(),a=new T.Vector3(0,4,4)
 try{
  f.scope('main',a,()=>assert.equal(f.read().sample.drift,0))
  f.sky.uniforms.drift.value=.25
  f.hook(()=>{throw Error('capture draw failed')})
  assert.throws(()=>f.scope('main',a,()=>{}),/capture draw failed/)
  assert.equal(f.current(),f.old);assert.equal(f.renderer.xr.enabled,true)
  f.hook(null);f.sky.uniforms.drift.value=0
  f.scope('main',a,()=>assert.equal(f.read().sample.drift,0,'stale stamp must not certify overwritten texels'))
  assert.equal(f.captures.length,3)
 }finally{f.close()}
})
test('renderer reset during capture cannot return a source whose storage was invalidated',()=>{
 const f=fixture(),a=new T.Vector3(0,4,4)
 try{
  f.hook(()=>f.renderer.domElement.dispatchEvent(new Event('webglcontextrestored')))
  f.scope('main',a,()=>assert.equal(f.read().enabled,0))
  assert.equal(f.current(),f.old);assert.equal(f.renderer.xr.enabled,true)
  f.hook(null)
  f.scope('main',a,()=>assert.equal(f.read().enabled,1))
  assert.equal(f.captures.length,2)
 }finally{f.close()}
})
