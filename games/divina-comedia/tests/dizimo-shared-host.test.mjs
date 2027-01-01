import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {dizimoPreviewData,prepareDizimoPreview} from '../src/dizimo-preview.js'
import {createDizimoPilot} from '../src/dizimo-pilot.js'
import {actor,humans,data} from '../../../tests/body-rig.mjs'
import {MeshBasicMaterial} from 'three'

// Actual game field/actors/KCC + actual native humanoid/skin/pose sampler.
// Lightweight CPU presentation port, not the full browser Cast (separate).
function slotFor(g,a){
 const {rig,parent,clips}=actor(),source=data.man
 const mesh=humans.skin(rig.root,rig.skeleton,source.points,source.joints,source.weights,source.indices,null,new MeshBasicMaterial())
 const pose=humans.groundActionMotion(rig,clips,{floor:(x,z)=>g.field.height(x,z)+(a.support||0)})
 const slot={group:parent,pose:{...a},last:0,run:{}}
 let clock=0
 const place=(b,headingDelta)=>{if(headingDelta!=null){rig.root.rotation.y+=headingDelta;b.yaw=Math.PI-rig.root.rotation.y}
  parent.position.set(b.x,g.field.height(b.x,b.z)+(b.y||0)+(b.support||0),b.z)
  parent.updateMatrixWorld(true)}
 slot.run.articulated={rig,source,mesh,get poseClock(){return clock},place,
  sampleFixed(dt,_speaking,_talking,_full,frozen){
   clock+=dt
   const b=slot.pose
   if(!frozen){place(b);rig.root.rotation.y=Math.PI-b.yaw}
   pose(dt,b,{action:b.moving>.025?'walk':'idle',walking:b.moving>.025,grounded:b.grounded,heading:b.yaw})
   parent.updateMatrixWorld(true)
  }}
 slot.dispose=()=>{mesh.geometry.dispose();mesh.material.dispose();rig.skeleton.dispose()}
 return slot
}
test('actual Aqueronte roster two independent model owners on one native world step and terminal cleanup',async()=>{
 const g=new Game(dizimoPreviewData('base'),()=>{},{dizimoPreview:true})
 const guards=prepareDizimoPreview(g)
 await g.prepareMotion()
 const slots=new Map(guards.map(a=>[a,slotFor(g,a)]))
 const manager=createDizimoPilot({game:g,pool:{get:a=>slots.get(a),acquire:a=>slots.get(a)}})
 g.dizimoPilot=manager
 try{
  for(let i=0;i<24;i++)g.tick(1/60,{})
  const start=manager.stats
  assert.equal(start.worlds,1);assert.equal(start.eligible,2);assert.equal(start.resident,2)
  assert.deepEqual(manager.receipts.map(r=>r.id),[0,2])
  assert.ok(start.worldSteps<=24)
  assert.ok(manager.receipts.every(r=>r.joints===0))
  // Actual accepted host effect routing for both guards, not fabricated
  // recovery or model ownership. The separate normal browser gate pays
  // for a real projectile through the actual rendering Cast.
  for(const a of guards){
   assert(manager.acceptsImpact(a))
   g.effects.apply('brasa-impact',a,g.time,{amount:36},g.p,{direction:{x:3.5,z:4}})
  }
  let peak=0
  for(let i=0;i<120;i++){
   const before=manager.stats.worldSteps
   g.tick(1/60,{})
   const snapshot=manager.stats,receipts=manager.receipts
   assert(snapshot.worldSteps-before<=1)
   assert(snapshot.worlds<=1)
   assert.equal(snapshot.joints,receipts.reduce((n,r)=>n+r.joints,0))
   peak=Math.max(peak,snapshot.joints)
   if(peak===28)break
  }
  console.log('Shared actual host',JSON.stringify({start,peak,now:manager.stats,owners:manager.receipts.map(r=>({id:r.id,owner:r.owner,impacts:r.impacts,joints:r.joints}))}))
  assert.equal(peak,28,'two real native articulated leases coexist in one world')
  assert.deepEqual(guards.map(a=>a.hp),[54,54])
  assert(manager.receipts.every(r=>r.owner==='rapier'&&r.impacts===1))
  // Terminal removal of one actual entity never disposes the other lease.
  const removed=guards[0];g.mobs=g.mobs.filter(a=>a!==removed)
  manager.before();assert.equal(manager.stats.worlds,1);assert.equal(manager.stats.joints,14)
  assert.equal(manager.releaseReceipt.id,removed.id)
  assert.equal(manager.releaseReceipt.jointsBefore,14);assert.equal(manager.releaseReceipt.jointsAfter,0)
  assert(manager.dynamic(guards[1]))
 }finally{manager.dispose();g.disposeMotion();for(const slot of slots.values())slot.dispose()}
 assert.equal(manager.stats.worlds,0);assert.equal(manager.stats.joints,0)
})

test('Aqueronte · a chapter reload retires an active owner before the same roster IDs return',async()=>{
 const saves=[]
 const g=new Game(dizimoPreviewData('base'),(type,...args)=>{if(type==='save')saves.push(args)},{dizimoPreview:true})
 let first=null
 for(let visit=0;visit<2;visit++){
  const guards=prepareDizimoPreview(g)
  await g.prepareMotion()
  const slots=new Map(guards.map(a=>[a,slotFor(g,a)]))
  const manager=createDizimoPilot({game:g,pool:{get:a=>slots.get(a),acquire:a=>slots.get(a)}})
  g.dizimoPilot=manager
  try{
   for(let i=0;i<24;i++)g.tick(1/60,{})
   const actor=guards[0]
   if(first){
    assert.equal(first.actor.id,actor.id)
    assert.notEqual(first.actor,actor)
    assert.equal(first.seed,g.seed) // terrain may be cached, actor identity may not
    assert.notEqual(first.character,g.character)
    assert.equal(first.manager.stats.worlds,0)
    assert.equal(manager.owns(first.actor),false)
    assert.equal(manager.dynamic(first.actor),false)
    assert.equal(actor.hp,90)
    assert.ok(manager.receipts.every(r=>r.impacts===0&&r.returns===0&&r.joints===0))
   }else first={actor,seed:g.seed,character:g.character,manager}
   assert.ok(manager.acceptsImpact(actor))
   g.effects.apply('brasa-impact',actor,g.time,{amount:36},g.p,{direction:{x:3.5,z:4}})
   for(let i=0;i<120&&!manager.dynamic(actor);i++)g.tick(1/60,{})
   assert.equal(manager.stats.joints,14)
   assert.equal(manager.stats.worlds,1)
   assert.equal(actor.hp,54)
   g.save()
   assert.equal(saves.length,0) // pilot explicitly excludes persistent writes
   assert.equal(manager.dynamic(actor),true)
   g.load(1)
   assert.equal(manager.stats.worlds,0)
   assert.equal(manager.stats.segments,0)
   assert.equal(manager.stats.joints,0)
   assert.equal(manager.owns(actor),false)
   assert.equal(manager.receipts.length,0)
  }finally{manager.dispose();g.disposeMotion();for(const slot of slots.values())slot.dispose()}
 }
})
