import * as T from 'three'
import {isHDRWorldTarget} from './cutout-ao.js'
import {fogSkyUniforms,copyFogSkyUniforms,fogSkySamplingGLSL,fogSkyTransferGLSL,hasFogSkyRadiance} from './fog-sky-radiance.js'

// Analytic optical depth, not a volumetric simulation. The softened near zone
// and world-space density layers retain near surfaces; all longer rays saturate.
// Two low-frequency trigonometric samples avoid per-pixel random dithering and
// costly texture lookups/raymarches. Values shared only during synchronous draws.
const enabled=new WeakSet(),displayComposition=new WeakSet(),patched=new WeakMap(),angularScenes=new WeakSet()
export const usesAngularAirlight=scene=>angularScenes.has(scene)
// Native custom materials are often built before scene lighting config.
// Recompile their existing material only on a real capability transition.
export function syncAngularAtmosphereVariant(material,scene){
 const enabled=usesAngularAirlight(scene),active=material.defines?.ANGULAR_ATMOSPHERE===1
 if(enabled===active)return false
 material.defines??={}
 if(enabled)material.defines.ANGULAR_ATMOSPHERE=1;else delete material.defines.ANGULAR_ATMOSPHERE
 material.needsUpdate=true
 return true
}
export const layeredAtmosphereVariant=material=>patched.get(material)?.variant()??''
export function withLegacyAtmosphereFallback(render){
 const model=layerFogUniforms.layerFogOptics.value
 if(model.x===0&&model.y===0)return render()
 const previous=model.clone();model.set(0,0)
 try{return render()}finally{model.copy(previous)}
}
export function configureAtmosphereOptics(scene,optics){
 if(!scene?.isScene||!['legacy-v1','column-v1'].includes(optics))throw new TypeError('Invalid atmosphere optics')
 if(optics==='column-v1')angularScenes.add(scene);else angularScenes.delete(scene)
}
export const layerFogUniforms={
  layerFogOptics:{value:new T.Vector2()}, // physical column share, angular source enabled
  layerFogShape:{value:new T.Vector4()}, // amount, near clear distance, density, height scale
  layerFogField:{value:new T.Vector4()}, // base height, variation, frequency, drift seconds
  layerFogOffset:{value:new T.Vector3()}, // stable world-space origin for streamed/rebased regions
  layerFogBase:{value:new T.Vector4(0,0,-1,0)}, // native density, opaque distance, native linear near/far (near < 0 means exp2)
}
// One analytic column integral for the authored height distribution.
// Stable at horizontal rays and across the ground boundary.
export function fogPathHeightMean(a,b,height){
 if(![a,b,height].every(Number.isFinite)||height<=0)throw new RangeError('Invalid fog column')
 const lo=Math.min(a,b),hi=Math.max(a,b),span=hi-lo
 if(span<=height*.0001)return Math.exp(-Math.max(0,(lo+hi)*.5)/height)
 const below=Math.min(hi,0)-Math.min(lo,0),above=height*(Math.exp(-Math.max(lo,0)/height)-Math.exp(-Math.max(hi,0)/height))
 return Math.max(0,Math.min(1,(below+above)/span))
}
// CPU oracle for the same empirical transfer on a physical path. The
// renderer's authored Exp2 coefficient is retained, not passed off as
// linear Beer-Lambert extinction.
export function infiniteFogColumn(eyeHeight,verticalDirection,height){
 if(![eyeHeight,verticalDirection,height].every(Number.isFinite)||height<=0||Math.abs(verticalDirection)>1)throw new RangeError('Invalid infinite fog column')
 if(verticalDirection<=0)return Infinity
 return (Math.max(0,-eyeHeight)+height*Math.exp(-Math.max(0,eyeHeight)/height))/verticalDirection
}
export function columnFogTransmittance({path,density,layerDensity=density,near=0,amount=.7}){
 if((!Number.isFinite(path)&&path!==Infinity)||path<0||![density,layerDensity,near,amount].every(Number.isFinite)||density<=0||layerDensity<=0||near<0||amount<0||amount>1)throw new RangeError('Invalid optical transfer')
 return (1-amount)*Math.exp(-((path*density)**2))+amount*Math.exp(-((Math.max(0,path-near)*layerDensity)**2))
}
// Legacy authoring oracle: terminal cutoff and spatial drift are
// contractual for local reveal/concealment envelopes.
export function legacyFogOpacity(profile,amount,nativeFog,{world,eye,nativeDepth,heightOrigin=0,time=0,worldOffset=[0,0,0]}){
 const {layer}=profile,clamp=v=>Math.max(0,Math.min(1,v)),smooth=(a,b,v)=>{const q=clamp((v-a)/(b-a));return q*q*(3-2*q)}
 const normal=nativeFog.near!==undefined?smooth(nativeFog.near,nativeFog.far,nativeDepth):1-Math.exp(-((nativeFog.density*nativeDepth)**2))
 if(!(amount>0)||!layer)return normal
 const ray=world.map((v,i)=>v-eye[i]),dist=Math.hypot(...ray),mix=(a,b,t)=>a+(b-a)*t
 if(dist<=layer.near)return normal*(1-amount)
 if(dist>=layer.far)return mix(normal,1,amount)
 const midpoint=eye.map((v,i)=>v+.45*ray[i]),height=Math.max(.5,Math.min(1,Math.exp(-Math.max(0,midpoint[1]-heightOrigin)/layer.height)))
 const q=midpoint.map((v,i)=>(v+worldOffset[i])*layer.frequency),dot=(a,b)=>a.reduce((n,v,i)=>n+v*b[i],0)
 const pattern=.58*Math.sin(dot(q,[.91,.59,.37])+time*.21)+.42*Math.sin(dot(q,[-.36,.83,.79])-time*.13)
 const k=Math.sqrt(-Math.log(profile.transmittance))/(profile.distance-layer.near),path=Math.max(0,dist-layer.near)*k,strength=height*(1+pattern*layer.variation)
 const opacity=Math.max(1-Math.exp(-((path*strength)**2)),smooth(Math.max(layer.near,layer.far*.74),layer.far,dist))
 return mix(normal,opacity,amount)
}
export const layerFogGLSL=`
uniform vec2 layerFogOptics;
uniform vec4 layerFogShape,layerFogField;
uniform vec4 layerFogBase;
uniform vec3 layerFogOffset;
float fogPathHeightMean(float a,float b,float scale){
 float lo=min(a,b),hi=max(a,b),span=hi-lo;
 if(span<=scale*.0001)return exp(-max(0.,(lo+hi)*.5)/scale);
 float below=min(hi,0.)-min(lo,0.);
 float above=scale*(exp(-max(lo,0.)/scale)-exp(-max(hi,0.)/scale));
 return clamp((below+above)/span,0.,1.);
}
float columnFogFactor(float opticalDistance,float strength){
  float normal=layerFogBase.z>=0.?smoothstep(layerFogBase.z,layerFogBase.w,opticalDistance):1.-exp(-layerFogBase.x*layerFogBase.x*opticalDistance*opticalDistance);
  float path=max(0.,opticalDistance-layerFogShape.y)*layerFogShape.z;
  float opacity=1.-exp(-path*path*strength*strength);
  return mix(normal,opacity,layerFogShape.x);
}
float columnLayeredFogFactor(vec3 world,vec3 eye,float nativeDepth){
  if(layerFogShape.x<=0.)return layerFogBase.z>=0.?smoothstep(layerFogBase.z,layerFogBase.w,nativeDepth):1.-exp(-layerFogBase.x*layerFogBase.x*nativeDepth*nativeDepth);
  vec3 ray=world-eye;
  float opticalDistance=length(ray)*fogPathHeightMean(eye.y-layerFogField.x,world.y-layerFogField.x,layerFogShape.w);
  // The legacy empirical exponential-squared transfer remains authored.
  // Infinite and finite rays share the same monotone optical column.
  return columnFogFactor(opticalDistance,1.);
}
float legacyLayeredFogFactor(vec3 world,vec3 eye,float nativeDepth){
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
float layeredFogFactor(vec3 world,vec3 eye,float nativeDepth){
 if(layerFogOptics.x<=0.)return legacyLayeredFogFactor(world,eye,nativeDepth);
 if(layerFogOptics.x>=1.)return columnLayeredFogFactor(world,eye,nativeDepth);
 return mix(legacyLayeredFogFactor(world,eye,nativeDepth),columnLayeredFogFactor(world,eye,nativeDepth),layerFogOptics.x);
}
// Analytic integral through the same ground/exponential density up to
// infinity. Downward and tangent rays terminate at the local airlight.
// Uniform sky radiance is not a copy of the visible cloud textures.
float infiniteFogFactor(vec3 eye,vec3 direction){
 if(layerFogShape.x<=0.||layerFogOptics.x<=0.)return 0.;
 if(direction.y<=.00001)return layerFogOptics.x;
 float h=eye.y-layerFogField.x;
 float path=(max(0.,-h)+layerFogShape.w*exp(-max(0.,h)/layerFogShape.w))/direction.y;
 return layerFogOptics.x*columnFogFactor(path,1.);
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
  if(!mat?.fog||mat.isShaderMaterial||mat.isRawShaderMaterial)return
  if(patched.has(mat)){patched.get(mat).sync(scene);return}
  if(!enabled.has(scene)&&!displayComposition.has(scene)&&!(scene.fog&&usesAngularAirlight(scene)&&hasFogSkyRadiance(scene)))return
  if(usesAngularAirlight(scene)&&mat.blending!==T.AdditiveBlending)mat.userData.prepareAtmosphereExact?.()
  const previous=mat.onBeforeCompile,key=mat.customProgramCacheKey
  // Three's default key is the source of the current onBeforeCompile:
  // snapshot it before wrapping. Explicit upstream keys may encode a
  // changing material variant (e.g. an asynchronous biological atlas).
  const originalKey=key===T.Material.prototype.customProgramCacheKey?key.call(mat):null
  // Scope to the same actual HDR world target used by cutout metadata.
  // Native direct draws, reflection targets and overlay scenes stay unchanged.
  const render=mat.onBeforeRender,mixDisplay={value:false},outputSRGB={value:false},radiance=fogSkyUniforms()
  const additive=mat.blending===T.AdditiveBlending
  let shared=!additive&&usesAngularAirlight(scene)&&!mat.userData.atmosphereExactUnsupported
  // Resident materials can move both ways. Reuse the same hook, switch
  // the linked program identity and clear stale bindings on downgrade.
  const sync=owner=>{
    let requested=!additive&&usesAngularAirlight(owner)&&!mat.userData.atmosphereExactUnsupported
    if(requested&&!shared){mat.userData.prepareAtmosphereExact?.();requested=!mat.userData.atmosphereExactUnsupported}
    if(requested===shared)return
    shared=requested
    if(!shared){radiance.fogSkyEnabled.value=0;radiance.fogSkyMap.value=null}
    mat.needsUpdate=true
  }
  patched.set(mat,{variant:()=>shared?'angular':'legacy',sync})
  mat.onBeforeRender=function(renderer,scene,...args){
    render.call(this,renderer,scene,...args)
    sync(scene)
    let requested=displayComposition.has(scene)
    if(typeof __TEST__!=='undefined'&&__TEST__&&typeof globalThis.__rainProbeFogMix==='boolean')requested=globalThis.__rainProbeFogMix
    mixDisplay.value=requested&&!additive&&isHDRWorldTarget(renderer.getRenderTarget(),scene)
    if(shared){copyFogSkyUniforms(radiance,scene);outputSRGB.value=!renderer.getRenderTarget()&&renderer.outputColorSpace===T.SRGBColorSpace}
    // Three may reuse a compiled program after another target changed the
    // material's uniform table. Keep the actual linked wrappers bound.
    const properties=renderer.properties?.get(this),table=properties?.uniforms
    if(table&&(table.layerFogShape!==layerFogUniforms.layerFogShape||(shared&&table.fogSkyMap!==radiance.fogSkyMap))){
      Object.assign(table,layerFogUniforms,{hdrFogDisplayMix:mixDisplay,fogSkyOutputSRGB:outputSRGB},radiance)
      properties.uniformsList=null
    }
  }
  const mask=amount=>shared&&typeof __TEST__!=='undefined'&&__TEST__?`if(fogSkyExactProbe>.5)gl_FragColor.rgb=vec3((fogSkyExactProbe>1.5?${amount}>=.9999:fogSkyExactWeight(${amount})>0.)?1.:0.);`:''
  mat.customProgramCacheKey=()=>(originalKey??key.call(mat))+'-layered-atmosphere-column-v1-'+additive+'-'+shared
  mat.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer)
    if(shader.vertexShader.includes('varying vec3 layerFogWorld;')||!shader.vertexShader.includes('#include <fog_vertex>')||!shader.fragmentShader.includes('#include <fog_fragment>'))return
    Object.assign(shader.uniforms,layerFogUniforms,{hdrFogDisplayMix:mixDisplay,fogSkyOutputSRGB:outputSRGB},radiance)
    shader.vertexShader=shader.vertexShader.replace('#include <fog_pars_vertex>','#include <fog_pars_vertex>\n#ifdef USE_FOG\nvarying vec3 layerFogWorld;\n#endif').replace('#include <fog_vertex>','#include <fog_vertex>\n#ifdef USE_FOG\nlayerFogWorld=transpose(mat3(viewMatrix))*mvPosition.xyz+cameraPosition;\n#endif')
    shader.fragmentShader=shader.fragmentShader.replace('#include <fog_pars_fragment>','#include <fog_pars_fragment>\n#ifdef USE_FOG\nvarying vec3 layerFogWorld;\n'+layerFogGLSL+(shared?fogSkySamplingGLSL+fogSkyTransferGLSL:'')+`
