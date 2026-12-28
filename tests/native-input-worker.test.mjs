import test from 'node:test'
import assert from 'node:assert/strict'
import {nativeInputSequence,nativeTargetEndpoint} from '../games/divina-comedia/tests/native-input-worker.mjs'

test('worker retains the original accepted, held-repeat and deliberately late physical sequence',()=>{
  for(const letter of ['W','A','S','D'])assert.deepEqual(nativeInputSequence(letter),[
    {type:'rawKeyDown',at:0},{type:'keyUp',at:30},{type:'rawKeyDown',at:110},{type:'keyUp',at:140},
  ])
  assert.deepEqual(nativeInputSequence('W',{heldRepeat:true}),[
    {type:'rawKeyDown',at:0},{type:'rawKeyDown',autoRepeat:true,at:15},{type:'keyUp',at:30},{type:'rawKeyDown',at:110},{type:'keyUp',at:140},
  ])
  assert.deepEqual(nativeInputSequence('A',{late:true}).map(row=>row.at),[0,30,350,380])
  for(const value of ['ControlLeft','KeyW','C',''])assert.throws(()=>nativeInputSequence(value),TypeError)
  assert.throws(()=>nativeInputSequence('W',{late:1}),TypeError)
})
test('worker endpoint is strictly loopback and accepts only a bounded Chromium target identity',()=>{
  assert.equal(nativeTargetEndpoint(54321,'ABC-def-123'),'ws://127.0.0.1:54321/devtools/page/ABC-def-123')
  for(const port of [0,-1,65536,1.5,'54321',NaN])assert.throws(()=>nativeTargetEndpoint(port,'ABC'),TypeError)
  for(const id of ['', '../x','abc/path','x?y','http://evil','x'.repeat(129)])assert.throws(()=>nativeTargetEndpoint(54321,id),TypeError)
})
