import {toolModel,loose} from './item-models.js'
import {catalogueModelPreview,catalogueMaterialPreview} from '@travessia/engine/catalogue-preview'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {hudIcon} from './hud-icons.js'

const models=new Set(['axe','hoe','pick','twig','stone','seed'])
// The game still owns which items exist. The engine only projects its actual
// static art; this cache is bounded by the finite authored item/material keys.
export function inventoryPreviews(){
 const cache=new Map(),surfaces=new Map()
 function model(kind){
  if(!models.has(kind))return null
  if(!cache.has(kind)){
   const root=['axe','hoe','pick'].includes(kind)?toolModel(kind):loose({kind})
   cache.set(kind,catalogueModelPreview(root,{size:96,azimuth:.68,elevation:.38,padding:9}))
   // Shared geometry/material belong to art.js, not these temporary groups.
  }
  return cache.get(kind)
 }
 function material(kind){
  if(!Object.hasOwn(materialCatalogue,kind))return null
  if(!surfaces.has(kind))surfaces.set(kind,catalogueMaterialPreview(materialCatalogue[kind].recipe))
  return surfaces.get(kind)
 }
 function image(id,source){
  // Source comes exclusively from the engine's own data-URL serializers.
  return source?'<img class="item-preview" alt="" draggable="false" src="'+source+'">':hudIcon(id)
 }
 return Object.freeze({item:kind=>image(kind,model(kind)),material:kind=>image('box',material(kind))})
}
