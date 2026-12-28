# Continuous scene transition session (#137)

The existing `continuousScenes` and `sceneTaskQueue` remain the streaming
and frame-budget mechanisms. A visit creates one `sceneTransitionSession`
to coordinate their lifecycle, stable coordinate frame, checkpoint port
and bounded resource leases. No second renderer, simulation clock, save
format or terrain system is introduced.

- `prepare(hostPreflight)` seals a staged visit only when its authored
  resource preparation completed. Existing budgeted preparation may span
  frames before that seal. `activate(hostOperation)` opens the visit once;
  it cannot activate prematurely or twice.
- `local(global)` / `global(local)` use the same immutable XYZ origin;
  `rebase(next, apply)` supplies the exact previous-minus-next offset and
  updates the origin atomically at the host's safe frame. The host updates
  actors, camera, render, physics, atmosphere and audio as one operation.
- `commit(hostOperation)` consumes arrival exactly once. Preflight,
  rollback of host edits, authorized passage and save policy stay with the
  game. A thrown operation fails closed, marks the visit aborted and
  invokes the rollback port after releasing streamed leases. Restart means
  creating a fresh session with the game's validated checkpoint. No
  partially committed action is retried by the engine.
- Checkpoint read/write clone plain data through host ports: the engine
  doesn't choose what to serialize, when to save or what grants to apply.
- `retain(owner, resources)` counts stable resource identity (with bounded
  owner/resource capacity); only the first acquisition and final release
  call host ports. Stale asynchronous preparation is released by the
  existing stream; dispose/abort are idempotent. The host owns the actual
  Three/Rapier resources and can retain an editor/world reference beyond a
  particular segment's lease.

## Divina

The seven campaign links are unchanged in layout, collision, enemies,
fog, camera, sound and story. The existing staging generator seals the
session at handoff; its real gate entry/arrival are the activate/commit
operations. The session supplies rebase offset and checkpoint copy/ports.
The existing `sharedResources` mesh/material retention and asynchronous
release jobs remain, with chunk roots explicitly leased during streaming.
A normal pre-entry retry preserves the prepared render world, while a
failed host transaction invalidates it for rebuild through the existing
cleanup path. Save data remains the authored existing validated bridge
checkpoint; no additional state is persisted.

## Studio

The optional **Prévia de segmentos contínuos** in Play divides the
authored world along Z=0 into two bounded regions. Static objects are
assigned from their authored position. Dynamic bodies, seam-adjacent
objects and GLBs are conservatively shared across both leases. The same
viewport activates/releases roots, never recreates them or the environment.
The same native Rapier simulation/colliders are deliberately retained in
this bounded laboratory (at most 120 objects), even when an exclusive
render root is hidden. The camera/player preserve their global frame and
world identity. Leaving Play releases leases and restores visibility in
the editor; undo/export/save contents and ordinary Play remain unchanged.
This is a real segment-preview capability, not a claim of infinite terrain
streaming or an FPS improvement. Explicit terrain streaming remains in the
real Divina campaign.

Browser proofs cross both ways through actual player controls, verify
shared roots and body position, camera attachment, release/restoration,
fresh Play and unchanged authored save. The existing bridge harness
continues to validate actual physical arrival with no loading/teleport.

## Versioned route plan and accepted visitor (next authoring slice)

`sceneTransitionPlan({version:1,zones,ahead,behind,retention,milestones?})`
validates small contiguous ordered intervals in the host's existing route
coordinate, with explicit bounded prefetch/retention windows. A profile is
plain JSON and contains no physics function, scripts, encounter data, or
movement authority. `sceneTransitionProgress` uses the same existing
`continuousScenes` stream: `advance(stream, acceptedProgress)` updates
residency and reports exactly one new visit only after the actual zone is
ready. A raw sample outside the authored range may prewarm the endpoints,
but never reports an accepted visit. `regionsFor` maps a static occupied
interval to existing zone IDs; `retains` tests a native actor's projected
route coordinate with the authored margin. Optional ordered fractional
milestones produce *advisory* preparation/forward-return rebase intents:
prepare inclusive, forward and return strict. The host still authorizes
and executes the actual `sceneTransitionSession` operations; no story
condition, actor transform, checkpoint grant or physics state is inferred.

