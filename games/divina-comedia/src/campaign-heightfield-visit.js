// Normal-campaign pilot: only the existing Selva visit, away from water,
// authored routes, props and actors. All ports refer to the same visit field.
import {createHeightfieldImpactReceiver} from '@travessia/engine/heightfield-impact'
import {prototypePhysicalMaterials as profiles,prototypeResistance as resistance} from '@travessia/engine/physical-materials'
import {contactStimulus,orderedStimuli} from '@travessia/engine/physical-stimuli'
import {chapterEdit} from './mundo.js'

class MaterialObservationError extends Error {}

export function campaignHeightfieldVisit(game,base){
 const previous=game.heightfieldVisit
 if(previous?.base===base)return previous
 if(previous)throw Error('Cannot reauthor an active heightfield visit')
 const saved=game.level?.heightfieldImpact
 if(!(game.heightfieldImpactRequested||saved)||game.i!==0||game.data.free||chapterEdit(game.i)||game.voxelMode||game.dizimoBodyEnabled)return null
 const recipeId='divina-selva-height-v1:'+game.seed
 if(saved&&(!Number.isSafeInteger(saved.epoch)||saved.epoch<1||saved.epoch>=0x7fffffff||!saved.receiver))throw Error('Invalid heightfield visit receipt')
 const epoch=(saved?.epoch??0)+1,sourceId='heightfield-'+game.seed+'-'+epoch
 const materialAt=(x,z)=>{const name=base.surfaceMaterialAt?.(x,z)??'soil';return name==='soil'?'dry-loam':name}
 const near=(bounds,o,margin=.75)=>{
  if(!Number.isFinite(o?.x)||!Number.isFinite(o?.z))return false
  return Math.hypot(Math.max(bounds.minX-o.x,0,o.x-bounds.maxX),Math.max(bounds.minZ-o.z,0,o.z-bounds.maxZ))<(o.r??.5)+margin
 }
 const admit=({bounds,phase})=>{
  const {minX,maxX,minZ,maxZ}=bounds
  if(minX< -48||maxX>48||minZ< -40||maxZ>40)return false
  for(let z=minZ;z<=maxZ;z+=base.step)for(let x=minX;x<=maxX;x+=base.step)
   if(base.bank(x,z)<5||base.bridge(x,z)||Math.abs(x-base.path(z))<5)return false
  if(game.scenery.some(o=>near(bounds,o))||game.obstacles.some(o=>near(bounds,o))||
    game.items.some(o=>near(bounds,o,2))||near(bounds,game.star,2)||near(bounds,game.stranger?{x:game.stranger[1],z:game.stranger[2]}:null,2)||
    game.spawns.some(s=>near(bounds,{x:s[1],z:s[2]},3)))return false
  if(phase==='impact'&&(game.connection?.active||game.field!==visit.field||Math.abs(game.p.x)<8&&game.p.z< -33||
     [game.p,...game.mobs,...game.friends].some(o=>near(bounds,o,1))))return false
  return true
 }
 let visit
 function moistureAt(x,z){
  const region=game.materialRegion,coordinator=game.materialState
  // A pre-capability visit or a genuinely nonresident cell retains the
  // receiver's existing per-material baseline. Never use the visual wetness
  // fallback or read a staged/foreign region when a physical owner exists.
  if(region==null){
   if(coordinator&&game.climate?.state?.spatial)throw new MaterialObservationError('Missing active terrain material region')
   return undefined
  }
  const backing=region.climate?.field,source=coordinator?.moisture
  if(game.field!==visit.field||region.coordinator!==coordinator||
   !Array.isArray(coordinator?.regions)||!coordinator.regions.includes(region)||region.climate!==game.climate||
   region.receiverId!=='crate:'+game.i+':'+game.seed||
   !Number.isFinite(region.originX)||!Number.isFinite(region.originZ)||
   region.originX!==backing?.originX||region.originZ!==backing?.originZ||
   typeof source?.moistureAt!=='function')
   throw new MaterialObservationError('Foreign terrain material region')
  let value
  try{value=source.moistureAt(x+region.originX,z+region.originZ)}
  catch(error){throw new MaterialObservationError('Terrain material observation failed',{cause:error})}
  if(value!==undefined&&(!Number.isFinite(value)||value<0||value>1))
   throw new MaterialObservationError('Invalid terrain material moisture')
  return value
 }
 const receiver=createHeightfieldImpactReceiver({base,recipeId,alignment:2,profiles,resistance,materialAt,admit,moistureAt,checkpoint:saved?.receiver??null})
 let visual=null,bridge=null,tick=0,last=null
 visit={base,field:receiver.field,sourceId,get receiver(){return receiver},get last(){return last},
  attachVisual(port){visual=port},attachBridge(port){bridge=port},detachBridge(port){if(bridge===port)bridge=null},
  resolve(terminals){
   // A prior checkpoint must still restore its exact physical/visual terrain.
   // The release is a compatibility reader, never admits further pilot edits.
   if(game.heightfieldMutationAllowed!==true||!visual||!bridge||bridge.failed||game.connection?.active||game.field!==receiver.field||typeof game.character?.stageHeightfieldEdit!=='function')return
   const currentTick=++tick
   let packets
   try{packets=orderedStimuli(terminals.map(terminal=>{
    const b=terminal.projectile,s=b.physicalStimulus,v=Math.hypot(b.vx,b.vy,b.vz)
    if(terminal.reason!=='ground'||terminal.target?.kind!=='terrain'||!terminal.contactPoint||terminal.owner!==game.p||!s||v<=0)throw RangeError('Invalid heightfield terminal')
    return contactStimulus(terminal,{...s,version:1,sourceId,tick:currentTick,direction:[b.vx/v,b.vy/v,b.vz/v],shape:'sphere'})
   }),currentTick)}catch(error){if(error instanceof TypeError||error instanceof RangeError){last={status:'denied',reason:'invalid-batch'};return}throw error}
   for(const packet of packets){
    let plan
    try{plan=receiver.prepare(packet)}
    catch(error){
     if(!(error instanceof MaterialObservationError))throw error
     last={status:'denied',reason:'material-state-unavailable'};continue
    }
    if(plan.status!=='prepared'){last=plan;continue}
    last=plan.commit([{stage:(field,result)=>game.character.stageHeightfieldEdit(field,result.bounds)},visual,bridge])
    game.level.heightfieldImpact={epoch,receiver:receiver.snapshot()}
   }
  }}
 return visit
}
