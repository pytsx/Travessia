# Declarative hand presentation

This proposal does not replace existing spell, locomotion, sword or item
controllers. The native mixer and existing anatomical arm IK remain the
foundation. No new asset, renderer, physics, gameplay clock or game rule.

## Layers and ownership

- Joint: select a normalized phase of an embedded authored quaternion track
  for a single local joint. An optional explicit unit quaternion is rejected
  if it deviates more than 0.20 rad from the named authored sample at compile
  time. This bounds edits; it is **not** a complete anatomical joint-limit model.
- Digit: specify a different authored sample for all three joints, or
  override individual joints. Exact channel names are `index-1` through
  `thumb-3` (15 per hand).
- Whole hand: `defineDigitalPose({source,fingers?,joints?})`. Whole-pose
  defaults → individual finger overrides → individual joint overrides.
- Wrist/palm: a separate `wrist` channel, `target:{space:'shoulders'|'socket',
  socket?,position,orientation,gain?}`. The orientation is a unit quaternion
  in the resolved anchor frame. Existing upper-body anatomical IK resolves
  the arm and wrist. Missing sockets skip IK and return the affected slot.
  Only the host supplies trusted live socket objects. Target success is
  **not** evidence of physical contact.
- Gesture: `defineHandGesture({hands,mask?,phases,markers?})`. Ordered phases
  span 0..1. Every phase supplies every declared hand. Masks are fixed per
  gesture; default = all digits plus wrist if targets are present. No mask
  writes other slots. Equal-time phases invalid.
- Catalog: `createHandPoseCatalog({version,poses,gestures})`, immutable
  records, exact local references; `extendHandPoseCatalog` adds named entries
  with a different explicit version, rejects name collisions. Inline custom
  poses or gestures supported. No global mutable registry. The bundled
  catalog's generic names: relaxed/palm/grasp/point, left/right, and paired palms-apart/palms-approach (not physical contact). Each digit
  sample derives from already packaged Quaternius CC0 clips (see
  `engine/licenses/Quaternius.txt`); point is a composition, not a new mocap.
- Sequence: `composeHandGestures(catalog,[{gesture,duration,transition}])`.
  References or inline definitions share a slot/channel set; transition is
  mandatory between stages and contributes to total relative duration.
  Returns normalized phases, normalized namespaced markers and relative total
  duration. No dispatch from markers; only the game decides what they mean.
- Layers: `createHandGestureLayers` compiles once, sorted by explicit priority.
  Equal-priority overlap of a side/channel is invalid. Higher priority
  intentionally overrides the declared channel; other joints remain unchanged.
  Caller may supply normalized phases/gains for named layers, and the set of
  occupied hands. Occupied slots skip all writes, including IK; the item/reach
  owner remains authoritative.
- Mirroring reflects normalized model-space targets and swaps slots, resolves
  immutable authored source samples for the opposite rig side, requires an
  explicit socket mapping, and refuses raw custom quaternion mirroring.

## Example generic catalog composition

```js
const sequence=composeHandGestures(standardHandCatalog,[
 {gesture:'point-r',duration:.25},
 {gesture:'palm-r',duration:.25,transition:.15},
 {gesture:'grasp-r',duration:.25,transition:.15},
])
const animate=createHandGestureSampler(rig.bones,clips,standardHandCatalog,sequence.gesture)
// After the native mixer, with the host's accepted action phase:
animate(phase,{occupied: heldItemSlots})
```

A separate data-only laboratory example belongs to Divina, not to the engine:
`games/divina-comedia/experiments/hand-pipeline.js`. It composes generic palm
poses with a game-owned authored-sample cup and a higher priority layer for
both indices only. The game configures the external phase, target orientation
and activation window. It is not a playable power or a claim of combat effect.
No product import or default activation exists.

## Real hand-to-hand contact remains unresolved

The current palm solver constrains wrists and elbow anatomy. It cannot ensure
finger collision/contact, especially when interlacing. With opposed palm
orientation, direct narrowing of palm centers from 13cm to 10cm made the
male model's hand-dominated skinned vertices overlap their x projections
while the female model still had space. Their envelopes differ. The final
safe laboratory example uses conservative separation; 61 phase samples on each
native model, both first and third person, verify non-overlap of the x
projections for vertices dominated by hand/digit bones. This is a sufficient
separation witness for those vertices, not a mesh-wide collision guarantee.
No assertion of actual palm contact, clasp, or interlacing.

Next: calibrate per-rig palm and finger surface proxies from authored bind
geometry, use a short deterministic joint-limited contact projection over the
existing FK/IK chain, evaluate contact error and capsule/mesh intersections,
and require actual paired 1P/3P review before approving any grasp/clasp.
If target is unreachable, retain separation; never push bones through hands.
Test layers that straighten only both indices after a verified interlace (today
demonstrated over a non-contact cup). Keep physical object authority external.

## Validation

`node --test tests/hand-poses.test.mjs tests/spell-hands.test.mjs`
exercises immutable catalog, composition, marker normalization, malformed
input, mirrored sockets, occupied hand, missing socket, wrist-only mask and
single joint isolation; native man/woman + first/third-person layering, no
other-joint rotation/translation/scale changes, conflicting equal-priority
layers denied, no hand-dominated vertex x overlap in sampled experiment.
No new gameplay integration or FPS claim. The native browser proof runs through the existing common browser entrypoint.

## Run the offline lab

`node tools/build-hand-pose-lab.mjs` creates `dist/hand-pose-lab.html` independently
of the game builds. Open it locally in Chrome; choose the generic left/right
catalog or game-owned Divina example, man/woman, play/pause or scrub the action
phase. It renders the two native rigs side by side. No network or save/game
state is required, and the demo is not bundled into a production game.