Divina's authored `campaignRoutePlan` preserves the exact rounded station
cuts (.33, .66), 44m ahead, 32m behind, 2m actor retention, .50 preparation,
.64 forward and .51 return thresholds. All seven actual seeded layouts
produce the exact earlier station indices, vertex/index arrays, threshold
truth table and forward/reverse active/release/revision trace. Host retains
all actual collider creation, mission/farewell/encounter gates, rebase,
resource eviction, checkpoint and arrival authority unchanged.

Studio's existing resident preview now uses the same profile, interval
membership and ready-zone visitor, with the same default negative/positive
Z regions, 6m windows, shared object IDs, checkpoint format and one existing
physics world. The real **Mundo → Segmentos contínuos · residência visual**
authoring panel accepts a versioned X or Z axis and one to seven ordered
cuts (minimum region length 4m), bounded lookahead/behind windows, and a
normal saved world profile `sceneSegments`. The resulting profile enables
the same resident preview in Play and in ordinary exported offline HTML;
legacy preview remains opt-in. Author-defined checkpoint IDs are validated
against the actual axial position and document revision; no save grants.
Incompatible 256m and native terrain-profile documents fail closed.

Production Chrome 141, exact 55.81 MiB Studio build: actual UI authored
X cuts −8m/+8m, ahead/behind 2m; malformed reversed cut rejected without
changing the document. Trusted W/S crossed three zones in both directions,
5 ready visits, one active region at each observation and two shared IDs,
all grounded. Editor positions −20, −3.891, 13.287, 3.946, −13.232m;
ordinary offline HTML −20, −3.653, 13.049, 3.867, −13.311m. Exact JSON
roundtrip, legacy reopen clears the profile, exported authored document
matches; zero JS/GL/network errors. CPU three-zone tests assert stable
shared object identities and actual lease counts, disposal/restoration;
optional test-workspace native UUID diagnostics remain a separate proof.
The initial actual editor reopen exposed a missing optional-field clear;
fixed specifically in ordinary `loadWorld` and the same strict production
fixture passed after correction. No claim of unloading physics, multi-map
terrain compilation or an FPS improvement.

## Scene collection references (candidate, separate from resident segments)

The public `sceneCollection` contract from `@travessia/engine/scene-transition`
resolves a plain v1 manifest of stable scene IDs, host document references,
anchor IDs, and explicitly directed link references. It has no document
loader, physics, terrain compilation, story/mission state, world adoption,
rendering, or movement authority. `mode` labels a continuous or discrete
host capability; a label is not proof that a host implements it.

```json
{"version":1,"topology":"sequence","entry":"forest","scenes":[
  {"id":"forest","document":"map-forest","anchors":["exit"]},
  {"id":"river","document":"map-river","anchors":["entry"]}],
 "transitions":[{"id":"crossing","from":{"scene":"forest","anchor":"exit"},
 "to":{"scene":"river","anchor":"entry"},"mode":"continuous"}]}
```

Sequences must form one complete directed path; invalid cycles, duplicate
references, missing anchors or disconnected scenes reject the whole
manifest before exposing any resolver. Explicit graphs can branch or
return between different scene identities, but an ambiguous successor is
never inferred. Same-scene circulation remains the existing boundary
or segment capability. Document references are stable local host keys,
not URLs or executable code. The output is immutable and round-trips the
original JSON without mutation.

The Divina adapter constructs its existing ordered eight-scene collection
and resolves the seven official links through the neutral references. The
seven game-authored link records remain byte-equivalent in data, ordered
progression, offsets/width, farewell/encounter IDs and fractions. Focused
native layout tests compare all seven route vertices/indices, stations and
profiles with the prior literal catalogue; the existing real campaign
state tests continue to prove native gate, checkpoint and story authority.
The old `readCampaign` authored chapter snapshot and revision scope remain
unchanged. In particular, existing imported `travessia-campaign` disables
the official native bridge path; no arbitrary authored graph is silently
activated or advertised as continuous in this slice.

A resident `sceneSegments` profile (the previous Studio slice) only
partitions visual membership within one native scene. A multi-scene
collection is a reference index, not a second world runtime. Future
Studio authorship can use these references to bind concrete scene records
and validated spatial anchors, but the real exporter/host must first
preflight actual compatible geometry, collider readiness, actor identity,
leases and checkpoint authority for every transition. No Studio panel or
multi-map export is shipped with this contract-only change.

