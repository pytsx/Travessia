import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {blank,validate,makeWorld,simulate,worldExtent,physicalTerrainExtent,studioSpec} from '../studio/world.js'
import {terrainProfileField} from '../studio/terrain-profile.js'
import {terrainProfilePreset} from '../studio/terrain-profile-panel.js'
import {resolvePlayerSpawn} from '../studio/player-spawn.js'
import {characterController} from '../engine/src/character-controller.js'
import {createStudioNavigationProbe} from '../studio/navigation.js'
const terrainProfile=JSON.parse(readFileSync(new URL('./fixtures/selva-terrain-profile-v1.json',import.meta.url)))
const entity=(id,x,z,kind='block',solid=true)=>({id,kind,x,z,y:0,scale:1,yaw:0,solid})
test('exact resident bed drives native collateral, decorations preserve physical margin and authored spawn',async()=>{
 const doc={...blank(),terrainProfile,playerSpawn:{version:1,x:0,z:43,yaw:0},entities:[entity(1,0,59,'block',false),{...entity(2,3,42,'ball'),y:2}]}
 validate(doc);const native=terrainProfileField(terrainProfile),world=makeWorld(doc),{field}=world
 assert.equal(worldExtent(doc),56);assert.equal(physicalTerrainExtent(doc),72)
 assert.deepEqual(field.heights,native.heights);assert.equal(field.height(0,16),native.bed(0,16));assert.notEqual(field.height(0,16),native.height(0,16))
 assert.throws(()=>validate({...doc,entities:[entity(1,0,59)]}),/Objeto inválido/)
 const sim=simulate(doc,world)
 try{
  const start=resolvePlayerSpawn(doc.playerSpawn,{field,obstacles:sim.colliders(true)})
  assert.equal(start.ground,1.4500000476837158)
  assert.equal(sim.positions().length,2);assert.equal(sim.colliders().length,1)
  for(let i=0;i<200;i++)sim.step(1/60)
  const ball=sim.positions().find(x=>x.id===2)
  assert.ok(Math.abs(ball.y-field.height(ball.x,ball.z))<.4,JSON.stringify(ball))
  const physics=characterController(studioSpec,field,{extent:72,splitSupport:false})
  try{physics.sync(sim.colliders());assert.ok(physics)}finally{physics.dispose()}
  const nav=await createStudioNavigationProbe({version:1,start:{x:0,z:43},end:{x:0,z:38},observer:{yaw:0,range:15,halfAngle:1,memory:1}},{field,entities:doc.entities,colliders:sim.colliders(),clearSegment:sim.clearSegment,extent:56})
  try{const route=nav.route();assert.ok(route.points?.length>=2&&route.distance>=4.8,JSON.stringify(route));assert.ok(nav.stats().triangles>90000)}finally{nav.dispose()}
 }finally{sim.dispose()}
})
test('different neutral author profile, malformed spawn, legacy absence and native host bounds',()=>{
 const hills=terrainProfilePreset('hills'),doc={...blank(),terrainProfile:hills,playerSpawn:{version:1,x:6,z:5,yaw:1}}
 validate(doc);assert.deepEqual(makeWorld(doc).field.heights,terrainProfileField(hills).heights)
 assert.throws(()=>validate({...doc,playerSpawn:{...doc.playerSpawn,z:32}}),/fora/)
 assert.throws(()=>validate({...doc,terrainProfile:{...hills,size:[128,128],resolution:256}}),/112/)
 assert.equal(worldExtent(blank()),32);assert.equal(physicalTerrainExtent({...blank(),worldSize:256}),128)
})
