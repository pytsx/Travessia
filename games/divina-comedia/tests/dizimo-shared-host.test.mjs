import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {dizimoPreviewData,prepareDizimoPreview} from '../src/dizimo-preview.js'
import {createGuardHost} from '../src/guard-body.js'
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
  // Same array and same object, then an actual removal with both bodies
  // live. No refresh may replace the existing leases or step the world.
  const scenery={x:guards[0].x+2,z:guards[0].z,r:.15,stepHeight:.23}
  g.obstacles.push(scenery)
  const tick=manager.stats.worldSteps
  manager.before()
  assert.equal(manager.stats.solids,start.solids+1)
  scenery.r=.25;scenery.x+=.25
  manager.before()
  assert.equal(manager.stats.edits,3)
  assert.equal(manager.stats.solids,start.solids+1)
  g.obstacles.pop()
  manager.before()
  assert.equal(manager.stats.edits,4)
  assert.equal(manager.stats.solids,start.solids)
  assert.equal(manager.stats.worldSteps,tick)
  assert.equal(manager.stats.worldBuilds,1)
  assert.equal(manager.stats.joints,28)
  // Force an uncovered neighbourhood. Resume only on full coverage.
  const old=g.obstacles
  g.obstacles=Array.from({length:121},(_,i)=>({...scenery,x:scenery.x+i*.01}))
  g.tick(1/60,{})
  assert.equal(manager.stats.paused,true)
  assert.equal(manager.stats.worldSteps,tick)
  assert.ok(manager.receipts.every(row=>row.owner==='rapier'&&!row.returns))
  g.obstacles=old
  g.tick(1/60,{})
  assert.equal(manager.stats.paused,false)
  assert.equal(manager.stats.worldSteps,tick+1)
  assert.equal(manager.stats.joints,28)
  // Terminal removal of one actual entity never disposes the other lease.
  const removed=guards[0];g.mobs=g.mobs.filter(a=>a!==removed)
  manager.before();assert.equal(manager.stats.worlds,1);assert.equal(manager.stats.joints,14)
  assert.equal(manager.releaseReceipt.id,removed.id)
  assert.equal(manager.releaseReceipt.jointsBefore,14);assert.equal(manager.releaseReceipt.jointsAfter,0)
  assert(manager.dynamic(guards[1]))
 }finally{manager.dispose();g.disposeMotion();for(const slot of slots.values())slot.dispose()}
 assert.equal(manager.stats.worlds,0);assert.equal(manager.stats.joints,0)
})

test('campaign wind-up is interruptible once, repeated hits and chapter exit keep one owner',async()=>{
 const g=new Game({...fresh('Campanha',false),chapter:1,seeds:{1:234891}},()=>{},{guardProtection:true})
 await g.prepareMotion()
 g.mode='play'
 const guard=()=>g.mobs.find(m=>m.kind==='guarda'&&!m.boss)
 for(let i=0;i<600&&!guard();i++)g.tick(1/60,{})
 const a=guard()
 assert.ok(a)
 Object.assign(g.p,{x:a.x+5.65,z:a.z})
 const slot=slotFor(g,a)
 const get=m=>m===a?slot:null
 const host=createGuardHost({game:g,pool:{get,acquire:get}})
 g.dizimoPilot=host
 try{
  assert.equal(g.dizimoBodyEnabled,false)
  for(let i=0;i<24;i++)g.tick(1/60,{})
  const hit=()=>g.effects.apply('brasa-impact',a,g.time,{amount:36},g.p,{direction:{x:5.65,z:0}})
  Object.assign(a,{wind:.6,special:true,firing:true})
  g.tick(1/60,{})
  assert.ok(a.wind>0&&a.special&&a.firing)
  assert.equal(host.receipt.owner,'kcc')
  hit()
  const push=a.push
  assert.ok(push?.impact)
  // A refusal may neither consume a pending impulse nor cancel an attack.
  for(const [key,value] of [['swing',.2],['pulling',.1],['hp',0]]){
    const old=a[key]
    a[key]=value
    assert.equal(host.takePush(a),false)
    assert.ok(a.push===push&&a.wind>0&&a.special)
    a[key]=old
  }
  for(let i=0;i<60&&!host.dynamic(a);i++)g.tick(1/60,{})
  assert.ok(host.dynamic(a))
  assert.ok(a.wind===0&&!a.special&&!a.firing&&!a.push)
  const first=host.receipt
  assert.equal(first.impacts,1)
  for(let i=0;i<30;i++)g.tick(1/60,{})
  hit()
  for(let i=0;i<10;i++)g.tick(1/60,{})
  const next=host.receipt
  assert.equal(next.impacts,2)
  assert.equal(next.hosts,first.hosts)
  assert.equal(next.owner,'rapier')
  assert.equal(next.joints,14)
  assert.equal(host.stats.worldBuilds,1)
  assert.equal(a.hp,18)
  g.connection={active:true}
  host.before()
  assert.equal(host.stats.joints,0)
  assert.equal(host.stats.worlds,0)
  assert.ok(!host.owns(a)&&!host.acceptsImpact(a))
  g.connection=null
 }finally{host.dispose();g.disposeMotion();slot.dispose()}
})

test('loaded recovery shares one Rapier step across two guards until release',async()=>{
 const g=new Game(dizimoPreviewData('base'),()=>{},{dizimoPreview:true,guardProtection:true})
 const guards=prepareDizimoPreview(g)
 await g.prepareMotion()
 const slots=new Map(guards.map(a=>[a,slotFor(g,a)]))
 const host=g.dizimoPilot=createGuardHost({game:g,pool:{get:a=>slots.get(a),acquire:a=>slots.get(a)}})
 let peak=0,overlap=0
 const seen=new Set(),terminal=new Set()
 try{
  for(let i=0;i<24;i++)g.tick(1/60,{})
  for(const a of guards){
   assert.ok(host.acceptsImpact(a))
   g.effects.apply('brasa-impact',a,g.time,{amount:36},g.p,{direction:{x:3.5,z:4}})
  }
  for(let i=0;i<1020;i++){
   const before=host.stats.worldSteps
   g.tick(1/60,{})
   const {worldSteps,worlds,segments,joints}=host.stats,rows=host.receipts
   assert.ok(worlds<=1&&worldSteps-before<=1)
   assert.equal(rows.reduce((n,r)=>n+r.joints,0),joints)
   assert.equal(segments*14,joints*15)
   peak=Math.max(peak,joints)
   if(joints===28&&rows.some(r=>r.phase==='rising'))overlap++
   for(const r of rows){
    assert.ok(r.impacts<=1&&r.returns<=1)
    if(r.joints){assert.equal(r.owner,'rapier');seen.add(r.id)}
    if(r.returns)assert.ok(!terminal.has(r.id)&&!r.joints)
    if(guards.find(a=>a.id===r.id)?.hp<=0&&!r.returns)terminal.add(r.id)
   }
  }
  assert.equal(peak,28)
  assert.equal(seen.size,2)
  assert.ok(overlap>0)
  console.log('Shared recovery',JSON.stringify({peak,overlap,owners:host.receipts.map(r=>[r.id,r.owner,r.returns,r.peakRecoveryPenetration])}))
 }finally{host.dispose();g.disposeMotion();for(const slot of slots.values())slot.dispose()}
 assert.equal(host.stats.worlds+host.stats.joints+host.stats.segments,0)
})
