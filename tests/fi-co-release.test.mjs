import test from 'node:test'
import assert from 'node:assert/strict'
import {createPoseRelease} from '@travessia/engine/pose-clock'

test('release derives from last presented time, including repeated frames and early renewal',()=>{
 for(const hz of [30,60,120]){
  const layer=createPoseRelease(.5)
  assert.equal(layer.sample(0,.55,true),.55)
  for(let n=1;n<=hz/2;n++){
   const v=layer.sample(n/hz,0,false)
   assert.equal(layer.sample(n/hz,0,false),v)
   const u=2*n/hz
   assert.ok(Math.abs(v-.55*(1-u*u*(3-2*u)))<1e-10)
  }
  assert.equal(layer.sample(1,0,false),0)
  layer.sample(1.2,.5,true)
  assert.ok(layer.sample(1.25,0,false)>.4)
  assert.ok(layer.sample(1.3,.1,true)>.3)
  assert.equal(layer.sample(1.35,.55,true),.55)
  assert.equal(layer.sample(0,0,false),0)
  layer.sample(1,.5,true)
  layer.reset()
  assert.equal(layer.sample(1.1,0,false),0)
 }
})

test('invalid samples never extend a pose release',()=>{
 assert.throws(()=>createPoseRelease(0),RangeError)
 const layer=createPoseRelease(.25)
 layer.sample(0,.5,true)
 assert.throws(()=>layer.sample(Infinity,0,false),RangeError)
 assert.throws(()=>layer.sample(.15,1.1,true),RangeError)
 assert.equal(layer.sample(.25,0,false),0)
})
