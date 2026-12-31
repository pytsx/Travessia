// Native Rapier CPU route and actual climate callbacks, no pose/clock edits.
// Long absence is simulated by genuine 60Hz fixed world.step.
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {farm,advanceBed,yieldOf} from '../src/farming.js'
import {prepareEnvironmentalGarden,environmentSeed as seed} from './environment-reference.mjs'
const initial=await prepareEnvironmentalGarden(),g=await farm(initial,{environmentalSchedule:true}),w=g.world
const rows=[],zero=[]
function env(){
 const before=w.data.beds.map(b=>b.last),start=performance.now(),r=g.stepEnvironment(),ms=performance.now()-start
 if(!r)return
 const deltas=w.data.beds.map((b,i)=>b.last-before[i])
 assert(r.visited<=10&&r.failures.length===0)
 assert(deltas.every(n=>n>=0&&n<=600))
 assert(deltas.filter(n=>n>0).length<=10)
 ;(r.resident?rows:zero).push({tick:w.data.tick,visited:r.visited,advanced:r.advanced,ms,maxOwnerDelta:Math.max(...deltas),resident:r.resident})
}
async function step(dx=0,dz=0){
 w.update();g.syncBuildings();if(w.backlog)await g.settle();env()
 if(!w.step(dx,dz)){await g.settle();assert(w.step(dx,dz))}
 env()
}
async function go(x){
 for(let i=0;i<1200;i++){
  const dx=x-w.player.x
  if(Math.abs(dx)<.055){await g.settle();env();return}
  await step(Math.sign(dx)*Math.min(.052,Math.abs(dx)))
 }
 assert.fail('native route blocked')
}
const p=(a,q)=>a.slice().sort((x,y)=>x-y)[Math.ceil(a.length*q)-1]
try{
 await g.settle();const planted=w.data.beds.find(b=>b.x===2.25&&b.z===2.25)
 g.tend(planted,'sow')
 await go(18.6);assert(!w.active.has('0,0'))
 const awayTick=w.data.tick,away=structuredClone(w.data.beds)
 const awayIndex=rows.length
 // No rendering cadence adjustment, no fake wall or fixed tick changes.
 for(let i=0;i<36000;i++){
  if(i%18===0){w.update();g.syncBuildings();env()}
  assert(w.step(0,0));env()
 }
 assert.deepEqual(w.data.beds,away);assert(!w.active.has('0,0'))
 assert(zero.length>5900&&zero.every(q=>q.visited===0))
 await go(3)
 assert(w.active.has('0,0'))
 const returnedTick=w.data.tick,backlog=w.data.beds.filter(b=>b.last<Math.floor(returnedTick/60)*60).length
 assert(backlog>0,'long absence must not be drained by one visit')
 const returnRows=rows.slice(awayIndex)
 assert(returnRows.some(r=>r.maxOwnerDelta===600))
 const expected=structuredClone(away.find(b=>b.x===planted.x&&b.z===planted.z))
 advanceBed(seed,expected,w.data.tick,w.data.climatology)
 assert.equal(expected.growth,1);const predictedYield=yieldOf(expected)
 const actionStart=performance.now(),result=w.atomic(()=>g.tend(planted)),actionMs=performance.now()-actionStart
 assert.deepEqual(result,{action:'harvest',yield:predictedYield});assert.equal(w.data.harvests,1)
 const replayStart=w.data.tick
 for(let i=0;i<2400;i++){
  const due=Math.floor(w.data.tick/60)*60
  if(w.data.beds.every(b=>b.last>=due))break
  await step()
 }
 const last=Math.floor(w.data.tick/60)*60
 assert(w.data.beds.every(b=>b.last===last),'bounded backlog must drain under sustained residence')
 for(const b of w.data.beds)if(b!==planted){
  const oracle=structuredClone(away.find(v=>v.x===b.x&&v.z===b.z))
  advanceBed(seed,oracle,last,w.data.climatology)
  assert.deepEqual(b,oracle)
 }
 const catchup=rows.slice(awayIndex).filter(r=>r.maxOwnerDelta>=60).map(r=>r.ms)
 const report={garden:w.data.beds.length,absenceTicks:36000,awayTick,returnedTick,backlogOnReturn:backlog,
  callbackBatches:catchup.length,maxOwners:Math.max(...rows.map(r=>r.visited)),maxHistoricalTicks:Math.max(...rows.map(r=>r.maxOwnerDelta)),
  p50Ms:p(catchup,.5),p95Ms:p(catchup,.95),p99Ms:p(catchup,.99),maxMs:Math.max(...catchup),
  emptyBatches:zero.length,emptyP95Ms:p(zero.map(r=>r.ms),.95),drainTicks:w.data.tick-replayStart,
  criticalHarvest:{predictedYield,actual:result.yield,actionMs},replayExact:true}
 console.log('REAL CLIMATE BATCHES',JSON.stringify(report))
}finally{w.dispose()}
