import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareCampaignLink,adoptCampaignLink,completeCampaignFarewell} from '../src/campaign-bridge-state.js'
import {mossCell,mossCellCenter,createCampaignMossEvolution} from '../src/campaign-moss-evolution.js'
import {habitualSubstrateMoisture,advanceSurfaceColonization,surfaceColonizationWetness} from '@travessia/engine/surface-colonization'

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
test('actual Jardim ecology uses authoritative wet/dry histories with bounded work, exact save/reopen, legacy Selva intact',async()=>{
 const dry=await history('clear'),wet=await history('storm')
 console.log('JARDIM ECOLOGY',JSON.stringify([dry.summary,wet.summary]))
 assert(wet.summary.mean>dry.summary.mean+.035)
})
test('actual prepared 4→5 carries same ecology field and pauses unknown traversal; no overlap with physical forest',()=>{
 const g=new Game(base(4));let plan=null,following=null
 try{
  g.mode='play';g.level.taken.push(...g.items.map(x=>x.id));g.items.forEach(x=>x.taken=true);g.level.dead.push(g.mission.bossId);g.level.heard=true;g.mission.refresh()
  g.mode='outro';assert(completeCampaignFarewell(g));assert.equal(g.mossHabitat,null)
  plan=prepareCampaignLink(g);const owner=plan.next.mossHabitat;assert(owner&&owner.stats.resident>10);assert.equal(owner.stats.updates,0)
  const field=owner.field,prior=owner.checkpoint();assert.equal(g.i,4);assert(g.data.levels[5]===undefined)
  g.time=42;adoptCampaignLink(g,plan.next,plan.link)
  assert.equal(g.i,5);assert.equal(g.mossHabitat,owner);assert.equal(g.mossHabitat.field,field);assert.equal(plan.next.mossHabitat,null)
  const now=Math.round((g.weatherEpoch+g.time)*60),paused=owner.checkpoint(now)
  assert(paused.rows.every(r=>r[3]===now&&r[2]===1&&r[4]===1));assert.equal(owner.stats.updates,0)
  // Same actual host adoption of destination terrain/climate and coordinator.
  g.materialRegion=plan.next.materialRegion;g.materialState.activate([g.materialRegion]);g.materialState.visit();g.climate=plan.next.climate;g.field=plan.layout.destination;g.obstacles=plan.next.obstacles
  g.prepareForestVisit();assert.equal(g.mossHabitat,owner)
  following=prepareCampaignLink(g);g.prepareForestVisit();assert.equal(g.mossHabitat,owner)
  g.saveMossEvolution();assert.equal(g.level.mossEvolution.at,now)
  assert.deepEqual(g.data.mossEvolution,{legacy:true});assert.equal(g.forestVisit,null)
 }finally{cleanup(g);if(plan)cleanup(plan.next);if(following)cleanup(following.next)}
})
test('Jardim stage respects disabled flag, normal-only scope, and stale/corrupt per-seed checkpoints',()=>{
 for(const [data,options] of [[base(5),{mossEvolutionEnabled:false}],[{...base(5),free:true},{}],[base(4),{}]]){const g=new Game(data,()=>{},options);try{g.prepareForestVisit();assert.equal(g.mossHabitat,null)}finally{cleanup(g)}}
 const g=new Game(base(5));try{const owner=prepare(g),saved=owner.checkpoint();saved.seed+=1;g.level.mossEvolution=saved;const copy=new Game(structuredClone(g.data));try{const m=prepare(copy);assert(m.field.factors.every(v=>v===1))}finally{cleanup(copy)}}finally{cleanup(g)}
})
