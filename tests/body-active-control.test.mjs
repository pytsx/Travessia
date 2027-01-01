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
