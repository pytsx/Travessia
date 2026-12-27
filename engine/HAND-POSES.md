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

## Baseline 1.0 and original laboratory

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

For arbitrary targets, calibrate per-rig palm and finger surface proxies from authored bind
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

## Native profile and tracks (opt-in)

The original catalog remains at 1.0.0. Use `createNativeHandCatalog('man'|'woman')`
from `@travessia/engine/hand-poses` with the matching native body and the
terrestrial clips returned by `actors()`. The aquatic-only asset set lacks
these tracks. No game is opted in. No files, clips or licences were added
to the asset collection.

Audit of the native UAL1 tracks found an idle fist, partial release in
prepare, a straighter index in talk, and different release times on the two
sides of prepare. A sample may specify `fromSide:'r'` to reuse that side
reflected in the symmetric local digit frames. Raw quaternion overrides
cannot request reflection. New entries include extend/curl for each digit,
pinch (thumb and index only), fist, open, close, grab, release, palm-up,
palm-down, wrist-only present/turn, and raise-indices. Suffix unilateral
names with -l or -r. Combine equal masks in a sequence and different masks
in separate tracks. A masked gesture only controls the named joints.

```js
const catalog = createNativeHandCatalog('woman')
const config = { speed: 1, amplitude: 1, tracks: [
  { id:'arm', priority:0, fadeIn:.28, fadeOut:.3,
    segments:[{gesture:'present-r',duration:2}] },
  { id:'shape', priority:1, fadeIn:.2, fadeOut:.2, segments:[
    {gesture:'grab-r',duration:.8},
    {gesture:'release-r',duration:1,transition:.2},
  ] },
  { id:'detail', priority:2, offset:.4, fadeIn:.25, fadeOut:.2,
    segments:[{gesture:'extend-index-r',duration:1}] },
] }
const plan = createHandPerformance(rig.bones, clips, catalog, config)
// After restoring the native mixer, with the same host time for both views.
plan.sample(elapsedSeconds, { occupied:['l'], cancelAt:null, release:.18 })
```

Offsets, fades, durations and transitions are in seconds at speed 1.
Speed .1–4 scales the entire score. Global amplitude and per-track
amplitude (0–1) multiply the envelopes. Zero fades intentionally hold the
endpoint for inspection. Use nonzero fades for live action entry/exit.
On cancellation supply a fixed `cancelAt` in host seconds on subsequent
samples. The sampled phase freezes there and returns smoothly to the
fresh mixer pose over `release` real seconds. Seek is stateless. The host
routes events from `plan.markers` (track, namespaced name, time) for the
accepted interval only, excluding cancelled events. No automatic dispatch.

A per-joint reference may add `adjust:{flex:-.06,roll:.02,spread:.04}`
in local radians, relative to the named sample. Negative flex extends.
Read `handJointLimits('index-1')` for absolute per-axis bounds. Spread
is proximal only. The combined offset is capped at .19 radians and cannot
be combined with raw rotation. These are conservative editing limits,
not a simulation of tendons. Arbitrary combinations still need review.
Run `node --test tests/hand-performance.test.mjs` for both bodies, smooth
cancellation and joint ownership. For each side at 61 pinch phases the
test finds a separating plane between index- and thumb-dominated vertices
and checks a nearest distal vertex pair within 4 mm at hold. This is
visual approximation, not a contact event or a physics constraint.

## Paired presentation, native profile 2.1

The 2.1 profile adds bring-together, move-apart, join-palms, separate-palms,
touch-indices, cross-indices, interlace, disentangle and lift-woven-indices.
The idle mixer is the reference for the two native bodies. Positive and
negative X values are targets for the existing palm-offset IK, **not**
wrist centres. The flat pose reuses roll, sit-enter and sit-exit samples.
The weave uses the splay from cast, staggered rows and a partial crossing
of the index, middle and ring fingers. The little fingers stay outside.
The raised variant changes only the two index chains.

```js
const tracks = [
  { id:'weave', priority:0, segments:[
    {gesture:'interlace', duration:1.1},
    {gesture:'disentangle', transition:1.3, duration:1.1},
  ] },
  { id:'lift', priority:1, offset:1.1, fadeOut:.36,
    segments:[{gesture:'lift-woven-indices',duration:1.3}] },
]
const score = createHandPerformance(rig.bones, clips, catalog, {tracks})
```

At full weight both arms must be free. The host must gate the pair when a
slot is occupied or another action owns an arm. Use the paired reverse or
separate before moving to unrelated wrist targets. A marker identifies a
pose, never permission for an effect or proof of physical contact. Changing
the underlying pose, profile, mask, amplitude, arm length, time envelope or
target can break the calibrated clearance. These poses are reviewed against
the bundled geometry, not a general mesh collision solver.

`node --test tests/hand-pairs.test.mjs` samples 61 phases on each native
body in both views. It checks a positive left/right gap with a pair of
palm or index vertices less than 3 mm apart at hold, fingertip order,
index-only override, wrist bounds and frame continuity. In overlap it
checks both sets of edges against the opposing triangles, excluding
mixed-boundary faces outside the hand-dominant region. The test does
not certify coplanar faces, unsampled times or arbitrary compositions.

### Same-hand clearance (2.1.1)

The original idle fist intersected thumb/index, thumb/middle and
ring/little finger surfaces on the native meshes. The opt-in profile now
uses the early closing sample of prepare, a sit-exit thumb, a small
proximal adjustment on the little finger, and an independent thumb for
the broader grip. Only the new profile rebinds the names point and grasp.
A caller using standardHandCatalog continues to receive the 1.0 samples.
For isolated index flexion, Studio frames the unmasked digits with the
flat pose. The finger gesture itself never modifies them.

The paired test now also checks triangles dominated by distinct digits
of the **same** hand on both bodies for every default Studio preset. It
samples endpoints for fixed shapes and 21 phases for the changing finger
poses. This does not cover every interpolation between arbitrary user
presets. Recheck the intended mixer pose and layer stack on the target rig.
