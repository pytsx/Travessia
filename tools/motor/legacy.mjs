// Historical R1–R3 reproduction only. Never imported by Studio or Play.
import {motorContract,readMotorPolicy} from '@travessia/engine/articulated-body'
import {randomStream} from '@travessia/engine/motor-learning'
import {fingerprint} from '../../studio/motor/experiment.js'

export function initialMotor(seed=17){
  const rng=randomStream(seed)
  // Zero readout: the first run issues precisely the base targets.
  const weights=Array.from({length:motorContract.count},(_,i)=>i<motorContract.count-motorContract.hidden-1?
    +((rng()-.5)*.68).toFixed(7):0)
  return readMotorPolicy({contract:motorContract,generation:0,weights})
}
const clamp=x=>Math.max(-1,Math.min(1,x))
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
// Bradley–Terry on measured segment features. Ambiguity is archived, not
// interpreted as a vote. Unary judgements use the neutral origin.
export function fitPreferences(records){
  const used=records.filter(r=>r.authorized===true&&r.split==='train'&&r.vote!=='unsure'&&
    ['A','B','approve','reject'].includes(r.vote))
  const w=Array(6).fill(0)
  for(let epoch=0;epoch<24;epoch++)for(const r of used){
    const pair=r.vote==='A'||r.vote==='B'
    const a=r.features.A,b=r.features.B
    if(![a,b].every(row=>Array.isArray(row)&&row.length===6&&row.every(v=>Number.isFinite(v)&&Math.abs(v)<=1)))throw Error('Invalid feedback')
    const d=b.map((v,i)=>(pair?v-a[i]:v)*(['A','reject'].includes(r.vote)?-1:1))
    const gradient=1/(1+Math.exp(dot(w,d)))
    w.forEach((v,i)=>{w[i]=v*.996+.16*gradient*d[i]})
  }
  return {ids:used.map(r=>r.id),w}
}
export function utility(row,preference,objective='control'){
  const {impacts,requested,returnTick,post,mm,fullMm,slip,spin,head,effort,margin,assistance,features}=row
  if(impacts!==requested||!row.finite||row.fallback||![mm,fullMm,slip,spin,head,effort,margin,assistance,...features].every(Number.isFinite))return -100
  const physical=row.pass?12:returnTick!=null&&post>=120?4:0
  const style=objective==='smooth'?2:1
  const safety=objective==='contact'?2:1
  // Preferences can break ties, never change the geometric test.
  return physical+Math.min(post,120)/120+clamp(margin/.2)-safety*(Math.min(mm,18)*.24+Math.min(fullMm,25)*.06)-
    style*(slip+spin*.06+head*.005+effort*.001)-assistance*.0003+
    (row.pass ? .35 : .12)*clamp(dot(preference.w,features))
}
// Sample symmetric directions with common random numbers. Include the
// incumbent. Replay winners on validation separately, never in this reducer.
export function proposals(policy,seed,directions=2){
  const rng=randomStream(seed),base=readMotorPolicy(policy),options=[base]
  for(let k=0;k<directions;k++){
    const d=base.weights.map((_,i)=>(rng()-.5)*(i<base.weights.length-9?.09:.48))
    for(const sign of [-1,1])options.push(readMotorPolicy({...base,generation:base.generation+1,
      weights:base.weights.map((v,i)=>+Math.max(-4,Math.min(4,v+sign*d[i])).toFixed(7))}))
  }
  return options
}
export function selectMotor(options,cases,results,preference,objective){
  if(!cases.length||cases.some(c=>c.split!=='train')||options.length!==results.length||
    results.some(batch=>batch.length!==cases.length||batch.some((row,i)=>row.split!=='train'||row.seed!==cases[i].seed)))
    throw Error('Treino exige episódios pareados exclusivos de treino')
  const scores=results.map(batch=>batch.reduce((s,x)=>s+utility(x,preference,objective),0)/batch.length)
  // With feedback, a preference may never veto the best objective tier
  // in this batch. Keep every automatic failure visible in the receipts.
  const tiers=results.map(batch=>batch.filter(x=>x.pass).length)
  const eligible=scores.map((score,i)=>preference.ids.length&&tiers[i]<Math.max(...tiers)?-Infinity:score)
  const best=eligible.indexOf(Math.max(...eligible))
  return {policy:options[best],best,scores}
}
export function openRound({policy,scenarios,seed,reviews,objective}){
  if(!scenarios.length||scenarios.some(s=>s.split!=='train'))throw Error('Conjunto reservado')
  const preference=fitPreferences(reviews)
  const options=proposals(policy,seed,1)
  return {version:1,options,seed,scenarios,preference,objective,results:options.map(()=>[])}
}
export function closeRound(round){
  const {options,scenarios,results,objective,preference,seed}=round
  const decision=selectMotor(options,scenarios,results,preference,objective)
  return {...decision,seed,scenarios,objective,preference,results,parent:fingerprint(options[0]),
    change:decision.policy.weights.reduce((n,w,i)=>n+Number(w!==options[0].weights[i]),0)}
}
