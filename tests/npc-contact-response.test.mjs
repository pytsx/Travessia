import test from 'node:test'
import assert from 'node:assert/strict'
import { MeshBasicMaterial,Vector3,Quaternion } from 'three'
import { actor,humans,data } from './body-rig.mjs'
import { humanoidBody,validateBodyDefinition,protectiveBody } from '@travessia/engine/articulated-body'
import { createBodyActions,bodyClips } from '@travessia/engine/body-actions'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { compileBodyRecipe } from '@travessia/engine/body-catalog'
import { recordCommand } from '../studio/npc-input.js'
import { takes } from '../tools/body-npc-takes.mjs'
import { previewHost } from '../studio/body-preview.js'
import { compileNpc,npcDocument,driveNpc,fitNpcProfile } from '../studio/body-npc.js'
await prepareCharacters()
const dt=1/60
function fixture(options,observe,commands){
  const {rig,parent,clips}=actor(),s=data.man
  const mesh=humans.skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new MeshBasicMaterial())
  const document=npcDocument(fitNpcProfile(humanoidBody(rig),rig,s),options)
  if(commands)document.commands=commands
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

test('portable steering stores edge values, coalesces held keys and cuts only the unplayed suffix',()=>{
  const f=fixture({action:'free'})
  try{
    const push={force:34.5,angle:-73}
    let commands=recordCommand([],1,1,0)
    commands=recordCommand(commands,7,1,1,push)
    assert.throws(()=>recordCommand(commands,7,1,1,push))
    commands=recordCommand(commands,7,0,0)
    assert.deepEqual(commands[1],{tick:7,move:0,turn:0,...push})
    const branch=recordCommand(commands,4,-1,0)
    assert.deepEqual(branch,[commands[0],{tick:4,move:-1,turn:0}])
    const load=commands=>compileNpc({...f.document,commands})
    assert.deepEqual(load(commands).commands,commands)
    for(const row of [{tick:0},{tick:1800},{move:.1},{force:1},{angle:0},{force:181,angle:0},
      {force:20,angle:181},{force:10,angle:NaN},{turn:2},{unknown:true}]){
      assert.throws(()=>load([{tick:1,move:0,turn:0,...row}]))
    }
    assert.throws(()=>load(commands.slice().reverse()))
    assert.throws(()=>load([...commands,commands[1]]))
    assert.throws(()=>load(Array.from({length:193},(_,i)=>({tick:i+1,move:0,turn:0}))))
    assert.throws(()=>load(null))
    assert.throws(()=>compileNpc({...npcDocument(f.document.articulation),commands}))
  }finally{f.close()}
})

test('free control climbs two real treads, turns on planted feet, descends and replays identically',()=>{
  const take=takes.find(x=>x.name==='turn')
  function run(commands){
    const f=fixture({action:'free',terrain:take.terrain},null,commands)
    try{
      const path=[]
      for(let i=0;i<take.ticks;i++){
        f.advance()
        const {x,z,support,yaw}=f.sim.body
        if(i%16===0)path.push([x,z,support,yaw])
        assert.ok(f.model.frame.contacts.some(c=>c.planted))
        assert.equal(f.sim.physics.articulatedCount,0)
        assert.equal(f.model.state.owner,'kcc')
      }
      assert.ok(path.some(p=>p[2]>.19)&&path.at(-1)[2]<.01)
      assert.ok(Math.abs(path.at(-1)[3])<.025&&path.at(-1)[1]<0)
      return path
    }finally{f.close()}
  }
  assert.deepEqual(run(take.commands),run(JSON.parse(JSON.stringify(take.commands))))
})

