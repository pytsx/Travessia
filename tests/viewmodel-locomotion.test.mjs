import test from 'node:test'
import assert from 'node:assert/strict'
import { viewmodelLocomotion } from '../engine/src/viewmodel-locomotion.js'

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
  assert.deepEqual(step(0,.12),{speed:0,move:0,sprint:0,pitch:0,yaw:0,stride:0})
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
