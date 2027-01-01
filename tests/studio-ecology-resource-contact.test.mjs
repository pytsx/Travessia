import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,makeWorld,simulate} from '../studio/world.js'
import {studioPlayer} from '../studio/player.js'
import {studioEcologyContact} from '../studio/ecology-contact.js'
import {editStudioOperations} from '../studio/operations-authoring.js'
import {readFileSync} from 'node:fs'
import {territory} from '../engine/src/living-environment.js'

const wall={id:1,kind:'block',x:4.243949256712396,z:-16.639978290757824,y:0,scale:1.25,yaw:0,solid:true}
const position={x:5.5139492567123956,z:-16.639978290757824,yaw:0,pitch:0}
const resourceId=1000233
function documentFor(blocked){
 const d=blank()
 return {...d,environment:{...d.environment,mode:'outdoor',surface:'procedural'},entities:blocked?[wall]:[],
  ecology:{...territory(42),strokes:[{kind:'forest',points:[[0,0]],radius:21,strength:1,softness:.4,erase:false}]}}
}
// CPU-only input adapter supplies focus context to the actual Studio player.
// No DOM key event from Lab is claimed: the call below is the exact ecology
// port invoked by the real KeyH handler after its running/player checks.
function input(){
 const priorWindow=Object.getOwnPropertyDescriptor(globalThis,'window'),priorDocument=Object.getOwnPropertyDescriptor(globalThis,'document')
 const window=new EventTarget(),document=new EventTarget(),canvas=new EventTarget()
 window.performance=performance;document.activeElement=canvas;document.pointerLockElement=null;document.hidden=false
 document.hasFocus=()=>true;canvas.focus=()=>{document.activeElement=canvas}
 Object.defineProperty(globalThis,'window',{configurable:true,value:window})
 Object.defineProperty(globalThis,'document',{configurable:true,value:document})
 const key=(type,code,properties={})=>{
  const event=new Event(type,{cancelable:true})
  for(const [name,value] of Object.entries({code,repeat:false,...properties}))Object.defineProperty(event,name,{value})
  window.dispatchEvent(event)
  return event.defaultPrevented
 }
 return {canvas,key,blur(){document.activeElement=null;canvas.dispatchEvent(new Event('blur'))},
  focus(){canvas.focus()},hidden(value){document.hidden=value;document.dispatchEvent(new Event('visibilitychange'))},dispose(){
  for(const [key,old] of [['window',priorWindow],['document',priorDocument]]){
   if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key]
  }
 }}
}
function arm(blocked){
 const d=documentFor(blocked),terrain=makeWorld(d),field=terrain.field,env=field.ecology,sim=simulate(d,terrain),controls=input()
 const player=studioPlayer(controls.canvas,{fire(){},leave(){},camera(){}})
 try{
  const rock=env.points.find(o=>o.id===resourceId)
  assert(rock)
  assert(player.enter(sim,field,d.movementProfile,position,null,d))
  player.setRunning(true)
  for(let i=0;i<3;i++){player.step(1/60,sim,field);sim.step(1/60)}
  const body=player.body
  assert(body.grounded)
  const from={x:body.x,y:field.height(body.x,body.z)+body.y+.9,z:body.z},to={x:rock.x,y:rock.y+.3,z:rock.z}
  const distance=Math.hypot(body.x-rock.x,body.z-rock.z)
  assert(distance<3.2)
  const nativeLOS=sim.clearSegment(from,to)
  const kccLOS=player.patrolPhysics.clearSegment(from,to,4000000000+rock.id)
  const before=env.checkpoint(),collidersBefore=env.colliders(body.x,body.z),revisionBefore=env.revision
  const accepted=studioEcologyContact({body,field,physics:player.patrolPhysics,action:'take'})
  const after=env.checkpoint(),collidersAfter=env.colliders(body.x,body.z),revisionAfter=env.revision
  const reopened=makeWorld(d,after).field.ecology
  assert.deepEqual(reopened.checkpoint(),after)
  return {rock,actor:{x:body.x,y:body.y,z:body.z},from,to,distance,nativeLOS,kccLOS,
   before,after,collidersBefore,collidersAfter,revisionBefore,revisionAfter,accepted,carry:env.carried}
 }finally{player.exit();sim.dispose();controls.dispose()}
}

