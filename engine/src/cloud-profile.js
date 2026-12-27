// Authored cloud formation parameters, not a weather simulator. The fixed
// climate state remains the only source of rain, fog, storm and wind time.
const modes = ['clear', 'rain', 'storm', 'fog']
const channels = ['coverage', 'densityBias', 'formationScale']
const skyChannels = [...channels,'skyOvercast']
const appearanceKeys=['skyLight','fogLight','fogDensity','ambientLight']
const bounded = (x, min, max) => Number.isFinite(x) && x >= min && x <= max
const strict = (value, keys) => value && Object.getPrototypeOf(value) === Object.prototype &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
const defined = new WeakSet(),definedStorm=new WeakSet()
export function defineCloudProfile(profile) {
  if (defined.has(profile)) return profile
  if (!strict(profile, modes)) throw new TypeError('Invalid cloud profile modes')
  const explicitSky=modes.every(mode=>Object.hasOwn(profile[mode]??{},'skyOvercast'))
  const keys=explicitSky?skyChannels:channels
  const value = Object.fromEntries(modes.map(mode => {
    const p = profile[mode]
    if (!strict(p, keys) || !bounded(p.coverage, 0, 1) ||
      !bounded(p.densityBias, -.25, .25) || !bounded(p.formationScale, .5, 2) ||
      (explicitSky&&!bounded(p.skyOvercast,0,1)))
      throw new RangeError('Invalid cloud formation profile: ' + mode)
    return [mode, Object.freeze({...p})]
  }))
  Object.freeze(value)
  defined.add(value)
  return value
}
const ease = value => { const t = Math.max(0, Math.min(1, value)); return t*t*(3-2*t) }
const mix = (a,b,t) => t===0?a:t===1?b:a+(b-a)*t

// Native climate settles at rain=.58 for the rainy front and storm=1 for
// the severe front. Use the actual continuous intensities, not the requested
// mode (including auto/transition); fog yields to falling rain, then storm.
export function sampleCloudProfile(profile, state, out = {}) {
  if (!defined.has(profile) || ![state?.rain,state?.fog,state?.storm].every(v=>bounded(v,0,1)))
    throw new RangeError('Expected defined cloud profile and bounded climate')
  const fog=ease(state.fog),rain=ease(state.rain/.58),storm=ease(state.storm)
  for (const key of Object.hasOwn(profile.clear,'skyOvercast')?skyChannels:channels) {
    const calm=mix(profile.clear[key],profile.fog[key],fog)
    const wet=mix(calm,profile.rain[key],rain)
    out[key]=mix(wet,profile.storm[key],storm)
  }
  // Without an authored override the legacy optical overcast remains exact.
  if(!Object.hasOwn(profile.clear,'skyOvercast'))out.skyOvercast=Math.min(1,state.rain*.69+state.fog*.48+state.storm*.15)
  return out
}

// Optional storm optical grade. It does not affect climate, rain, hazards,
// sun position, or the additive lightning terms. Unit scales are neutral.
export function defineStormAppearance(value){
  if(definedStorm.has(value))return value
  if(!strict(value,appearanceKeys)||!bounded(value.skyLight,.25,1)||
    !bounded(value.fogLight,.25,1)||!bounded(value.fogDensity,.6,1.2)||
    !bounded(value.ambientLight,.25,1))throw new RangeError('Invalid storm appearance')
  const result=Object.freeze({...value});definedStorm.add(result);return result
}
export function sampleStormAppearance(profile,storm,out={}){
  if((profile!==undefined&&!definedStorm.has(profile))||!bounded(storm,0,1))throw new RangeError('Expected defined storm appearance and bounded intensity')
  const strength=ease(storm)
  for(const key of appearanceKeys)out[key]=profile?mix(1,profile[key],strength):1
  return out
}

// Optional rain-only optical density coefficient. Severe storms retain their
// independent authored density; clear/fog without rain remain neutral.
export function defineRainFogDensity(value){
  if(!bounded(value,.6,1.2))throw new RangeError('Invalid rain fog density')
  return value
}
export function sampleRainFogDensity(value,state){
  if(value===undefined)return 1
  defineRainFogDensity(value)
  if(!bounded(state?.rain,0,1)||!bounded(state?.storm,0,1))throw new RangeError('Expected bounded rain climate')
  return mix(1,value,ease(state.rain/.58)*(1-ease(state.storm)))
}
