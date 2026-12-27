import test from 'node:test'
import assert from 'node:assert/strict'
import { MeshBasicMaterial,Vector3,Quaternion } from 'three'
import { actor,humans,data } from './body-rig.mjs'
import { humanoidBody,validateBodyDefinition,protectiveBody } from '@travessia/engine/articulated-body'
import { createBodyActions,bodyClips } from '@travessia/engine/body-actions'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { compileBodyRecipe } from '@travessia/engine/body-catalog'
import { previewHost } from '../studio/body-preview.js'
import { compileNpc,npcDocument,driveNpc,fitNpcProfile } from '../studio/body-npc.js'
await prepareCharacters()
const dt=1/60
function fixture(options,observe){
  const {rig,parent,clips}=actor(),s=data.man
  const mesh=humans.skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new MeshBasicMaterial())
  const document=npcDocument(fitNpcProfile(humanoidBody(rig),rig,s),options)
  const spec=compileNpc(document)
  const sim=previewHost(spec)
  const motion=humans.groundActionMotion(rig,clips,{contextual:bodyClips,floor:sim.floor})
  const pose=createBodyActions(rig,clips,motion)
  const {apply,model}=driveNpc({rig,mesh,sim,person:parent,spec,resetMotion:motion.reset,
    sample(body,t,resolve,dt){
      const rows=pose(dt,body,spec.recipe,t,{resolve})
      observe?.(rig,body,rows,t)
    }})
  return {rig,model,sim,spec,document,advance:()=>sim.advance(dt,apply),close(){
    model.dispose()
    assert.equal(sim.physics.articulatedCount,0)
    assert.equal(sim.physics.articulatedJoints,0)
    sim.dispose()
    mesh.material.dispose()
    mesh.geometry.dispose()
    rig.skeleton.dispose()
  }}
}

test('NPC keeps the observed gesture, including finger timing, through the stance solve',()=>{
  for(const action of ['wave','point']){
    const {rig:other,clips}=actor()
    const parts=['index_01_r','middle_02_r','thumb_01_r']
    function witness(rig){
      const arm=rig.bones.clavicle_r,hand=rig.bones.hand_r
      const position=arm.worldToLocal(hand.getWorldPosition(new Vector3()))
      const palm=arm.getWorldQuaternion(new Quaternion()).invert().multiply(hand.getWorldQuaternion(new Quaternion())).normalize()
      return {position,palm,fingers:parts.map(name=>rig.bones[name].quaternion.clone().normalize())}
    }
    let source,frames=0,difference=0,correction=0,palmError=0,fingerError=0
    const f=fixture({action},(rig,body,rows,t)=>{
      // Ablation of the observed style only, with the same native motion,
      // time, load, rig and unclaimed lower body.
      plain(dt,body,legacy,t)
      if(!rows.some(r=>r.action===action&&!r.fallback)){source=null;return}
      frames++
      assert.ok(!rows.some(r=>r.action==='rest'))
      source=witness(rig)
      difference=Math.max(difference,source.palm.angleTo(witness(other).palm))
    })
    const base=humans.groundActionMotion(other,clips,{contextual:bodyClips,floor:f.sim.floor})
    const plain=createBodyActions(other,clips,base)
    const legacy=compileBodyRecipe({version:f.document.version,steps:f.document.steps.map(s=>s.action==='rest'?{...s,intensity:0}:s)})
    try{
      assert.equal(f.spec.recipe.style,'observed')
      for(let i=0;i<165;i++){
        f.advance()
        if(!source)continue
        assert.equal(f.model.state.owner,'kcc')
        assert.ok(f.model.frame.contacts.some(c=>c.planted))
        // Self-contact can swivel the elbow under a fixed endpoint.
        // Compare palm, aim and fingers in the moving shoulder frame.
        const after=witness(f.rig)
        correction=Math.max(correction,source.position.distanceTo(after.position))
        palmError=Math.max(palmError,source.palm.angleTo(after.palm))
        for(const [j,q] of source.fingers.entries())fingerError=Math.max(fingerError,q.angleTo(after.fingers[j]))
      }
      assert.ok(frames>=98&&difference>.12,action+' did not recruit the observed style '+difference)
      assert.ok(correction<.001&&palmError<.001&&fingerError<1e-5,action+' modified by stance '+correction)
    }finally{other.skeleton.dispose();f.close()}
  }
})

