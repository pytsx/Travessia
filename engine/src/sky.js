import * as T from 'three'
import { random } from './physics.js'
import { defineCloudProfile,defineStormAppearance,defineRainFogDensity } from './cloud-profile.js'
import {registerAtmosphereUniforms} from './atmosphere-visibility.js'
import {defineSpatialSky,createSpatialSkyMap,DEFAULT_CLOUD_PREFERENCE} from './spatial-sky.js'
import {atmosphere} from './sky-radiance-glsl.js'
export {atmosphere} from './sky-radiance-glsl.js'
const fogProofBuild=typeof __TEST__!=='undefined'&&__TEST__
import {ownSceneLease} from './meshes.js'
import {layerFogUniforms,layerFogGLSL,usesAngularAirlight,syncAngularAtmosphereVariant,withLegacyAtmosphereFallback} from './layered-fog.js'
import {registerFogSkyRadiance,fogSkyVisibleUniforms,copyFogSkyVisibleUniforms,fogSkyVisibleSamplingGLSL,fogSkyUniforms,copyFogSkyUniforms,fogSkySamplingGLSL,fogSkyTransferGLSL} from './fog-sky-radiance.js'
// The river and sky sample the same continuous direction field. No longitude,
// UV seam or pole. The periodic noise volume is shared across all chapters.
export function volume() {
  const rng = random(117319),
    bytes = new Uint8Array(64 ** 3)
  for (let j = 0; j < bytes.length; j++) bytes[j] = rng() * 256
  const tex = new T.Data3DTexture(bytes, 64, 64, 64)
  tex.format = T.RedFormat
  tex.wrapS = tex.wrapT = tex.wrapR = T.RepeatWrapping
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}