test('actual Studio player ecology pickup respects native authored solid occlusion at the same resource and range',()=>{
 const open=arm(false),hidden=arm(true)
 assert.deepEqual(open.rock,hidden.rock)
 assert.deepEqual(open.actor,hidden.actor)
 assert.deepEqual(open.from,hidden.from)
 assert.deepEqual(open.to,hidden.to)
 assert.equal(open.distance,hidden.distance)
 assert(open.nativeLOS&&open.kccLOS)
 assert(!hidden.nativeLOS&&!hidden.kccLOS)
 assert(open.accepted)
 assert.equal(open.carry,1)
 assert.deepEqual(open.after.removed,[resourceId])
 assert(open.collidersBefore.some(o=>o.id===4000000000+resourceId))
 assert(!open.collidersAfter.some(o=>o.id===4000000000+resourceId))
 console.log('Native ecology resource admission',JSON.stringify({resourceId,distance:hidden.distance,
  open:{nativeLOS:open.nativeLOS,kccLOS:open.kccLOS,accepted:open.accepted,carry:open.carry},
  hidden:{nativeLOS:hidden.nativeLOS,kccLOS:hidden.kccLOS,accepted:hidden.accepted,carry:hidden.carry}}))
 assert.equal(hidden.accepted,false,'native wall must deny taking the ecological resource')
 assert.equal(hidden.carry,0)
 assert.deepEqual(hidden.after,hidden.before)
 assert.deepEqual(hidden.collidersAfter,hidden.collidersBefore)
 assert.equal(hidden.revisionAfter,hidden.revisionBefore)
})

test('same carried resource cannot be deposited through a native ecology trunk; rejection and retry preserve exact custody',()=>{
 const d=documentFor(false),terrain=makeWorld(d),field=terrain.field,env=field.ecology,sim=simulate(d,terrain),controls=input()
 const receipts=[]
 const player=studioPlayer(controls.canvas,{fire(){},leave(){},camera(){},ecologyPresentation:(action,changed)=>receipts.push({action,changed})})
 const step=()=>{player.step(1/60,sim,field);sim.step(1/60)}
 try{
  assert(env.interact(position,'take'))
  const carried=env.checkpoint()
  assert.deepEqual(carried.removed,[resourceId])
  const source=env.navigationObstacleSource()
  let selected
  for(const tree of env.colliders(0,0,46)){
   if(tree.top-tree.bottom<2.5||tree.r>.3)continue
   const at={x:tree.x-.8,z:tree.z,yaw:Math.PI/2,pitch:0}
   if(env.colliders(at.x,at.z,3.2).some(o=>o.top-o.bottom<2.5))continue
   let blocked,open
   assert(!env.interact(at,'place',r=>{blocked=r;return false}))
   assert(!env.interact({...at,yaw:-Math.PI/2},'place',r=>{open=r;return false}))
   if(blocked&&open){selected={tree,at,blocked,open};break}
  }
  assert(selected,'actual formation must contain a clear deposit behind a native trunk')
  const {tree,at,blocked,open}=selected
  assert.equal(blocked.resourceId,resourceId)
  assert.equal(open.resourceId,resourceId)
  assert.equal(blocked.obstacle.id,open.obstacle.id)
  assert(player.enter(sim,field,d.movementProfile,at,null,d))
  player.setRunning(true)
  for(let i=0;i<3;i++){player.step(1/60,sim,field);sim.step(1/60)}
  const body=player.body,physics=player.patrolPhysics
  assert(body.grounded)
  const contact=()=>{
   const count=receipts.length
   assert(controls.key('keydown','KeyJ'))
   assert.equal(receipts.length,count,'input only queues the operation')
   step();controls.key('keyup','KeyJ')
   assert.equal(receipts.length,count+1)
   assert.equal(receipts.at(-1).action,'place')
   return receipts.at(-1).changed
  }
  const before=env.checkpoint(),revision=source.geometryRevision
  const from={x:body.x,y:field.height(body.x,body.z)+body.y+.9,z:body.z}
  const to=r=>({x:r.obstacle.x,y:r.obstacle.bottom+.38,z:r.obstacle.z})
  assert.equal(physics.clearSegment(from,to(blocked)),false)
  assert.equal(physics.toolOcclusion(from,to(blocked),.02)?.id,tree.id)
  assert(!contact())
  assert.deepEqual(env.checkpoint(),before)
  assert.equal(source.geometryRevision,revision)
  assert.equal(env.carried,1)
  body.yaw=-Math.PI/2
  assert(physics.clearSegment(from,to(open)))
  assert.throws(()=>env.interact(body,'place',()=>{throw Error('native admission failure')}),/native admission failure/)
  assert.throws(()=>env.interact(body,'place',()=>env.interact(body,'place')),/reentry/)
  assert.deepEqual(env.checkpoint(),before)
  assert.equal(source.geometryRevision,revision)
  assert(contact())
  assert.equal(env.carried,0)
  assert.equal(source.geometryRevision,revision+1)
  const deposited=env.checkpoint()
  assert.equal(deposited.added.length,1)
  assert.equal(deposited.added[0][0],resourceId)
  assert.deepEqual(makeWorld(d,deposited).field.ecology.checkpoint(),deposited)
  assert(!contact(),'no duplicate deposit without carried resource')
  // Next normal fixed step synchronizes the existing physical roster.
  player.step(1/60,sim,field);sim.step(1/60)
  assert(studioEcologyContact({body,field,physics,action:'take'}))
  assert.equal(env.carried,1)
  assert.deepEqual(env.checkpoint().removed,[resourceId])
  assert.deepEqual(env.checkpoint().added,[])
  assert.deepEqual(makeWorld(d,env.checkpoint()).field.ecology.checkpoint(),env.checkpoint())
  console.log('Native ecology deposit admission',JSON.stringify({resourceId,tree:tree.id,geometry:source.geometryRevision}))
 }finally{player.exit();sim.dispose();controls.dispose()}
})