test('a second impact spends one edge on the same lease and a split stance returns continuously',()=>{
  const take=takes.find(x=>x.name==='interrupted')
  const f=fixture({action:'free',terrain:take.terrain},null,take.commands)
  try{
    let previous,seen=false
    for(let i=0;i<take.ticks;i++){
      f.advance()
      const p=f.rig.bones.pelvis.getWorldPosition(new Vector3())
      if(f.model.frame.mode==='handoff'){
        assert.ok(p.distanceTo(previous)<(seen?.024:.00001))
        seen=true
      }
      assert.equal(f.sim.physics.articulatedCount,f.model.dynamic?15:0)
      assert.equal(f.sim.physics.articulatedJoints,f.model.dynamic?14:0)
      assert.equal(f.model.state.impacts,i<98?0:i<170?1:2)
      if(i===170)assert.ok(Math.abs(f.model.state.acceptedNs-22)<1e-9)
      previous=p
    }
    assert.ok(seen)
    assert.equal(f.model.state.returns,1)
    assert.equal(f.model.state.owner,'kcc')
  }finally{f.close()}
})

test('a small cross impulse during a stride changes velocity without creating a second owner',()=>{
  const take=takes.find(x=>x.name==='series')
  const f=fixture({action:'free'},null,take.commands)
  try{
    for(let i=0;i<=69;i++)f.advance()
    assert.equal(f.model.state.event,'stride')
    assert.equal(f.model.state.impacts,1)
    assert.ok(f.model.state.velocity.x>.03)
    assert.equal(f.sim.physics.articulatedCount,0)
  }finally{f.close()}
})

test('supine transfer waits for capture over the loaded heels, without changing the recovery budget',()=>{
  for(const terrain of ['flat','slope'])for(const angle of [0,180])for(const forces of [[100,35],[172.75,107.96875]]){
    const commands=forces.map((force,i)=>({tick:i?140:40,angle,force,move:0,turn:0}))
    const f=fixture({action:'free',terrain},null,commands)
    try{
      let last,entry,stable=0,transfer,peak=0
      for(let i=0;i<1000;i++){
        f.advance()
        const v=f.model.frame,stage=v.control?.stage
        assert.equal(f.model.state.impacts,Number(i>=40)+Number(i>=140))
        assert.equal(f.sim.physics.articulatedCount,f.model.dynamic?15:0)
        if(v.state==='rising'){
          entry??=i
          if(stage==='extend')peak=Math.max(peak,v.control.assistNm)
          if(stage==='extend'&&!transfer){
            transfer=i
            assert.equal(new Set(last.contacts.filter(c=>c.pad&&c.signed<=.002).map(c=>c.id)).size,2)
            if(angle===180){
              const t=Math.sqrt(Math.max(0,last.center.y-last.base.pressure.y)/9.81)
              assert.ok(last.base.pressure.z-last.center.z-last.velocity.z*t<=f.spec.articulation.supports[0].halfLength)
            }
          }
        }
        if(v.state==='controlled'){
          assert.ok(v.tilt<.18&&v.margin>=-.02&&v.velocity.length()<.16&&v.spin<2.5)
          stable++
        }
        if(f.model.state.returns)break
        last=v
      }
      assert.equal(f.spec.articulation.recovery.seconds,8)
      assert.ok(transfer>entry&&f.sim.ticks-entry<=8*60+1)
      assert.ok(peak>0&&peak<235)
      assert.equal(stable,1)
      assert.equal(f.model.state.returns,1)
      assert.equal(f.model.state.owner,'kcc')
    }finally{f.close()}
  }
})

test('stalled seated transfer can gather the heels again within the original lease',()=>{
  for(const forces of [[100,35],[172.75,107.96875]]){
    const commands=forces.map((force,i)=>({tick:i?11:1,angle:180,force,move:0,turn:0}))
    const f=fixture({action:'free'},null,commands)
    try{
      let folded=false,start
      for(let i=0;i<680&&!f.model.state.returns;i++){
        f.advance()
        const v=f.model.frame
        if(v.state==='rising')start??=i
        if(v.control?.tuck>0&&v.control.stage==='transfer')folded=true
      }
      assert.ok(folded&&f.sim.ticks-start<=8*60+1)
      assert.equal(f.model.state.returns,1)
      assert.equal(f.model.state.impacts,2)
    }finally{f.close()}
  }
})