export function atmosphereDome(
  scene,
  {
    clouds,
    pole,
    horizon,
    glow,
    cloudDark,
    cloudLight,
    starDir,
    night = 0,
    offset = 0,
    speed = 0.001,
    name = 'Sky',
    cover = 1,
    cloudProfile,
    stormAppearance,
    rainFogDensity,
    spatialWeather,
    cloudDetail=DEFAULT_CLOUD_PREFERENCE,
  },
) {
  const profile=cloudProfile===undefined?undefined:defineCloudProfile(cloudProfile)
  const stormProfile=stormAppearance===undefined?undefined:defineStormAppearance(stormAppearance)
  const rainDensity=rainFogDensity===undefined?undefined:defineRainFogDensity(rainFogDensity)
  const spatialProfile=spatialWeather===undefined?undefined:defineSpatialSky(spatialWeather)
  const spatial=spatialProfile?createSpatialSkyMap(32):null
  if(!Number.isInteger(cloudDetail)||cloudDetail<0||cloudDetail>3)throw RangeError('Invalid cloud detail')
  const cumulusActive=spatialProfile?.cumulus&&cloudDetail>0,compositionActive=spatialProfile?.composition&&cumulusActive
  const color = (value) => ({ value: new T.Color(value) })
  const visible=fogSkyVisibleUniforms(),diagnostic=fogSkyUniforms()
  const uniforms = {
    ...visible,...diagnostic,...layerFogUniforms,
    clouds: { value: clouds },
    pole: color(pole),
    horizon: color(horizon),
    glow: color(glow),
    cloudDark: color(cloudDark),
    cloudLight: color(cloudLight),
    starDir: { value: new T.Vector3(...starDir).normalize() },
    drift: { value: offset },
    night: { value: night },
    overcast: { value: 0 },
    rain: { value: 0 },
    swell: { value: 1 },
    waterLight: { value: 1 },
    cloudCover: { value: profile?.clear.coverage??cover },
    cloudDensityBias: { value: profile?.clear.densityBias??0 },
    cloudFormationScale: { value: profile?.clear.formationScale??1 },
    transitionMist: {value:0},
    transitionTint: color(horizon),
    ...(fogProofBuild?{fogProofDiffuseOnly:{value:0}}:{}),
  }
  if(spatial){
    const values=mode=>{const p=profile?.[mode];return new T.Vector4(p?.coverage??cover,p?.densityBias??0,p?.formationScale??1,p?.skyOvercast??0)}
    Object.assign(uniforms,spatial.uniforms,{
      spatialSkyHeights:{value:new T.Vector2(...spatialProfile.layers.map(l=>l.height))},spatialSkySpeeds:{value:new T.Vector2(...spatialProfile.layers.map(l=>l.speed))},
      spatialSkyCumulus:{value:cumulusActive?1:0},spatialSkyComposition:{value:compositionActive?1:0},spatialSkyCumulusDetail:{value:cloudDetail},spatialSkyEdgeCells:{value:spatialProfile.edgeCells},spatialSkyRecipe:{value:profile?1:0},spatialSkyRecipeOvercast:{value:profile&&Object.hasOwn(profile.clear,'skyOvercast')?1:0},spatialSkyCover:{value:cover},
      spatialSkyClear:{value:values('clear')},spatialSkyFog:{value:values('fog')},spatialSkyRain:{value:values('rain')},spatialSkyStorm:{value:values('storm')},
      spatialSkyBaseColors:{value:Array.from({length:5},()=>new T.Color())},spatialSkyWarmColors:{value:Array.from({length:5},()=>new T.Color())},spatialSkyGreyColors:{value:Array.from({length:5},()=>new T.Color())},spatialSkyLightning:{value:new T.Color(0)},spatialSkySolar:{value:new T.Vector4(1,0,1,1)},spatialSkyStormLight:{value:stormProfile?.skyLight??1},
      spatialSkyPrecipitationRain:{value:new T.Vector2(1,1)},spatialSkyPrecipitationStorm:{value:new T.Vector2(1,1)},
    })
  }
  const sky = new T.Mesh(
    // A single triangle at the far depth. Reconstruct the same world ray
    // analytically, including off-centre projections and temporal jitter.
    new T.BufferGeometry().setAttribute(
      'position',
      new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    ),
    new T.ShaderMaterial({
      uniforms,
      ...(spatial?{defines:{SPATIAL_SKY:1,...(cumulusActive?{SPATIAL_SKY_CUMULUS:1}:{}) ,...(compositionActive?{SPATIAL_SKY_COMPOSITION:1}:{})}}:{}),
      depthWrite: false,
      vertexShader: `varying vec3 ray;
 void main(){
   vec2 slope=(position.xy+projectionMatrix[2].xy)/vec2(projectionMatrix[0].x,projectionMatrix[1].y);
   ray=transpose(mat3(viewMatrix))*vec3(slope,-1.);
   gl_Position=vec4(position.xy,1.,1.);
 }`,
      fragmentShader:
        atmosphere + '\n#ifdef ANGULAR_ATMOSPHERE\n' + fogSkySamplingGLSL + fogSkyTransferGLSL + layerFogGLSL + '\n#endif\n' +
        `
 varying vec3 ray;
 uniform float transitionMist;uniform vec3 transitionTint;
 ${fogProofBuild?'uniform float fogProofDiffuseOnly;':''}
 void main(){
 vec3 d=normalize(ray),visible=heavens(d,cameraPosition);
 ${fogProofBuild?'if(fogProofDiffuseOnly>.5)visible=heavensDiffuse(d,cameraPosition);':''}
 #ifdef ANGULAR_ATMOSPHERE
 if(fogSkyEnabled>.5)visible=mix(visible,fogSkySample(),infiniteFogFactor(cameraPosition,d));
 #endif
 gl_FragColor=vec4(mix(visible,transitionTint,transitionMist),1.);
 #include <colorspace_fragment>
 }`,
    }),
  )
  const beforeVisible=sky.material.onBeforeRender
  sky.material.onBeforeRender=function(renderer,renderScene,...args){
    beforeVisible.call(this,renderer,renderScene,...args)
    syncAngularAtmosphereVariant(this,renderScene)
    copyFogSkyVisibleUniforms(visible,renderScene)
    if(diagnostic)copyFogSkyUniforms(diagnostic,renderScene)
  }
  sky.material.userData.sky = true
  if(spatialProfile?.cumulus)sky.material.userData.spatialSkyCloudCapability={composition:!!spatialProfile.composition}
  sky.material.userData.transitionMist = true
  sky.name = name
  sky.userData.excludeReflection = true
  sky.frustumCulled = false
  sky.renderOrder = 100
  scene.add(sky)
  const unregister=registerAtmosphereUniforms(scene,{mist:uniforms.transitionMist,tint:uniforms.transitionTint})
  const fogRadiance=registerFogSkyRadiance(scene,sky.material,atmosphere,
    ()=>layerFogUniforms.layerFogShape.value.x>0&&layerFogUniforms.layerFogOptics.value.y>0,
    ()=>usesAngularAirlight(scene),
    withLegacyAtmosphereFallback)

  // Explicit environment replacement and eventual scene retirement use one
  // owner. The cloud volume is borrowed; only this dome, its optional local
  // projection and associated sky-capture owner are retired here.
  const dispose=ownSceneLease(scene,[sky.geometry,sky.material,...(spatial?[spatial.uniforms.spatialSkyField.value]:[])],()=>{
    let failed=false,failure
    const attempt=run=>{try{run()}catch(error){if(!failed){failed=true;failure=error}}}
    attempt(()=>fogRadiance.dispose());attempt(()=>spatial?.dispose());attempt(unregister)
    attempt(()=>scene.remove(sky));attempt(()=>sky.geometry.dispose());attempt(()=>sky.material.dispose())
    if(failed)throw failure
  })
  return {
    uniforms,
    cloudProfile:profile,
    stormAppearance:stormProfile,
    rainFogDensity:rainDensity,
    updateSpatialWeather:spatial?.update,
    dispose,
    animate(t) {
      uniforms.drift.value = offset + t * speed
    },
  }
}
