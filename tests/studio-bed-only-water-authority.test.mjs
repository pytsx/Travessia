import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {blank,makeWorld,simulate,validate,studioSpec,movementProfile,defaultBasin,physicalTerrainExtent} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {resolvePlayerSpawn,resolveCampaignTarget,resolveCampaignCheckpoint} from '../studio/player-spawn.js'
import {terrainProfileField} from '../studio/terrain-profile.js'
import {defaultRiverCrossing} from '@travessia/engine/river-crossing'
import {characterController} from '@travessia/engine/character-controller'
import {spawnCharacter} from '@travessia/engine'
import {studioMotion} from '../studio/player-motion.js'
import {campaignData,campaignVisit,campaignWorld,sceneDoc,checkCampaign} from '../studio/campaign.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {territory} from '@travessia/engine/living-environment'
import {history} from '../studio/history.js'

const source=JSON.parse(readFileSync(new URL('./fixtures/selva-terrain-profile-v1.json',import.meta.url)))
const base=()=>({...blank(),terrainProfile:structuredClone(source),environment:{...environmentDefaults,mode:'outdoor'}})
const point=Object.freeze({version:1,x:10.5,z:10,yaw:0})
const copy=x=>JSON.parse(JSON.stringify(x))
const store=()=>{const values=new Map();return {values,getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)}}

function host(world,saved){
 const terrain=makeWorld(world),sim=simulate(world,terrain,undefined,saved),physics=characterController(studioSpec,terrain.field,{extent:physicalTerrainExtent(world),splitSupport:false})
 physics.sync(sim.colliders())
 return {terrain,sim,physics,options:{field:terrain.field,obstacles:sim.colliders(),physics},dispose(){physics.dispose();sim.dispose()}}
}
const pose=p=>({x:p.x,y:p.y,z:p.z,yaw:p.yaw,pitch:p.pitch})

test('absent crossing is actual bed-only authoring, not the analytic river underneath the imported profile',()=>{
 const d=base(),h=history(d,{load:validate,validate})
 const bed=makeWorld(h.document).field
 const raw=terrainProfileField(source)
 assert.equal(bed.height,bed.bed);assert.equal(bed.riverWater,undefined)
 assert.ok(bed.submerged({...point,y:0},0,1)>.6)
 // Direct native field still owns real analytical water; do not infer
 // dryness merely from absence of the Studio wrapper.
 assert.notEqual(raw.height,raw.bed);assert.throws(()=>resolvePlayerSpawn(point,{field:raw}),/submerso/)
 const dry={...bed,submerged:undefined}
 let recovered=0,dryCount=0
 for(let x=-25;x<=25;x+=.5)for(let z=0;z<=30;z+=.5){
  const pos={version:1,x,z,yaw:0}
  let expected
  try{expected=resolvePlayerSpawn(pos,{field:dry})}catch(error){
   assert.throws(()=>resolvePlayerSpawn(pos,{field:bed}),new RegExp(error.message.replace(/[.*+?^$()|[\]\\]/g,'\\$&')));continue
  }
  assert.deepEqual(resolvePlayerSpawn(pos,{field:bed}),expected)
  if(bed.submerged({...pos,y:0},0,1)>.01)recovered++;else dryCount++
 }
 assert(recovered>1000&&dryCount>0)
 assert.deepEqual(resolveCampaignTarget(point,{field:bed}),resolvePlayerSpawn(point,{field:bed}))
 assert.throws(()=>resolvePlayerSpawn({...point,x:1000},{field:bed}),/fora/)
 assert.throws(()=>resolvePlayerSpawn(point,{field:bed,obstacles:[{x:point.x,z:point.z,r:1,bottom:-2,top:2}]}),/bloqueado/)
 h.edit(q=>{q.riverCrossing={...defaultRiverCrossing}})
 const active=makeWorld(h.document)
 assert.ok(active.river&&active.field.riverWater)
 assert.throws(()=>resolvePlayerSpawn(point,{field:active.field}),/submerso/)
 const deck={version:1,x:0,z:active.field.crossing,yaw:0}
 assert.ok(resolvePlayerSpawn(deck,{field:active.field}))
 h.edit(q=>{delete q.riverCrossing})
 assert.deepEqual(resolvePlayerSpawn(point,{field:makeWorld(h.document).field}),resolvePlayerSpawn(point,{field:bed}))
 h.undo();assert.throws(()=>resolvePlayerSpawn(point,{field:makeWorld(h.document).field}),/submerso/)
 h.redo();assert.ok(resolvePlayerSpawn(point,{field:makeWorld(h.document).field}))
 console.log({recovered,dryCount,ground:bed.height(point.x,point.z)})
})