Additional CPU authority proof in `campaign-scene-collection.test.mjs`: one
actual living campaign traverses all seven official successor references
through the existing staged host/adoption calls, preserving player/book/
loadout/view/footfall identity, resources, aim, cooldown and chapter state.
Future planning leaves current field, scenery, resident actors, save and
event count untouched; incomplete mission, talk, ridden vehicle, invalid
checkpoint, repeat/reverse old link, free mode and terminal chapter deny.
Two separate Node module graphs load the actual embedded `travessia-scene`
and `travessia-campaign` documents: their established fallback mode still
returns no continuous plan/preparation and leaves the live field/save
unchanged. Bidirectional *physical* passage inside each bridge remains
the existing native KCC layout proof; the reference index never authorizes
a reverse chapter transition merely because a bridge can be walked back.

### Studio collection authoring module (isolated, not mounted yet)

`studio/scene-collection-authoring.js` defines a separate v1
`travessia-scene-collection` project document, rather than embedding a
second scene manager in world v1. The document has a stable serial for
new IDs, topology and entry, scene→document references, actual validated
neutral world snapshots, named anchors using the existing versioned
player-spawn coordinate shape, and directed transition references.
The shared engine reference index is compiled from the actual anchor IDs;
missing documents/anchors, out-of-bounds coordinates, duplicate or
unreachable references and malformed data fail atomically. Eight worlds,
16 anchors per world, 32 links and 2 MiB author JSON are bounded. GLB
snapshots requiring a separate asset byte registry are explicitly refused
in this initial slice; no asset is silently dropped. Anchor position
validation is a descriptor check, not a native collider/occupancy receipt.

`studio/scene-collection-panel.js` is a modular typed panel with owner
ports for current world snapshot, committed collection/history and JSON
save. It supports title/anchor changes, directed origin/destination links,
entry, sequence/graph mode, validated JSON import/export and a visible
route preview. Incomplete drafts remain local until the entire valid
collection commits; no history mutation or export from a broken graph.
Removing a linked scene/anchor requires unlinking first. The host
remains responsible for the actual world document, history and UI lifecycle.
The module has no Play or playable multi-map HTML export; the continuous
or discrete labels denote requested mode only, not implemented traversal.

Focused `studio-scene-collection-authoring.test.mjs` covers real existing
Studio world documents/snapshots, stable ID serial, actual engine codec,
undo/reopen, atomic malformed/reference/asset denials and typed panel
operations using a bounded DOM port. The current isolated module has not
been mounted in the unified production workspace; it does not replace
legacy Divina campaign snapshots or their existing game export. Native
workspace integration and physical cross-map preflight remain separate
future work, with no second runtime or unsupported asset claims.

### Native endpoint feasibility (not a transition gate)

The isolated authoring resolver now returns the actual saved document and
anchor for a selected link ID. `studio/scene-collection-preflight.js`
can audit that pair in an offline author validation: the existing
`makeWorld`/`simulate` and native `characterController` create one
endpoint's validation worlds at a time, query the existing spawn policy,
actual Rapier support footprint/occupancy and grounded zero-motion step,
then dispose them before the second endpoint. No live gameplay state is
modified. Tests use real saved neutral scenes, confirm clear grounded
supports, deny a real blocked and a submerged destination, and explicitly
refuse a 256m/terrain-profile endpoint until its actual residency host is
available. Imported GLB dependencies remain refused by the codec.

A successful result is only `anchors-supported` with `traversable:false`:
actual co-resident scene resources, live actor lease handoff, render-origin
continuity and host authority remain unproven. A CPU capability test shows
the existing `sceneTransitionSession` can retain one actual Three root
across source/destination leases and preserve one actor/global coordinates
through a host-applied rebase, with final release exactly once. This is
not a native rendered cross-world transition or a playable export. The
real host must preflight its actual live worlds/resources and prove both
visual and physical continuity before offering continuous passage.

### Studio collection authoring integration

The existing World workspace contains one collection-reference panel. Its
registry is a separate validated project document with the existing atomic
history implementation (undo/redo in the collection panel); old individual
world files, their history, and their ordinary single-world publication remain
unchanged. The editor can snapshot its current world or reopen a committed
snapshot through the existing world loader. Draft disconnected references do
not affect the committed registry. JSON save/reopen is explicit; neither
collection commit nor endpoint checks activates a scene. Native diagnostics
check endpoint worlds sequentially, always report nontraversable, and do not
create a second live gameplay world or promise multi-map HTML export. GLB
collection packaging and sector/native terrain endpoint preflight remain
explicitly unsupported in this initial authoring slice.
