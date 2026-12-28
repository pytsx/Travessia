# Public engine schema → neutral Studio parity (#140)

The historical inventory began at main `a99874ac1b885357688e3300a5fcfe4d2725e06a`; current factual overlay below is dated 27/12/2026, main `8c7408f8183f9fb241156070cfd612b0c8f7316c` plus the navigation candidate. This complements PARITY.md with concrete authoring/diagnostic/save/export cells. **✓** real neutral feature; **~** subset or fixed host; **—** absent; **C** validated isolated checkpoint, not exposed. A game-specific editor that launches its own app is not neutral Studio parity. Export means a reopened, offline standalone Studio document really executes the same capability, not just that its JSON string exists. Runtime save is distinct from authored scene save.

| Public schema / contract | Author | Preview/play | Diagnose | Save/reopen | Export | Actual path / remaining seam |
|---|---|---|---|---|---|---|
| `defineGame` v1 id, systems, variants, budgets, rules | ~ | ~ | — | — | ~ | Fixed studioSpec; expose generic declarative composition with validated host ports, never arbitrary scripts. |
| world size, resolution, seed, relief, generator | ~ | ✓ | ~ | ✓ | ✓ | world.js 64×64, resolution128, relief flat/hills, amplitude+seed; size/resolution/variants not authorable. Need region bounds, not enlarge constants alone. |
| paths, structures, district/river valley, prefab vegetation | — | — | — | — | — | validateWorld/generateWorldSteps actual schemas; manual GLB and built-in flora, no authored paths/districts/river/automatic population. Future authoring per region; game content remains authored. |
| daylight/sky/weather/climate, fog optical visibility, HDR | ~ | ✓ | ~ | ✓ | ✓ | environment.js optional native outdoor weather/hour and HDR; fixed profiles, no complete dynamic weather editor, exposure quality not all exposed. |
| terrain material/texture/bump masks, rigid surfaces, wet finishes, LOD | ~ | ✓ | ~ | ✓ | ✓ | #172 merged; exact terrain raster/native Studio proof, authored profile and texture metres/bump; no arbitrary shader UI or complete material/LOD authoring. |
| waves, waterSurface, reflection, wade, buoyancy | ~ | ✓ | ~ | ✓ | ✓ | #197 merged bounded shallow basin; actual reflection/wade/current/clock/ripples, native offline Studio. Deep water, swimming and buoyancy absent. |
| GLB/gltf accessors/embedded assets, animation, collider metadata | ~ | ✓ | ~ | ✓ | ✓ | glb.js + lab import and asset store, validated budgets; collider inferred; no editing shape/animation index/LOD selection. |
| vegetation packed catalogue, wind, LOD | ~ | ✓ | ~ | ✓ | ✓ | #165 GLB wind+LOD and #195 merged shared four-species catalogue/actual climate and LOD. Vigília release native proof. No duplication of pack; arbitrary species import/background placement remains partial. |
| character rig, model, action catalog, proportions, outfit | ~ | ✓ | ~ | ✓ | ✓ | actor model/action plus #193 neutral wardrobe profiles/native garment panels and socket; fixed capsule and locomotion profiles. Existing Gestos editor authors hand score. General body/face recipe binding still partial. |
| locomotion, stance, jump, sprint, doubleTap config, gamepad | ~ | ✓ | ~ | ✓ | ✓ | fixed native action/explore profiles and key bindings; no general input/action mapping, aquatic movement/vehicle host. |
| camera distance/fov/response, gait/impact/tension, POV | ~ | ✓ | ~ | ~ | ~ | V first/third and native contact camera; no authored camera profile or cinematic settings. |
| Rapier static/dynamic shapes, mass/material/support/collider queries | ~ | ✓ | ~ | ✓ | ✓ | native blocks/balls/targets/platform foundations, dynamic flag, Play. Cannot author dimensions separately, physics material, joints; no collider overlay inspector. |
| navigationGeometry/createNavigationMesh/routePlanner/advanceAgent | ~ | ✓ | ✓ | ✓ | ✓ | Candidate actual Lab integration: author start/end observer and obstacle, native path/overlay/LOS in edit and Play, save/reopen and uninstrumented offline export. No global navigation or actor patrol runtime yet. 256m itinerary proof below is test only. |
| awareness, agent memory, scheduler, intent | ~ | ~ | ✓ | ~ | ✓ | Candidate observer profile/actual brain states and copied memory based on object-solid LOS; save config only. Actors still assigned animation, no autonomous authored NPC profile/patrol/runtime. |
| interaction definitions/resolver, pickup/hold/mount | ~ | ✓ | ~ | ~ | ~ | E push with existing Rapier, fixed action contract. Need editable action/target/marker, actual held object runtime. |
| combat action registry/resources/status/windows/periodic/strike/projectile | ~ | ✓ | ~ | — | ~ | fixed projectile/contact impulse in Studio; general effect authoring and physical channel proof #98/#142; no damage system fabricated. |
| VFX recipes, emission/budgets/LOD/clock | ~ | ✓ | ~ | ~ | — | Actual Studio effects panel (energy/dust, native emitter preview, pause/resume, validated JSON import/export); native projectile streaks and shallow-water ripples. Effect recipe export is not yet authored world/session export. |
| audio listener/acoustics/cues, emitter lifecycle, zones | — | — | — | — | — | public contracts used in games; neutral mixer absent. |
| timed sequence, body/hand/face pose recipes, markers | ~ | ✓ | ~ | ~ | — | Existing Gestos score/JSON editor and native Lab actor cinematic pose preview, marker/freeze/restore; no complete world-authored multitrack pose/facial timeline. |
| quest graph/objective run/visit snapshots | — | — | — | — | — | generic host conditions named, needs neutral facts/accepted interactions, no private game rules. |
| continuousScenes, sceneTransitionSession, sceneTaskQueue | ~ | ✓ | ~ | ~ | ~ | Studio opt-in two Z regions toggles render membership, all colliders retained; not memory-bounded terrain streaming. |
| boundaryTopology v1, paired native limits | ~ | ✓ | ~ | ✓ | ✓ | Candidate neutral Studio outdoor resident single pair: editable apertures and explicit direction transform, grounded preview markers, native accepted KCC step and destination support/clearance, exact document and offline Play. 256m sector warp not enabled; needs destination residency/prewarm. |
| worldStream 2D sectors, stable keys/seed/LOD/budget/state | — | — | C | — | — | Pure integration fixture below; real tiled meshes, no global route planning or streamed terrain authoring. |
| mapProjection/mapMarkers/mapLayerCache | — | — | — | — | — | generic #191 shared chart/radar; neutral editor orbit not map. |
| scene codec/embedded document/history, runtime checkpoint | ~ | ✓ | ~ | ✓ | ✓ | document history/HTML; #192 merged opt-in segmented preview checkpoint by revision/asset identity and safe pose restoration. No complete execution/quest/AI snapshot. |
| diagnostics monitor, recorder/preparation/resource stats | ~ | ~ | ~ | — | ~ | existing FPS/contacts/projectiles, candidate native path/LOS metrics, #194 visual projected area marker preview; no general event/resource inspector. |

