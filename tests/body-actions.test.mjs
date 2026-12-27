import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vector3 } from 'three'
import { actor, humans } from './body-rig.mjs'
import { bodyCatalog, compileBodyRecipe } from '@travessia/engine/body-catalog'
import { bodyClips, createBodyActions } from '@travessia/engine/body-actions'

const dt = 1/60, floor = () => 0
const idle = Object.freeze({x:0,y:0,z:0,yaw:0,grounded:true,moving:0})
const recipe = (...steps) => compileBodyRecipe({version:'1.0.0',steps})
const world = b => b.getWorldPosition(new Vector3())
const setup = model => {
  const {rig,parent,clips} = actor(model)
  const base = humans.groundActionMotion(rig,clips,{contextual:bodyClips,floor})
  const pose = createBodyActions(rig,clips,base)
  return {rig,parent,base,pose,b:rig.bones}
}
const match = (a,b,names) => {
  for(const id of names){
    assert.deepEqual(a[id].quaternion.toArray(),b[id].quaternion.toArray(),id)
    assert.ok(a[id].position.distanceTo(b[id].position)<1e-6,id)
  }
}
const handle = (x,y,z) => ({targetId:'box',authorized:true,position:new Vector3(x,y,z)})
const bend = (a,b,c) => world(b).sub(world(a)).angleTo(world(c).sub(world(b)))

