import {solarDirection} from './solar-orientation.js'
import {sampleCloudProfile,sampleStormAppearance,sampleRainFogDensity} from './cloud-profile.js'
import * as T from 'three'
import { random } from './physics.js'
import {updateSceneAtmosphere} from './atmosphere-runtime.js'

const rainCoverLimit=40
// Validate the climate observation before touching presentation state. Live
// climate channels are normalized; signed spatial transport remains signed.
// Dry standalone rainfall does not consume the other presentation fields.
const weatherUnit=x=>Number.isFinite(x)&&x>=0&&x<=1
// solarCycle emits signed sine/cosine coordinates, not angles in radians.
const solarUnit=x=>Number.isFinite(x)&&x>=-1&&x<=1
const weatherFloat=x=>Number.isFinite(x)&&Number.isFinite(Math.fround(x))
const scaledWeatherFloat=(x,scale)=>weatherFloat(x)&&weatherFloat(x*scale)
function validRainObservation(s,flash){
  if(!weatherUnit(s?.rain))return false
  if(s.rain<=.005)return true
  if(!weatherFloat(s.time)||!weatherUnit(s.day)||!weatherUnit(flash))return false
  return s.spatial
    ? scaledWeatherFloat(s.windTravelX,2.068)&&scaledWeatherFloat(s.windTravelZ,2.068)&&scaledWeatherFloat(s.windX,2.068)&&scaledWeatherFloat(s.windZ,2.068)
    : scaledWeatherFloat(s.windTravel,1.9)&&scaledWeatherFloat(s.wind,1.9)
}
function validWeatherObservation(s,flash){
  return validRainObservation(s,flash)&&weatherUnit(s.day)&&weatherUnit(s.twilight)&&weatherUnit(s.storm)&&weatherUnit(s.fog)&&
    weatherUnit(flash)&&(!s.spatial||weatherUnit(s.cloud))&&solarUnit(s.altitude)&&solarUnit(s.azimuth)&&
    weatherFloat(s.windTravel)&&weatherFloat(s.swell)&&s.swell>0
}

