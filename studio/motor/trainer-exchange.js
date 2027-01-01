// Portable boundary for an external Python/PyTorch trainer. No network or
// trainer is implied by exporting this request. The game never reads a request.
import {readMotorPolicy} from '@travessia/engine/motor-policy-format'
import {proposals,fitPreferences} from '@travessia/engine/motor-learning'
import {pythonPolicy,fingerprint,restoreExperiment,suggestedEpisode} from './experiment.js'
import {condition} from './conditions.js'
import {compileNpc} from '../body-npc-document.js'
const schema='travessia.training.request/1',responseSchema='travessia.training.result/1'
export function makeTrainerRequest(experiment,scenario,objective='control'){
  const study=restoreExperiment(structuredClone(experiment))
  if(!['control','contact','smooth'].includes(objective))throw Error('Objetivo inválido')
  const policy=readMotorPolicy(study.policies[study.selected])
  if(pythonPolicy(policy))throw Error('R4 a R6 usam o treinador local conectado. Exporte o estudo para continuar em outro Studio.')
  const reviews=study.reviews.filter(r=>r.authorized===true&&r.split==='train'&&r.scenario.split==='train'&&r.vote!=='unsure')
  if(scenario?.split==='train'){
    if(scenario.document){if(scenario.seed!==400000+parseInt(fingerprint(scenario.document),16))throw Error('Seed de autoria inválida');compileNpc(scenario.document)}
    else if(JSON.stringify(scenario)!==JSON.stringify(condition('train',scenario.seed-100000,scenario.fast)))throw Error('Cenário reservado')
  }
  const cases=[...(scenario?.split==='train'?[scenario]:[]),...reviews.map(r=>r.scenario),...study.saved]
  if(!cases.length)cases.push(suggestedEpisode(study).scenario)
  // Deduplicate by complete scenario identity (not only its numerical seed).
  const scenarios=[...new Map(cases.map(c=>[fingerprint(c),c])).values()]
  const rounds=study.rounds.filter(r=>!pythonPolicy(readMotorPolicy(r.policy))).map(r=>{
    const parent=study.policies.find(p=>fingerprint(p)===r.parent)
    if(!parent)throw Error('Política ancestral ausente do histórico')
    const candidates=proposals(parent,r.seed,1)
    if(candidates.length!==r.results.length||!r.preference.ids.every(id=>reviews.some(v=>v.id===id)))throw Error('Recibos de treino incompatíveis')
    return {seed:r.seed,parent:r.parent,objective:r.objective,scenarios:r.scenarios,
      candidates,receipts:r.results,preferenceIds:r.preference.ids,scores:r.scores,selected:r.best}
  })
  const body={schema,domain:'motor',domainVersion:1,backend:'motor-research-v1',provider:'external-python',
    policy,parent:fingerprint(policy),objective,scenarios,feedback:reviews,preference:fitPreferences(reviews),rounds,
    authority:'travessia-rapier-headless-v1'}
  return {...body,id:fingerprint(body)}
}
// The Python evaluator only receives explicitly exported training cases.
export function readTrainerRequest(request){
  if(!request||request.schema!==schema||request.domain!=='motor'||request.domainVersion!==1||request.backend!=='motor-research-v1'||request.provider!=='external-python'||
    request.authority!=='travessia-rapier-headless-v1'||!Array.isArray(request.scenarios)||!request.scenarios.length||!Array.isArray(request.feedback)||!Array.isArray(request.rounds))throw Error('Lote incompatível')
  const {id,...body}=request
  if(id!==fingerprint(body)||request.parent!==fingerprint(readMotorPolicy(request.policy)))throw Error('Identidade do lote divergente')
  if(pythonPolicy(request.policy))throw Error('Use o treinador local conectado')
  for(const scenario of request.scenarios){
    if(scenario?.split!=='train')throw Error('Partição reservada')
    if(scenario.document){if(scenario.seed!==400000+parseInt(fingerprint(scenario.document),16))throw Error('Seed de autoria inválida');compileNpc(scenario.document)}
    else if(JSON.stringify(scenario)!==JSON.stringify(condition('train',scenario.seed-100000,scenario.fast)))throw Error('Cenário reservado')
  }
  if(request.feedback.some(r=>r.authorized!==true||r.split!=='train'||r.scenario?.split!=='train'||r.vote==='unsure'))throw Error('Avaliação não autorizada')
  if(request.rounds.some(r=>r.scenarios?.some(c=>c.split!=='train')||r.receipts?.some(rows=>rows.some(row=>row.split!=='train'))))throw Error('Partição reservada')
  return request
}
export function trainerRequestReceipt(request){
  return {id:request.id,parent:request.parent,parentGeneration:request.policy.generation,
    contract:request.policy.contract.schema,domain:request.domain,domainVersion:request.domainVersion,backend:request.backend}
}
export function readTrainerResult(receipt,result){
  if(!receipt||!result||Object.keys(result).sort().join(' ')!=='backend domain domainVersion parent policy request schema'||
    result.schema!==responseSchema||result.domain!==receipt.domain||result.domainVersion!==receipt.domainVersion||
    result.backend!==receipt.backend||result.request!==receipt.id||result.parent!==receipt.parent)
    throw Error('Resultado do treinador não corresponde ao pedido')
  const policy=readMotorPolicy(result.policy)
  if(policy.generation<=receipt.parentGeneration||policy.contract.schema!==receipt.contract)throw Error('Versão da candidata incompatível')
  const id=fingerprint(policy)
  if(receipt.result&&receipt.result!==id)throw Error('Pedido já recebeu uma candidata diferente')
  return {policy,id}
}
