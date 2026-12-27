import * as T from 'three'
import { random } from './physics.js'
import { defineCloudProfile,defineStormAppearance,defineRainFogDensity } from './cloud-profile.js'
import {registerAtmosphereUniforms} from './atmosphere-visibility.js'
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
vec3 heavens(vec3 d){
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
 if(night>0.){
 float dots=mistNoise(d*3.7);
 sky+=vec3(.72,.88,1.)*smoothstep(.891,.994,dots)*night;
 }
 sky=mix(sky,color,cloudCover*cover*(.95-.38*disk));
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
  },
) {
  const profile=cloudProfile===undefined?undefined:defineCloudProfile(cloudProfile)
  const stormProfile=stormAppearance===undefined?undefined:defineStormAppearance(stormAppearance)
  const rainDensity=rainFogDensity===undefined?undefined:defineRainFogDensity(rainFogDensity)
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
  const sky = new T.Mesh(
    // A single triangle at the far depth. Reconstruct the same world ray
    // analytically, including off-centre projections and temporal jitter.
    new T.BufferGeometry().setAttribute(
      'position',
      new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
    ),
    new T.ShaderMaterial({
      uniforms,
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
 void main(){gl_FragColor=vec4(mix(heavens(normalize(ray)),transitionTint,transitionMist),1.);
 #include <colorspace_fragment>
 }`,
    }),
  )
  sky.material.userData.sky = true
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
    dispose(){unregister();scene.remove(sky);sky.geometry.dispose();sky.material.dispose()},
    animate(t) {
      uniforms.drift.value = offset + t * speed
    },
  }
}
