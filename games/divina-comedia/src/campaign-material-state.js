// The campaign binds actual weather facades and receiver identities to the
// optional engine capability. No render observer advances the physical clock.
import {createRegionalMaterialState,regionalClimateSource,regionalMaterialCell} from '@travessia/engine/regional-material-state'
import {createThermalMaterialState,thermalMaterialProfile,thermalMaterialLimits,validateThermalWeather} from '@travessia/engine/thermal-material-state'
import {contactStimulus,physicalStimulus} from '@travessia/engine/physical-stimuli'
import {formationId} from './campaign-genesis.js'

// Optical retained wetness belongs to the existing regional environment
// receiver, not the physical moisture grid or the current player observer.
// Store only the scalar alongside the owner's durable prop record. Legacy
// records without this optional versioned field still start dry.
function environmentWetnessOwner(game){
 if(!game.climate?.state.spatial||game.data.free)return null
 const chapter=game.i,seed=game.seed,formation=game.formation??null,weatherSeed=game.data.seeds[0]??seed
 const tick=Math.round(game.climate.fieldTime*60)
 if(!Number.isInteger(chapter)||chapter<0||chapter>7||
   ![seed,weatherSeed].every(n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff)||
   !(formation===null||typeof formation==='string')||!Number.isSafeInteger(tick)||tick<0)return null
 return {chapter,seed,formation,weatherSeed,tick}
}
const validWet=x=>Number.isFinite(x)&&x>=0&&x<=1
export function campaignEnvironmentInitialWet(game,props){
 const owner=environmentWetnessOwner(game),saved=props?.materialWet
 if(!owner||!saved||Object.keys(saved).sort().join(',')!=='chapter,formation,seed,tick,version,weatherSeed,wet'||
   saved.version!==1||!validWet(saved.wet)||!Number.isSafeInteger(saved.tick)||saved.tick<0||saved.tick>owner.tick||
   ['chapter','seed','formation','weatherSeed'].some(k=>saved[k]!==owner[k]))return undefined
 // Inactive owners retain their last admitted observation. No synthetic
 // off-screen weather integration, clock transfer or physical wetness fill.
 return saved.wet
}
export function campaignEnvironmentSnapshot(game){
 const snapshot=game.environment.snapshot(),owner=environmentWetnessOwner(game)
 if(!owner)return snapshot
 const wet=game.environment.wet
 if(!validWet(wet))throw RangeError('Invalid retained environment wetness')
 return {...snapshot,materialWet:{version:1,...owner,wet}}
}

