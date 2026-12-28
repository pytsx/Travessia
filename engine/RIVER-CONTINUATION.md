# Native river horizon continuity and cyclic channel — opt-in pilot

The Divina river runs along X. The authoritative KCC bounds are ±56m
(capsule center ±55.62m), original visual terrain extends ±72m and the
original water mesh ends at ±69m. The native Selva also generates 40
decorative perimeter boulders at |x|=65..76 with large visual radii.
Those are not registered gameplay colliders. A native capture reproduced
a boulder blocking the entire channel and another extending overhead;
simply enlarging the river cannot resolve those silhouettes.

The generic `@travessia/engine/river-continuation` adapter uses the
existing native river's analytic `visualSample` only as presentation
outside the sampled terrain. This is not a new physical field:
`field.bed`, `height`, `bounds`, obstacles, Rapier, KCC, bridge,
save and traversal semantics remain the existing authoritative ports.
The source field stays intact.

- Versioned bounded profile specifies length, terrain/water columns and
  lateral bend. The bend is zero through native ±72m and eases outward.
- Two coarsely tessellated strips use the existing native material and
  sector culling; the common edge copies every original position, normal,
  UV and color exactly. Native bank shape is sampled at the edge and
  blended into the analytic continuation across 3m.
- A single expanded indexed water surface copies every original vertex,
  depth and UV bit-for-bit, adds a few columns to ±72m, then aligns the
  rest with the terrain strips. The existing reflection, ripple, wave,
  weather, HDR, fog, sun and shading remain unchanged; no new targets,
  passes, textures or collision geometry.
- Test-only existing decorative rocks remain equal in count and RNG
  sequence, but move outside the channel footprint if needed and settle
  into the actual continuation bed rather than clamped out-of-grid ground.
  The visual curve occludes the river's distant end; no flat cap is added.
- Selva test bundle only: `?riverContinuation=1` switches from original
  to this pilot. Normal build, all other chapters and physical bounds stay
  unchanged. This does not extend the whole world's Z boundary or open
  another playable region. Regional procedural material PRs are independent;
  this proof used actual main's legacy terrain shading only.

## Evidence
Native CPU tests compare exact old height buffer, terrain attributes/edge,
water depth/UV/positions, bounded input, actual Rapier capsule stopping at
±55.62m before and after, collider terrain count and flank footprint clearance.
Existing river crossing, Studio terrain and rounded-ridge checks remain passing.

Actual Chromium/SwiftShader Selva seed234890 q1 HDR, fixed cameras at x55.4
(east/west water), x52 (east bank), clear/storm. All native camera and
player/scenery/obstacle/terrain data identical; one water reflector, 45 textures,
same mirror active and captures in each matched view. After discovering the
original random perimeter rocks at the river mouth, only candidate was rebuilt
and rerendered; original flag is unchanged. All 12 captures and final comparison
passed with no JS/GL/network errors.

| View | Original→candidate world draws | Triangles |
|---|---:|---:|
| clear east water | 32→33 | 47239→57967 |
| clear west water | 32→33 | 49589→57689 |
| clear east bank | 35→36 | 53181→63981 |
| storm east water | 30→31 | 36295→47023 |
| storm west water | 28→29 | 37391→45491 |
| storm east bank | 33→34 | 40555→51355 |

Full added buffers: water +2940 vertices/+5760 triangles and +140400 bytes,
2 terrain strips +9650 vertices/+18432 triangles and +535192 bytes:
675592 bytes (~0.644 MiB) before sector culling; not measured GPU VRAM.
No hardware FPS or guaranteed performance claim. Visual-only, no default
campaign migration pending evaluation.

## Cyclic traversal pilot (test bundle only)

Use `?riverLoop=1` in the Divina instrumented bundle, free mode Selva.
This also enables the visual continuation described above. The source
and destination are the two native channel endpoints in the SAME map.
No other playable boundary is opened. `?riverContinuation=1` remains
visual-only; neither option is enabled in the normal campaign.

The reusable versioned river-loop resolver observes the already accepted
KCC step. At an outward wet channel boundary, it maps the lateral position
proportionally to the opposite channel, queries the existing native
supports and capsule clearance, and transfers only resolved coordinates
and ground support. The actor, camera orientation, control direction,
velocity and world remain unchanged. The physical terrain is not itself
a torus. The source and destination are intentionally obscured by a
gradual, symmetric native fog envelope, with no additional draw/pass.
The effect dissipates as the player moves inward. Camera history is reset
once per traversal to avoid a temporal ghost; the first-person viewmodel
remains visible. Reversal requires 1.15m of inward travel before rearming.
Dry edges, airborne/out-of-channel, occupied/blocked destination and
active incompatible movement/action states do not transfer.

Actual native Chromium/SwiftShader, Selva storm, trusted W through the
east endpoint to the west, release, stop inward and trusted S back
through the west endpoint to the east. Exactly two accepted revisions:
x55.62→−55.46 and x−55.62→55.46, actual ground native clearance.
Horizontal speed preserved at both events (+2.747/−2.671m/s).
The mapped river cross-section differs in native bed height by about
1.39m; the transfer uses the actual destination support (not stale source
height). Dense mouth fog conceals the geographic discontinuity rather
than claiming the terrain joins literally. Actual adjacent camera
quaternions dot >.98, same actor, field, KCC, obstacles, chapter and
progression state; actual before/after render captures keep the rain and
viewmodel visible. Fog peak difference at the transfer <.003; zero JS,
GL or network errors. Native unit checks also verify blocked/dry gates,
native support, bidirectional traversal and one-event hysteresis.
No additional mesh, texture, pass, or collider beyond the visual
continuation pilot. No hardware timing or perfectly seamless claim.

## Current rollout (supersedes pilot-only activation above)

All eight native Divina chapter fields contain this river/ice channel.
After regional CPU and actual browser proof, ordinary official chapters
enable the same circular topology; frozen Cócito has its own actual
walkable-ice support policy. `?riverLoop=0` preserves the original limit
and visual scene; `?riverContinuation=1` remains visual-only. Imported
custom chapters are not implicitly activated. The old Selva event shape,
mapping and optical equations are preserved by the generic public
boundary topology adapter. See BOUNDARY-TOPOLOGY.md for the contract,
individual native evidence and bridge adoption semantics.
