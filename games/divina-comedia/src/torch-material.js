import {ownSceneLease} from '@travessia/engine/graphics'
import {surfacePool,surfaceRecipe,surfaceBytes} from '@travessia/engine/pbr-surfaces'
import authored from './materials/selva-torch.json' with {type:'json'}

export const selvaTorchRecipe=surfaceRecipe(authored)

// Only the metal sections of the Selva braziers use this recipe. Keep the
// stone shaft and all other architectural/actor brass on their authored atlas.
export function selvaTorchMaterial(scene,chapter,quality,hasTorch){
  if(chapter!==0||!hasTorch)return null
  const tier=quality===0?0:1
  const pool=surfacePool({budgetBytes:surfaceBytes(tier)})
  const handle=pool.acquire(selvaTorchRecipe,tier)
  const m=handle.material
  try{
    ownSceneLease(scene,[m,m.map,m.normalMap,m.roughnessMap],()=>{
      handle.release()
      pool.dispose()
    })
    return m
  }catch(error){
    handle.release()
    pool.dispose()
    throw error
  }
}
