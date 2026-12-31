import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {trainingDomain,trainingRegistry} from '@travessia/engine/training-domain'
import {motorTrainingDomain} from '@travessia/engine/articulated-research-v1'
import {domains} from '../studio/training/domains.js'
test('registry and portable preview require a concrete domain/backend/version and exact policy identity',()=>{
  const p=JSON.parse(readFileSync('docs/articulated/neural/candidate.json'))
  const domain=domains.get('motor')
  assert.equal(domain,motorTrainingDomain)
  assert.equal(domains.list().length,1)
  assert.equal(domain.version,1)
  const exported=JSON.stringify(domain.parsePolicy(p))
  const preview=domain.preview(JSON.parse(exported))
  assert.deepEqual(domain.readPreview(JSON.parse(JSON.stringify(preview))),preview)
  assert.equal(preview.policy.generation,p.generation)
  for(const patch of [{domain:'other'},{domainVersion:2},{backend:'standard'},{schema:'legacy'},{fingerprint:'bad'},{policy:{...p,weights:[1]}},{approved:true}])
    assert.throws(()=>domain.readPreview({...preview,...patch}))
  assert.throws(()=>trainingRegistry([domain,domain]))
  assert.throws(()=>trainingDomain({id:'other',version:0}))
})

import {suggestedEpisode,newExperiment} from '../studio/motor/experiment.js'
import {condition} from '../studio/motor/conditions.js'
test('suggestions prioritize unqualified behavior families and never use validation data',()=>{
 const policy=JSON.parse(readFileSync('docs/articulated/neural/candidate.json'))
 const study=newExperiment(policy)
 const first=suggestedEpisode(study).scenario
 assert.equal(first.split,'train')
 study.reviews.push({split:'train',scenario:first},{split:'validation',scenario:condition('validation',1)})
 const next=suggestedEpisode(study).scenario
 assert.equal(next.split,'train');assert.notEqual(next.kind,first.kind)
 assert.ok(next.seed>=100000&&next.seed<200000)
})
