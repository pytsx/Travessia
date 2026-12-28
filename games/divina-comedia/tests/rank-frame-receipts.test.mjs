import test from 'node:test'
import assert from 'node:assert/strict'
import {createRankFrameReceipts} from './rank-frame-receipts.mjs'
const names=['01-lift','02-formation','03-ready']
test('actual stage marker unblocks the next input while large PNG acknowledgement is delayed, but proof still requires every write',async()=>{
 const r=createRankFrameReceipts('ice',names)
 const lift=r.waitForStage(names[0]);assert.equal(r.observe('rank-preview-stage:fire:01-lift:0.24'),false)
 assert.equal(r.observe('rank-preview-stage:ice:01-lift:0.24'),true)
 await lift // no PNG ack yet; the next trusted input is now allowed
 assert.throws(()=>r.assertWritten(names.slice(0,1)),/actual PNG writes/)
 r.observe('rank-preview-stage:ice:02-formation:2.2');await r.waitForStage(names[1])
 r.recordWrite(names[1]);r.recordWrite(names[0]);r.assertWritten(names.slice(0,2))
 const next=r.waitForStage(names[2]);r.observe('rank-preview-stage:ice:03-ready:3.4');await next
 assert.throws(()=>r.assertWritten(names),/actual PNG writes/)
 r.recordWrite(names[2]);r.assertWritten(names);assert.throws(()=>r.recordWrite(names[2]),/unique/)
})
test('a missing, duplicate, or out-of-order stage cannot pass the fixture',async()=>{
 const missing=createRankFrameReceipts('ice',names,{timeoutMs:5});await assert.rejects(missing.waitForStage(names[0]),/stalled before 01-lift/)
 const wrong=createRankFrameReceipts('ice',names),pending=wrong.waitForStage(names[0]);wrong.observe('rank-preview-stage:ice:02-formation:2.2');await assert.rejects(pending,/unexpected rank preview stage/)
 const duplicate=createRankFrameReceipts('ice',names);duplicate.observe('rank-preview-stage:ice:01-lift:0.24');duplicate.observe('rank-preview-stage:ice:01-lift:0.25');await assert.rejects(duplicate.waitForStage(names[1]),/unexpected rank preview stage/)
})

test('late rendered stages after the original deadline remain diagnostic and cannot falsely pass',async()=>{
 const r=createRankFrameReceipts('fire',names,{timeoutMs:5})
 await assert.rejects(r.waitForStage(names[0]),/stalled before 01-lift/)
 for(const name of names){r.observe('rank-preview-stage:fire:'+name+':0');r.recordWrite(name)}
 assert.throws(()=>r.assertWritten(names),/stalled before 01-lift/)
 await assert.rejects(r.waitForStage(names[1]),/stalled before 01-lift/)
 const d=r.diagnostics()
 assert.equal(d.id,'fire');assert.equal(d.timeoutMs,5)
 assert.deepEqual(d.seen,names);assert.deepEqual(d.written,names)
 assert.deepEqual(d.timings.slice(0,3).map(t=>t.event),['wait-start','timeout-dispatch','marker-delivery'])
 assert.ok(d.timings.every((t,i,a)=>i===0||t.ms>=a[i-1].ms),'monotonic diagnostic clock')
 assert.match(d.failure,/stalled before 01-lift/)
})

test('small captured marker may release input but its PNG must arrive by the same original stage deadline',async()=>{
 const r=createRankFrameReceipts('ice',names,{timeoutMs:5})
 const lift=r.waitForStage(names[0]);r.observe('rank-preview-stage:ice:01-lift:0.24');await lift
 await new Promise(resolve=>setTimeout(resolve,15))
 r.recordWrite(names[0])
 assert.throws(()=>r.assertWritten(names.slice(0,1)),/stalled before 01-lift PNG/)
 assert.match(r.diagnostics().failure,/PNG/)
})
