import * as T from '@travessia/engine/three'
import {ownSceneLease,applyVegetationWind} from '@travessia/engine/graphics'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {surfacePool,surfaceBytes,surfaceRecipe} from '@travessia/engine/pbr-surfaces'
import {barkMorphologyProfile} from '@travessia/engine/bark-morphology'

export const campaignBarkRecipe=materialCatalogue['forest-bark'].recipe
const exposedWoodRecipe=surfaceRecipe({...campaignBarkRecipe,color:'#59412a',accent:'#bfa076',roughness:.77,relief:.70,normal:1.15,variation:.85,dirt:.09,wear:.08,detail:{...campaignBarkRecipe.detail,bark:0,contrast:1.27,macro:1.05,meso:1.17,micro:1.4,chips:.07,stains:.16,deposits:.03}})
function applyBarkExposure(material,wood){
 const prior=material.onBeforeCompile,key=material.customProgramCacheKey.call(material)
 material.customProgramCacheKey=()=>key+'-weathered-bark-v2'
 material.onBeforeCompile=function(shader,renderer){prior.call(this,shader,renderer)
  shader.uniforms.exposedWoodMap={value:wood.map};shader.uniforms.exposedWoodNormal={value:wood.normalMap};shader.uniforms.exposedWoodRoughness={value:wood.roughnessMap}
  if(!shader.vertexShader.includes('#include <begin_vertex>'))throw Error('Weathered wood vertex hook missing')
  shader.vertexShader='attribute float barkExposure; varying float vBarkExposure;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvBarkExposure=barkExposure;')
  const map=T.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )','mix(texture2D(map,vMapUv),texture2D(exposedWoodMap,woodUV(vMapUv)),woodWear(vMapUv))')
  const rough=T.ShaderChunk.roughnessmap_fragment.replace('texture2D( roughnessMap, vRoughnessMapUv )','mix(texture2D(roughnessMap,vRoughnessMapUv),texture2D(exposedWoodRoughness,woodUV(vRoughnessMapUv)),woodWear(vRoughnessMapUv))')
  const normal=T.ShaderChunk.normal_fragment_maps.replaceAll('texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0','mix(texture2D(normalMap,vNormalMapUv).xyz*2.0-1.0,woodNormal(vNormalMapUv),woodWear(vNormalMapUv))')
  const prefix='varying float vBarkExposure;uniform sampler2D exposedWoodMap,exposedWoodNormal,exposedWoodRoughness;\nfloat woodWear(vec2 p){float m=smoothstep(.38,.75,vBarkExposure);float fibre=.55*sin(194.7787445*p.x+2.1*sin(p.y*8.7))+.30*sin(420.9734156*p.x-p.y*13.1)+.15*sin(81.681409*p.x+p.y*24.3);return smoothstep(.06,.94,clamp(m+.20*fibre*(4.*m*(1.-m)),0.,1.));}\nvec2 woodUV(vec2 p){return vec2(p.y*1.65,1.-p.x*2.);}\nvec3 woodNormal(vec2 p){vec3 n=texture2D(exposedWoodNormal,woodUV(p)).xyz*2.-1.;return normalize(vec3(-n.y*1.20,n.x*1.20,n.z));}\n'
  if(map===T.ShaderChunk.map_fragment||rough===T.ShaderChunk.roughnessmap_fragment||normal===T.ShaderChunk.normal_fragment_maps)throw Error('Weathered wood shader chunk changed')
  shader.fragmentShader=prefix+shader.fragmentShader.replace('#include <map_fragment>',map).replace('#include <roughnessmap_fragment>',rough).replace('#include <normal_fragment_maps>',normal)
 }
 material.needsUpdate=true
}

export function campaignBarkRecipeFor(input={}){
  const {seed,macro,meso,micro,density}=barkMorphologyProfile(input)
  const base=campaignBarkRecipe,detail={...base.detail,macro,meso,micro}
  if(density!==1)detail.barkDensity=density
  return surfaceRecipe({...base,seed,detail})
}

const scenes=new WeakMap()
// One small pool per scene; at most two optical profiles (shared tree
// variants). The generator supplies identical seed/density/warp parameters
// to its plate geometry and this material. Never acquire per tree/LOD.
export function campaignBarkMaterial(scene,clock,wind,input={},weathered=false){
  // One shared 512 bark set per species; trilinear mipmaps naturally
  // lower close optical detail at distance. Exposed wood stays 256.
  const quality=2,exposedQuality=1,recipe=campaignBarkRecipeFor(input),recipeKey=JSON.stringify(recipe),key=recipeKey+(wind.coherentTree?'|wind:'+JSON.stringify(wind):'')
  let state=scenes.get(scene)
  if(!state){state={clock,wind,weathered,pool:surfacePool({budgetBytes:2*surfaceBytes(quality)+(weathered?surfaceBytes(exposedQuality):0)}),materials:new Map(),sources:new Map(),exposed:null};scenes.set(scene,state)}
  if(state.clock!==clock||state.weathered!==weathered||(!state.wind.coherentTree||!wind.coherentTree)&&state.wind!==wind)throw TypeError('Bark material scene wind mismatch')
  if(state.materials.has(key))return state.materials.get(key)
  function maybeDispose(){if(!state.materials.size&&!state.sources.size&&!state.exposed){state.pool.dispose();scenes.delete(scene)}}
  if(weathered&&!state.exposed){
    state.exposed=state.pool.acquire(exposedWoodRecipe,exposedQuality)
    const raw=state.exposed.material
    ownSceneLease(scene,[raw,raw.map,raw.normalMap,raw.roughnessMap],()=>{state.exposed.release();state.exposed=null;maybeDispose()})
  }
  // One raw lease per normalized PBR recipe, one presentation clone per
  // wind uniform variant. Scene resources must never be registered twice.
  let entry=state.sources.get(recipeKey),newSource=!entry
  if(newSource){const lease=state.pool.acquire(recipe,quality);entry={lease,source:lease.material}}
  const {lease,source}=entry,material=source.clone()
  material.name='PBR / forest-bark'
  material.side=T.DoubleSide
  material.userData.vertexDaylight=true
  function release(){
    material.dispose()
    state.materials.delete(key)
    maybeDispose()
  }
  try{
    applyVegetationWind(material,wind,clock);if(weathered)applyBarkExposure(material,state.exposed.material)
    if(newSource){
      ownSceneLease(scene,[source,source.map,source.normalMap,source.roughnessMap],()=>{lease.release();state.sources.delete(recipeKey);maybeDispose()})
      state.sources.set(recipeKey,entry)
    }
    ownSceneLease(scene,[material],release)
    state.materials.set(key,material)
    return material
  }catch(error){if(newSource&&!state.sources.has(recipeKey))lease.release();release();throw error}
}
