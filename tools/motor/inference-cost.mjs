// Microbenchmark just the JS policy, without a physics, rendering or
// optimizer step. Read input rows captured by the local Studio smoke test.
import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {readMotorPolicy,motorOutput,motorCommand} from '@travessia/engine/motor-policy-format'
import {trainingFingerprint} from '@travessia/engine/training-domain'
import assert from 'node:assert/strict'
const root=process.argv[2]??'dist/r5/browser-6'
const receipts=readdirSync(root+'/rounds').filter(f=>f.startsWith('round-')&&f.endsWith('.json')).sort()
const {request}=JSON.parse(readFileSync(root+'/rounds/'+receipts.at(-1)))
const policy=readMotorPolicy(request.policy),rows=request.episodes.flatMap(r=>r.samples)
assert.ok(rows.length&&rows.every(r=>r.x.length===58))
let sum=0
function replay(r){
  const action=motorOutput(policy.weights,r.x)
  const {smooth,target}=motorCommand(action,r.x[40],r.base,r.min,r.max)
  sum+=target
  return Math.max(Math.abs(target-r.target),Math.abs(action-r.action),Math.abs(smooth-r.smooth))
}
const error=Math.max(...rows.map(replay))
assert.ok(error<=1e-12)
const samples=[],n=20000
for(let k=0;k<15;k++){
  const begin=process.cpuUsage()
  for(let i=0;i<n;i++)replay(rows[i%rows.length])
  const {user,system}=process.cpuUsage(begin)
  if(k>2)samples.push((user+system)/n)
}
samples.sort((a,b)=>a-b)
const result={policy:trainingFingerprint(policy),node:process.version,observations:rows.length,error,
  cpuMicrosecondsPerAxis:samples[6],samples,commandsPerRun:n,checksum:sum}
console.log(JSON.stringify(result))
writeFileSync(root+'/inference.json',JSON.stringify(result,null,2)+'\n')
