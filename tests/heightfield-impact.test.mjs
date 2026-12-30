import test from 'node:test'
import assert from 'node:assert/strict'
import {terrainGrid} from '../engine/src/terrain.js'
import {createHeightfieldImpactReceiver} from '../engine/src/heightfield-impact.js'
import {prototypePhysicalMaterials as profiles,prototypeResistance as resistance} from '../engine/src/physical-materials.js'
import {contactStimulus} from '../engine/src/physical-stimuli.js'
import {characterWorld,prepareCharacters} from '../engine/src/character-controller.js'
import {terrainSurfaceSteps,stageTerrainSurfaceEdit} from '../engine/src/terrain-surface.js'
import {sectors} from '../engine/src/sectors.js'
import {terrainHorizon} from '../engine/src/terrain-horizon.js'
import * as T from 'three'
import {finishSteps} from '../engine/src/preparation.js'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {bridgeTerrainMesh} from '../games/divina-comedia/src/campaign-bridge-layout.js'
await prepareCharacters()
const packet=(x,y,z,id='a',energyJ=500,radiusM=.2)=>({version:1,sourceId:'test',eventId:id,tick:1,positionM:[x,y,z],direction:[0,-1,0],shape:'sphere',mode:'impact',energyJ,radiusM,durationTicks:0})
const noop={stage(){return {commit(){},rollback(){}}}}
const opts=base=>({base,recipeId:'same-seed',alignment:2,profiles,resistance,materialAt:()=> 'dry-loam',admit:()=>true})
test('bounded coarse material receiver conserves actual f32 triangle-integrated removal and deduplicates across reopen; no base mutation',()=>{
 const base=terrainGrid(12,32,()=>2),pristine=base.heights.slice(),receiver=createHeightfieldImpactReceiver(opts(base)),p=packet(.4,2,.2),staged=receiver.prepare(p)
 assert.equal(staged.status,'prepared');assert.deepEqual(receiver.field.heights,pristine);assert.deepEqual(base.heights,pristine)
 assert.equal(receiver.revision,0);const answer=staged.commit([noop]),l=answer.ledger
 const volume=pristine.reduce((sum,y,i)=>sum+(y-receiver.field.heights[i])*base.step**2,0)
 assert.equal(l.removedM3,volume);assert.ok(l.removedM3>0&&l.removedM3<=4*Math.PI*.2**3/3);assert.equal(l.sinkM3,l.removedM3);assert.equal(l.removedKg,l.removedM3*profiles['dry-loam'].densityKgM3);assert.ok(l.onsetJ+l.workJ<=l.inputJ)
 assert.deepEqual(base.heights,pristine);assert.equal(receiver.prepare(p).reason,'duplicate')
 const snapshot=JSON.parse(JSON.stringify(receiver.snapshot())),reopened=createHeightfieldImpactReceiver({...opts(base),checkpoint:snapshot})
 assert.deepEqual(reopened.field.heights,receiver.field.heights);assert.deepEqual(reopened.snapshot(),snapshot);assert.equal(reopened.prepare(p).reason,'duplicate');assert.throws(()=>staged.commit([noop]),/stale/)
 assert.throws(()=>createHeightfieldImpactReceiver({...opts(base),checkpoint:{...snapshot,recipeId:'another'}}),/snapshot/)
 assert.throws(()=>createHeightfieldImpactReceiver({...opts(base),admit:()=>false,checkpoint:snapshot}),/Protected/)
 assert.throws(()=>createHeightfieldImpactReceiver({...opts(base),checkpoint:{...snapshot,revision:0,seen:[]}}),/snapshot/)
 const rock=createHeightfieldImpactReceiver({...opts(base),materialAt:()=> 'fractured-scree'})
 assert.equal(rock.prepare(p).reason,'material-resistant');assert.equal(rock.prepare(packet(.4,2,.2,'strong',6000,.35)).status,'prepared')
 const protectedReceiver=createHeightfieldImpactReceiver({...opts(base),admit:()=>false});assert.equal(protectedReceiver.prepare(p).reason,'protected-footprint')
 const mixed=createHeightfieldImpactReceiver({...opts(base),materialAt:(x)=>x<0?'fractured-scree':'dry-loam'});assert.equal(mixed.prepare(p).reason,'mixed-material')
})

