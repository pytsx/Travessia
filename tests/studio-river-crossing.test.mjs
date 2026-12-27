import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {blank,makeWorld,simulate,validate,studioSpec,movementProfile} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {terrainProfileField} from '../studio/terrain-profile.js'
import {defaultRiverCrossing,crossingGeometryPlan,crossingCollisionMesh} from '../engine/src/river-crossing.js'
import {terrainSurfaceSteps} from '../engine/src/terrain-surface.js'
import {finishSteps} from '../engine/src/preparation.js'
import {characterController} from '../engine/src/character-controller.js'
import {spawnCharacter} from '../engine/src/game.js'
import {studioMotion} from '../studio/player-motion.js'
import {history} from '../studio/history.js'
const source=JSON.parse(readFileSync(new URL('./fixtures/selva-terrain-profile-v1.json',import.meta.url))),recipe={...defaultRiverCrossing}
const base={...blank(),terrainProfile:source,environment:{...environmentDefaults,mode:'outdoor'}}
const doc=()=>({...structuredClone(base),riverCrossing:{...recipe},entities:[{id:1,kind:'block',dynamic:true,solid:true,x:0,z:16,y:2,yaw:0,scale:.5},{id:2,kind:'block',solid:true,x:0,z:11,y:0,yaw:0,scale:.8}]})
const dt=1/60
function terrainMesh(field){const geo=finishSteps(terrainSurfaceSteps({field,extent:field.step*field.resolution/2,maskAt:()=>{}}));const result={vertices:geo.attributes.position.array,indices:geo.index.array};geo.dispose();return result}
test('authored crossing validated before edit, explicit optional removal preserves bed-only legacy',()=>{
 const h=history(base,{load:validate,validate});assert.equal(makeWorld(h.document).field.height(0,16),terrainProfileField(source).bed(0,16))
 assert.throws(()=>h.edit(d=>{d.riverCrossing={...recipe,rows:-1}}));assert.equal(h.document.riverCrossing,undefined)
 h.edit(d=>{d.riverCrossing=recipe});assert.equal(makeWorld(h.document).field.height(0,16),terrainProfileField(source).deck(16));assert.deepEqual(h.document.riverCrossing,recipe)
 for(const bad of [{...h.document,terrainProfile:undefined},{...h.document,environment:undefined},{...h.document,water:{}}])assert.throws(()=>validate(bad))
 h.undo();assert.equal(h.document.riverCrossing,undefined);h.redo();assert.deepEqual(h.document.riverCrossing,recipe)
})
test('rigid and capsule share actual visual bed + bridge triangles; inactive fails closed; wall stops native input and document never mutates',()=>{
 const authored=doc(),before=structuredClone(authored);validate(authored);const t=makeWorld(authored),field=t.field,sim=simulate(authored,t),bed=terrainMesh(field),crossing=crossingCollisionMesh(crossingGeometryPlan(field))
 assert.equal(sim.riverActive,false);assert.throws(()=>sim.step(dt),/ativação/)
 const release=sim.attachRiverTerrain(bed,crossing),kcc=characterController(studioSpec,field,{extent:72,streamedTerrain:true,splitSupport:false})
 try{
  assert.equal(sim.riverActive,true);kcc.addTerrain('bed',bed.vertices,bed.indices);kcc.addTerrain('river',crossing.vertices,crossing.indices)
  for(let i=0;i<240;i++)sim.step(dt);const box=sim.positions().find(e=>e.id===1);assert.ok(Math.abs(box.y-field.deck(16))<.035,JSON.stringify(box));assert.ok(sim.canPush(1))
  kcc.sync(sim.colliders());const motion=studioMotion(movementProfile('explore')),body=spawnCharacter(studioSpec,{x:0,z:15})
  for(let i=0;i<240;i++)motion.step(body,dt,{z:1},field,kcc,undefined,{time:i*dt,swell:1})
  assert.ok(body.z>11.5&&body.z<12.2,JSON.stringify(body));assert.equal(field.riverWater.submerged(body,4,1),0);assert.ok(body.grounded)
  const wet=spawnCharacter(studioSpec,{x:16,z:field.river(16)}),wetX=wet.x
  for(let i=0;i<120;i++)motion.step(wet,dt,{},field,kcc,undefined,{time:i*dt,swell:1})
  assert.ok(field.riverWater.submerged(wet,2,1)>.1);assert.ok(wet.x>wetX+.05,JSON.stringify(wet));assert.deepEqual(authored,before)
 }finally{kcc.dispose();release();assert.equal(sim.riverActive,false);assert.throws(()=>sim.step(dt),/ativação/);sim.dispose()}
})
