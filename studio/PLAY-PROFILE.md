# Studio play profile — isolated adapter checkpoint (#140)

The actual Studio document, player and viewport use the validated profile via
`studio/play-profile.js` and the existing camera/control solvers. The profile
panel uses existing document history and save/export; the camera projection is
restored on leaving play. Hardware motion remains runtime only.

## Optional authored world field

```json
{
  "playProfile": {
    "version": 1,
    "camera": {
      "distance": 4.65,
      "response": 8,
      "fov": 60,
      "shoulder": 0.64,
      "startPOV": "first"
    },
    "feedback": {"motion": true, "contact": true},
    "input": {"lookSensitivity": 0.0024, "doubleTapMs": 250}
  }
}
```

Legacy absent field resolves to precisely the existing Studio values.
`validatePlayProfile` rejects unknown fields, wrong version, nonfinite and
out-of-range values; it returns an independently frozen normalized profile.
Allowed bounds are 0.6–12 m distance, response 1–30, FOV 35–105 degrees,
shoulder −1.2…1.2 m, look sensitivity .0005–.01 and integer double-tap
120–500 ms. POV first/third only. Authored feedback is permission to render
cosmetics, not hardware capability. OS reduced motion and the existing
`contactCamera=0` opt-out are runtime observations, not document fields.
Do not save pointer lock, transient view pose, active input, velocity,
body state, OS preference, renderer GPU state or device settings here.

The existing authored movement profile (`action` / `explore`), KCC
capsule/physics, terrain/water motion, camera impact profile (10 cm translation
and no aim rotation), engine timing and game-specific rules are unchanged.
This slice does not claim grip/gait/soil/charge camera authoring, camera
tension, NPC control, arbitrary key remapping, gamepad or follow-camera
visual approval beyond the existing Studio default.

## Integration contract

- At world validation call `validatePlayProfile(doc.playProfile)` without
  populating absent legacy fields. Authoring UI writes the full optional
  record via existing edits/history. Never add runtime copies to the saved
  document. Save/reopen/export must use the same validated record.
- At enter-player construct `createStudioCameraProfile(cam, doc.playProfile)`
  and use `initialThird`. The existing V toggle is runtime only. Feed the
  existing actual body/eye/height/colliders/impact to `update` at the same
  render interval, keeping the original elevation −0.32. No extra solver,
  raycast or FOV animation. Preserve/reset editor orbit camera projection
  on leave; the authored FOV applies only in play, not editor layout.
- At input enter create `createStudioControlProfile(doc.playProfile,
  {dashEnabled: Boolean(movementProfile.dash)})`. It uses the same
  `createControlSession` as the games. Bind trusted DOM input using the
  existing canvas/window listeners, not a second listener set. Host observes
  playing/running/focus/visibility and calls `context`; on `neutralize:true`
  clear movement/dash/interaction/contact presentation by the existing
  Studio clear path; the adapter never writes a body or advances a clock.
  Use actual pointer-lock observations and existing `activateViewport`;
  if pointer lock is rejected, release it through the host. Pointer capture
  vs fire comes from actual lock; use response only for left button.
  Escape remains the host's exit action. V returns a first-edge camera
  toggle, not a saved preference. Browser-reserved shortcuts remain
  unconsumed. Consume one-shot jump/use/dash (plus continuous movement)
  only at the existing fixed tick. On paused/hidden/focus-lost ticks the
  adapter has neutral input; do not step the simulation.
- Pass OS reduced-motion and contact diagnostic state to
  `resolvePlayFeedback`, and use the resolved contact flag when driving the
  existing `createContactCameraImpact` begin/contact/end port. The camera
  adapter filters cosmetic impact as well; no duplicate impulse or aim
  alteration. Motion-off is not a permission to disable collision safety.

## Focused proof

```sh
node --import ./tools/test-physics.mjs --test tests/studio-play-profile.test.mjs tests/camera-effects.test.mjs tests/camera-impact.test.mjs tests/studio-movement.test.mjs
```

20/20 pass on main 8ac752f plus this pure module: direct exact Three/followCamera
baseline equality for 1P/3P/obstruction, device feedback isolation, bounded
schema and JSON roundtrip, engine control-session directional gestures,
first jump/use, pause and release latches, focus/hidden/pointer loss,
reserved shortcuts and exploration no dash. Existing actual native
KCC/contact tests also pass. These focused inputs use event records, not
native browser DOM; no claim of completed authoring UI, hardware preference
change, gamepad or offline play/export until the next real browser gate.

## Modular authoring panel (checkpoint extension)