test('bed-only native Play position is supported and actual campaign durable save reopens at its own dry feet',()=>{
 const d={...base(),playerSpawn:{...point},movementProfile:'explore'}
 const m={when:'reach',title:'Saída',x:15,z:10,radius:1,reward:'Luz'}
 const edit=(type,extra={})=>authorChapter(d,{type,id:'bed-only-visit',title:'Leito seco',chapter:'Primeira',mission:m,...extra})
 edit('start');edit('mission')
 const data=campaignData(d),original=JSON.stringify(d),exported=campaignWorld(data,data.document.entry),world=sceneDoc(data.document,data.document.entry).world
 const s=store(),h=host(world);let restored
 try{
  assert.doesNotThrow(()=>checkCampaign(data))
  assert.equal(h.terrain.river,undefined)
  assert.equal(h.sim.riverActive,false)
  const admitted=resolvePlayerSpawn(point,h.options)
  const body=Object.assign(spawnCharacter(studioSpec,admitted.position),{pitch:-.04}),motion=studioMotion(movementProfile('explore'))
  for(let i=0;i<120;i++){motion.step(body,1/60,{},h.terrain.field,h.physics);h.sim.step(1/60)}
  assert(body.grounded&&Math.abs(body.y)<.035)
  assert.equal(motion.stats.mode,'idle');assert(h.terrain.field.submerged(body,0,1)>.5)
  const accepted=resolveCampaignCheckpoint(body,h.options)
  assert.deepEqual(accepted,pose(body))
  const v=campaignVisit(campaignData(copy(exported)),{storage:s}),runtime={time:2,player:accepted,objects:h.sim.saveObjects(),observers:{},patrol:{}}
  assert(v.save(runtime))
  const resumed=campaignVisit(data,{storage:s,restore:true});assert.deepEqual(resumed.resume,runtime)
  restored=host(resumed.world,resumed.resume)
  assert.equal(restored.sim.riverActive,false)
  assert.deepEqual(resolveCampaignCheckpoint(resumed.resume.player,restored.options),accepted)
  const next=Object.assign(spawnCharacter(studioSpec,accepted),accepted,{grounded:true,support:accepted.y})
  restored.physics.step(next,1/60,{dx:0,dz:0});assert(next.grounded&&Math.abs(next.y-accepted.y)<.01)
  assert.equal(JSON.stringify(d),original)
  console.log({accepted,grounded:body.grounded,feet:body.y+h.terrain.field.height(body.x,body.z)})
 }finally{restored?.dispose();h.dispose()}
})

test('bed-only raised native support is not falsely wet in the checkpoint support branch',()=>{
 const d={...base(),entities:[{id:1,kind:'platform',x:point.x,z:point.z,y:0,scale:1,yaw:0,solid:true}]}
 const h=host(d);let reopened
 try{
  assert.equal(h.terrain.field.height,h.terrain.field.bed)
  const b=Object.assign(spawnCharacter(studioSpec,{...point,y:.4}),{pitch:0})
  for(let i=0;i<120;i++)h.physics.step(b,1/60,{dx:0,dz:0})
  assert(b.grounded&&b.y>.15&&b.y<.25)
  assert(h.terrain.field.submerged(b,0,1)>.3)
  assert.throws(()=>resolvePlayerSpawn(point,h.options),/bloqueado/)
  const saved=resolveCampaignCheckpoint(b,h.options)
  assert.deepEqual(saved,pose(b))
  reopened=host(copy(d))
  assert.deepEqual(resolveCampaignCheckpoint(copy(saved),reopened.options),saved)
  console.log({raised:saved.y,analyticDepth:h.terrain.field.submerged(b,0,1)})
 }finally{reopened?.dispose();h.dispose()}
})

test('real shallow pools, real native crossings and legacy painted-river checkpoints retain their policy',()=>{
 const shallow=makeWorld(validate({...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},water:{...defaultBasin}})).field
 assert.throws(()=>resolvePlayerSpawn({version:1,x:0,z:2,yaw:0},{field:shallow}),/submerso/)
 assert.throws(()=>resolveCampaignCheckpoint({x:0,z:2,y:0,pitch:0,yaw:0},{field:shallow}),/submerso/)
 const active=makeWorld(validate({...base(),riverCrossing:{...defaultRiverCrossing}})).field
 assert.throws(()=>resolvePlayerSpawn(point,{field:active}),/submerso/)
 assert.throws(()=>resolveCampaignCheckpoint({...point,y:0,pitch:0},{field:active}),/submerso/)
 const deck={x:0,z:active.crossing,y:0,yaw:0,pitch:0}
 assert.deepEqual(resolveCampaignCheckpoint(deck,{field:active}),deck)
 const painted=makeWorld(validate({...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},ecology:{...territory(42),strokes:[{kind:'river',points:[[-29,-6],[2,-8],[22,-4]],radius:2.5,strength:1,softness:.4,erase:false}]}})).field
 const wet={version:1,x:11.5,z:-6,yaw:0},saved={x:wet.x,z:wet.z,y:0,yaw:0,pitch:0}
 assert(painted.riverWater.submerged({...wet,y:0},0,1)>.6)
 assert.throws(()=>resolvePlayerSpawn(wet,{field:painted}),/submerso/)
 assert.deepEqual(resolveCampaignCheckpoint(saved,{field:painted}),saved)
 assert.ok(resolveCampaignTarget(wet,{field:painted}))
})
