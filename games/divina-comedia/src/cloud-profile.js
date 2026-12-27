// Game-authored weather optics. Coverage is opacity contribution, not a
// percentage of physically simulated cloud volume. Sky overcast is optical
// only; rain/fog/hazards remain driven by their native climate state.
export const shownDivinaCloudProfile = Object.freeze({
  clear:Object.freeze({coverage:.78,densityBias:-.045,formationScale:1.12}),
  rain:Object.freeze({coverage:.95,densityBias:.02,formationScale:.88}),
  storm:Object.freeze({coverage:1,densityBias:.045,formationScale:.74}),
  fog:Object.freeze({coverage:.95,densityBias:0,formationScale:1}),
})
export const divinaCloudProfile = Object.freeze({
  clear:Object.freeze({...shownDivinaCloudProfile.clear,skyOvercast:0}),
  // The previously shown storm sky is now the rainy sky.
  rain:Object.freeze({...shownDivinaCloudProfile.storm,skyOvercast:1}),
  storm:Object.freeze({...shownDivinaCloudProfile.storm,skyOvercast:1}),
  fog:Object.freeze({...shownDivinaCloudProfile.fog,skyOvercast:.48}),
})
export const divinaStormAppearance=Object.freeze({skyLight:.55,fogLight:.46,fogDensity:.82,ambientLight:.72})

export const divinaRainFogDensity=.83
