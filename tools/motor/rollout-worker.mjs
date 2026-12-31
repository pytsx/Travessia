// The actual Studio episode runner, without WebGL or duplicated physics.
import {prepare,episode} from '../../studio/motor/episode.js'
import {readTrainerRequest} from '../../studio/motor/trainer-exchange.js'
import {readMotorPolicy} from '@travessia/engine/motor-policy-format'
import {fingerprint} from '../../studio/motor/experiment.js'
const lib=await prepare()
export function evaluatePair({request,scenarioIndex,policy,reference='parent'}){
 const accepted=readTrainerRequest(request)
 if(!Number.isInteger(scenarioIndex)||scenarioIndex<0||scenarioIndex>=accepted.scenarios.length)throw Error('Cenário ausente do lote')
 const candidate=readMotorPolicy(policy)
 if(candidate.contract.schema!==accepted.policy.contract.schema||candidate.generation<accepted.policy.generation)throw Error('Política candidata incompatível')
 if(!['parent','physical'].includes(reference))throw Error('Referência inválida')
 const scenario=accepted.scenarios[scenarioIndex],baseline=reference==='physical'?null:accepted.policy
 const A=episode(lib,scenario,baseline),B=episode(lib,scenario,candidate)
 return {schema:'travessia.training.rollout/1',request:accepted.id,domain:accepted.domain,backend:accepted.backend,
   seed:scenario.seed,scenario:fingerprint(scenario),reference:baseline?fingerprint(baseline):null,candidate:fingerprint(candidate),A,B}
}
