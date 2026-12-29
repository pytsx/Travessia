import {test} from 'node:test'
import assert from 'node:assert/strict'
import {MeshBasicMaterial,Quaternion} from 'three'
import {motorStudy} from '../tools/actuation/cooperation.mjs'
import {actor,humans,data} from './body-rig.mjs'
import {prepareCharacters} from '@travessia/engine/character-controller'
import {humanoidBody} from '@travessia/engine/articulated-body'
import {createBodyActions,bodyClips} from '@travessia/engine/body-actions'
import {npcDocument,compileNpc,driveNpc,fitNpcProfile} from '../studio/body-npc.js'
import {previewHost} from '../studio/body-preview.js'

await prepareCharacters()

test('lateral protection is explicit, serializable and strictly boolean',()=>{
  const {rig}=actor()
  try{
    const doc=npcDocument(fitNpcProfile(humanoidBody(rig),rig,data.man),{action:'free'})
    assert.ok(!Object.hasOwn(compileNpc(doc).npc,'adaptiveReach'))
    for(const value of [true,false]){
      doc.npc.adaptiveReach=value
      assert.equal(compileNpc(JSON.parse(JSON.stringify(doc))).npc.adaptiveReach,value)
    }
    doc.npc.adaptiveReach='false'
    assert.throws(()=>compileNpc(doc),/NPC/)
  }finally{rig.skeleton.dispose()}
})

test('a motor can receive only one command per drive, including observation',()=>{
  const study=motorStudy()({},[],new Quaternion(),1/60,9.81,null,{})
  let count=0
  const motor={min:-1,max:1,configureMotor(){count++}}
  const issue=()=>study.issue({},motor,0,{stiffness:10,damping:1},.8,0,1,1,10)
  study.prepare()
  issue()
  assert.throws(issue,/Two commands/)
  study.prepare()
  issue()
  assert.equal(count,2)
})

function trial(angle,enabled){
  const {rig,parent,clips}=actor(),s=data.man
  const mesh=humans.skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new MeshBasicMaterial())
  const doc=npcDocument(fitNpcProfile(humanoidBody(rig),rig,s),{action:'free',terrain:'flat',recover:true})
  if(enabled)doc.npc.adaptiveReach=true
  doc.commands=[{tick:40,move:0,turn:0,force:48,angle}]
  const spec=compileNpc(doc),sim=previewHost(spec)
  const motion=humans.groundActionMotion(rig,clips,{contextual:bodyClips,floor:sim.floor})
  const pose=createBodyActions(rig,clips,motion)
  const {apply,model}=driveNpc({rig,mesh,sim,person:parent,spec,resetMotion:motion.reset,
    sample(b,t,resolve,dt){pose(dt,b,spec.recipe,t,{resolve})}})
  const plans=new Set()
  let peak=0,back
  try{
    for(let tick=0;tick<550;tick++){
      sim.advance(1/60,apply)
      const f=model.frame
      assert.equal(sim.physics.articulatedJoints,model.dynamic?14:0)
      if(f?.armPlan)plans.add(f.armPlan)
      if(model.dynamic)peak=Math.max(peak,f.gap)
      if(model.state.returns)back??=tick
    }
    assert.equal(model.state.impacts,1)
    assert.equal(model.state.returns,1)
    assert.equal(model.state.owner,'kcc')
    return {plans,peak,back}
  }finally{
    model.dispose()
    assert.equal(sim.physics.articulatedJoints,0)
    sim.dispose()
    mesh.geometry.dispose()
    mesh.material.dispose()
    rig.skeleton.dispose()
  }
}

test('one Rapier lease, reduced anchor error on the oblique and return on the opposite side',()=>{
  const baseline=trial(-45,false),pilot=trial(-45,true)
  assert.equal(baseline.plans.size,0)
  assert.ok(pilot.plans.has('roll')||pilot.plans.has('catch'))
  assert.ok(pilot.peak<.0005&&pilot.peak<baseline.peak)
  assert.ok(trial(45,true).back<550)
})
