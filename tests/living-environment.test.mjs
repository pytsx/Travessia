import {voxelPreset} from '../studio/voxel-terrain.js'
import {createVoxelField} from '@travessia/engine/voxel-world'
import test from 'node:test'
import assert from 'node:assert/strict'
import {terrainGrid} from '../engine/src/terrain.js'
import {territory,livingEnvironment,paintTerritory,validateTerritory,regionalOrigin} from '@travessia/engine/living-environment'
import {terrainMoistureProjection} from '@travessia/engine/procedural-terrain'
import {worldClimate} from '@travessia/engine'
import {relief} from '../games/divina-comedia/src/relevo.js'
import {landscape,riverSurfaceAt} from '../games/veredas/src/land.js'
import {blank,makeWorld,validate} from '../studio/world.js'
import {livingSession} from '../studio/living-session.js'
import {environmentDefaults} from '../studio/environment.js'
const stroke=(kind,points=[[0,0]],radius=14)=>({kind,points,radius,strength:1,softness:.4,erase:false})
const forest=()=>({...territory(42),strokes:[stroke('forest',[[0,0]],21)]})
const bed=(height=()=>0)=>terrainGrid(32,128,height)
const grow=(recipe,extra={})=>livingEnvironment({recipe,extent:32,field:bed(),...extra})
const course=()=>stroke('river',[[-29,-6],[2,-8],[22,-4]],2.5)
const document=()=>({...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},ecology:forest()})

