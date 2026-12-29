import test from 'node:test'
import assert from 'node:assert/strict'
import {assessNativeDash,runNativeDashCase,nativeDashAttempts} from '../games/divina-comedia/tests/double-tap-oracle.mjs'
const direction=[1,0]
function fixture(gap,{letter='D',domGap=gap,handlerGap=domGap,dashed=domGap<=250,base=0,dir=direction}={}){
 const plan=letter==='W'?[['rawKeyDown',0,false],['rawKeyDown',15,true],['keyUp',30,false],['rawKeyDown',gap,false],['keyUp',gap+30,false]]:[['rawKeyDown',0,false],['keyUp',30,false],['rawKeyDown',gap,false],['keyUp',gap+30,false]]
 const hit=plan.length-2
 const sent=plan.map(([type,at,repeat])=>({type,repeat,issued:at,ack:at+5,timestamp:1000+(base+at)/1000}))
 const events=plan.map(([type,at,repeat],i)=>{const time=100+base+at+(i>=hit?domGap-gap:0),success=i===hit&&dashed;return {type:type==='keyUp'?'keyup':'keydown',repeat,trusted:true,time,handler:time+2+(i>=hit?handlerGap-domGap:0),energy:success?78:100,cd:success?1:0,dash:success ? .1 : 0,dx:success?dir[0]:0,dz:success?dir[1]:0}})
 return {events,sent}
}
const assess=(pair,extra={})=>assessNativeDash({letter:'D',direction,...pair,...extra})
test('inclusive real 250ms accepts; physically late positive requires reacquisition, deliberate negative denies',()=>{
 assert.equal(assess(fixture(110)).outcome,'accepted')
 assert.equal(assess(fixture(250)).outcome,'accepted')
 const delayed=assess(fixture(264.063,{domGap:264,handlerGap:274.1}));assert.equal(delayed.outcome,'retry-host-late');assert.equal(delayed.hostElapsed,264.063);assert.equal(delayed.domElapsed,264);assert.ok(Math.abs(delayed.handlerElapsed-274.1)<1e-9)
 assert.equal(assess(fixture(350),{late:true}).outcome,'late-denied')
 assert.throws(()=>assess(fixture(110),{late:true}),/NEGATIVE_TIMING/)
})
test('strict timing and actual gameplay defects are never retryable',()=>{
 assert.throws(()=>assess(fixture(264,{domGap:250})),/MISMATCH/)
 assert.throws(()=>assess(fixture(110,{domGap:140})),/TIMING_CLOCK/)
 assert.throws(()=>assess(fixture(110,{dashed:false})),/Timely physical pair failed/)
 assert.throws(()=>assess(fixture(350,{dashed:true})),/Late physical pair incorrectly/)
 const untrusted=fixture(264);untrusted.events[2].trusted=false;assert.throws(()=>assess(untrusted),/TRUST/)
 const malformed=fixture(264);malformed.sent[1].type='rawKeyDown';assert.throws(()=>assess(malformed))
 const wrong=fixture(264);[wrong.events[1],wrong.events[2]]=[wrong.events[2],wrong.events[1]];assert.throws(()=>assess(wrong))
 const misordered=fixture(264);misordered.events[1].time=-100;assert.throws(()=>assess(misordered),/ORDER/)
 assert.equal(assessNativeDash({letter:'W',direction:[0,-1],...fixture(110,{letter:'W',dir:[0,-1]})}).outcome,'accepted')
 const held=fixture(110,{letter:'W',dir:[0,-1]});held.events[1].energy=78;assert.throws(()=>assessNativeDash({letter:'W',direction:[0,-1],...held}),/held repeat/)
 const wrongDirection=fixture(110,{dir:[-1,0]});assert.throws(()=>assess(wrongDirection),/Timely physical pair failed/)
})
test('only valid denied late positives retry; fresh gesture gap and parent-block receipt count',async()=>{
 let rearmed=0,blocks=0;const reports=[]
 const result=await runNativeDashCase({letter:'D',direction,rearm:async()=>{rearmed++},pair:async i=>{blocks++;return i===1?fixture(264.063,{domGap:264,handlerGap:274.1}):fixture(110,{base:(i-1)*700})},report:r=>reports.push(r)})
 assert.equal(rearmed,1);assert.equal(blocks,result.receipts.length);assert.equal(blocks,2);assert.deepEqual(reports.map(r=>r.outcome),['retry-host-late','accepted']);assert.ok(reports[1].hostGap>250&&reports[1].domGap>250)
 await assert.rejects(()=>runNativeDashCase({letter:'D',direction,rearm:async()=>{},pair:async i=>fixture(i===1?264:110,{base:(i-1)*300})}),/STALE_GESTURE/)
})
test('bounded exhaustion logs every valid denial; wrong gameplay or deliberate negative fail first attempt',async()=>{
 let pairs=0,rearms=0,receipts=[]
 const run=pair=>runNativeDashCase({letter:'D',direction,rearm:async()=>{rearms++},pair:async i=>{pairs++;return pair(i)},report:r=>receipts.push(r)})
 await assert.rejects(()=>run(i=>fixture(264,{base:(i-1)*700})),/EXHAUSTED/)
 assert.equal(pairs,nativeDashAttempts);assert.equal(rearms,nativeDashAttempts-1);assert.equal(receipts.length,nativeDashAttempts);assert.ok(receipts.every(r=>r.outcome==='retry-host-late'))
 pairs=rearms=0;await assert.rejects(()=>run(()=>fixture(110,{dashed:false})),/Timely physical pair failed/);assert.equal(pairs,1);assert.equal(rearms,0)
 pairs=rearms=0;await assert.rejects(()=>run(()=>fixture(264,{dashed:true})),/Late physical pair incorrectly/);assert.equal(pairs,1);assert.equal(rearms,0)
 let negative=0;await assert.rejects(()=>runNativeDashCase({letter:'A',direction:[-1,0],late:true,rearm:async()=>{throw Error('must not rearm')},pair:async()=>{negative++;return fixture(110,{dir:[-1,0]})}}),/NEGATIVE_TIMING/);assert.equal(negative,1)
})
