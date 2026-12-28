# Daylight cache: native material uniform table repair

## Cause and controls

On the real completed-Selva fixture, walking through the actual bridge and
fighting both corridor foes reached Aqueronte with the same player, camera,
world and resolved movement (no loading or origin jump). A guard spawned via
the real encounter scheduler. Its five opaque SkinnedMesh submeshes were
submitted, had valid finite CPU bone matrices and an uploaded bone texture,
yet made **zero** visible contribution. Removing only those skin draws made
no pixel difference. Accessories used other programs. GL draw tracing located
`INVALID_OPERATION 1282` on both skinned and other textured rigid geometry.
The old program's active samplers had incompatible types sharing one unit:
`solarDepth` sampler2DShadow at slot 1, native `map` sampler2D also at slot 1
(the rigid case used slot 0). A diagnostic new key for only those same
materials, with identical shader source, geometry, skeleton and pose,
recovered 7182 affected pixels. Native direct Aqueronte control had 7113
affected pixels and no GL errors; changing key recovered nothing.

Replacing only current `daylight.js` with the source prior to #278 while
keeping the same current game, seed, camera and actual traversal restored
6829 affected pixels with no GL errors or recompile effect. This falsifies
the alpha/animation/terrain hypothesis and causally isolates the material
program-cache lifecycle regression. All these counts are native local
synthetic fixtures, not user data or hardware FPS benchmarks.

Three r186 caches programs per material/key but holds a single latest
`renderer.properties.get(material).uniforms` table. Native-only preparation
can replace the table after daylight was compiled. Returning to a cached
daylight key bypasses onBeforeCompile, leaving a native-only table and
stale sampler assignments. #278's live uniform holders preserved ownership
but did not reattach to the replacement table.

## Repair

Attach the same stable daylight holders before the existing Three material
draw callback enters setProgram, iff the current material table exists and
has lost the daylight solarDepth holder. Invalidate only that table's cached
uniform list so the GPU uploads non-conflicting slots. Preserve callback
ownership and restoration, GLSL, cache key, rig-specific values, material
version, all fog/shadows/lighting and geometry. There is no per-frame
recompile, scene-specific key, opacity change or shader feature removal.
This is a narrowly isolated adapter to Three r186's material properties
and uniform-list contract, covered by both unit and actual WebGL tests.
The pointer check is constant-time per draw; table merge occurs only when
the native table changes. Revisit this seam when upgrading Three.

## Proof

- `tests/continuous-scenes.test.mjs`: missing native uniform wrappers return
  without changing shader key or material version; unchanged table keeps
  its list, and cross-scene release preserves the destination's holder.
- `tests/daylight.fixture.js` / `tools/daylight-browser.mjs`: real textured
  material, compile daylight then native-only variant that demonstrably
  replaces its uniform table, return to cached daylight and switch A/B/A/B
  then release source. All five color/reflection/fog output comparisons
  exactly match independent native oracle (max channel difference 0); nine
  programs remain nine. Shadow-composition and receiver-plane tests at all
  three quality settings also pass.
- `node tools/build.mjs --test divina-comedia`, then
  `node games/divina-comedia/tests/bridge-npc-visibility-diagnostic.mjs`
  with Chrome. Real native bridge→guard and direct Aqueronte: respectively
  6833 and 7112 affected body pixels, zero GL draw error traces, unchanged
  image after diagnostic forced shader-key change. Program count 93→93
  across post-bridge guard draw and 41→41 direct draw. No gameplay changes.
  The diagnostic traces errors at actual draws and restores temporary
  visibility and key; strict criteria are default. `EXPECT_BROKEN=1`
  is only for reproducing the historical bug against an old test bundle.
  The fixture is a completed-Selva checkpoint, not a claim of replaying
  the entire campaign.

Local Chrome SwiftShader timing is not a hardware GPU/FPS claim. The
stable program cache remains active. No change to unrelated game policy.
