# Optional mapped terrain finish

`terrainBlendMaterial({...,detail:{normal:true,roughness:true}})` uses the
existing terrain mesh, UVs, albedo textures, masks, Phong/lighting/shadow hooks,
point-light split, HDR and water. Omit detail for exactly the original material.
The existing `bumpScale` controls normal strength (factor four for the mapped
finish). The two flags also permit isolated normal-only and roughness-only tests.

The currently embedded texture pack has albedo only. Poly Haven publishes
matching normals/roughness for forest_ground_04, mossy_rock and rocky_terrain_02
(the corresponding asset URLs and CC0 license are already recorded in
`engine/licenses/PolyHaven-Terrain.txt`), but the official asset files API returned
403 in this environment. No remote texture is included. `terrain-detail.js`
therefore estimates local height from existing exact albedo bytes with a
multiscale high-pass and the shared PBR central-difference normal encoder. This
is a **heuristic image-derived normal and dry roughness** map, not a measured
height field or scanned PBR material. The existing procedural PBR encodings
remain byte-identical. Terrain remains the original geometry/collisions; no
parallax, displacement, new renderer or extra render pass.

The mapped option accepts loaded mirrored-repeat albedo textures (the native terrain pack); other wrapping modes retain the original material unless an appropriate map contract is supplied. The packed 512² RGB channels are tangent normal XY and linear roughness; image
orientation and alternating mirrored UV signs, including the rock layer's
swapped axes, are respected. Only participating base/rock/trail layers are
sampled using explicit gradients. Phong's shininess is converted from the local
roughness estimate (not a claim of a GGX/PBR BRDF). Existing wet colour darkening
is preserved. Mapped roughness decreases when wet, while the old uniform 2.8×
wet specular multiplier is bounded to 1.45×. Image maps are generated once when
needed, cached per original atlas texture and disposed with it. Three maps use
about 4 MiB in RGBA8 mip chains; this is a storage estimate, not measured VRAM.

## Authoring and evidence

Studio **Mundo → Ambiente e iluminação → Superfície → Acabamento do terreno**
selects Original or Normal + rugosidade for forest/rocky surfaces. Old projects
without the option resolve to Original. The original environment JSON stores
`surfaceFinish`, existing authoring/history/export path handles it; the rain
state controls the mapped wet finish. No change to collision, terrain scale or
base map. Divina production remains Original pending visual review; ordinary
test HTML only supports `?terrainFinish=legacy|normal|rough|both` for comparison.

`node --import ./tools/test-physics.mjs --test tests/{terrain-detail,terrain-surface,studio-environment,reactions,pbr-surfaces,pbr-detail,pbr-biome-catalog,pbr-distinct-finishes}.test.mjs`
(26 focused tests). `node tools/build.mjs --test divina-comedia`, then
`CHROME_BIN=/path/to/chrome node games/divina-comedia/tests/terrain-finish-browser.mjs`
reproduces the actual Selva near an authored torch, fixed seed/camera/geometry
and lights, dry and storm for the four variants. All showed zero GL/JS/network
errors, identical geometry/UV/mask hashes, 69 identical world draw calls,
149066 dry and 141280 wet triangles. Three additional textures, same rendering
passes. In a fixed lower-ground wet screenshot region (x355–700/y470–630),
8-bit luma p95 59.90 original / 58.97 normal only / 44.24 roughness only / 43.10
both; mean absolute neighbouring luma differences 1.46 / 4.60 / 1.48 / 2.80.
These characterize this local capture only, not universal art quality. Normal
alone increases sparkly wet texture; roughness alone dims the broad highlight
without restoring the relief, both preserves texture and restrains the spot.
One available world GPU query per variant on SwiftShader was highly slow and
variable (not hardware FPS or reliable performance inference). The user's
hardware still needs a measured comparison before any default activation.

`TERRAIN_DAWN=1 TERRAIN_MODES=legacy,both` uses low-angle natural directional
light in the existing scene and compares dry normal strength .76 and .95 in a
separate diagnostic sample. The extra dawn comparison was not validated: the first camera aimed at a wooden bridge and a software capture was blank; the corrected retry failed even with the legacy material (unrelated shader validation and browser resource errors). No claim of stronger dry relief under directional light or an approved dry default. Studio production proof `node studio/workspace/terrain-finish-browser.mjs` after an ordinary build passed actual Original/mapped selection, history, exact JSON roundtrip, offline player launch and no GL/JS/network errors. All three production builds passed.
