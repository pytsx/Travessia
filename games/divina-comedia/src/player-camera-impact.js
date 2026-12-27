import { createComposedCameraImpact } from '@travessia/engine/camera-effects'
import { playerImpactProfile, playerHitProfile } from './player-impact.js'
// Gameplay owns the accepted aim clock; this adapter only supplies profiles.
export const createPlayerCameraImpact=()=>createComposedCameraImpact(playerImpactProfile,playerHitProfile)
