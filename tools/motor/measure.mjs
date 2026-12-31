import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {motorCadence,motorOutput,motorCommand,readMotorPolicy} from '@travessia/engine/articulated-body'
import {fingerprint} from '../../studio/motor/experiment.js'
const root=process.argv[2]??'dist/research'
const load=key=>JSON.parse(readFileSync(root+'/'+key+'.json'))
const policy=readMotorPolicy(load('model/trained'))
const median=xs=>{
  const a=xs.slice().sort((a,b)=>a-b)
  return (a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2
}
const sum=xs=>xs.reduce((a,b)=>a+b,0)
const yes=(rows,f)=>rows.filter(f).length
const mean=xs=>sum(xs)/xs.length
function report(rows){
  const hits=rows.filter(r=>r.requested)
  return {total:rows.length,withImpact:hits.length,allImpacts:yes(hits,r=>r.requested===r.impacts),
    stable:yes(rows,r=>r.post>=120),returned:yes(hits,r=>r.returnTick!=null),
    rise:yes(rows,r=>r.pass),complete:yes(rows,r=>r.strict),completeImpact:yes(hits,r=>r.strict),
    medianPeakMm:median(hits.map(r=>r.fullMm)),medianRiseMm:median(hits.map(r=>r.mm)),
    medianHeadNs:median(hits.map(r=>r.head)),medianSlip:median(hits.map(r=>r.slip)),
    failures:yes(rows,r=>r.fallback||!r.finite)}
}
const study=load('Estudo-R4')
assert.deepEqual(study.policies[study.selected],policy)
const out={model:fingerprint(policy),generation:policy.generation,bytes:Buffer.byteLength(JSON.stringify(policy)),training:load('model/cost')}
out.training.rounds=study.rounds.length
out.training.takes=study.rounds.flatMap(r=>r.scenarios).length
for(const key of ['before','after']){
  out.training[key]=mean(study.rounds.map(r=>r.fit[key]))
  out.training['cadence_'+key]=mean(study.rounds.map(r=>r.fit.cadence[key]))
}
const all=new Set(study.rounds.flatMap(r=>r.scenarios.map(c=>c.seed)))
for(const split of ['validation','blind','ablation']){
  const file=load(split==='ablation'?'ablation/results':'model/'+split)
  assert.equal(file.scenarios.length,48)
  for(const c of file.scenarios){assert.ok(!all.has(c.seed));all.add(c.seed)}
  const names=file.names??['reference','both']
  out[split]={parity:file.parity,fast:yes(file.scenarios,c=>c.speed>3.15&&c.walk)}
  for(const [i,rows] of file.results.entries()){
    assert.ok(rows.every((r,i)=>r.seed===file.scenarios[i].seed))
    out[split][names[i]]=report(rows)
  }
}
out.visits={}
for(const key of ['base','ablation/cadence','ablation/joints','neural']){
  const visits={}
  for(const index of [0,1]){
    const path=root+'/'+key+index
    for(const name of readdirSync(path).filter(n=>n.endsWith('.json.gz'))){
      const {summary:s,rows}=JSON.parse(gunzipSync(readFileSync(path+'/'+name)))
      assert.equal(rows.length,1020)
      assert.ok(rows.every(r=>r.kcc<=1&&(!r.joints||r.owner==='rapier'&&!r.kcc)))
      visits[s.name]={back:s.back??null,patrol:s.patrol,peakMm:s.fullMm,riseMm:s.mm,accepted:s.accepted,strict:s.strict}
    }
  }
  const v=Object.values(visits)
  assert.equal(v.length,9)
  out.visits[key]={returned:yes(v,r=>r.back!=null),rise:yes(v,r=>r.accepted),complete:yes(v,r=>r.strict),visits}
}
const matrix=dir=>{
  const rows=['reference','validation','replication'].flatMap(s=>JSON.parse(readFileSync(dir+'/'+s+'-P.json')))
  assert.equal(rows.length,104)
  const controlled=rows.filter(r=>r.controlled!=null)
  return {total:rows.length,controlled:controlled.length,rise:yes(controlled,r=>r.risePenMm<=4),
    complete:yes(controlled,r=>r.maxPen<=4),medianPeakMm:median(rows.map(r=>r.maxPen))}
}
out.captures={reference:matrix(process.env.BASELINE??'dist/neural/A'),both:matrix(root+'/matrix')}
const {browser,renderer,results}=load('cost/cost')
assert.equal(results.length,18)
out.browser={browser,renderer,profiles:[]}
for(const n of [1,8,32])for(const key of ['base','responsive']){
  const cpu=results.filter(r=>r.count===n&&r.key===key&&r.pass<2)
  const ticks=sum(cpu.map(r=>r.duration))
  const all=k=>sum(cpu.map(r=>r.meter[k]))
  out.browser.profiles.push({n,key,active:cpu[0].active,idle:cpu[0].idle,
    threadMs:sum(cpu.map(r=>r.threadMs))/ticks,axes:all('axes'),networkMs:all('network')/ticks,
    observedMs:(all('prepare')+all('apply'))/ticks})
}
out.feedback=load('feedback')
const {summary,requests,errors,result}=load('film/game')
assert.deepEqual([requests,errors],[[],[]])
assert.equal(summary.generation,load('ui/after').generation)
assert.ok(summary.loadedPolicy&&summary.commands>0)
out.browser.game={...summary,version:fingerprint(readMotorPolicy(load('ui/after'))),ticks:result.rows.length}
writeFileSync(root+'/results.json',JSON.stringify(out,null,2)+'\n')
console.log(out.browser)
