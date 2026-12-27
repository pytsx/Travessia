import {check,fields} from './library.js'
import {snapSteps} from '../transform.js'

// Prefabs refer to the source entities. Instantiation copies the current authored values and
// links by id, never duplicating GLB buffers, runtimes or authoritative operation targets.
export function validatePrefabs(world){
  if(world.prefabs===undefined)return
  const names=new Set()
  check(Array.isArray(world.prefabs)&&world.prefabs.length<=32,'Use até 32 conjuntos.')
  for(const p of world.prefabs){
    check(fields(p,['name','ids'])&&typeof p.name==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(p.name)&&
      !names.has(p.name)&&Array.isArray(p.ids)&&p.ids.length>0&&p.ids.length<=120&&
      new Set(p.ids).size===p.ids.length&&p.ids.every(id=>world.entities.some(e=>e.id===id)),
      'Confira o nome do conjunto e os objetos originais antes de alterar a cena.')
    names.add(p.name)
  }
}
export function transformGroup(doc,ids,offset,copy,snap){
  check(ids.length&&offset.every(Number.isFinite),'Selecione objetos e confira o deslocamento.')
  const used=new Set(doc.entities.map(e=>e.id))
  const keys=['x','y','z']
  const links=doc.studioRecipes?.links
  let next=1
  const delta=offset.map(n=>snap?Math.round(n/snapSteps.translate)*snapSteps.translate:n)
  for(const id of ids){
    const source=doc.entities.find(e=>e.id===id)
    check(source,'Objeto ausente no conjunto.')
    const e=copy?structuredClone(source):source
    for(const [i,key] of keys.entries())if(delta[i])e[key]=Math.round((e[key]+delta[i])*1e6)/1e6
    if(copy){
      while(used.has(next))next++
      e.id=next++
      doc.entities.push(e)
      for(const link of links?.filter(l=>l.target===id)??[])links.push({...link,target:e.id})
    }
  }
}
