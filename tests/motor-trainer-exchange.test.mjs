import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {readMotorPolicy,motorOutput} from '@travessia/engine/motor-policy-format'
import {newExperiment,qualify,restoreExperiment,fingerprint} from '../studio/motor/experiment.js'
import {condition} from '../studio/motor/conditions.js'
import {makeTrainerRequest,trainerRequestReceipt,readTrainerResult} from '../studio/motor/trainer-exchange.js'
const p=readMotorPolicy(JSON.parse(readFileSync('docs/articulated/neural/candidate.json')))
const scenario=condition('train',0)
const evidence=(c,policy,v)=>({summary:{seed:c.seed,split:c.split,features:Array(6).fill(v)},doc:{npc:{motorPolicy:policy},articulation:{}},rows:[{features:Array(6).fill(v)}],poses:new Float32Array([v])})
const pair=c=>({scenario:c,A:evidence(c,null,-.1),B:evidence(c,p,.2)})
function study(){
 const s=newExperiment(p)
 for(const [i,partition,authorized] of [[0,'train',true],[1,'train',false],[2,'validation',true]]){
  s.reviews.push(qualify(pair(condition(partition,i)),{vote:'approve',reason:'Fixture',from:0,to:0,authorized},i+1))
 }
 return s
}
test('trainer export includes only approved training records and binds new candidates to exact request and parent',()=>{
 const s=study(),original=JSON.stringify(s.policies),request=makeTrainerRequest(s,scenario)
 assert.equal(request.feedback.length,1);assert.equal(request.feedback[0].authorized,true)
 assert.equal(request.feedback[0].scenario.split,'train')
 assert.deepEqual(request.preference.ids,[s.reviews[0].id])
 assert.ok(request.scenarios.every(c=>c.split==='train'))
 assert.throws(()=>makeTrainerRequest(s,{...condition('validation',0),split:'train'}))
 const receipt=trainerRequestReceipt(request)
 const result={schema:'travessia.training.result/1',domain:'motor',domainVersion:1,backend:'motor-research-v1',
  parent:request.parent,request:request.id,policy:{...p,generation:p.generation+1}}
 const next=readTrainerResult(receipt,result)
 assert.equal(next.id,fingerprint(next.policy))
 assert.equal(JSON.stringify(s.policies),original)
 for(const wrong of [{request:'other'},{parent:'other'},{backend:'standard'},{policy:p},{policy:{...p,generation:p.generation+1,weights:[0]}}])
  assert.throws(()=>readTrainerResult(receipt,{...result,...wrong}))
 s.exchanges=[{...receipt,result:next.id}]
 s.policies.push(next.policy)
 assert.equal(restoreExperiment(JSON.parse(JSON.stringify(s))).exchanges[0].result,next.id)
})
const python=spawnSync('python3',['--version'])
test('external Python adapter matches exact JS inference and wraps an importable candidate', {skip:python.status!==0},()=>{
 const observations=Array.from({length:4},(_,k)=>Array.from({length:p.contract.input.split(' ').length},(_,i)=>Math.sin(i+k)*3))
 const evalPython=spawnSync('python3',['tools/motor/trainer_exchange.py','inference'],{input:JSON.stringify({policy:p,observations}),encoding:'utf8'})
 assert.equal(evalPython.status,0,evalPython.stderr)
 const got=JSON.parse(evalPython.stdout)
 for(const [i,row] of observations.entries())assert.ok(Math.abs(got[i]-motorOutput(p.weights,row))<1e-12)
 const request=makeTrainerRequest(study(),scenario)
 const candidate={...p,generation:p.generation+1,weights:p.weights.map((w,i)=>i===0?w+.01:w)}
 const wrapped=spawnSync('python3',['tools/motor/trainer_exchange.py','wrap'],{input:JSON.stringify({request,policy:candidate}),encoding:'utf8'})
 assert.equal(wrapped.status,0,wrapped.stderr)
 assert.deepEqual(readTrainerResult(trainerRequestReceipt(request),JSON.parse(wrapped.stdout)).policy,readMotorPolicy(candidate))
})

// Test both sides of the residual gate. A stable walk can complete without
// recruitment, whereas rear impact exercises the exported motor policy.
for(const scenario of [condition('train',0),condition('train',2)])
test('Python evaluator runs two real Studio Rapier episodes · '+scenario.kind, {skip:python.status!==0,timeout:60000},()=>{
 const request=makeTrainerRequest(study(),scenario)
 const candidate={...p,generation:p.generation+1,weights:p.weights.map((w,i)=>i===0?w+.001:w)}
 const result=spawnSync('python3',['tools/motor/trainer_exchange.py','rollout'],{
  input:JSON.stringify({request,scenarioIndex:0,policy:candidate,reference:'physical'}),encoding:'utf8',timeout:55000})
 assert.equal(result.status,0,result.stderr)
 const pair=JSON.parse(result.stdout)
 assert.equal(pair.schema,'travessia.training.rollout/1');assert.equal(pair.request,request.id)
 assert.equal(pair.candidate,fingerprint(candidate));assert.equal(pair.seed,scenario.seed)
 assert.equal(pair.A.ticks,900);assert.equal(pair.B.ticks,900)
 assert.equal(pair.A.impacts,1);assert.equal(pair.B.impacts,1)
 assert.equal(pair.A.fallback,false);assert.equal(pair.B.fallback,false)
 assert.equal(pair.A.active,0)
 if(scenario.kind==='walk'){
   assert.equal(pair.B.active,0)
   assert.ok(pair.A.returnTick>0)
   assert.equal(pair.A.returnTick,pair.B.returnTick)
   assert.equal(pair.A.mm,pair.B.mm)
 }else{
   assert.ok(pair.B.active>0)
   assert.ok(pair.A.returnTick>0&&pair.B.returnTick>0)
 }
})
