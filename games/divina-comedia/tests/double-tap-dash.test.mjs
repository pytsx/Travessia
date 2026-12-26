import test from 'node:test'
import assert from 'node:assert/strict'
import {keyboardDoubleTap} from '@travessia/engine'
import {gameSpec} from '../game.js'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'

const event=(code,timeStamp,extra={})=>({code,timeStamp,isTrusted:true,...extra})
function arena(){
  const g=new Game({...fresh('Nina',true),seeds:{0:234890}})
  g.mode='play';g.friends=[];g.mobs=[];g.obstacles=[]
  return g
}
test('all four keyboard pairs use the existing real dash action, exact cardinal direction and one stamina charge',()=>{
  for(const [key,expected] of Object.entries({KeyW:[0,-1],KeyA:[-1,0],KeyS:[0,1],KeyD:[1,0]})){
    const g=arena(),p=g.p,detector=keyboardDoubleTap(gameSpec.input.doubleTap)
    try{
      Object.assign(p,{yaw:0,vx:-expected[0]*3,vz:-expected[1]*3,energy:100,dashCD:0})
      assert.equal(detector.keydown(event(key,100)),null)
      detector.keyup(event(key,130))
      const command=detector.keydown(event(key,200))
      g.action(command.action,command.direction)
      assert.deepEqual([p.dx,p.dz].map(v=>Math.abs(v)<1e-9?0:v),expected)
      assert.equal(p.energy,78)
      assert.equal(p.dash,.19)
      assert.equal(p.dashCD,.79)
      // Direction gesture doesn't bypass cooldown, even if another pair is armed.
      detector.keyup(event(key,210));detector.keydown(event(key,220));detector.keyup(event(key,230))
      const next=detector.keydown(event(key,240))
      g.action(next.action,next.direction)
      assert.equal(p.energy,78)
      const old={x:p.x,z:p.z}
      g.tick(1/60)
      assert.ok((p.x-old.x)*expected[0]+(p.z-old.z)*expected[1]>.1,'Rapier actually moves along commanded direction')
    }finally{g.disposeMotion()}
  }
})
test('gamepad or other existing direct dash continues following actual velocity; explicit bad direction is rejected',()=>{
  const g=arena(),p=g.p
  Object.assign(p,{vx:3,vz:4,energy:100,dashCD:0})
  g.action('dash',[0,0])
  assert.equal(p.energy,100)
  g.action('dash')
  assert.deepEqual([p.dx,p.dz],[.6,.8])
  assert.equal(p.energy,78)
  g.disposeMotion()
})

test('only accepted directional dodge cancels the pending measured sword strike (merged #104)',()=>{
  const g=arena(),p=g.p
  try{
    g.action('primary')
    assert.ok(g.pendingStrike)
    g.action('dash',[0,0])
    assert.ok(g.pendingStrike)
    assert.equal(p.energy,100)
    const detector=keyboardDoubleTap(gameSpec.input.doubleTap)
    detector.keydown(event('KeyA',0));detector.keyup(event('KeyA',10))
    const command=detector.keydown(event('KeyA',20))
    g.action(command.action,command.direction)
    assert.equal(g.pendingStrike,null)
    assert.equal(p.swing,0)
    assert.equal(p.energy,78)
  }finally{g.disposeMotion()}
})
