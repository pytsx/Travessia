# Regional generated mineral terrain

## Boundary

The game owns eight material profiles; the engine already generates the
surface. Each chapter retains its real height field, collision grid, bank
and slope masks, existing water/ice, shadows, HDR, atmosphere, architecture,
vegetation, actors/objectives and simulation. No new renderer or legacy
texture processing is used by the candidate ground. The profile selection
does not convert the entirety of Divina's objects and scenery to procedural
assets; those remain separate work.

Selva keeps its approved default and exact seed-only material input. Existing
legacy fallback `?proceduralTerrain=0` remains available for every chapter.
Other profiles are initially previewed with `?proceduralTerrain=1`; their
global default remains unchanged pending visual evaluation. Photo-finish
test paths remain independent when explicit preview is absent.

| Chapter | Surface language | Preserved regional feature |
| --- | --- | --- |
| I Selva | Approved green soil and long gravel path | Existing trees/fog/terrain |
| II Aqueronte | Iron-rich dark river silt, alluvial gravel | Red atmosphere, real river and boat |
| III Vendaval | Eroded slate fractures, dust and rubble | Ravine geometry, wind and storm |
| IV Cócito | Blue mineral fractures, compacted pale frost, less roughness | Existing frozen reflective water, original low bump setting |
| V Sete marcas | Bleached ochre limestone and worn ascent path | Grade, slope and golden light |
| VI Éden | Fertile olive earth, light gravel and sandstone | Existing flowers, cypress, water |
| VII Esferas | Pale blue stone with generated orbital mineral inlays | Authored rings/lighting |
| VIII Empíreo | Ivory calcitic veins and generated rosette inlays | White rose, warm sky architecture |

The generator supports opaque soil/stone. The optional generalized v1 detail.inlay contract uses analytic periodic geometric patterns (orbital or rosette), authored color, line width, opacity-free mineral strength, shallow scored depth and roughness. It writes the same coverage into color, height-derived normals and roughness maps at generation time, uses no shader pass or extra map, and is independent of the game. Existing recipes without it keep their exact v1 identities and bytes. The ceremonial layers share the same UV frequency and inlay descriptor so the patterns stay aligned when the host terrain mask blends them. This is a newly designed geometric motif, not copied legacy image art. The last three mineral
profiles are not a glass, snow simulation or polished marble reflection
engine; they use the existing PBR responses and correlated color, normals,
roughness. Frozen water is already a separate native subsystem and stays
untouched. No additional mesh, colliders, or per-frame textures.

## Reproduce

```sh
node --import ./tools/test-physics.mjs --test games/divina-comedia/tests/terrain-regional-profiles.test.mjs games/divina-comedia/tests/terrain-presentation.test.mjs tests/terrain-procedural.test.mjs tests/terrain-detail.test.mjs
node tools/build.mjs --test divina-comedia
# Run for chapters 1–7 on Chrome, using same seeds and diagnostic camera.
TERRAIN_CHAPTER=1 TERRAIN_SAMPLES=1 TERRAIN_MODES=legacy,procedural node games/divina-comedia/tests/procedural-terrain-browser.mjs
```

The native proof compares actual map/renderer with fixed noon and weather,
two matched cameras and same authoritative geometry and gameplay state.
Single timer-query per condition on SwiftShader is only a descriptive
software render sample; it is not hardware FPS, and is insufficient to claim
performance gains. Normal default activation is a separate policy decision
after review.

## Native comparison receipt

The approved Selva production preview is covered by the preceding activation
candidate. Seven additional actual chapter entry points were compared in
Chrome/WebGL2/SwiftShader at 768 × 512 output, quality 1, using one recorded
sample for each of four matched dry/wet × close/scene conditions. All returned
GL error 0 and retained gameplay state, terrain hash, weather, camera, lights
and matched drawn geometry. The last three comparisons additionally freeze
the actual loading boundary, compare serialized authority across material
modes, render the same hand pose, and force identical shadow/reflection
refresh cadence in the diagnostic only.

| Chapter | Resident textures original → generated | Median render submission ms original → generated | Median software GPU query ms original → generated |
| --- | ---: | ---: | ---: |
| Aqueronte | 38 → 45 | 4.10 → 5.20 | 236.28 → 288.82 |
| Vendaval | 39 → 46 | 5.65 → 11.20 | 468.61 → 490.45 |
| Cócito | 35 → 43 | 7.45 → 6.05 | 263.92 → 317.59 |
| Sete marcas | 39 → 46 | 4.30 → 4.20 | 251.47 → 280.65 |
| Éden | 39 → 45 | 11.70 → 6.90 | 1292.75 → 1042.25 |
| Esferas | 36 → 44 | 9.00 → 8.20 | 384.16 → 394.83 |
| Empíreo | 33 → 41 | 4.80 → 5.30 | 302.29 → 337.26 |

These are descriptive synthetic development-machine timings, not FPS,
hardware performance or a speedup claim; the last three deliberately force
full refresh, so they should not be aggregated with the preceding four.
The same three generated material layers occupy nine 256² RGBA maps
(2.25 MiB base-level nominal, roughly 3 MiB with a complete mip chain). Some
original texture assets remain shared elsewhere in each scene, explaining
resident texture differences. No extra per-frame terrain pass or geometry.

The new ceremonial patterns provide recognizable regional symbols but are
more regular than the authored ornate legacy maps; they are not equivalent
copies of that art. The visual comparison is a preview, not approval of all
new defaults. The preceding Selva activation verified its real transition to
original Aqueronte; this slice verifies direct entry into the seven additional
maps. Before broad default activation, compare generated-to-generated
streaming residency/disposal and actual campaign transitions, and measure
the user's hardware rather than interpreting software timer samples as FPS.
