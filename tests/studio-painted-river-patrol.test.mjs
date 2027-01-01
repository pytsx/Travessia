import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,makeWorld,simulate,studioSpec,worldExtent} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {territory} from '@travessia/engine/living-environment'
import {characterController} from '@travessia/engine/character-controller'
import {validateNpcPatrols,createNpcPatrolSession} from '../studio/authoring/moving-npc.js'
import {createNpcPatrolAuthor} from '../studio/authoring/moving-npc-panel.js'
import {history} from '../studio/history.js'
import {campaignData,checkCampaign,sceneDoc} from '../studio/campaign.js'
import {authorChapter} from '../studio/authoring/chapters.js'

const MODE='wade-painted-river-v1',dt=1/60,speed=1.7
function fixture(enabled=false,wall=false){
 const start=wall?{x:-6,z:15}:{x:0,z:-20},end=wall?{x:6,z:15}:{x:0,z:0}
 return {...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},
  entities:[{id:1,kind:'actor',...start,y:0,yaw:180,scale:1,solid:true},
    ...(wall?[{id:2,kind:'block',x:0,z:15,y:0,yaw:0,scale:3,solid:true}]:[])],
  npcPatrols:{version:1,actors:[{actorId:1,points:[start,end],speed,range:1,halfAngle:.2,memory:.4,...(enabled?{waterMovement:MODE}:{})}]},
  ecology:{...territory(42),strokes:[{kind:'river',points:[[-29,-6],[2,-8],[22,-4]],radius:6,strength:1,softness:.4,erase:false}]}}
}
const player={x:25,z:25,y:0,r:.36}
async function host(doc,saved=null){
 const world=makeWorld(validate(doc)),{field}=world,r=field.riverWater
 const sim=simulate(doc,world),physics=characterController(studioSpec,field,{extent:32,splitSupport:false})
 let requested=[]
 const port={...physics,step(body,seconds,opts){
  const depth=r.submerged(body,0,1),pace=r.pace(body),flow=r.drift(body,0,seconds)
  requested.push({depth,pace,flow,dx:opts.dx,dz:opts.dz,seconds})
  return physics.step(body,seconds,opts)
 }}
 try{
  const patrol=await createNpcPatrolSession(doc,{sim,field,physics:port,saved})
  if(saved)assert.deepEqual(patrol.checkpoint(),saved)
  return {field,r,sim,physics,patrol,requested,dispose(){patrol.dispose();physics.dispose();sim.dispose()}}
 }catch(error){physics.dispose();sim.dispose();throw error}
}
async function journey(doc,saved=null,{wall=false}={}){
 const original=JSON.stringify(doc),h=await host(doc,saved),end=doc.npcPatrols.actors[0].points[1]
 let ticks=0,wetTicks=0,maxDepth=0,maxX=0,side=0,checkpoint,trace=[]
 try{
  for(;ticks<2200;ticks++){
   h.patrol.step(player);h.sim.step(dt)
   const body=h.patrol.checkpoint()[1].body,d=h.r.submerged(body,0,1)
   const pose=h.sim.positions()[0]
   assert.ok(Math.hypot(pose.x-body.x,pose.z-body.z)<1e-5)
   trace.push(body)
   maxDepth=Math.max(maxDepth,d);maxX=Math.max(maxX,Math.abs(body.x));side=Math.max(side,Math.abs(body.z-15))
   if(d>.05)wetTicks++
   if(d>.5&&!checkpoint)checkpoint=structuredClone(h.patrol.checkpoint())
   if(wall)assert.ok(Math.hypot(Math.max(0,Math.abs(body.x)-1.5),Math.max(0,Math.abs(body.z-15)-1.5))>=.30,'native wall contact remains conservative')
   if(Math.hypot(body.x-end.x,body.z-end.z)<.3)break
  }
  assert.ok(ticks<2200&&h.patrol.inspect().planner.fallbacks===0)
  assert.equal(JSON.stringify(doc),original)
  return {ticks:ticks+1,wetTicks,maxDepth,maxX,side,checkpoint,trace,requested:h.requested,stats:h.patrol.inspect().planner}
 }finally{h.dispose()}
}