## 256m Vigília: existing contracts, not a second engine

**Do not** set extent128 in Studio's 64m host and generate a monolithic .25m Recast mesh. 1025² raster cells exceed the existing 262,144 limit independently of triangle cap. Existing `worldStream` is genuinely two-dimensional (`floor(x/size),floor(z/size)`), bounded async sector loads and unload, stable deterministic seeds. Existing `sceneTransitionSession` handles lifetime/checkpoint/global↔local conversion; its optional continuousScenes stream follows one ordered scalar, suitable for bridges, not open 2D navigation. Neutral Studio currently only has two scalar zones and retains every collider. Keep the 2D sector contract and reuse the session; do not force an outdoor game to follow a bridge order.

Proposed data contract (versioned authoring, not yet runtime schema): a 4×4 region map of 64m tile cells over [-128,128], shared deterministic terrain seed/layers and 0.5m authoritative sample spacing; each region owns local authored entities, stable global IDs, asset references, membership and optional named boundary portals. Each resident nav tile bakes local field bounds plus 4m overlap, clipping outer-world triangles, static collider AABBs sampled in same coordinates. Typical .25m cells at 72m width: 83,521 raster cells per mesh; existing triangle cap respected. Avoid building all tiles at once; use radius1 with two pending builders, and explicitly handle failed/unprepared neighbours (no phantom route or disabled collision). A dynamic collider remains authoritative physically and in live LOS, not baked. Make nav lifetime separate from visual LOD to avoid unnecessary rebuild; existing worldStream LOD transitions *can* rebuild same nav, observed below. Native Recast construction remains atomic; move preparation off gameplay-critical frame or measure via existing sceneTaskQueue before default.

**Actual test-only proof:** `tests/studio-streamed-navigation.test.mjs` generates a real 256×256 field/resolution512 and two static wall colliders. Uses existing 2D worldStream, existing sceneTransitionSession global/local transforms, Recast and Rapier KCC/advanceAgent. Follows *explicitly authored* six-tile L-shaped itinerary turning from X to Z, global physical actor position retained across seams, no teleport. Both resident tile queries agree at each portal (zero horizontal discrepancy), complete native corridor, real obstacle avoidance. Actual observed: 336.2306m corridor, 16 native waypoints, 3,736 fixed steps, arrival (96.0000034,111.987524) ~1.25cm from authored goal (96,112); 24 native tile builds including LOD rebuilds, peak 9 concurrent native meshes, 20 disposed by last sector, remaining 4 disposed at session exit; maximum 41,472 triangles and 83,521 raster cells. No renderer, GPU or physical FPS claim. **Uses one monolithic 256m native terrain collider in the test**; proves nav residency and coordinate seam semantics only, not memory-streamed physical terrain, arbitrary route or a playable 256m game.

### Incremental actual delivery plan

