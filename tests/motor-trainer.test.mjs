import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {readMotorPolicy,motorCadence,motorOutput,motorCommand,responsiveContract} from '@travessia/engine/articulated-research-v1'
import {approvedReviews,parity} from '../studio/motor/trainer-client.js'
import {condition} from '../studio/motor/conditions.js'
import {newExperiment,restoreExperiment,fingerprint} from '../studio/motor/experiment.js'

const load=name=>readMotorPolicy(JSON.parse(readFileSync('docs/articulated/neural/'+name+'.json')))
test('R4 has separate bounded cadence and joint heads. Invalid scale and layout fail closed',()=>{
  const seed=load('seed'),p=load('responsive')
  assert.equal(seed.contract,responsiveContract)
  assert.equal(p.weights.length,510)
  assert.notDeepEqual(seed.weights,p.weights)
  assert.throws(()=>readMotorPolicy({...p,contract:{...p.contract,cadenceMax:1}}))
  assert.throws(()=>motorCadence(p.weights,[0]))
  assert.throws(()=>motorOutput(p.weights,Array(49).fill(0)))
  for(const n of [0,-3,3,.42]){
    const x=Array(58).fill(n)
    assert.equal(motorOutput(seed.weights,x),0)
    const a=motorOutput(p.weights,x)
    assert.ok(Math.abs(a)<1)
    const {smooth,target}=motorCommand(a,0,.2,-1,.2)
    assert.ok(Math.abs(smooth)<=.12&&target<=.2&&target>=.1856)
    const cadence=motorCadence(p.weights,[n,n,n,n,0])
    assert.ok(Math.abs(cadence.smooth)<=.05&&Math.abs(cadence.target-1)<.00401)
  }
})
test('distribution check rejects a change to the final limited target even with an identical raw output',()=>{
  const p=load('responsive')
  const rows=[-.8,0,.8].map(n=>{
    const x=Array(58).fill(n),action=motorOutput(p.weights,x)
    return {x,action,min:-1,max:1,base:0,...motorCommand(action,n,0,-1,1)}
  })
  assert.equal(parity(p,rows).error,0)
  rows[2].target+=.000000001
  assert.throws(()=>parity(p,rows))
  assert.throws(()=>parity(p,[]))
})
test('only consented train labels leave the panel and interrupted runs restore without a stale ticket',()=>{
  const policy=load('seed'),exp=newExperiment(policy),scenario=condition('train',15,true)
  const r={authorized:true,split:'train',scenario,vote:'A',id:'test',a:policy,b:policy}
  const approved=approvedReviews([r,{...r,authorized:false},{...r,vote:'unsure'},{...r,split:'blind'},
    {...r,scenario:condition('validation',6)}])
  assert.deepEqual(approved.map(r=>r.id),['test'])
  assert.ok(!('b' in approved[0]))
  exp.running={version:2,policy,scenarios:[scenario],ids:[],objective:'control',seed:2,ticket:'stale',episodes:[{}]}
  const replay=restoreExperiment(structuredClone(exp))
  assert.deepEqual(replay.running.episodes,[])
  assert.ok(!replay.running.ticket)
  exp.running.scenarios=[condition('blind',1)]
  assert.throws(()=>restoreExperiment(exp))
})

test('R4 stored descendants reopen and a forged or circular lineage is rejected',()=>{
 const parent=load('responsive'),child=readMotorPolicy({...parent,generation:parent.generation+1,weights:parent.weights.map((w,i)=>i===0?w+.001:w)})
 const exp=newExperiment(parent);exp.policies.push(child);exp.selected=1
 exp.lineage=[{child:fingerprint(child),parent:fingerprint(parent)}]
 const restored=restoreExperiment(JSON.parse(JSON.stringify(exp)))
 assert.deepEqual(restored.lineage,exp.lineage);assert.equal(restored.selected,1)
 for(const row of [{...exp.lineage[0],parent:'forged'},{child:fingerprint(child),parent:fingerprint(child)},{...exp.lineage[0],extra:true},{child:fingerprint(parent),parent:fingerprint(child)}]){
  assert.throws(()=>restoreExperiment({...structuredClone(exp),lineage:[row]}),/Ancestralidade/)
 }
})