test('real authored painted river patrol can explicitly wade with native pace/current, legacy path stays unchanged',async()=>{
 const a=await journey(fixture()),b=await journey(fixture(true))
 assert.equal(a.ticks,702,'legacy official behavior is preserved for this exact fixture')
 assert.ok(a.maxDepth>.6&&a.wetTicks>250&&a.maxX<.01)
 assert.ok(b.ticks>a.ticks+100&&b.wetTicks>a.wetTicks&&b.maxDepth>.6&&b.maxX>1)
 // Same native KCC commands before first water observation.
 const dryUntil=b.requested.findIndex(q=>q.pace!==1||q.flow.dx!==0||q.flow.dz!==0)
 assert.ok(dryUntil>100)
 assert.deepEqual(b.trace.slice(0,dryUntil),a.trace.slice(0,dryUntil))
 let wet=0
 for(const q of b.requested)if(q.depth>.5){
  // Undo the actual water pace/current from the native delivered command:
  // it must equal the original bounded locomotion request, with no extra
  // displacement other than the authoritative horizontal flow.
  const magnitude=Math.hypot((q.dx-q.flow.dx)/q.pace,(q.dz-q.flow.dz)/q.pace)
  assert.ok(magnitude<=speed*q.seconds+1e-8)
  if(Math.abs(magnitude-speed*q.seconds)<1e-8&&Math.hypot(q.flow.dx,q.flow.dz)>.01)wet++
 }
 assert.ok(wet>100)
 const resumed=await journey(fixture(true),JSON.parse(JSON.stringify(b.checkpoint)))
 assert.ok(resumed.wetTicks>100&&resumed.maxDepth>.6)
 console.log({legacyTicks:a.ticks,wadeTicks:b.ticks,legacyWet:a.wetTicks,wadeWet:b.wetTicks,maxDriftX:b.maxX,wetNativeCommands:wet,reopenedTicks:resumed.ticks,depth:b.maxDepth})
})

test('dry patrol with an actual blocked wall retains exact legacy trajectory and route',async()=>{
 const a=await journey(fixture(false,true),null,{wall:true}),b=await journey(fixture(true,true),null,{wall:true})
 assert.equal(a.wetTicks,0);assert.equal(b.wetTicks,0);assert.ok(a.side>1.8)
 assert.deepEqual(a.trace,b.trace);assert.deepEqual(a.requested,b.requested);assert.deepEqual(a.stats,b.stats)
})

test('authoring history, campaign JSON and native runtime preserve explicit mode; unsupported or stale authority rejects before motion',async()=>{
 const initial=fixture(),edits=history(initial,{load:validate,validate})
 const author=createNpcPatrolAuthor({document:()=>edits.document,selection:()=>1,edit:fn=>edits.edit(fn),extent:worldExtent})
 const p=author.read().profile
 assert.equal(author.apply(1,p,{...p,waterMovement:MODE}),true)
 edits.undo();assert.equal(author.read().profile.waterMovement,undefined);edits.redo()
 const next=author.read().profile
 assert.equal(author.apply(1,next,{...next,speed:1.6}),true)
 assert.equal(author.read().profile.waterMovement,MODE)
 const saved=JSON.parse(JSON.stringify(edits.document));assert.deepEqual(validate(saved),saved)
 const doc=structuredClone(saved)
 const edit=(type,extra={})=>authorChapter(doc,{type,id:'painted-wade',title:'Rio',chapter:'Margens',...extra})
 edit('start');edit('mission',{mission:{title:'Saída',when:'reach',x:2,z:7,radius:1,reward:'Sinal'}})
 const data=campaignData(JSON.parse(JSON.stringify(doc)));checkCampaign(data)
 const world=sceneDoc(data.document,data.document.entry).world
 assert.equal(world.npcPatrols.actors[0].waterMovement,MODE)
 const live=await host(world)
 try{
  const before=live.patrol.checkpoint(),pose=live.sim.positions()
  delete live.field.riverWater
  assert.throws(()=>live.patrol.step(player),/Autoridade aquática/)
  assert.deepEqual(live.patrol.checkpoint(),before);assert.deepEqual(live.sim.positions(),pose)
  await assert.rejects(()=>createNpcPatrolSession(world,{sim:live.sim,field:live.field,physics:live.physics}),/autoridade do rio pintado/)
  live.field.riverWater=live.r;live.patrol.step(player);live.sim.step(dt)
  assert.notDeepEqual(live.patrol.checkpoint(),before)
 }finally{live.dispose()}
 const missing=fixture(true);delete missing.ecology
 assert.throws(()=>validateNpcPatrols(missing,32),/rio pintado/)
 const invalid=fixture(true);invalid.npcPatrols.actors[0].waterMovement='swim'
 assert.throws(()=>validateNpcPatrols(invalid,32),/Patrulha inválida/)
 assert.throws(()=>validateNpcPatrols({...fixture(true),water:{}},32),/seca/)
})

test('native current cannot bypass the live player collider or existing alert policy',async()=>{
 const h=await host(fixture(true)),p={x:2.9,z:-6.5,y:0,r:.36}
 let min=Infinity,wet=0,alert=0,close=0
 try{
  for(let i=0;i<1200;i++){
   h.patrol.step(p);h.sim.step(dt)
   const b=h.patrol.checkpoint()[1].body,d=h.r.submerged(b,0,1),distance=Math.hypot(b.x-p.x,b.z-p.z)
   if(d>.05){wet++;min=Math.min(min,distance);if(distance<.9)close++;if(h.patrol.intent(1)?.state==='alert')alert++}
  }
  assert.ok(wet>300&&alert>50&&close>10)
  assert.ok(min>=.71&&min<.9,'native two-body separation survives water current')
  console.log({wet,alert,close,min})
 }finally{h.dispose()}
})
