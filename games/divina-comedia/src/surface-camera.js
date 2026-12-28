// Presentation only: actual authored surface classifier in Game.environment.
// No sand/grass invented; gait always shares the real footfall phase.
export const surfaceCameraProfiles=Object.freeze({
  soil:Object.freeze({bob:1,lateral:1,inertia:1,settle:1,shape:1}),
  stone:Object.freeze({bob:1.25,lateral:.82,inertia:1.12,settle:1.25,shape:1.6}),
  mud:Object.freeze({bob:.75,lateral:1.14,inertia:.8,settle:.65,shape:.75})
  // Ice, water and any unapproved/unclassified material use neutral defaults.
})

// Divina presentation: halve the terrain contribution along the lateral
// axis, including the saturated range. Pitch, response and other layers
// retain the engine defaults.
export const terrainSlopeCameraProfile=Object.freeze({rollGain:.4,maxRoll:Math.PI/16})

// Approved first-person grounded terrain response; no game mechanics.
// Divina owns activation; the shared engine remains opt-in for other games.
export const terrainStabilityRequested=(search='')=>new URLSearchParams(search).get('cameraStability')!=='0'
export const terrainStabilityProfile=Object.freeze({eyeResponse:10,maxEyeCorrection:.08,normalResponse:18,groundedHold:.05})
