// Report *every* batch, not the faster of two runs. The optional preliminary
// run may include contention from other work and is labelled separately.
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
const get=p=>JSON.parse(readFileSync('dist/'+p+'.json'))
const tick=get('native-game-cost-tick'),draw=get('native-game-cost-draw')
const round=v=>Math.round(v*1000)/1000
const result={browser:tick.browser,renderer:tick.result[0].renderer,units:'ms',distribution:['p50','p95','p99'],
  cpu:process.env.PROCESSOR_IDENTIFIER,model:process.env.BENCH_CPU,
  reference:process.argv[2],series:[],game:[],samples:[]}
assert.match(result.reference,/^[0-9a-f]{40}$/)
assert.match(result.renderer,/Direct3D11/)
const p=x=>[.5,.95,.99].map(q=>round(x.toSorted((a,b)=>a-b)[Math.ceil(q*x.length)-1]))
const sum=x=>x.reduce((a,b)=>a+b,0)
for(const name of ['early-physics','body-campaign/paired-physics','body-campaign/paired-thread-physics']){
  if(name==='early-physics'&&!existsSync('dist/'+name+'.json'))continue
  const {results,browser,renderer}=get(name)
  assert.equal(browser,result.browser)
  assert.equal(renderer,result.renderer)
  const series={name,stepsPerRound:360,rounds:3,groups:[]}
  for(const n of [1,8,32])for(const rev of ['control','candidate']){
    const rows=results.filter(r=>r.count===n&&(r.revision==='candidate')===(rev==='candidate'))
    assert.equal(rows.length,3)
    const active=Math.min(n,8)
    assert.ok(rows.every(r=>r.active===active&&r.actorsRecruited===active&&r.idle===n-active&&r.release&&!r.draw&&r.times.length===360))
    const samples=rows.flatMap(r=>r.times),cpu=rows.map(r=>r.threadMs)
    const g={residents:n,active,rev,wall:p(samples),perResident:p(samples.map(v=>v/n)),mean:round(sum(samples)/samples.length),
      rounds:rows.map(r=>p(r.times))}
    if(name.includes('thread')){
      assert.ok(cpu.every(v=>v>0))
      g.threadMsPerRun=cpu.map(round)
      g.threadPerStep=round(sum(cpu)/samples.length)
      g.threadPerResidentStep=round(sum(cpu)/samples.length/n)
    }
    result.samples.push([name,n,rev,samples.map(round)])
    series.groups.push(g)
  }
  result.series.push(series)
}
for(const file of [tick,draw]){
  assert.equal(file.browser,result.browser)
  assert.deepEqual(file.result.map(r=>r.count),[1,8,32])
  for(const r of file.result){
    assert.equal(r.renderer,result.renderer)
    assert.ok(r.released&&r.peak===Math.min(8,r.count)&&r.maxWorlds===1&&r.peakResident===r.count&&r.raw.length===120)
    const {wait,wallSamples,raw,calls,heap,endHeap,renderer,...summary}=r
    for(const k of ['drawMs','fence','wall','step','submission'])if(summary[k])summary[k]=summary[k].map(round)
    result.game.push(summary)
    result.samples.push([r.draw?'render':'tick',r.count,raw.map(round),...(r.draw?[calls.map(round),wait.map(round),wallSamples.map(round)]:[])])
  }
}
const samples=result.samples
delete result.samples
writeFileSync('docs/articulated/apoio/desempenho.json',JSON.stringify(result,null,2)+'\n')
writeFileSync('docs/articulated/apoio/tempos.json',JSON.stringify(samples)+'\n')
