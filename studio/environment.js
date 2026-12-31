import * as T from '@travessia/engine/three'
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
    Object.keys(value).some(k=>!Object.hasOwn(environmentDefaults,k)&&!['cloudProfile','stormAppearance','rainFogDensity','materialResponse'].includes(k))||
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
  const receiver=environment()
  receiver.update(2.4,clock.state.rain)
  const view=Object.create(clock)
  Object.defineProperty(view,'wet',{get:()=>receiver.wet})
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
// The fixed-tick host owns this clock; weather, water and movement merely
// consume its state. Initial settled weather matches the original Lab.
export function studioClimate(doc,spec){
  const values=environmentValues(doc)
  if(values.mode!=='outdoor')return undefined
  const clock=worldClimate({...spec.world,seed:doc.voxelTerrain?.recipe.seed??doc.terrainProfile?.seed??doc.seed,hour:values.hour,weather:values.weather,daySeconds:3600})
  clock.update(2.4)
  return {get state(){return clock.state},advance(time){return clock.update(time+2.4)}}
}
export function createOutdoorEnvironment(scene,spec,doc,textures){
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
  const procedural=values.surface==='procedural'?proceduralTerrainMaterial({
    recipe:{seed:(doc.terrainProfile?.seed??doc.seed)>>>0},quality:spec.visuals.quality,
    color:values.ground,bumpScale:values.surfaceBump}):null
  const material=procedural?.material??(values.surface==='plain'?new T.MeshStandardMaterial({color:values.ground,roughness:.92}):
    terrainBlendMaterial({tile:textures?.[values.surface],rock:textures?.moss,trail:textures?.rocky,
      bumpScale:values.surfaceBump,color:values.ground,detail:mapped?{normal:true,roughness:true}:null}))
  const wet=mapped?wetFinish(material):null
  procedural?.setMaterialResponse?.(values.materialResponse===true)
  return {
    material, sky:sky.uniforms,
    get procedural(){return procedural?{maps:procedural.maps.length,bytes:procedural.bytes,wetness:procedural.wetness}:null},
    update(time,state){
      if(!state)throw Error('Missing Studio simulation climate')
      applyWeather(state)
      wet?.(state.rain)
      if(procedural)procedural.setWetness(state.rain)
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
