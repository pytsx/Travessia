// Importable sequence of actual Python decisions. Excludes private and test feedback.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {newExperiment,restoreExperiment,fingerprint} from '../../studio/motor/experiment.js'
const root=process.argv[2]??'dist/research'
const read=path=>JSON.parse(readFileSync(path+'.json'))
const exp=newExperiment(read('docs/articulated/neural/seed'))
for(const row of read(root+'/model/rounds')){
  const previous=exp.policies.at(-1)
  assert.equal(row.parent,previous.generation)
  assert.equal(row.preference.ids.length,0)
  row.parent=fingerprint(previous)
  if(row.change)exp.policies.push(row.policy)
  exp.rounds.push(row)
}
exp.saved=exp.rounds.flatMap(r=>r.scenarios).slice(0,8)
exp.selected=exp.policies.length-1
exp.display={scenario:exp.saved[0],a:null}
assert.deepEqual(exp.policies[exp.selected],read('docs/articulated/neural/responsive'))
const study=restoreExperiment(JSON.parse(JSON.stringify(exp)))
writeFileSync(root+'/Estudo-R4.json',JSON.stringify(study)+'\n')
console.log('histórico',exp.rounds.length,exp.policies.length)
