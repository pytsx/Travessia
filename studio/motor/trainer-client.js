import {motorOutput,motorCadence,motorCommand,readMotorPolicy,responsiveContract} from '@travessia/engine/articulated-research-v1'
import {fingerprint,pythonPolicy} from './experiment.js'

export const trainable=pythonPolicy
export function parity(policy,probes){
  const p=readMotorPolicy(policy)
  if(!trainable(p)||!Array.isArray(probes)||probes.length<3)throw Error('Sem prova de inferência')
  let error=0
  for(const {x,base,min,max,action,smooth,target} of probes){
    const stride=x.length===5?motorCadence(p.weights,x):null
    const a=stride?.action??motorOutput(p.weights,x),cmd=stride??motorCommand(a,x[40],base,min,max)
    error=Math.max(error,Math.abs(a-action),Math.abs(cmd.smooth-smooth),Math.abs(cmd.target-target))
  }
  if(!Number.isFinite(error)||error>1e-12)throw Error('Paridade Python/JS recusada')
  return {count:probes.length,error}
}

export function approvedReviews(reviews,policy){
  return reviews.filter(r=>r.authorized===true&&r.split==='train'&&r.scenario.split==='train'&&r.vote!=='unsure')
    .map(({id,authorized,split,scenario,vote,from,to,reason,features,b,examples=[]})=>
      ({id,authorized,split,seed:scenario.seed,vote,from,to,reason,features,
        // Segment preferences transfer. Action labels require the same gate.
        examples:policy&&policy.contract.schema!==b?.contract?.schema?[]:examples}))
}

export function trainerClient(){
  const token=document.querySelector('meta[name=travessia-trainer]')?.content
  const origin=!!token&&location.protocol==='http:'&&location.hostname==='127.0.0.1'
  let available=origin
  async function send(action,payload){
    if(!origin)throw Error('Abra o Studio pelo Treinar.cmd')
    let response
    try{
      response=await fetch('/motor/'+action,{method:'POST',mode:'same-origin',redirect:'error',
        headers:{'Content-Type':'application/json','X-Travessia':token},body:JSON.stringify(payload),
        signal:AbortSignal.timeout(60000)})
    }catch{available=false;throw Error('Treinador indisponível. Salve o estudo e reabra pelo Treinar.cmd.')}
    const data=await response.json()
    if(!response.ok){if(response.status===403)available=false;throw Error(data?.error||'Treinador recusou a solicitação')}
    available=true;return data
  }
  return {get connected(){return available},origin,async history(){
    return (await send('history',{})).versions.map(v=>({...v,policy:readMotorPolicy(v.policy)}))
  },async start(round,reviews){
    const {policy,scenarios,seed,objective,episodes,ids}=round
    const feedback=approvedReviews(reviews,policy).filter(r=>ids.includes(r.id))
    if(feedback.length!==ids.length||scenarios.some(c=>c.split!=='train'))throw Error('Dados de treino incompatíveis')
    const plan=await send('start',{policy,scenarios,seed,objective,episodes,parent:fingerprint(policy),
      ...(policy.contract.schema!==responsiveContract.schema?{rise:JSON.parse(document.getElementById('studio-motor-rise').textContent)}:{}),
      references:document.getElementById('studio-motor-references').textContent,reviews:feedback})
    const options=plan.options.map(readMotorPolicy)
    if(typeof plan.ticket!=='string'||!/^[a-f0-9]{32}$/.test(plan.ticket)||options.length!==3||fingerprint(options[0])!==fingerprint(policy)||
      options.slice(1).some(p=>p.contract!==policy.contract||p.generation!==policy.generation+1)||
      JSON.stringify(plan.preference?.ids)!==JSON.stringify(ids))throw Error('Rodada Python incompatível com a entrada')
    const comparisons=options.map((p,i)=>parity(p,plan.probes[i]))
    return {ticket:plan.ticket,options,comparisons}
  },async finish(round){
    const {ticket,results,options}=round
    const {probes,...result}=await send('finish',{ticket,results})
    const policy=readMotorPolicy(result.policy)
    if(!Number.isInteger(result.best)||result.best<0||result.best>=options.length||
      JSON.stringify(policy)!==JSON.stringify(options[result.best])||result.parent!==fingerprint(options[0])||
      JSON.stringify(result.results)!==JSON.stringify(results)||JSON.stringify(result.preference?.ids)!==JSON.stringify(round.ids)||
      !Array.isArray(result.scores)||result.scores.length!==3||result.scores.some(n=>!Number.isFinite(n)))throw Error('Resultado não corresponde à rodada')
    return {...result,policy,parity:parity(policy,probes)}
  }}
}
