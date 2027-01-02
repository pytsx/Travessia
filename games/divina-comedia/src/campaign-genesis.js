import {campaignSolarDirection} from './campaign-solar.js'
import {formTerrainSteps,genesisRecipe} from '@travessia/engine/world-genesis'
import {createRegionalClimatology} from '@travessia/engine'
import {initialLithologicExposureRecipe,stageInitialLithologicExposure,createGeologyCover} from '@travessia/engine/geology-surface'
import {materialCatalogue} from '@travessia/engine/material-catalogue'

// Authored climate normals, ages and colonization ceilings. The chapter's
// terrain and sky are still authoritative for the route and the biome.
const history=[
  [630,.76,.67,.54,1], [2100,.55,.47,.59,0], [3800,.33,.26,.45,0],
  [16000,.39,.32,.08,0], [1300,.54,.48,.48,0], [420,.81,.78,.57,1],
  [700,.46,.39,.54,0], [8200,.31,.27,.45,0],
]
export function formationAge(i,requested){
  if(requested===undefined)return history[i][0]
  if(!Number.isInteger(requested)||requested<100||requested>200000)throw RangeError('Idade de formação inválida')
  return requested
}
export function campaignFormation(root,age){
  if(!Number.isInteger(root)||root<0||root>0xffffffff)throw RangeError('Semente inválida')
  if(age!==undefined)formationAge(0,age)
  const seeds=Object.fromEntries(history.map((_,j)=>[j,(root+Math.imul(j,0x9e3779b9))>>>0]))
  return {genesis:1,oakProfileVersion:1,genesisWindSeed:root,seeds,...(age!==undefined?{genesisAge:age}:{})}
}
export const formationId=(i,seed,age,windSeed=seed,geology,oakProfileVersion=0)=>{
  if(oakProfileVersion!==0&&oakProfileVersion!==1)throw RangeError('Unsupported oak profile version')
  const suffix=oakProfileVersion?'/oak-1':''
  const legacy=['divina/2',i,seed,formationAge(i,age),windSeed].join('/')+suffix
  if(geology===undefined)return legacy
  if(i!==0)throw RangeError('Formação geológica experimental apenas na Selva')
  const declared=initialLithologicExposureRecipe(geology)
  // The cover authority verifies the final segment byte-for-byte. Keep
  // the botanical discriminator before that declared geological recipe.
  return ['divina/geology/'+declared.version,i,seed,formationAge(i,age),windSeed,
    ...(oakProfileVersion?['oak-1']:[]),encodeURIComponent(JSON.stringify(declared))].join('/')
}
export function* formChapter(field,i,anchors,landmarks,{age:requested,windSeed=field.seed,solar,checkpoint,geology,oakProfileVersion=0}){
  const age=formationAge(i,requested)
  const [,rain,humidity,temperature,woodland]=history[i]
  const climate=createRegionalClimatology({version:1,seed:field.seed,scaleM:84,originZ:-260*i,
    humidity:[humidity,.17],precipitation:[rain,.17],temperature:[temperature,.07],exposure:[.5,.35]}).local
  field.climatology=climate
  const fixed=[...anchors,...landmarks]
  const protectedAt=(x,z)=>Math.abs(x)<6||Math.abs(x-field.path(z))<4||
    Math.max(Math.abs(x),Math.abs(z))>51||fixed.some(p=>Math.hypot(x-p.x,z-p.z)<4+(p.r??0))
  const identity=formationId(i,field.seed,requested,windSeed,geology,oakProfileVersion)
  if(checkpoint!=null&&geology!==undefined&&checkpoint.identity!==identity)throw RangeError('Histórico de outra formação geológica')
  const locked=(x,z)=>protectedAt(x,z)||field.bank(x,z)<1.9
  const exposure=geology===undefined?null:stageInitialLithologicExposure(field,geology,locked,geology.version>=2?materialCatalogue[geology.material.key]?.recipe:undefined)
  exposure?.commit()
  // Preserve native water, stairs and crossing. Geological changes only
  // apply to the unoccupied uplands. Ground cover may still use the banks.
  yield* formTerrainSteps(field,{recipe:genesisRecipe({...genesisRecipe(),age,erosion:field.frozen?0:.7}),
    woodland,climate,windSeed,solar:campaignSolarDirection(solar),
    checkpoint,identity,protectedAt:locked,...(geology?.version>=3?{coverLedger:true}:{})})
  if(exposure){
    if(checkpoint!=null&&!field.genesis.restored)throw RangeError('Histórico geológico experimental inválido')
    if(geology.version>=3)exposure.bindCoverHistory(field.genesis,identity)
    field.geologyExposure=exposure
    if(geology.version>=3)field.geologyCover=createGeologyCover(field)
  }
}
