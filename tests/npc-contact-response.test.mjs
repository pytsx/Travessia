import test from 'node:test'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import { MeshBasicMaterial,Vector3,Quaternion } from 'three'
import { actor,humans,data } from './body-rig.mjs'
import { humanoidBody,createArticulatedContacts,validateBodyDefinition,protectiveBody } from '@travessia/engine/articulated-body'
import { createBodyActions,bodyClips } from '@travessia/engine/body-actions'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { compileBodyRecipe } from '@travessia/engine/body-catalog'
import { recordCommand } from '../studio/npc-input.js'
import { takes } from '../tools/body-npc-takes.mjs'
import { previewHost } from '../studio/body-preview.js'
import { compileNpc,npcDocument,driveNpc,fitNpcProfile } from '../studio/body-npc.js'
await prepareCharacters()
const dt=1/60
function fixture(options,observe,commands,ground){
  const {rig,parent,clips}=actor(),s=data.man
  const mesh=humans.skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new MeshBasicMaterial())
  const document=npcDocument(fitNpcProfile(humanoidBody(rig),rig,s),options)
  if(commands)document.commands=commands
  const spec=compileNpc(document)
  const sim=previewHost(spec,ground)
  const motion=humans.groundActionMotion(rig,clips,{contextual:bodyClips,floor:sim.floor})
  const pose=createBodyActions(rig,clips,motion)
  const {apply,model}=driveNpc({rig,mesh,sim,person:parent,spec,resetMotion:motion.reset,
    sample(body,t,resolve,dt){
      const rows=pose(dt,body,spec.recipe,t,{resolve})
      observe?.(rig,body,rows,t)
    }})
  return {rig,mesh,model,sim,spec,document,advance:()=>sim.advance(dt,apply),close(){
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

test('loaded steps preserve the anatomical side, knee cone, and opposite arm swing',()=>{
  for(const [terrain,commands] of [
    ['flat',[{tick:1,move:1,turn:1},{tick:295,move:0,turn:0}]],
    ['flat',takes.find(t=>t.name==='switch').commands],
    ['steps',takes.find(t=>t.name==='turn').commands],
    ['slope',takes.find(t=>t.name==='grade').commands],
    ['flat',[{tick:10,move:1,turn:0},{tick:238,move:0,turn:0}]],
  ]){
    const f=fixture({action:'free',terrain},null,commands)
    const probe=createArticulatedContacts({rig:f.rig,mesh:f.mesh})
    const b=f.rig.bones
    const lead=id=>b[id+'_l'].getWorldPosition(new Vector3()).z-b[id+'_r'].getWorldPosition(new Vector3()).z
    let steps=0,opposed=0
    try{
      for(let i=0;i<524;i++){
        f.advance()
        const v=f.model.frame
        assert.ok(v.contacts.some(c=>c.planted))
        if(i>=commands[0].tick){
          for(const c of v.contacts){
            assert.ok(c.bend>=.0749&&c.bend<=2.5501)
            assert.ok(c.plane<=.2201)
          }
        }
        assert.ok(!probe.measure().contacts.some(c=>[c.a,c.b].every(id=>/^(thigh|calf)_/.test(id))),terrain+' '+i)
        if(commands[0].move===1&&!commands[0].turn&&terrain==='flat'&&i>=60&&i<215&&Math.abs(lead('foot'))>.2){
          steps++
          if(lead('foot')*lead('hand')<0)opposed++
        }
      }
      if(commands[0].move===1&&!commands[0].turn&&terrain==='flat')assert.ok(steps>100&&opposed/steps>.93)
      assert.equal(f.sim.physics.articulatedCount,0)
    }finally{f.close()}
  }
})

test('local shoulder yield leads the chest without renting a ragdoll, at rest or during a step',()=>{
  const hit={tick:22,move:0,turn:0,angle:0,force:8,site:'shoulder_r'}
  const take=[hit,{tick:49,move:1,turn:0,speed:.75},{...hit,tick:103,move:1,force:12,site:'shoulder_l',angle:-76}]
  const a=fixture({action:'free'},null,take),b=fixture({action:'free'},null,[{...hit,site:'pelvis'}])
  const shoulder=(f,side)=>f.rig.bones.spine_02.worldToLocal(f.rig.bones['upperarm_'+side].getWorldPosition(new Vector3()))
  try{
    const compile=commands=>compileNpc({...a.document,commands})
    assert.deepEqual(compile(JSON.parse(JSON.stringify(take))).commands,take)
    const pending=recordCommand([],22,0,0,{force:8,angle:0,site:'shoulder_r'},.75)
    assert.deepEqual(recordCommand(pending,22,0,0),pending)
    for(const speed of [1.55,1.6,3.6])assert.equal(compile([{...hit,move:1,speed}]).commands[0].speed,speed)
    for(const c of [{site:'foot'},{speed:3.61},{speed:.54},{speed:Infinity},{site:['chest']}]){
      assert.throws(()=>compile([{...hit,...c}]))
    }
    assert.throws(()=>compile([{tick:22,move:0,turn:0,site:'chest'}]))
    for(let i=0;i<130;i++){
      a.advance()
      b.advance()
      if(i===23){
        const right=shoulder(a,'r').distanceTo(shoulder(b,'r'))
        const left=shoulder(a,'l').distanceTo(shoulder(b,'l'))
        assert.ok(right>.001&&right>left*3)
        assert.equal(a.sim.body.z,b.sim.body.z)
      }
      if(i===22||i===103)assert.equal(a.model.state.event,'stride')
      assert.equal(a.sim.physics.articulatedCount,0)
    }
    assert.equal(a.model.state.impacts,2)
  }finally{a.close();b.close()}
})

test('two further hits in flight change the landing, once per edge, on one lease',()=>{
  const take=[{tick:40,move:0,turn:0,force:95,angle:0},
    {tick:68,move:0,turn:0,force:22,angle:64,site:'shoulder_r'},
    {tick:78,move:0,turn:0,force:18,angle:-54,site:'shoulder_l'}]
  function run(commands){
    const f=fixture({action:'free'},null,commands)
    try{
      const path=[]
      for(let i=0;i<=140;i++){
        f.advance()
        assert.equal(f.model.state.impacts,commands.filter(c=>c.tick<=i).length)
        if(i>=40){
          assert.equal(f.sim.physics.articulatedCount,15)
          assert.equal(f.sim.physics.articulatedJoints,14)
          assert.equal(f.model.state.owner,'rapier')
          path.push(f.rig.bones.Head.getWorldPosition(new Vector3()).toArray())
        }
      }
      return path
    }finally{f.close()}
  }
  const pair=run(take.slice(0,2)),all=run(take)
  assert.deepEqual(all,run(structuredClone(take)))
  assert.deepEqual(all.slice(0,38),pair.slice(0,38))
  assert.ok(new Vector3(...all.at(-1)).distanceTo(new Vector3(...pair.at(-1)))>.015)
})

test('oblique supine recovery redirects the transfer without a longer lease',()=>{
  const hits=[[-.65844452,-.75262927,172.75],[-.66487436,-.74695521,107.96875]]
  const commands=hits.map(([x,z,force],i)=>({tick:i?140:40,move:0,turn:0,force,angle:Math.atan2(x,z)*180/Math.PI}))
  for(const slopeDegrees of [0,2,3,4,5,10]){
    const f=fixture({action:'free',terrain:slopeDegrees?'slope':'flat'},null,commands,{slopeDegrees})
    try{
      let start,peak=0
      for(let i=0;i<1000&&!f.model.state.returns;i++){
        f.advance()
        const v=f.model.frame
        if(v.state==='rising'){
          start??=i
          peak=Math.max(peak,v.control.assistNm)
        }
      }
      assert.equal(f.model.state.returns,1,String(slopeDegrees))
      assert.equal(f.model.state.impacts,2)
      assert.ok(f.sim.ticks-start<=8*60+1&&peak<=235)
    }finally{f.close()}
  }
})

test('a hit in mid-stride reacquires both feet before extending on a bank or level ground',()=>{
  for(const terrain of ['flat','slope'])for(const angle of [180,150,-150]){
    const commands=[{tick:1,move:1,turn:0,speed:1.55},{tick:40,move:0,turn:0,force:110.56,angle}]
    const f=fixture({action:'free',terrain},null,commands,{slopeDegrees:19.615133305549055})
    try{
      let first,extended=false,previous
      for(let i=0;i<1000;i++){
        f.advance()
        const {state,frame}=f.model
        assert.equal(state.impacts,Number(i>=40))
        assert.equal(f.sim.physics.articulatedJoints,state.owner==='rapier'?14:0)
        if(frame.state==='rising'){
          first??=i
          assert.ok(frame.control.split)
          if(frame.control.stage==='extend'&&!extended){
            const loaded=previous.contacts.filter(c=>c.pad&&c.signed<=.002&&previous.reactions.some(r=>r.id===c.id&&r.ns>0))
            assert.equal(new Set(loaded.map(c=>c.id)).size,2)
            extended=true
          }
        }
        if(state.returns){
          assert.equal(state.owner,'kcc')
          assert.ok(extended&&i-first<=481)
          assert.equal(previous.state,'controlled')
          assert.ok(previous.margin>=-.02&&previous.tilt<.18)
          const witness=createArticulatedContacts({rig:f.rig,mesh:f.mesh})
          for(let j=0;j<60;j++){
            f.advance()
            const legs=witness.measure().contacts.filter(c=>[c.a,c.b].every(id=>/^(thigh|calf)_/.test(id)))
            assert.ok(legs.every(c=>c.depth<=.00001),terrain+' '+angle+' after handoff')
          }
          break
        }
        previous=frame
      }
      assert.equal(f.model.state.returns,1,terrain+' '+angle)
    }finally{f.close()}
  }
})

test('on stairs, press through loaded hands, transfer and descend with one KCC handoff',()=>{
  for(const [stop,angle,force] of [[0,0,100],[0,0,145],[52,180,100],[95,180,100],
    [132,180,100],[140,0,100],[92,0,100],[88,90,100]]){
    const commands=stop?[{tick:10,move:1,turn:0},{tick:stop,move:0,turn:0}]:[]
    commands.push({tick:stop+45,move:0,turn:0,force,angle})
    const f=fixture({action:'free',terrain:'steps'},null,commands)
    try{
      let first,returned,loaded=0,behind=0
      for(let i=0;i<1000;i++){
        f.advance()
        const {state,frame:v}=f.model
        if(v.state==='rising'){
          first??=i
          for(const r of v.reactions){
            if(!r.id.startsWith('hand_')||r.ns/dt<10)continue
            const hit=v.contacts.find(c=>c.id===r.id&&c.signed<=.002)
            if(!hit)continue
            loaded++
            if(hit.point.z<v.center.z&&v.control.face<0)behind++
          }
        }
        if(state.returns){
          returned??=i
          assert.equal(state.owner,'kcc')
          assert.equal(f.sim.physics.articulatedCount,0)
          if(i-returned>=30)break
        }
      }
      assert.equal(f.model.state.impacts,1)
      assert.equal(f.model.state.returns,1,'stop '+stop)
      assert.ok(returned-first<=481)
      if(angle===180)assert.ok(loaded>10&&behind>10,'rear palm pressure at '+stop)
    }finally{f.close()}
  }
})


test('a live learned lease stays full rate through distant impact, transfer and contact then returns to the KCC',()=>{
  const motorPolicy=JSON.parse(readFileSync('docs/articulated/neural/candidate.json'))
  const trial=distance=>{
    const f=fixture({action:'free',bilateralReplant:true,adaptiveReach:true,motorPolicy},null,
      [{tick:40,move:1,turn:0,force:48,angle:-45,site:'pelvis'}])
    const step=f.model.step
    let ticks=0,active=0,previous=null,hit=0,back
    const states=new Set(),trace=[]
    f.model.step=(intent,reference)=>{
      const t=ticks++
      const state=step({...intent,distance:distance(t)},reference)
      if(f.model.dynamic||intent.impact)assert.equal(state.lod,'near')
      states.add(state.lod)
      if(intent.impact)hit=state.impacts
      if(state.returns)back??=t
      return state
    }
    try{
      for(let i=0;i<600;i++){
        f.advance()
        if(!f.model.dynamic)continue
        const x=f.model.frame
        if(x.motor?.active)active++
        assert.ok(!x.motor?.fallback)
        if(previous)assert.ok(previous.distanceTo(x.center)<.18)
        previous=x.center.clone()
        trace.push([x.state,...x.center.toArray(),...x.velocity.toArray(),x.penetration,x.motor?.steps,x.contacts.length])
      }
      assert.equal(hit,1)
      assert.ok(back>40&&back<550)
      assert.ok(active>0)
      assert.equal(f.model.state.owner,'kcc')
      return {states,trace,active,back}
    }finally{f.close()}
  }
  const near=trial(()=>0)
  const mixed=trial(t=>t<12?55:t<24?15:t<40?0:t%2?15:55)
  assert.deepEqual([...mixed.states],['far','reduced','near'])
  assert.equal(mixed.back,near.back)
  assert.equal(mixed.active,near.active)
  assert.deepEqual(mixed.trace,near.trace)
})
