import test from 'node:test'
import assert from 'node:assert/strict'
import {makeWorld,simulate,blank,validate,studioSpec,worldExtent} from '../studio/world.js'
import {createStudioNavigationPorts,createStudioNavigationProbe} from '../studio/navigation.js'
import {characterController,prepareCharacters} from '@travessia/engine/character-controller'
import {spawnCharacter} from '@travessia/engine'
import {advanceAgent,navigationGeometry,navigationTileGeometry} from '@travessia/engine/navigation'

await prepareCharacters()
const config={version:1,start:{x:-8,z:0},end:{x:8,z:0},observer:{yaw:Math.PI/2,range:24,halfAngle:1.35,memory:3}}
const part=(id,kind,size,at)=>({id,kind,size,at})
const wall=part('wall','wall',[.2,2.5,12],[0,0,0])
const floor=part('floor','floor',[2,.2,12],[0,0,0])
const roof=part('roof','floor',[2,.2,12],[0,3,0])
const building=elements=>({materials:{},recipe:{version:1,seed:42,elements}})
function doc(parts){return {...blank(),relief:'flat',entities:[],navigation:config,...(parts?.length?{building:building(parts)}:{})}}
function walk(kcc,route){
 const p=spawnCharacter(studioSpec,config.start);p.y=0;p.grounded=true
 let i=1,ticks=0,maxZ=0,maxY=0
 for(;ticks<1000&&i<route.points.length;ticks++){
  const q=route.points[i]
  advanceAgent(kcc,p,q,1/60,{speed:2.35,range:0,index:0,urgent:true})
  if(Math.hypot(p.x-q.x,p.z-q.z)<.09)i++
  maxZ=Math.max(maxZ,Math.abs(p.z));maxY=Math.max(maxY,p.y)
 }
 return {i,ticks,maxZ,maxY,pose:[p.x,p.y,p.z],distance:Math.hypot(p.x-config.end.x,p.z-config.end.z)}
}
async function fixture(d){
 validate(d);const world=makeWorld(d),sim=simulate(d,world),kcc=characterController(studioSpec,world.field,{splitSupport:false})
 kcc.sync(sim.colliders())
 let probe
 try{
  const ports=createStudioNavigationPorts({field:world.field,entities:d.entities,sim,extent:worldExtent(d)})
  probe=await createStudioNavigationProbe(d.navigation,ports)
  const route=probe.route()
  return {route,stats:probe.stats(),motion:walk(kcc,route),colliders:sim.colliders()}
 }finally{probe?.dispose();kcc.dispose();sim.dispose()}
}
test('true Studio modular wall is admitted from the native simulation; terrain route detours and KCC reaches target',async()=>{
 const empty=await fixture(doc([])),d=doc([wall]),before=structuredClone(d),actual=await fixture(d)
 assert.deepEqual(d,before)
 assert.equal(empty.route.points.length,2);assert.equal(empty.route.distance,16);assert.ok(empty.motion.distance<.15)
 assert.equal(actual.colliders.length,1);assert.equal(actual.colliders[0].element,'wall')
 assert.equal(actual.route.blocked,true)
 assert.ok(actual.route.points.length>2&&actual.route.distance>20,'no phantom route through native architecture')
 assert.equal(actual.motion.i,actual.route.points.length)
 assert.ok(actual.motion.distance<.15&&actual.motion.maxZ>6)
 const reopened=await fixture(JSON.parse(JSON.stringify(d)))
 assert.deepEqual(reopened,actual)
})
test('native low walkable slab and overhead structure keep the direct terrain route instead of blanket AABB blockage',async()=>{
 const empty=await fixture(doc([]))
 for(const p of [floor,roof]){
  const actual=await fixture(doc([p]))
  assert.equal(actual.route.blocked,false)
  assert.deepEqual(actual.route.points,empty.route.points)
  assert.equal(actual.route.distance,16);assert.ok(actual.motion.distance<.15)
  if(p===floor)assert.ok(actual.motion.maxY>.15,'native character actually steps onto slab')
  else assert.ok(actual.motion.maxY<.01)
 }
})

test('low ceiling and combined step+ceiling prevent the native capsule even when the eye ray is clear',async()=>{
 for(const parts of [[part('low-roof','floor',[2,.2,12],[0,1.2,0])],[floor,part('tight-roof','floor',[2,.2,12],[0,1.95,0])]]){
  const actual=await fixture(doc(parts))
  assert.equal(actual.route.blocked,false,'eye ray is not a body clearance proof')
  assert.ok(actual.route.points.length>2&&actual.route.distance>20)
  assert.ok(actual.motion.distance<.15&&actual.motion.maxZ>6)
 }
})
test('structure cannot be borrowed from a foreign collider snapshot; old horizontal solids and tile output stay compatible',async()=>{
 const d=doc([wall]),w=makeWorld(d),sim=simulate(d,w)
 try{
  const ports=createStudioNavigationPorts({field:w.field,entities:d.entities,sim,extent:32})
  await assert.rejects(createStudioNavigationProbe(config,{...ports,colliders:structuredClone(ports.colliders)}),/instantâneo nativo/)
  const unrelated={...ports,colliders:sim.colliders()}
  await assert.rejects(createStudioNavigationProbe(config,unrelated),/instantâneo nativo/)
 }finally{sim.dispose()}
 const opts={extent:4,spacing:.5},field={height:()=>0},legacy={x:0,z:0,halfX:.1,halfZ:2}
 const old=navigationGeometry(field,[legacy],opts)
 assert.deepEqual(navigationGeometry(field,[{...legacy,bottom:10,top:12}],opts),old)
 const clear={...legacy,terrainVertical:{bottom:3,top:3.2,stepable:true}}
 assert.deepEqual(navigationGeometry(field,[clear],opts),navigationGeometry(field,[],opts))
 assert.throws(()=>navigationGeometry(field,[{...clear,terrainVertical:{...clear.terrainVertical,top:NaN}}],opts),/structural interval/)
 const tile={originX:-8,originZ:-8,tileX:1,tileZ:1,tileSize:8,columns:2,rows:2,spacing:.5,border:2}
 assert.deepEqual(navigationTileGeometry(field,[clear],tile),navigationTileGeometry(field,[],tile))
 assert.ok(navigationTileGeometry(field,[{...legacy,terrainVertical:{bottom:0,top:2.5,stepable:true}}],tile).indices.length<navigationTileGeometry(field,[],tile).indices.length)
})
