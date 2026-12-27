# Navigation (Recast/Detour pilot)

The optional `@travessia/engine/navigation` export adds a static pathfinding
adapter built on the exact MIT-licensed Recast Navigation JS 0.44.0 packages
(core, generators and embedded WASM). Native Recast/Detour retains its original
licence in `engine/licenses/RecastNavigation.txt`. Distributions using the adapter include both notices. No external model or network service is needed.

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

## Reproduce

```sh
npm ci
node --import ./tools/test-physics.mjs --test tests/navigation.test.mjs tests/composition.test.mjs
```

The deterministic geometry regression tests real WASM detours around a concave
obstacle, rejects partial paths, and checks disposal. The composition tests
check query budgets, moving-goal invalidation and local steering fallback.
