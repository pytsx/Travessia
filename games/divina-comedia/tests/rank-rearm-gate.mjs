import assert from 'node:assert/strict'

const step=1/60,sliceGame=.5,sliceWall=20000
// Serialized into the browser by Playwright: read-only, no extra tick or
// mutation. A progress receipt is admitted only at the requested native
// time, the original readiness predicate, or a state that must fail.
export function readRankGate({id,target,expectedSpells}){
 const g=globalThis.lab?.game
 if(!g)return null
 const row={time:g.time,cooldown:g.book.remaining(id,g.time),wait:g.p.wait,mana:g.p.mana,
  mode:g.mode,rankQueued:!!lab.rankQueued,rank:g.book.rank(id),spells:g.data.spells}
 const ready=!row.rankQueued&&row.cooldown===0&&(id!=='fire'||row.wait<=0)&&row.mana>=26
 const invalid=row.mode!=='play'||row.rankQueued||row.rank!==2||row.spells!==expectedSpells
 return target===null||ready||invalid||row.time>=target?row:null
}
const ready=(r,id)=>!r.rankQueued&&r.cooldown===0&&(id!=='fire'||r.wait<=0)&&r.mana>=26
function validate(r,expectedSpells){
 assert([r.time,r.cooldown,r.wait,r.mana].every(Number.isFinite)&&r.cooldown>=0&&r.mana>=0&&r.mana<=100,'invalid native rearm receipt')
 assert(r.mode==='play'&&!r.rankQueued&&r.rank===2&&r.spells===expectedSpells,'unexpected world/cast while awaiting paid rank2: '+JSON.stringify(r))
}
// Windows #490 delivered all six PNGs and progressed to 5.15s, still
// short of the real 5.2s cooldown at the 90s wall watchdog. Bound each
// half-second of required native simulation at 20s (40x slowdown), not
// one combined render-load wall timeout. Native deadline is derived once;
// inconsistent cooldown, extra cast or missing progress remains a failure.
export async function waitForRankRearm(page,id,expectedSpells,reference){
 const observed=[]
 async function read(target){
  let handle
  try{
   handle=await page.waitForFunction(readRankGate,{id,target,expectedSpells},{polling:100,timeout:sliceWall})
   const r=await handle.jsonValue()
   observed.push(r);validate(r,expectedSpells);return r
  }catch(error){
   throw Error('Native rank rearm gate failed: '+JSON.stringify({id,target,observed}),{cause:error})
  }finally{await handle?.dispose()}
 }
 assert([reference.time,reference.cooldown,reference.mana].every(Number.isFinite)&&reference.cooldown>=0,'invalid paid release reference')
 function conserved(r){
  const elapsed=r.time-reference.time
  assert(elapsed>=0,'native time regressed before paid release')
  assert(Math.abs(r.cooldown-Math.max(0,reference.cooldown-elapsed))<1e-7,
   'paid cooldown changed independently of native time: '+JSON.stringify({reference,r}))
  assert(Math.abs(r.mana-Math.min(100,reference.mana+elapsed*6.7))<1e-7,
   'unexpected mana debit/grant during rank rearm: '+JSON.stringify({reference,r}))
 }
 const initial=await read(null);conserved(initial)
 // Existing rules: 6.7 mana/s and fixed 60Hz. Preserve the original 26
 // mana requirement for both gifts. The +2 ticks cover float boundary
 // crossing, not additional cooldown or an altered game-clock rule.
 const required=Math.max(initial.cooldown,id==='fire'?Math.max(0,initial.wait):0,
  Math.max(0,26-initial.mana)/6.7)
 assert(required<=4+2*step,'unexpected initial rank rearm interval '+JSON.stringify(initial))
 const due=initial.time+required+2*step,maxWindows=Math.ceil((due-initial.time)/sliceGame)+1
 let current=initial
 for(let i=0;i<=maxWindows;i++){
  if(ready(current,id))return {id,due,observed}
  assert(current.time<due,'native rearm deadline elapsed without readiness: '+JSON.stringify({due,observed}))
  const next=await read(Math.min(due,current.time+sliceGame))
  assert(next.time>current.time,'native time regressed or did not progress at rearm receipt')
  conserved(next)
  current=next
 }
 throw Error('bounded rank rearm progress exhausted: '+JSON.stringify({due,observed}))
}