`mountPlayProfilePanel(container,{document,edit,canEdit,hardware})` is an
isolated DOM adapter using the existing details/fieldset/label/output style.
It only exposes explicit version-1 fields, validated before the history
command. The first real change writes the complete optional profile; no-op
edits and opening the panel create no history. Reset removes the optional
field, restoring exactly the legacy values through the same undoable command.
Host invokes `sync()` on undo/redo/load, play-mode and hardware changes; the
read-only device status is derived using `resolvePlayFeedback`, never saved.
The host must deny edits while playing, and provide actual history/validation.
Disposal removes only the panel's DOM. Mounting this module does not wire the
player or add listeners/physics. Native browser/editor/export proof is run separately from these modular tests.

Focused modular tests:
`node --test tests/studio-play-profile-panel.test.mjs`.

## Optional manual depth of field

`feedback.focusDistance` is an optional existing-optics authoring extension
to version 1. Its absence preserves the old record and exact unblurred
default. Value 0 disables focus effect, or choose a finite .2–200 m distance
validated by the engine's existing `opticalProfile`. This is manual distance
focus only (not semantic gaze autofocus): Studio has no semantic optical
target resolver input today. The existing real HDR post shader already
reads `manualFocus=1/focus`, native depth and bounded circle of confusion;
reuses aperture .7, maxBlur4 px (quality cap3/4/4), shutter0. No new effect,
no motion blur, no forced HDR, no changed quality or camera aim/state.

Authoring panel exposes zero/valid distance through the same validated
history. Device status explicitly distinguishes off, unavailable without
actual HDR, blocked by authored/OS motion reduction, and available in play.
The viewport applies the existing Display optical parameters only during an
authored eligible play frame; no effect while editing or with unsupported
HDR/blocked motion. Rechecks motion preference on actual frames, zeroes
effect and restores neutral preferences on exit or opt-out, and resets
existing post history on actual optical transitions only. No default
document fields are materialized on opening the panel. Existing world JSON
save/reopen and HTML embedding retain authored focus via unchanged validator
and serializer, not a second format.

CPU gate: actual engine optics profile (uniform-driving parameters),
legacy no-op, real world validator/history, JSON save/reopen/export
envelope and panel state/undo covered by `tests/studio-manual-focus.test.mjs`
and existing play-profile, panel, optics and camera-slope tests. This does
not establish native pixel quality or actual browser export execution:
next proof is same outdoor HDR scene with near/mid/far objects, exact
camera/terrain/quality and focus 0/4/12 m, HDR-disabled and reduced-motion
negative controls, editor/leave neutral restoration; actual normal
save/reopen/export without instrumented product. Preserve all visual and
gameplay defaults.

### Actual production/native manual focus evidence

Product f5ca9da (Studio build 55.89 MiB) native fixture
`studio/workspace/manual-focus-browser.mjs` passed normal production editor
author/undo/redo/invalid input/reopen, actual stationary Play focus 0/4/12m,
dynamic OS reduced-motion disable/restore, HDR-off (no post draws, no forced
HDR), editor/leave neutral and actual ordinary exported offline HTML.
No GL/JS/network errors. The test observes native WebGL uniforms and
framebuffer dimensions; it never overrides renderer size/quality or mutates
the canvas. Two native stone-material boxes (actual authored geometry) have
front faces near 4m and 12m. Initial run's adaptive world sizes differed
(1200×700, 1050×613, 900×525), so those three initial pixel samples are not
an exact controlled raster comparison.

Separate matched run (`FOCUS_RASTER_ONLY=1`) warmed the existing adaptive
policy to .75 naturally, never disabled it, and captured each normal
play visit with **900×525 native world / 1200×700 output**. Native camera
view matrix max absolute difference <.000001, observed projection matrix
identical; actual grounded player X0/Z7. Native uniforms manualFocus
0/.25/.083333, aperture0/.7/.7, shutter0. Fixed interior textured-face ROIs
near (280,290)-(445,450), far (735,275)-(855,385) exclude silhouette
depth edges, use grayscale Laplacian RMS normalized by local contrast:
0m near .8664/far .8047; 4m near .8639/far .3971; 12m near .3792/far .8054.
Thus the plane selected by actual camera optics stays sharp while the other
softens. Existing TAA and environment clock remain active; the stationary
visits were at native ticks46/58/46, not an assertion of globally identical
pixels. Accessibility 12m→reduce→restore (all same world size900×525):
near .3788→.8583→.3752, far .7935→.7988→.7949. Editor orbit view restored
exactly; optical uniforms neutral on exit. No physical GPU benchmark claim.
