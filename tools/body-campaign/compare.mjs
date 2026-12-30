// Compare receipts from the Selva checkpoint and the normal paid primary action.
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
const read=(dir,name)=>readFileSync(dir+'/'+name)
const readGame=dir=>JSON.parse(read(dir,'07-dizimo-body.json'))
function summary(dir){
  const game=readGame(dir)
  const {samples,initialHp,paid}=game
  const trace=JSON.parse(gunzipSync(read(dir,'loads.json.gz'))).filter(r=>r.id===game.selected+1)
  const active=samples.filter(s=>s.receipt?.joints)
  const first=active[0].tick
  assert.equal(active.length,trace.length)
  const back=samples.find(s=>s.adoption.accepted)
  const walk=samples.find(s=>s.tick>back?.tick&&s.kcc===1&&s.moving>.1)
  const moves=samples.filter(s=>s.tick>=walk?.tick&&s.kcc===1&&s.moving>.1)
  const patrol=moves.filter(s=>s.patrol==='patrol')
  const distance=moves.reduce((n,s)=>n+Math.hypot(s.pos[0]-samples[s.tick-1].pos[0],s.pos[1]-samples[s.tick-1].pos[1]),0)
  assert.equal(paid.cost,12)
  assert.equal(paid.projectiles,1)
  assert.equal(initialHp-active[0].hp,paid.damage)
  assert.ok(active.every(s=>s.receipt.owner==='rapier'&&s.receipt.joints===14&&s.receipt.impacts===1&&!s.kcc&&!s.depth))
  assert.ok(samples.every(s=>s.kcc+s.adoption.attempts<=1))
  const add=(arr,n)=>arr.map((x,i)=>x+n[i])
  const common={untilTick:670,assist:0,feet:{}},diagnostic={transfer:0,missed:{},minTrail:Infinity,stable:0,clearance:[]}
  const aux={},ground={},ext=[],slip=[],events=[]
  let peakHead=0,head=0,total=0,stage
  for(const [i,f] of trace.entries()){
    const t=i+first,r=samples[t].receipt
    const d=f.decision
    if(d?.sweep) (diagnostic.pivot??=[]).push({t,...d.sweep})
    if(d?.clearance)diagnostic.clearance.push([t,d.clearance.pass])
    if(d?.balance)diagnostic.stable=Math.max(diagnostic.stable,d.balance.stable)
    if(d?.transfer){
      diagnostic.transfer++
      const w=d.transfer
      if(t===412||r.control.stage==='extend')diagnostic[t]=w
      for(const [k,ok] of Object.entries(w.gates))if(!ok)diagnostic.missed[k]=(diagnostic.missed[k]??0)+1
      if(w.feet===2&&!w.low)diagnostic.minTrail=Math.min(diagnostic.minTrail,w.trailAtLoad)
    }
    for(const p of f.impulses){
      if(p.origin==='impact'){ext.push(Math.hypot(...p.linear));continue}
      const x=aux[p.origin]??={sum:0,vector:[0,0,0]}
      x.sum+=Math.hypot(...p.direct)
      total+=Math.hypot(...p.direct)
      if(t<=common.untilTick)common.assist+=Math.hypot(...p.direct)
      x.vector=add(x.vector,p.direct)
      assert.equal(Math.hypot(...p.linear),0)
    }
    const loads={}
    for(const p of f.patches){
      const up=p.ns*p.normal.y
      if(p.role==='head'){head+=p.ns;peakHead=Math.max(peakHead,p.ns)}
      if(up>0){
        loads[p.id]=(loads[p.id]??0)+up
        if(t<=common.untilTick&&p.role==='sole'){
          const foot=common.feet[p.id]??={up:0,speed:0,peak:0,first:t}
          foot.up+=up
          foot.speed+=up*p.slip
          foot.peak=Math.max(foot.peak,p.slip)
        }
        ground[p.id]=(ground[p.id]??0)+up
      }
    }
    for(const w of Object.values(f.skin))if(w?.slip!=null)slip.push(1000*w.slip)
    const key=r.control.stage+(r.control.lead??'')
    if(stage!==key||r.phase==='controlled'){
      stage=key
      events.push({t,phase:r.phase,stage:r.control.stage,lead:r.control.lead,margin:r.margin,tilt:r.tilt,loads})
    }
  }
  assert.equal(ext.length,1)
  assert.ok(Math.abs(ext[0]-110.56)<1e-4)
  const max=fn=>Math.max(...trace.map(fn))
  const maxLeg=max(x=>x.legMm)
  for(const foot of Object.values(common.feet))foot.speed/=foot.up
  return {first,ext,common,diagnostic,patrol:{first:patrol[0]?.tick,ticks:patrol.length},controlled:active.find(s=>s.receipt.phase==='controlled')?.tick,back:back?.tick,walk:walk?.tick,speed:walk?.moving,movingTicks:moves.length,distance,
    adopts:samples.reduce((n,s)=>n+s.adoption.accepted,0),water:Math.max(...active.map(s=>s.depth)),
    allMm:1000*max(x=>x.pen),riseMm:1000*active.at(-1).receipt.peakRecoveryPenetration,anchorMm:1000*max(x=>x.gap),
    legsMm:max(x=>x.legMm),legsPeakTick:first+trace.findIndex(x=>x.legMm===maxLeg),
    legsSinceDecisionMm:Math.max(...trace.slice(412-first).map(x=>x.legMm)),
    peakHead,head,aux,total,ground,slip:{n:slip.length,max:Math.max(0,...slip)},events}
}
const [p,q]=process.argv.slice(2),a=readGame(p),b=readGame(q)
assert.deepEqual(a.paid,b.paid)
assert.equal(a.selected,100)
assert.equal(b.selected,a.selected)
assert.equal(a.samples.length,1020)
assert.equal(b.samples.length,a.samples.length)
assert.equal(a.rosterIntact,b.rosterIntact)
assert.deepEqual(a.roster,b.roster)
if(b.rosterIntact){
  assert.ok(a.withdraw&&b.withdraw&&a.friends===b.friends&&b.friends>0)
  assert.deepEqual(a.samples.map(s=>s.player),b.samples.map(s=>s.player))
  assert.deepEqual(a.samples.map(s=>s.hp),b.samples.map(s=>s.hp))
  assert.deepEqual(a.cameras,b.cameras)
}
// After the renewed attack the game's first-person response changes the view.
assert.equal(a.cameras.length,b.cameras.length)
assert.deepEqual(a.cameras.filter(r=>r[0]<768),b.cameras.filter(r=>r[0]<768))
// Matrix products in the sampled Three rig may differ in the last double bits.
function geometry(x,y){
  if(Array.isArray(x)){
    assert.equal(x.length,y.length)
    x.forEach((v,i)=>geometry(v,y[i]))
  }else if(typeof x==='number')assert.ok(Math.abs(x-y)<1e-12)
  else assert.equal(x,y)
}
let maxOriginError=0
for(let j=0;j<412;j++){
  const pick=g=>{
    const {receipt:r,hp,kcc}=g.samples[j]
    return [hp,kcc,r?.phase,r?.velocity,r?.margin]
  }
  assert.deepEqual(pick(a),pick(b))
  for(const field of ['center','tilt']){
    const value=g=>g.samples[j].receipt?.joints?g.samples[j].receipt[field]:null
    geometry(value(a),value(b))
  }
  // Presentation origin is reconstructed from the rig in JS doubles.
  // Track last-bit drift with the same bound as the other transforms.
  const x=a.samples[j].pos,y=b.samples[j].pos
  geometry(x,y)
  maxOriginError=Math.max(maxOriginError,...x.map((v,i)=>Math.abs(v-y[i])))
  geometry(a.samples[j].receipt?.gap,b.samples[j].receipt?.gap)
}
for(const k of ['joints','parent'])geometry(a.witness.acquisition.pose[k],b.witness.acquisition.pose[k])
const before=summary(p),after=summary(q)
const cameraPairs=a.cameras.filter((r,i)=>r.every((x,j)=>x===b.cameras[i][j])).length
const context={maxOriginError,friends:b.friends,withdraw:b.withdraw,cameraPairs,frames:b.cameras.length,
  hp:b.samples.filter((s,i)=>s.hp!==b.samples[i-1]?.hp).map(s=>[s.tick,s.hp])}
