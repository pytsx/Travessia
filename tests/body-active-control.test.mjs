import test from 'node:test'
import assert from 'node:assert/strict'
import {episode} from '../tools/physical/episode.mjs'

function trial(force,activeControl,ticks){
  const e=episode({commands:[{tick:40,move:0,turn:0,force,angle:0}]},activeControl)
  const {model,sim}=e
  const result={fall:false,assisted:false,returnTick:null,peak:0,step:false,grip:false}
  try{
    for(let tick=0;tick<ticks;tick++){
      sim.advance(1/60,e.apply)
      const f=model.frame
      assert.equal(sim.physics.articulatedJoints,model.dynamic?14:0)
      if(model.state.returns&&result.returnTick===null)result.returnTick=tick
      if(!model.dynamic)continue
      if(activeControl){
        assert.equal(f.control.assistNm,0)
        assert.equal(f.margin!==null,[...f.loaded.values()].some(p=>p.pad))
        assert.ok(f.joints.every(j=>Number.isFinite(j.effort)&&j.effort<=190.00001))
        if(f.control.active.step)result.step=true
        if(f.control.active.grip>0)result.grip=true
      }else assert.equal(f.control.active,undefined)
      result.peak=Math.max(result.peak,f.penetration)
      result.fall||=f.state==='falling'
      result.assisted||=f.control.assistNm>0
    }
    assert.equal(model.state.impacts,1)
    return result
  }finally{e.dispose()}
}

test('Loaded ankle response arrests a perturbation before the reference falls',()=>{
  const a=trial(24,false,160),b=trial(24,true,160)
  assert.ok(a.fall)
  assert.ok(b.grip&&!b.fall&&!b.assisted&&b.peak<=.004)
  assert.ok(b.returnTick>40&&b.returnTick<160)
})
test('A larger perturbation recruits a reachable step before losing balance',()=>{
  assert.ok(trial(60,true,100).step)
})

test('Backwards fall recruits the hands and protects the neck without root assistance',()=>{
  const e=episode({commands:[{tick:40,move:0,turn:0,force:100,angle:180}]},true)
  let reached=false,loaded=false,fall=false
  try{
    for(let tick=0;tick<160;tick++){
      e.sim.advance(1/60,e.apply)
      const f=e.model.frame
      if(!e.model.dynamic)continue
      fall||=f.state==='falling'
      reached||=f.control.active.fall.reach.some(s=>s>0)
      loaded||=f.reactions.some(p=>/^(hand|lowerarm)/.test(p.id)&&p.ns>0)
      assert.ok(!f.loaded.has('neck_01'))
      assert.equal(f.control.assistNm,0)
      assert.ok(f.joints.every(j=>j.effort<=190.00001))
    }
    assert.ok(reached&&loaded&&fall)
  }finally{e.dispose()}
})

test('A loaded stride adopts the same world pose, then resumes held intent',()=>{
  const e=episode({commands:[{tick:1,move:1,turn:0,speed:1.55},
    {tick:40,move:1,turn:0,speed:1.55,force:110.56,angle:180}]},true)
  const bone=e.rig.bones.pelvis
  const pos=()=>bone.getWorldPosition(bone.position.clone())
  const rot=()=>bone.getWorldQuaternion(bone.quaternion.clone())
  let at,q,f,returned,walking=0
  try{
    for(let i=0;i<320;i++){
      e.sim.advance(1/60,e.apply)
      const model=e.model
      if(model.dynamic){
        assert.equal(e.sim.physics.articulatedJoints,14)
        assert.equal(model.frame.control.assistNm,0)
        at=pos();q=rot();f=model.frame
      }else if(!returned&&model.state.returns){
        assert.equal(f.state,'controlled')
        assert.equal(f.loaded.size,2)
        assert.ok([...f.loaded.values()].every(c=>c.pad&&c.ns>0))
        assert.ok(f.margin>=-.012&&f.penetration<=.004)
        assert.ok(at.distanceTo(pos())<1e-5&&q.angleTo(rot())<1e-5)
        assert.equal(model.state.velocity.x,f.velocity.x)
        assert.equal(model.state.velocity.z,f.velocity.z)
        assert.equal(e.sim.physics.articulatedJoints,0)
        returned=true
      }else if(returned&&e.sim.body.moving>.1)walking++
    }
    assert.ok(returned&&walking>=120)
  }finally{e.dispose()}
})

test('A stalled lift changes support and cannot reclaim the KCC on the ground',()=>{
  const e=episode({commands:[{tick:40,move:0,turn:0,force:100,angle:180}]},true)
  let replans=0,left=false,right=false,pressure=false
  try{
    for(let tick=0;tick<790;tick++){
      e.sim.advance(1/60,e.apply)
      const f=e.model.frame
      if(!e.model.dynamic)continue
      assert.equal(f.control.assistNm,0)
      assert.equal(e.model.state.returns,0)
      if(f.state!=='rising')continue
      const a=f.control.active
      replans=Math.max(replans,a.replans??0)
      left||=a.shift>.15
      right||=a.shift<-.15
      pressure||=f.reactions.some(p=>p.ns>0&&/^hand/.test(p.id))
    }
    assert.ok(pressure&&replans>=2&&left&&right)
    assert.equal(e.model.state.recovery,'blocked')
    assert.equal(e.model.state.owner,'rapier')
  }finally{e.dispose()}
})
