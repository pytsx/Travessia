# Shared control session (#145)

Hosts declare semantic keyboard bindings and which gamepad buttons are
relevant to play. `createControlSession` layers the existing measured
`keyboardDoubleTap`, presentation `createReleaseLatch` and `createReleaseGate`
onto one active/inactive state. A modal or pause consumes held key/pointer
buttons until physical release, resets tap memory and blocks gameplay pad
buttons/axes until neutral. A repeat with no accepted initial keydown is not
movement. Browser Ctrl/Meta/Alt chords are never commandeered. Focus loss
clears physical state; a later orphan repeat is still rejected.

Pointer capture uses the existing optional `capture()` via focusable
viewport, without adding a tab stop. Actual observed loss is distinct from
intentional exit. The host decides when to pause, what UI remains available,
which semantic commands run and how input maps to fixed physics. Existing raw
pad menu navigation/pause remains available; no synthetic new mappings.
Divina and Titanic integrate the same session; Studio's existing play/pause
and timeline preview remain separate tested consumers, not redesigned.
Hidden tabs and open native modal dialogs cannot advance simulation.

`validatedPreferences` and `booleanPreference` accept only valid typed
values and declared ranges. `applyBooleanPreference` retains desired player
choice even when hardware cannot activate it. Divina retains exactly
`comedia.settings` keys/defaults, including reduced-motion default and explicit
saved HDR off/on; unknown forward-compatible saved fields are retained without treating them as runtime settings. Shared controller retains `travessia.pad` keys with bounded
UI values. Titanic keeps live desired HDR separate from hardware availability
without creating a new preference/save key or changing its visual default.
`storedPreferences` is optional, tolerant of absent/blocked storage; hosts
choose their existing key. No new UI themes or user preference data.
