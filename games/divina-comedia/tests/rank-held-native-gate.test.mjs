import test from 'node:test'
import assert from 'node:assert/strict'
import {createHeldNativeGate} from './rank-held-native-gate.mjs'
const expected={start:6,spells:8}
const valid={start:6,delivered:6.16666666666665,time:6.5333333333333155,mode:'play',queued:false,rank:2,spells:8,tickCount:22}
test('actual #499 diagnostic time can deliver a native event without a renderer poll',async()=>{
 const gate=createHeldNativeGate();assert(gate.observe(valid));assert.deepEqual(await gate.wait(expected),valid)
})
test('event after waiting begins is accepted, not requiring browser timer',async()=>{
 const gate=createHeldNativeGate();const pending=gate.wait(expected);gate.observe(valid);assert.deepEqual(await pending,valid)
})
test('no fixed step or unavailable binding cannot pass the existing bounded window',async()=>{
 const gate=createHeldNativeGate({timeoutMs:5});await assert.rejects(gate.wait(expected),/timeout/);assert.equal(gate.observe(valid),false)
})
for(const [name,patch] of [['too early',{time:6.18}],['before trusted delivery',{time:6.1}],['regressed',{delivered:5.9}],['insufficient ticks',{tickCount:2}],['wrong mode',{mode:'talk'}],['queued',{queued:true}],['wrong rank',{rank:1}],['extra cast',{spells:9}],['wrong baseline',{start:5.99}]]){
 test('reject '+name,async()=>{const gate=createHeldNativeGate();gate.observe({...valid,...patch});await assert.rejects(gate.wait(expected))})
}
