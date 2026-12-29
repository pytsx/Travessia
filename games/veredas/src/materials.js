import { contactStimulus } from '@travessia/engine/physical-stimuli'
import { physicalMaterialProfile,physicalPrimitiveMaterial,prototypePhysicalMaterials,
  prototypeResistance,materialResistance,materialResponse } from '@travessia/engine/physical-materials'
import { sweepSolidContact } from '@travessia/engine/character-controller'
import { recipes } from './recipes.js'
import { check } from './world.js'

const wood=physicalMaterialProfile({version:1,densityKgM3:680,friction:.61,restitution:.12,
  excavationJPerM3:5200,placementJPerM3:800})
const bark=materialResistance({version:1,yieldJ:65,ruptureJ:380,damping:.14,cohesion:.3,moisture:.24})
// Relative hardness and edge retention are gameplay coefficients. No
// geotechnical strengths in Pa are inferred from the material catalogue.
const response={
  'river-sand':{hardness:.09},'dry-loam':{hardness:.28},
  'fractured-scree':{hardness:.88},'forest-bark':{hardness:.56,edge:.7}
}
export const trunk={shape:'cylinder',r:.18,height:3.02}
export const timber=physicalPrimitiveMaterial(wood,trunk)
export const logs=Math.floor(timber.volumeM3/.07)
export function hitTrunk(player,q) {
  const contact=sweepSolidContact({...player,y:player.y+1},{...q,y:q.y+.7},[q],.02,
    t=>({...t,r:trunk.r,bottom:t.y-.22,top:t.y-.22+trunk.height}))
  check(contact,'Sem contato com o tronco')
  return {x:contact.x,y:contact.y,z:contact.z}
}
export function receive(tool,material,volume,point,tick,moisture) {
  const r=recipes[tool], target=response[material]
  check(r?.energy,'Equipe uma ferramenta')
  const packet=contactStimulus({contactId:'strike-'+tick,point},{
    version:1,sourceId:tool,tick,shape:'sphere',mode:'impact',durationTicks:0,
    energyJ:r.energy,radiusM:r.radius,direction:[0,-1,0]})
  const result=materialResponse(packet,prototypePhysicalMaterials[material]??wood,
    prototypeResistance[material]??bark,{availableM3:volume,...(moisture==null?{}:{moisture})})
  check(r.hardness>=target.hardness && r.edge>=(target.edge??0) &&
    result.kind==='remove' && result.volumeM3>=volume,'A resistência do material excede a ferramenta')
  return result
}