test('actual Studio H input waits for native fixed tick; clear/wall arms admit only the exact selected resource',()=>{
 for(const blocked of [false,true]){
  const controls=input(),d=documentFor(blocked),terrain=makeWorld(d),field=terrain.field,env=field.ecology,sim=simulate(d,terrain),receipts=[]
  const player=studioPlayer(controls.canvas,{fire(){},leave(){},camera(){},ecologyPresentation:(action,changed)=>receipts.push({action,changed})})
  const step=()=>{player.step(1/60,sim,field);sim.step(1/60)}
  try{
   assert(player.enter(sim,field,d.movementProfile,position,null,d));player.setRunning(true)
   for(let i=0;i<3;i++)step()
   assert(player.body.grounded)
   const before=env.checkpoint(),revision=env.navigationObstacleSource().geometryRevision
   assert(controls.key('keydown','KeyH'))
   assert.deepEqual(env.checkpoint(),before)
   assert.deepEqual(receipts,[])
   step()
   assert.deepEqual(receipts,[{action:'take',changed:!blocked}])
   assert.equal(env.carried,blocked?0:1)
   if(blocked){assert.deepEqual(env.checkpoint(),before);assert.equal(env.navigationObstacleSource().geometryRevision,revision)}
   else{assert.deepEqual(env.checkpoint().removed,[resourceId]);assert.equal(env.navigationObstacleSource().geometryRevision,revision+1)}
   controls.key('keydown','KeyH',{repeat:true});step()
   controls.key('keydown','KeyH');step() // duplicate non-repeat still held
   assert.equal(receipts.length,1)
   controls.key('keyup','KeyH');step()
   assert.equal(receipts.length,1)
   const snapshot=env.checkpoint()
   assert.deepEqual(makeWorld(d,snapshot).field.ecology.checkpoint(),snapshot)
  }finally{player.exit();sim.dispose();controls.dispose()}
 }
})

