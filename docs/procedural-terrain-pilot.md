# Procedural mineral terrain pilot

The existing terrain mesh/height field, collision grid, slope mask, climate and
sector lifecycle remain authoritative. This is only an optional surface. It
reuses `surfaceRecipe`, the PBR pool, Three standard materials, native lighting,
fog and renderer. Each of three mineral recipes produces correlated color,
normal and packed roughness/metal/AO maps, from periodic seeded fields. The
gravel field shares its footprint across channels. No images, downloads,
extra meshes, physics objects or per-frame texture generation are used by the
new surface. Other game assets and the original surface fallback still use
their existing textures.

## Use

- Divina Comédia: first chapter Selva only, opt-in build URL
  `?proceduralTerrain=1`; the normal URL and all other chapters retain the
  current photo-based ground. No campaign/progression changes.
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
