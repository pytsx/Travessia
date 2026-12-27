import * as T from 'three'
import {isHDRWorldTarget} from './cutout-ao.js'

// Analytic optical depth, not a volumetric simulation. The softened near zone
// and world-space density layers retain near surfaces; all longer rays saturate.
// Two low-frequency trigonometric samples avoid per-pixel random dithering and
// costly texture lookups/raymarches. Values shared only during synchronous draws.
const enabled=new WeakSet(),displayComposition=new WeakSet(),patched=new WeakSet()
export const layerFogUniforms={
  layerFogShape:{value:new T.Vector4()}, // amount, near clear distance, density, height scale
  layerFogField:{value:new T.Vector4()}, // base height, variation, frequency, drift seconds
  layerFogOffset:{value:new T.Vector3()}, // stable world-space origin for streamed/rebased regions
  layerFogBase:{value:new T.Vector4(0,0,-1,0)}, // native density, opaque distance, native linear near/far (near < 0 means exp2)
}
export const layerFogGLSL=`
uniform vec4 layerFogShape,layerFogField;
uniform vec4 layerFogBase;
uniform vec3 layerFogOffset;
float layeredFogFactor(vec3 world,vec3 eye,float nativeDepth){
  float normal=layerFogBase.z>=0.?smoothstep(layerFogBase.z,layerFogBase.w,nativeDepth):1.-exp(-layerFogBase.x*layerFogBase.x*nativeDepth*nativeDepth);
  if(layerFogShape.x<=0.)return normal;
  vec3 ray=world-eye;
  float distanceToEye=length(ray);
  if(distanceToEye<=layerFogShape.y)return normal*(1.-layerFogShape.x);
  if(distanceToEye>=layerFogBase.y)return mix(normal,1.,layerFogShape.x);
  vec3 midpoint=eye+.45*ray;
  float height=clamp(exp(-max(0.,midpoint.y-layerFogField.x)/layerFogShape.w),.50,1.);
  vec3 q=(midpoint+layerFogOffset)*layerFogField.z;
  float pattern=.58*sin(dot(q,vec3(.91,.59,.37))+layerFogField.w*.21)+.42*sin(dot(q,vec3(-.36,.83,.79))-layerFogField.w*.13);
  float strength=height*(1.+pattern*layerFogField.y);
  float path=max(0.,distanceToEye-layerFogShape.y)*layerFogShape.z;
  float opacity=1.-exp(-path*path*strength*strength);
  opacity=max(opacity,smoothstep(max(layerFogShape.y,layerFogBase.y*.74),layerFogBase.y,distanceToEye));
  return mix(normal,opacity,layerFogShape.x);
}
`
export const layeredAtmosphereEnabled=scene=>enabled.has(scene)
export function enableLayeredAtmosphere(scene){
  if(!scene?.isScene)throw new TypeError('Expected scene')
  enabled.add(scene)
  scene.traverse(o=>{if(o.material)(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>bindLayeredAtmosphere(scene,m))})
}
// Match the direct renderer's display-space fog composition only for
// configured native material scenes. This is an appearance policy, not a
// physical change to transmittance, fog colour, or the HDR light buffer.
export function configureHDRFogComposition(scene,domain='linear'){
  if(!scene?.isScene||!['linear','display'].includes(domain))throw new TypeError('Invalid HDR fog composition')
  if(domain==='display'){
    displayComposition.add(scene)
    scene.traverse(o=>{if(o.material)(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>bindLayeredAtmosphere(scene,m))})
  }else displayComposition.delete(scene)
}
export function bindLayeredAtmosphere(scene,mat){
  if((!enabled.has(scene)&&!displayComposition.has(scene))||!mat?.fog||mat.isShaderMaterial||mat.isRawShaderMaterial||patched.has(mat))return
  patched.add(mat)
  const previous=mat.onBeforeCompile,key=mat.customProgramCacheKey,originalKey=key.call(mat)
  // Scope to the same actual HDR world target used by cutout metadata.
  // Native direct draws, reflection targets and overlay scenes stay unchanged.
  const render=mat.onBeforeRender,mixDisplay={value:false}
  mat.onBeforeRender=function(renderer,scene,...args){
    render.call(this,renderer,scene,...args)
    let requested=displayComposition.has(scene)
    if(typeof __TEST__!=='undefined'&&__TEST__&&typeof globalThis.__rainProbeFogMix==='boolean')requested=globalThis.__rainProbeFogMix
    mixDisplay.value=requested&&this.blending!==T.AdditiveBlending&&isHDRWorldTarget(renderer.getRenderTarget(),scene)
  }
  mat.customProgramCacheKey=()=>originalKey+'-layered-atmosphere-v2-'+(mat.blending===T.AdditiveBlending)
  mat.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer)
    if(shader.vertexShader.includes('varying vec3 layerFogWorld;')||!shader.vertexShader.includes('#include <fog_vertex>')||!shader.fragmentShader.includes('#include <fog_fragment>'))return
    Object.assign(shader.uniforms,layerFogUniforms,{hdrFogDisplayMix:mixDisplay})
    shader.vertexShader=shader.vertexShader.replace('#include <fog_pars_vertex>','#include <fog_pars_vertex>\n#ifdef USE_FOG\nvarying vec3 layerFogWorld;\n#endif').replace('#include <fog_vertex>','#include <fog_vertex>\n#ifdef USE_FOG\nlayerFogWorld=transpose(mat3(viewMatrix))*mvPosition.xyz+cameraPosition;\n#endif')
    shader.fragmentShader=shader.fragmentShader.replace('#include <fog_pars_fragment>','#include <fog_pars_fragment>\n#ifdef USE_FOG\nvarying vec3 layerFogWorld;\n'+layerFogGLSL+`
uniform bool hdrFogDisplayMix;
vec3 fogPresentationMix(vec3 c,vec3 fog,float amount){
  if(!hdrFogDisplayMix||amount<=0.||amount>=1.)return mix(c,fog,amount);
  vec3 a=sRGBTransferOETF(vec4(max(c,vec3(0.)),1.)).rgb;
  vec3 b=sRGBTransferOETF(vec4(max(fog,vec3(0.)),1.)).rgb;
  return sRGBTransferEOTF(vec4(mix(a,b,amount),1.)).rgb;
}
#endif`).replace('#include <fog_fragment>',`#ifdef USE_FOG
      if(layerFogShape.x>0.)${mat.blending===T.AdditiveBlending?'gl_FragColor.rgb*=1.-layeredFogFactor(layerFogWorld,cameraPosition,vFogDepth);':'gl_FragColor.rgb=fogPresentationMix(gl_FragColor.rgb,fogColor,layeredFogFactor(layerFogWorld,cameraPosition,vFogDepth));'}
      else if(hdrFogDisplayMix){
        #ifdef FOG_EXP2
          float nativeFogFactor=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
        #else
          float nativeFogFactor=smoothstep(fogNear,fogFar,vFogDepth);
        #endif
        gl_FragColor.rgb=fogPresentationMix(gl_FragColor.rgb,fogColor,nativeFogFactor);
      }else{
        #include <fog_fragment>
      }
      #endif`)
  }
  mat.needsUpdate=true
}
export function withLayeredFog(profile,amount,nativeFog,options,render){
  const shape=layerFogUniforms.layerFogShape.value,field=layerFogUniforms.layerFogField.value,base=layerFogUniforms.layerFogBase.value
  const offset=layerFogUniforms.layerFogOffset.value
  const old=[shape.clone(),field.clone(),base.clone(),offset.clone()]
  const layer=profile.layer
  if(layer){
    const origin=options.heightOrigin??0,time=options.time??0
    const worldOffset=options.worldOffset??[0,0,0]
    if(!Number.isFinite(origin)||!Number.isFinite(time)||worldOffset.length!==3||!worldOffset.every(Number.isFinite))throw new RangeError('Invalid layer origin/time')
    offset.fromArray(worldOffset)
    shape.set(amount,layer.near,Math.sqrt(-Math.log(profile.transmittance))/(profile.distance-layer.near),layer.height)
    field.set(origin,layer.variation,layer.frequency,time)
    base.set(nativeFog.density??0,layer.far,nativeFog.near??-1,nativeFog.far??0)
  }else shape.x=0
  try{return render()}finally{shape.copy(old[0]);field.copy(old[1]);base.copy(old[2]);offset.copy(old[3])}
}
