import test from 'node:test'
import assert from 'node:assert/strict'
import {armRankRearmProbe,createRankRearmGate} from './rank-rearm-gate.mjs'

const step=1/60
// Two independent monotonic clocks and the exact browser observer. No real
// timers or manually stepped product physics: feed deterministic simulated
// tick receipts into test-only observer, as in prior gate unit tests.
function fixture({id='ice',start=1.8,end=5.2,mana=75,wait=-1}={}){
 let source=0,host=0,gameTime=start,observer=null,timerId=0
 const timers=new Map(),pending=[],rows=[]
 const reference={time:start,cooldown:Math.max(0,end-start),mana}
 const clock={now:()=>host,setTimeout(fn,delta){const id=++timerId;timers.set(id,{fn,at:host+delta});return id},clearTimeout(id){timers.delete(id)}}
 const gate=createRankRearmGate(id,6,reference,{clock})
 const game={time:start,p:{wait,mana},mode:'play',book:{remaining:()=>Math.max(0,end-gameTime),rank:()=>2},data:{spells:6}}
 const originals={performance:globalThis.performance,lab:globalThis.lab,proof:globalThis.__rankProof,binding:globalThis.__testRearm}
 function inBrowser(fn){
  globalThis.performance={now:()=>source};globalThis.lab={rankQueued:false,game}
  globalThis.__rankProof={setRearmObserver(next){observer=next}}
  globalThis.__testRearm=r=>{pending.push(structuredClone(r));rows.push(structuredClone(r));return Promise.resolve(true)}
  try{return fn()}finally{globalThis.performance=originals.performance
   for(const [k,v] of [['lab',originals.lab],['__rankProof',originals.proof],['__testRearm',originals.binding]]){if(v===undefined)delete globalThis[k];else globalThis[k]=v}}
 }
 function advanceHost(at){
  assert(at>=host)
  // Process expired host watchdogs at their scheduled time, not when the
  // harness next happens to deliver a receipt.
  while(true){
   const due=[...timers].sort((a,b)=>a[1].at-b[1].at)[0]
   if(!due||due[1].at>at)break
   host=due[1].at;timers.delete(due[0]);due[1].fn()
  }
  host=at
 }
 function deliver(at){advanceHost(at);return gate.observe(pending.shift())}
 function tick(delta=step,wall=420){
  source+=wall;gameTime+=delta;game.time=gameTime;game.p.wait-=delta
  game.p.mana=Math.min(100,game.p.mana+delta*6.7)
  inBrowser(()=>observer())
 }
 function run(wall=420,delay=0){
  for(let j=0;j<1000&&gate.active();j++){
   tick(step,wall)
   while(pending.length)deliver(Math.max(host,source+delay))
  }
 }
 inBrowser(()=>armRankRearmProbe({id,expectedSpells:6,binding:'__testRearm'}));deliver(0)
 return {gate,game,tick,run,deliver,advanceHost,pending,rows,reference,source:()=>source,host:()=>host}
}
const fails=(f,pattern)=>assert.rejects(f.gate.wait(),e=>pattern.test(e.cause?.message??e.message))

