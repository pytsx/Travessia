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

// This game's conservative authored profile is the default only for missing
// preferences. Explicit independent choices survive reload/HDR availability.
export function opticalPreferences(saved,visuals){
  const enabled=visuals.opticalProfile?.enabled===true
  return {depthOfField:booleanPreference(saved,'depthOfField',enabled),
    motionBlur:booleanPreference(saved,'motionBlur',enabled)}
}
