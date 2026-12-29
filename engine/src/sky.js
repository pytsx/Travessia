import * as T from 'three'
import { random } from './physics.js'
import { defineCloudProfile,defineStormAppearance,defineRainFogDensity } from './cloud-profile.js'
import {registerAtmosphereUniforms} from './atmosphere-visibility.js'
import {defineSpatialSky,createSpatialSkyMap,DEFAULT_CLOUD_PREFERENCE} from './spatial-sky.js'
import {spatialSkyGLSL} from './spatial-sky-glsl.js'
import {ownSceneLease} from './meshes.js'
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
export const atmosphere = `
uniform highp sampler3D clouds;
uniform vec3 pole,horizon,glow,cloudLight,cloudDark,starDir;
uniform float drift,night,cloudCover,overcast,cloudDensityBias,cloudFormationScale;
float mistNoise(vec3 x){return textureLod(clouds,x,0.).r;}
// Direct stellar radiance is extinguished through the actual cloud column.
// The diffuse colour blend intentionally stays soft; it is not the clear
// line-of-sight fraction for distant point sources. Reuse its optical alpha
// before artistic layer/disk multipliers, with bounded optical extinction.
float stellarCloudTransmission(float lowOpacity,float highOpacity){
 float t=(1.-clamp(lowOpacity,0.,1.))*(1.-clamp(highOpacity,0.,1.));
 t*=t;t*=t;return t*t;
}
${spatialSkyGLSL}
vec3 heavens(vec3 d,vec3 origin){
 #ifdef SPATIAL_SKY
 if(spatialSkyEnabled>.5)return spatialHeavens(d,origin);
 #endif
 if(d.y<=-.04)return horizon;
 float h=max(0.,d.y);
 float mu=max(0.,dot(d,starDir));
 vec3 sky=mix(horizon,pole,1.-exp(-h*3.1));
 sky+=glow*(.28*pow(mu,7.)+.76*pow(mu,70.));
 float disk=smoothstep(.99855,.99883,mu);
 if(disk>0.)sky+=disk*glow*(1.55+.7*mistNoise(d*2.9));
 // Scale changes the angular formation, not the fixed-clock wind offset.
 // Fallback 1 supports older sky uniform consumers with no cloud profile.
 float formation=cloudFormationScale>0.?cloudFormationScale:1.;
 vec3 p=d*vec3(.091,.052,.091)/(h+.27)*formation+vec3(drift,.24,drift*.4);
 float layer=mistNoise(p)*.52+mistNoise(p*2.13)*.255+mistNoise(p*4.5)*.13+mistNoise(p*9.8)*.065+mistNoise(p*21.)*.03;
 layer+=cloudDensityBias;
 float cover=smoothstep(.37,.67,layer+.23*overcast);
 float rim=smoothstep(.34,.56,layer)*(1.-smoothstep(.5,.77,layer));
 vec3 color=mix(cloudLight,cloudDark,smoothstep(.36,.74,layer));
 color+=glow*rim*(.12+pow(mu,4.)*.83);
 sky=mix(sky,color,cloudCover*cover*(.95-.38*disk));
 float stars=night*stellarCloudTransmission(cloudCover*cover,0.);
 if(stars>0.){
 float dots=mistNoise(d*3.7);
 sky+=vec3(.72,.88,1.)*smoothstep(.891,.994,dots)*stars;
 }
 return mix(horizon,sky,smoothstep(-.04,.23,d.y));
}`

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
  const uniforms = {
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
    ownSceneLease(scene,[spatial.uniforms.spatialSkyField.value],()=>spatial.dispose())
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
        atmosphere +
        `
 varying vec3 ray;
 uniform float transitionMist;uniform vec3 transitionTint;
 void main(){gl_FragColor=vec4(mix(heavens(normalize(ray),cameraPosition),transitionTint,transitionMist),1.);
 #include <colorspace_fragment>
 }`,
    }),
  )
  sky.material.userData.sky = true
  if(spatialProfile?.cumulus)sky.material.userData.spatialSkyCloudCapability={composition:!!spatialProfile.composition}
  sky.material.userData.transitionMist = true
  sky.name = name
  sky.userData.excludeReflection = true
  sky.frustumCulled = false
  sky.renderOrder = 100
  scene.add(sky)
  const unregister=registerAtmosphereUniforms(scene,{mist:uniforms.transitionMist,tint:uniforms.transitionTint})

  return {
    uniforms,
    cloudProfile:profile,
    stormAppearance:stormProfile,
    rainFogDensity:rainDensity,
    updateSpatialWeather:spatial?.update,
    dispose(){spatial?.dispose();unregister();scene.remove(sky);sky.geometry.dispose();sky.material.dispose()},
    animate(t) {
      uniforms.drift.value = offset + t * speed
    },
  }
}
