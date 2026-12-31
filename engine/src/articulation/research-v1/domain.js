import {trainingDomain} from '../../training-domain.js'
import {readMotorPolicy} from './motor-policy.js'
export const motorTrainingDomain=trainingDomain({id:'motor',version:1,backend:'motor-research-v1',parsePolicy:readMotorPolicy})
