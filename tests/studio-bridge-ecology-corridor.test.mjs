import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,makeWorld,studioSpec,movementProfile,worldExtent,validate} from '../studio/world.js'
import {campaignData,sceneDoc} from '../studio/campaign.js'
import {authorChapter} from '../studio/authoring/chapters.js'
import {landscape} from '../studio/authoring/landscape.js'
import {livingEnvironment,regionalOrigin,territory} from '@travessia/engine/living-environment'
import {crossingGeometryPlan,crossingCollisionMesh} from '../engine/src/river-crossing.js'
import {terrainSurfaceSteps} from '../engine/src/terrain-surface.js'
import {finishSteps} from '../engine/src/preparation.js'
import {characterController} from '../engine/src/character-controller.js'
import {spawnCharacter} from '../engine/src/game.js'
import {studioMotion} from '../studio/player-motion.js'
const dt=1/60
function project(){
 const d=blank(),m={when:'reach',title:'Cruzar',x:0,z:1,radius:1.5,reward:'Ponte'},edit=(type,extra={})=>authorChapter(d,{type,id:'bridge-eco-native',title:'Vale vivo',chapter:'Vale',mission:m,...extra})
 landscape(d,'river',{width:6,biome:'dark-forest',amplitude:6});d.environment.surface='procedural';d.environment.weather='rain';d.ecology={...territory(42),strokes:[{kind:'stone',points:[[0,7],[12,7],[12,-14]],radius:9,strength:1,softness:.4,erase:false}]}
 d.entities.push({id:1,kind:'ball',x:5,z:6,y:0,solid:true,scale:1,yaw:0});edit('start');edit('mission');const from=d.campaign.active;edit('append',{chapter:'Margem',location:'bridge'});const to=d.campaign.active;edit('mission',{chapter:'Margem',mission:{...m,z:-24,reward:'Margem'}});edit('open',{scene:from});edit('menu',{subtitle:'Uma região viva, duas margens',hud:'',still:false});validate(d)
 const data=campaignData(d),world=sceneDoc(data.document,from).world,other=sceneDoc(data.document,to).world;return {d,data,world,other}
}
// Reproduce the exact admitted #495+blockers layout before the new corridor:
// same native bed, ecology recipe, two canonical spawn sites and object sites.
function oldWorld(data,world,other){
 const {ecology,...bare}=world,terrain=makeWorld(bare),sites=[world.playerSpawn,other.playerSpawn].map(({x,z})=>({x,z,radius:1.55}))
 const env=livingEnvironment({field:terrain.field,extent:worldExtent(world),recipe:ecology,climatology:regionalOrigin(ecology),protectedSites:[...sites,...world.entities.map(e=>({x:e.x,z:e.z,radius:Math.max(.9,e.scale)}))],paths:terrain.field.spec.paths??[],readOnlyBed:true})
 terrain.field.ecology=env;return terrain
}
const setup=(data,world,snapshot)=>makeWorld(world,snapshot,null,{collection:data.document})
const distToDeck=(plan,p)=>Math.hypot(Math.max(0,Math.abs(p.x)-Math.max(plan.halfWidth,...plan.strips.map(s=>s.width/2))),Math.max(plan.span[0]-p.z,p.z-plan.span[1],0))
function collisions(field){const plan=crossingGeometryPlan(field);return field.ecology.colliders(0,field.crossing,30).filter(c=>distToDeck(plan,c)<c.r&&c.top>field.deck(Math.max(plan.span[0],Math.min(plan.span[1],c.z)))+.03)}
function walk(field,x,z){
 const p=crossingGeometryPlan(field),crossing=crossingCollisionMesh(p),geo=finishSteps(terrainSurfaceSteps({field,extent:field.step*field.resolution/2,maskAt:()=>{}})),kcc=characterController(studioSpec,field,{extent:96,streamedTerrain:true,splitSupport:false})
 try{
  kcc.addTerrain('bed',geo.attributes.position.array,geo.index.array);kcc.addTerrain('crossing',crossing.vertices,crossing.indices);const body=spawnCharacter(studioSpec,{x,z,yaw:0}),m=studioMotion(movementProfile('explore'));let grounded=true
  for(let i=0;i<180;i++){kcc.sync(field.ecology.colliders(body.x,body.z));m.step(body,dt,{z:1},field,kcc,undefined,{time:i*dt,swell:1});grounded&&=body.grounded}
  return {x:body.x,z:body.z,progress:z-body.z,speed:body.moving,grounded}
 }finally{kcc.dispose();geo.dispose()}
}
test('actual supported bridge rectangle excludes native ecology colliders without discarding nearby nature; both KCC lanes traverse',()=>{
 const {d,data,world,other}=project(),before=JSON.stringify(d),a=oldWorld(data,world,other),b=setup(data,world),plan=crossingGeometryPlan(b.field),old=a.field.ecology,newEnv=b.field.ecology
 assert.equal(old.checkpoint().identity,'territory/1/3484a8d8')
 const overlap=collisions(a.field);assert.deepEqual(overlap.map(c=>c.id-4000000000).sort((a,b)=>a-b),[1001080,1001081,1001127]);assert.deepEqual(collisions(b.field),[])
 const byId=new Map(newEnv.points.map(p=>[p.id,p])),far=old.points.filter(p=>distToDeck(plan,p)>2);assert.ok(far.length>20)
 for(const p of far)assert.deepEqual(byId.get(p.id),p,'distant procedural object changed')
 const oldLane=walk(a.field,1.38,4.7),newLane=walk(b.field,1.38,4.7),oldCenter=walk(a.field,0,4.7),newCenter=walk(b.field,0,4.7)
 assert.ok(oldLane.progress<1.5&&newLane.progress>6&&newLane.grounded&&Math.abs(newLane.x-1.38)<.01)
 assert.ok(oldCenter.progress>6&&newCenter.progress>6&&newCenter.grounded)
 assert.equal(JSON.stringify(d),before)
 console.log(JSON.stringify({overlapBefore:overlap.length,overlapAfter:collisions(b.field).length,pointsBefore:old.points.length,pointsAfter:newEnv.points.length,unchangedFar:far.length,oldLane,newLane,oldCenter,newCenter,identity:newEnv.checkpoint().identity}))
})
test('migrate only previously admitted state with unchanged carried ID; occupied corridor save refuses without mutating bytes',()=>{
 const {d,data,world,other}=project(),original=JSON.stringify(d),a=oldWorld(data,world,other),b=setup(data,world),e=a.field.ecology,f=b.field.ecology
 const stone=e.points.find(o=>o.id===1001172);assert.ok(stone&&e.interact(stone,'take'));e.advanceDays(2,'rain');const snapshot=e.checkpoint(),bytes=JSON.stringify(snapshot),same={...snapshot,identity:f.checkpoint().identity}
 const migrated=setup(data,other,snapshot);assert.deepEqual(migrated.field.ecology.checkpoint(),same);assert.equal(migrated.field.ecology.carried,1);assert.equal(JSON.stringify(snapshot),bytes)
 assert.equal(migrated.field.ecology.interact({x:0,z:1.9,yaw:0},'place'),false);assert.equal(migrated.field.ecology.carried,1)
 const trapped=oldWorld(data,world,other).field.ecology,deckStone=trapped.points.find(o=>o.id===1001127);assert.ok(deckStone&&trapped.interact(deckStone,'take'));const occupied=trapped.checkpoint(),oldBytes=JSON.stringify(occupied)
 assert.throws(()=>setup(data,other,occupied),/corredor reservado/);assert.equal(JSON.stringify(occupied),oldBytes)
 const deposited=oldWorld(data,world,other).field.ecology;const item=deposited.points.find(o=>o.id===1001172);assert.ok(deposited.interact(item,'take'));assert.ok(deposited.interact({x:0,z:1.9,yaw:0},'place'));const placed=deposited.checkpoint(),placedBytes=JSON.stringify(placed)
 assert.throws(()=>setup(data,other,placed),/incompatível/);assert.equal(JSON.stringify(placed),placedBytes);assert.equal(JSON.stringify(d),original)
})
