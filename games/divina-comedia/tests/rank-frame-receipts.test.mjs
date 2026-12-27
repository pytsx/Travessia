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
