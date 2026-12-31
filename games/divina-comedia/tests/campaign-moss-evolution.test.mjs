import test from 'node:test'
import assert from 'node:assert/strict'
import {createCampaignMossEvolution,mossCell,relaxColonization} from '../src/campaign-moss-evolution.js'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareCampaignLink} from '../src/campaign-bridge-state.js'
import {campaignForestManifest} from '../src/campaign-forest.js'
import {terrainMoistureProjection} from '../../../engine/src/terrain-moisture-projection.js'
const fixture=(state={h:.9,m:.9},saved=null,start=0)=>{
 const trees=Array.from({length:100},(_,i)=>({source:{x:-75+i%10*10,z:-75+Math.floor(i/10)*10}}))
 const game={i:0,seed:17,weatherEpoch:0,time:start/60,data:{mossEvolution:saved},field:{bank:()=>20},materialRegion:{originX:0,originZ:0,weatherAt:()=>state.weatherMissing?undefined:({humidity:state.h,rain:state.m}),coordinator:{moisture:{moistureAt:()=>state.soilMissing?undefined:state.m}}},climate:{field:{climatology:{sampleAt:()=>({humidity:.5,precipitation:.5})}}}}
 const model=createCampaignMossEvolution(game,{trees},{enabled:true})
 return {game,model,trees}
}
test('100 real roster cells, 10 per second, deterministic wet growth/dry regression, missing grid neutral',()=>{
 const state={h:.9,m:.9},{model}=fixture(state),seen=[]
 for(let t=60;t<=600;t+=60){const r=model.step(t);assert.equal(r.visited,10);assert.equal(r.failures.length,0);seen.push(...r.ids);assert.equal(model.step(t),null)}
 assert.equal(new Set(seen).size,100)
 assert.equal(model.stats.updates,100)
 const idx=mossCell(-75,-75),first=model.field.factors[idx]
 assert(first>1&&first<1.04)
 assert.equal(model.field.factors[mossCell(75,75)],1)
 assert.equal(mossCell(80,0),-1);assert.equal(mossCell(-80,-80),0)
 for(let t=660;t<=7200;t+=60)model.step(t)
 const wet=model.field.factors[idx];assert(wet>first)
 state.h=.05;state.m=.05
 for(let t=7260;t<=21600;t+=60)model.step(t)
 assert(model.field.factors[idx]<wet&&model.field.factors[idx]>=.65)
 assert.equal(relaxColonization(1,1.35,7200),1.175)
})
test('checkpoint exact mid-cycle, absent climate preserves gain and resumes only on duty, corrupt save safe',()=>{
 const state={h:.9,m:.9},{model}=fixture(state)
 for(let t=60;t<=12000;t+=60)model.step(t)
 const checkpoint=model.checkpoint(12000),copy=fixture(state,checkpoint,12000).model
 for(let t=12060;t<=12600;t+=60){assert.deepEqual(copy.step(t),model.step(t))}
 assert.deepEqual(copy.checkpoint(12600),model.checkpoint(12600))
 const later=fixture(state,checkpoint,36000).model
 assert.deepEqual(Array.from(later.field.factors),Array.from(fixture(state,checkpoint,12000).model.field.factors))
 const receipt=later.step(36000);assert.equal(receipt.visited,10);assert.equal(receipt.failures.length,0)
 const prev=fixture(state,checkpoint,12000).model.field.factors
 assert.deepEqual(Array.from(later.field.factors),Array.from(prev))
 const resumed=later.step(36060);assert.equal(resumed.visited,10);let changed=0;later.field.factors.forEach((v,i)=>{if(v!==prev[i]){changed++;assert(Math.abs(v-prev[i])<=.0251)}});assert(changed>0&&changed<=10)
 const corrupted=structuredClone(checkpoint);corrupted.rows[0][2]=4
 assert(fixture(state,corrupted,12000).model.field.factors.every(v=>v===1))
})
test('actual normal Selva weather and material source, no invented cost saving from optical projection',async()=>{
 const g=new Game({...fresh('Moss proof'),origin:'fire',seeds:{0:1024,1:1025}})
 try{
  g.mode='play';g.time=205;g.climate.update(205,g.p.x,g.p.z,205);await g.prepareMotion()
  const manifest=campaignForestManifest({field:g.field,seed:g.seed,chapter:g.i,scenery:g.scenery,obstacles:g.obstacles})
  const model=createCampaignMossEvolution(g,manifest,{enabled:true})
  assert(model&&model.stats.resident>10&&model.stats.resident<=256)
  const region=g.materialRegion,projection=terrainMoistureProjection({bounds:region.bounds,originX:region.originX,originZ:region.originZ}),p=[],duplicates=[],batch=[]
  let prior=-1
  for(let i=0;i<900;i++){
   g.tick(1/60)
   const now=Math.round((g.weatherEpoch+g.time)*60),revision=g.materialState.moisture.revision,a=performance.now()
   assert(projection.update(g.materialState.moisture));(revision!==prior?p:duplicates).push(performance.now()-a);prior=revision
   const b=performance.now(),r=model.step(now);if(r){batch.push(performance.now()-b);assert(r.visited<=10&&r.failures.length===0)}
  }
  const changes=Array.from(model.field.factors).filter(v=>v!==1)
  assert(changes.length>10&&model.stats.updates>10)
  const q=a=>{a.sort((x,y)=>x-y);return {n:a.length,p50:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],p99:a[Math.floor(a.length*.99)],max:a.at(-1)}}
  console.log('moss real authority',JSON.stringify({trees:manifest.trees.length,cells:model.stats.resident,changes:changes.length,min:Math.min(...changes),max:Math.max(...changes),updates:model.stats.updates,R8:projection.stats,project:q(p),duplicate:q(duplicates),batch:q(batch)}))
  projection.dispose()
 }finally{g.disposeMotion();g.disposeForestVisit()}
})

