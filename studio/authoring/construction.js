import {planArchitecture,buildArchitecture,finishes} from '@travessia/engine/architecture'
import {fields,check} from './library.js'

// Keep ids outside the entire editable entity range and stable across save/reopen.
const firstId=2147483648
export function constructionPlan(doc,extent){
  if(doc.building===undefined)return
  const b=doc.building
  check(fields(b,['recipe','materials'])&&b.materials&&Object.getPrototypeOf(b.materials)===Object.prototype,
    'Configuração da construção inválida.')
  const plan=planArchitecture(b.recipe,{firstId})
  check(doc.entities.length+plan.colliders.length<=120,'O conjunto supera 120 corpos físicos.')
  for(const c of plan.colliders){
    check(Math.abs(c.x)+c.halfX<=extent&&Math.abs(c.z)+c.halfZ<=extent,'Construção fora da área jogável.')
  }
  for(const [slot,key] of Object.entries(b.materials)){
    check(Object.hasOwn(finishes,slot)&&doc.studioRecipes?.items.some(i=>i.kind==='surface'&&i.key===key),
      'Confira o material da construção · '+slot)
  }
  return plan
}
export function mountConstruction(scene,doc,pool){
  if(!doc.building)return
  const leases=[],materials={}
  let instance
  const dispose=()=>{instance?.dispose();for(const lease of leases)lease.release()}
  try{
    for(const [slot,key] of Object.entries(doc.building.materials)){
      const item=doc.studioRecipes.items.find(i=>i.key===key)
      const lease=pool.acquire(item.data,1)
      leases.push(lease)
      materials[slot]=lease.material
    }
    instance=buildArchitecture(doc.building.recipe,{materials,firstId})
    scene.add(instance.root)
    return {dispose}
  }catch(error){dispose();throw error}
}
