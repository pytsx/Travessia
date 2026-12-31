import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareCampaignLink,adoptCampaignLink,completeCampaignFarewell} from '../src/campaign-bridge-state.js'
import {mossCell,mossCellCenter,createCampaignMossEvolution} from '../src/campaign-moss-evolution.js'
import {habitualSubstrateMoisture,advanceSurfaceColonization,surfaceColonizationWetness} from '@travessia/engine/surface-colonization'

import {mkdirSync,writeFileSync} from 'node:fs'
const base=chapter=>({...fresh('Jardim ecological history'),chapter,origin:'fire',seeds:Object.fromEntries(Array.from({length:8},(_,i)=>[i,1024+i])),choices:{1:2,2:1,5:2},stars:[0],mossEvolution:{legacy:true}})
const cleanup=g=>{g.disposeMotion();g.disposeForestVisit()}
const prepare=g=>{const p=prepareCampaignLink(g);cleanup(p.next);g.prepareForestVisit();return g.mossHabitat}
const mean=a=>a.reduce((n,r)=>n+r[4],0)/a.length
const q=a=>{a.sort((a,b)=>a-b);return {n:a.length,p50:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],max:a.at(-1)}}
async function history(mode,seconds=180){
 const g=new Game(base(5));try{
  const owner=prepare(g);assert(owner&&owner.stats.resident>10&&owner.stats.resident<=256)
  assert.equal(g.forestVisit,null);assert.equal(g.vegetationResponse,null,'no second physical owner')
  g.mode='play';await g.prepareMotion();g.climate.set(mode)
  const region=g.materialRegion,field=g.climate.field,baseline=field.climatology??field.baseline,all=new Map()
  for(const k of owner.roster.split(',').map(Number)){
   const {x,z}=mossCellCenter(k),h=baseline?.sampleAt?.(x,z)??{humidity:field.habitatHumidity(x,z),precipitation:field.habitatHumidity(x,z)},soil=habitualSubstrateMoisture(h.humidity,h.precipitation,Math.max(0,1-Math.max(0,g.field.bank(x,z))/12))
   all.set(k,{x,z,value:1,base:surfaceColonizationWetness(h.humidity,h.precipitation,soil)})
  }
  const rows=g.scenery.filter(s=>s.kind==='tree'||s.kind==='cypress')
  assert.equal(new Set(rows.map(s=>mossCell(s.x,s.z)).filter(k=>k>=0)).size,all.size)
  const benchmark=createCampaignMossEvolution(g,{trees:rows.map(source=>({source}))},{enabled:true}),batch=[],full=[],seen=new Set()
  let prev=null,maxVisit=0,maxJump=0,before=new Float32Array(owner.field.factors)
  for(let i=0;i<seconds*60;i++){
   g.tick(1/60);assert.equal(g.mode,'play')
   const rec=owner.stats.last
   if(rec&&rec!==prev){
    prev=rec;maxVisit=Math.max(maxVisit,rec.visited);assert.equal(rec.failures.length,0);rec.ids.forEach(k=>seen.add(k))
    owner.field.factors.forEach((v,k)=>{maxJump=Math.max(maxJump,Math.abs(v-before[k]));before[k]=v})
    const t=performance.now();assert.deepEqual(benchmark.step(Math.round((g.weatherEpoch+g.time)*60)),rec);batch.push(performance.now()-t)
    const a=performance.now()
    for(const row of all.values()){const w=region.weatherAt(row),soil=region.coordinator.moisture.moistureAt(row.x+region.originX,row.z+region.originZ);if(w&&Number.isFinite(soil))row.value=advanceSurfaceColonization(row.value,row.base,surfaceColonizationWetness(w.humidity,w.rain,soil),1)}
    full.push(performance.now()-a)
   }
  }
  g.save();const saved=structuredClone(g.data),state=saved.levels[5].mossEvolution
  assert.equal(state.rows.length,all.size);assert.equal(seen.size,all.size);assert(maxVisit<=10&&maxJump<=.0251)
  assert.deepEqual(benchmark.checkpoint(),state);assert.deepEqual(saved.mossEvolution,{legacy:true})
  const copy=new Game(saved);try{const reopened=prepare(copy);assert.deepEqual(reopened.checkpoint(),state);assert.deepEqual(reopened.field.factors,owner.field.factors)}finally{cleanup(copy)}
  return {saved,summary:{mode,seconds,trees:rows.length,cells:all.size,maxVisit,maxJump,updates:owner.stats.updates,mean:mean(state.rows),scheduled:q(batch),all:q(full)}}
 }finally{cleanup(g)}
}
const out=process.env.MOSS_PROOF_DIR??'dist/jardim-ecology-proof';mkdirSync(out,{recursive:true})
const dry=await history('clear'),wet=await history('storm')
assert(wet.summary.mean>dry.summary.mean+.035)
writeFileSync(out+'/history-checkpoints.json',JSON.stringify({dry:dry.saved,wet:wet.saved}))
writeFileSync(out+'/history-receipt.json',JSON.stringify([dry.summary,wet.summary],null,2))
console.log('Actual Jardim fixed-step histories PASS',JSON.stringify([dry.summary,wet.summary]))