test('real bridge mouth reauthoring preserves intersection of canonical cells and neutral new cells',()=>{
 const g=new Game({...fresh('Moss mouth'),origin:'fire',seeds:{0:1024,1:1025}},()=>{},{mossEvolutionEnabled:true})
 try{
  g.mode='play';const before=g.prepareForestVisit().mossEvolution
  for(let i=0;i<720;i++)g.tick(1/60)
  g.save();const saved=structuredClone(g.data),original=new Map(saved.mossEvolution.rows.map(r=>[r[0],r[4]]))
  const copy=new Game(saved,()=>{},{mossEvolutionEnabled:true})
  try{
   const plan=prepareCampaignLink(copy);plan.next.disposeForestVisit();plan.next.disposeMotion()
   const after=copy.prepareForestVisit().mossEvolution
   assert(after.stats.resident<before.stats.resident)
   const newRows=after.checkpoint().rows
   assert(newRows.some(r=>original.get(r[0])!==1))
   for(const r of newRows)assert.equal(r[4],original.get(r[0])??1)
  }finally{copy.disposeMotion();copy.disposeForestVisit()}
 }finally{g.disposeMotion();g.disposeForestVisit()}
})

test('missing regional weather or soil consumes observed clock without retrospective growth',()=>{
 const state={h:.9,m:.9},{model}=fixture(state)
 for(let t=60;t<=6000;t+=60)model.step(t)
 const before=new Map(model.checkpoint(6000).rows.map(r=>[r[0],r]))
 state.weatherMissing=true
 for(let t=6060;t<=6600;t+=60)model.step(t)
 const noWeather=model.checkpoint(6600).rows
 assert(noWeather.every(r=>r[1]>before.get(r[0])[1]&&r[2]===before.get(r[0])[2]&&r[4]===before.get(r[0])[4]))
 state.weatherMissing=false;state.soilMissing=true
 for(let t=6660;t<=7200;t+=60)model.step(t)
 const noSoil=new Map(model.checkpoint(7200).rows.map(r=>[r[0],r]))
 assert([...noSoil.values()].every(r=>r[1]>6600&&r[2]===before.get(r[0])[2]&&r[4]===before.get(r[0])[4]))
 state.soilMissing=false
 for(let t=7260;t<=7800;t+=60)model.step(t)
 for(const r of model.checkpoint(7800).rows){
  const old=noSoil.get(r[0]);assert(Math.abs(r[2]-relaxColonization(old[2],1.35,r[1]-old[1]))<1e-12)
  assert(r[2]>old[2])
 }
})
test('bridge pause advances elapsed boundary in O(1), same owner and checkpoint resume without historical gain',()=>{
 const state={h:.9,m:.9},{model}=fixture(state)
 for(let t=60;t<=6000;t+=60)model.step(t)
 const before=model.checkpoint(6000),updates=model.stats.updates
 model.pause(12000);model.pause(36000)
 const paused=model.checkpoint(36000)
 assert.equal(model.stats.updates,updates)
 for(let i=0;i<before.rows.length;i++){
  const a=before.rows[i],b=paused.rows[i]
  assert.deepEqual(b,[a[0],a[1],a[2],36000,a[4]])
 }
 const reopened=fixture(state,paused,36000).model
 assert.deepEqual(model.step(36000),reopened.step(36000))
 for(const r of model.checkpoint(36000).rows)assert.equal(r[2],before.rows.find(a=>a[0]===r[0])[2])
 for(let t=36060;t<=36600;t+=60)assert.deepEqual(model.step(t),reopened.step(t))
 assert.deepEqual(model.checkpoint(36600),reopened.checkpoint(36600))
 for(const r of model.checkpoint(36600).rows){
  const old=before.rows.find(a=>a[0]===r[0]);assert(Math.abs(r[2]-relaxColonization(old[2],1.35,r[1]-36000))<1e-12)
 }
})