1. #172 terrain, #195 flora, #197 shallow water merged. Preserve exact terrain/wind/camera/shape/transitions/catalogue and external editors. Navigation candidate now integrated into actual Lab; not yet merged.
2. After navigation candidate CI/integration, author a small region registry in Studio. Separate **global terrain samples, per-cell entity ownership, render residency, physics residency and nav residency**. Existing streamed characterWorld `addTerrain/removeTerrain` and native generated terrain triangle tests are foundation; one persistent Rapier KCC instead of four created actors. Match shared vertices, collision support and render heights at boundaries, protect near/crossing footing and dynamic bodies. A 2D sector reload must not reset actor, clock, local relative y, held objects or camera.
3. Global routing remains a genuine gap: current Detour API creates isolated solo meshes. A local successful route plus matching seam point is not arbitrary 2D route planning. Need generic portal connectivity/route graph or evaluate existing Detour tiled API before implementing a second nav algorithm; use current query path inside each resident region. Test multiple landmark orders, blocked/disconnected seam, rapid turn-back/unload, missing tile and save/reload. Do not mark “global route” green from explicit itinerary.
4. Author two or more regions and actually export/play them offline, inspect native physical/render/nav resource counters and actual frame intervals vs 64m. Then progress to Vigília's full 4×4 manifest. Existing fixed 120 entities/64m limitation is part of the authoring budget; keep per-region caps and an overall validated document budget. A new game remains configuration, not a forked runtime.

### 256m static-first authoring evidence (2026-12-27, candidate)

- Terrain/world: option `worldSize:256`, same 0.5m global CPU height grid; resident native Three meshes and Rapier KCC terrain colliders (peak9 in measured 3211-tick cross-world proof). Actual Studio editor/Play and production offline export passed real collider and bidirectional seam movement. Default64 untouched. Static objects currently globally retained (existing cap120); dynamic and water combinations rejected explicitly, not supported in 256m mode.
- Navigation: 16 native Detour tiles build actual global topology from authored static objects; tested real route 292.886m/4 nodes with blocked LOS, no fake waypoints. Native offline author/save/reopen/play/export. No global automatic NPC behavior or dynamic nav claim.
- Export/save: authored document exact; legacy loading removes large profile. Existing 64m Vigília delivered earlier is not this static-first alpha; large dynamic/checkpoint/water/runtime object residency remains partial.

### 256m bounded dynamic/water/operation integration (subsequent candidate)

- Dynamic rigid bodies: real shared Rapier solver and same terrain mesh registration with separate existing KCC query world. Active24/terrain12 cap, actual native state/velocity/sleep suspend & restore stable IDs; no out-of-range physics or suspended collision/interaction. Static authored object and global field/nav residency limitations remain.
- Water: existing bounded shallow basin, authored far x64, native wet seam/return and reflection/wave inputs, exact production export/legacy64 restore; no rigid buoyancy claim.
- Ops/audio: real resident E impulse, wall LOS denial, one switch and real wet reach marker 3/3, one accepted native Web Audio event and no held-repeat duplication; same production offline visit/save/reopen. Existing camera/body/face panels retained. Runtime checkpoint in large mode and full open-world entity/AI persistence remain partial. Vigília prior 64m artifact is not replaced by a test fixture.

### Paired native boundary authoring (2026-12-28, candidate)

In **Mundo → Limites pareados · topologia**, author one pair of real
outer boundaries in an exterior resident field (64–112 m). Select each
axis/side, transverse centre and width, preserve direction or explicitly
rotate on arrival, rearm/inset and fog proximity. The dedicated preview
uses the existing orbit camera and native projected marker layer:
A cyan, B gold, centre and both ends. It does not alter geometry or
collisions. Apply saves the versioned pair into the ordinary world
document, with undo/reopen/export using the existing project flow.

A normal production Studio authoring fixture created A east and B west
with B centre 1.5m and width 5m. Explicit preview frames both gate spans;
Apply, close or entering Play restores the saved editor orbit. Final
actual canvas before/after means (absolute RGB /255) were
0.058 / 0.065 / 0.090 at 880×597, no framing drift. Actual trusted W/S in
ordinary production Studio reached west x−30.071/z1.5 then east
x30.296/z≈0; exact offline export reached west x−29.913/z1.5 then east
x30.374/z≈0, all grounded. Authored document stayed exact after Play,
reopened with its pair, and opening an unpaired document cleared it.
Zero JS/GL/network errors. A previous actual export stopped at its native
boundary despite trusted input: the destination point-ray missed a real
f32 triangle seam at z1.49999914558. The optional native footprint
witness now requires four diagonal ±2mm rays on the same collider,
consistent heights/normals and walkability, only when the centre ray
misses; exact target occupancy is still queried. Exact seam, unsupported
edge, blocked destination and actual next-tick grounded regressions pass.
Existing point-ray callers (including Divina rivers) are unchanged.
Combined product builds
Divina/Titanic/Studio passed. No separate terrain geometry generator,
physics, game rule or renderer. Legacy documents unchanged, indoor
and 256m sector teleport explicitly rejected; no claim of streamed
destination safety or automatic visual continuity for arbitrary
geography. The real public topology engine supports multiple pairs,
but the first Studio visual editor exposes one, never silently drops
additional pairs.
