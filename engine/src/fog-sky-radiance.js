import * as T from 'three'
import {ownSceneLease} from './meshes.js'
import {withLegacyAtmosphereFallback} from './layered-fog.js'

// A single camera-space source for visible and diffuse radiance. The sky
// itself is the authority: no angular approximation, duplicate cloud model
// or cloud GLSL in the native world material programs.
const states=new WeakMap(),testBuild=typeof __TEST__!=='undefined'&&__TEST__
const enabled=()=>!(testBuild&&globalThis.__fogSkyMapOriginal===true)
const zero=new T.Color(0)
const MAX_CAPTURE_BYTES=128*1024*1024
export function fogSkyUniforms(){return {
 fogSkyMap:{value:null},fogSkyEnabled:{value:0},fogSkyEncoded:{value:0},fogSkyViewportOrigin:{value:new T.Vector2()},
 fogSkySource:{value:zero},fogSkyMist:{value:0},fogSkyTint:{value:zero},
 ...(testBuild?{fogSkyExactProbe:{value:0},fogSkySolarBoundaryEnabled:{value:1}}:{}),
}}
export function fogSkyVisibleUniforms(){return {fogSkyVisibleMap:{value:null},fogSkyVisibleEnabled:{value:0},fogSkyVisibleEncoded:{value:0},fogSkyVisibleViewportOrigin:{value:new T.Vector2()}}}
export function copyFogSkyUniforms(target,scene){
 const owner=states.get(scene),source=owner?.active
 if(!source||!enabled()){target.fogSkyEnabled.value=0;target.fogSkyMap.value=null;return}
 target.fogSkyMap.value=source.target.textures[0]
 target.fogSkyEnabled.value=1;target.fogSkyEncoded.value=source.encoded
 target.fogSkyViewportOrigin.value=source.viewportOrigin
 target.fogSkySource.value=scene.fog.color;target.fogSkyMist.value=owner.sky.transitionMist.value;target.fogSkyTint.value=owner.sky.transitionTint.value
 if(testBuild){target.fogSkyExactProbe.value=globalThis.__fogSkyExactProbe==='terminal'?2:globalThis.__fogSkyExactProbe===true?1:0;target.fogSkySolarBoundaryEnabled.value=globalThis.__fogSkySolarBoundary===false?0:1}
}
// Visible sky is evaluated only at visible sky pixels, with the same diffuse source.
export function copyFogSkyVisibleUniforms(target,scene){
 target.fogSkyVisibleEnabled.value=0;target.fogSkyVisibleMap.value=null
}
export const fogSkySamplingGLSL=`
uniform sampler2D fogSkyMap;
uniform float fogSkyEnabled,fogSkyEncoded;
uniform vec2 fogSkyViewportOrigin;
vec3 fogSkySample(){
 vec3 c=texelFetch(fogSkyMap,ivec2(0),0).rgb;
 if(fogSkyEncoded>.5){c*=c;c=c/max(vec3(.00001),1.-c);}
 return c;
}
`
export const fogSkyVisibleSamplingGLSL=`
uniform sampler2D fogSkyVisibleMap;
uniform float fogSkyVisibleEnabled,fogSkyVisibleEncoded;
uniform vec2 fogSkyVisibleViewportOrigin;
vec3 fogSkyVisibleSample(){
 vec3 c=texelFetch(fogSkyVisibleMap,ivec2(gl_FragCoord.xy-fogSkyVisibleViewportOrigin),0).rgb;
 if(fogSkyVisibleEncoded>.5){c*=c;c=c/max(vec3(.00001),1.-c);}
 return c;
}
`
export const fogSkyTransferGLSL=`
uniform vec3 fogSkySource,fogSkyTint;
uniform float fogSkyMist;
${testBuild?'uniform float fogSkySolarBoundaryEnabled,fogSkyExactProbe;':''}
// The broad angular source is independent of the eye ray and already
// diffuse. Both object and infinite sky use precisely the same endpoint.
float fogSkyExactWeight(float opacity){return smoothstep(.8,1.,opacity);}
vec3 fogSkyTransfer(vec3 localAirlight,vec3 sky,float opacity){
 return mix(sky,fogSkyTint,fogSkyMist);
}
`
export function sampleFogSkyTransfer(local,sky,opacity,mist=0,tint=local){
 if(![opacity,mist].every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw RangeError('Invalid fog optical fraction')
 if(mist===0)return [...sky]
 if(mist===1)return [...tint]
 return sky.map((c,i)=>c+(tint[i]-c)*mist)
}
export function fogSkyExactWeight(opacity){const t=Math.max(0,Math.min(1,(opacity-.8)/.2));return t*t*(3-2*t)}
// 32 equal-solid-angle upper-hemisphere directions. Isotropic scattering
// approximation: one radiance average, no directional screen projection.
// Lower-ground reflected radiance not modelled; no invented ground emitter.
export const ANGULAR_SKY_SAMPLES=32
export const angularSkyDirections=(count=ANGULAR_SKY_SAMPLES)=>{
 if(!Number.isInteger(count)||count<1||count>256)throw RangeError('Invalid sky quadrature count')
 return Array.from({length:count},(_,i)=>{
  const y=(i+.5)/count,phi=i*Math.PI*(3-Math.sqrt(5)),r=Math.sqrt(1-y*y)
  return [r*Math.cos(phi),y,r*Math.sin(phi)]
 })
}
// Every source input except presentation/water-only fields: exact snapshot,
// no epsilon or time threshold that could display one sky and fog another.
const omitted=new Set(['transitionMist','transitionTint','rain','swell','waterLight','fogProofDiffuseOnly'])
function signature(u){
 const a=[]
 const copy=v=>{
  if(typeof v==='number'||typeof v==='boolean'||v==null)a.push(v)
  else if(v.isTexture)a.push(v,v.version,v.source?.version)
  else if(v.isColor)a.push(v.r,v.g,v.b)
  else if(v.isVector2||v.isVector3||v.isVector4||v.isMatrix4)a.push(...v.toArray())
  else if(Array.isArray(v))v.forEach(copy)
  else a.push(v)
 }
 for(const k of Object.keys(u))if(!omitted.has(k)&&!k.startsWith('fogSky')&&!k.startsWith('layerFog'))copy(u[k]?.value)
 return a
}
const same=(a,b)=>a?.length===b?.length&&a.every((v,i)=>v===b[i])
export function fogSkyCaptureBudget(width,height,half,role='main'){
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||!['main','mirror'].includes(role))throw RangeError('Invalid sky capture viewport')
 return half?8:4
}
const vertex='void main(){gl_Position=vec4(position.xy,0.,1.);}'
const encoding=`uniform float fogCaptureEncoded;
 vec3 fogCaptureEncode(vec3 c){c=max(vec3(0.),c);return fogCaptureEncoded>.5?sqrt(c/(1.+c)):c;}`
