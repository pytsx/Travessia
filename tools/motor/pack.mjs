// Open the real 26-round history inside Studio without importing evaluations
// as editable training cases. No illustrative or automated votes are shipped.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {initialMotor,fitPreferences} from '@travessia/engine/motor-learning'
import {newExperiment,restoreExperiment,fingerprint} from '../../studio/motor/experiment.js'
import {condition} from '../../studio/motor/conditions.js'
const read=f=>JSON.parse(readFileSync('dist/'+f+'.json'))
const x=newExperiment(initialMotor())
for(const d of ['neural','refine','plateau']){
  if(d!=='neural')x.policies.push(read(d+'/frozen'))
  for(const r of read(d+'/train')){
    const base=x.policies.at(-1)
    const change=base.weights.filter((w,i)=>w!==r.policy.weights[i]).length
    if(change)x.policies.push(r.policy)
    x.rounds.push({...r,change,objective:'control',preference:fitPreferences([]),parent:fingerprint(base)})
  }
}
assert.deepEqual(x.policies.map(p=>p.generation),Array.from({length:23},(_,i)=>i))
x.saved=[47,45,76,78,114,112,36,44].map(i=>condition('train',i))
x.selected=8
x.display={scenario:x.saved[0],a:null}
const clean=restoreExperiment(JSON.parse(JSON.stringify(x)))
assert.equal(clean.rounds.flatMap(r=>r.results.flat()).length,520)
writeFileSync('dist/final/Estudo-Travessia.json',JSON.stringify(clean))
