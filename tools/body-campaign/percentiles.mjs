// Distribution of the live receipt timer (includes queue time to publish)
// alongside full active body steps in a separate, shared-world workload.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const [a,b,...files]=process.argv.slice(2)
function quantiles(samples){
  samples.sort((x,y)=>x-y)
  return [.50,.95,.99].map(p=>samples[Math.ceil(samples.length*p)-1])
}
function receipt(dir){
  const {samples}=JSON.parse(readFileSync(dir+'/07-dizimo-body.json'))
  const times=samples.filter(s=>s.receipt?.joints&&s.tick<=670).map(s=>s.receipt.stepMs)
  assert.equal(times.length,654)
  return quantiles(times)
}
function scale(file){
  const {browser,results}=JSON.parse(readFileSync(file))
  const stats=[]
  for(const count of [1,8,32])for(const rev of new Set(results.map(r=>r.revision))){
    const runs=results.filter(r=>r.count===count&&r.revision===rev)
    assert.equal(runs.length,3)
    assert.ok(runs.every(r=>r.release&&r.actorsRecruited===r.active&&r.active+r.idle===count))
    const all=runs.flatMap(r=>r.times)
    stats.push({count,active:runs[0].active,idle:runs[0].idle,rev,n:all.length,ms:quantiles(all),perResident:quantiles(all.map(t=>t/count)),
      submission:runs[0].draw?quantiles(runs.flatMap(r=>r.submission)):null,
      loaded:runs[0].resources,released:runs.every(r=>r.release),
      liveMiB:runs.map(r=>(r.liveHeap-r.initialHeap)/1048576)})
  }
  return {browser,stats}
}
console.log(JSON.stringify({campaignTimer:a==='-'&&b==='-'?null:[receipt(a),receipt(b)],runs:files.map(scale)},null,2))
