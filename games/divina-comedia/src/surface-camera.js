// Presentation only: actual authored surface classifier in Game.environment.
// No sand/grass invented; gait always shares the real footfall phase.
export const surfaceCameraProfiles=Object.freeze({
  soil:Object.freeze({bob:1,lateral:1,inertia:1,settle:1,shape:1}),
  stone:Object.freeze({bob:1.25,lateral:.82,inertia:1.12,settle:1.25,shape:1.6}),
  mud:Object.freeze({bob:.75,lateral:1.14,inertia:.8,settle:.65,shape:.75}),
  ice:Object.freeze({bob:.68,lateral:1.1,inertia:1.25,settle:.82,shape:1.15}),
  water:Object.freeze({bob:.82,lateral:.85,inertia:.8,settle:.72,shape:.85})
})
