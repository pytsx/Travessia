import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {readMotorPolicy,motorTrainingDomain} from '@travessia/engine/articulated-research-v1'
import {newExperiment,restoreExperiment,resumeMotorStudy,requireMotorSelection,fingerprint} from '../studio/motor/experiment.js'
import {condition} from '../studio/motor/conditions.js'

const shipped=name=>readMotorPolicy(JSON.parse(readFileSync('docs/articulated/neural/'+name+'.json')))
const old=shipped('seed'),candidate=shipped('responsive')
const scenario=condition('train',10,true)
function activeStudy(){
 const study=newExperiment(old)
 study.policies.push(candidate);study.selected=1;study.display={scenario,a:old}
 return study
}
function frozenStudy(){
 const study=activeStudy()
 study.running={version:2,policy:candidate,scenarios:[scenario],seed:12,objective:'control',ids:[],episodes:[]}
 return study
}
const exportAndPreview=study=>{
 const selected=study.policies[study.selected],exported=JSON.parse(JSON.stringify(selected))
 const preview=motorTrainingDomain.readPreview(JSON.parse(JSON.stringify(motorTrainingDomain.preview(selected))))
 return {exported,preview}
}

test('new NPC starts from its applied policy, but an explicitly selected existing study owns B across reopen and export/test',()=>{
 const fresh=newExperiment(candidate)
 assert.deepEqual(resumeMotorStudy(fresh,old,false),old)
 assert.deepEqual(fresh.policies,[candidate,old],'applied version is available without altering weights')
 const study=activeStudy(),serialized=JSON.stringify(study)
 const loaded=restoreExperiment(JSON.parse(serialized))
 const chosen=resumeMotorStudy(loaded,old,true)
 assert.deepEqual(chosen,candidate);assert.equal(loaded.selected,1)
 assert.equal(JSON.stringify(loaded),serialized,'reopening does not rewrite valid history, feedback, or selection')
 const {exported,preview}=exportAndPreview(loaded)
 assert.deepEqual(exported,candidate);assert.deepEqual(preview.policy,candidate);assert.equal(preview.fingerprint,fingerprint(candidate))
 assert.notEqual(preview.fingerprint,fingerprint(old),'the applied NPC is not silently exported/tested')
})

test('a paused round owns B even if an older editor stored the applied NPC as selected; recovery is compatible and does not retrain',()=>{
 const oldCheckpoint=frozenStudy();oldCheckpoint.selected=0 // previous panel bug
 const loaded=restoreExperiment(JSON.parse(JSON.stringify(oldCheckpoint)))
 assert.equal(loaded.selected,1);assert.deepEqual(loaded.running.policy,candidate)
 assert.deepEqual(loaded.running.episodes,[]);assert.ok(!loaded.running.ticket)
 assert.deepEqual(resumeMotorStudy(loaded,old,true),candidate)
 const snap=structuredClone(loaded)
 assert.throws(()=>requireMotorSelection(loaded,old),/Rodada em pausa/)
 assert.throws(()=>requireMotorSelection(loaded,null),/Rodada em pausa/)
 assert.doesNotThrow(()=>requireMotorSelection(loaded,candidate))
 assert.deepEqual(loaded,snap)
 const {exported,preview}=exportAndPreview(loaded)
 assert.deepEqual(exported,loaded.running.policy);assert.equal(preview.fingerprint,fingerprint(loaded.running.policy))
 // A failed write may leave the old snapshot intact; restoring that
 // snapshot still recovers the frozen B without changing the round inputs.
 const again=restoreExperiment(structuredClone(oldCheckpoint))
 assert.equal(again.selected,1);assert.deepEqual(again.running,loaded.running)
})

test('a missing frozen parent rejects the study rather than fabricating a version; explicit selection works after discard',()=>{
 const study=frozenStudy();study.policies=[old];study.selected=0
 assert.throws(()=>restoreExperiment(structuredClone(study)),/Política da rodada ausente/)
 assert.deepEqual(study.policies,[old])
 const accepted=frozenStudy();accepted.running=null
 assert.doesNotThrow(()=>requireMotorSelection(accepted,old))
 accepted.selected=0
 assert.deepEqual(resumeMotorStudy(accepted,candidate,true),old,'user selection remains authoritative after discard')
 assert.deepEqual(exportAndPreview(accepted).exported,old)
})
