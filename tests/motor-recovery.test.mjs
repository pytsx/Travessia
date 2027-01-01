import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Vector3,Quaternion} from 'three'
import {motorAdapter} from '../engine/src/articulation/research-v1/motor-policy.js'
import {readMotorPolicy,motorCadence,motorOutput,recoveryContract} from '@travessia/engine/articulated-research-v1'
import {proposals} from '@travessia/engine/motor-learning'
import {trainable,approvedReviews} from '../studio/motor/trainer-client.js'
import {condition} from '../studio/motor/conditions.js'
import {newExperiment,restoreExperiment,openRound} from '../studio/motor/experiment.js'
import {makeTrainerRequest} from '../studio/motor/trainer-exchange.js'

const policy=readMotorPolicy(JSON.parse(readFileSync('docs/articulated/neural/recovery.json')))
test('R5 shares the sensor layout and cannot be trained by the JS legacy paths or drive cadence',()=>{
  assert.equal(policy.contract,recoveryContract)
  assert.equal(policy.weights.length,481)
  assert.equal(trainable(policy),true)
  assert.throws(()=>motorCadence(policy.weights,[0,0,0,0,0]))
  assert.throws(()=>motorOutput(policy.weights,Array(49).fill(0)))
  assert.throws(()=>readMotorPolicy({...policy,contract:{...policy.contract,schedule:'physical-response'}}))
  assert.throws(()=>proposals(policy,5))
  assert.throws(()=>openRound({policy}))
  const exp=newExperiment(policy),scenario=condition('train',5581,true)
  assert.throws(()=>makeTrainerRequest(exp,scenario))
  exp.running={version:2,policy,scenarios:[scenario],ids:[],objective:'control',seed:2,ticket:'old',episodes:[{}]}
  assert.equal(restoreExperiment(structuredClone(exp)).running.ticket,undefined)
  const vote={authorized:true,split:'train',vote:'B',scenario,examples:[1],b:policy}
  assert.deepEqual(approvedReviews([vote,{...vote,b:null}],policy).map(r=>r.examples),[[1],[]])
})
test('R5 opens only on physical retry or delay, holds through extension, resets on revision and impact',()=>{
  const p={s:{id:'leg',joint:{torque:30}},role:'knee',sign:1,length:.41,solved:new Quaternion(),body:{linvel:()=>new Vector3()}}
  const motor=motorAdapter(policy,{recovery:{bilateralReplant:true,contactTransfer:true},supports:[{},{}]},[p],1/60,1,9.81)
  const f={velocity:new Vector3(),mass:78,reactions:[],spin:.5,tilt:.8,penetration:.007}
  const tick=(state,stage,restarts=0,frame=f)=>{
    motor.prepare(frame,state,{stage,restarts,face:1,stand:.45})
    return motor.status().active
  }
  for(const s of ['balancing','stepping','falling','resting'])assert.equal(tick(s,'protect',2),false)
  for(let i=0;i<90;i++)assert.equal(tick('rising','transfer'),false)
  const axis={min:-.3,max:2.3}
  assert.equal(motor.apply(p,axis,0,.71,.61,1),.71)
  for(let i=0;i<20;i++)tick('rising','transfer')
  assert.equal(tick('rising','extend'),true)
  const y=motor.apply(p,axis,0,.71,.61,1)
  const [row]=motor.status().axes
  assert.ok(Math.abs(y-.71)<=.01440001&&row.x.length===58&&row.x[53]===1&&row.x[40]===0)
  assert.equal(tick('rising','extend',1,{...f,revision:true}),false)
  assert.equal(tick('rising','brace'),false)
  assert.equal(tick('rising','brace',1),true)
  motor.apply(p,axis,0,.71,.61,1)
  assert.equal(motor.status().axes[0].x[40],0)
  assert.equal(tick('falling','protect',1),false)
})

test('R6 preserves a settling actor and distinguishes the sustained loss of the support margin',async()=>{
  const {rescueContract}=await import('@travessia/engine/articulated-research-v1')
  const p={s:{id:'pelvis'},solved:new Quaternion()}
  const model=readMotorPolicy({...policy,contract:rescueContract})
  assert.equal(trainable(model),true)
  assert.throws(()=>proposals(model,1))
  const motor=motorAdapter(model,{recovery:{bilateralReplant:true,contactTransfer:true},supports:[{},{}]},[p],1/60,1,9.81)
  const f={velocity:new Vector3(),mass:80,reactions:[],spin:.1,tilt:.5,base:{pressure:new Vector3()},center:new Vector3()}
  const tick=(stage,margin,face=1,restarts=0)=>{
    motor.prepare({...f,margin},'rising',{stage,restarts,face,stand:0})
    return motor.status().active
  }
  for(let i=0;i<120;i++)assert.equal(tick('settle-up',-.12),false)
  for(let i=0;i<120;i++)assert.equal(tick('transfer',i<80?-.12:0),false)
  assert.equal(tick('transfer',-.09),true)
  assert.equal(tick('extend',.02),true)
  motor.prepare(f,'falling',{})
  assert.equal(tick('brace',null,-1),false)
  assert.equal(tick('gather',null,-1,1),false)
  assert.equal(tick('brace',null,-1,1),true)
})

test('all four 48-case panels replay from a frozen generator, and none can cross the training boundary',async()=>{
  const {benchmark,isBenchmark,panels}=await import('../studio/motor/conditions.js')
  const seeds=new Set()
  for(const panel of Object.keys(panels))for(let i=0;i<48;i++){
    const c=benchmark(panel,i)
    assert.ok(isBenchmark(c))
    assert.equal(c.split,'blind')
    assert.ok(!isBenchmark({...c,mass:c.mass+.01}))
    seeds.add(c.seed)
  }
  assert.equal(seeds.size,192)
  assert.throws(()=>benchmark('shift',48))
  const exp=newExperiment(policy),c=benchmark('shift',31)
  exp.display={scenario:c,a:null}
  assert.deepEqual(restoreExperiment(structuredClone(exp)).display.scenario,c)
  exp.saved.push(c)
  assert.throws(()=>restoreExperiment(structuredClone(exp)))
  exp.saved=[]
  exp.running={version:2,policy,scenarios:[c],ids:[],objective:'control',seed:8}
  assert.throws(()=>restoreExperiment(structuredClone(exp)))
})
