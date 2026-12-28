# Experimental volumetric material laboratory

This is a dedicated optional Divina preview, not a campaign chapter, default migration, or complete game. Build with the existing offline application bundler:

```sh
node tools/build.mjs divina-comedia --voxel-suite
```

Open `dist/voxel-suite.html` directly. The one normal experimental menu now has four entries:
- Sand surface and covered stone passage are two explicit starts in the same editable, persisted 36×36 m terrain. No claim of a walkable sloped entrance linking the two elevations.
- Material friction laboratory creates three homogeneous protected patches and one native rigid comparison. Every entry restarts its deterministic trial; it never loads or writes the editable terrain snapshot or a campaign progress slot.
- Larger streamed terrain is a separate optional 64×48×64m, 48 global chunks/12 resident cap LOD0 preview with its own sparse terrain save and real native KCC residency guard. No NPCs/dynamics or planet-scale claim.
- Desktop uses actual WASD, mouse, click to excavate, E to fill, R to switch tool, Escape to pause. The friction laboratory uses E/click for one impulse. The same touch adapter automatically mounts only for touch/coarse devices in the dedicated preview and changes its buttons on mode selection; existing control session release latches and neutral gate remain authority. Non-preview mobile remains explicit opt-in.

Ordinary production remains the existing campaign; the independent `--voxel-preview`, `--material-playground` and `--voxel-streamed-preview` flags are retained for scoped regression proof only. The preview uses the existing Game, renderer, current terrain-reactive camera, native KCC and rigid API. No second renderer, simulation or campaign save system. Saved editable terrain key is distinct from the first small preview and the original campaign.

## Physical scope

Optical material appearance and mechanical profile are separate. Sand, loam and scree use validated authored work coefficients; the light tool offers 30 kJ per discrete action and the stronger tool 1000 kJ. These are calibration units for this prototype, **not measured human-force or geotechnical values**, nor a player energy-consumption mechanic. A denial changes neither revision, mesh, collision nor spent work. Actual accepted volume determines required work. Existing mixed terrain colliders are kept whole; only literally homogeneous native collider patches receive their independent friction/restitution profile. No claim of mixed-collider per-triangle friction, character locomotion friction, falling debris, planet-scale streaming, or full Studio authoring. The separate bounded streamed mode is not a migration of these small worlds.

Independent native equal-volume test demonstrated 20× stone/sand excavation effort. Actual same light tool in the Divina preview hit different naturally occurring volumes: sand 12.434559 m³ / 22.382207 kJ accepted; stone 7.479854 m³ / 269.274733 kJ denied (spent 0). The stronger tool accepted the same stone edit; native obstruction ray changed from about 5.536 to 7.295 m. Loam fill 35.073613 kJ exceeds the light tool; the stronger tool accepts it. Real fixed-native friction laboratory identical boxes/4 N·s show 1.612374 m (sand), 1.345168 m (loam), 1.205528 m (stone). Repeated impulse inputs cannot create another accepted trial. Restart restores 0 displacement and leaves editable save unchanged.

## Verification

Prior integrated source `923368ede3323ce6eb1cfdb670778524479ec6ef` normal offline HTML SHA-256 `c3aa9e2e85d734c5c9bbdfcc333ded404429fd386edfd9e550fb8907c8378ea8`: native Chromium desktop and emulated mobile both passed normal no-query/no-debug menu, actual sand/loam edits, native friction comparison, switch with release handling, persisted cave and stone denial/acceptance, actual movement, laboratory restart, exact independent save and zero GL/JS/network errors. Fixture uses Chromium's native silent audio sink only and physical-pointer-lock fallback for headless desktop. No production audio/graphics override in this normal suite test. No actual mobile-device performance or audio-quality claim.

Run:
```sh
node --import ./tools/test-physics.mjs --test games/divina-comedia/tests/voxel-suite.test.mjs games/divina-comedia/tests/voxel-material-preview.test.mjs games/divina-comedia/tests/material-playground.test.mjs
node tools/build.mjs divina-comedia --voxel-suite
node tools/voxel-suite-browser.mjs
```
Set `CHROME_BIN` to the installed Chromium executable if required; `VOXEL_PROOF` chooses receipt output. `VOXEL_SUITE_CASES` can select desktop/mobile for diagnosis. Earlier standalone hardness normal browser transport stalled locally; that file was not treated as validated. The integrated normal test passed independently. The retarget on main cb2b5773 preserves camera stabilization. Normal integrated HTML from exact product source 14aad50bd55aa8982a2bf6adda2ae875262c0c70, SHA-256 84813a1e64fda0b8ba933e83fb2976e333820026653a9d960d14fdf15cf27a74, passed both native desktop and emulated mobile normal suite routes again with the exact same displayed friction endpoints, surface revision 2, cave revision 3, restart zero and strict zero GL/JS/network errors. The 36 focused CPU tests passed, including camera terrain stability, controls, voxel geometry/editing, native terrain contacts and the integrated Game lifecycle. Cave is still an artistic pilot: triangulation/banding and visible narrow blue sliver near tunnel floor have not been visually polished or diagnosed. Do not infer a finished scene or production migration.

## Fourth preview union (private)

CPU proof on the product union: 36/36 focused tests covering original three entries (sand, cave, native friction), fourth streamed entry, actual held-input release/remount gate, independent save namespaces and real streamed Game roundtrip. Actual KCC: x −23→+23.05→−22.06, 985 native steps, 3 denied without native step or Game clock advance, isolated jump +1.08778m/43 air frames, peak12/48, 46 loads and 34 retirements, real native edit revision1 saved/reopened. The normal suite test retains the original three native workflows and adds fourth entry and return to original surface; separate full-route browser harness can target the same suite HTML. Native verification of this new union remains pending.

Native ordinary four-mode union verification completed on exact product 8b8bfc61216d2f36b11c02acfc607b47e9797872/tree61aad563dc847af5aed69e0a4d386dd283d86d50. Single offline HTML 51,549,394 bytes SHA256 93d11c46517dae876fe3d75d6e3618f7cc9c119c1e0b295ff2ae7da0749ac9a3. Desktop and native Chromium mobile touch-emulation: normal no-query menu, all original surface/cave/friction checks including old snapshot persistence, held controls/release and friction restart, fourth real entry with support and 12/48 residency, return to previous surface, production lab absent, campaign keys empty, zero GL/JS/network. Independent long-route ordinary test on the same suite HTML: trusted aim and stronger-tool edit revision1, actual jump air/ground observer with altitude change, full forward/reverse native traversal, retire/reload and exact saved snapshot restored in new Game/page. Desktop x −23→22.3669→−21.5583, 43 loads/31 retires; mobile x −23→23.0960→−22.3166, 42 loads/30 retires; 12 resident. Both strict passes. Transport-only test harness uses shared-memory profile rather than exhausted temporary disk; native silent WebAudio sink and actual pointer-lock fallback retained. Not a physical phone/GPU FPS measurement. Preview art remains intentionally simple, excavation can expose triangulation/texture banding, and a toast can briefly overlap the optional residency panel. No visual-polish or planetary-scale claim.
