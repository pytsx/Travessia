import assert from 'node:assert/strict'
export const nativeDashWindowMs=250
export const nativeDashAttempts=3
export function assessNativeDash({letter,direction,late=false,events,sent,prior=null,attempt=1}){
 const windowMs=nativeDashWindowMs,expected=letter==='W'?['rawKeyDown','rawKeyDown','keyUp','rawKeyDown','keyUp']:['rawKeyDown','keyUp','rawKeyDown','keyUp']
 const receipt={letter,direction,late,attempt,sent,events,prior},check=(ok,label)=>assert.ok(ok,label+' '+JSON.stringify(receipt))
 check(Array.isArray(sent)&&Array.isArray(events),'INFRA_INPUT_RECEIPT')
 assert.deepEqual(sent.map(e=>e.type),expected)
 assert.deepEqual(sent.map(e=>!!e.repeat),expected.map((_,i)=>letter==='W'&&i===1))
 assert.deepEqual(events.map(e=>[e.type,e.repeat]),sent.map(e=>[e.type==='keyUp'?'keyup':'keydown',e.repeat]))
 check(events.every(e=>e.trusted===true&&Number.isFinite(e.time)&&Number.isFinite(e.handler)),'INFRA_INPUT_TRUST')
 check(sent.every((e,i)=>Number.isFinite(e.issued)&&Number.isFinite(e.ack)&&e.ack>=e.issued&&Number.isFinite(e.timestamp)&&(i===0||e.issued>=sent[i-1].issued&&e.timestamp>=sent[i-1].timestamp)),'INFRA_INPUT_RECEIPT')
 check(events.every((e,i)=>i===0||e.time>=events[i-1].time&&e.handler>=events[i-1].handler),'INFRA_INPUT_TIMING_ORDER')
 const downs=events.filter(e=>e.type==='keydown'&&!e.repeat),issued=sent.filter(e=>e.type==='rawKeyDown'&&!e.repeat),repeats=events.filter(e=>e.repeat)
 assert.equal(downs.length,2);assert.equal(issued.length,2);assert.equal(events.filter(e=>e.type==='keyup').length,2)
 const hostElapsed=issued[1].issued-issued[0].issued,domElapsed=downs[1].time-downs[0].time,handlerElapsed=downs[1].handler-downs[0].handler
 const maxClockError=Math.max(...events.map((e,i)=>Math.abs((e.time-events[0].time)-(sent[i].issued-sent[0].issued))))
 Object.assign(receipt,{hostElapsed,domElapsed,handlerElapsed,maxClockError})
 check(maxClockError<=20,'INFRA_INPUT_TIMING_CLOCK')
 if(prior){const hostGap=1000*(issued[0].timestamp-prior.host),domGap=downs[0].time-prior.dom;Object.assign(receipt,{hostGap,domGap});check(hostGap>windowMs&&domGap>windowMs,'INFRA_INPUT_STALE_GESTURE')}
 const hostLate=hostElapsed>windowMs,domLate=domElapsed>windowMs
 check(hostLate===domLate,'INFRA_INPUT_TIMING_MISMATCH')
 check(!late||domLate,'INFRA_INPUT_NEGATIVE_TIMING')
 const zero=e=>e.energy===100&&e.cd<=0&&e.dash<=0&&e.dx===0&&e.dz===0
 check(zero(downs[0])&&repeats.every(zero),'First press or held repeat incorrectly dashed')
 const hit=downs[1]
 if(domLate){check(zero(hit),'Late physical pair incorrectly dashed')}
 else{check(hit.energy===78&&hit.cd>0&&Math.abs(hit.dx-direction[0])<1e-9&&Math.abs(hit.dz-direction[1])<1e-9,'Timely physical pair failed gameplay')}
 return {...receipt,second:{host:issued[1].timestamp,dom:downs[1].time},outcome:domLate?(late?'late-denied':'retry-host-late'):'accepted'}
}
export async function runNativeDashCase({letter,direction,late=false,pair,rearm,report=()=>{}}){
 const receipts=[];let prior=null
 for(let attempt=1;attempt<=(late?1:nativeDashAttempts);attempt++){
  if(attempt>1)await rearm()
  const {events,sent}=await pair(attempt)
  const receipt=assessNativeDash({letter,direction,late,events,sent,prior,attempt})
  receipts.push(receipt);report(receipt)
  if(receipt.outcome!=='retry-host-late')return {letter,late,receipts}
  prior=receipt.second
 }
 throw Error('INFRA_INPUT_TIMING_EXHAUSTED '+JSON.stringify(receipts))
}