test('world metre strokes compose, erase locally, validate bounds and preserve seed identity',()=>{
 const d=forest(),copy=structuredClone(d)
 const a=grow(d),b=grow(copy)
 assert.deepEqual(a.points,b.points);assert.deepEqual(a.checkpoint(),b.checkpoint())
 assert.notDeepEqual(grow({...d,seed:43}).points,a.points)
 paintTerritory(d,{...stroke('forest',[[0,0]],5),erase:true})
 assert.equal(grow(d).sample('forest',0,0),0)
 assert.equal(grow(d).sample('forest',8,0),1)
 assert.throws(()=>grow(d,{snapshot:a.checkpoint()}),/incompatível/)
 assert.throws(()=>validateTerritory({...d,version:2},32))
 assert.throws(()=>validateTerritory({...d,strokes:[stroke('marsh',[[33,0]])]},32))
 assert.throws(()=>validateTerritory({...d,history:[{days:1,regime:'unknown'}]},32))
})
test('channel grade, exit, authoritative terrain triangles, drift and physical conflicts',()=>{
 const d=forest();paintTerritory(d,course())
 const field=bed(),e=grow(d,{field}),r=e.river
 const {path,cell}=r.courses[0]
 assert.ok(Math.max(Math.abs(path.at(-1).x),Math.abs(path.at(-1).z))>=32-cell)
 for(let i=0;i<path.length;i++){
  const {x,z,stage}=path[i],p=r.sample(x,z)
  if(i)assert.ok(stage<=path[i-1].stage)
  assert.ok(p.depth>.21);assert.equal(p.depth,p.surface-field.height(x,z))
  assert.ok(r.pace({x,z,y:0})<1)
 }
 const body={...path[2],y:0},v=r.drift(body,0,1/60)
 assert.ok(Math.hypot(v.dx,v.dz)>0)
 assert.ok(!e.points.some(o=>r.submerged({...o,y:0})>.01))
 assert.throws(()=>grow(d,{protectedSites:[{x:-29,z:-6,radius:1}]}),/proteção/)
 assert.throws(()=>grow(d,{field:bed(x=>x*.3)}),/elevação/)
 assert.throws(()=>grow(d,{readOnlyBed:true}),/leito/)
 paintTerritory(d,{...stroke('river',[[2,-8]],1),erase:true})
 assert.equal(grow(d).river,null)
})
test('manual anchors, route and reserve exclude regeneration and bed displacement',()=>{
 const doc=document(),protectedOak={id:1,kind:'vegetation',x:1,z:2,y:0,yaw:0,scale:1,asset:'forest_oak_mature',trunk:.19,solid:true}
 doc.entities.push(protectedOak)
 doc.ecology.strokes.push(stroke('stone'),stroke('reserve',[[8,-3]],4))
 const original=structuredClone(doc),{field}=makeWorld(validate(doc)),e=field.ecology
 assert.equal(field.height(1,2),0)
 assert.ok(field.height(-5,0)>.5)
 assert.ok(!e.points.some(p=>Math.hypot(p.x-1,p.z-2)<1||Math.hypot(p.x-8,p.z+3)<2))
 assert.deepEqual(doc,original)
 const road=grow(forest(),{paths:[{from:[-31,0],to:[31,0],width:4}]})
 assert.ok(!road.points.some(o=>Math.abs(o.z)<2))
})
test('historic climate has memory, days cover all parcels and resume mid-cycle is bit-exact',()=>{
 const wet=grow({...forest(),biome:'humid'}),desert=grow({...forest(),biome:'arid'})
 const initial=wet.sample('moisture',0,0)
 wet.advanceDays(30,'dry');desert.advanceDays(1,'rain')
 assert.ok(wet.sample('moisture',0,0)<initial)
 assert.ok(wet.sample('moss',0,0)>desert.sample('moss',0,0))
 assert.equal(wet.budget.cellsPerSlot,64)
 let calls=0
 for(let t=0;t<173;t++)wet.step(()=>{calls++;return {rain:.4}})
 assert.equal(calls,64)
 const saved=wet.checkpoint(),again=grow({...forest(),biome:'humid'},{snapshot:saved})
 assert.deepEqual(again.checkpoint(),saved)
 for(let t=0;t<2300;t++){wet.step();again.step()}
 assert.deepEqual(again.checkpoint(),wet.checkpoint())
 assert.throws(()=>grow({...forest(),biome:'humid'},{snapshot:{...saved,values:'ffffffff'+saved.values.slice(8)}}))
})
test('spatial colonization commits RGBA8 channels atomically without a new sampler',()=>{
 const p=terrainMoistureProjection({bounds:{minX:-16,maxX:16,minZ:-16,maxZ:16},cellM:2,living:true,formationAt:()=>0})
 const source={tick:0,sampleAt(x,z){return {ix:Math.floor(x/2),iz:Math.floor(z/2),tick:this.tick,moisture:.3,colonization:.6,cover:.68,sediment:.54}}}
 assert.ok(p.update(source));const {texture}=p
 assert.ok(Math.abs(p.sampleFormationAtGlobal(2,2)-.6)<.005)
 source.tick=15;source.sampleAt=()=>null
 assert.equal(p.update(source),false)
 assert.equal(p.texture,texture);assert.ok(Math.abs(p.sampleAtGlobal(1,1)-.3)<.005)
 p.dispose()
})
test('sector revisit, carried stone, replacement, published weather and stale writers',()=>{
 const d=document();d.worldSize=256;d.ecology.strokes.push(stroke('stone'))
 const {field,climate}=makeWorld(d),e=field.ecology
 const store=new Map(),storage=()=>({getItem:key=>store.get(key)??null,setItem:(k,v)=>store.set(k,v)})
 const a=livingSession(d,storage),b=livingSession(d,storage)
 const rock=e.points.find(o=>o.kind==='boulder')
 assert.ok(e.interact(rock,'take'))
 const resident=[];e.visit(110,110,15,o=>resident.push(o));e.visit(rock.x,rock.z,5,o=>resident.push(o))
 assert.ok(!resident.some(o=>o.id===rock.id))
 for(let i=1;i<345;i++){climate.advance(i/60);e.step(climate.sampleAt)}
 assert.ok(a.save(e,climate));assert.equal(b.save(e,climate),false);assert.equal(b.status,'conflict')
 const restored=livingSession(d,storage).initial
 const again=makeWorld(d,restored.ecology,restored)
 assert.deepEqual(again.field.ecology.checkpoint(),e.checkpoint())
 assert.equal(again.field.ecology.carried,1)
 assert.equal(again.climate.elapsed,climate.elapsed)
 assert.ok(again.field.ecology.interact({x:56,z:61,yaw:0},'place'))
 const final=makeWorld(d,again.field.ecology.checkpoint()).field.ecology
 assert.equal(final.carried,0)
 assert.ok(final.colliders(56,59).some(o=>o.id===4000000000+rock.id))
})
test('same solver uses native Selva and Veredas surfaces and climate oracles read-only',()=>{
 const d=forest(),field=relief(0,42),base=field.heights.slice()
 const sky=worldClimate(field.spec,{spatial:{seed:42,cell:26,frontProfile:'air-mass-v2'}})
 const local=regionalOrigin(d)
 const selva=grow(d,{field,readOnlyBed:true,climatology:{sampleAt(x,z,out){
  local.sampleAt(x,z,out);out.humidity=sky.field.habitatHumidity(x,z);return out
 }}})
 assert.deepEqual(field.heights,base)
 const land=landscape(42,'regional-v1'),veredas=grow(d,{readOnlyBed:true,climatology:land.climatology,field:{
  height:land.heightAt,surfaceMaterialAt:(x,z)=>land.materials[land.materialAt(x,z)],
  submerged:({x,z})=>Math.max(0,(riverSurfaceAt(land,x,z)??-Infinity)-land.heightAt(x,z))}})
 for(const [e,source] of [[selva,field.height],[veredas,land.heightAt]]){
  assert.ok(e.points.length>0)
  assert.ok(e.points.every(o=>source(o.x,o.z)===o.y))
 }
 assert.notDeepEqual(selva.points,veredas.points)
 assert.ok(!veredas.points.some(o=>riverSurfaceAt(land,o.x,o.z)>o.y))
})
test('the exposed envelope follows the actual edited voxel faces and leaves caves, snapshots and native datum intact',()=>{
 const recipe=voxelPreset(),volume=createVoxelField(recipe)
 const mesh=v=>{
  const positions=[],indices=[]
  for(const key of v.keys){
   const row=v.mesh(key),offset=positions.length/3
   for(const i of row.indices)indices.push(i+offset)
   for(const x of row.vertices)positions.push(x)
  }
  return {revision:v.revision,positions:Float32Array.from(positions),indices:Uint32Array.from(indices)}
 }
 function read(v,checkpoint){
  const doc=document()
  doc.ecology.strokes[0].radius=7
  doc.environment.surface='plain'
  doc.voxelTerrain={version:1,recipe,snapshot:v.snapshot()}
  const f=makeWorld(validate(doc),checkpoint).field
  f.bindHabitat(mesh(v),{x:0,z:4})
  assert.equal(f.height(1,1),0)
  assert.ok(f.ecology.points.length>0&&f.ecology.points.every(o=>o.y>0))
  return f.ecology
 }
 const before=read(volume)
 volume.prepare({revision:0,mode:'dig',center:[8,7,8],radius:2,material:0,workBudget:1e9}).commit()
 const edited=volume.snapshot(),after=read(volume)
 assert.ok(after.sample('height',0,0)<before.sample('height',0,0)-.5)
 assert.deepEqual(volume.snapshot(),edited)
 const again=read(createVoxelField(recipe,edited),after.checkpoint())
 assert.deepEqual(again.points,after.points)
})
test('low water never blocks placing a rock on a dry upland outside the river mesh',()=>{
 const d=forest()
 d.biome='arid';d.strokes.push(course(),stroke('stone',[[9,10]],6))
 const env=grow(d)
 env.advanceDays(90,'dry')
 assert.ok(env.river.lift<0)
 assert.ok(env.interact(env.points.find(o=>o.kind==='boulder'),'take'))
 assert.ok(env.interact({x:26,z:23,yaw:Math.PI/2},'place'))
 const saved=env.checkpoint()
 assert.ok(saved.added[0][1]>26)
 assert.deepEqual(grow(d,{snapshot:saved}).checkpoint(),saved)
})
