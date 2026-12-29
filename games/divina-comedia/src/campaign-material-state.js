// The campaign binds actual weather facades and receiver identities to the
// optional engine capability. No render observer advances the physical clock.
import {createRegionalMaterialState,regionalClimateSource,regionalMaterialCell} from '@travessia/engine/regional-material-state'
import {createThermalMaterialState,thermalMaterialProfile} from '@travessia/engine/thermal-material-state'
import {contactStimulus} from '@travessia/engine/physical-stimuli'

const crateProfile=Object.freeze({version:1,heatCapacityJPerK:120,coolingHalfLifeSeconds:12,maxRiseK:80,rainCooling:4,windCooling:1})
export function campaignMaterialState(data){
 const seed=data.seeds[0]??data.seeds[data.chapter],saved=data.regionalMaterialState
 let moisture,thermal
 try{
  if(saved!=null&&(Object.keys(saved).sort().join(',')!=='moisture,seed,thermal,version'||saved.version!==1||saved.seed!==seed||!saved.moisture||!saved.thermal))return null
  moisture=createRegionalMaterialState({checkpoint:saved?.moisture})
  thermal=createThermalMaterialState({checkpoint:saved?.thermal})
  const expected=JSON.stringify(thermalMaterialProfile(crateProfile))
  if(thermal.checkpoint().receivers.some(r=>{
   const match=/^crate:([0-7]):([0-9]+)$/.exec(r.id)
   return !match||String(data.seeds[match[1]])!==match[2]||JSON.stringify(r.profile)!==expected
  }))return null
  const fieldTime=Number.isFinite(data.weatherFieldTime)&&data.weatherFieldTime>=0?data.weatherFieldTime:0
  if(thermal.tick>Math.round(fieldTime*60)||moisture.tick>thermal.tick)return null
 }catch{return null}
 let regions=[],source=null,sourceId=null,receipts=[],extra=[]
 function activate(list,corridor=[]){
  if(!list.length||list.some(r=>!r?.climate?.state.spatial))return false
  source=regionalClimateSource(list[0].climate,list.slice(1).map(r=>r.climate))
  regions=list;extra=corridor
  for(const r of regions){
   r.coordinator=api
   r.environment.setRegional(r.port)
   if(r.crate?.strength)thermal.register(r.receiverId,crateProfile)
  }
  return true
 }
 function visit(){sourceId='dante-thermal-'+thermal.stats.receipts}
 function covered(x,z){return regions.some(r=>{const f=r.climate.field;return x>=f.originX+f.min&&x<=f.originX+f.max&&z>=f.originZ+f.min&&z<=f.originZ+f.max})}
 function weather(x,z){
  if(!source||!covered(x,z))return
  return source.sampleAt(x,z,{})
 }
 function step(){
  if(!source)return
  const tick=source.tick,footprints=[...regions.map(r=>r.bounds),...extra]
  for(const r of regions)if(r.crate?.strength){const c=regionalMaterialCell(r.crate.x+r.originX,r.crate.z+r.originZ);if(covered(c.x,c.z))footprints.push({minX:c.x-1,maxX:c.x+1,minZ:c.z-1,maxZ:c.z+1})}
  const wet=moisture.step(tick,footprints,source)
  const cooled=thermal.advance(tick,{tick,sampleAtReceiver(id,out){
   const r=regions.find(r=>r.receiverId===id&&r.crate?.strength)
   return r&&covered(r.crate.x+r.originX,r.crate.z+r.originZ)?source.sampleAt(r.crate.x+r.originX,r.crate.z+r.originZ,out):null
  }})
  return {wet,cooled}
 }
 function impact(terminal,packet,frameOrigin){
  if(!packet||terminal.reason!=='wall'||!terminal.contactId)return
  const r=regions.find(r=>r.crate?.strength&&r.crate===terminal.target)
  if(!r)return
  const at=terminal.contactPoint??terminal.point
  if(!at)return
  const p=terminal.projectile, length=Math.hypot(p.vx??0,p.vy??0,p.vz??0)
  if(!length)return
  const receipt=thermal.receive(r.receiverId,contactStimulus({contactId:terminal.contactId,point:{...at,z:at.z+frameOrigin}},{
   ...packet,version:1,tick:thermal.tick,direction:[p.vx/length,p.vy/length,p.vz/length],shape:'sphere'
  }))
  receipts=[...receipts.slice(-31),receipt]
  return {receipt,region:r}
 }
 const api={activate,visit,step,impact,weather,moisture,thermal,get sourceId(){return sourceId},
  get receipts(){return receipts.slice()},get regions(){return regions.slice()},
  checkpoint(){return {version:1,seed,moisture:moisture.checkpoint(),thermal:thermal.checkpoint()}}}
 return api
}
export function campaignMaterialRegion(game,coordinator){
 const {climate,environment,crate,field,i,seed}=game
 const f=climate.field,originX=f.originX,originZ=f.originZ
 const x=field.bounds.x,z=field.bounds.z
 const region={climate,environment,crate,originX,originZ,receiverId:'crate:'+i+':'+seed,coordinator,
  bounds:{minX:originX-x,maxX:originX+x,minZ:originZ-z,maxZ:originZ+z},
  weatherAt(p){return region.coordinator?.weather(p.x+originX,p.z+originZ)},
  port:{moistureAt(p){return region.coordinator?.moisture.moistureAt(p.x+originX,p.z+originZ)??.12},
   rainAt(p){return region.weatherAt(p)?.rain??0}}}
 return region
}

// Existing campaign level schema is required on first arrival. Persist only
// the prop fields; never replace already authored mission/taken/dead metadata.
export function persistPreparedMaterialRegion(game,next){
 next.level.props=next.environment.snapshot();next.level.propSeed=next.seed
 const level=game.data.levels[next.i]??={taken:[],dead:[],heard:false}
 level.props=next.level.props;level.propSeed=next.seed
}
