export { motorContract, stalledContract, plateauContract, responsiveContract, recoveryContract, rescueContract, motorCommand, motorCadence, readMotorPolicy, motorOutput, motorTier } from './motor-policy.js'
export { validateBody, protectiveBody, humanoidBody, quadrupedBody } from './recipe.js'
export { createBodySupport, supportBase } from './support.js'
export { createArticulatedBody, bindHumanoidBody } from './controller.js'
export { bodyDebug } from '../debug.js'
export { createIntentBody } from './intent.js'
export { createArticulatedContacts } from './contacts.js'
export { validateBodyDefinition } from './recipe.js'

// Optional native fluid environment and measured aquatic admission policy.
export {fieldFluidSampler} from '../fluid.js'
export {classifyAquaticSupport,createAquaticRecoveryEligibility} from '../aquatic-recovery.js'
export { fitHumanoidIntentProfile, prepareHumanoidIntentProfile } from './intent-profile.js'

export {motorResearchWorld} from './world.js'
export {motorTrainingDomain} from './domain.js'
