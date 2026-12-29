import * as T from '@travessia/engine/three'
import {ownSceneLease,applyVegetationWind} from '@travessia/engine/graphics'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {surfacePool,surfaceBytes,surfaceRecipe} from '@travessia/engine/pbr-surfaces'
import {barkMorphologyProfile} from '@travessia/engine/bark-morphology'

export const campaignBarkRecipe=materialCatalogue['forest-bark'].recipe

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
export function campaignBarkMaterial(scene,clock,wind,input={}){
  const quality=1,recipe=campaignBarkRecipeFor(input),key=JSON.stringify(recipe)
  let state=scenes.get(scene)
  if(!state){state={clock,wind,pool:surfacePool({budgetBytes:2*surfaceBytes(quality)}),materials:new Map()};scenes.set(scene,state)}
  if(state.clock!==clock||state.wind!==wind)throw TypeError('Bark material scene wind mismatch')
  if(state.materials.has(key))return state.materials.get(key)
  const lease=state.pool.acquire(recipe,quality),source=lease.material
  const material=source.clone()
  material.name='PBR / forest-bark'
  material.side=T.DoubleSide
  material.userData.vertexDaylight=true
  function release(){
    material.dispose()
    lease.release()
    state.materials.delete(key)
    if(!state.materials.size){state.pool.dispose();scenes.delete(scene)}
  }
  try{
    applyVegetationWind(material,wind,clock)
    ownSceneLease(scene,[material,source,source.map,source.normalMap,source.roughnessMap],release)
    state.materials.set(key,material)
    return material
  }catch(error){release();throw error}
}
