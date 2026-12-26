// Stored booleans are explicit player preferences. Legacy saves never stored
// postprocessing (the B key only changed the live renderer), so a missing or
// damaged value inherits this game's declared visual default.
export function postprocessingPreference(saved, visuals) {
  return typeof saved?.postprocessing === 'boolean' ? saved.postprocessing : visuals.postprocessing === true
}

// Keep preference distinct from actual hardware availability. A failed HDR
// capability check must not silently convert the player's preference to off.
export function setPostprocessingPreference(settings, enabled, display) {
  settings.postprocessing = enabled === true
  return display?.setPostprocessing(settings.postprocessing) ?? null
}
