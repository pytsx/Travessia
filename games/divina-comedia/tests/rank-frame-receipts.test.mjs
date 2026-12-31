import test from 'node:test'
import assert from 'node:assert/strict'
import {createRankFrameReceipts} from './rank-frame-receipts.mjs'
const names=['01-lift','02-formation','03-ready']
// Use deterministic host scheduling to replay the exact measured delay;
// no slow machine, GPU or timeout sleeping is needed.
function fakeClock(){
 let t=0,seq=0;const tasks=new Map()
 return {now:()=>t,setTimeout(fn,ms){tasks.set(++seq,{fn,at:t+ms});return seq},clearTimeout(id){tasks.delete(id)},
  advance(ms){const end=t+ms;for(;;){const next=[...tasks].sort((a,b)=>a[1].at-b[1].at)[0];if(!next||next[1].at>end)break;t=next[1].at;tasks.delete(next[0]);next[1].fn()}t=end},
  jump(ms){t+=ms}}
}
const render=(id,name,at,elapsed='2.2069')=>'rank-preview-rendered:'+id+':'+name+':'+elapsed+':'+at
const captured=(id,name,start,end,elapsed='2.2069')=>'rank-preview-stage:'+id+':'+name+':'+elapsed+':'+start+':'+end+':'+end
test('replay CI #488: timely submitted frame, 10.7965s PNG encode, no early input, every real write still required',async()=>{
 const clock=fakeClock(),r=createRankFrameReceipts('ice',names,{clock})
 const gate=r.waitForStage(names[0]);let admitted=false;gate.then(()=>admitted=true)
 assert.equal(r.observe(render('fire',names[0],10)),false)
 clock.advance(26430);assert(r.observe(render('ice',names[0],595206.9)))
 await Promise.resolve();assert.equal(admitted,false,'submission does not authorize input')
 clock.advance(10796.5);assert(r.observe(captured('ice',names[0],595206.9,606003.4)))
 await gate;assert.equal(admitted,true);assert(clock.now()>30000,'old combined deadline would have failed')
 assert.throws(()=>r.assertWritten(names.slice(0,1)),/actual PNG writes/)
 const written=r.waitForWrites(names.slice(0,1));clock.advance(273);r.recordWrite(names[0]);await written;r.assertWritten(names.slice(0,1))
 const next=r.waitForStage(names[1]);r.observe(render('ice',names[1],606500));r.observe(captured('ice',names[1],606500,606700));await next
 r.recordWrite(names[1]);r.assertWritten(names.slice(0,2))
 const final=r.waitForStage(names[2]);r.observe(render('ice',names[2],607000));r.observe(captured('ice',names[2],607000,607100));await final
 r.recordWrite(names[2]);await r.waitForWrites(names);r.assertWritten(names)
 assert.throws(()=>r.recordWrite(names[2]),/unique/)
})
test('CI #485 measured 13.5962s readback/encode also fits its own finite budget',async()=>{
 const clock=fakeClock(),r=createRankFrameReceipts('ice',[names[0]],{clock}),wait=r.waitForStage(names[0])
 clock.advance(24934.3);r.observe(render('ice',names[0],566956.4))
 clock.advance(13596.2);r.observe(captured('ice',names[0],566956.4,580552.6));await wait
 r.recordWrite(names[0]);r.assertWritten([names[0]])
})
test('missing render and overdue render before callback dispatch each fail original 30s stage gate',async()=>{
 const clock=fakeClock(),missing=createRankFrameReceipts('ice',names,{clock}),p=missing.waitForStage(names[0])
 clock.advance(30000);await assert.rejects(p,/stalled before 01-lift render/)
 missing.observe(render('ice',names[0],7));missing.observe(captured('ice',names[0],7,8));missing.recordWrite(names[0])
 assert.throws(()=>missing.assertWritten(names.slice(0,1)),/stalled before 01-lift render/)
 const d=missing.diagnostics();assert.deepEqual(d.rendered,[names[0]]);assert.deepEqual(d.seen,[names[0]]);assert.deepEqual(d.written,[names[0]])
 assert.ok(d.timings.every((q,i,a)=>i===0||q.ms>=a[i-1].ms))
 const lateClock=fakeClock(),late=createRankFrameReceipts('ice',names,{clock:lateClock}),l=late.waitForStage(names[0])
 lateClock.jump(30001);late.observe(render('ice',names[0],4));await assert.rejects(l,/stalled before 01-lift render/)
})
test('missing or too slow encoding and compressed host delivery cannot bypass finite readback budget',async()=>{
 const clock=fakeClock(),r=createRankFrameReceipts('ice',names,{clock}),p=r.waitForStage(names[0])
 r.observe(render('ice',names[0],100));clock.advance(20000);await assert.rejects(p,/stalled before 01-lift encode/)
 const b=fakeClock(),compressed=createRankFrameReceipts('ice',names,{clock:b}),q=compressed.waitForStage(names[0])
 compressed.observe(render('ice',names[0],100));compressed.observe(captured('ice',names[0],100,20101))
 await assert.rejects(q,/stalled before 01-lift encode/)
})
test('post-encode receipt releases input but missing PNG transport has a finite enforced deadline',async()=>{
 const clock=fakeClock(),r=createRankFrameReceipts('ice',names,{clock}),p=r.waitForStage(names[0])
 r.observe(render('ice',names[0],10));r.observe(captured('ice',names[0],10,11));await p
 const written=r.waitForWrites([names[0]])
 clock.advance(5000);await assert.rejects(written,/stalled before 01-lift PNG/)
 r.recordWrite(names[0]);assert.throws(()=>r.assertWritten([names[0]]),/stalled before 01-lift PNG/)
})
test('ordered render and encode are both necessary; duplicate or inconsistent receipts fail closed',async()=>{
 for(const [label,events] of [
  ['out of order',[render('ice',names[1],1)]],
  ['completion without render',[captured('ice',names[0],1,2)]],
  ['duplicate render',[render('ice',names[0],1),render('ice',names[0],1)]],
  ['bad time',[render('ice',names[0],1),captured('ice',names[0],1,0)]],
  ['mismatched frame',[render('ice',names[0],1),captured('ice',names[0],2,3)]],
  ['invalid elapsed',[render('ice',names[0],1,'NaN')]]
 ]){
  const clock=fakeClock(),r=createRankFrameReceipts('ice',names,{clock}),p=r.waitForStage(names[0])
  for(const e of events)r.observe(e)
  await assert.rejects(p,/unexpected or invalid rank/,label)
 }
 const clock=fakeClock(),r=createRankFrameReceipts('ice',names,{clock})
 r.observe(render('ice',names[0],1));r.observe(captured('ice',names[0],1,2));r.observe(captured('ice',names[0],1,2))
 await assert.rejects(r.waitForStage(names[1]),/unexpected or invalid rank/)
})
test('independent PNG writes may be reordered by transport but cannot replace any missing stage',async()=>{
 const clock=fakeClock(),r=createRankFrameReceipts('ice',names,{clock})
 for(const [i,n] of names.entries()){r.observe(render('ice',n,i+1));r.observe(captured('ice',n,i+1,i+2));await r.waitForStage(n)}
 const written=r.waitForWrites(names)
 r.recordWrite(names[2]);r.recordWrite(names[0]);assert.throws(()=>r.assertWritten(names),/actual PNG writes/)
 r.recordWrite(names[1]);await written;r.assertWritten(names)
})