test('actual Selva source, common 192/288 lattice offsets, native shape same contact identity, rollback + save replay without cache mutation',()=>{
 const game=new Game({...fresh('Heightfield receiver proof'),origin:'fire',seeds:{0:42,1:43}}),base=game.field,initial=base.heights.slice(),extent=base.resolution*base.step/2,materialAt=(x,z)=>base.surfaceMaterialAt?.(x,z)??'dry-loam',x=-15,z=18,point={x,z}
 const admit=({bounds})=>{const {minX,maxX,minZ,maxZ}=bounds;for(let pz=minZ;pz<=maxZ;pz+=base.step)for(let px=minX;px<=maxX;px+=base.step){if(Math.abs(px)>48||Math.abs(pz)>40||base.bank(px,pz)<5||base.bridge(px,pz)||Math.abs(px-base.path(pz))<5)return false}
   return !game.scenery.some(o=>{const dx=Math.max(minX-o.x,0,o.x-maxX),dz=Math.max(minZ-o.z,0,o.z-maxZ);return Math.hypot(dx,dz)<(o.r??.3)+.5})}
 const receiver=createHeightfieldImpactReceiver({...opts(base),materialAt,admit}),world=characterWorld(receiver.field,{extent,resolution:288});world.sync([])
 const maskAt=(_x,_z,ny,out)=>{out[0]=ny;out[1]=1;out[2]=1},material=new T.MeshStandardMaterial(),geo=finishSteps(terrainSurfaceSteps({field:receiver.field,extent,maskAt,obstacles:game.obstacles})),pos=geo.attributes.position,mesh=new T.Mesh(geo,material),horizon=terrainHorizon(mesh,192),select=sectors(mesh,192,192,4,4,false,.06)
 select.enableGridPositionEdits();geo.computeBoundingBox();geo.computeBoundingSphere()
 const camera=new T.PerspectiveCamera(50,1,.05,180);camera.position.set(x,base.height(x,z)+4,z+5);camera.lookAt(x,base.height(x,z),z);camera.updateMatrixWorld(true);select(camera,null,horizon(camera));const drawBefore=geo.drawRange.count,indexBefore=geo.index.array.slice();assert.ok(drawBefore<geo.index.count)
 const from={x,y:base.height(x,z)+2,z},to={x,y:base.height(x,z)-2,z}
 const hit=()=>world.sweepHeightfieldContact(from,to,.04,{materialAt:p=>materialAt(p.x,p.z)}),first=hit();assert.equal(first.surface.materialId,'dry-loam')
 const stimulus=contactStimulus({...first,contactId:'native:1'},{version:1,sourceId:'game-proof',tick:1,direction:[0,-1,0],shape:'sphere',mode:'impact',energyJ:6000,radiusM:.35,durationTicks:0}),plan=receiver.prepare(stimulus)
 assert.equal(plan.status,'prepared',JSON.stringify(plan));const nativeStage=[],physics={stage(next,result){const t=performance.now(),s=world.stageHeightfieldEdit(next,result.bounds);nativeStage.push(performance.now()-t);return s}}
 const bridge=characterWorld(receiver.field,{streamedTerrain:true,extent:320}),bridgeRows=12
 for(let row=0;row<288;row+=bridgeRows){const m=bridgeTerrainMesh(receiver.field,0,288,row,row+bridgeRows);bridge.addTerrain('source-0-'+row,m.vertices,m.indices)}
 bridge.sync([])
 const bridgeHit=()=>bridge.sweepTerrainContact(from,to,.04),oldBridge=bridgeHit();assert.ok(oldBridge.body.id.startsWith('source-0-'))
 const bridgeTimes=[],affected=[]
 const stagedBridge={stage(next,result){
   const t=performance.now(),stages=[]
   for(let row=0;row<288;row+=bridgeRows){
     const z0=row*2*extent/288-extent,z1=(row+bridgeRows)*2*extent/288-extent
     if(z1<result.bounds.minZ||z0>result.bounds.maxZ)continue
     const m=bridgeTerrainMesh(next,0,288,row,row+bridgeRows);stages.push(bridge.stageTerrainPartEdit('source-0-'+row,m.vertices,m.indices));affected.push(row)
   }
   assert.ok(stages.length>0&&stages.length<=3,stages.length)
   bridgeTimes.push(performance.now()-t)
   return {commit(){for(const s of stages)s.commit()},rollback(){for(const s of stages.slice().reverse())s.rollback()}}
 }}
 const stageTimes=[]
 const visual={stage(next){const t=performance.now(),stage=stageTerrainSurfaceEdit({mesh,field:next,extent,maskAt,obstacles:game.obstacles,sector:select,horizon});stageTimes.push(performance.now()-t);return stage}}
 assert.throws(()=>plan.commit([physics,visual,stagedBridge,{stage(){return {commit(){throw Error('injected')},rollback(){}}}}]),/injected/);assert.equal(receiver.revision,0);assert.deepEqual(receiver.field.heights,initial);assert.equal(hit().fraction,first.fraction);assert.deepEqual(bridgeHit(),oldBridge);assert.equal(hit().contactPoint.y,first.contactPoint.y);assert.deepEqual(geo.index.array,indexBefore);assert.equal(geo.drawRange.count,drawBefore)
 const result=plan.commit([physics,visual,stagedBridge]);assert.equal(result.status,'committed');const second=hit();assert.equal(first.body,second.body);const nextBridge=bridgeHit();assert.ok(nextBridge.body.id.startsWith('source-0-'));assert.equal(bridge.terrainCount,24);assert.ok(nextBridge.fraction>oldBridge.fraction);assert.ok(Math.abs(nextBridge.contactPoint.y-second.contactPoint.y)<1e-5);assert.ok(second.fraction>first.fraction);const dy=first.contactPoint.y-second.contactPoint.y;assert.ok(dy>.01&&dy<.09,dy)
 assert.deepEqual(base.heights,initial);assert.throws(()=>receiver.field.foundation(),/transaction/);for(let j=0;j<=base.resolution;j++)for(let i=0;i<=base.resolution;i++)assert.ok(Math.abs(receiver.field.heights[j*(base.resolution+1)+i]-receiver.field.bed(i*base.step-extent,j*base.step-extent))<1e-5);assert.ok(result.changed.every(i=>pos.getY(i)===receiver.field.heights[i]));assert.ok(geo.attributes.normal.array.every(Number.isFinite));assert.deepEqual(geo.index.array,indexBefore);assert.equal(geo.drawRange.count,drawBefore)
 const referenceGeo=finishSteps(terrainSurfaceSteps({field:receiver.field,extent,maskAt,obstacles:game.obstacles})),referenceMesh=new T.Mesh(referenceGeo,material),referenceHorizon=terrainHorizon(referenceMesh,192),referenceSelect=sectors(referenceMesh,192,192,4,4,false,.06)
 for(let k=0;k<pos.count;k++){const p=new T.Vector3().fromBufferAttribute(pos,k);assert.ok(geo.boundingBox.containsPoint(p));assert.ok(geo.boundingSphere.distanceToPoint(p)<1e-6)}
 for(const attr of ['position','normal','color','uv'])assert.deepEqual(geo.attributes[attr].array,referenceGeo.attributes[attr].array,attr)
 select(camera,null,horizon(camera));referenceSelect(camera,null,referenceHorizon(camera));assert.equal(geo.drawRange.count,referenceGeo.drawRange.count);assert.deepEqual(geo.index.array.slice(0,geo.drawRange.count),referenceGeo.index.array.slice(0,referenceGeo.drawRange.count));referenceGeo.dispose()
 // Offset interpolation is exact on the common 96 lattice in both sampled
 // render and native grids. Compare actual area around changed support.
 const offset=(x,z)=>receiver.field.height(x,z)-base.height(x,z),sample=(n)=>terrainGrid(extent,n,offset),r=sample(192),c=sample(288)
 let max=0;for(let j=0;j<40;j++)for(let i=0;i<40;i++){const px=x-2+i*.1,pz=z-2+j*.1;max=Math.max(max,Math.abs(r.height(px,pz)-c.height(px,pz)))}assert.ok(max<1e-6,max)
 const replay=createHeightfieldImpactReceiver({...opts(base),materialAt,admit,checkpoint:receiver.snapshot()}),newWorld=characterWorld(replay.field,{extent,resolution:288});newWorld.sync([]);const replayHit=newWorld.sweepHeightfieldContact(from,to,.04)
 assert.deepEqual(replay.field.heights,receiver.field.heights);assert.equal(replayHit.fraction,second.fraction);assert.equal(replayHit.contactPoint.y,second.contactPoint.y)
 console.log('Actual Selva coarse edit proof',{removedM3:result.ledger.removedM3,removedKg:result.ledger.removedKg,dy,commonGridError:max,changed:result.changed.length,visualStageMs:stageTimes,bridgeStageMs:bridgeTimes,affectedRows:affected,nativeStageMs:nativeStage})
 newWorld.dispose();bridge.dispose();world.dispose();geo.dispose();material.dispose();game.disposeMotion()
})
