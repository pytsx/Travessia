import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {campaignFormation} from '../src/campaign-genesis.js'
import {prepareCharacters,characterWorld} from '../../../engine/src/character-controller.js'
import {contactStimulus} from '../../../engine/src/physical-stimuli.js'
import {prototypePhysicalMaterials as profiles,prototypeResistance as resistance,materialResponse} from '../../../engine/src/physical-materials.js'
import {materialSiteAt} from '../../../engine/src/material-relations.js'
import {terrainSurfaceDepositSteps} from '../../../engine/src/terrain-surface-deposit.js'
import {finishSteps} from '../../../engine/src/preparation.js'

test('mature native Selva deposit and physical impact read the same authored matter and live moisture owner',async()=>{
 await prepareCharacters()
 const game=new Game({...fresh('Aged Selva physical material'),...campaignFormation(42),origin:'fire'},undefined,{heightfieldImpact:true,heightfieldMutationAllowed:true})
 const base=game.field,terrain=game.prepareHeightfieldVisit(base),field=terrain.field
 game.field=field
 const world=characterWorld(field,{extent:base.resolution*base.step/2,resolution:288});world.sync([])
 const profile=base.spec.valley.surfaceDeposit,oracle={...base,genesis:null}
 // Remove only historical contribution to coverage on the same actual
 // terrain. This diagnostic does not replace the native gameplay field.
 finishSteps(terrainSurfaceDepositSteps(oracle,{profile,seed:base.seed,bounds:base.bounds,bank:base.bank,path:base.path,surface:base.surface}))
 const materialAt=(source,p)=>source.surfaceMaterialAt?.(p.x,p.z)??'dry-loam'
 const cast=(x,z,source=base)=>world.sweepHeightfieldContact({x,y:base.height(x,z)+2,z},{x,y:base.height(x,z)-2,z},.04,{materialAt:p=>materialAt(source,p)})
 const deposited=cast(-27,1.5),without=cast(-27,1.5,oracle)
 assert.deepEqual(deposited.contactPoint,without.contactPoint)
 assert.equal(deposited.surface.materialId,'river-sand');assert.equal(without.surface.materialId,'dry-loam')
 assert.equal(game.environment.sampleSurface(deposited.contactPoint),'river-sand')
 const hp=deposited.contactPoint,hist=base.genesis.sampleAt(hp.x,hp.z)
 assert.ok(hist.sediment>.09);assert.equal(oracle.heights,base.heights)
 const point=cast(-15,18),initial=point.contactPoint
 assert.equal(point.surface.materialId,'dry-loam')
 const packet=contactStimulus({...point,contactId:'native:1'},{version:1,sourceId:terrain.sourceId,tick:15,mode:'impact',shape:'sphere',direction:[0,-1,0],energyJ:104,radiusM:.35,durationTicks:0})
 const initialSnapshot=terrain.receiver.snapshot(),material=profiles['dry-loam'],rule=resistance['dry-loam']
 const coast=game.materialState.moisture,legacy=materialResponse(packet,material,rule,{availableM3:1})
 const nativeStage={stage:(next,result)=>world.stageHeightfieldEdit(next,result.bounds)}
 let reopened
 try{
  // No admitted regional cell yet: preserve the pre-capability recipe's
  // own baseline, not a new generic water value.
  assert.equal(coast.moistureAt(initial.x,initial.z),undefined)
  const dormant=terrain.receiver.prepare(packet);assert.equal(dormant.status,'prepared');assert.equal(dormant.result.ledger.onsetJ,legacy.onsetJ)
  game.climate.update(.25,game.p.x,game.p.z,.25);game.materialState.step()
  const wet=coast.moistureAt(initial.x,initial.z),site=materialSiteAt(base,hp.x,hp.z,{moisture:coast.moistureAt(hp.x,hp.z)})
  assert.ok(site.sediment>.75&&site.moisture>.7&&wet>.5)
  assert.equal(materialResponse(packet,material,rule,{availableM3:1,moisture:wet}).kind,'deform')
  assert.equal(terrain.receiver.prepare(packet).reason,'material-resistant')
  assert.deepEqual(terrain.receiver.snapshot(),initialSnapshot);assert.deepEqual(cast(-15,18).contactPoint,initial)
  // Foreign owner or inconsistent origin must fail closed rather than
  // silently grant the drier prototype's permission.
  const sameRegion=game.materialRegion
  try{
   game.materialRegion={...sameRegion,originZ:sameRegion.originZ-260}
   assert.throws(()=>terrain.receiver.prepare(packet),/Foreign terrain material region/)
  }finally{game.materialRegion=sameRegion}
  // Fault injection at the authority boundary: an admitted owner whose
  // observation fails is not equivalent to an absent resident cell.
  const sameCoordinator=game.materialState
  try{
   const fault={regions:[sameRegion],moisture:{moistureAt(){throw Error('observation unavailable')}}}
   game.materialState=fault;sameRegion.coordinator=fault
   assert.throws(()=>terrain.receiver.prepare(packet),/Terrain material observation failed/)
   fault.moisture.moistureAt=()=>NaN
   assert.throws(()=>terrain.receiver.prepare(packet),/Invalid terrain material moisture/)
  }finally{game.materialState=sameCoordinator;sameRegion.coordinator=sameCoordinator}
  assert.deepEqual(terrain.receiver.snapshot(),initialSnapshot)
  // Actual deterministic clear weather from the same regional coordinator:
  // its existing clock accepts aligned updates and analytically relaxes
  // dormant observations between them. No synthetic moisture assignment.
  game.climate.set('clear')
  for(let t=15;t<=195;t+=15){game.climate.update(t,game.p.x,game.p.z,t);game.materialState.step()}
  const dry=coast.moistureAt(initial.x,initial.z),response=materialResponse(packet,material,rule,{availableM3:1,moisture:dry})
  assert.ok(dry<.30);assert.equal(response.kind,'remove')
  const plan=terrain.receiver.prepare(packet);assert.equal(plan.status,'prepared');assert.equal(plan.result.ledger.onsetJ,response.onsetJ)
  assert.deepEqual(cast(-15,18).contactPoint,initial)
  assert.throws(()=>plan.commit([nativeStage,{stage(){return{commit(){throw Error('disk failure')},rollback(){}}}}]),/disk failure/)
  assert.deepEqual(cast(-15,18).contactPoint,initial);assert.deepEqual(terrain.receiver.snapshot(),initialSnapshot)
  const accepted=terrain.receiver.prepare(packet);assert.equal(accepted.status,'prepared');accepted.commit([nativeStage])
  assert.equal(terrain.receiver.revision,1)
  const ledger=accepted.result.ledger
  assert.ok(ledger.removedM3>0);assert.equal(ledger.removedKg,ledger.removedM3*material.densityKgM3)
  assert.equal(ledger.removedKg,ledger.sinkKg);assert.equal(ledger.removedM3,ledger.sinkM3)
  assert.ok(cast(-15,18).contactPoint.y<initial.y)
  // Preserve the strictly existing checkpoint schema and compatibility
  // reader. The new port is a read of regional state, not another save.
  const saved=JSON.parse(JSON.stringify(game.data))
  saved.levels[0].heightfieldImpact={epoch:1,receiver:terrain.receiver.snapshot()}
  saved.regionalMaterialState=game.materialState.checkpoint();saved.weatherFieldTime=195
  reopened=new Game(saved,undefined,{heightfieldMutationAllowed:false})
  const restored=reopened.prepareHeightfieldVisit(reopened.field)
  assert.deepEqual(restored.receiver.snapshot(),terrain.receiver.snapshot())
  assert.deepEqual(restored.field.heights,field.heights);assert.equal(restored.field.height(initial.x,initial.z),field.height(initial.x,initial.z))
  assert.equal(reopened.materialState.moisture.moistureAt(initial.x,initial.z),dry)
  assert.equal(reopened.heightfieldMutationAllowed,false)
  console.log({deposit:deposited.surface.materialId,sediment:hist.sediment,wet,dry,energy:packet.energyJ,wetRupture:materialResponse(packet,material,rule,{availableM3:1,moisture:wet}).ruptureJ,dryRupture:response.ruptureJ,removedKg:ledger.removedKg})
 }finally{world.dispose();game.disposeMotion();reopened?.disposeMotion()}
})
