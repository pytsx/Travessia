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

// The authored campaign now defaults to fixed far focus. Previous versions
// did not express this mode; migrate to the new authored default once.
// Every subsequent explicit off/dynamic preference survives reload.
export const opticalFocusVersion=3
export function opticalPreferences(saved,visuals){
  const enabled=visuals.opticalProfile?.enabled===true
  const fixed=enabled&&Number.isFinite(visuals.opticalProfile?.farFocus)
  const current=saved?.opticalFocusVersion===opticalFocusVersion
  return {depthOfField:current?booleanPreference(saved,'depthOfField',fixed):fixed,
    focusMode:current&&['fixed','dynamic'].includes(saved.focusMode)?saved.focusMode:(fixed?'fixed':'dynamic'),
    motionBlur:booleanPreference(saved,'motionBlur',enabled)}
}
// Apply AFTER general saved preference validation, so a legacy true cannot
// overwrite the migration rule. New checkbox changes persist this version.
export function applyOpticalPreferences(settings,saved,visuals){
  return Object.assign(settings,opticalPreferences(saved,visuals),{opticalFocusVersion})
}
