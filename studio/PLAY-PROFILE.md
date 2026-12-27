# Studio play profile — isolated adapter checkpoint (#140)

This module is a **proposal not wired into Studio yet**. Its source is
`studio/play-profile.js`; no editor, world, runtime, entry, export or build
file changes are part of this checkpoint. The real authoring → save → reopen
→ play → offline export proof remains a subsequent integration gate.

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

## Integration contract (later serialized wiring)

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
player or add listeners/physics. The native browser/editor/export proof
remains required after direct Studio integration.

Focused modular tests:
`node --test tests/studio-play-profile-panel.test.mjs`.
