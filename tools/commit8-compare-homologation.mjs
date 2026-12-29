// Compare serial alternating native captures, not a hardware GPU benchmark.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
const [base,candidate,output='commit8-comparison.json',repeatArg='3']=process.argv.slice(2)
const counts=repeatArg.split(',').map(Number);assert.ok(base&&candidate&&[1,3].includes(counts.length)&&counts.every(n=>Number.isInteger(n)&&n>0))
const read=(root,scenario,i,file='proof.json')=>JSON.parse(readFileSync(join(root,String(i),scenario,file),'utf8'))
const diag=(root,scenario,i)=>{const d=read(root,scenario,i,'default-f9.json');return {...d,p50:d.p50FrameMs,p95:d.p95FrameMs,p99:d.p99FrameMs}}
const median=a=>{const s=[...a].sort((x,y)=>x-y);if(!s.length)return null;return s.length%2?s[(s.length-1)/2]:(s[s.length/2-1]+s[s.length/2])/2}
const stats=(a)=>Object.fromEntries(['p50','p95','p99'].map(k=>[k,median(a.map(r=>r[k]).filter(Number.isFinite))]))
const scenarios=['campaign','voxel','bridge'],receipts={}
for(const [scenarioIndex,scenario] of scenarios.entries()){
 const repeat=counts.length===1?counts[0]:counts[scenarioIndex]
 const a=[],b=[],ad=[],bd=[]
 for(let i=1;i<=repeat;i++){
  const x=read(base,scenario,i),y=read(candidate,scenario,i)
  assert.deepEqual(x.viewport,y.viewport)
  assert.equal(x.production,true);assert.equal(y.production,true)
  assert.deepEqual(x.errors,[]);assert.deepEqual(y.errors,[])
  assert.deepEqual(x.requests??x.network,[]);assert.deepEqual(y.requests??y.network,[])
  if(scenario==='campaign'){
   for(const r of [x,y]){
    assert.equal(r.frontSeed,41);assert.equal(r.frontTime,52);assert.equal(r.classicTerrainEditable,false)
    const origin=r.route[0],cross=r.route.find(s=>origin.z-s.z>20&&s.rain<=.005&&s.sameTimeOrigin.rain>.3)
    assert.ok(cross);assert.equal(r.reopened.spells,r.route.at(-1).spells)
   }
  }else if(scenario==='voxel'){
   for(const r of [x,y]){
    assert.deepEqual(r.receipts.map(s=>[s.receipt.status,s.receipt.reason]),[['committed',null],['denied','insufficient-work-or-material'],['committed',null],['denied','wall'],['denied','unresident']])
    assert.deepEqual(r.receipts.slice(0,3).map(s=>s.receipt.stimulus.energyJ),[500,500,6000])
    assert.equal(r.reopen.revision,'2');assert.deepEqual(r.keys,[])
    for(const d of [r.start,r.away,r.back,r.reopen,...r.receipts.flatMap(s=>[s.before,s.after])]){assert.ok(+d.resident<=12);assert.equal(+d.resident+ +d.farCovered,72);assert.ok(+d.farTriangles<=40000&&+d.farBytes<=4194304);assert.equal(+d.farInFlight+ +d.farDuplicate+ +d.farStale,0)}
   }
  }else for(const r of [x,y]){
   assert.equal(r.reopened.connection.id,'selva-aqueronte');assert.equal(r.reopened.connection.checkpoint,'entry');assert.deepEqual(r.reopened.connection.defeated,[])
   assert.equal(r.reopened.kills,r.entered.kills);assert.equal(r.reopened.deaths,r.entered.deaths)
  }
  const xp=x.phases??[x.phase],yp=y.phases??[y.phase]
  assert.deepEqual(xp.map(r=>r.name),yp.map(r=>r.name))
  a.push(xp);b.push(yp);ad.push(diag(base,scenario,i));bd.push(diag(candidate,scenario,i))
 }
 const phaseResults=a[0].map((phase,j)=>{
  const x=a.map(r=>r[j]),y=b.map(r=>r[j]),before=stats(x),after=stats(y),delta=Object.fromEntries(Object.keys(before).map(k=>[k,Number.isFinite(before[k])&&before[k]>0?(after[k]/before[k]-1)*100:null]))
  return {name:phase.name,pairedRuns:repeat,baselineSamples:x.map(r=>r.n),candidateSamples:y.map(r=>r.n),medianOfRunQuantilesMs:{before,after},descriptiveDeltaPercent:delta,minimumSampleTargetMet:x.concat(y).every(r=>r.n>=300),note:'Short path/contacts naturally contain fewer frames; no extrapolation.'}
 })
 const diags=(rows)=>({frames:rows.map(r=>r.frames),...stats(rows),heapBytes:rows.map(r=>r.heapBytes),lastRenderer:rows.map(r=>Object.fromEntries(['geometries','textures','programs','hdrPasses'].map(k=>[k,r.last?.[k]??null])))})
 const stageNames=[...new Set(ad.concat(bd).flatMap(r=>Object.keys(r.totalsMs??{})))].sort()
 const stagePairs=ad.map((r,i)=>Object.fromEntries(stageNames.map(name=>{
   const x=(r.totalsMs?.[name]??0)/r.frames,y=(bd[i].totalsMs?.[name]??0)/bd[i].frames
   return [name,{before:x,after:y,delta:y-x}]
 })))
 receipts[scenario]={phases:phaseResults,defaultF9:{baseline:diags(ad),candidate:diags(bd),stagePairsMsPerPresentedFrame:stagePairs,callbackMeanMs:{baseline:ad.map(r=>r.callbackTotalMs/r.frames),candidate:bd.map(r=>r.callbackTotalMs/r.frames)}}}
}
const report={schema:1,pairedRuns:Object.fromEntries(scenarios.map((scenario,i)=>[scenario,counts.length===1?counts[0]:counts[i]])),software:'ANGLE SwiftShader wall rAF; not hardware FPS',gates:'native journey deterministic state assertions pass',receipts}
writeFileSync(output,JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2))