test('real 20s milestone met; delayed host delivery (old 20s poll would fail) accepts only actual proof',async()=>{
 const f=fixture({start:1.8,end:3.35})
 // 31 ticks may be needed at a floating boundary; 640ms fits 19.84s.
 while(!f.pending.length)f.tick(step,640)
 assert(f.source()<=20000&&f.source()>19000)
 f.deliver(f.source()+1000)
 assert(f.host()>20000)
 f.run(640,1000)
 const r=await f.gate.wait()
 assert(r.observed.at(-1).time>=3.35&&r.observed.at(-1).cooldown===0)
 assert(r.transport.every((p,i)=>i===0||p.sourceMs-r.transport[i-1].sourceMs<=20000))
})
test('late native milestone fails even with immediate host delivery',async()=>{
 const f=fixture()
 while(!f.pending.length)f.tick(step,710)
 assert(f.source()>20000&&f.source()<25000)
 f.deliver(f.source())
 await fails(f,/cadence exceeded/)
})
test('no progress or transport never releases paid click; finite watchdog',async()=>{
 const f=fixture()
 f.advanceHost(25001)
 await fails(f,/watchdog/)
 assert.equal(f.gate.active(),false)
 // A late diagnostic is not a receipt and cannot resurrect the gate.
 assert.equal(f.gate.observe({sequence:1,sourceMs:100,row:{time:3.5667}}),false)
})
test('partial native progress does not renew deadline',async()=>{
 const f=fixture()
 for(let i=0;i<24;i++)f.tick(step,800)
 assert.equal(f.pending.length,0)
 f.tick(0,901)
 f.deliver(f.source())
 await fails(f,/cadence exceeded/)
})
test('late transport fails even with source milestone within 20s',async()=>{
 const f=fixture()
 while(!f.pending.length)f.tick(step,400)
 f.deliver(f.source()+5001)
 await fails(f,/transport delay exceeded/)
})
test('duplicate or out-of-order milestone cannot renew deadline',async()=>{
 const f=fixture()
 const initial=f.rows[0]
 f.gate.observe(initial)
 await fails(f,/nonsequential/)
})
test('old 90s overall watchdog can expire while bounded real milestone clocks still pass',async()=>{
 const f=fixture()
 f.run(450)
 const r=await f.gate.wait()
 assert(f.host()>90000&&f.host()<160000)
 assert(r.observed.at(-1).time>=5.2&&r.observed.at(-1).cooldown===0)
})
test('cooldown inconsistent with elapsed game time is rejected',async()=>{
 const f=fixture()
 f.game.book.remaining=()=>f.reference.cooldown
 f.run(50)
 await fails(f,/paid cooldown changed independently/)
})
test('mana debit is rejected with no extra cast',async()=>{
 const f=fixture()
 f.game.p.mana-=4
 f.run(50)
 await fails(f,/unexpected mana debit/)
})
test('unexpected cast, mode or rank is rejected immediately',async()=>{
 for(const change of [g=>g.data.spells++,g=>g.mode='talk',g=>g.book.rank=()=>1]){
  const f=fixture();change(f.game);f.tick();f.deliver(f.source())
  await fails(f,/unexpected world\/cast/)
 }
})
test('fire still requires wait <= 0 and 26 mana',async()=>{
 const f=fixture({id:'fire',start:2,end:2,mana:25,wait:.2})
 f.run(50)
 const r=await f.gate.wait(),last=r.observed.at(-1)
 assert(last.wait<=0&&last.mana>=26&&last.time>=2.2)
})
test('native deadline expires if fire wait remains frozen while clock advances',async()=>{
 const f=fixture({id:'fire',start:2,end:2,mana:75,wait:.2})
 while(!f.pending.length){f.tick(step,50);f.game.p.wait=.2}
 f.deliver(f.source())
 await fails(f,/native rearm deadline elapsed/)
})
test('native time regression is rejected even with apparently valid source transport',async()=>{
 const f=fixture()
 f.gate.observe({sequence:1,sourceMs:100,target:f.reference.time+.5,row:{
  time:f.reference.time-step,cooldown:f.reference.cooldown+step,wait:-1,mana:f.reference.mana-step*6.7,
  mode:'play',rankQueued:false,rank:2,spells:6
 }})
 await fails(f,/native time regressed/)
})
test('nonfinite, out-of-range, queued rank and false partial readiness all fail',async()=>{
 for(const change of [r=>r.cooldown=NaN,r=>r.mana=101,r=>r.rankQueued=true,r=>r.time+=step]){
  const f=fixture()
  const r={...f.rows[0].row}
  change(r)
  f.gate.observe({sequence:1,sourceMs:100,target:f.reference.time+.5,row:r})
  await fails(f,/invalid native|unexpected world|unexpected mana|native time regressed|paid cooldown changed independently|partial rearm/)
 }
})
