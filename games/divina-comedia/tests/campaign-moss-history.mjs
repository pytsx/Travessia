// Controlled campaigns, real Game fixed ticks with actual weather API and
// physical regional moisture. No fake humidity, direct gain or actor changes.
// Produces reproducible browser checkpoints (same camera/time comparisons).
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {mossCell,mossCellCenter,createCampaignMossEvolution} from '../src/campaign-moss-evolution.js'
import {prepareCampaignLink} from '../src/campaign-bridge-state.js'
import {habitualSubstrateMoisture,surfaceColonizationWetness,advanceSurfaceColonization} from '@travessia/engine/surface-colonization'
import {performance} from 'node:perf_hooks'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const out=process.env.MOSS_PROOF_DIR??'dist/moss-evolution-proof';mkdirSync(out,{recursive:true})
const seed=Number(process.env.MOSS_SEED??1024);assert(Number.isInteger(seed)&&seed>=0&&seed<0xffffffff)
const initial={...fresh('Prova musgo'),origin:'fire',seeds:{0:seed,1:seed+1}}
const quantiles=a=>{a.sort((x,y)=>x-y);const v=q=>a[Math.min(a.length-1,Math.floor(a.length*q))];return{n:a.length,p50:v(.5),p95:v(.95),p99:v(.99),max:a.at(-1)}}
async function simulate(data,mode,seconds){
 const g=new Game(structuredClone(data),()=>{},{mossEvolutionEnabled:true})
 try{
  const prepared=prepareCampaignLink(g);prepared.next.disposeForestVisit();prepared.next.disposeMotion();g.mode='play';await g.prepareMotion();g.prepareForestVisit();g.climate.set(mode)
  const evo=g.forestVisit?.mossEvolution;assert(evo)
  const benchmark=createCampaignMossEvolution(g,g.forestVisit.manifest,{enabled:true}),all=new Map()
  for(const {source} of g.forestVisit.manifest.trees){const k=mossCell(source.x,source.z);if(k>=0&&!all.has(k)){const {x,z}=mossCellCenter(k),f=g.climate.field,b=f.climatology??f.baseline,h=b?.sampleAt?.(x,z)??{humidity:f.habitatHumidity(x,z),precipitation:f.habitatHumidity(x,z)},soil=habitualSubstrateMoisture(h.humidity,h.precipitation,Math.max(0,1-Math.max(0,g.field.bank(x,z))/12));all.set(k,{x,z,base:surfaceColonizationWetness(h.humidity,h.precipitation,soil),value:1,last:0})}}
  let updated=0,maxVisit=0,maxJump=0,last=null
  const full=[],step=[],batches=[],bytes=new Float32Array(evo.field.factors)
  for(let i=0;i<seconds*60;i++){
   const a=performance.now();g.tick(1/60);const b=performance.now()
   assert.equal(g.mode,'play')
   const r=evo.stats.last
   if(r&&r!==last){last=r;assert.equal(r.failures.length,0);maxVisit=Math.max(maxVisit,r.visited);updated+=r.advanced
    for(let k=0;k<bytes.length;k++){maxJump=Math.max(maxJump,Math.abs(bytes[k]-evo.field.factors[k]));bytes[k]=evo.field.factors[k]}
    // Matched alternative: exact same real region climate/moisture reads
    // and bounded scalar exponential calculation for EVERY current owner.
    // Measures the alternative work count, not historical old runtime.
    const a0=performance.now();const rb=benchmark.step(Math.round((g.weatherEpoch+g.time)*60));batches.push(performance.now()-a0);assert.deepEqual(rb,r)
    const c=performance.now(),region=g.materialRegion
    for(const row of all.values()){const w=region.weatherAt(row),soil=region.coordinator.moisture.moistureAt(row.x+region.originX,row.z+region.originZ);if(w&&Number.isFinite(soil)){row.value=advanceSurfaceColonization(row.value,row.base,surfaceColonizationWetness(w.humidity,w.rain,soil),1);row.last++}}
    full.push(performance.now()-c);step.push(b-a)
   }
  }
  g.save();const saved=structuredClone(g.data)
  assert.equal(saved.mossEvolution.rows.length,all.size);assert.deepEqual(benchmark.checkpoint(),saved.mossEvolution)
  assert(maxVisit<=10&&maxJump<=.0251)
  const rows=saved.mossEvolution.rows;const mean=rows.reduce((s,r)=>s+r[4],0)/rows.length
  return {saved,summary:{seed,mode,seconds,resident:all.size,maxVisit,updated,maxJump,mean,min:Math.min(...rows.map(r=>r[4])),max:Math.max(...rows.map(r=>r[4])),hp:g.p.hp,scheduledBatchMs:quantiles(batches),altAllOwnerWorkMs:quantiles(full),entireFixedTickWithSchedulerMs:quantiles(step)}}
 }finally{g.disposeForestVisit();g.disposeMotion()}
}
const dry=await simulate(initial,'clear',360),wet=await simulate(initial,'storm',360)
assert(wet.summary.mean>dry.summary.mean+.09)
const recovery=await simulate(wet.saved,'clear',360),continued=await simulate(wet.saved,'storm',360)
assert(continued.summary.mean>recovery.summary.mean+.08)
const checkpoints={dry:dry.saved,wet:wet.saved,recovery:recovery.saved,continued:continued.saved}
writeFileSync(out+'/history-checkpoints.json',JSON.stringify(checkpoints))
writeFileSync(out+'/history-receipt.json',JSON.stringify([dry.summary,wet.summary,recovery.summary,continued.summary],null,2))
console.log('Real 4 campaign histories PASS',JSON.stringify([dry.summary,wet.summary,recovery.summary,continued.summary]))
