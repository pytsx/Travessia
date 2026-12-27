# Vegetação e materiais ambientais

`@travessia/engine/graphics` exports a shared visual capability, not a
species or terrain generator. The application owns species, seed, ground
mask, texture, placement, density, LOD assets, quality and collision. It can
use its existing `worldStream`, `instanceStream`, `splitInstances` and
`passFilter` rather than maintaining a second renderer.

## Asset and wind contracts

- `vegetationGeometry([xyzu v[],indices], {bendHeight,bendBase})` converts
  a game-owned packed xyz/uv mesh into Three geometry. The authored squared
  elevation weighting is preserved; root weights are zero. Callers can
  alternatively provide their own scalar bend vertex attribute.
- `defineVegetationWind({amplitude,flutter,space,attribute})` validates a
  reusable, immutable material profile. Amplitude is world metres for the
  world-space profile, batch metres for a root-level instanced batch. The
  latter reproduces the Divina authored pipeline. `inspectVegetationBend`
  validates the scalar count and optional maximum; absent/invalid attributes
  are static, not inferred from the model's shape.
- `createVegetationWindClock().update(time,strength,originX,originZ)` shares
  elapsed climate time and nonnegative wind (maximum 2.6, including the
  current weather maximum 2.54) with every render pass. World origin is an
  explicit offset for scenes which rebase. No renderer or reflection advances
  time; restored positions sampled with the matching origin give the same
  wind. `vegetationWindPadding` provides the conservative worst-displacement
  margin; do not cull deforming vertices using neutral geometry alone.
- `applyVegetationWind(material,profile,clock)` patches an existing Three
  material with the standard projection hook while preserving its prior
  material logic, alpha, fog and world-position consumers. No new GPU pass,
  texture, geometry or vertex stream beyond the scalar weight.
- `attachVegetationWind(mesh,profile,clock,{maximumWeight,shadow})` is an
  opt-in adapter for static, single-material imported GLB meshes. It retains
  geometry and texture ownership, clones only the material passes, shares
  clock with actual custom depth and distance materials, and returns explicit
  disposal. The owner must conservatively cull the padded root. Unsupported/
  invalid/skinned/multi-material assets remain unchanged; do not invent weights
  or silently reshape a skinned character. `shadow:'neutral'` preserves a
  deliberate cached static caster policy. Live shadows use the native depth
  hook; they are not free and should not replace cached scenery without a
  performance/visual decision.

## Instance policy

`vegetationDescriptor`, `vegetationCells`, `vegetationCellBounds`,
`packedVegetationCapacity`, `vegetationFogRange` and `vegetationPolicy`
provide deterministic descriptor packing, cell bounds, bounded capacities,
fine frustum/range test and LOD selection. The application supplies all
placements, dimensions and authored LOD distances; one imported mesh has
one real LOD, not invented decimation. Coarse cells do not change fine test
order. The existing chunk loader/seed and exact reflection/shadow culling
remain with the native scene owner.

## Maintained clients

Divina uses the same pack, texture, tint, 8m cells, seed, distribution
conditions, scale, brush interaction, wind amplitudes, cutouts, stream radius,
quality and fog distances as before. It preserves the existing neutral cached
sun silhouettes and existing local regional wind phase; no bridge, fog or new
shadow-pass change. The generic clock supports explicit rebases for other
clients when desired. The existing reflected view shares the same live
material and conservative padding.

Studio: import a GLB with a custom vertex scalar `_BEND` whose weights range
from 0 (root) to 1 (tip), place it, select **Vento de vegetação** in the
inspector and run the simulation preview. The object uses Studio's authored
wind profile, native time and shared single-LOD visibility policy. Saving
includes the optional boolean; an ordinary old document remains unchanged.
No valid weights / unsupported model displays a static fallback label. This
does not change model collisions or bring Divina art into Studio.

## Validation

```sh
node --test tests/vegetation.test.mjs
node tools/benchmark-vegetation.mjs 159a6df
CHROME_BIN=/path/to/chrome node tools/vegetation-browser.mjs
node tools/build.mjs --test
CHROME_BIN=/path/to/chrome node tools/studio-vegetation-browser.mjs
npm test
npm run build
```

Benchmark needs the exact baseline Git object locally. It decodes the actual
Divina pack and evaluates the baseline and current paths on Selva seed 234890
at three identical views/fog densities and actual production quality profiles
(only quality 2 uses high vegetation). Exact SHA256 instance buffers,
capacity, LOD/visibility, cached depth and reflected compaction/restoration
must match; typed buffer memory also matches. The sample reports CPU p95, not
GPU time or FPS. A native WebGL probe verifies visible/depth alignment,
independent reflection view, real directional shadow response and world-offset
rebase. Studio also proves actual authoring/import/preview/save/culling with
weighted and ordinary static GLBs. The default browser suite runs the common
native probe; the full two-game suite also runs the Studio authoring proof.

### Authored built-in catalogue (version 1)

`@travessia/engine/vegetation-catalogue` supplies stable asset IDs and a
shared decoder/renderer for the original CC0 Poly Haven data: `tree_small_02`
(trunk and leaves), `shrub_02`, `grass_bermuda_01`, `rock_07`.
`@travessia/engine/vegetation-pack` is the exact gzip asset, bundled offline.
No game code is imported. The game continues to own tint, distribution,
instancing, static shadow silhouettes, physics and weather; the decoder,
geometry and Lambert materials are the same code as Studio's authored
individual prefabs. The editor stores only a stable catalogue ID and ordinary
transform, and each placed root shares each part/LOD's geometry and material.
Use `decodeVegetationPack(pack)` then
`createVegetationCatalogue(assets, clock).instantiate(id)`, select the
authored LOD with `instance.select(lod)` using `vegetationPolicy`, and retain
the catalogue for the lifetime of its roots. Dispose the catalogue only after
removing all roots. Source texture and geometry bytes are unchanged.
Studio uses optional individual decorative placement (no invented collider),
not automatic forest distribution. Catalogue instances share render-segment membership conservatively like imported GLBs, retaining independent LOD culling; massive forests should use the existing
instanced/cell streaming facilities. Credits: `engine/licenses/Vegetation-PolyHaven.txt`.
