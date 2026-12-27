# Navigation and perception — #140 contract checkpoint

This is a **tested adapter, not yet a control in the editor or export**. It imports only the public Travessia navigation and sensory APIs; no game source. The Lab will supply its existing `field`, authored entities, `simulation.colliders()` snapshot and active Rapier `clearSegment` port. No new scene, physics world, AI simulator or render loop is constructed by the adapter.

## Authoring shape

Optional data, version 1 (the document integration is deliberately deferred while the editor changes overlap):

```json
{
  "navigation": {
    "version": 1,
    "start": {"x": -8, "z": 0},
    "end": {"x": 8, "z": 0},
    "observer": {"yaw": 1.5707963267948966, "range": 24, "halfAngle": 1.35, "memory": 3}
  }
}
```

`validateNavigationProbe` rejects unknown properties, malformed JSON, out-of-bounds points and invalid perception parameters. No scripts or movement/combat authority. `createStudioNavigationProbe` copies approved configuration, generates a bounded Recast mesh from the existing Studio field and authored static solid collision boxes, queries complete Detour paths and reports length, points, direct distance, real collider sight obstruction and query count. An observer reports actual engine brain track/investigate/idle plus copied last-seen position. Native sight is the same object-solid ray as the current player interaction port; it does **not** model terrain occlusion, so do not label it full world visibility yet.

Static raster is conservative: rotated boxes use enclosing axis-aligned boxes, foundations and raised obstructions are excluded rather than furnishing extra traversable layers. Humanoids and dynamic objects are not baked; their current native solid colliders still affect live sight and actual locomotion. Disconnected or blocked endpoints return null, not a fabricated partial route. Rebuild outside the frame loop after an accepted authored geometry or world change, dispose old requests/mesh on replacement and editor exit. No continuous query on every render. For actual NPC movement use existing engine routePlanner/advanceAgent and the same shared collision authority, not automatic teleport to a Detour waypoint.

## Evidence

`node --import ./tools/test-physics.mjs --test --test-concurrency=1 tests/navigation.test.mjs tests/studio-navigation.test.mjs`

Actual authored flat 64m scene, four solid blocks forming a 12m wall: direct 16m, six native Detour points and 21.8995m route; native KCC follows the route to within 0.083m of the endpoint, lateral detour 6.749m, never enters authored wall. Sight obstructed, copied last-observed point retained and then expired. Native rigid-body impulses move a dynamic block out of the sight line, a refreshed native collider snapshot changes LOS without a static raster rebuild. Deterministic repeated query and no document change. Tests use real Recast WASM and Rapier, not a pathfinder substitute.

## Next neutral Studio slice and Vigília

1. Add optional versioned navigation field to existing world validation and one undoable authoring transaction for start/end/observer. Use existing transform/selection controls where possible. No duplicate coordinate state in UI.
2. Bind **one** active probe to the existing host on explicit “Calcular rota”, with generation token preventing stale async results after document replacement. Show actual path polyline/corners, two markers, sight/last-observed diagnostics and query count, with actual native frame capture. Release on reset, undo, reopen, export, and scene exit. Existing Studio actor/player runtime remains authoritative.
3. Roundtrip authored field using existing save/reopen/history/export; rebuild only from serialized config and embedded assets, assert actual offline input and native route. Optional real actor traversal through existing KCC adapter after diagnostic path succeeds, only while Play active; never overwrite authored transform.
4. Larger Vigília is not solved by quadrupling the Studio extent. This pilot strictly supports the existing 64m authoritative field; Recast engine rejects raster >262144 cells, and geometry sampling >244 cells per side. A 256m area at current .25m raster would require ~1M cells, before geometry budgets. Coordinate #137 region streaming and author exact per-region bounds and border portals via shared engine scene/session contracts. Validate actual cross-region route, waypoint identity and budget before expanding default extent. Do not silently downsample to unreliable terrain/collision or duplicate scene physics.

The handwritten probe is deliberately isolated from the concurrently changing Studio Lab, viewport, world document and export code. It does not count as a completed authoring/play/export parity delivery.

### Panel lifecycle adapter (independent checkpoint)

`navigationPanel({read,show,clear,report})` owns only asynchronous UI request generation and disposal. The current validated history document supplies the config each time; retained active probe is discarded on any authored geometry edit, reset, undo/redo, reopen, tab exit, and Play transitions. Explicit Calculate triggers one off-frame Recast construction; stale result or rejection from an older generation is ignored, its native mesh disposed. Unreachable result is visible, not shown as a direct straight line. A native observation sample is explicit or fixed-tick, never a render-frame loop. Tests inject promises only to verify lifecycle; native path/memory proof remains in studio-navigation.test.mjs.

