# Paired boundary topology (v1)

`@travessia/engine/boundary-topology` is a neutral, bounded topology
resolver for **one authoritative playable field**. It never creates a new
world, collider, input loop, mission, transport between levels or renderer.
An author pairs two apertures on the actual rectangular KCC limits, e.g.:

```json
{"version":1,"pairs":[{"id":"loop",
  "a":{"id":"east","axis":"x","side":1,"center":2,"halfWidth":3},
  "b":{"id":"west","axis":"x","side":-1,"center":-3,"halfWidth":2},
  "transform":"preserve","inset":0.28,"arrivalInset":0.16,
  "rearmDistance":1.15,"mistDistance":5.5}]}
```

- `boundaryTopologyProfile` validates the finite, versioned data, at most
  eight distinct nonoverlapping pairs. Gate location is on the actual
  native axis boundary; transverse centre/half-width are metres. Preserve
  is legal only for opposite normals, while rotate maps outward heading
  to destination inward heading, maintaining planar velocity magnitude.
- `createBoundaryTopology(field,profile,ports)` binds the authoritative
  bounds/height. Optional host ports sample a dynamic aperture at the
  normal coordinate, accept local surface policy and weight the same
  continuous mouth fog. Static authors use the authored aperture as-is.
  No executable recipes are serialized.
- After one normal **accepted** KCC step, call
  `resolve(body,{previous,delta,eligible,validate})`. It requires grounded
  body, outward requested motion against the actual capsule boundary,
  correct aperture/clearance, and a compatible native destination query.
  The host's `validate` must provide actual support/occupancy; a missing
  or blocked destination denies the transfer. Do not call for a bridge
  session, unready streamed sector, unaccepted motion or restricted action.
- Lateral normalized coordinate maps to the destination aperture; the
  target is placed just inside the playable edge. No actor duplication,
  mission/save mutation, damage, resource consumption or arbitrary dry
  edge passage. A destination latch rearms only once sufficiently inland.
  The result provides stable pair/gate IDs, a monotonically increasing
  revision, source/destination supports, rotation and accepted normal.
- `mist(body)` provides a bounded continuous presentation amount; the
  host may reuse its existing atmosphere and reset temporal/camera
  history on the accepted revision. It does not simulate a volumetric
  portal or stitch disparate geography physically. Visual continuation
  is an independent field/material adapter.

## Native river consumer

The `river-loop` API adapts this generic resolver to the existing
`riverValley` field, preserving the approved Selva wet-depth, lateral
mapping, fog equations, event shape, existing KCC and same heading.
The native river also has a distinct frozen surface policy: it requires
actual frozen field, positive shallow underlying river depth and a
walkable ice surface rather than pretending the player is wading.
The same native support/clearance gate remains mandatory.

All eight authored Divina fields contain this actual river valley and
water/ice mesh (`game.js` landscapes, `paisagem.current`, native river
field); no imaginary cave/path portal is needed. The seven liquid
channels were individually inspected across three reproducible seeds
(234890+i, 887293+i, 42). All 48 field endpoint centres (including frozen)
had native capsule clearance, support within 6.3 mm and near-horizontal
normal. Actual Game tick matrix: 21 liquid cases, two accepted passages
each, no change to player/field/KCC identity, chapter, kills, assists,
stars, taken/dead and choices; bridge active denies. Three native frozen
cases also passed both directions under the distinct ice policy, now enabled
by default after native visual verification.
See `regional-river-loop.test.mjs`. Prepared bridge adoption transfers
the next fresh topology bound to the actual adapted destination field;
source latch is not inherited. Story entrances/exits and bridge travel
remain unchanged.

Regional native browser fixtures run with `RIVER_CHAPTERS=0,1,2,4,5,6,7,3`
against the instrumented game. Trusted W/S through both wet channel ends
captures six actual WebGL frames per chapter, same camera/controls,
field/quest/physics identity, exact fog at transition and native errors.
All eight actual regional browser cases passed, 16 accepted transfers/48
real framebuffer captures, including distinct frozen Cócito. Initial fixture
Sete Marcas x53.4 follows a straight line onto a dry bank as the channel bends;
that route correctly denies passage. The negative real KCC test is retained;
regional near-mouth fixture starts x54.5 centred in the actual wet/ice channel
for chapters 3–7 (x53.4 for chapters 0–2). No guards or timeouts were relaxed.
Legacy `?riverLoop=0` still disables geometry and topology, and custom
imported chapters are not presumed safe; frozen Cócito uses its own default
native ice support policy, not the liquid depth gate. Distant ornaments in
Aqueronte/Vendaval move only as the same existing purely decorative
flank clusters, preserving local offsets; narrative/physical objects
are never repositioned.