uniform bool hdrFogDisplayMix,fogSkyOutputSRGB;
vec3 fogPresentationMix(vec3 c,vec3 fog,float amount){
  ${shared?`if(fogSkyEnabled>.5){
    if(fogSkyOutputSRGB){
      vec3 a=sRGBTransferEOTF(vec4(max(c,vec3(0.)),1.)).rgb;
      vec3 b=sRGBTransferEOTF(vec4(max(fog,vec3(0.)),1.)).rgb;
      return sRGBTransferOETF(vec4(mix(a,b,amount),1.)).rgb;
    }
    return mix(c,fog,amount);
  }`:''}
  if(!hdrFogDisplayMix||amount<=0.||amount>=1.)return mix(c,fog,amount);
  vec3 a=sRGBTransferOETF(vec4(max(c,vec3(0.)),1.)).rgb;
  vec3 b=sRGBTransferOETF(vec4(max(fog,vec3(0.)),1.)).rgb;
  return sRGBTransferEOTF(vec4(mix(a,b,amount),1.)).rgb;
}
${!shared?'':`vec3 fogSkyTarget(vec3 nativeFog,float amount){
  if(fogSkyEnabled<.5||amount<=0.)return nativeFog;
  vec3 sky=fogSkySample();
  // ATMOSPHERE_SOLAR_BOUNDARY
  // ANGULAR_AIRLIGHT_C3
  return linearToOutputTexel(vec4(fogSkyTransfer(fogSkySource,sky,amount),1.)).rgb;
}`}
#endif`).replace('#include <fog_fragment>',`#ifdef USE_FOG
      if(layerFogShape.x>0.){
        float opacity=layeredFogFactor(layerFogWorld,cameraPosition,vFogDepth);
        ${additive?'gl_FragColor.rgb*=1.-opacity;':shared?'gl_FragColor.rgb=fogPresentationMix(gl_FragColor.rgb,fogSkyTarget(fogColor,opacity),opacity);':'gl_FragColor.rgb=fogPresentationMix(gl_FragColor.rgb,fogColor,opacity);'}
        ${mask('opacity')}
      }else if(hdrFogDisplayMix${shared?'||fogSkyEnabled>.5':''}){
        #ifdef FOG_EXP2
          float nativeFogFactor=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
        #else
          float nativeFogFactor=smoothstep(fogNear,fogFar,vFogDepth);
        #endif
        gl_FragColor.rgb=fogPresentationMix(gl_FragColor.rgb,${shared?'fogSkyTarget(fogColor,nativeFogFactor)':'fogColor'},nativeFogFactor);
        ${mask('nativeFogFactor')}
      }else{
        #include <fog_fragment>
      }
      #endif`)
  }
  mat.needsUpdate=true
}
export function withLayeredFog(profile,amount,nativeFog,options,render){
  const shape=layerFogUniforms.layerFogShape.value,field=layerFogUniforms.layerFogField.value,base=layerFogUniforms.layerFogBase.value
  const offset=layerFogUniforms.layerFogOffset.value,optics=layerFogUniforms.layerFogOptics.value
  const old=[shape.clone(),field.clone(),base.clone(),offset.clone(),optics.clone()]
  const layer=profile.layer
  if(layer){
    const origin=options.heightOrigin??0,time=options.time??0
    const worldOffset=options.worldOffset??[0,0,0]
    if(!Number.isFinite(origin)||!Number.isFinite(time)||worldOffset.length!==3||!worldOffset.every(Number.isFinite))throw new RangeError('Invalid layer origin/time')
    const columnMix=options.columnMix??(layer.optics==='column-v1'?1:0),angularAirlight=options.angularAirlight??layer.optics==='column-v1'
    if(!Number.isFinite(columnMix)||columnMix<0||columnMix>1||typeof angularAirlight!=='boolean'||(columnMix>0&&!angularAirlight))throw new RangeError('Invalid scoped optical model')
    optics.set(columnMix,angularAirlight?1:0)
    offset.fromArray(worldOffset)
    shape.set(amount,layer.near,Math.sqrt(-Math.log(profile.transmittance))/(profile.distance-layer.near),layer.height)
    field.set(origin,layer.variation,layer.frequency,time)
    base.set(nativeFog.density??0,layer.far,nativeFog.near??-1,nativeFog.far??0)
  }else{shape.x=0;optics.set(0,0)}
  try{return render()}finally{shape.copy(old[0]);field.copy(old[1]);base.copy(old[2]);offset.copy(old[3]);optics.copy(old[4])}
}
