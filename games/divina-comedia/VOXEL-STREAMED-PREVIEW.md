# Optional larger voxel preview

```sh
node tools/build.mjs --voxel-streamed-preview divina-comedia
```
The dedicated generated file `dist/voxel-streamed-preview.html` opens the existing Divina menu on a 64×48×64 m bounded volumetric terrain. Ordinary campaign and small hardness preview defaults remain unchanged. Query `?voxelStreamed=1` is explicit opt-in. This is 48 global 3D chunks with LOD0 only; up to 12 resident and 2 in-flight, no infinite planet, NPC behavior, rigid dynamics or automatic offscreen simulation. Nearby rendered terrain may become visible as it is admitted; no claim of distance LOD/occlusion optimization.

Each fixed Game tick first plans its real capsule footprint (current absolute feet, height, max legal dash displacement, slope/step/snap/gravity/jump margin), pins all required chunks, and admits neighboring columns only within existing voxel budget. If any required lease is not published, Game time/native movement remain unchanged and queued edit clears. No spin/wait or extra simulation tick. The precise movement footprint is checked again before existing KCC. Actual shape queries resolve support and edit rays; only resident ray footprints may be used. Native failure stops the preview; an out-of-domain footprint freezes rather than teleporting. Prototype work budget and mixed material uniform native-contact fallback remain as before.

An edit uses the isolated preview key `travessia.voxel-streamed-preview.v1`; sparse snapshot spans global field independently of current resident set. No campaign storage is written. Existing HUD shows real resident/total count, loads/retires, current coordinates/support and edit revision.

Actual CPU proof uses existing Game, actual makeVoxelPreview/scene, native Rapier KCC and real Game input/action methods:
- 985 native steps, 3 denied preflight attempts with exact frozen actor and Game time/no extra native step.
- x −23→+23.0495→−22.0572 grounded, all four global X columns visited, 46 loads/34 retires, peak 12 resident.
- Isolated actual jump +1.08778m, 43 airborne samples, grounded return.
- Actual stronger tool via native aim/ray committed revision 1; 18.8527m³ and 36,606J, exact sparse snapshot survives retire/revisit and new Game save/reopen in isolated test storage.
- No CPU simulation/renderer replacement. Native browser test prepared for real trusted desktop and mobile movement across the world, ordinary production HUD receipts. CPU proof does not certify native rendered quality or mobile performance.

```sh
node --import ./tools/test-physics.mjs --test --test-concurrency=1 games/divina-comedia/tests/voxel-streamed-preview.test.mjs tests/voxel-residency.test.mjs tests/stream-3d.test.mjs
CHROME_BIN=/path/to/chromium node tools/voxel-streamed-preview-browser.mjs
```