// Immutable pairs, in a wrapping volume centred on the eye. Drops travel in
// world space and use the existing depth buffer, including the water surface.
export function rainfall(scene, quality) {
  const count = [1400, 3000, 5400][quality],
    rng = random(7013)
  const points = new Float32Array(count * 6)
  for (let i = 0; i < points.length; i += 6) {
    const x = rng() * 24,
      y = rng() * 16,
      z = rng() * 24
    points.set([x, y, z, x, y, z], i)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(points, 3))
  const u = {
    travelXZ: { value: new T.Vector2() },
    time: { value: 0 },
    windXZ: { value: new T.Vector2(1.9,.817) },
    tint: { value: new T.Color() },
    amount: { value: 0 },
  }
  const drops = new T.LineSegments(
    geo,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: u,
      vertexShader: `
   uniform float time,amount;
   uniform vec2 travelXZ,windXZ;
   #ifdef RAIN_COVER
   uniform int coverCount;
   uniform vec4 coverCenter[${rainCoverLimit}];
   uniform vec2 coverExtent[${rainCoverLimit}];
   #endif
   varying float opacity;
   void main(){
    float rate=.81+.015*position.z;
    vec3 travel=vec3(travelXZ.x,-13.*time,travelXZ.y)*rate;
    vec3 speed=vec3(windXZ.x,-13.,windXZ.y)*rate;
    vec3 span=vec3(24.,16.,24.);
    vec3 p=mod(position+travel-cameraPosition,span)-.5*span;
    float end=float(gl_VertexID & 1);
    // Both endpoints share p. Outside the fade they contribute exactly
    // zero, so clip the complete line before rasterization and blending.
    float d2=dot(p,p);
    if(d2>=144. || d2<=.4225 || abs(p.y)>=8.){
      opacity=0.;
      gl_Position=vec4(2.,2.,2.,1.);
      return;
    }
    #ifdef RAIN_COVER
    // Test the lower tip for both endpoints. Roofs and floors cast a full
    // rain shadow. A crown has a porous silhouette with a softer edge.
    vec3 tip=p+speed*.019+cameraPosition;
    float porosity=fract(sin(dot(position.xz,vec2(17.31,43.73)))*4375.61);
    for(int i=0;i<coverCount;i++){
      vec4 cover=coverCenter[i];
      if(tip.y>=cover.y)continue;
      vec2 delta=abs(tip.xz-cover.xz)/coverExtent[i];
      bool blocked=cover.w>.5
        ? porosity < .94*(1.-smoothstep(.44,1.,length(delta)))
        : max(delta.x,delta.y)<=1.;
      if(blocked){
        opacity=0.;
        gl_Position=vec4(2.,2.,2.,1.);
        return;
      }
    }
    #endif
    float d=sqrt(d2);
    opacity=amount*(.12+.32*end)*smoothstep(.65,2.5,d)*(1.-smoothstep(5.,12.,d))*(1.-smoothstep(6.,8.,abs(p.y)));
    p+=speed*(.019*end);
    gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*p,1.);
   }`,
      fragmentShader: `
   uniform vec3 tint;
   varying float opacity;
   void main(){
    gl_FragColor=vec4(tint,opacity);
    #include <colorspace_fragment>
   }`,
    }),
  )
  drops.name = 'Rain'
  drops.visible = false
  drops.frustumCulled = false
  drops.userData.excludeReflection = true
  scene.add(drops)
  return (s, flash, cover) => {
    if(!validRainObservation(s,flash))throw new RangeError('Invalid rain observation')
    // Hosts with no shelter geometry keep the original, smaller uniform
    // block. Compile the roof/canopy variant only on explicit opt-in.
    if(cover&&!u.coverCount){
      u.coverCount={value:0}
      u.coverCenter={value:Array.from({length:rainCoverLimit},()=>new T.Vector4())}
      u.coverExtent={value:Array.from({length:rainCoverLimit},()=>new T.Vector2())}
      drops.material.defines.RAIN_COVER=1
      drops.material.needsUpdate=true
    }
    drops.visible = s.rain > 0.005
    if (!drops.visible) return
    const coverCount=Math.min(cover?.length??0,rainCoverLimit)
    if(u.coverCount)u.coverCount.value=coverCount
    for(let i=0;i<coverCount;i++){
      const {x,y,z,halfX,halfZ,foliage}=cover[i]
      u.coverCenter.value[i].set(x,y,z,foliage?1:0)
      u.coverExtent.value[i].set(halfX,halfZ)
    }
    u.time.value = s.time
    if(s.spatial){
      u.travelXZ.value.set(s.windTravelX*2.068,s.windTravelZ*2.068)
      u.windXZ.value.set(s.windX*2.068,s.windZ*2.068)
    }else{
      u.travelXZ.value.set(s.windTravel*1.9,s.windTravel*.817)
      u.windXZ.value.set(s.wind*1.9,s.wind*.817)
    }
    u.amount.value = Math.sqrt(s.rain)
    u.tint.value.setRGB(0.52, 0.72, 0.9).multiplyScalar(0.52 + 0.45 * s.day + flash)
    geo.setDrawRange(0, 2 * Math.ceil(count * u.amount.value))
  }
}

const color = (hex) => new T.Color(hex)
const night = {
  pole: 0x050f26,
  horizon: 0x426887,
  cloudDark: 0x0b152a,
  cloudLight: 0x486182,
  glow: 0xd7eeff,
}
const noon = {
  pole: 0x386fb4,
  horizon: 0xc2e2ee,
  cloudDark: 0x61789b,
  cloudLight: 0xfff9ee,
  glow: 0xffefc1,
}
const sunset = {
  pole: 0x403c65,
  horizon: 0xff9b60,
  cloudDark: 0x543654,
  cloudLight: 0xffac83,
  glow: 0xffb665,
}
const overcast = {
  pole: 0x414f66,
  horizon: 0x95aab8,
  cloudDark: 0x273348,
  cloudLight: 0x97afbb,
  glow: 0xa7cbf9,
}
const moonlight = color(0xa3caff),
  amber = color(0xff9d57),
  haze = color(0xb2c9da),
  white = color(0xcde6ff)
const sunLight = color(0xffebc8),
  ambient = color(0xbad8fa),
  darkFog = color(0x203751)

// Optional radiance calibration, independent from climate, geometry,
// post-processing and the legacy sky palette. All channels are relative to
// historical night radiance; full solar altitude is exactly neutral.
const nightChannels=['direct','ambient','fill','sky','fog','water']
const nightKeys=['version',...nightChannels,'solarElevationExponent','diffuseElevation']
export function defineNightLighting(profile){
  if(profile===undefined)return undefined
  if(!profile||Object.getPrototypeOf(profile)!==Object.prototype||Object.keys(profile).length!==nightKeys.length||nightKeys.some(k=>!Object.hasOwn(profile,k))||profile.version!==1||
    [...nightChannels,'diffuseElevation'].some(k=>!Number.isFinite(profile[k])||profile[k]<0||profile[k]>1)||
    !Number.isFinite(profile.solarElevationExponent)||profile.solarElevationExponent<0||profile.solarElevationExponent>2)throw RangeError('Invalid night lighting profile')
  return Object.freeze({...profile})
}
function nightLightingSample(profile,day,altitude,out){
  for(const key of nightChannels)out[key]=profile?T.MathUtils.lerp(profile[key],1,day):1
  if(profile){
    const elevation=Math.max(0,altitude)
    // The directional moon already has its own visibility ramp. Solar
    // irradiance follows positive elevation, with a tunable stylized curve.
    if(altitude>0)out.direct*=T.MathUtils.lerp(1,elevation**profile.solarElevationExponent,day)
    const diffuse=T.MathUtils.lerp(1,1-profile.diffuseElevation*(1-Math.sqrt(elevation)),day)
    out.ambient*=diffuse;out.fill*=diffuse
  }
  return out
}

