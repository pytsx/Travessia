// Isolated weather presentation pilot. Coverage is opacity contribution,
// not a percentage of physically simulated cloud volume. Keep the original
// region palette, analytic texture, wind, atmospheric optics and sun.
export const divinaCloudProfile = Object.freeze({
  clear:Object.freeze({coverage:.78,densityBias:-.045,formationScale:1.12}),
  rain:Object.freeze({coverage:.95,densityBias:.02,formationScale:.88}),
  storm:Object.freeze({coverage:1,densityBias:.045,formationScale:.74}),
  fog:Object.freeze({coverage:.95,densityBias:0,formationScale:1}),
})
