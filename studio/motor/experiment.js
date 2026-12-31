import {featureMean} from '@travessia/engine/motor-learning'
import {readMotorPolicy,motorOutput,motorCadence,responsiveContract} from '@travessia/engine/articulated-body'
import {condition} from './conditions.js'
import {compileNpc} from '../body-npc.js'

// Replay identifiers are change detectors for scientific bookkeeping only.
export function fingerprint(data){
  let hash=2166136261
  for(const x of JSON.stringify(data))hash=Math.imul(hash^x.charCodeAt(0),16777619)
  return (hash>>>0).toString(16).padStart(8,'0')
}
export function evidence(result){
  const {ms,...summary}=result.summary
  const trajectory=fingerprint(result.rows)
  let hash=0
  for(const x of new Uint32Array(result.poses.buffer))hash=Math.imul(hash^x,16777619)
  return {summary,trajectory,pose:hash>>>0,anatomy:fingerprint(result.doc.articulation)}
}
export function qualify(pair,{vote,reason,from,to,authorized},number){
  const {A,B,scenario}=pair
  if(!['approve','reject','A','B','unsure'].includes(vote)||A.summary.seed!==scenario.seed||
    B.summary.seed!==scenario.seed||A.summary.split!==scenario.split||B.summary.split!==scenario.split)throw Error('Par incompatível')
  // One actual commanded axis per selected frame. Only an authorized
  // training interval leaves the editor. A is queried at B's same state.
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||from>to||to>=B.rows.length||to>=A.rows.length)
    throw Error('Intervalo inválido')
  const examples=[]
  if(authorized&&scenario.split==='train'&&vote!=='unsure'){
    const a=A.doc.npc.motorPolicy
    const rows=B.rows.slice(from,to+1).filter(r=>r.axis?.x)
    for(let i=0;i<Math.min(24,rows.length);i++){
      const {t,axis:{x,action}}=rows[Math.floor(i*rows.length/Math.min(24,rows.length))]
      const reference=a?.contract.schema===responsiveContract.schema?(x.length===5?motorCadence(a.weights,x).action:motorOutput(a.weights,x)):0
      examples.push({t,x,action,reference})
    }
  }
  const record={version:1,examples,vote,reason,from,to,split:scenario.split,scenario,
    a:A.doc.npc.motorPolicy??null,b:B.doc.npc.motorPolicy??null,
    features:{A:featureMean(A.rows,from,to),B:featureMean(B.rows,from,to)},
    evidence:{A:evidence(A),B:evidence(B)},authorized:!!authorized&&scenario.split==='train'}
  return {...record,id:number+'-'+fingerprint(record)}
}
export function nextRollout(round){
  const index=round.results.findIndex(rows=>rows.length<round.scenarios.length)
  if(index<0)return null
  return {index,scenario:round.scenarios[round.results[index].length],policy:round.options[index]}
}
export function newExperiment(policy){
  return {schema:'travessia.studio.motor/1',policies:[readMotorPolicy(policy)],reviews:[],rounds:[],saved:[],validations:[],running:null,selected:0}
}
export function restoreExperiment(x){
  if(x.schema!=='travessia.studio.motor/1'||!['policies','reviews','rounds','saved','validations'].every(k=>Array.isArray(x[k]))||
    !Number.isInteger(x.selected)||!x.policies[x.selected])throw Error('Experimento inválido')
  x.policies=x.policies.map(readMotorPolicy)
  const train=c=>{
    if(c.split!=='train')throw Error('Partição reservada')
    if(!c.document&&JSON.stringify(c)!==JSON.stringify(condition('train',c.seed-100000,c.fast)))throw Error('Cenário reservado')
    if(c.document){
      if(c.seed!==400000+parseInt(fingerprint(c.document),16))throw Error('Seed de autoria inválida')
      compileNpc(c.document)
    }
  }
  const check=c=>{
    if(c.split==='train')return train(c)
    if(c.split!=='validation'||JSON.stringify(c)!==JSON.stringify(condition('validation',c.seed-200000,c.fast)))throw Error('Caso reservado inválido')
  }
  if(x.display){
    check(x.display.scenario)
    if(x.display.a)readMotorPolicy(x.display.a)
  }
  const ids=new Set()
  for(const r of x.reviews){
    if(r.split!==r.scenario.split||r.authorized&&r.split!=='train')throw Error('Qualificação inválida')
    check(r.scenario)
    if(ids.has(r.id))throw Error('Qualificação duplicada')
    ids.add(r.id)
    for(const p of [r.a,r.b])if(p)readMotorPolicy(p)
    const {id,...record}=r
    if(id.split('-')[1]!==fingerprint(record))throw Error('Qualificação alterada')
  }
  for(const item of x.saved)train(item)
  for(const r of x.rounds){
    readMotorPolicy(r.policy)
    r.scenarios.forEach(train)
    if(!Number.isInteger(r.best)||!r.results[r.best]||!r.scores.every(Number.isFinite)||
      !r.preference.ids.every(id=>ids.has(id))||r.results.some(batch=>batch.length!==r.scenarios.length||
        batch.some((row,i)=>row.split!=='train'||row.seed!==r.scenarios[i].seed)))throw Error('Histórico de treino inválido')
  }
  for(const v of x.validations){
    if(v.a)readMotorPolicy(v.a)
    readMotorPolicy(v.b)
    if(v.rows.length!==4)throw Error('Validação incompleta')
    for(const {c,metrics} of v.rows){
      if(c.split!=='validation'||metrics.length!==2||metrics.some(m=>m.split!==c.split||m.seed!==c.seed))throw Error('Partição inválida')
      check(c)
    }
  }
  if(x.running?.version===2){
    const {policy,seed,objective,scenarios,ids:used}=x.running
    scenarios.forEach(train)
    const authorized=new Set(x.reviews.filter(r=>r.authorized&&r.vote!=='unsure').map(r=>r.id))
    if(!scenarios.length||scenarios.length>8||!used.every(id=>authorized.has(id))||
       !Number.isInteger(seed)||seed<1||seed>99999||!['control','contact','smooth'].includes(objective)||
       readMotorPolicy(policy).contract!==responsiveContract)
      throw Error('Rodada inconsistente')
    // Tickets and partial receipts are process-local. Rebuild the entire
    // paired round after import, using its frozen set of authorized votes.
    x.running={version:2,policy,seed,objective,scenarios,ids:used,episodes:[]}
  }else if(x.running){
    const {options,scenarios,results,preference}=x.running
    scenarios.forEach(train)
    if(!scenarios.length||scenarios.length>8||options.length!==3||results.length!==3||
       !preference.ids.every(id=>ids.has(id)))throw Error('Rodada inconsistente')
    options.forEach(readMotorPolicy)
    // Recompute incomplete rollouts from immutable inputs after disk import.
    x.running.results=options.map(()=>[])
  }
  for(const r of x.reviews)for(const v of [r.features.A,r.features.B]){
    if(!Array.isArray(v)||v.length!==6||v.some(n=>!Number.isFinite(n)||Math.abs(n)>1))throw Error('Avaliação inválida')
  }
  return x
}
