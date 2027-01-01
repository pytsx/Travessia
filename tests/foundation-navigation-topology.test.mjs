import test from 'node:test'
import assert from 'node:assert/strict'
import {createTiledNavigationMesh,navigationTileGeometry,routePlanner} from '@travessia/engine/navigation'
import {characterWorld} from '@travessia/engine/character-controller'
import {behaviorMovement} from '@travessia/engine/behavior/navigation'

const opts={originX:-128,originZ:-128,minY:-2,maxY:4,columns:4,rows:4,tileSize:64}
const field={height:()=>0},point=(x,z)=>({x,y:0,z})
const solids=[{x:-64,z:-32,halfX:2,halfZ:6,r:6.5},{x:32,z:0,halfX:8,halfZ:2,r:8.3}]
const slots=[[1,1],[2,1],[3,1],[3,2],[3,3]]
const build=(x,z)=>navigationTileGeometry(field,solids,{...opts,tileX:x,tileZ:z,spacing:.5,border:2})
async function fixture(){
 const mesh=await createTiledNavigationMesh(opts)
 mesh.add(0,1,build(0,1))
 const actor=point(-112,-32),target=point(110,100)
 return {mesh,actor,target,join(){for(const [x,z] of slots)assert.ok(mesh.add(x,z,build(x,z)))}}
}
test('unchanged target retries cached no-route after residency and drops stale native corridor within budget',async()=>{
 const f=await fixture(),{mesh,actor,target}=f
 const planner=routePlanner(mesh,field,{agents:2,queries:1})
 try{
  planner.begin()
  assert.equal(planner.waypoint(actor,target,0),target)
  assert.equal(actor.navigation.points.length,0);assert.equal(planner.stats.queries,1)
  f.join()
  const firstNative=mesh.path(actor,target);assert.ok(firstNative.length>2)
  planner.begin()
  assert.notEqual(planner.waypoint(actor,target,0),target)
  assert.deepEqual(actor.navigation.points,firstNative)
  assert.equal(planner.stats.queries,2)
  const oldRoute=actor.navigation
  planner.begin();planner.waypoint(actor,target,0)
  assert.equal(actor.navigation,oldRoute);assert.equal(planner.stats.queries,2)
  // Consume this tick's remaining query with another actor.
  planner.waypoint(point(-112,-32),target,1)
  assert.equal(planner.stats.queries,3)
  assert.equal(mesh.remove(2,1),true);assert.equal(mesh.path(actor,target),null)
  assert.equal(planner.waypoint(actor,target,0),target)
  assert.equal(actor.navigation,null);assert.equal(planner.stats.queries,3)
  planner.begin();assert.equal(planner.waypoint(actor,target,0),target)
  assert.equal(actor.navigation.points.length,0);assert.equal(planner.stats.queries,4)
  assert.ok(mesh.add(2,1,build(2,1)))
  planner.begin();assert.notEqual(planner.waypoint(actor,target,0),target)
  assert.deepEqual(actor.navigation.points,firstNative);assert.equal(planner.stats.queries,5)
 }finally{planner.dispose()}
})
test('planner ownership is private and valid topology operations alone revise native cache identity',async()=>{
 const f=await fixture(),{mesh,actor,target}=f
 try{
  f.join();const p=routePlanner(mesh,field,{agents:1,queries:1}),q=routePlanner(mesh,field,{agents:1,queries:1})
  p.begin();p.waypoint(actor,target,0);const route=actor.navigation,revision=mesh.revision
  q.begin();q.waypoint(actor,target,0)
  assert.notEqual(actor.navigation,route);assert.equal(q.stats.queries,1)
  assert.deepEqual(Object.keys(actor.navigation).sort(),['index','points','target','x','z'])
  assert.throws(()=>mesh.add(0,1,build(0,1)),/Invalid navigation tile add/)
  assert.equal(mesh.remove(-1,0),false);assert.equal(mesh.revision,revision)
  assert.equal(mesh.add(0,0,{positions:[],indices:[]}),false)
  assert.equal(mesh.revision,revision+1)
  assert.equal(mesh.remove(0,0),true);assert.equal(mesh.revision,revision+2)
  q.begin();q.waypoint(actor,target,0);assert.equal(q.stats.queries,2)
 }finally{mesh.dispose()}
})
test('native behavior movement never spends stale corridor when its tiled route unloads',async()=>{
 const f=await fixture(),{mesh,target}=f
 const controller=characterWorld(field,{extent:128,resolution:128})
 const body={...f.actor,r:.36,vy:0,yaw:0,grounded:true,moving:0}
 let movement,planner,tick=0
 const intent=()=>({actor:'walker',visit:'visit',tick:++tick,edge:1,kind:'return',goal:target,radius:.2,speed:2,status:'running',reason:'test'})
 try{
  f.join();planner=routePlanner(mesh,field,{agents:1,queries:1})
  movement=behaviorMovement({actor:'walker',visit:'visit',body,controller,planner,index:0})
  planner.begin();assert.equal(movement.step(intent()).reason,'moving')
  const before={x:body.x,z:body.z}
  assert.ok(mesh.remove(2,1))
  // New topology but no remaining query in this tick. The behavior adapter
  // must stop, not follow its cached waypoint into the unloaded region.
  assert.deepEqual(movement.step(intent()),{status:'running',reason:'deferred'})
  assert.deepEqual({x:body.x,z:body.z},before)
  planner.begin();assert.deepEqual(movement.step(intent()),{status:'rejected',reason:'no-route'})
  assert.deepEqual({x:body.x,z:body.z},before)
  assert.ok(mesh.add(2,1,build(2,1)))
  planner.begin();assert.equal(movement.step(intent()).reason,'moving')
  assert.ok(Math.hypot(body.x-before.x,body.z-before.z)>.001)
 }finally{movement?.dispose();planner?planner.dispose():mesh.dispose();controller.dispose()}
})
