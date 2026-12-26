import test from 'node:test'
import assert from 'node:assert/strict'
import {browserShortcut,keyboardDoubleTap,validateDoubleTap,worldInputDirection} from '@travessia/engine'
import {gameSpec} from '../games/divina-comedia/game.js'

const event=(code,timeStamp,extra={})=>({code,timeStamp,isTrusted:true,...extra})
const config=gameSpec.input.doubleTap
test('only two distinct released presses of same direction within 250ms emit one action',()=>{
  const d=keyboardDoubleTap(config)
  assert.equal(d.keydown(event('KeyW',0)),null)
  assert.equal(d.keydown(event('KeyW',20,{repeat:true})),null)
  assert.equal(d.keydown(event('KeyW',30)),null)
  d.keyup(event('KeyW',35,{isTrusted:false}))
  assert.equal(d.keydown(event('KeyW',40)),null,'untrusted release cannot re-arm held key')
  d.keyup(event('KeyW',50))
  assert.deepEqual(d.keydown(event('KeyW',250)),{action:'dash',direction:[0,1]})
  d.keyup(event('KeyW',251))
  assert.equal(d.keydown(event('KeyW',252)),null,'third press begins next pair, no duplicate')
  d.keyup(event('KeyW',253))
  assert.equal(d.keydown(event('KeyW',503)),null,'251ms after prior down misses window')
  d.reset()
  for(const [key,dir] of Object.entries({KeyA:[-1,0],KeyS:[0,-1],KeyD:[1,0]})){
    assert.equal(d.keydown(event(key,1000)),null)
    d.keyup(event(key,1010))
    assert.deepEqual(d.keydown(event(key,1020)),{action:'dash',direction:dir})
    d.keyup(event(key,1030));d.reset()
  }
})
test('different direction, focus reset, modifiers, repeats and untrusted presses cannot arm dash',()=>{
  const d=keyboardDoubleTap(config)
  d.keydown(event('KeyW',0));d.keyup(event('KeyW',10))
  d.keydown(event('KeyA',20));d.keyup(event('KeyA',30))
  assert.equal(d.keydown(event('KeyW',40)),null)
  d.keyup(event('KeyW',50));d.reset()
  assert.equal(d.keydown(event('KeyW',60)),null,'focus reset erases the preceding press')
  d.keyup(event('KeyW',65))
  for(const [key,extra] of [['ControlLeft',{ctrlKey:true}],['ControlRight',{}],['KeyW',{ctrlKey:true}],['KeyW',{metaKey:true}],['ArrowLeft',{altKey:true}]]){
    assert.equal(browserShortcut(event(key,70,extra)),true)
    assert.equal(d.keydown(event(key,70,extra)),null)
  }
  assert.equal(d.keydown(event('KeyW',80)),null)
  d.keyup(event('KeyW',90))
  assert.equal(d.keydown(event('KeyW',100,{isTrusted:false})),null)
  assert.equal(d.keydown(event('KeyW',101,{repeat:true})),null)
  assert.deepEqual(d.keydown(event('KeyW',110,{shiftKey:true})),{action:'dash',direction:[0,1]})
  assert.equal(browserShortcut(event('ShiftLeft',111,{shiftKey:true})),false)
  assert.equal(d.keydown(event('KeyC',120)),null,'no alias C')
})
test('declarative input validates directions and world heading, without camera or residual velocity',()=>{
  assert.ok(Object.isFrozen(config.bindings.KeyW.direction))
  assert.throws(()=>validateDoubleTap({...config,windowMs:0}))
  assert.throws(()=>validateDoubleTap({...config,bindings:{ControlLeft:{action:'dash',direction:[0,1]}}}))
  assert.throws(()=>validateDoubleTap({...config,bindings:{KeyW:{action:'dash',direction:[2,0]}}}))
  const d=worldInputDirection(Math.PI/2,[0,1])
  assert.ok(Math.abs(d.x-1)<1e-9&&Math.abs(d.z)<1e-9)
  assert.equal(worldInputDirection(0,[0,0]),null)
})
