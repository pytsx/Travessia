import {fitPreferences,proposals,selectMotor,featureMean} from '@travessia/engine/motor-learning'
import {readMotorPolicy,motorOutput,motorCadence,responsiveContract,recoveryContract,rescueContract} from '@travessia/engine/articulated-research-v1'
import {trainingFingerprint} from '@travessia/engine/training-domain'
import {condition,isBenchmark} from './conditions.js'
import {compileNpc} from '../body-npc.js'

// Replay identifiers are change detectors for scientific bookkeeping only.
export const fingerprint=trainingFingerprint
export const pythonPolicy=p=>[responsiveContract.schema,recoveryContract.schema,rescueContract.schema].includes(p?.contract?.schema)
export function evidence(result,legacy=false){
  const {ms,...summary}=result.summary
  if(legacy)for(const key of ['airborne','strideTicks','maxTempo'])delete summary[key]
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
      const reference=a?.contract.schema===responsiveContract.schema?
        (x.length===5?motorCadence(a.weights,x).action:motorOutput(a.weights,x)):
        pythonPolicy(a)&&a.contract.schema===B.doc.npc.motorPolicy?.contract.schema?
          motorOutput(a.weights,x):0
      examples.push({t,x,action,reference})
    }
  }
  const record={version:1,examples,vote,reason,from,to,split:scenario.split,scenario,
    a:A.doc.npc.motorPolicy??null,b:B.doc.npc.motorPolicy??null,
    features:{A:featureMean(A.rows,from,to),B:featureMean(B.rows,from,to)},
    evidence:{A:evidence(A),B:evidence(B)},authorized:!!authorized&&scenario.split==='train'}
  return {...record,id:number+'-'+fingerprint(record)}
}
export function openRound({policy,scenarios,seed,reviews,objective}){
  if(pythonPolicy(readMotorPolicy(policy)))throw Error('R4 a R6 exigem o treinador Python local')
  if(!scenarios.length||scenarios.some(s=>s.split!=='train'))throw Error('Conjunto reservado')
  const preference=fitPreferences(reviews)
  const options=proposals(policy,seed,1)
  return {version:1,options,seed,scenarios,preference,objective,results:options.map(()=>[])}
}
export function nextRollout(round){
  const index=round.results.findIndex(rows=>rows.length<round.scenarios.length)
  if(index<0)return null
  return {index,scenario:round.scenarios[round.results[index].length],policy:round.options[index]}
}
export function closeRound(round){
  const {options,scenarios,results,objective,preference,seed}=round
  const decision=selectMotor(options,scenarios,results,preference,objective)
  return {...decision,seed,scenarios,objective,preference,results,parent:fingerprint(options[0]),
    change:decision.policy.weights.reduce((n,w,i)=>n+Number(w!==options[0].weights[i]),0)}
}
// Offer an unreviewed situation in the least-covered behavior family.
// The suggestion source is strictly the training partition, never validation/blind.
export function suggestedEpisode(experiment){
  const reviewed=experiment.reviews.filter(r=>r.split==='train'&&r.scenario?.split==='train')
  const seen=new Set(reviewed.map(r=>fingerprint(r.scenario))),coverage=new Map()
  for(const r of reviewed)coverage.set(r.scenario.kind,(coverage.get(r.scenario.kind)??0)+1)
  const fast=pythonPolicy(experiment.policies[experiment.selected])
  const candidates=Array.from({length:96},(_,i)=>condition('train',i,fast))
  candidates.sort((a,b)=>(coverage.get(a.kind)??0)-(coverage.get(b.kind)??0)||Number(seen.has(fingerprint(a)))-Number(seen.has(fingerprint(b)))||a.seed-b.seed)
  const scenario=candidates[0]
  return {scenario,reason:(coverage.get(scenario.kind)??0)===0?'Comportamento ainda não qualificado':'Ampliar cobertura deste comportamento'}
}
export function newExperiment(policy){
  return {schema:'travessia.studio.motor/1',policies:[readMotorPolicy(policy)],reviews:[],rounds:[],saved:[],validations:[],running:null,selected:0}
}
// The saved study owns the selected candidate; the applied NPC is a
// distinct authoring state. A frozen round owns B until explicitly discarded
// or completed. Never silently restart or retarget it to an older NPC.
const frozenPolicy=study=>study.running?.version===2?study.running.policy:study.running?.options?.[0]
export function requireMotorSelection(study,policy){
  const frozen=frozenPolicy(study)
  if(frozen&&fingerprint(policy)!==fingerprint(frozen))
    throw Error('Rodada em pausa. Conclua ou descarte antes de trocar B.')
}
export function resumeMotorStudy(study,applied=null,continuing=false){
  const frozen=frozenPolicy(study)
  const current=study.policies[study.selected]
  if(frozen&&!study.policies.some(p=>fingerprint(p)===fingerprint(frozen)))
    throw Error('Política da rodada ausente do estudo')
  const policy=frozen??(continuing||study.display||study.rounds.length||study.reviews.length?current:applied??current)
  const register=p=>{
    if(!p)return -1
    const valid=readMotorPolicy(p),known=study.policies.findIndex(x=>fingerprint(x)===fingerprint(valid))
    return known<0?study.policies.push(valid)-1:known
  }
  // The project policy remains available for explicit comparison without
  // changing the study's candidate or promoting anything into the NPC.
  if(applied)register(applied)
  study.selected=register(policy)
  return study.policies[study.selected]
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
    if(isBenchmark(c))return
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
    if(r.examples!==undefined){
      if(!Array.isArray(r.examples)||r.examples.length>24||r.examples.length&&(!r.authorized||r.split!=='train'||r.vote==='unsure')||
        r.examples.some(e=>!Number.isInteger(e.t)||e.t<r.from||e.t>r.to||!Array.isArray(e.x)||![5,58].includes(e.x.length)||e.x.some(v=>!Number.isFinite(v))||
          !Number.isFinite(e.action)||Math.abs(e.action)>1||!Number.isFinite(e.reference)||Math.abs(e.reference)>1))throw Error('Comandos supervisionados inválidos')
    }
  }
  for(const item of x.saved)train(item)
  for(const r of x.rounds){
    readMotorPolicy(r.policy)
    if(r.receipt!==undefined){
      const {request,plan,result}=r.receipt
      if(!r.run||result?.run!==r.run||result.parent!==r.parent||request?.parent!==r.parent||
        fingerprint(result.policy)!==fingerprint(r.policy)||fingerprint(result.results)!==fingerprint(r.results)||
        fingerprint(plan?.options)!==fingerprint(r.options)||fingerprint(request.scenarios)!==fingerprint(r.scenarios)||
        request.reviews.some(v=>!v.authorized||!x.reviews.some(item=>item.id===v.id&&item.authorized)))
        throw Error('O recibo do treinador não corresponde à rodada.')
    }
    r.scenarios.forEach(train)
    if(r.options!==undefined){
      if(!Array.isArray(r.options)||r.options.length!==3||!pythonPolicy(r.policy)||!r.options.every(p=>readMotorPolicy(p).contract===readMotorPolicy(r.policy).contract)||
        fingerprint(r.options[0])!==r.parent||fingerprint(r.options[r.best])!==fingerprint(r.policy))throw Error('Alternativas da rodada incompatíveis')
    }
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
    const authorized=new Set(x.reviews.filter(r=>r.authorized&&r.split==='train'&&r.vote!=='unsure').map(r=>r.id))
    if(!scenarios.length||scenarios.length>8||!Array.isArray(used)||new Set(used).size!==used.length||!used.every(id=>authorized.has(id))||
       !Number.isInteger(seed)||seed<1||seed>99999||!['control','contact','smooth'].includes(objective)||!pythonPolicy(readMotorPolicy(policy)))
      throw Error('Rodada Python inconsistente')
    // A ticket belongs to one process. Restore the frozen inputs and re-run
    // the paired episodes after restarting the trainer, never invent receipts.
    x.running={version:2,policy:readMotorPolicy(policy),seed,objective,scenarios,ids:used,episodes:[]}
  }else if(x.running){
    const {options,scenarios,results,preference}=x.running
    scenarios.forEach(train)
    if(!scenarios.length||scenarios.length>8||options.length!==3||results.length!==3||
       JSON.stringify(options)!==JSON.stringify(proposals(readMotorPolicy(options[0]),x.running.seed,1))||
       JSON.stringify(preference)!==JSON.stringify(fitPreferences(x.reviews.filter(r=>preference.ids.includes(r.id)))))throw Error('Rodada inconsistente')
    // Recompute incomplete rollouts from immutable inputs after disk import.
    x.running.results=options.map(()=>[])
  }
  // Recover studies written by earlier editors that accidentally selected
  // an applied NPC policy while a different immutable round was paused.
  // Missing parent/history is incompatible, not a reason to invent one.
  if(x.running)resumeMotorStudy(x,null,true)
  if(x.exchanges!==undefined){
    if(!Array.isArray(x.exchanges))throw Error('Registros de treinador inválidos')
    const requests=new Set()
    for(const r of x.exchanges){
      if(!r||!['id','parent','parentGeneration','contract','domain','domainVersion','backend'].every(k=>Object.hasOwn(r,k))||
        Object.keys(r).some(k=>!['id','parent','parentGeneration','contract','domain','domainVersion','backend','result'].includes(k))||
        !/^[0-9a-f]{8}$/.test(r.id)||requests.has(r.id)||r.domain!=='motor'||r.domainVersion!==1||r.backend!=='motor-research-v1'||
        !x.policies.some(p=>fingerprint(p)===r.parent&&p.generation===r.parentGeneration&&p.contract.schema===r.contract)||
        (r.result!==undefined&&!x.policies.some(p=>fingerprint(p)===r.result&&p.generation>r.parentGeneration&&p.contract.schema===r.contract)))throw Error('Registro de treinador inválido')
      requests.add(r.id)
    }
  }
  if(x.lineage!==undefined){
    if(!Array.isArray(x.lineage)||new Set(x.lineage.map(r=>r?.child)).size!==x.lineage.length||x.lineage.some(r=>!r||Object.keys(r).sort().join(' ')!=='child parent'||r.child===r.parent||
      !x.policies.some(p=>fingerprint(p)===r.child&&x.policies.some(parent=>fingerprint(parent)===r.parent&&p.contract===parent.contract&&p.generation>parent.generation))))throw Error('Ancestralidade de política inválida')
  }
  fitPreferences(x.reviews)
  return x
}
