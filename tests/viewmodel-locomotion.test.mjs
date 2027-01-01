import test from 'node:test'
import assert from 'node:assert/strict'
import { viewmodelLocomotion } from '../engine/src/viewmodel-locomotion.js'

import { Gait } from '../engine/src/locomotion.js'
import { createArmCarry } from '../engine/src/arm-carry.js'
import { characterWorld } from '@travessia/engine/character-controller'

test('Viewmodel responds to measured travel, acceleration and camera turn, not elapsed time',()=>{
  const motion=viewmodelLocomotion(), body={x:0,z:0,yaw:0}, dt=1/60
  const step=(phase,pitch=0)=>({...motion.update(dt,body,{phase},pitch)})
  step(0)
  // A stationary actor receives no gait swing, even with a changing phase.
  for(let i=0;i<120;i++){
    const f=step(i/60)
    assert.equal(f.move,0)
    assert.equal(Math.abs(f.stride),0)
    assert.equal(Math.abs(f.pitch),0)
  }
  const forward=[]
  for(let i=0;i<60;i++){
    body.z-=4.75*dt
    forward.push(step(i*4.75*dt/3.45))
  }
  assert.ok(forward[6].pitch>.015)
  assert.ok(forward.at(-1).speed>4.7 && forward.at(-1).sprint===0)
  assert.ok(forward.some(f=>f.stride>.5)&&forward.some(f=>f.stride<-.5))
  body.yaw=.3
  const turn=step(0,.12)
  assert.ok(turn.yaw>.02 && Math.abs(turn.pitch)<.15)
  for(let i=0;i<90;i++)step(0,.12)
  const stopped=step(0,.12)
  assert.ok(stopped.speed<1e-5 && Math.abs(stopped.pitch)<1e-5 && Math.abs(stopped.yaw)<1e-5)
  body.x+=100
  assert.deepEqual(step(0,.12),{speed:0,move:0,sprint:0,pitch:0,yaw:0,stride:0,stepWeight:1})
})
test('Response is repeatable across states and time steps; invalid/teleport samples reset',()=>{
  function simulate(hz) {
    const m=viewmodelLocomotion(), b={x:0,z:0,yaw:Math.PI-.001}, dt=1/hz
    m.update(dt,b,{phase:0},0)
    let result
    for(let i=0;i<hz;i++){
      b.z+=7*dt
      if(i===Math.floor(hz/2))b.yaw=-Math.PI+.001
      result={...m.update(dt,b,{phase:i/hz},0)}
    }
    const bad=m.update(dt,{x:Infinity,z:0,yaw:0},{phase:1},0)
    assert.equal(bad.speed,0)
    return result
  }
  assert.deepEqual(simulate(60),simulate(60))
  for(const hz of [30,60,120]) {
    const f=simulate(hz)
    assert.ok(f.speed>6.9&&f.sprint===1&&Math.abs(f.pitch)<.02&&Math.abs(f.yaw)<.02)
  }
})

test('KCC flight sheds frozen stride without braking, restarting the clock or displacing the actor',()=>{
  const roles={l:{occupancy:'free'},r:{occupancy:'ready'}}
  const receipts=[]
  for(const hz of [30,60,120]){
    const world=characterWorld({height:()=>0},{extent:16,resolution:4,acceleration:16,jumpSpeed:5.9})
    try{
      world.sync([])
      const b={x:0,y:0,z:0,yaw:0,vx:0,vz:-3.6,vy:0,r:.38,grounded:true}
      const gait=new Gait(),motion=viewmodelLocomotion(),arms=createArmCarry()
      const frames=[]
      for(let frame=0;frame<=hz*2;frame++){
        // Fixed 60 Hz physics. The view samples only the completed steps.
        const tick=Math.floor(frame*60/hz)
        for(let i=Math.floor((frame-1)*60/hz)+1;i<=tick&&i>0;i++)world.step(b,1/60,{jump:i===61})
        const body=Object.freeze({...b})
        const dt=1/hz
        gait.update(dt,body)
        const f=motion.update(dt,body,gait)
        const carry=arms.update(dt,f,roles)
        frames.push({...f,phase:gait.phase,grounded:b.grounded,weight:carry.stepWeight})
      }
      const grounded=frames[hz],air=frames[hz+Math.round(hz*.4)],land=frames.at(-1)
      assert.ok(grounded.grounded&&Math.abs(grounded.stride)>.2)
      assert.ok(!air.grounded&&air.phase===grounded.phase)
      assert.ok(air.speed>3&&air.move===1)
      assert.ok(Math.abs(air.stride)<.001&&air.weight<.001)
      assert.ok(land.grounded&&land.weight>.98&&land.phase!==air.phase)
      receipts.push([b.x,b.y,b.z,b.vy])
    }finally{world.dispose()}
  }
  for(const r of receipts.slice(1))assert.deepEqual(r,receipts[0])
})

test('the initial air sample, pause and discontinuity do not inherit stance from an earlier visit',()=>{
  const m=viewmodelLocomotion(),b={x:0,z:0,yaw:0,grounded:false},g={phase:.25}
  assert.equal(m.update(.01,b,g).stepWeight,0)
  b.z=-.1
  assert.equal(m.update(.02,b,g).stride,0)
  b.grounded=true
  assert.equal(m.update(0,b,g).stepWeight,0)
  b.z=-20
  assert.equal(m.update(.02,b,g).stepWeight,1)
  b.grounded=false
  assert.equal(m.update(.5,b,g).stepWeight,0)
})

test('landing affects only passive wrists, never an acting or equipping hand',()=>{
  const arms=createArmCarry(),f={move:1,sprint:0,stride:0,pitch:0,yaw:0,stepWeight:0}
  const roles={l:{occupancy:'held'},r:{occupancy:'ready'}}
  arms.update(1/60,f,roles)
  for(const key of ['acting','equipping']){
    f.stepWeight+=.2
    const pose=arms.update(1/60,f,{...roles,r:{...roles.r,[key]:true}})
    assert.equal(pose.lag.r.landing,0)
    assert.equal(pose.lag.l.landing,1-f.stepWeight)
  }
  f.stepWeight=0
  assert.equal(arms.update(1/60,f,roles).lag.l.landing,0)
})
