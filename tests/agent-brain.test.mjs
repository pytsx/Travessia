import test from 'node:test'
import assert from 'node:assert/strict'
import {createAgentBrain,createPerceptionScheduler,agentIntent,awareness,observe} from '@travessia/engine'
const self={x:0,z:0,yaw:0}
test('multi-stimulus copied memory never tracks a hidden target; competition, expiry and coordinate rebase',()=>{
 const brain=createAgentBrain({range:12,halfAngle:1.68,memory:4,capacity:3})
 const target={x:0,z:-8},clear=()=>true
 assert.equal(brain.observe(0,self,target,{clear}).mode,'track')
 target.x=3;target.z=-9
 assert.deepEqual(brain.read(.05).point,{x:0,z:-8})
 assert.equal(brain.observe(.2,self,target,{clear:()=>false}).mode,'investigate')
 assert.deepEqual(brain.read(.2).point,{x:0,z:-8})
 brain.record(.3,{kind:'sound',sourceId:'bell',position:{x:4,z:6},ttl:2,confidence:.6})
 brain.record(.3,{kind:'damage',sourceId:'impact',position:{x:-1,z:0},ttl:1,confidence:1})
 assert.equal(brain.read(.3).stimulus.kind,'damage')
 const snap=brain.snapshot(.8)
 assert.equal(snap.length,3)
 assert.equal(snap.find(x=>x.kind==='damage').strength,.5)
 snap[0].position.z=999
 assert.notEqual(brain.snapshot(.8)[0].position.z,999)
 brain.translate(0,50)
 assert.deepEqual(brain.read(.8).point,{x:-1,z:50})
 assert.equal(brain.read(1.31).stimulus.kind,'sound')
 assert.deepEqual(brain.read(1.31).point,{x:4,z:56})
 assert.equal(brain.read(2.31).stimulus.kind,'vision')
 assert.equal(brain.read(4).mode,'idle')
 assert.equal(brain.read(4).point,null)
 assert.throws(()=>brain.read(3.99),RangeError)
})
test('ordinary sight, noise and memory retain legacy timing and position when no budget is exceeded',()=>{
 const brain=createAgentBrain({range:12,halfAngle:1.68,memory:4})
 const prior=awareness({range:12,halfAngle:1.68,memory:4}),scheduler=createPerceptionScheduler({budget:8})
 let oldRays=0,newRays=0
 for(let i=0;i<600;i++){
  const t=i/60,target={x:Math.sin(i*.01),z:i<120?-7:i<240?-6:22}
  const noise=i>=120&&i<180?10:0,visible=i<120
  const clear=()=>{oldRays++;return visible}
  const mode=observe(prior,t,self,target,{noise,clear})
  const due=scheduler.select(t,[{id:'a',dueAt:brain.next}]).has('a')
  const now=due?brain.observe(t,self,target,{noise,clear:()=>{newRays++;return visible}}):brain.read(t)
  assert.equal(now.mode,mode,'mode at tick '+i)
  if(mode!=='idle')assert.deepEqual(now.point,prior.point)
 }
 assert.equal(newRays,oldRays)
})
test('bounded scheduler is deterministic with stable ordering, urgent and regular progress',()=>{
 const run=(reverse=false)=>{
  const scheduler=createPerceptionScheduler({budget:3}),requests=Array.from({length:18},(_,i)=>({id:String(i).padStart(2,'0'),dueAt:0,urgent:i<8})),counts=new Map(),order=[]
  for(let i=0;i<60;i++){
   const t=i/60,items=reverse?[...requests].reverse():requests
   const selected=scheduler.select(t,items);assert.ok(selected.size<=3)
   order.push([...selected])
   for(const a of requests)if(selected.has(a.id)){counts.set(a.id,(counts.get(a.id)||0)+1);a.dueAt=t+.05}
  }
  assert.equal(counts.size,18)
  assert.ok([...counts.values()].every(n=>n>0))
  assert.equal(scheduler.stats().granted,180)
  return order
 }
 assert.deepEqual(run(),run(true))
 assert.throws(()=>createPerceptionScheduler({budget:1}).select(0,[{id:'a',dueAt:0},{id:'a',dueAt:0}]),RangeError)
})
test('intent is a pure proposal: commit wins and memory cannot authorize a new attack',()=>{
 const remembered={mode:'investigate',point:{x:2,z:3}}
 assert.equal(agentIntent(remembered,{attack:true,follow:true}).action,'investigate')
 assert.equal(agentIntent(remembered,{committed:true,withdraw:true}).action,'commit')
 assert.equal(agentIntent({mode:'track',point:{x:2,z:3}},{attack:true}).action,'attack')
 assert.equal(agentIntent({mode:'idle',point:null},{patrol:{x:1,z:2}}).action,'patrol')
 assert.equal(agentIntent(remembered,{withdraw:true}).action,'retreat')
 const r=agentIntent(remembered);r.goal.x=999;assert.equal(remembered.point.x,2)
})
test('memory rejects unbounded and malformed stimuli and deterministically evicts oldest facts',()=>{
 const brain=createAgentBrain({capacity:2,memory:2})
 for(let i=0;i<3;i++)brain.record(i,{kind:'sound',sourceId:'s'+i,position:{x:i,z:i},ttl:10})
 assert.deepEqual(brain.snapshot(2).map(s=>s.sourceId),['s1','s2'])
 assert.throws(()=>brain.record(2,{kind:'sound',sourceId:'x',position:{x:NaN,z:0}}),RangeError)
 assert.throws(()=>brain.record(2,{kind:'unknown',sourceId:'x',position:{x:0,z:0}}),RangeError)
 assert.throws(()=>createAgentBrain({capacity:100}),RangeError)
})