// Optional precipitation radiance and aerosol response. The input is
// the existing local continuous rain/storm state, never the requested mode.
// Sun/moon direction, local lights, weather clock and additive flashes are
// independent. Daylight scales radiance, precipitation scales fog density.
const precipitationChannels=['direct','ambient','fill','sky','fog','water','fogDensity']
const precipitationRadiance=precipitationChannels.filter(k=>k!=='fogDensity')
export function definePrecipitationLighting(profile){
  if(profile===undefined)return undefined
  const strict=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))
  const hasNight=!!profile&&Object.hasOwn(profile,'night')
  const pair=(value,channels)=>strict(value,['rain','storm'])&&
    [value.rain,value.storm].every(p=>strict(p,channels)&&channels.every(k=>Number.isFinite(p[k])&&(k==='fogDensity'?p[k]>=1&&p[k]<=1.5:p[k]>=0&&p[k]<=1)))&&
    !channels.some(k=>k==='fogDensity'?value.storm[k]<value.rain[k]:value.storm[k]>value.rain[k])
  if(!strict(profile,hasNight?['version','rain','storm','night']:['version','rain','storm'])||profile.version!==1||
    !pair({rain:profile.rain,storm:profile.storm},precipitationChannels)||
    (hasNight&&!pair(profile.night,precipitationRadiance)))throw RangeError('Invalid precipitation lighting profile')
  const freezePair=value=>Object.freeze({rain:Object.freeze({...value.rain}),storm:Object.freeze({...value.storm})})
  return Object.freeze({version:1,...freezePair(profile),...(hasNight?{night:freezePair(profile.night)}:{})})
}
function precipitationLightingSample(profile,s,out){
  const rain=T.MathUtils.smoothstep(s.rain,0,.58)
  const storm=T.MathUtils.smoothstep(Math.max(s.storm,(s.rain-.58)/.42),0,1)
  const sample=(p,k)=>p?T.MathUtils.lerp(T.MathUtils.lerp(1,p.rain[k],rain),p.storm[k],storm):1
  for(const key of precipitationChannels){
    const daylight=sample(profile,key)
    // Clouds already hide the native moon disk and modulate solar
    // visibility. An optional night grade removes residual diffuse/sky
    // radiance under actual precipitation, independently of fog density.
    // The original day-only profile and completely dry moon are neutral.
    out[key]=key==='fogDensity'?daylight:T.MathUtils.lerp(sample(profile?.night,key),daylight,s.day)
  }
  return out
}

// Optional low-sun aerosol radiance. Fog's opacity still represents optical
// depth; its scattered-light radiance must not be treated as a lit white
// surface. The same normalized solar elevation and day transition already
// drive sky and ground lighting. Night (day=0) and high sun remain neutral;
// authored haze can stay colored without a hard hour or camera-dependent cap.
export function defineFogRadiance(profile){
  if(profile===undefined)return undefined
  const keys=['version','lowSunAttenuation','recoveryElevation','matchSkyEnvelope']
  if(!profile||Object.getPrototypeOf(profile)!==Object.prototype||Object.keys(profile).length!==keys.length||
    !keys.every(k=>Object.hasOwn(profile,k))||profile.version!==1||
    !Number.isFinite(profile.lowSunAttenuation)||profile.lowSunAttenuation<0||profile.lowSunAttenuation>1||
    !Number.isFinite(profile.recoveryElevation)||profile.recoveryElevation<=0||profile.recoveryElevation>1||
    typeof profile.matchSkyEnvelope!=='boolean')throw new RangeError('Invalid fog radiance profile')
  return Object.freeze({...profile})
}
const lowSunTransition=(profile,day,altitude)=>profile?day*(1-T.MathUtils.smoothstep(Math.max(0,altitude),0,profile.recoveryElevation)):0
export function fogSolarRadiance(profile,day,altitude){
  return profile?1-profile.lowSunAttenuation*lowSunTransition(profile,day,altitude):1
}

