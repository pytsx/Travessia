# Presentation actor registry (#138)

The registry has no knowledge of combat, character type names, scene contents,
or encounter capacity. Applications explicitly reserve compatible slots in
their preparation phase. An acquire has no factory: exhaustion is an error,
not a synchronous rig build. Identity is a stable lease key (object
identity for the Divina simulation; numeric world document ID for Studio).
Archetype describes compatibility. An active actor and a slot have at most
one owner; release detaches, rebind resets only the presentation state, and
retire removes the slot from all registry indexes. Stable reservation order
is retained within each archetype. Application code owns simulation and
persistence.

prewarmCandidates yields one detached representative per archetype.
Applications supply render prewarm implementation and explicit LOD thresholds
and priorities. The pool never animates actors or owns render passes.
retainedPresentationResources observes resource identity across visible
and detached rigs, including textures, materials, geometry and skeletons.
releasePresentationResources releases explicit ownership once, skipping
resources retained by another root. Streaming disposals remain time-sliced
and owned by the scene lifecycle.

- Divina Cast reserves the same encounter budget and factories, reuses
  detached rigs, retains the same instancing/batch order, and passes the
  existing distance tiers and speech priority. The bridge rebinds staged
  guides and retires source-only rigs through the registry without changing
  encounters, clocks, authority, chapter checkpoint or saved state.
- Studio prepares during editing/import, not rendering: an unchanged
  document actor ID keeps the same rig across transforms, actions and
  environment edits. Model/scale compatibility determines reissue. One
  detached spare per still-active archetype is retained; other retired
  owners are disposed. The world document and simulation stay unchanged.
  The player continues to own its own dedicated rig.
- The same ground action controller exposes a presentation-only reset
  for a reissued rig. It drops previous action weights, contact anchors and
  gait/clock state. It does not touch input, physics, anatomy or gameplay.

Validation: generic 20/100/500 capacities over ten release/reacquire cycles;
no additional create, stable ownership, duplicate/exhaustion rejection;
explicit retained resources and once-only disposal. Real Divina reserve /
wave / boss / same-ID dead actor reissue tests and existing bridge state
proofs; real Studio authoring/offline browser checks preserve rig UUIDs
under edits and reuse and retire explicitly. Browser and full maintained
applications remain mandatory gates.

Accounting is per registry. Counts are allocations/releases/retires of
presentation slots, not GPU milliseconds. The Studio spare cap is per
currently active archetype; an empty document retains no slots.
