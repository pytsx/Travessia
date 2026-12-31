import test from 'node:test'
import assert from 'node:assert/strict'
import {readRankGate,waitForRankRearm} from './rank-rearm-gate.mjs'

const step=1/60
// Simulate only the observed fixed-clock receipts, not the actual game.
// Real browser journey still proves the actual paid cast and seventh PNG.
function fakePage({id='ice',start=1.8,end=5.2,mana=75,wait=-1,slow=420,stalled=false,breakCooldown=false,extraCast=false,wrongMode=false,freezeWait=false,debit=false,regress=false}={}){
 let time=start,wall=0,writes=0,calls=0
 const reference={time:start,cooldown:Math.max(0,end-start),mana}
 const page={async waitForFunction(fn,arg,opts){
  assert.equal(opts.timeout,20000);assert.equal(opts.polling,100)
  const previousWall=wall;let row
  do{
   globalThis.lab={rankQueued:false,game:{time,p:{wait,mana},mode:wrongMode&&calls>0?'talk':'play',book:{remaining:()=>breakCooldown?end-start:Math.max(0,end-time),rank:()=>2},data:{spells:extraCast&&calls>0?7:6}}}
   try{row=fn(arg)}finally{delete globalThis.lab}
   if(row)break
   if(stalled)throw Error('timeout: no game tick')
   time+=step;if(!freezeWait)wait-=step;mana=Math.min(100,mana+step*6.7);wall+=slow
   if(wall-previousWall>opts.timeout)throw Error('timeout per progress window')
  }while(true)
  if(calls===1&&regress)row={...row,time:start-step}
  if(calls===1&&debit)row={...row,mana:row.mana-4}
  calls++
  return {jsonValue:async()=>structuredClone(row),dispose:async()=>{writes++}}
 }}
 return {page,reference,wall:()=>wall,writes:()=>writes,calls:()=>calls}
}
test('whole old 90s wall gate can expire before real paid cooldown, bounded progress reaches original predicate',async()=>{
 const f=fakePage({slow:450})
 const result=await waitForRankRearm(f.page,'ice',6,f.reference)
 assert(f.wall()>90000);assert(f.wall()<160000)
 assert.equal(result.observed.at(-1).cooldown,0);assert(result.observed.at(-1).time>=5.2)
 assert(result.observed.every(r=>r.rank===2&&r.spells===6));assert.equal(f.writes(),f.calls())
})
test('stalled native simulation fails the first progress window',async()=>{
 const f=fakePage({stalled:true})
 await assert.rejects(waitForRankRearm(f.page,'ice',6,f.reference),/Native rank rearm gate failed/)
 assert.equal(f.calls(),1)
})
test('cooldown inconsistent with elapsed native time fails even when game clock progresses',async()=>{
 const f=fakePage({breakCooldown:true})
 await assert.rejects(waitForRankRearm(f.page,'ice',6,f.reference),/paid cooldown changed independently/)
})
test('extra paid cast is not hidden by later cooldown readiness',async()=>{
 const f=fakePage({extraCast:true})
 await assert.rejects(waitForRankRearm(f.page,'ice',6,f.reference),/Native rank rearm gate failed/)
})
test('fire still requires native wait and 26 mana, even when book cooldown already zero',async()=>{
 const f=fakePage({id:'fire',start:2,end:2,mana:25,wait:.2,slow:50})
 const r=await waitForRankRearm(f.page,'fire',6,f.reference),last=r.observed.at(-1)
 assert(last.wait<=0&&last.mana>=26);assert(last.time>=2.2)
})

test('unexpected native mode cannot be accepted as cooldown progress',async()=>{
 const f=fakePage({wrongMode:true})
 await assert.rejects(waitForRankRearm(f.page,'ice',6,f.reference),/Native rank rearm gate failed/)
})
test('native deadline expires if fire wait never becomes ready despite advancing clock',async()=>{
 const f=fakePage({id:'fire',start:2,end:2,mana:75,wait:.2,freezeWait:true,slow:50})
 await assert.rejects(waitForRankRearm(f.page,'fire',6,f.reference),/native rearm deadline elapsed without readiness/)
})
test('unexpected mana debit is rejected without requiring another spell count',async()=>{
 const f=fakePage({debit:true})
 await assert.rejects(waitForRankRearm(f.page,'ice',6,f.reference),/unexpected mana debit\/grant/)
})
test('native time regression is rejected even when a later receipt is returned',async()=>{
 const f=fakePage({regress:true})
 await assert.rejects(waitForRankRearm(f.page,'ice',6,f.reference),/native time regressed/)
})
