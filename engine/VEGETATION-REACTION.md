# Vegetation reaction v1 — engine foundation
This module owns transient effective-tip displacement and velocity, not plant meshes,
colliders, terrain deformation, or a humanoid controller. Mass, stiffness, damping,
limits and pressure are authored effective presentation parameters, not measured
biological properties. The same exact overdamped recurrence powers camera impacts.
The host must keep its existing spatial wind field; do not add a second wind force
on top of the existing visual wind deformation.

## Fixed-step host contract
Call begin(tick, actualGrounded, pressureContacts) once on each advancing 1/60s
tick, then impact(normalizedPhysicalStimulus, allocatedJ, contactCandidates) for
accepted real contacts, and advance(tick) exactly once (including in finally if
another receiver fails). No phase while paused. Pressure is the sustained
observed support, not a new energy packet every tick. Airborne input establishes
no pressure. Hosts deduplicate multiple feet deterministically before submission.

Stable IDs identify procedural objects / patch and original packed row, independent
of render slots. The host spatial query selects at most 256 candidates and hands
them to the solver in any order; sorted admission is deterministic and an active
plant is never evicted to make room. Impacts use only the energy allocated by
the central receiver, never the full stimulus independently of terrain or other
material receivers. Positive kinetic energy increase is bounded by packet share,
optional momentum provenance, and profile limits; dissipation is not redistributed.
Unsupported heat, stale/duplicate/conflicting and quota-exhausted receipts do not
mutate state. Accepted no-admission packets are remembered for the visit, so they
cannot later affect a newly resident plant. This transient subsystem is not a
persistent terrain ledger; host visit reset clears reaction state and receipt scope.

sample(id, callerOwnedVector, offset) provides one displacement for ALL mesh
parts belonging to an object. A stationary camera still needs to refresh while
the reaction revision changes, and inactive plants return exactly zero. LOD and
spatial streaming must not rename IDs. In the first host pilot a tree is a single
root-anchored coarse flex; don't imply per-branch collision deformation. Stage
plant contact and physical-geometry upgrades independently. Actual wind, body,
footfall, projectile surface events and game integration are separate proof gates.

Default 256-slot typed state uses 21,760 bytes, excluding bounded JS Map/string
overhead. No additional draw calls or rigid bodies are introduced by this kernel.
Do not claim campaign performance from a CPU-only isolated microbenchmark.

## Divina integration (commit 6)
The regular Selva/Jardim/vegetated chapter flora binds the existing streamed
grass row identities, bushes and exact native tree obstacle authors. Bridge
mouth visual height adjustments may clone an author; the host resolves only
an unambiguous invariant geometry key back to the true native obstacle, not
an invented collision body. Soft cover pressure comes from supported feet
(KCC grounding and physical feet elevation, with the existing footfall event
where available), and trees from the KCC's actual solid-contact callback.
Jumping or support above a plant cannot create pressure. Bridge travel decays
the source scene without manufacturing contacts; adoption transfers the
already-built destination visit. No response state enters a campaign save.

Real paid direct Brasa/Meteoro wall terminals use the authored physical
stimulus, exact winning obstacle identity and exclusive allocation; terrain
terminals remain handled by commit 5's separate authoritative editable voxel
receiver, never by both. The current editable preview's source artwork does
not have verified soft-cover support and is deliberately excluded, preserving
its four tools plus Brasa and persistent terrain receipts.

The existing weather field and wind shader still supply spatial gusts. The
new host only applies contact/impact response, sharing one root-anchored
affine instance pose across wood, bark and canopy LOD/sector streams. Actual
local mesh extents across every LOD bound the maximum vertex displacement;
rest-size classification is unchanged, culling/light bounds include the
extra pose margin, and inactive poses return the exact rest matrix. This is a
transient presentation response, not dynamic plant collision geometry,
per-branch breakage, bark fragmentation, or a new rigid-body simulation.
