import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,makeWorld,simulate,studioSpec} from '../studio/world.js'
import {history} from '../studio/history.js'
import {createStudioPlayerSceneBinding} from '../studio/player-scene-binding.js'
import {characterController} from '@travessia/engine/character-controller'
import {createNpcPatrolSession} from '../studio/authoring/moving-npc.js'
const fixture=()=>({...blank(),entities:[{id:1,kind:'actor',x:-3,z:0,y:0,yaw:90,scale:1,solid:true},{id:2,kind:'block',x:0,z:0,y:0,yaw:0,scale:3,solid:true}],npcPatrols:{version:1,actors:[{actorId:1,points:[{x:-3,z:0},{x:3,z:0}],speed:1.7,range:6,halfAngle:Math.PI,memory:.4}]}})
async function journey(hz){
 const doc=validate(fixture()),original=JSON.stringify(doc),terrain=makeWorld(doc),sim=simulate(doc,terrain),binding=createStudioPlayerSceneBinding({sim,field:terrain.field,document:doc}),physics=binding.physics
 physics.sync(sim.colliders())
 const session=await createNpcPatrolSession(doc,{sim,field:terrain.field,physics})
 const player={x:15,z:15,y:0,r:.36},states=new Set(),trace=[];let accumulator=0,side=0,maxX=-3,blocked=0,path=0,last=sim.positions()[0]
 assert.throws(()=>sim.claimNpcPose(1),/autorizada/)
 assert.throws(()=>sim.claimNpcPose(2),/autorizada/)
 try{
  for(let f=0;f<20*hz;f++){
   accumulator+=1/hz
   while(accumulator>=1/60-1e-10){
    accumulator-=1/60
    const tick=session.inspect().tick
    if(tick>=200&&tick<400){player.x=last.x;player.z=last.z+1.5}else{player.x=15;player.z=15}
    session.step(player);sim.step(1/60)
    const p=sim.positions()[0],native=session.inspect().rows[0],collider=sim.colliders()[0]
    assert.ok(Math.hypot(p.x-native.pose.x,p.y-native.pose.y,p.z-native.pose.z)<1e-5)
    assert.equal(collider.x,p.x);assert.equal(collider.z,p.z);assert.equal(collider.yaw,p.yaw)
    assert.equal(sim.clearSegment({x:p.x-.01,y:p.y+.8,z:p.z},{x:p.x+.01,y:p.y+.8,z:p.z}),false)
    assert.equal(sim.clearSegment({x:p.x-.01,y:p.y+.8,z:p.z},{x:p.x+.01,y:p.y+.8,z:p.z},1),true)
    const distance=Math.hypot(Math.max(0,Math.abs(p.x)-1.5),Math.max(0,Math.abs(p.z)-1.5))
    assert.ok(distance>=.30,'crossed block')
    states.add(native.behavior.state);if(native.behavior.state==='alert')blocked++
    maxX=Math.max(maxX,p.x);side=Math.max(side,Math.abs(p.z));path+=Math.hypot(p.x-last.x,p.z-last.z);last=p
    if(tick%60===0)trace.push([p.x,p.y,p.z,p.yaw,native.behavior.state])
   }
  }
  const stats=session.inspect().planner
  assert.ok(maxX>2.6);assert.ok(side>1.8);assert.ok(path>9);assert.ok(blocked>50);assert.ok(stats.detours>0);assert.equal(stats.fallbacks,0)
  assert.equal(JSON.stringify(doc),original)
  session.dispose();session.dispose()
  assert.deepEqual(sim.positions()[0],{id:1,x:-3,y:terrain.field.height(-3,0),z:0})
  assert.throws(()=>session.step(player),/encerrada/)
  const reopened=await createNpcPatrolSession(doc,{sim,field:terrain.field,physics});reopened.dispose()
  return {trace,states:[...states],side,maxX,path,blocked,stats}
 }finally{session.dispose();binding.releasePhysics();sim.dispose()}
}
test('real Studio patrol, perception, native collider and detour, deterministic at 60/120 render cadence and clean visit reset',async()=>{const a=await journey(60),b=await journey(120);assert.deepEqual(a,b);console.log(JSON.stringify(a))})
test('invalid unsupported profiles never enter history, legacy remains byte-exact',()=>{
 const legacy=blank(),before=JSON.stringify(legacy);assert.equal(JSON.stringify(validate(legacy)),before)
 const variants=[{worldSize:256},{water:{}},{riverCrossing:{}},{terrainProfile:{}},{voxelTerrain:{}},{boundaryTopology:{}},{sceneSegments:{}},{building:{}}]
 for(const variant of variants)assert.throws(()=>validate({...fixture(),...variant}))
 for(const edit of [p=>p.actors[0].speed=Infinity,p=>p.actors[0].points[1]=p.actors[0].points[0],p=>p.actors[0].actorId=2]){const bad=fixture();edit(bad.npcPatrols);assert.throws(()=>validate(bad),/Patrulha/)}
})
test('resident patrols stop for accepted close sight and physically collide with other live actor proxies',async()=>{
 const doc=fixture();doc.entities=[{...doc.entities[0],x:-3},{...doc.entities[0],id:3,x:3,yaw:-90}]
 doc.npcPatrols.actors=[{...doc.npcPatrols.actors[0],range:1,halfAngle:.2},{...doc.npcPatrols.actors[0],actorId:3,range:1,halfAngle:.2,points:[{x:3,z:0},{x:-3,z:0}]}]
 validate(doc)
 const terrain=makeWorld(doc),sim=simulate(doc,terrain),physics=characterController(studioSpec,terrain.field,{extent:32,splitSupport:false})
 const session=await createNpcPatrolSession(doc,{sim,field:terrain.field,physics})
 let minPlayer=10,minPair=10,alerted=0
 const player={x:-.75,z:.48,y:0,r:.36}
 try{
  for(let i=0;i<600;i++){
   // The existing awareness contract sees nearby players below 1.6m
   // independently of cone angle; first prove accepted alert;
   // then remove only that transient obstacle and observe actor/actor.
   if(i===240){player.x=15;player.z=15}
   session.step(player);sim.step(1/60)
   const [a,b]=sim.positions()
   if(i<240&&session.inspect().rows.some(r=>r.behavior.state==='alert'))alerted++
   minPlayer=Math.min(minPlayer,Math.hypot(a.x-player.x,a.z-player.z),Math.hypot(b.x-player.x,b.z-player.z))
   minPair=Math.min(minPair,Math.hypot(a.x-b.x,a.z-b.z))
  }
  console.log({minPlayer,minPair,alerted})
  assert.ok(minPlayer>=.69&&minPlayer<1);assert.ok(alerted>50)
  assert.ok(minPair>=.69&&minPair<.85)
 }finally{session.dispose();physics.dispose();sim.dispose()}
})