UI plan: optional details panel under Simulation, one checkbox, start/end X/Z and observer range/FOV/yaw/memory, one undoable validated edit through existing history; button Calculate, line/corners/markers via existing Three scene owned group with disposal, output direct distance / native route length / corners / blocked object LOS / last-observed target. State is not saved: only authored config. Use existing sim collider snapshots, not editor display transform. During Play use existing player Rapier clearSegment port. **Editor LOS gap:** current rigidWorld owns actual bodies but exposes no read-only ray; player characterWorld is allocated only on Play. Do not construct another world merely for a diagnostic. Prefer a generic bounded read-only rigidWorld collider query (verify actual pre-first-tick semantics, optional ignore target and solid-only/terrain semantics) then expose it through existing Studio sim; otherwise label editor static path and defer LOS until Play. No arbitrary script or physics writes.

Build seam: tools/build-studio.mjs currently rejects all dependencies outside its narrow neutral allowlist; allow only pinned @recast-navigation/core, generators and wasm-compat existing package modules, append exact existing engine/licenses/RecastNavigation.txt MIT/native notices. The pinned default WASM compatibility export embeds bytes; verify actual single-file HTML offline and no fetches, plus release bundle absence of test hooks. Do not widen dependency whitelist indiscriminately or use a second browser runtime. Coordinate actual Lab/world/viewport/build changes after terrain, water, catalogue and projectile integration.

### Actual standalone DOM/native proof (not merged Studio yet)

`mountNavigationPanel` creates the same neutral details/fieldset/label/output controls, delegates every accepted versioned config edit to existing history, and consumes the existing lifecycle adapter. No separate document store. Read-only Calculate invokes actual native Recast; Observe reads host fixed clock and real LOS port without advancing simulation. The owned route overlay creates a depth-tested Three line/markers from actual Detour points, removes only its native geometry/materials on invalidation or disposal. Editor integration must connect that group to the existing viewport scene, no new renderer. Show unreachable explicitly and retain direct distance/object LOS, not a fabricated line.

Run `CHROME_BIN=<installed chromium> node tools/studio-navigation-panel-browser.mjs`: isolated standalone fixture bundles the real pinned Recast WASM compatibility package and same public Studio world/history/Rapier host ports in ~3.38MB JS, offline actual DOM controls. 4 authored wall blocks, 21.8995m/6 points vs 16m direct, blocked LOS; observation idle. Edit end to -4m, recompute actual visible observation; undo, remove real authored walls via history, recalculate, JSON save/reopen, six points restored, disable and cleanup. 0 JS errors, 0 network requests. Node overlay proof validates exact native point geometry and disposal. This is a fixture using existing native host ports; not the full Studio editor or autonomous HTML export integration. Actual source integration still requires the shared Lab lifecycle, validation codec, existing scene overlay, and a real editor LOS port or clear Play-only labeling.

### Actual neutral Lab integration — 27/12/2026 candidate

The earlier editor LOS/bundle gap is addressed by `rigidWorld.clearSegment`: a bounded read-only native collider ray over existing registered solid objects, excluding sensors/ghosts/ignored target, available before first tick (no extra world, no hidden physics step). Actual Studio sim exports that port; the editor and Play share it. It deliberately excludes terrain/outer walls, matching the labeled object LOS diagnostic. Optional v1 navigation is authored/saved/reopened with the real document; invalid input cannot enter history. Panel mounted in original Lab, route group in original renderer; recalculated on explicit request and once at opted Play start, disposed on edits/undo/reset/reopen/leave/hide; fixed-tick observation every .125s during Play, no movement/authority granted. Pinned Recast compatible WASM embedded and original license in the release bundle.

Actual Chromium editor creates all four wall blocks by Lab commands and real scale inspector; six Detour points/21.8995m vs direct16m, blocked then visible 4m/2 points on authored endpoint edit, real track/idle observation, undo/reset/reopen, route group exact point count. Play auto-rebuilds diagnostic, native D movement/V/Escape, overlay disposed, original save equal, actual instrumented and uninstrumented exported HTML reopen offline and play; release has no diagnostic test hooks, zero JS/GL/HTTP errors. This is actual 64m authoring/diagnostic parity, not global navigation, autonomous NPC or 256m streaming.