test('native rigs: palm residual, planted feet, bounded flexion and frame continuity across one object', () => {
  let maxError=0, maxTurn=0, maxDrift=0, count=0
  for(const model of ['man','woman'])for(const side of ['r','l']){
    const {b,pose,parent} = setup(model)
    parent.position.set(3,0,-4)
    parent.rotation.y=.71
    const score=recipe(...['reach','pickup','carry','release'].map(action=>({action,side,target:'box'})))
    const wrist=b['hand_'+side], arm=b['upperarm_'+side], elbow=b['lowerarm_'+side]
    const last=new Quaternion(), foot=new Vector3()
    for(let i=0;i<score.duration*60;i++){
      const t=i*dt
      const p=parent.localToWorld(new Vector3((side==='l'?1:-1)*.22,1.17+.045*Math.sin(t*2),.34))
      const state=pose(dt,idle,score,t,{resolve:()=>handle(p.x,p.y,p.z)})[0]
      if (i>15 && t<score.duration-.25) {
        maxError=Math.max(maxError,state.palm.error)
        assert.ok(state.palm.aligned)
        assert.ok(bend(arm,elbow,wrist)<2.43)
        assert.ok(wrist.quaternion.angleTo(new Quaternion())<.96)
        count++
      }
      if(i===16) foot.copy(world(b.foot_l))
      if(i>16) maxDrift=Math.max(maxDrift,foot.distanceTo(world(b.foot_l)))
      if(i) maxTurn=Math.max(maxTurn,last.angleTo(arm.quaternion))
      last.copy(arm.quaternion)
    }
  }
  console.log({count,maxError,maxTurn,maxDrift})
  assert.ok(maxError<.006 && maxTurn<.35 && maxDrift<.025)
})
test('native base owns travel, flight, occupied arm and masked bones; a denied target is never substituted',()=>{
  const a=setup('woman'), b=setup('woman')
  const score=recipe({action:'carry',duration:5,target:'box'},{action:'wave',side:'l',at:0,duration:5})
  const lower=['pelvis','thigh_l','calf_l','foot_l','ball_l','thigh_r','calf_r','foot_r','ball_r']
  const left=Object.keys(a.b).filter(id=>id.endsWith('_l'))
  let aligned=0
  for(let i=0;i<300;i++){
    const grounded=i<200||i>240
    const body=Object.freeze({...idle,z:-i*.02,moving:1.2,y:grounded?0:.4,grounded})
    for(const s of [a,b])s.parent.position.set(0,body.y,body.z)
    b.base(dt,body,{walking:true,grounded,flying:!grounded})
    const target=handle(-.23,1.17,.33+body.z)
    if(i>=120&&i<170)target.authorized=false
    if(i>=170&&i<200)target.targetId='wrong'
    const [carry,wave]=a.pose(dt,body,score,i*dt,{resolve:()=>target,occupied:['l']})
    assert.equal(wave.fallback,'occupied')
    match(a.b,b.b,[...lower,...left])
    if(!grounded||i>=120&&i<200) {
      assert.equal(carry.fallback,grounded?'unavailable':'airborne')
      match(a.b,b.b,Object.keys(a.b))
    }
    if(carry.palm?.aligned)aligned++
  }
  assert.ok(aligned>100, 'aligned walking samples: '+aligned)
})
test('higher priority owns conflicting limbs; blend cancellation returns exactly to native motion',()=>{
  const a=setup('man'), b=setup('man')
  const score=recipe({action:'wave'},{action:'stumble',at:0})
  let previous
  for(let i=0;i<=20;i++){
    const fade=1-i/20
    const [reaction,wave]=a.pose(dt,idle,score,.33,{fade})
    b.base(dt,idle)
    const gap=a.b.upperarm_r.quaternion.angleTo(b.b.upperarm_r.quaternion)
    if(i===0)assert.ok(gap>.4)
    if(fade){
      assert.deepEqual(reaction.limbs,['l','r'])
      assert.equal(wave.fallback,'occupied')
    } else match(a.b,b.b,Object.keys(a.b))
    if(previous!=null)assert.ok(gap<previous+.005)
    previous=gap
  }
})
test('every action samples finite real poses; posture and distant targets respect support and host state',()=>{
  for(const model of ['man','woman']){
    const {pose,b,rig}=setup(model)
    for(const [action,def] of Object.entries(bodyCatalog.actions)){
      const score=recipe({action,...(def.target!=='none'?{target:'box'}:{})})
      const target=def.ik==='seat'?handle(0,.54,-.33):handle(-.22,1.17,.34)
      for(let i=0;i<60;i++){
        const row=pose(dt,idle,score,i*score.duration/60,{resolve:()=>target})[0]
        assert.equal(row.fallback,undefined,action)
        for(const bone of rig.list)assert.ok(Math.abs(bone.quaternion.length()-1)<.001 && bone.position.toArray().every(Number.isFinite))
      }
      if(action==='seated')assert.ok(world(b.pelvis).distanceTo(target.position)<.035)
      if(def.restrictions.stationary)assert.equal(pose(dt,{...idle,moving:2},score,.1)[0].fallback,'moving')
      if(def.target==='required'){
        for(const invalid of [null,{},handle(NaN,1,1),{...target,orientation:{x:0,y:0,z:0,w:0}}])
          assert.equal(pose(dt,idle,score,.1,{resolve:()=>invalid})[0].fallback,'unavailable')
        const denied=pose(dt,idle,score,.1,{resolve:()=>handle(0,1,10)})[0]
        assert.equal(denied.fallback,def.ik==='seat'?'misaligned-seat':'out-of-reach')
      }
    }
  }
})
test('a higher priority wave can retain seated lower body and an independently authored seat',()=>{
  const a=setup('man')
  const score=recipe({action:'seated',target:'chair'},{action:'wave',at:0})
  const support={targetId:'chair',position:new Vector3(0,.54,-.33),authorized:true}
  for(let i=0;i<60;i++){
    const [wave,seat]=a.pose(dt,idle,score,i/60,{resolve:()=>support})
    assert.deepEqual(wave.limbs,['r'])
    assert.deepEqual(seat.limbs,['l'])
  }
  assert.ok(world(a.b.pelvis).distanceTo(support.position)<.03)
})

test('observed scores leave external equipment, occupied arms and airborne presentation to the original sampler',()=>{
  for(const options of [{occupied:['l']},{occupied:['r']},{toolPose:()=>{}},{flying:true,grounded:false},{presentPose:()=>{}},{dead:true}]){
    const a=setup('man'),b=setup('man')
    const score={version:'1.0.0',steps:[{action:'point',side:'r'}]}
    a.pose(dt,idle,compileBodyRecipe(score),.58,options)
    b.pose(dt,idle,compileBodyRecipe({...score,style:'observed'}),.58,options)
    match(a.b,b.b,Object.keys(a.b))
  }
})
