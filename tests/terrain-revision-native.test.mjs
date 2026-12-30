import test from 'node:test'
import assert from 'node:assert/strict'
import {terrainRevisionQueue} from '../engine/src/terrain-revision-queue.js'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {prepareCampaignLink} from '../games/divina-comedia/src/campaign-bridge-state.js'
import {bridgeTerrainMesh} from '../games/divina-comedia/src/campaign-bridge-layout.js'
import {characterWorld,prepareCharacters} from '../engine/src/character-controller.js'
await prepareCharacters()
test('real native staged rows stay inaccessible until latest source revision; coalesces repeated physical contact and reload rebuilds exact',()=>{
 const game=new Game({...fresh('Selva deferred source'),origin:'fire',seeds:{0:42,1:43}},()=>{},{heightfieldImpact:true}),layout=prepareCampaignLink(game).layout
 const visit=game.heightfieldVisit,field=visit.field,extent=field.resolution*field.step/2
 const bridge=characterWorld(field,{streamedTerrain:true,extent:320}),motion=characterWorld(field,{extent,resolution:288})
 const mesh=row=>bridgeTerrainMesh(field,0,288,row,row+12)
 for(let row=0;row<288;row+=12){const m=mesh(row);bridge.addTerrain('source-'+row,m.vertices,m.indices)}bridge.sync([]);motion.sync([])
 const q=terrainRevisionQueue({preparePart(row){const m=mesh(row);return bridge.stageTerrainPartEdit('source-'+row,m.vertices,m.indices)}})
 const port={stage(_next,result){const parts=[];for(let row=0;row<288;row+=12)if((row+12)*2*extent/288-extent>=result.bounds.minZ&&row*2*extent/288-extent<=result.bounds.maxZ)parts.push(row);return q.stage(parts,result.revision)}}
 const from={x:-15,y:3,z:18},to={x:-15,y:-2,z:18},hit=()=>motion.sweepHeightfieldContact(from,to,.04),bridgeHit=()=>bridge.sweepTerrainContact(from,to,.04),initial=bridgeHit()
 function impact(id){
  const contact=hit().contactPoint,packet={version:1,sourceId:'test',eventId:id,tick:1,positionM:[contact.x,contact.y,contact.z],direction:[0,-1,0],mode:'impact',shape:'sphere',energyJ:6000,radiusM:.35,durationTicks:0}
  const plan=visit.receiver.prepare(packet);assert.equal(plan.status,'prepared');return plan.commit([{stage:(next,result)=>motion.stageHeightfieldEdit(next,result.bounds)},port])
 }
 const first=impact('first');assert.equal(q.ready,false);assert.deepEqual(bridgeHit(),initial)
 q.work();assert.equal(q.ready,false);const second=impact('second');assert.equal(q.targetRevision,2);assert.equal(q.ready,false);assert.deepEqual(bridgeHit(),initial)
 const durations=[];while(!q.ready){const t=performance.now();assert.ok(q.work());durations.push(performance.now()-t)}
 assert.equal(q.appliedRevision,2);assert.ok(Math.abs(bridgeHit().contactPoint.y-hit().contactPoint.y)<1e-5)
 const saved=JSON.parse(JSON.stringify(visit.receiver.snapshot()))
 game.level.heightfieldImpact={epoch:1,receiver:saved}
 const reloaded=new Game(JSON.parse(JSON.stringify(game.data))),newLayout=prepareCampaignLink(reloaded).layout,newBridge=characterWorld(newLayout.source,{streamedTerrain:true,extent:320})
 for(let row=0;row<288;row+=12){const m=bridgeTerrainMesh(newLayout.source,0,288,row,row+12);newBridge.addTerrain('source-'+row,m.vertices,m.indices)}
 assert.equal(reloaded.heightfieldVisit.receiver.revision,2);assert.deepEqual(newLayout.source.heights,field.heights);assert.deepEqual(newBridge.sweepTerrainContact(from,to,.04),bridgeHit())
 assert.equal(layout.source,field);assert.ok(first.ledger.removedM3>0&&second.ledger.removedM3>0)
 console.log('Native queue two impacts, revision',q.appliedRevision,'work durations',durations)
 newBridge.dispose();motion.dispose();bridge.dispose();game.disposeMotion();reloaded.disposeMotion()
})