test('pause, blur, hidden, reserved shortcut, E priority and scene replacement cancel pending ecology input',()=>{
 const controls=input(),receipts=[]
 const player=studioPlayer(controls.canvas,{fire(){},leave(){},camera(){},ecologyPresentation:(action,changed)=>receipts.push({action,changed})})
 let d,terrain,field,sim,env
 function open(ecology=true){
  if(sim){player.exit();sim.dispose()}
  d=documentFor(false)
  if(!ecology)delete d.ecology
  terrain=makeWorld(d);field=terrain.field;env=field.ecology;sim=simulate(d,terrain)
  assert(player.enter(sim,field,d.movementProfile,position,null,d))
  player.setRunning(true)
  for(let i=0;i<3;i++)step()
 }
 function step(){player.step(1/60,sim,field);sim.step(1/60)}
 const h=()=>controls.key('keydown','KeyH'),up=()=>controls.key('keyup','KeyH')
 try{
  open()
  h();player.setRunning(false);step()
  player.setRunning(true);controls.key('keydown','KeyH',{repeat:true});step();up()
  assert.deepEqual(receipts,[])
  h();controls.blur();step();up();controls.focus();step()
  assert.deepEqual(receipts,[])
  h();controls.hidden(true);step();up();controls.hidden(false);step()
  assert.deepEqual(receipts,[])
  h();controls.key('keydown','KeyH',{ctrlKey:true});step();up();step()
  assert.deepEqual(receipts,[])
  h();controls.key('keydown','KeyE');step();up();controls.key('keyup','KeyE')
  assert.deepEqual(receipts,[])
  assert.equal(env.carried,0)
  h();open(false);step();up()
  assert.deepEqual(receipts,[])
  assert(!h(),'ordinary no-ecology binding does not intercept H');step();up()
  assert.deepEqual(receipts,[])
  open()
  h();controls.key('keydown','KeyJ');step();up();controls.key('keyup','KeyJ')
  assert.deepEqual(receipts,[{action:'take',changed:true}])
  assert.deepEqual(env.checkpoint().removed,[resourceId])
  assert.equal(env.carried,1)
 }finally{player.exit();sim?.dispose();controls.dispose()}
})

test('an already active native authored E operation excludes H even on the completion tick',()=>{
 const controls=input(),d=documentFor(false),receipts=[]
 const target={id:2,kind:'block',x:position.x,z:position.z-1.6,y:0,scale:1,yaw:0,solid:true}
 d.entities.push(target)
 d.operations=editStudioOperations(d,{type:'add',step:{kind:'interaction',entityId:2,actionId:'checkpoint-switch',label:'Marco'}}).recipe
 const terrain=makeWorld(d),field=terrain.field,env=field.ecology,sim=simulate(d,terrain)
 const player=studioPlayer(controls.canvas,{fire(){},leave(){},camera(){},ecologyPresentation:(action,changed)=>receipts.push({action,changed})})
 const step=()=>{player.step(1/60,sim,field);sim.step(1/60)}
 try{
  assert(player.enter(sim,field,d.movementProfile,position,null,d));player.setRunning(true)
  for(let i=0;i<3;i++)step()
  assert.equal(player.interaction.target,2)
  controls.key('keydown','KeyE');step();controls.key('keyup','KeyE')
  assert(player.interaction.active)
  let attempts=0
  while(player.interaction.active&&attempts++<20){
   controls.key('keydown','KeyH');step();controls.key('keyup','KeyH')
   assert.deepEqual(receipts,[],'active E retains exclusivity even as it completes')
  }
  assert(attempts>0);assert.equal(player.interaction.committed,1)
  assert.equal(env.carried,0)
  controls.key('keydown','KeyH');step();controls.key('keyup','KeyH')
  assert.deepEqual(receipts,[{action:'take',changed:true}])
  assert.deepEqual(env.checkpoint().removed,[resourceId])
 }finally{player.exit();sim.dispose();controls.dispose()}
})

test('Studio Lab delegates H/J solely to the fixed player session and preserves the AP history guard',()=>{
 const source=readFileSync(new URL('../studio/lab.js',import.meta.url),'utf8')
 assert.match(source,/ecologyPresentation: presentEcologyContact/)
 assert.doesNotMatch(source,/field\.ecology\.interact\(player\.body/)
 assert.match(source,/function takeHistory\(key\)\s*\{\s*if\(!active\|\|busy\|\|player\.body\|\|posePreview\.blocked\)return/)
 assert.match(source,/if\(changed&&!saved\)ecoHint\+=' · alteração ainda não salva'/)
})
