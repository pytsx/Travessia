import structure from '../assets/materials/structure-v2.json' with {type:'json'}
// One public view over the engine-authored recipe assets. Consumers do not
// need to copy recipes or know their file locations; the existing PBR compiler
// remains the only authority for the material contract.
import biomes from '../assets/materials/biomes-v1.json' with {type:'json'}
import finishes from '../assets/materials/distinct-finishes-v1.json' with {type:'json'}
import wood from '../assets/materials/wood-bark-v1.json' with {type:'json'}
import {surfaceRecipe} from './pbr-surfaces.js'
const entries={}
for(const [collection,label,source] of [['environment','Ambientais',biomes],['finishes','Acabamentos',finishes],['wood','Vegetais',wood],['structure','Estrutura 2.0',structure]]){
  if(source.version!==1||!Array.isArray(source.items))throw Error('Material catalogue version')
  for(const item of source.items){
    if(!/^[a-z][a-z0-9-]{0,47}$/.test(item.key)||Object.hasOwn(entries,item.key)||typeof item.label!=='string'||!item.label.trim())throw Error('Material catalogue entry')
    entries[item.key]=Object.freeze({key:item.key,label:item.label,collection,collectionLabel:label,recipe:surfaceRecipe(item.recipe)})
  }
}
export const materialCatalogue=Object.freeze(entries)
