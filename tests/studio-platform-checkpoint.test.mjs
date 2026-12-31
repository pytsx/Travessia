import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,makeWorld,simulate,studioSpec,movementProfile,physicalTerrainExtent} from '../studio/world.js'
import {resolveCampaignCheckpoint,resolvePlayerSpawn} from '../studio/player-spawn.js'
import {characterController} from '@travessia/engine/character-controller'
import {studioMotion} from '../studio/player-motion.js'
import {spawnCharacter} from '@travessia/engine'
import {campaignData,campaignWorld,campaignVisit,sceneDoc} from '../studio/campaign.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {runStore} from '../studio/run-save.js'
const dt=1/60
function project(){const d=blank();d.entities.push({id:1,kind:'platform',x:0,z:3,y:0,scale:1,yaw:0,solid:true});d.movementProfile='explore'
 const m={when:'reach',title:'Saída',x:0,z:-3,radius:1,reward:'Luz'},edit=(type,extra={})=>authorChapter(d,{type,id:'platform-checkpoint',title:'Apoio',chapter:'Primeira',mission:m,...extra})
 edit('start');edit('mission');const first=d.campaign.active;edit('append',{chapter:'Segunda'});edit('mission',{chapter:'Segunda'});const second=d.campaign.active;edit('open',{scene:first});return {d,first,second}}
const store=()=>{const values=new Map();return {values,getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)}}
const host=(world,saved)=>{const terrain=makeWorld(world),sim=simulate(world,terrain,undefined,saved),physics=characterController(studioSpec,terrain.field,{extent:physicalTerrainExtent(world),splitSupport:false});physics.sync(sim.colliders());return {terrain,sim,physics,options:{field:terrain.field,obstacles:sim.colliders(),physics},dispose(){physics.dispose();sim.dispose()}}}
const authored=(pose)=>({version:1,x:pose.x,z:pose.z,yaw:pose.yaw})
function stand(h){const body=Object.assign(spawnCharacter(studioSpec,{x:0,z:7,yaw:0}),{pitch:-.04}),m=studioMotion(movementProfile('explore'));let ticks=0;while(body.z>3.5&&ticks<240){h.physics.sync(h.sim.colliders());m.step(body,dt,{z:1},h.terrain.field,h.physics);h.sim.step(dt);ticks++}for(let i=0;i<30;i++){m.step(body,dt,{z:0},h.terrain.field,h.physics);h.sim.step(dt);ticks++}assert.ok(body.grounded&&body.y>.15&&body.y<.25);return {body,ticks}}
test('accepted low platform campaign checkpoint reopens on same native support, while authoring spawn is still rejected',()=>{
 const {d,first,second}=project(),data=campaignData(d),original=JSON.stringify(d),exported=campaignWorld(data,data.document.entry),world=sceneDoc(data.document,first).world,s=store(),v=campaignVisit(campaignData(JSON.parse(JSON.stringify(exported))),{storage:s}),h=host(world);let restored
 try{
  const {body,ticks}=stand(h);assert.throws(()=>resolvePlayerSpawn(authored(body),h.options),/bloqueado/)
  const pose=resolveCampaignCheckpoint(body,h.options);assert.deepEqual(pose,{x:body.x,y:body.y,z:body.z,yaw:body.yaw,pitch:body.pitch});const runtime={time:ticks*dt,player:pose,objects:h.sim.saveObjects(),observers:{},patrol:{}}
  assert(v.save(runtime));const resumed=campaignVisit(data,{storage:s,restore:true});assert.equal(resumed.id,first);assert.deepEqual(resumed.resume,runtime)
  restored=host(resumed.world,resumed.resume);const accepted=resolveCampaignCheckpoint(resumed.resume.player,restored.options);assert.deepEqual(accepted,pose)
  const next=Object.assign(spawnCharacter(studioSpec,accepted),accepted,{grounded:true,support:accepted.y});restored.physics.step(next,dt,{dx:0,dz:0});assert.ok(next.grounded&&Math.abs(next.y-pose.y)<.005&&Math.hypot(next.x-pose.x,next.z-pose.z)<.005)
  const firstTick={x:next.x,y:next.y,z:next.z};const m=studioMotion(movementProfile('explore'));for(let n=0;n<250&&resumed.id===first&&next.z>-3;n++){m.step(next,dt,{z:1},restored.terrain.field,restored.physics);restored.sim.step(dt);const dest=resumed.step(next);if(dest){assert.equal(dest,second);resumed.enter(dest);break}}
  assert.equal(resumed.id,second);assert.deepEqual(resumed.items,['Luz']);assert.equal(JSON.stringify(d),original)
  console.log(JSON.stringify({ticks,pose,firstTick,destination:resumed.id,inventory:resumed.items}))
 }finally{restored?.dispose();h.dispose()}
})
test('unsupported, occupied, high, and unloaded-sector object checkpoints fail closed; terrain positions remain compatible',()=>{
 const {d,first}=project(),data=campaignData(d),world=sceneDoc(data.document,first).world,h=host(world)
 try{
  const {body}=stand(h),pose=resolveCampaignCheckpoint(body,h.options)
  for(const y of [0,.08,.28,.5])assert.throws(()=>resolveCampaignCheckpoint({...pose,y},h.options),/Apoio|Posição/)
  assert.throws(()=>resolveCampaignCheckpoint(pose,{...h.options,resident:false}),/Apoio/)
  const ground={x:0,z:7,y:0,pitch:-.04,yaw:0};assert.deepEqual(resolveCampaignCheckpoint(ground,h.options),ground);assert.deepEqual(resolveCampaignCheckpoint(ground,{...h.options,resident:false}),ground)
  const s=store(),v=campaignVisit(data,{storage:s}),runtime={time:2,player:pose,objects:{},observers:{},patrol:{}};assert(v.save(runtime));const before=[...s.values],port=runStore(data,s,id=>sceneDoc(data.document,id).world)
  assert.equal(port.write({...port.entry.value,runtime:{...runtime,player:{...pose,y:.5}}}),'invalid');assert.deepEqual([...s.values],before)
 }finally{h.dispose()}
})
