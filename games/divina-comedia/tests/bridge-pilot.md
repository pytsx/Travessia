# Continuous scene transition — technical P0 (not campaign)

The opt-in **test build only** route is a synthetic Selva apron → curved
bridge → Aqueronte apron. It uses the existing Game, actor, camera, enemies,
lighting, native character controller and combat. It does not replace campaign
portals, modify campaign profiles, or claim the art/final regional terrain is
approved. The ordinary production build does not expose this route.

```sh
npm ci
node tools/build.mjs --test divina-comedia
CHROME_BIN=/absolute/path/to/chrome SNAP_DIR=/absolute/output/directory \
  node games/divina-comedia/tests/bridge-pilot-browser.mjs
npm test
```

The browser opens the test HTML and clicks **Prévia · ponte contínua**. It
advances the real Game at 60 Hz with game input, never externally sets actor
position or enemy HP, renders between input batches, and checks no loading,
actor/camera/scene identity, bounded per-tick displacement, actual encounter
completion, and source/bridge release. The separate engine test exercises
shared curved triangulated seams with real Rapier collision and asynchronous
prefetch/release. The P0 test uses software rendering at low quality and is
not a performance benchmark.

Initial native Chromium proof at base 21dcccd plus this pilot: approximately
130 m route, 716 fixed ticks in the final drive segment, two enemies defeated,
92.9 health, maximum actor displacement 0.129 m/tick, camera displacement
0.785 m between renders. Source chunk released at 38 m, arrival chunk activated
at 79 m, bridge chunk released at 126 m. All within one active scene, no
loading display. The P0 checkpoint uses an isolated browser-session key;
normal campaign progress is deliberately not written. Reload/death and reverse
visibility behavior have not been browser-proofed.

Remaining integration: actual terrain edges and environmental assets from
Selva/Aqueronte (not these synthetic apron meshes), a monumental architecturally
coherent curved bridge, persistent low-detail horizon proxies and visibility-aware
retention, complete campaign checkpoint/progression/encounter identity and
save/load integration, forward/reverse crossing and seam visibility from 1p/3p.
The scene coordinator has no bridge semantics; games supply zones/prepare/
activate/release, so corridor or tunnel layouts can use it too.
