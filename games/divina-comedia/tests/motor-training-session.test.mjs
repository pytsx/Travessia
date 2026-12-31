import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {motorTrainingDomain} from '@travessia/engine/articulated-research-v1'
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
test('explicitly imported motor session reaches actual game native host; normal saves and default controller remain independent',async()=>{
 const policy=JSON.parse(readFileSync('docs/articulated/neural/candidate.json'))
 const session=motorTrainingDomain.readPreview(JSON.parse(JSON.stringify(motorTrainingDomain.preview(policy))))
 const baseData=dizimoPreviewData('base')
 const ordinary=new Game(structuredClone(baseData))
 assert.equal(ordinary.dizimoBodyEnabled,false)
 assert.equal(ordinary.motorSession,undefined)
 ordinary.disposeMotion()
 assert.throws(()=>new Game(structuredClone(baseData),()=>{},{motorSession:session}))
 let saves=0
 const g=new Game(structuredClone(baseData),type=>{if(type==='save')saves++},{dizimoPreview:true,dizimoBodyEnabled:true,motorSession:session})
 const guards=prepareDizimoPreview(g)
 await g.prepareMotion()
 const slots=new Map(guards.map(a=>[a,slotFor(g,a)]))
 const manager=createDizimoPilot({game:g,pool:{get:a=>slots.get(a),acquire:a=>slots.get(a)}})
 g.dizimoPilot=manager
 let active=0,observed=0,fallback=0
 try{
  for(let i=0;i<24;i++)g.tick(1/60,{})
  for(const a of guards){
   assert(manager.acceptsImpact(a))
   g.effects.apply('brasa-impact',a,g.time,{amount:36},g.p,{direction:{x:3.5,z:4}})
  }
  for(let i=0;i<900;i++){
   g.tick(1/60,{})
   for(const r of manager.receipts){
    assert.equal(r.policy,session.fingerprint)
    if(r.motor){observed++;active+=Number(!!r.motor.active);fallback+=Number(!!r.motor.fallback)}
   }
  }
  g.save()
  assert.equal(saves,0)
  assert.equal(g.data.motorSession,undefined)
  assert.equal(g.data.motorPolicy,undefined)
  console.log('Motor policy in actual Aqueronte host',JSON.stringify({policy:session.fingerprint,generation:policy.generation,active,observed,fallback}))
  assert.ok(observed>0)
  assert.ok(active>0)
  assert.equal(fallback,0)
 }finally{manager.dispose();g.disposeMotion();for(const slot of slots.values())slot.dispose()}
})

test('R4 policy runs both bounded heads in the actual game host, without changing default saves',async()=>{
 const policy=JSON.parse(readFileSync('docs/articulated/neural/responsive.json'))
 const session=motorTrainingDomain.readPreview(JSON.parse(JSON.stringify(motorTrainingDomain.preview(policy))))
 const baseData=dizimoPreviewData('base')
 let saves=0
 const g=new Game(structuredClone(baseData),type=>{if(type==='save')saves++},{dizimoPreview:true,dizimoBodyEnabled:true,motorSession:session})
 const guards=prepareDizimoPreview(g);await g.prepareMotion()
 const slots=new Map(guards.map(a=>[a,slotFor(g,a)]))
 const manager=createDizimoPilot({game:g,pool:{get:a=>slots.get(a),acquire:a=>slots.get(a)}})
 g.dizimoPilot=manager
 let active=0,tempo=0,fallback=0,maxTempo=0
 try{
  for(let i=0;i<42;i++)g.tick(1/60,{})
  for(const a of guards){
   assert(manager.acceptsImpact(a))
   g.effects.apply('brasa-impact',a,g.time,{amount:36},g.p,{direction:{x:3.5,z:4}})
  }
  for(let i=0;i<900;i++){
   g.tick(1/60,{})
   for(const r of manager.receipts){
    assert.equal(r.policy,session.fingerprint)
    active+=Number(!!r.motor?.active);fallback+=Number(!!r.motor?.fallback)
    if(r.cadence){tempo++;maxTempo=Math.max(maxTempo,Math.abs(r.cadence.delta));assert.ok(r.cadence.target>=.92&&r.cadence.target<=1.08)}
   }
  }
  g.save();assert.equal(saves,0);assert.equal(g.data.motorPolicy,undefined);assert.equal(g.data.motorSession,undefined)
  console.log('R4 actual Aqueronte host',JSON.stringify({policy:session.fingerprint,generation:policy.generation,active,tempo,maxTempo,fallback}))
  assert.ok(active>0);assert.ok(tempo>0);assert.ok(maxTempo>0);assert.equal(fallback,0)
 }finally{manager.dispose();g.disposeMotion();for(const slot of slots.values())slot.dispose()}
})
