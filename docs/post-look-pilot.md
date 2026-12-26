# Piloto de composição visual · Selva Escura

This is an opt-in art-direction pilot, not a change to the default HDR toggle or a claim of higher FPS.

Current pipeline: linear RGBA16F world/depth, low-resolution depth-based obscurance, one-pixel adaptive exposure, soft-threshold three-level bloom, jittered temporal reconstruction, final filmic curve and display color-space encoding. The default finish already grades shadows cool and highlights warm. Its main constraints are broad far bloom, saturation in dark vegetation, and a fixed vignette. Geometry, shadows, texture LOD, particles, water, camera and HUD are not changed here.

Enter the built Divina Comédia HTML with `?look=selva-cinematic` and enable HDR normally (B if disabled). Without this query the neutral finish remains selected. The game owns its profile in `src/post-look.js`; engine data validation bounds the nine finite controls. Failure to support HDR still takes the existing direct path.

Three visual adjustments, all in the existing finish pass:

- A multiplicative low-light lift and controlled shadow saturation distinguish black from textured vegetation; no uniform grey haze or lifting exact black.
- Slightly stronger near bloom, less far bloom and a gentler vignette keep the warm magic/torches localized while preserving screen-edge information.
- A subtle cool, luminance-preserving depth grade uses existing temporal-history depth, protects bright emissives and doesn't introduce a second fog pass. First-person overlay pixels (negative history depth) retain the exact old finish; HUD remains HTML outside the grade.

No new render targets, history, render passes or quality-tier changes. There is extra per-pixel arithmetic, so pass count is not a benchmark or a promise of equal GPU time. Measure real hardware before claiming frame-time impact.

Reproduce real-scene proof on a supported Chromium machine: `npm ci`, set `TRAVESSIA_POST_LOOK_PROOF=1` and `CHROME_BIN` if required, run `npm run e2e:divina`. The existing browser campaign captures Selva and the already-tested storm. A synchronous GPU redraw of the current finish pass compares neutral, candidate, neutral again using literally the same HDR history, near/far bloom, exposure, dimensions and resolved scene. The test demands exact neutral round-trip and hand pixels, world differences, nonempty frame and no WebGL error. Captures are canvas-only; DOM HUD stability is checked, not composited into the PNG. `dist/post-look/` contains PNG pairs and quantitative metadata. The software-rendered CI verifies quality and shader compatibility, not real hardware FPS.