test('contact transfer requires the declared pairs, a valid center and a distinct trunk',()=>{
  const f=fixture({action:'stand'})
  try{
    for(const modify of [r=>{r.recovery.contactTransfer='yes'},r=>{delete r.protection},
      r=>{r.protection.contact.pop()},r=>{r.segments[0].ballCenter={bone:'missing',point:[0,0,0]}}]){
      const r=protectiveBody(f.spec.articulation)
      r.recovery.contactTransfer=true
      modify(r)
      assert.throws(()=>validateBodyDefinition(r,f.rig))
    }
  }finally{f.close()}
})

test('front loss yields through both arms before head contact, releases drive and rises from contacts',()=>{
  const f=fixture({action:'push',direction:'forward',strength:100})
  let previous,firstHead,firstPalm,firstYield,returns=0,peak=0,peakAssist=0,peakSpin=0
  const palms=new Set(),phases=new Set(),rest=[],joints=new Set()
  try{
    for(let i=0;i<500;i++){
      const previousRoot=f.rig.bones.pelvis.getWorldPosition(new Vector3())
      f.advance()
      const row=f.model.frame
      if(!row?.control){
        if(previous){
          returns++
          assert.ok(previous.state==='controlled')
          assert.ok(f.rig.bones.pelvis.getWorldPosition(new Vector3()).distanceTo(previousRoot)<1e-5)
        }
        previous=undefined
        continue
      }
      const {stage,load,assistNm}=row.control
      phases.add(stage)
      assert.equal(f.model.state.owner,'rapier')
      assert.ok(Math.abs(row.mass-69.1)<.001)
      assert.equal(f.sim.physics.articulatedCount,15)
      assert.equal(f.sim.physics.articulatedJoints,14)
      for(const c of row.contacts)if(c.signed<=.002){
        if(c.id==='neck_01')firstHead??=i
        if(c.id.startsWith('hand_')){firstPalm??=i;palms.add(c.id)}
      }
      for(const j of row.joints){
        assert.ok(Number.isFinite(j.stiffness)&&Number.isFinite(j.damping)&&j.effort<=161.501)
        if(stage==='protect'&&j.stiffness>0)joints.add(j.role)
        if(stage==='rest')rest.push(j.stiffness)
      }
      if(stage==='yield')firstYield??=i
      if(assistNm>0){
        assert.ok(load.some(x=>['palm','elbow','sole','knee'].includes(x)))
        assert.ok(previous.contacts.some(c=>c.signed<=.002))
      }
      peakAssist=Math.max(peakAssist,assistNm)
      peak=Math.max(peak,row.penetration)
      peakSpin=Math.max(peakSpin,row.spin)
      previous=row
    }
    assert.equal(palms.size,2)
    assert.ok(firstPalm<firstYield&&(firstHead==null||firstPalm+3<=firstHead))
    assert.ok(joints.has('shoulder')&&joints.has('elbow')&&joints.has('knee'))
    for(const key of ['protect','yield','settle','rest','brace','press','gather','transfer','extend','settle-up'])
      assert.ok(phases.has(key),key)
    assert.ok(rest.length&&Math.max(...rest)===0)
    assert.ok(peak<.020&&peakSpin<25&&peakAssist>0)
    assert.equal(f.model.state.impacts,1)
    assert.equal(f.model.state.returns,1)
    assert.equal(returns,1)
  }finally{f.close()}
})

test('no permission to get up leaves a supported body at rest without lift or drive',()=>{
  const f=fixture({action:'push',direction:'forward',strength:100,recover:false})
  try{
    for(let i=0;i<280;i++)f.advance()
    assert.equal(f.model.frame.state,'resting')
    assert.equal(f.model.frame.control.assistNm,0)
    assert.equal(f.model.state.returns,0)
    assert.ok(f.model.frame.joints.every(j=>j.stiffness===0))
  }finally{f.close()}
})