// Capture the authored palette once. All consumers keep their uniform
// references (notably the reflection, water and volumetric passes).
export function weather(
  scene,
  { sky, rig, quality = 1, nightPalette = false, fill, flashes = true, nightLighting, precipitationLighting, fogRadiance },
) {
  if (
    !scene.fog?.isFogExp2 ||
    !sky?.uniforms?.rain ||
    !rig?.hemisphere ||
    ![0, 1, 2].includes(quality)
  )
    throw new TypeError('Expected atmosphere, daylight, exponential fog and quality 0..2')
  const nightProfile=defineNightLighting(nightLighting),nightScale={}
  const fogProfile=defineFogRadiance(fogRadiance)
  const precipitationProfile=definePrecipitationLighting(precipitationLighting),precipitationScale={}
  const u = sky.uniforms,
    sun = rig.sun,
    hemi = rig.hemisphere,
    mist = rig.uniforms.solarTint.value
  const baseFog = scene.fog.color.clone(),
    density = scene.fog.density
  const power = sun.intensity,
    soft = hemi.intensity,
    side = fill?.intensity
  const strength = rig.strength
  const baseColor = sun.color.clone(),
    baseHemi = hemi.color.clone(),
    baseGround = hemi.groundColor.clone(),
    baseCover = u.cloudCover.value
  const cloudProfile=sky.cloudProfile,formation={},stormAppearance=sky.stormAppearance,stormOptics={}
  const palette = Object.keys(noon).map((key) => {
    const dest = u[key].value,
      base = dest.clone()
    return {
      dest,
      day: nightPalette ? color(noon[key]) : base,
      night: nightPalette ? base : color(night[key]),
      warm: color(sunset[key]),
      grey: color(overcast[key]),
    }
  })
  const rain = rainfall(scene, quality)
  const grey = new T.Color(),
    lightning = new T.Color()
  const axis = Math.atan2(u.starDir.value.x, -u.starDir.value.z)
  const fogDay = nightPalette ? color(0xa1bdce) : baseFog
  return (s,spatialSkySource,rainCover) => {
    const flash = flashes ? s?.flash : 0
    if(!validWeatherObservation(s,flash))throw new RangeError('Invalid weather observation')
    sky.updateSpatialWeather?.(spatialSkySource)
    const { day, twilight, storm, fog } = s
    nightLightingSample(nightProfile,day,s.altitude,nightScale)
    precipitationLightingSample(precipitationProfile,s,precipitationScale)
    const baseCloud = Math.min(1, s.rain * 0.69 + fog * 0.48 + storm * 0.15)
    const cloud = s.spatial ? s.cloud : baseCloud
    const regionalCloud=Math.max(0,cloud-baseCloud)
    const warmth = twilight * (1 - cloud)
    if(cloudProfile)sampleCloudProfile(cloudProfile,s,formation)
    const skyCloud=cloudProfile?Math.min(1,formation.skyOvercast+regionalCloud):cloud
    const skyWarmth=twilight*(1-skyCloud)
    sampleStormAppearance(stormAppearance,storm,stormOptics)
    const direction=solarDirection(axis,s.altitude,s.azimuth)
    const visibility = T.MathUtils.smoothstep(Math.abs(s.altitude), 0, 0.19)
    u.starDir.value.set(...direction).normalize()
    u.night.value = (1 - day) * (1 - skyCloud)
    if(cloudProfile){
      u.cloudCover.value=Math.min(1,formation.coverage+regionalCloud)
      u.cloudDensityBias.value=formation.densityBias
      u.cloudFormationScale.value=formation.formationScale
    }else u.cloudCover.value = baseCover + (1 - baseCover) * cloud
    u.overcast.value = skyCloud
    u.rain.value = s.rain
    u.swell.value = s.swell
    u.waterLight.value =
      (nightPalette ? 1 + day * 0.65 : 0.34 + 0.66 * day) * (1 - cloud * 0.37)*nightScale.water*precipitationScale.water + flash * 0.67
    sky.animate(s.windTravel)
    lightning.copy(white).multiplyScalar(flash * 0.46)
    if(u.spatialSkySolar){
      u.spatialSkySolar.value.set(day,twilight,visibility,nightScale.sky)
      u.spatialSkyLightning.value.copy(lightning)
      if(precipitationProfile){
        // Solar time is global. Mix the authored day/night coefficients here,
        // then sample rain and storm along each ray in the directional sky.
        // This is algebraically identical to precipitationLightingSample at
        // the same location, without extra field or volume texture reads.
        const blendRadiance=(kind,key)=>T.MathUtils.lerp(precipitationProfile.night?.[kind][key]??1,precipitationProfile[kind][key],day)
        u.spatialSkyPrecipitationRain.value.set(blendRadiance('rain','sky'),blendRadiance('rain','direct'))
        u.spatialSkyPrecipitationStorm.value.set(blendRadiance('storm','sky'),blendRadiance('storm','direct'))
      }
    }
    for (let index=0;index<palette.length;index++) {
      const p=palette[index]
      grey.copy(p.grey).multiplyScalar(0.19 + 0.81 * day)
      if(u.spatialSkyBaseColors){
        u.spatialSkyBaseColors.value[index].copy(p.night).lerp(p.day,day)
        u.spatialSkyWarmColors.value[index].copy(p.warm)
        u.spatialSkyGreyColors.value[index].copy(grey)
      }
      p.dest
        .copy(p.night)
        .lerp(p.day, day)
        .lerp(p.warm, skyWarmth * 0.9)
        .lerp(grey, skyCloud)
        .multiplyScalar(stormOptics.skyLight)
      // Preserve the real moon disk/halo source and lightning radiance.
      if(p.dest!==u.glow.value)p.dest.multiplyScalar(nightScale.sky*precipitationScale.sky)
      else p.dest.multiplyScalar(precipitationScale.direct)
      p.dest.add(lightning)
    }
    u.glow.value.multiplyScalar(visibility * (1 - skyCloud * 0.93))
    // Match the local sky optical envelope, not an independent warm/cloud
    // choice. Regional sky rays retain their own direction-dependent field.
    // Keep the already approved night and high-sun grades exact; match
    // the shared optical envelope continuously through the low-sun phase.
    // Native A/B can disable just this optional recipe in an already live
    // scene. Production builds erase the diagnostic branch.
    const activeFog=typeof __TEST__!=='undefined'&&__TEST__&&globalThis.__fogRadianceOriginal===true?undefined:fogProfile
    const fogTone=activeFog?.matchSkyEnvelope?lowSunTransition(activeFog,day,s.altitude):0
    const fogWarmth=T.MathUtils.lerp(warmth,skyWarmth,fogTone)
    const fogCloud=T.MathUtils.lerp(cloud,skyCloud,fogTone)
    scene.fog.color
      .copy(nightPalette ? baseFog : darkFog)
      .lerp(fogDay, day)
      .lerp(amber, fogWarmth * 0.56)
    grey.copy(haze).multiplyScalar(0.18 + 0.64 * day)
    scene.fog.color.lerp(grey, fogCloud).multiplyScalar(stormOptics.fogLight*nightScale.fog*precipitationScale.fog*fogSolarRadiance(activeFog,day,s.altitude)).add(lightning.multiplyScalar(0.46))
    updateSceneAtmosphere(scene,{density:density*(1+fog*2.25+s.rain*.42)*stormOptics.fogDensity*sampleRainFogDensity(sky.rainFogDensity,s)*precipitationScale.fogDensity,time:s.windTravel,fogAmount:fog})
    u.horizon.value.lerp(scene.fog.color, Math.min(1, fog + 0.68 * s.rain))
    u.pole.value.lerp(scene.fog.color, 0.67 * fog)
    u.cloudLight.value.lerp(scene.fog.color, 0.75 * fog)
    u.cloudDark.value.lerp(scene.fog.color, 0.65 * fog)
    const light = (0.44 + 0.56 * day) * (1 - cloud * 0.78) * visibility*nightScale.direct*precipitationScale.direct
    sun.color
      .copy(nightPalette ? baseColor : moonlight)
      .lerp(nightPalette ? sunLight : baseColor, day)
      .lerp(amber, warmth)
    sun.intensity = power * (light + flash * 0.73)
    hemi.color
      .copy(moonlight)
      .lerp(nightPalette ? ambient : baseHemi, day)
      .lerp(white, cloud * 0.55)
    hemi.groundColor
      .copy(baseGround)
      .lerp(scene.fog.color, 0.09 + 0.1 * cloud)
      .multiplyScalar(1 - 0.22 * s.rain)
    hemi.intensity = soft * ((0.66 + day * 0.34 + cloud * 0.19)*stormOptics.ambientLight*nightScale.ambient*precipitationScale.ambient + flash * 1.35)
    mist.copy(sun.color).multiplyScalar(strength * (light * (1 + 0.5 * fog) + flash * 0.24))
    if (fill) fill.intensity = side * (0.6 + 0.4 * day) * (1 - cloud * 0.63)*nightScale.fill*precipitationScale.fill
    rain(s, flash, rainCover)
  }
}
