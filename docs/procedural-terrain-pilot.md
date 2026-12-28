# Procedural mineral terrain pilot

The existing terrain mesh/height field, collision grid, slope mask, climate and
sector lifecycle remain authoritative. The reusable surface is optional in the engine and Studio; Selva opts in by game policy. It
reuses `surfaceRecipe`, the PBR pool, Three standard materials, native lighting,
fog and renderer. Each of three mineral recipes produces correlated color,
normal and packed roughness/metal/AO maps, from periodic seeded fields. The
gravel field shares its footprint across channels. No images, downloads,
extra meshes, physics objects or per-frame texture generation are used by the
new surface. Other game assets and the original surface fallback still use
their existing textures.

## Use

- Divina Comédia: first chapter Selva only, approved procedural surface is the normal default. Explicit `?proceduralTerrain=0` retains the original ground for comparison/fallback; `=1` forces the approved surface only in Selva. All other chapters retain their photo-based ground. Test-build photo-finish diagnostics remain independent. No campaign/progression changes.
- Studio: Ambiente e iluminação → outdoor → Terreno mineral procedural.
  Original and Normal + rugosidade remain available for photo-based forest/rocky surfaces. The photo finish selector is disabled for procedural, which already has its own PBR maps; its prior preference is preserved when switching back. Save, reopen, edit scale/bump/tint as normal, and export offline. The saved
  surface choice determines the player's material independent of a URL.
- Engine: `@travessia/engine/procedural-terrain` exports
  `proceduralTerrainRecipe` and `proceduralTerrainMaterial`. The material
  borrows the existing ref-counted PBR maps, accepts quality, bounded tiling,
  wetness, tint and normal intensity. Release once when the terrain owner leaves.
  Per-scene ownership prevents double disposal. Shared pool admission remains
  bounded (Q0/1/2 nominal three-recipe allocations 0.75/3/12 MiB).

## Controlled proof

`node --import ./tools/test-physics.mjs --test tests/terrain-procedural.test.mjs tests/pbr-detail.test.mjs tests/pbr-surfaces.test.mjs tests/pbr-biome-catalog.test.mjs tests/pbr-distinct-finishes.test.mjs tests/terrain-surface.test.mjs tests/studio-environment.test.mjs`.

Actual Divina renderer A/B:
`node tools/build.mjs --test divina-comedia`, then
`node games/divina-comedia/tests/procedural-terrain-browser.mjs` with Chrome.
Same seed, map geometry/attribute hashes, fixed camera, lights, time, weather,
HDR quality/resolution, and unchanged gameplay state. Twelve real images
(three angles, dry/rain, two modes); shader uniforms prove nine generated maps
and real material compilation. Body terrain geometry and all measured draw call
and triangle counts remain equal. No external requests. Native Studio test:
`node tools/build.mjs --test titanic`, `node tools/build-studio.mjs --test`,
then `node tools/studio-procedural-terrain-browser.mjs`; explicit control,
rain, HDR, save/reopen, export/play and movement all exercise the real authoring
entry. Not a second renderer.

The initial sample exposed overly bright wet gravel and weak green/trail
separation; the refined recipe raises wet roughness and distinguishes soil
color and grain density. The candidate has visible relief, and the current
photo terrain still has richer irregular large-scale features. This is not
artistic parity or an approved replacement. No dynamic displacement or
individual physical rocks. At Q1 the reference screenshot remained 87
draw calls / 161650 triangles, texture count 45→51; generated maps occupy
nominal 3 MiB. In the single headless SwiftShader sample (18 draws per mode),
CPU submission median was 3.8→3.75 ms; timer-query median 571→628 ms on
software rendering. The latter is a possible shading-cost increase, **not**
a GPU hardware benchmark or a claim of FPS improvement. Require real-device
measurement before broader activation.


## Selva activation proof

The approved recipe, maps and shader are unchanged from the opt-in pilot.
The game policy is the only production behavior change; all eight chapter
choices and explicit fallback are tested. Native test/prod builds pass.
With no query, the real Selva campaign scene uses generated color/normal/
roughness maps. Actual bridge traversal (existing mission checkpoint, two
foes defeated, same player/camera/world) reaches original image-based
MeshPhong Aqueronte; source procedural material disposes exactly once.
Direct Aqueronte also remains original. The daylight cache hotfix remains
effective: guard body contributes 6833/7112 pixels crossed/direct, zero
GL draw errors, no program-count increase across the guard draw.

Controlled Selva default vs fallback on the same seed/camera/weather/geometry
(Q1 HDR), 12 real frames: same draw counts (87 at the reference view) and
triangles (161650), native material maps 45→51 resident textures. A single
local SwiftShader sample produced CPU submission median 3.8→4.25ms and
software timer-query median 575.5→699.8ms (+21.6%); prior sample varied
(+10%). First-load 12.4→13.2s is a single trial, not reliable as a device
benchmark. This is a possible material cost, not a hardware GPU or FPS
measurement. Preserve the legacy escape hatch while measuring on real
hardware and optimize separately, without changing the approved recipe.

Reproduce with test build, `EXPECT_SELVA_PROCEDURAL=1` for
`games/divina-comedia/tests/bridge-npc-visibility-diagnostic.mjs`, and
`TERRAIN_MODES=legacy,default` for the native procedural A/B fixture.
The production HTML can be tested by
`games/divina-comedia/tests/terrain-activation-production-browser.mjs`
through ordinary menu/atlas, no internal game hooks, offline.
