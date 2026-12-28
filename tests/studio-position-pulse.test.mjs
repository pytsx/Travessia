import test from 'node:test'
import assert from 'node:assert/strict'
import {pulseDurationMs,assertPulseReceipt} from '../studio/workspace/position-pulse-browser.mjs'
const receipt=()=>({
  down:{type:'keydown',trusted:true,code:'KeyA',repeat:false,at:200,eventTime:198,tick:20,x:1.4,z:7,dashCount:0},
  up:{type:'keyup',trusted:true,code:'KeyA',repeat:false,at:350,eventTime:349,tick:29,x:.79,z:7,dashCount:0},
  settled:{tick:52,x:.43,z:7,mode:'idle',grounded:true,speed:0,dashCount:0}
})
test('native positioning requests always use bounded short key pulses',()=>{
  assert.equal(pulseDurationMs(0),45);assert.equal(pulseDurationMs(5),180)
  assert.equal(pulseDurationMs(.5),106);assert.throws(()=>pulseDurationMs(-1));assert.throws(()=>pulseDurationMs(NaN))
})
test('real key receipt requires trusted nonrepeat edges and actual post-release grounded idle, no dash',()=>{
  assert.deepEqual(assertPulseReceipt(receipt(),{key:'KeyA',dashCount:0}),receipt().settled)
  for(const alter of [
    r=>r.down.trusted=false,r=>r.up.repeat=true,r=>r.up.code='KeyD',
    r=>r.up.at=199,r=>r.up.eventTime=100,r=>r.up.tick=19,
    r=>r.settled.tick=29,r=>r.settled.grounded=false,r=>r.settled.mode='walk',
    r=>r.settled.speed=.1,r=>r.up.dashCount=1,r=>r.settled.dashCount=1,r=>r.settled.x=Infinity
  ]){
    const r=receipt();alter(r);assert.throws(()=>assertPulseReceipt(r,{key:'KeyA',dashCount:0}))
  }
})
