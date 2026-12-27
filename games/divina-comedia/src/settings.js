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

// Old versions persisted the then-automatic DoF default as true. There
// is no reliable way to distinguish that value from an explicit choice.
// Require a new opt-in after the default changes; leave HDR/motion intact.
export const opticalFocusVersion=2
export function opticalPreferences(saved,visuals){
  const enabled=visuals.opticalProfile?.enabled===true
  return {depthOfField:saved?.opticalFocusVersion===opticalFocusVersion&&booleanPreference(saved,'depthOfField',false),
    motionBlur:booleanPreference(saved,'motionBlur',enabled)}
}
// Apply AFTER general saved preference validation, so a legacy true cannot
// overwrite the migration rule. New checkbox changes persist this version.
export function applyOpticalPreferences(settings,saved,visuals){
  return Object.assign(settings,opticalPreferences(saved,visuals),{opticalFocusVersion})
}
