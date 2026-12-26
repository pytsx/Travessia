# Navigation (Recast/Detour pilot)

The optional `@travessia/engine/navigation` export adds a static pathfinding
adapter built on the exact MIT-licensed Recast Navigation JS 0.44.0 packages
(core, generators and embedded WASM). Native Recast/Detour retains its original
licence in `engine/licenses/RecastNavigation.txt`; Aurora includes both notices
in its distributed HTML. No external model or network service is needed.

`createNavigationMesh({positions, indices, ...dimensions})` asynchronously
builds one bounded immutable navigation mesh from world-space triangles.
Distances are metres; the adapter converts clearance, height and steps into
Recast voxels. Walkable triangles face upward. Indexed geometry is validated,
raster size and triangle count are bounded, and Detour queries reject
disconnected/truncated corridors or endpoints beyond the allowed projection
distance. `mesh.path({x,y,z}, {x,y,z})` returns the route's steering waypoints or
`null`, and `mesh.dispose()` releases native resources.

The result does **not** move actors, bypass collision, change a patrol target or
authorize access to dynamic obstacles. Continue to sweep motion through
the application's Rapier character controller. An unavailable mesh/route leaves
local movement in charge.

## Aurora

The initial pilot samples terrain and excludes the exact static solid
footprints already passed to Aurora's Rapier world (buildings and barriers).
Only a bounded 208×208 m area in the central city is baked, once before the
simulation starts; terrain cells intersecting an obstacle are discarded
conservatively. Recast erodes the surface for the character radius. There are
no full-city or per-spawn builds. Up to six existing central pedestrians are
eligible, with at most two new path queries per fixed tick, cached by patrol
goal. Dynamic vehicles remain Rapier collision obstacles, not baked geometry.
Out-of-area pedestrians and unavailable paths use existing local steering.
Other games do not import this adapter. Use Aurora's `?navigation=off` option
to compare its prior local steering; all physics stays enabled.

## Reproduce

```sh
npm ci
node --import ./tools/test-physics.mjs --test tests/navigation.test.mjs games/aurora/tests/city.test.mjs
node tools/benchmark-navigation.mjs
node tools/build.mjs --test aurora
node tools/aurora-browser.mjs
```

The deterministic geometry regression tests real WASM detours around a concave
obstacle, rejects partial paths, and checks disposal. The real seeded Aurora
regression (seed 241 and browser seed 17836) deliberately crosses a barrier between (6.8,-58) and (6.8,-52):
local Rapier steering stops safely, while Detour waypoints route around the
same solid and reach the original goal with Rapier still sweeping all motion.
The existing browser harness performs the same operation using the offline
HTML bundle and real simulation. The benchmark reports startup time, tick
p50/p95 and actual query budget at 20/100/500 people. It measures a six-person
pilot among those populations, not full-crowd pathfinding or rendering FPS.


The pre-existing delivery browser route also snapshots its first post-render
crossing at z ≤ −131 m. On seed 17836, the baseline fixed-step simulation
delivers at z −103.17 m, passes −131.5 m with score 1 and no parcel, then
completes the pursuit at z −166.63 m (score 2) if W/Shift stays held. A separate
later browser evaluation can therefore observe another mission. The one-shot
snapshot checks the original score, model item and rendered parcel together
with the original delivery metrics, without changing gameplay or the timeout.

In the initial combined Node diagnostics (240 fixed ticks, six eligible
pedestrians among the same 20/100/500 populations), CPU tick p95 was
1.269/1.511/7.628 ms with the pilot disabled and 1.169/1.425/6.444 ms enabled;
the highest observed query rate was two per tick. These sequential fixture
measurements are not a speedup claim. The original browser CI Chrome step
took about twelve minutes; the whole Windows job now allows 25 minutes for
the additional real offline browser proofs, without changing individual
scenario assertions or timeouts.