const crateProfile=Object.freeze({version:1,heatCapacityJPerK:120,coolingHalfLifeSeconds:12,maxRiseK:80,rainCooling:4,windCooling:1})
const uint=n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff
// Use the same canonical formation IDs as terrain generation. The shared
// physical moisture grid covers chapter and connecting corridor cells;
// changing an already known formation cannot inherit those observations.
function materialFormationOwner(data){
 if(data.genesis!==1)return null
 const age=data.genesisAge,wind=data.genesisWindSeed,formations=[]
 if((age!==undefined&&(!Number.isInteger(age)||age<100||age>200000))||
    (wind!==undefined&&!uint(wind)))throw RangeError('Invalid material formation owner')
 for(let chapter=0;chapter<8;chapter++){
  const seed=data.seeds[chapter]
  if(seed==null)continue
  if(!uint(seed))throw RangeError('Invalid material formation seed')
  formations.push([chapter,formationId(chapter,seed,age,wind??seed,undefined,data.oakProfileVersion??0)])
 }
 if(!formations.length)throw RangeError('Missing material formation owner')
 return {age:age??null,windSeed:wind??null,formations}
}
function compatibleFormationOwner(saved,current){
 if(!saved||!current||Object.keys(saved).sort().join(',')!=='age,formations,windSeed'||
    saved.age!==current.age||saved.windSeed!==current.windSeed||
    !Array.isArray(saved.formations)||saved.formations.length<1||saved.formations.length>current.formations.length)return false
 const known=new Map(current.formations)
 let previous=-1
 for(const row of saved.formations){
  if(!Array.isArray(row)||row.length!==2||!Number.isInteger(row[0])||row[0]<=previous||
     typeof row[1]!=='string'||known.get(row[0])!==row[1])return false
  previous=row[0]
 }
 return true
}
export function campaignMaterialState(data){
 const seed=data.seeds[0]??data.seeds[data.chapter],saved=data.regionalMaterialState
 let moisture,thermal,knownOwner,versioned=false
 try{
  const current=materialFormationOwner(data)
  if(saved!=null){
   if(saved.seed!==seed||!saved.moisture||!saved.thermal)return null
   if(saved.version===1){
    if(Object.keys(saved).sort().join(',')!=='moisture,seed,thermal,version')return null
   }else if(saved.version===2){
    if(Object.keys(saved).sort().join(',')!=='moisture,owner,seed,thermal,version'||!compatibleFormationOwner(saved.owner,current))return null
    versioned=true
   }else return null
  }else versioned=!!current
  // Legacy physical records remain legacy; their former formation cannot be
  // proved merely by reopening them under a generated world.
  knownOwner=versioned?current:null
  moisture=createRegionalMaterialState({checkpoint:saved?.moisture})
  thermal=createThermalMaterialState({checkpoint:saved?.thermal})
  const expected=JSON.stringify(thermalMaterialProfile(crateProfile))
  if(thermal.checkpoint().receivers.some(r=>{
   const match=/^crate:([0-7]):([0-9]+)$/.exec(r.id)
   return !match||String(data.seeds[match[1]])!==match[2]||JSON.stringify(r.profile)!==expected||
    (versioned&&saved?.version===2&&!saved.owner.formations.some(row=>row[0]===Number(match[1])))
  }))return null
  const fieldTime=Number.isFinite(data.weatherFieldTime)&&data.weatherFieldTime>=0?data.weatherFieldTime:0
  if(thermal.tick>Math.round(fieldTime*60)||moisture.tick>thermal.tick)return null
 }catch{return null}
 let regions=[],source=null,sourceId=null,receipts=[],extra=[]
 // The paid cast counter is already durable. Start after its saved value,
 // so a consumed area edge cannot be replayed or retargeted after reopen.
 let lastAreaSerial=Number.isSafeInteger(data.spells)&&data.spells>=0?data.spells:0
 function currentOwner(){
  const current=materialFormationOwner(data)
  if(!compatibleFormationOwner(knownOwner,current))throw RangeError('Material formation owner changed')
  return current
 }
 function activate(list,corridor=[]){
  if(!list.length||list.some(r=>!r?.climate?.state.spatial))return false
  const current=versioned?currentOwner():null
  source=regionalClimateSource(list[0].climate,list.slice(1).map(r=>r.climate))
  if(versioned)knownOwner=current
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
 // Seed only newly admitted substrate. A saved observation always wins.
 function formationAt(x,z){
  for(const r of regions){
   const b=r.bounds
   if(r.formation&&x>=b.minX&&x<=b.maxX&&z>=b.minZ&&z<=b.maxZ)
    return r.formation.sampleAt(x-r.originX,z-r.originZ,{},['moisture']).moisture
  }
 }
 function step(){
  if(!source)return
  const tick=source.tick,footprints=[...regions.map(r=>r.bounds),...extra]
  for(const r of regions)if(r.crate?.strength){const c=regionalMaterialCell(r.crate.x+r.originX,r.crate.z+r.originZ);if(covered(c.x,c.z))footprints.push({minX:c.x-1,maxX:c.x+1,minZ:c.z-1,maxZ:c.z+1})}
  // Both stores retain durable clocks. Admit the few active thermal
  // samples before moisture can publish a new quarter; otherwise a failed
  // thermal observation would leave an unreopenable moisture>thermal save.
  // The existing meteorological source is pure. Cache only the two
  // channels consumed by thermal.advance, not any material state.
  let samples
  if(tick>thermal.tick&&tick%thermalMaterialLimits.intervalTicks===0){
   samples=new Map()
   const scratch={}
   for(const r of [...regions].sort((a,b)=>a.receiverId<b.receiverId?-1:a.receiverId>b.receiverId?1:0)){
    if(!r.crate?.strength||samples.has(r.receiverId)||!thermal.sample(r.receiverId))continue
    const x=r.crate.x+r.originX,z=r.crate.z+r.originZ
    if(!covered(x,z)){samples.set(r.receiverId,null);continue}
    scratch.rain=scratch.wind=NaN
    const observed=source.sampleAt(x,z,scratch)
    if(observed===null)samples.set(r.receiverId,null)
    else{
     const sample=observed??scratch
     samples.set(r.receiverId,validateThermalWeather({rain:sample.rain,wind:sample.wind}))
    }
   }
  }
  const wet=moisture.step(tick,footprints,source,formationAt)
  const cooled=thermal.advance(tick,{tick,sampleAtReceiver:id=>samples?.get(id)??null})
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
 // Current normal campaign has one authored thermal receiver per region.
 // The pilot intentionally has no bridge/voxel or experimental visit authority;
 // it neither scans staged regions nor grants new casts.
 function extractArea(game,packet,castSerial){
  // The caller is the existing paid cast path, not a VFX event. Consume
  // that edge even if no receiver is admitted: it cannot later retarget.
  if(game.data!==data||packet?.mode!=='thermal-extraction'||!Number.isSafeInteger(castSerial)||
     castSerial<=lastAreaSerial||castSerial!==data.spells)return
  lastAreaSerial=castSerial
  const r=game.materialRegion
  if(!r||!regions.includes(r)||game.connection?.active||game.voxelMode||game.dizimoBodyEnabled||
     !r.crate?.strength||r.crate!==game.crate||!game.character?.toolOcclusion||!sourceId||thermal.tick<1||
     thermal.tick!==Math.round(game.climate?.fieldTime*60))return
  const from={x:game.p.x,y:game.eye(game.p),z:game.p.z},solid=game.motionSolid(r.crate)
  const to={x:r.crate.x,y:(solid.bottom+solid.top)/2,z:r.crate.z}
  const delta=[to.x-from.x,to.y-from.y,to.z-from.z],distance=Math.hypot(...delta)
  if(!Number.isFinite(distance)||distance>packet.radiusM)return
  game.syncMotion()
  // Use the same native terrain/solid query as tools. Exclude the actual
  // receiver, not other boxes or blockers. Centre admission is conservative.
  if(distance>1e-8&&game.character.toolOcclusion(from,to,.01,r.crate))return
  const stimulus=physicalStimulus({...packet,version:1,sourceId:'dante-thermal-area',eventId:'cast-extraction:'+castSerial,tick:thermal.tick,
   positionM:[from.x+r.originX,from.y,from.z+r.originZ],direction:distance>1e-8?delta.map(v=>v/distance):[0,1,0],shape:'sphere'})
  const receipt=thermal.receive(r.receiverId,stimulus)
  receipts=[...receipts.slice(-31),receipt]
  // Combustion is a distinct authored legacy state, not stored thermal J.
  // No implicit extinguish/freeze/damage here.
  return receipt
 }
 const api={activate,visit,step,impact,extractArea,weather,moisture,thermal,get sourceId(){return sourceId},
  get receipts(){return receipts.slice()},get regions(){return regions.slice()},
  checkpoint(){return {version:versioned?2:1,seed,...(versioned?{owner:currentOwner()}:{}),moisture:moisture.checkpoint(),thermal:thermal.checkpoint()}}}
 return api
}
export function campaignMaterialRegion(game,coordinator){
 const {climate,environment,crate,field,i,seed}=game
 const f=climate.field,originX=f.originX,originZ=f.originZ
 const x=field.bounds.x,z=field.bounds.z
 const region={climate,environment,crate,originX,originZ,formation:field.genesis,receiverId:'crate:'+i+':'+seed,coordinator,
  bounds:{minX:originX-x,maxX:originX+x,minZ:originZ-z,maxZ:originZ+z},
  weatherAt(p){return region.coordinator?.weather(p.x+originX,p.z+originZ)},
  port:{moistureAt(p){return region.coordinator?.moisture.moistureAt(p.x+originX,p.z+originZ)??.12},
   rainAt(p){return region.weatherAt(p)?.rain??0}}}
 return region
}

// Existing campaign level schema is required on first arrival. Persist only
// the prop fields; never replace already authored mission/taken/dead metadata.
export function persistPreparedMaterialRegion(game,next){
 next.level.props=campaignEnvironmentSnapshot(next);next.level.propSeed=next.seed
 const level=game.data.levels[next.i]??={taken:[],dead:[],heard:false}
 level.props=next.level.props;level.propSeed=next.seed
}
