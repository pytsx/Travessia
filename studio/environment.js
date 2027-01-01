import * as T from '@travessia/engine/three'
import {surfaceBakeCache} from '@travessia/engine/pbr-surfaces'
import {proceduralTerrainMaterial} from '@travessia/engine/procedural-terrain'
import { worldClimate,environment } from '@travessia/engine'
import { atmosphereDome, volume, sceneLighting, terrainBlendMaterial, wetFinish, defineCloudProfile, defineStormAppearance, defineRainFogDensity } from '@travessia/engine/graphics'

// Authored data only; old v1 documents retain the lab grid.
export const environmentDefaults=Object.freeze({mode:'lab',weather:'clear',hour:10,ground:0x657949,hdr:false,surface:'plain',surfaceScale:5,surfaceBump:.19,surfaceFinish:'legacy'})
export const environmentModes=Object.freeze(['lab','outdoor'])
export const weatherModes=Object.freeze(['auto','clear','rain','storm','fog'])
export function validateEnvironment(value){
  if(value===undefined)return
  if(!value||typeof value!=='object'||Array.isArray(value)||
    Object.keys(value).some(k=>!Object.hasOwn(environmentDefaults,k)&&!['cloudProfile','stormAppearance','rainFogDensity','materialResponse','windBearing'].includes(k))||
    (value.windBearing!==undefined&&(!Number.isFinite(value.windBearing)||value.windBearing<0||value.windBearing>=360))||
    !environmentModes.includes(value.mode)||!weatherModes.includes(value.weather)||
    !Number.isFinite(value.hour)||value.hour<0||value.hour>=24||
    !Number.isInteger(value.ground)||value.ground<0||value.ground>0xffffff||
    typeof value.hdr!=='boolean'||
    (value.materialResponse!==undefined&&typeof value.materialResponse!=='boolean')||
    (value.surface!==undefined&&!['plain','forest','rocky','procedural'].includes(value.surface))||
    (value.surfaceFinish!==undefined&&!['legacy','mapped'].includes(value.surfaceFinish))||
    (value.surfaceScale!==undefined&&(!Number.isFinite(value.surfaceScale)||value.surfaceScale<1||value.surfaceScale>12))||
    (value.surfaceBump!==undefined&&(!Number.isFinite(value.surfaceBump)||value.surfaceBump<0||value.surfaceBump>.3)))throw Error('Ambiente inválido. Confira clima, hora, material e HDR.')
  try{
    if(value.cloudProfile!==undefined)defineCloudProfile(value.cloudProfile)
    if(value.stormAppearance!==undefined)defineStormAppearance(value.stormAppearance)
    if(value.rainFogDensity!==undefined)defineRainFogDensity(value.rainFogDensity)
  }catch{throw Error('Confira cobertura, densidade, escala e luz do perfil de nuvens.')}
}
export function environmentValues(doc){return {...environmentDefaults,...doc.environment}}
// Delegate retention and drying to the same receiver used by gameplay.
// Preserve the original facade (including spatial queries and checkpoints).
export function studioSurfaceWeather(clock,enabled){
  if(!enabled||!clock)return clock
  const initialWet=clock.restoredMaterialWet
  const receiver=environment(initialWet===undefined?{}:{initialWet})
  if(initialWet===undefined)receiver.update(2.4,clock.state.rain)
  const view=Object.create(clock)
  Object.defineProperty(view,'wet',{get:()=>receiver.wet})
  // Only the non-spatial optical receiver owns this retained wetness.
  // Ecology/Genesis surfaces consume the sampled habitat's own moisture.
  if(typeof clock.sampleAt!=='function'&&typeof clock.checkpoint==='function')
    view.checkpoint=()=>({...clock.checkpoint(),materialWet:receiver.wet})
  view.advance=time=>{
    const prev=clock.state.time,state=clock.advance(time)
    receiver.update(state.time-prev,state.rain)
    return state
  }
  return view
}
const outdoorProfile=Object.freeze({
  quality:1,span:48,range:34,
  fog:{color:0xa1bdce,density:.016,layer:{height:34,variation:.10,frequency:.035,strength:.82}},
  sunlight:{color:0xffebc8,intensity:2.7,fill:0xbad8fa,ground:0x50514a,ambient:1.15,strength:.22},
  rim:{color:0xc4dffc,intensity:.25,position:[-8,14,6]},
})
const settledTime=2.4
function validMaterialWet(doc,values,sky){
  const wet=sky?.materialWet
  return wet===undefined||!doc.ecology&&values.materialResponse===true&&Number.isFinite(wet)&&wet>=0&&wet<=1
}
// A non-spatial clock is a native checkpoint, distinct from the spatial
// envelope used by ecology. Validate it at the same boundary as the saved
// player pose; the engine deliberately falls back on malformed checkpoints.
const finiteTime=v=>Number.isFinite(v)&&v>=0&&v<=1e9
const unit=v=>Number.isFinite(v)&&v>=0&&v<=1
const signedTravel=v=>Number.isFinite(v)&&Math.abs(v)<=1e9
function validBaseWeatherCheckpoint(sky,values){
  return sky?.version===1&&finiteTime(sky.time)&&finiteTime(sky.windTravel)&&sky.mode===values.weather&&
    (sky.transition===null||finiteTime(sky.transition)&&sky.transition<=sky.time)&&
    (sky.skip===null||finiteTime(sky.skip)&&sky.skip<=sky.time)&&
    [sky.from,sky.to].every(signedTravel)&&
    (sky.source===null||Array.isArray(sky.source)&&sky.source.length===3&&sky.source.every(unit))
}
export function validStudioWeatherCheckpoint(doc,time,sky){
  const values=environmentValues(doc)
  return values.mode==='outdoor'&&!doc.ecology&&finiteTime(time)&&validMaterialWet(doc,values,sky)&&
    validBaseWeatherCheckpoint(sky,values)&&sky.time===time+settledTime
}
// Spatial worlds write both clocks from the same settled simulation visit.
// Keep their fractional values intact: neither is an integer frame counter.
// Reject an invalid envelope before worldClimate can silently restart only
// the native clock or spatial transport while retaining old ecology.
export function validStudioSpatialWeatherCheckpoint(doc,elapsed,sky){
  const values=environmentValues(doc)
  return values.mode==='outdoor'&&!!doc.ecology&&finiteTime(elapsed)&&sky?.version===1&&
    validMaterialWet(doc,values,sky)&&validBaseWeatherCheckpoint(sky.base,values)&&sky.base.time===elapsed&&
    [sky.from,sky.target].every(unit)&&
    (sky.transition===null||finiteTime(sky.transition)&&sky.transition<=sky.base.time)&&
    [sky.windTravelX,sky.windTravelZ].every(signedTravel)
}
// The fixed-tick host owns this clock; weather, water and movement merely
// consume its state. Initial settled weather matches the original Lab.
export function studioClimate(doc,spec,origin,weather){
  const values=environmentValues(doc)
  if(values.mode!=='outdoor')return undefined
  if(!validMaterialWet(doc,values,weather?.sky))throw Error('Estado de material do ambiente inválido.')
  const resume=origin&&weather?.sky,offset=resume?weather.elapsed:0
  const native=!origin&&weather?.sky!==undefined?weather.sky:undefined
  if(origin&&weather?.sky!==undefined&&!validStudioSpatialWeatherCheckpoint(doc,weather.elapsed,weather.sky))throw Error('Relógio do ambiente inválido.')
  if(native!==undefined&&!validStudioWeatherCheckpoint(doc,weather.time,native))throw Error('Relógio do ambiente inválido.')
  const clock=worldClimate({...spec.world,seed:doc.voxelTerrain?.recipe.seed??doc.terrainProfile?.seed??doc.seed,hour:values.hour,weather:values.weather,daySeconds:3600,
    ...(native!==undefined?{checkpoint:native}:{}),
    ...(origin?{climatology:origin.recipe}:{})},origin?{spatial:{seed:origin.recipe.seed,windBearing:values.windBearing,size:32,cell:10,frontProfile:'coherent-v1',...(resume?{checkpoint:resume,phaseTime:offset}:{})}}:{})
  if(!resume&&native===undefined){
    clock.update(settledTime)
    // Older campaign saves contain the clock time but not its accumulated
    // wind. Replay ordinary short visits at the original fixed step. For
    // longer imports, sample a bounded set across their missing history
    // instead of a giant final-wind jump or an unbounded catch-up.
    if(!origin&&Number.isFinite(weather?.time)&&weather.time>0){
      const dt=1/60,maxSteps=10000,steps=Math.round(weather.time/dt)
      if(steps<=maxSteps){
        let t=0
        for(let i=0;i<steps;i++){
          t+=dt
          if(t>=weather.time)break
          clock.update(t+settledTime)
        }
      }else for(let i=1;i<maxSteps;i++)clock.update(weather.time*i/maxSteps+settledTime)
      clock.update(weather.time+settledTime)
    }
  }
  return {get state(){return clock.state},sampleAt:clock.sampleAt,checkpoint:clock.checkpoint,
    ...(native?.materialWet!==undefined?{restoredMaterialWet:native.materialWet}:{}),
    get elapsed(){return clock.fieldTime},advance(time){return clock.update(resume?Math.max(0,time-(weather.time??0)):time+settledTime)}}
}
let terrainCache
function livingMaterial(doc,extent,uvMeters){
  const layer=(substrate,color,accent,widthMm,depthMm,porosity)=>({
    preset:substrate,color,accent,relief:.74,morphology:{version:2,substrate,widthMm,depthMm,porosity,
      coat:{kind:'moss',coverage:.96,thicknessMm:11}}})
  const recipe={seed:doc.ecology.seed,frequencies:[.71,.83,.68].map(k=>Math.min(8,k*uvMeters)),layers:{
    soil:layer('soil','#696039','#c6b578',39,16,.74),
    trail:layer('soil','#806142','#dac394',48,12,.59),
    rock:layer('stone','#69645b','#b6b5a3',210,30,.32)}}
  // Keep regional moisture and colony history when selecting a substrate.
  const surface=doc.environment.surface
  if(surface==='forest')recipe.layers.soil=layer('soil','#3a4326','#92a453',52,21,.86)
  if(surface==='rocky')recipe.layers.soil=layer('stone','#66605a','#c3bba3',146,44,.38)
  const cellM=Math.max(1,Math.ceil(extent/29))
  return {recipe,bakeCache:terrainCache??=surfaceBakeCache(),regionalWetness:{cellM,uvMeters,living:true,formationAt:()=>0,
    bounds:{minX:-extent,minZ:-extent,maxX:extent,maxZ:extent}}}
}
function livingProjection(env,cell){
  return {get tick(){return env.revision*15},sampleAt(x,z){
    return {ix:Math.floor(x/cell),iz:Math.floor(z/cell),tick:this.tick,
      moisture:env.sample('moisture',x,z),colonization:env.sample('moss',x,z),
      cover:env.sample('cover',x,z),sediment:env.sample('sediment',x,z)}
  }}
}
export function createOutdoorEnvironment(scene,spec,doc,textures,extent){
  const values=environmentValues(doc)
  const clouds=volume()
  const sky=atmosphereDome(scene,{clouds,cloudProfile:values.cloudProfile,
    stormAppearance:values.stormAppearance,rainFogDensity:values.rainFogDensity,pole:0x386fb4,horizon:0xc2e2ee,glow:0xffefc1,cloudDark:0x61789b,cloudLight:0xfff9ee,starDir:[.4,.8,-.44],cover:.72})
  const previousChildren=new Set(scene.children)
  const {rig,applyWeather}=sceneLighting(scene,outdoorProfile,{sky,quality:spec.visuals.quality,
    incrementalShadows:true,reflections:{version:1,maxCaptures:1,reuse:2,specular:true}})
  // Owned additions only; never dispose authored scene objects.
  const owned=scene.children.filter(o=>!previousChildren.has(o)&&o!==rig.sun&&o!==rig.hemisphere)
  const mapped=['forest','rocky'].includes(values.surface)&&values.surfaceFinish==='mapped'
  let projected,port
  const living=doc.ecology&&!doc.voxelTerrain?livingMaterial(doc,extent,values.surfaceScale):null
  const procedural=(living||values.surface==='procedural')?proceduralTerrainMaterial({
    recipe:{seed:(doc.terrainProfile?.seed??doc.seed)>>>0},...living,quality:spec.visuals.quality,
    color:values.ground,bumpScale:values.surfaceBump}):null
  const material=procedural?.material??(values.surface==='plain'?new T.MeshStandardMaterial({color:values.ground,roughness:.92}):
    terrainBlendMaterial({tile:textures?.[values.surface],rock:textures?.moss,trail:textures?.rocky,
      bumpScale:values.surfaceBump,color:values.ground,detail:mapped?{normal:true,roughness:true}:null}))
  const wet=mapped?wetFinish(material):null
  procedural?.setMaterialResponse?.(values.materialResponse===true)
  return {
    material, sky:sky.uniforms,
    get procedural(){return procedural?{maps:procedural.maps.length,bytes:procedural.bytes,wetness:procedural.wetness}:null},
    update(time,state,env){
      if(!state)throw Error('Missing Studio simulation climate')
      applyWeather(state)
      wet?.(state.rain)
      if(procedural)procedural.setWetness(state.rain)
      if(living&&env){
        if(projected!==env){projected=env;port=livingProjection(env,living.regionalWetness.cellM)}
        procedural.setRegionalMoisture(port)
      }
      rig.update(time)
      return state
    },
    invalidate:()=>rig.invalidate(),
    dispose(){
      rig.dispose()
      sky.dispose()
      clouds.dispose()
      for(const o of owned){scene.remove(o);o.geometry?.dispose();o.material?.dispose();o.dispose?.()}
      if(procedural)procedural.release();else material.dispose()
    },
  }
}
