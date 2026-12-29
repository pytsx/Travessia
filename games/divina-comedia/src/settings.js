import {booleanPreference,applyBooleanPreference} from '@travessia/engine'

// Stored booleans are explicit player preferences. Legacy saves never stored
// postprocessing (the B key only changed the live renderer), so a missing or
// damaged value inherits this game's declared visual default.
export function postprocessingPreference(saved, visuals) {
  return booleanPreference(saved,'postprocessing',visuals.postprocessing)
}

// Keep preference distinct from actual hardware availability. A failed HDR
// capability check must not silently convert the player's preference to off.
export function setPostprocessingPreference(settings, enabled, display) {
  return applyBooleanPreference(settings,'postprocessing',enabled,display?.setPostprocessing.bind(display))
}

// The campaign supports authored fixed distance or off. Older dynamic
// preferences migrate to fixed without discarding an explicit off choice.
export const opticalFocusVersion=4
export const focusDistanceRange=Object.freeze({min:8,max:40,step:1})
export const focusIntensities=Object.freeze([
  Object.freeze({label:'Fraco',farStrength:1.2,maxBlur:2.5}),
  Object.freeze({label:'Médio',farStrength:1.65,maxBlur:2.5}),
  Object.freeze({label:'Forte',farStrength:2,maxBlur:5}),
])
const preferenceInteger=(saved,key,min,max,fallback)=>{
  const n=saved?.[key]
  return Number.isInteger(n)&&n>=min&&n<=max?n:fallback
}
export function focusConfiguration(saved){
  return {
    focusDistance:preferenceInteger(saved,'focusDistance',focusDistanceRange.min,focusDistanceRange.max,18),
    focusIntensity:preferenceInteger(saved,'focusIntensity',0,focusIntensities.length-1,1),
  }
}
// Reuse the existing optics controller and authored motion/shutter. These
// are only player-selected campaign values, not a second blur algorithm.
export function campaignOpticalProfile(visuals,settings){
  const {focusDistance,focusIntensity}=focusConfiguration(settings)
  const {farStrength,maxBlur}=focusIntensities[focusIntensity]
  return {...visuals.opticalProfile,farFocus:focusDistance,farStrength,maxBlur}
}
export function opticalPreferences(saved,visuals){
  const enabled=visuals.opticalProfile?.enabled===true
  const fixed=enabled&&Number.isFinite(visuals.opticalProfile?.farFocus)
  return {depthOfField:booleanPreference(saved,'depthOfField',fixed),
    focusMode:'fixed',
    ...focusConfiguration(saved),
    motionBlur:booleanPreference(saved,'motionBlur',enabled)}
}
// Apply after general preference validation; retain the user's independent
// choice of motion blur and explicit depth-of-field off.
export function applyOpticalPreferences(settings,saved,visuals){
  return Object.assign(settings,opticalPreferences(saved,visuals),{opticalFocusVersion})
}
