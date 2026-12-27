import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {surfaceRecipe,surfacePool,surfaceBytes} from '@travessia/engine/pbr-surfaces'
import {saveRecipe,bindRecipe,surfaces,check} from './authoring/library.js'
const type=key=>'material:'+key
const familyLabels={soil:'Terra',stone:'Pedra',metal:'Metal',ceramic:'Cerâmica',fabric:'Tecido',wood:'Madeira',glass:'Vidro'}
export const studioMaterialAssets=Object.freeze(Object.values(materialCatalogue).map(entry=>Object.freeze({
  type:type(entry.key),name:entry.label,source:'Engine · '+entry.collectionLabel+' · '+familyLabels[entry.recipe.preset],material:entry.key,
})))
export function materialAsset(key){return Object.hasOwn(materialCatalogue,key)?materialCatalogue[key]:null}
// Use an existing exact recipe if present; a catalogue selection must never
// overwrite a project material that happens to use the same stable name.
export function materialDraftKey(doc,entry){
  const items=doc.studioRecipes?.items??[],canonical=JSON.stringify(entry.recipe)
  for(let i=1;i<=items.length+1;i++){
    const key=i===1?entry.key:entry.key.slice(0,42)+'-'+i
    const item=items.find(r=>r.key===key)
    if(!item||item.kind==='surface'&&JSON.stringify(surfaceRecipe(item.data))===canonical)return key
  }
  throw Error('Não foi possível criar o nome de material.')
}
export function applySurfaceSelection(doc,key,data,target){
  check(surfaces.includes(doc.entities.find(e=>e.id===target)?.kind),'Selecione um bloco, uma esfera, uma plataforma ou um alvo.')
  const recipe=surfaceRecipe(data)
  saveRecipe(doc,'surface',key,recipe)
  bindRecipe(doc,key,target,'root',false)
}
// Lazy, bounded CPU thumbnails: actual engine albedo bytes, no render pass
// or new material generator. Release all three native map leases immediately.
export function materialThumbnails(){
  const cache=new Map()
  return key=>{
    if(cache.has(key))return cache.get(key)
    const entry=materialAsset(key);check(entry,'Material indisponível.')
    const pool=surfacePool({budgetBytes:surfaceBytes(0)})
    try{
      const lease=pool.acquire(entry.recipe,0)
      const {data,width,height}=lease.material.map.image
      const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height
      canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data),width,height),0,0)
      const png=canvas.toDataURL('image/png');cache.set(key,png);lease.release();return png
    }finally{pool.dispose()}
  }
}
