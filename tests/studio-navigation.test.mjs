import test from 'node:test'
import assert from 'node:assert/strict'
import { makeWorld, simulate, blank, studioSpec } from '../studio/world.js'
import { characterController } from '@travessia/engine/character-controller'
import { spawnCharacter } from '@travessia/engine'
import { advanceAgent } from '@travessia/engine/navigation'
import { validateNavigationProbe, createStudioNavigationProbe, staticNavigationSolids } from '../studio/navigation.js'

const config={version:1,start:{x:-8,z:0},end:{x:8,z:0},observer:{yaw:Math.PI/2,range:24,halfAngle:1.35,memory:3}}
const block=(id,x,z,extra={})=>({id,kind:'block',x,z,y:0,scale:3,yaw:0,solid:true,...extra})
const scene={...blank(),entities:[...[-4.5,-1.5,1.5,4.5].map((z,i)=>block(i+1,0,z)),block(5,-4,11,{dynamic:true})]}
function host(doc=scene){
 const world=makeWorld(doc),sim=simulate(doc,world),motion=characterController(studioSpec,world.field,{splitSupport:false})
 motion.sync(sim.colliders())
 return {world,sim,motion,ports:{field:world.field,entities:doc.entities,colliders:sim.colliders(),clearSegment:sim.clearSegment},dispose(){motion.dispose();sim.dispose()}}
}

test('authored navigation probe JSON is versioned, bounded, rejects unknown fields and preserves original document',()=>{
 const doc={...scene,navigation:config}
 assert.deepEqual(validateNavigationProbe(JSON.parse(JSON.stringify(doc)).navigation),config)
 for(const invalid of [{...config,version:2},{...config,start:{x:Infinity,z:0}},{...config,end:{x:32,z:0}},
   {...config,observer:{...config.observer,memory:11}},{...config,observer:{...config.observer,script:'x'}},{...config,arbitrary:true}])
   assert.throws(()=>validateNavigationProbe(invalid),RangeError)
 assert.throws(()=>validateNavigationProbe(config,64),RangeError,'only the explicit tiled large-world profile is supported')
 assert.deepEqual(validateNavigationProbe(config,128),config)
})

test('real Studio static obstacles: Detour detour, Rapier traversal, LOS and copied memory; no simulation writes to authoring',async()=>{
 const document=JSON.parse(JSON.stringify(scene)),original=structuredClone(document),h=host(document)
 let probe
 try{
  probe=await createStudioNavigationProbe(config,h.ports)
  const route=probe.route()
  assert.equal(route.blocked,true)
  assert.ok(route.points?.length>2)
  assert.ok(route.distance>route.direct+4)
  const again=probe.route()
  assert.deepEqual(again.points,route.points)
  assert.equal(probe.stats().staticSolids,4)
  assert.equal(probe.route(config.start,{x:0,z:0}).points,null)
  // Follow actual Detour waypoints with the native KCC and existing engine
  // advanceAgent, not interpolation through a wall or direct teleport.
  const actor=spawnCharacter(studioSpec,config.start)
  actor.y=0;actor.grounded=true
  let index=1,maxZ=0
  for(let i=0;i<1500&&index<route.points.length;i++){
   const goal=route.points[index]
   advanceAgent(h.motion,actor,goal,1/60,{speed:2.35,range:0,index:0,urgent:true})
   maxZ=Math.max(maxZ,Math.abs(actor.z))
   if(Math.hypot(actor.x-goal.x,actor.z-goal.z)<.09)index++
   assert.ok(Math.abs(actor.x)>1.49||Math.abs(actor.z)>5.99,'native actor never enters authored wall')
  }
  assert.equal(index,route.points.length)
  assert.ok(Math.hypot(actor.x-config.end.x,actor.z-config.end.z)<.15)
  assert.ok(maxZ>6)
  const seen=probe.observe(0,config.start,{x:-4,z:0})
  assert.equal(seen.mode,'track')
  assert.deepEqual(seen.point,{x:-4,z:0})
  const hidden=probe.observe(.2,config.start,config.end)
  assert.equal(hidden.mode,'investigate')
  assert.deepEqual(hidden.point,{x:-4,z:0},'hidden target coordinate does not leak')
  assert.equal(probe.observe(3.2,config.start,config.end).mode,'idle')
  assert.deepEqual(document,original)
  console.log('Studio native route',JSON.stringify({points:route.points.length,direct:route.direct,distance:route.distance,maxZ,arrival:[actor.x,actor.z],stats:probe.stats()}))
 }finally{probe?.dispose();h.dispose()}
 assert.throws(()=>probe.route(),/encerrado/)
 probe.dispose()
})

test('rotated authored collider is conservatively rasterized; dynamic obstacle only affects live sight',async()=>{
 const doc={...blank(),entities:[block(1,0,0,{dynamic:true}),block(2,10,10,{yaw:45})]}
 const h=host(doc)
 let probe
 try{
  const solids=staticNavigationSolids(doc.entities,h.sim.colliders())
  assert.equal(solids.length,1);assert.ok(Math.abs(solids[0].halfX-3/Math.sqrt(2))<1e-9)
  probe=await createStudioNavigationProbe(config,h.ports)
  assert.equal(probe.route().blocked,true,'live dynamic native body blocks sight')
  assert.ok(probe.route().points?.length>=2,'dynamic body is not permanently baked')
  // Apply actual native impulses, advance the same rigid-body simulation,
  // and refresh the movement world's real collider snapshot.
  for(let i=0;i<300;i++){
    if(i%5===0)h.sim.impulse(1,0,24)
    h.sim.step(1/60)
  }
  const moved=h.sim.colliders()
  assert.ok(moved.find(o=>o.id===1).z>2)
  h.motion.sync(moved)
  assert.equal(probe.route().blocked,false)
 }finally{probe?.dispose();h.dispose()}
})
