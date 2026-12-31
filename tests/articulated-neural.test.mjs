import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {motorAdapter} from '../engine/src/articulation/motor-policy.js'
import {readMotorPolicy,motorContract,motorTier,motorOutput} from '@travessia/engine/articulated-body'
import {featureMean} from '@travessia/engine/motor-learning'
import {fitPreferences,initialMotor,proposals,selectMotor,utility,openRound,closeRound} from '../tools/motor/legacy.mjs'
import {qualify,newExperiment,restoreExperiment,nextRollout} from '../studio/motor/experiment.js'
import {condition} from '../studio/motor/conditions.js'
import {compileNpc} from '../studio/body-npc.js'

const candidate=name=>readMotorPolicy(JSON.parse(readFileSync('docs/articulated/neural/'+name+'.json')))
const vector=n=>Array(6).fill(n)
const c=condition('train',0)
const receipt={...c,impacts:1,requested:1,returnTick:400,post:140,mm:1.7,fullMm:2,slip:.12,spin:.5,head:0,
  effort:22,margin:0,assistance:0,features:vector(.5),pass:true,finite:true}
function fixture(split='train'){
  const scenario=condition(split,0)
  const side=(v,policy)=>({summary:{...receipt,split,seed:scenario.seed},doc:{npc:{motorPolicy:policy},articulation:{}},
    rows:[{features:vector(0)},{features:vector(v)}],poses:new Float32Array([1,v])})
  return {scenario,A:side(-.7),B:side(.4,candidate('candidate'))}
}
const label={vote:'B',reason:'Postura',from:1,to:1,authorized:true}

test('portable policies reject incompatible normalization, weights and latent dimensions',()=>{
  const p=initialMotor()
  const x=Array(motorContract.input.split(' ').length).fill(.35)
  assert.equal(motorOutput(p.weights,x),0)
  for(const file of ['candidate','late','plateau']){
    const q=candidate(file)
    assert.deepEqual(readMotorPolicy(structuredClone(q)),q)
    assert.ok(Object.isFrozen(q.weights)&&Math.abs(motorOutput(q.weights,x))<1)
    assert.notEqual(motorOutput(q.weights,x),motorOutput(q.weights,x.map(n=>-n)))
  }
  for(const bad of [null,{}, {...p,weights:[0]}, {...p,generation:-1},{...p,extra:true},
    {...p,weights:p.weights.with(0,NaN)},{...p,weights:p.weights.with(0,Infinity)},
    {...p,contract:{...p.contract,hz:30}},{...p,contract:{...p.contract,input:'entity'}}])assert.throws(()=>readMotorPolicy(bad))
  assert.throws(()=>motorOutput(p.weights,[]))
  const adapter=motorAdapter({},null,[],1/60,1,9.81)
  assert.ok(adapter.status().fallback)
  assert.equal(adapter.apply(null,null,null,.22),.22)
})
test('authored NPC requires opt-in, valid geometry and portable weights after reopen',()=>{
  const doc=JSON.parse(readFileSync('examples/npc-fisico.json')).studioRecipes.items[0].data
  doc.npc.motorPolicy=candidate('candidate');doc.npc.bilateralReplant=true
  assert.deepEqual(compileNpc(JSON.parse(JSON.stringify(doc))).npc.motorPolicy,doc.npc.motorPolicy)
  for(const key of ['slope','obstacle','scale','stepHeight'])assert.throws(()=>compileNpc({...doc,npc:{...doc.npc,[key]:999}}))
  delete doc.npc.bilateralReplant
  assert.throws(()=>compileNpc(doc))
})
test('critical actors are promoted immediately and never demoted in recovery',()=>{
  const base={near:12,far:36,distance:120}
  assert.equal(motorTier(base),'far')
  assert.equal(motorTier({...base,distance:21}),'reduced')
  for(const key of ['important','impact','dynamic','transferring'])assert.equal(motorTier({...base,[key]:true}),'near')
})
test('blind and validation seeds never become optimization rows or human preference training',()=>{
  const seeds=new Set()
  for(const split of ['train','validation','blind'])for(let i=0;i<120;i++){
    const s=condition(split,i)
    assert.ok(!seeds.has(s.seed));seeds.add(s.seed)
    assert.deepEqual(s,condition(split,i))
  }
  for(const split of ['validation','blind']){
    const r=qualify(fixture(split),label,1)
    assert.equal(r.authorized,false)
    assert.deepEqual(fitPreferences([{...r,authorized:true}]).ids,[])
    assert.throws(()=>openRound({policy:initialMotor(),scenarios:[r.scenario],reviews:[],seed:2}))
    assert.throws(()=>selectMotor([initialMotor()],[c],[[{...receipt,split}]],fitPreferences([])))
  }
})
test('a review preserves interval and audit trail. A label never changes the selected policy',()=>{
  const exp=newExperiment(initialMotor()),before=structuredClone(exp.policies)
  const entries=['approve','reject','A','B','unsure'].map((vote,i)=>qualify(fixture(),{...label,vote},i+1))
  exp.reviews.push(...entries)
  assert.deepEqual(exp.policies,before)
  assert.deepEqual(entries[0].features.B,vector(.4))
  assert.deepEqual(fitPreferences(entries).ids,entries.slice(0,4).map(r=>r.id))
  assert.equal(fitPreferences([{...entries[1],authorized:false}]).ids.length,0)
  const a=fitPreferences([entries[2]]),b=fitPreferences([entries[3]])
  assert.ok(utility(receipt,b)>utility(receipt,a))
  assert.ok(utility({...receipt,impacts:0},b)<utility(receipt,a))
  assert.ok(utility({...receipt,finite:false},b)<utility(receipt,a))
  assert.ok(utility({...receipt,mm:90,pass:false},b)<utility(receipt,a))
  assert.throws(()=>featureMean(fixture().A.rows,2,1))
  const loaded=restoreExperiment(JSON.parse(JSON.stringify(exp)))
  assert.deepEqual(loaded.reviews,entries)
  loaded.reviews[0].features.B[0]=1
  assert.throws(()=>restoreExperiment(loaded))
})
test('paired optimization replays a paused batch and rejects a clean-count regression even with strong preference',()=>{
  const p=initialMotor(),reviews=[qualify(fixture(),label,1)],exp=newExperiment(p)
  exp.reviews=reviews
  const round=exp.running=openRound({policy:p,scenarios:[c],seed:123,reviews,objective:'control'})
  assert.deepEqual(round.options,proposals(p,123,1))
  assert.equal(nextRollout(round).index,0)
  round.results[0].push({...receipt,features:vector(-1)})
  const copy=restoreExperiment(JSON.parse(JSON.stringify(exp)))
  assert.equal(nextRollout(copy.running).index,0)
  assert.deepEqual(round.options,copy.running.options)
  assert.equal(nextRollout(round).index,1)
  round.results[1].push({...receipt,pass:false,features:vector(1),mm:4.01})
  round.results[2].push(receipt)
  const winner=closeRound(round)
  assert.equal(winner.best,2)
  assert.ok(winner.change>0)
  assert.equal(nextRollout(round),null)
  assert.equal(winner.policy.generation,1)
  assert.deepEqual(p,initialMotor())
})
