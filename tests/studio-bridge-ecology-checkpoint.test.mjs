import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,makeWorld,simulate,validate,worldExtent,studioSpec,movementProfile} from '../studio/world.js'
import {campaignData,campaignWorld,campaignVisit,checkCampaign,sceneDoc} from '../studio/campaign.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {landscape} from '../studio/authoring/landscape.js'
import {livingEnvironment,regionalOrigin,territory} from '@travessia/engine/living-environment'
import {constructionPlan} from '../studio/authoring/construction.js'
import {studioTransition} from '../studio/scene-transition.js'
import {crossingGeometryPlan,crossingCollisionMesh} from '../engine/src/river-crossing.js'
import {terrainSurfaceSteps} from '../engine/src/terrain-surface.js'
import {finishSteps} from '../engine/src/preparation.js'
import {characterController} from '../engine/src/character-controller.js'
import {spawnCharacter} from '../engine/src/game.js'
import {studioMotion} from '../studio/player-motion.js'
const stroke=(kind,points,radius=6)=>({kind,points,radius,strength:1,softness:.4,erase:false})
const mission={when:'reach',title:'Cruzar',x:0,z:1,radius:1.5,reward:'Ponte'}
const edit=(d,type,extra={})=>authorChapter(d,{type,id:'bridge-eco-123',title:'Vale vivo',chapter:'Vale',mission,...extra})
const dt=1/60
function project(){
 const d=blank();landscape(d,'river',{width:6,biome:'dark-forest',amplitude:6});d.environment.surface='procedural';d.ecology={...territory(44),strokes:[stroke('stone',[[0,7],[0,-14],[12,7],[12,-14]],9)]}
 d.entities.push({id:1,kind:'ball',x:3,z:7,y:0,solid:true,scale:1,yaw:0})
 edit(d,'start');edit(d,'mission');const from=d.campaign.active;edit(d,'append',{chapter:'Margem',location:'bridge'});const to=d.campaign.active;edit(d,'mission',{chapter:'Margem',mission:{...mission,z:-24,reward:'Margem'}})
 // Deliberately edit the landing spawn independently of navigation so the
 // physical protection cannot be guessed from the bridge's old endpoints.
 d.playerSpawn={...d.playerSpawn,x:1,z:-15};edit(d,'append',{chapter:'Campo'});const other=d.campaign.active
 d.ecology={...territory(45),strokes:[stroke('meadow',[[10,10]],9)]};d.environment={...d.environment,weather:'storm',hour:5,surface:'procedural'};edit(d,'mission',{chapter:'Campo',mission:{...mission,reward:'Fim'}});edit(d,'open',{scene:from})
 return {d:validate(d),from,to,other}
}
const stores=()=>{const map=new Map();return {map,getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}}
const setup=(data,id,saved)=>makeWorld(sceneDoc(data.document,id).world,saved?.ecology,saved,{collection:data.document})
const attach=(terrain,world,sim)=>{
 const field=terrain.field,geo=finishSteps(terrainSurfaceSteps({field,extent:field.step*field.resolution/2,maskAt:()=>{}})),bed={vertices:geo.attributes.position.array,indices:geo.index.array},crossing=crossingCollisionMesh(crossingGeometryPlan(field)),release=sim.attachRiverTerrain(bed,crossing)
 return {bed,crossing,dispose(){release();geo.dispose()}}
}
test('physical pair has one canonical ecology identity independent of active owner, array order and navigation, discrete scene separate',()=>{
 const {d,from,to,other}=project(),data=campaignData(d),before=JSON.stringify(d)
 const a=setup(data,from),b=setup(data,to),c=setup(data,other),id=a.field.ecology.checkpoint().identity
 assert.equal(b.field.ecology.checkpoint().identity,id);assert.notEqual(c.field.ecology.checkpoint().identity,id)
 assert.deepEqual(a.field.ecology.points,b.field.ecology.points)
 for(const p of [sceneDoc(data.document,from).world.playerSpawn,sceneDoc(data.document,to).world.playerSpawn])assert.ok(!a.field.ecology.points.some(o=>Math.hypot(o.x-p.x,o.z-p.z)<1.55))
 assert.equal(makeWorld(campaignWorld(data,from)).field.ecology.checkpoint().identity,id)
 assert.equal(makeWorld(campaignWorld(data,to)).field.ecology.checkpoint().identity,id)
 const reordered=structuredClone(data.document);reordered.scenes.reverse();reordered.documents.reverse();assert.equal(makeWorld(sceneDoc(reordered,to).world,null,null,{collection:reordered}).field.ecology.checkpoint().identity,id)
 checkCampaign(data);assert.equal(JSON.stringify(d),before)
})
test('native KCC continuous bridge preserves physical/ecological/climate state and checkpoint on destination; discrete restarts authored world',async()=>{
 const {d,from,to,other}=project(),data=campaignData(d),world=sceneDoc(data.document,from).world,terrain=setup(data,from),{field,climate}=terrain,e=field.ecology,c=world.bridgeCourse,s=stores(),v=campaignVisit(data,{storage:s}),sim=simulate(world,terrain),attached=attach(terrain,world,sim)
 const kcc=characterController(studioSpec,field,{extent:96,streamedTerrain:true,splitSupport:false}),stream=studioTransition(world,{segmentObject:()=>({}),segmentVisibility(){}})
 let restoredSim,restoredAttach,time=0
 try{
  const stone=e.points.find(o=>o.kind==='boulder');assert.ok(stone);assert.ok(e.interact(stone,'take'));assert.equal(e.carried,1)
  kcc.addTerrain('bed',attached.bed.vertices,attached.bed.indices);kcc.addTerrain('river',attached.crossing.vertices,attached.crossing.indices)
  sim.push(1,9,0);const pushed=sim.saveObjects()['1'];assert.ok(Math.abs(pushed.linear.x)>0)
  const body=spawnCharacter(studioSpec,world.playerSpawn),motion=studioMotion(movementProfile('explore'))
  await stream.start(body.z,body);let deck=false
  for(let i=0;i<1400&&v.id!==to;i++){
   time+=dt;climate.advance(time);e.step(climate.sampleAt);sim.step(dt)
   motion.step(body,dt,{z:1},field,kcc,undefined,{time,swell:climate.state.swell});stream.update(body.z,body);await Promise.resolve();stream.update(body.z,body)
   if(stream.region==='bridge-deck'&&body.grounded&&field.bridge(body.x,body.z))deck=true
   assert.equal(v.step(body,null,null,stream,field),undefined)
  }
  assert.ok(deck&&body.grounded&&c.sign*(body.z-c.center)>=8);assert.equal(v.id,to);assert.deepEqual(v.items,['Ponte']);assert.equal(e.carried,1)
  const objects=sim.saveObjects();assert.notDeepEqual(objects['1'].translation,{x:3,y:.5,z:7});assert.ok(time>2)
  const saved={time,sky:climate.checkpoint(),elapsed:climate.elapsed,ecology:e.checkpoint(),objects,player:{x:body.x,y:body.y,z:body.z,yaw:body.yaw,pitch:0},observers:{},patrol:{}}
  assert(v.save(saved));const resumed=campaignVisit(data,{storage:s,restore:true});assert.equal(resumed.id,to);assert.deepEqual(resumed.items,['Ponte']);assert.deepEqual(resumed.resume,saved)
  const again=setup(data,to,resumed.resume);assert.deepEqual(again.field.ecology.checkpoint(),e.checkpoint());assert.deepEqual(again.field.ecology.points,e.points);assert.equal(again.field.ecology.carried,1);assert.deepEqual(again.climate.checkpoint(),climate.checkpoint());assert.equal(again.climate.elapsed,climate.elapsed)
  restoredSim=simulate(resumed.world,again,undefined,resumed.resume);restoredAttach=attach(again,resumed.world,restoredSim);assert.deepEqual(restoredSim.saveObjects(),objects)
  climate.advance(time+dt);again.climate.advance(time+dt);e.step(climate.sampleAt);again.field.ecology.step(again.climate.sampleAt);assert.deepEqual(again.field.ecology.checkpoint(),e.checkpoint());assert.ok(Math.abs(again.climate.state.windTravel-climate.state.windTravel)<1e-9)
  assert.equal(resumed.step({x:0,z:-24,grounded:true},null,null,stream,field),other);resumed.enter(other);assert.deepEqual(resumed.items,['Ponte','Margem']);assert.equal(resumed.resume,undefined)
  const discrete=setup(data,other);assert.notEqual(discrete.field.ecology.checkpoint().identity,e.checkpoint().identity);assert.equal(discrete.field.ecology.carried,0);assert.equal(discrete.climate.state.mode,'storm');assert.equal(discrete.climate.state.time,2.4)
 }finally{restoredAttach?.dispose();restoredSim?.dispose();stream.dispose();kcc.dispose();attached.dispose();sim.dispose()}
})
test('either legacy one-margin layout migrates only unchanged carried IDs; unknown checkpoint rejected',()=>{
 const {d,from,to}=project(),data=campaignData(d),world=sceneDoc(data.document,from).world,other=sceneDoc(data.document,to).world;
 for(const legacyWorld of [world,other]){
  const {ecology,...bare}=legacyWorld,terrain=makeWorld(bare),extent=worldExtent(bare),structure=constructionPlan(bare,extent),protectedSites=[{...legacyWorld.playerSpawn,radius:1.55},...bare.entities.map(e=>({x:e.x,z:e.z,radius:Math.max(.9,e.scale*(e.kind==='platform'?1.6:1))})),...(structure?.colliders??[]).map(c=>({x:c.x,z:c.z,radius:Math.hypot(c.halfX,c.halfZ)+.4}))]
  const legacy=livingEnvironment({field:terrain.field,extent,recipe:ecology,climatology:regionalOrigin(ecology),protectedSites,paths:terrain.field.spec.paths??[],readOnlyBed:true})
  const target=makeWorld(world,null,null,{collection:data.document}).field.ecology,byId=new Map(target.points.map(p=>[p.id,p]))
  const stone=legacy.points.find(o=>o.kind==='boulder'&&byId.has(o.id)&&byId.get(o.id).x===o.x&&byId.get(o.id).z===o.z);assert.ok(stone&&legacy.interact(stone,'take'));const old=legacy.checkpoint(),expected={...old,identity:target.checkpoint().identity}
  const a=makeWorld(world,old,null,{collection:data.document}),b=makeWorld(other,old,null,{collection:data.document});assert.deepEqual(a.field.ecology.checkpoint(),expected);assert.deepEqual(b.field.ecology.checkpoint(),expected);assert.equal(b.field.ecology.carried,1);assert.deepEqual(b.field.ecology.points,target.points)
  assert.throws(()=>makeWorld(other,{...old,identity:'territory/1/forged'},null,{collection:data.document}),/incompatível/)
 }
})