export function registerFogSkyRadiance(scene,skyMaterial,atmosphere,layerActive=()=>true,capable=()=>true,fallbackRender=render=>render()){
 states.get(scene)?.dispose()
 const sky=skyMaterial.uniforms,origin={value:new T.Vector3()},encode={value:0}
 const geometry=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
 const make=role=>new T.ShaderMaterial({
  uniforms:{...sky,fogCaptureOrigin:origin,fogCaptureEncoded:encode},glslVersion:T.GLSL3,
  defines:{...skyMaterial.defines},depthTest:false,depthWrite:false,toneMapped:false,vertexShader:vertex,
  fragmentShader:atmosphere+`
 uniform vec3 fogCaptureOrigin;${encoding}
   layout(location=0) out vec4 fogDiffuseTarget;
   void main(){
    vec3 total=vec3(0.);
    for(int i=0;i<32;i++){
      float y=(float(i)+.5)/32.,phi=float(i)*2.399963229728653;
      float r=sqrt(max(0.,1.-y*y));
      vec3 d=vec3(r*cos(phi),y,r*sin(phi));
      total+=heavensDiffuse(d,fogCaptureOrigin);
    }
    fogDiffuseTarget=vec4(fogCaptureEncode(total/32.),1.);
   }`
 })
 const materials={main:make('main'),mirror:make('mirror')},capture=new T.Scene(),mesh=new T.Mesh(geometry,materials.main)
 mesh.frustumCulled=false;capture.add(mesh)
 const slots={main:{role:'main'},mirror:{role:'mirror'}}
 let renderer=null,closed=false,updates=0,active=null,caps=null,fallback=null,defineKey=JSON.stringify(skyMaterial.defines??{})
 const busy=new Set()
 function resetOwned(attempt){for(const slot of Object.values(slots)){const target=slot.target;slot.target=null;slot.stamp=null;slot.invalid=null;if(target)attempt(()=>target.dispose())}active=null;caps=null;fallback=null}
 function reset(){resetOwned(run=>run())}
 function dispose(){
  if(closed)return;closed=true
  let failed=false,failure
  const attempt=run=>{try{run()}catch(error){if(!failed){failed=true;failure=error}}}
  attempt(()=>renderer?.domElement.removeEventListener('webglcontextrestored',reset));resetOwned(attempt)
  attempt(()=>geometry.dispose());for(const m of Object.values(materials))attempt(()=>m.dispose())
  if(states.get(scene)===owner)states.delete(scene)
  if(failed)throw failure
 }
 function bind(gl){
  if(renderer===gl)return
  renderer?.domElement.removeEventListener('webglcontextrestored',reset);reset();renderer=gl;gl.domElement.addEventListener('webglcontextrestored',reset)
 }
 function capability(gl){
  if(!caps){const c=gl.getContext();caps={half:gl.extensions.has('EXT_color_buffer_float'),drawBuffers:c.getParameter(c.MAX_DRAW_BUFFERS),attachments:c.getParameter(c.MAX_COLOR_ATTACHMENTS),size:c.getParameter(c.MAX_TEXTURE_SIZE)}}
  return caps
 }
 const viewport=new T.Vector4(),physicalOrigin=new T.Vector3()
 function ensure(slot,gl,w,h){
  const cap=capability(gl),count=1
  if(w>cap.size||h>cap.size||cap.drawBuffers<count||cap.attachments<count){fallback='camera target capability';return false}
  if(slot.target?.width===w&&slot.target?.height===h)return true
  slot.target?.dispose();slot.target=null;slot.stamp=null
  const key=w+'x'+h
  if(slot.invalid===key)return false
  const c=gl.getContext(),old=gl.getRenderTarget(),face=gl.getActiveCubeFace(),mip=gl.getActiveMipmapLevel()
  for(const half of cap.half?[true,false]:[false]){
   if(fogSkyCaptureBudget(w,h,half,slot.role)>MAX_CAPTURE_BYTES)continue
   const target=new T.WebGLRenderTarget(w,h,{count,type:half?T.HalfFloatType:T.UnsignedByteType,minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:false,stencilBuffer:false,generateMipmaps:false})
   target.textures.forEach((tex,i)=>tex.name='Atmosphere '+slot.role+' '+(i?'visible':'diffuse')+' radiance')
   let complete=false
   try{gl.setRenderTarget(target);complete=c.checkFramebufferStatus(c.FRAMEBUFFER)===c.FRAMEBUFFER_COMPLETE}
   catch(error){complete=false}
   finally{gl.setRenderTarget(old,face,mip)}
   if(complete){slot.target=target;slot.encoded=half?0:1;slot.invalid=null;return true}
   target.dispose()
  }
  slot.invalid=key;fallback='camera target framebuffer or budget';return false
 }
 function prepare(gl,eye,role,worldOrigin,sequential){
  if(closed||!scene.fog||!enabled()||!layerActive()||eye.layers.mask===0)return null
  bind(gl)
  gl.getCurrentViewport(viewport)
  const old=gl.getRenderTarget(),w=1,h=1,viewportX=viewport.x,viewportY=viewport.y
  // Engine render targets retain their own viewport. An external manual
  // override on a bound offscreen target has no supported restore contract:
  // fail closed to native sky/fog rather than changing the caller's state.
  if(old&&!old.viewport.equals(viewport)){fallback='manual offscreen viewport';return null}
  if(!Number.isSafeInteger(viewport.z)||!Number.isSafeInteger(viewport.w)||viewport.z<1||viewport.w<1)return null
  let slot=slots[role]
  // Never sample an attachment bound for writing, even in a reentrant host.
  if(!slot||old&&Object.values(slots).some(s=>s.target===old)){fallback='capture feedback prevented';return null}
  const key=JSON.stringify(skyMaterial.defines??{})
  if(key!==defineKey){defineKey=key;for(const r of ['main','mirror']){materials[r].defines={...skyMaterial.defines};materials[r].needsUpdate=true;slots[r].stamp=null}}
  if(worldOrigin)physicalOrigin.copy(worldOrigin);else physicalOrigin.setFromMatrixPosition(eye.matrixWorld)
  const stamp=[...physicalOrigin.toArray(),...signature(sky)]
  // The diffuse 1-texel quadrature uses fixed world rays and the explicit
  // physical origin, never the eye projection or output viewport. Move a
  // completed exact cache between roles only outside nested scopes. Each
  // role retains independent storage if its origin or inputs differ.
  if(sequential&&!same(slot.stamp,stamp)){
   const otherRole=role==='main'?'mirror':'main',other=slots[otherRole]
   if(other.target&&same(other.stamp,stamp)&&
      other.encoded===(slot.target?slot.encoded:capability(gl).half?0:1)){
    slots[role]=other;slots[otherRole]=slot
    other.role=role;slot.role=otherRole;slot=other
   }
  }
  if(!ensure(slot,gl,w,h))return null
  // Sky and fog both read the exact same previous capture only when every
  // actual source input and ray are unchanged; no stale temporal tolerance.
  if(!same(slot.stamp,stamp)){
   const face=gl.getActiveCubeFace(),mip=gl.getActiveMipmapLevel(),xr=gl.xr.enabled,target=slot.target
   origin.value.copy(physicalOrigin);encode.value=slot.encoded;mesh.material=materials[role];mesh.layers.mask=eye.layers.mask
   // A partially overwritten target is no longer certified by the old stamp.
   slot.stamp=null
   try{gl.xr.enabled=false;gl.setRenderTarget(target);gl.render(capture,eye)}
   finally{gl.setRenderTarget(old,face,mip);gl.xr.enabled=xr}
   // A context restore can invalidate storage inside a custom renderer.
   if(slot.target!==target){fallback='capture context invalidated';return null}
   slot.stamp=stamp;updates++
  }
  fallback=null;return {role,target:slot.target,encoded:slot.encoded,viewportOrigin:new T.Vector2(viewportX,viewportY)}
 }
 function scope(gl,eye,role,worldOrigin,render){
  const previous=active,sequential=busy.size===0,owns=!busy.has(role);active=null
  if(owns)busy.add(role)
  try{
   // Guard every ancestor, including preparation and fallback callbacks;
   // only independent nested roles may capture into the other slot.
   if(!owns)fallback='nested camera role';else active=prepare(gl,eye,role,worldOrigin,sequential)
   return active||!layerActive()?render():fallbackRender(render)
  }
  finally{
   if(owns)busy.delete(role)
   // Do not resurrect a disposed attachment after renderer/context reset.
   active=previous&&(slots.main.target===previous.target||slots.mirror.target===previous.target)?previous:null
  }
 }
 const retire=ownSceneLease(scene,[geometry,...Object.values(materials)],dispose)
 const owner={sky,scope,dispose:retire,capable,get active(){return active},stats:()=>({updates,fallback,roles:Object.fromEntries(Object.entries(slots).map(([k,s])=>[k,s.target?{size:[s.target.width,s.target.height],bytes:fogSkyCaptureBudget(s.target.width,s.target.height,!s.encoded,k),encoded:!!s.encoded}:null]))})}
 states.set(scene,owner);return owner
}
export const hasFogSkyRadiance=scene=>states.get(scene)?.capable()??false
export function withFogSkyRadiance(scene,renderer,camera,render,{role='main',origin}={}){
 const owner=states.get(scene);return owner?owner.scope(renderer,camera,role,origin,render):withLegacyAtmosphereFallback(render)
}
export const fogSkyRadianceStats=scene=>states.get(scene)?.stats()??null