console.log(JSON.stringify({context,before,after},null,2))
if(b.withdraw)assert.ok(after.patrol.ticks>=120)
if(after.diagnostic.transfer){
  const {pivot,stable}=after.diagnostic
  assert.equal(stable,12)
  assert.equal(before.diagnostic.missed.forward,before.diagnostic.transfer)
  assert.equal(pivot[1].lost,false)
  assert.equal(pivot[1].other,true)
  assert.ok(pivot[1].held<pivot[1].latency)
  assert.ok(b.samples.every(s=>!s.receipt?.armActive))
  assert.ok(after.diagnostic.clearance.every(([,ok])=>ok))
  assert.ok(Object.values(after.diagnostic[after.events.find(e=>e.stage==='extend').t].gates).every(Boolean))
  assert.ok(before.diagnostic.transfer>after.diagnostic.transfer)
}
assert.ok(!before.back&&after.back>after.controlled&&after.walk>after.back&&after.distance>1&&after.adopts===1)
assert.ok(after.riseMm<before.riseMm&&after.allMm<=before.allMm&&after.anchorMm<=before.anchorMm)
// Up to t411, the skeleton is shared. Vertex distances inherit the
// last bits of JS reconstruction. After the decision require no increase.
assert.equal(after.legsPeakTick,before.legsPeakTick)
assert.ok(after.legsPeakTick<412)
geometry(after.legsMm/1000,before.legsMm/1000)
assert.ok(after.legsSinceDecisionMm<=before.legsSinceDecisionMm)
assert.ok(after.common.assist<before.common.assist)
for(const [id,stats] of Object.entries(after.common.feet)){
  assert.ok(stats.peak<=before.common.feet[id].peak)
}
assert.ok(after.total<before.total&&after.head<=before.head&&after.peakHead<=before.peakHead)
