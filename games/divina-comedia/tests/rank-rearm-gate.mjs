import assert from 'node:assert/strict'

const step=1/60,sliceGame=.5,sliceWall=20000,transportWall=5000
const ready=(r,id)=>!r.rankQueued&&r.cooldown===0&&(id!=='fire'||r.wait<=0)&&r.mana>=26
function validate(r,expectedSpells){
 assert([r.time,r.cooldown,r.wait,r.mana].every(Number.isFinite)&&r.cooldown>=0&&r.mana>=0&&r.mana<=100,'invalid native rearm receipt')
 assert(r.mode==='play'&&!r.rankQueued&&r.rank===2&&r.spells===expectedSpells,'unexpected world/cast while awaiting paid rank2: '+JSON.stringify(r))
}
function deadline(r,id){
 const required=Math.max(r.cooldown,id==='fire'?Math.max(0,r.wait):0,Math.max(0,26-r.mana)/6.7)
 assert(required<=4+2*step,'unexpected initial rank rearm interval '+JSON.stringify(r))
 return r.time+required+2*step
}

// Serialized once into the existing browser proof. Observe the real tick
// boundary, NOT a competing renderer polling timer. No new simulation step,
// input, state mutation or rendering. Browser clock proves the ORIGINAL 20s
// deadline per 0.5 native seconds independently of transport to the host.
export function armRankRearmProbe({id,expectedSpells,binding}){
 let initial=null,target=null,due=null,previousWall=null,sequence=0,done=false
 function observe(){
  if(done)return
  const g=globalThis.lab?.game
  if(!g)return
  const row={time:g.time,cooldown:g.book.remaining(id,g.time),wait:g.p.wait,mana:g.p.mana,
   mode:g.mode,rankQueued:!!lab.rankQueued,rank:g.book.rank(id),spells:g.data.spells}
  const sourceMs=performance.now()
  const ready=!row.rankQueued&&row.cooldown===0&&(id!=='fire'||row.wait<=0)&&row.mana>=26
  const invalid=row.mode!=='play'||row.rankQueued||row.rank!==2||row.spells!==expectedSpells||
   ![row.time,row.cooldown,row.wait,row.mana].every(Number.isFinite)||row.cooldown<0||row.mana<0||row.mana>100
  const late=previousWall!==null&&sourceMs-previousWall>20000
  if(initial!==null&&!ready&&!invalid&&!late&&row.time<target)return
  const receipt={sequence:sequence++,sourceMs,target,row}
  if(initial===null){
   initial=row
   const required=Math.max(row.cooldown,id==='fire'?Math.max(0,row.wait):0,Math.max(0,26-row.mana)/6.7)
   due=row.time+required+2/60
  }
  previousWall=sourceMs
  done=ready||invalid||late||row.time>=due
  target=Math.min(due,row.time+.5)
  // Binding transport is asynchronous; the real native tick never waits on
  // the host. A failed transport cannot release the paid click.
  void globalThis[binding](receipt).catch(()=>{})
 }
 globalThis.__rankProof.setRearmObserver(observe)
 observe()
}

// Source clock bounds actual simulation progress. Host clock separately
// bounds receipt transport relative to the initial handshake; a delayed poll
// no longer decides validity. No heartbeat or partial progress renews either
// deadline. The 5s transport allowance matches existing rank PNG transport.
export function createRankRearmGate(id,expectedSpells,reference,{
 clock={now:()=>performance.now(),setTimeout,clearTimeout}
}={}){
 assert([reference.time,reference.cooldown,reference.mana].every(Number.isFinite)&&reference.cooldown>=0,'invalid paid release reference')
 const observed=[],transport=[]
 let current=null,due=null,firstSource=null,firstArrival=null,previousSource=null,maxWindows=0,timer=null,hostDeadline=null,finished=false,resolve,reject
 const waiting=new Promise((yes,no)=>{resolve=yes;reject=no})
 // A rejection can occur before the caller has returned from setup.
 waiting.catch(()=>{})
 function finish(error){
  if(finished)return false
  finished=true;clock.clearTimeout(timer)
  if(error)reject(Error('Native rank rearm gate failed: '+JSON.stringify({id,due,observed,transport}),{cause:error}))
  else resolve({id,due,observed,transport})
  return true
 }
 function arm(){
  clock.clearTimeout(timer)
  hostDeadline=clock.now()+sliceWall+transportWall
  timer=clock.setTimeout(()=>finish(Error('native rearm receipt watchdog (no milestone delivered)')),sliceWall+transportWall)
 }
 function conserved(r){
  const elapsed=r.time-reference.time
  assert(elapsed>=0,'native time regressed before paid release')
  assert(Math.abs(r.cooldown-Math.max(0,reference.cooldown-elapsed))<1e-7,
   'paid cooldown changed independently of native time: '+JSON.stringify({reference,r}))
  assert(Math.abs(r.mana-Math.min(100,reference.mana+elapsed*6.7))<1e-7,
   'unexpected mana debit/grant during rank rearm: '+JSON.stringify({reference,r}))
 }
 function observe(receipt){
  if(finished)return false
  try{
   const {sequence,sourceMs,target,row:r}=receipt,arrival=clock.now()
   transport.push({sequence,sourceMs,target,arrival})
   assert(arrival<=hostDeadline,'native rearm receipt arrived after host watchdog')
   assert.equal(sequence,observed.length,'nonsequential native rearm milestone')
   assert(Number.isFinite(sourceMs)&&sourceMs>=0,'invalid browser receipt clock')
   observed.push(r);validate(r,expectedSpells);conserved(r)
   if(current===null){
    assert.equal(target,null,'initial rearm receipt target')
    firstSource=sourceMs;firstArrival=arrival
    due=deadline(r,id);maxWindows=Math.ceil((due-r.time)/sliceGame)+1
   }else{
    assert.equal(target,Math.min(due,current.time+sliceGame),'unexpected native milestone target')
    assert(sourceMs>=previousSource,'browser rearm clock regressed')
    assert(sourceMs-previousSource<=sliceWall,'native rearm cadence exceeded original 20s milestone')
    assert(arrival-firstArrival-(sourceMs-firstSource)<=transportWall,'native rearm transport delay exceeded separate 5s budget')
    assert(r.time>current.time,'native time regressed or did not progress at rearm receipt')
    assert(ready(r,id)||r.time>=target,'partial rearm progress cannot renew deadline')
    assert(sequence<=maxWindows+1,'bounded rank rearm progress exhausted')
   }
   previousSource=sourceMs;current=r
   if(ready(r,id))return finish()
   assert(r.time<due,'native rearm deadline elapsed without readiness')
   arm();return true
  }catch(error){return finish(error)}
 }
 arm()
 return {observe,wait:()=>waiting,fail:finish,active:()=>!finished}
}

export async function waitForRankRearm(page,id,expectedSpells,reference,binding){
 const host=createRankRearmGate(id,expectedSpells,reference)
 try{
  // Start the watchdog BEFORE requesting renderer execution. Never await a
  // polling/timer result to release the click; only complete valid receipts.
  void page.exposeFunction(binding,row=>host.observe(row))
   .then(()=>host.active()&&page.evaluate(armRankRearmProbe,{id,expectedSpells,binding}))
   .catch(error=>host.fail(error))
  return await host.wait()
 }catch(error){host.fail(error);throw error}
}