test('same native character query does not ignore the player proxy when excluding its own collider',()=>{
 const doc=fixture(),terrain=makeWorld(doc),sim=simulate(doc,terrain),physics=characterController(studioSpec,terrain.field,{extent:32,splitSupport:false})
 const p={id:'player',x:-2,z:0,r:.36,bottom:0,top:1.8}
 const body={x:-3,z:0,y:0,r:.36,vy:0,grounded:true}
 try{
  physics.sync([...sim.colliders(),p])
  for(let i=0;i<60;i++)physics.step(body,1/60,{dx:1.7/60,dz:0,exceptId:1})
  const separation=Math.hypot(body.x-p.x,body.z-p.z)
  console.log({separation})
  assert.ok(separation>=.71&&separation<.78)
  assert.throws(()=>physics.step(body,1/60,{dx:0,dz:0,exceptId:999}),/Unknown movement collider/)
 }finally{physics.dispose();sim.dispose()}
})

test('authored patrol exact save/reopen, invalid history atomic, legacy import clears patrol and undo restores',()=>{
 const doc=validate(fixture()),edits=history(doc,{load:validate,validate})
 edits.edit(d=>{d.npcPatrols.actors[0].speed=1.1})
 edits.undo();assert.equal(edits.canRedo,true)
 assert.throws(()=>edits.edit(d=>{d.entities=d.entities.filter(e=>e.id!==1)}),/Patrulha/)
 assert.deepEqual(edits.document,doc);assert.equal(edits.canRedo,true)
 edits.redo();const saved=JSON.parse(JSON.stringify(edits.document))
 assert.deepEqual(validate(saved),saved)
 const legacy=blank()
 edits.edit(d=>{delete d.npcPatrols;Object.assign(d,legacy)})
 assert.deepEqual(edits.document,legacy);edits.undo();assert.deepEqual(edits.document,saved)
 edits.redo();assert.deepEqual(edits.document,legacy)
})
