// Host-independent bookkeeping benchmark. No WebGL or gameplay workload.
// GC heap deltas are estimates; serialized checkpoint length and resident
// count are exact. Run: node --expose-gc tools/environment-scheduler-benchmark.mjs
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {createEnvironmentalScheduler} from '@travessia/engine/environment-scheduler'
const quantile=(a,p)=>a.slice().sort((x,y)=>x-y)[Math.ceil(a.length*p)-1]
function one(total,resident){
 const world=Array.from({length:total},(_,i)=>({id:'entity/'+i,last:0,value:0}))
 global.gc?.();const before=process.memoryUsage().heapUsed
 let calls=0
 const s=createEnvironmentalScheduler({seed:4172,budget:10,intervalTicks:6,residentLimit:resident,
  readTick:v=>v.last,advance:(v,c)=>{v.last=c.toTick;v.value+=c.elapsedTicks;calls++}})
 for(let k=0;k<resident/10;k++)s.replaceChunk('chunk/'+k,world.slice(k*10,k*10+10).map(value=>({id:value.id,value})))
 global.gc?.();const registeredHeap=process.memoryUsage().heapUsed-before
 const firstStart=performance.now(),first=s.step(6),firstElapsed=performance.now()-firstStart
 assert.equal(first.visited,10)
 global.gc?.();const activeHeap=process.memoryUsage().heapUsed-before
 const checkpointBytes=new TextEncoder().encode(JSON.stringify(s.checkpoint())).length
 const frames=[firstElapsed],startFrames=[firstElapsed],batchFrames=[],cycles=10,steps=cycles*Math.ceil(resident/10)
 for(let t=2;t<=steps;t++){
  const start=performance.now(),r=s.step(t*6),elapsed=performance.now()-start
  assert.equal(r.visited,10);frames.push(elapsed)
  ;((t-1)%Math.ceil(resident/10)===0?startFrames:batchFrames).push(elapsed)
 }
 assert.equal(calls,steps*10);assert.equal(s.resident,resident)
 assert(world.slice(resident).every(v=>v.last===0&&v.value===0))
 const summary=a=>({p50Ms:quantile(a,.5),p95Ms:quantile(a,.95),p99Ms:quantile(a,.99),maxMs:Math.max(...a)})
 return {total,resident,visitsPerTick:10,ticks:steps,cycleTicks:Math.ceil(resident/10)*6,delayBoundTicks:s.maxDelayTicks,
  heapRegisteredBytesEstimate:registeredHeap,heapActiveBytesEstimate:activeHeap,checkpointBytes,
  all:summary(frames),cycleStart:summary(startFrames),remaining:summary(batchFrames)}
}
one(1000,100) // discard JIT warm-up
for(const [total,resident] of [[100,100],[1000,100],[10000,100],[1000,1000],[10000,10000]])console.log(JSON.stringify(one(total,resident)))
