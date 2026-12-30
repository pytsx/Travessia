import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {prepareCampaignLink} from '../games/divina-comedia/src/campaign-bridge-state.js'
import {castGift} from '../games/divina-comedia/src/dons.js'
import {characterWorld,prepareCharacters} from '../engine/src/character-controller.js'
import {bridgeTerrainMesh} from '../games/divina-comedia/src/campaign-bridge-layout.js'
import {terrainSurfaceSteps,stageTerrainSurfaceEdit} from '../engine/src/terrain-surface.js'
import {terrainHorizon} from '../engine/src/terrain-horizon.js'
import {sectors} from '../engine/src/sectors.js'
import {finishSteps} from '../engine/src/preparation.js'
import * as T from 'three'
await prepareCharacters()
const data=()=>({...fresh('Heightfield campaign host'),origin:'fire',seeds:{0:42,1:43}})
test('normal Game opt-in uses real paid projectile path and restores visit before bridge staging; no edit without all ports',()=>{
 const g=new Game(data(),()=>{},{heightfieldImpact:true})
 const prepared=prepareCampaignLink(g)
 assert.ok(g.heightfieldVisit);assert.equal(g.field,prepared.layout.source);assert.equal(g.field,g.heightfieldVisit.field)
 const owner=g.heightfieldVisit,base=owner.base,extent=base.step*base.resolution/2,start=base.heights.slice()
 g.createMotion();g.prepareForestVisit()
 const visualGeometry=finishSteps(terrainSurfaceSteps({field:g.field,extent,maskAt:(_x,_z,ny,out)=>{out[0]=ny;out[1]=1;out[2]=1},obstacles:g.obstacles})),m=new T.Mesh(visualGeometry,new T.MeshStandardMaterial()),horizon=terrainHorizon(m,192),sector=sectors(m,192,192,4,4,false,.06)
 sector.enableGridPositionEdits();visualGeometry.computeBoundingBox();visualGeometry.computeBoundingSphere()
 const v={stage:field=>stageTerrainSurfaceEdit({mesh:m,field,extent,maskAt:(_x,_z,ny,out)=>{out[0]=ny;out[1]=1;out[2]=1},obstacles:g.obstacles,sector,horizon})}
 const bridge=characterWorld(g.field,{streamedTerrain:true,extent:320})
 for(let row=0;row<288;row+=12){const mesh=bridgeTerrainMesh(g.field,0,288,row,row+12);bridge.addTerrain('source-0-'+row,mesh.vertices,mesh.indices)}bridge.sync([])
 const port={stage(field,result){const stages=[];for(let row=0;row<288;row+=12){if((row+12)*2*extent/288-extent<result.bounds.minZ||row*2*extent/288-extent>result.bounds.maxZ)continue;const mesh=bridgeTerrainMesh(field,0,288,row,row+12);stages.push(bridge.stageTerrainPartEdit('source-0-'+row,mesh.vertices,mesh.indices))}return {commit(){stages.forEach(s=>s.commit())},rollback(){stages.reverse().forEach(s=>s.rollback())}}}}
 g.mode='play';g.equip('fire');Object.assign(g.p,{x:-15,z:24,y:0,support:0,deck:0,yaw:0});g.p.pitch=Math.atan2(g.field.height(-15,18)-g.eye(g.p)+.1,6)
 // No fake projectile: real charged action/cooldown/mana and native terminal.
 let terminal
 g.onProjectileEvent=e=>{if(e.type==='terminated')terminal=e}
 function cast(target=g){target.onProjectileEvent=e=>{if(e.type==='terminated')terminal=e};target.p.mana=100;target.time+=2;target.p.wait=0;const before=target.data.spells;castGift(target,'fire',true);assert.equal(target.data.spells,before+1);assert.ok(target.p.mana<100);assert.equal(target.shots.length,1);for(let i=0;i<180&&target.shots.length;i++)target.projectiles(1/60);assert.equal(target.shots.length,0);return terminal}
 owner.attachVisual(v)
 const first=cast();console.log('first actual terminal',first.reason,first.contactPoint)
 assert.equal(first.reason,'ground');assert.equal(owner.receiver.revision,0)
 owner.attachBridge(port)
 const timings=[],originalResolve=owner.resolve;owner.resolve=terminals=>{const t=performance.now();try{return originalResolve(terminals)}finally{timings.push(performance.now()-t)}};const profile={}
 function timed(name,stage){return (...args)=>{const t=performance.now(),s=stage(...args);profile[name+'Prepare']=performance.now()-t;return {commit(){const t=performance.now();try{s.commit()}finally{profile[name+'Commit']=performance.now()-t}},rollback(){s.rollback()}}}}
 g.character.stageHeightfieldEdit=timed('native',g.character.stageHeightfieldEdit)
 owner.attachVisual({stage:timed('visual',v.stage)});owner.attachBridge({stage:timed('bridge',port.stage)})
 const t0=performance.now(),second=cast();console.log('actual paid projectile sequence CPU ms',performance.now()-t0,'transaction incl native+visual+bridge',timings,profile);console.log('second actual terminal',second.reason,second.contactPoint,owner.last)
 assert.equal(second.reason,'ground');assert.equal(owner.last.status,'committed');assert.equal(owner.receiver.revision,1);assert.equal(g.level.heightfieldImpact.receiver.revision,1)
 assert.deepEqual(base.heights,start)
 assert.ok(visualGeometry.attributes.position.array[3*owner.last.changed[0]+1]===g.field.heights[owner.last.changed[0]])
 const probe={version:1,sourceId:'test',eventId:'path',tick:1,positionM:[0,g.field.height(0,0),0],direction:[0,-1,0],shape:'sphere',mode:'impact',energyJ:6000,radiusM:.35,durationTicks:0}
 assert.equal(owner.receiver.prepare(probe).reason,'protected-footprint')
 g.connection={active:true};assert.equal(owner.receiver.prepare({...probe,eventId:'bridge',positionM:[-15,g.field.height(-15,18),18]}).reason,'protected-footprint');g.connection=null
 const saved=JSON.parse(JSON.stringify(g.data)),r=new Game(saved)
 const rebuilt=prepareCampaignLink(r);assert.equal(r.heightfieldVisit.receiver.revision,1);assert.equal(r.field,rebuilt.layout.source);assert.deepEqual(r.field.heights,g.field.heights);assert.notEqual(r.heightfieldVisit.sourceId,owner.sourceId)
 const plain=new Game(data(),()=>{},{heightfieldImpact:true,heightfieldMutationAllowed:false});assert.equal(prepareCampaignLink(plain).layout.source,plain.field);assert.equal(plain.heightfieldVisit,null)
 const readonly=new Game(structuredClone(saved),()=>{},{heightfieldImpact:true,heightfieldMutationAllowed:false})
 try{
  const restored=prepareCampaignLink(readonly),compat=readonly.heightfieldVisit
  assert.equal(compat.receiver.revision,1);assert.equal(readonly.field,restored.layout.source)
  assert.deepEqual(readonly.field.heights,g.field.heights)
  readonly.createMotion();readonly.prepareForestVisit();readonly.mode='play';readonly.equip('fire')
  Object.assign(readonly.p,{x:-15,z:24,y:0,support:0,deck:0,yaw:0})
  readonly.p.pitch=Math.atan2(readonly.field.height(-15,18)-readonly.eye(readonly.p)+.1,6)
  let staged=0;const rejectStage=()=>{staged++;throw Error('Release attempted terrain mutation')}
  compat.attachVisual({stage:rejectStage});compat.attachBridge({stage:rejectStage});readonly.character.stageHeightfieldEdit=rejectStage
  const checkpoint=structuredClone(readonly.level.heightfieldImpact),heights=readonly.field.heights.slice()
  assert.equal(cast(readonly).reason,'ground')
  assert.equal(staged,0);assert.equal(compat.receiver.revision,1)
  assert.deepEqual(readonly.level.heightfieldImpact,checkpoint);assert.deepEqual(readonly.field.heights,heights)
 }finally{readonly.disposeForestVisit();readonly.disposeMotion()}
 bridge.dispose();g.disposeMotion();g.disposeForestVisit();r.disposeMotion();plain.disposeMotion();visualGeometry.dispose();m.material.dispose()
})
