# Local performance report (F9)

Use the ordinary game URL for the compatible basic recorder. Add
`?fps=1` (or `?profile=1`) for detailed diagnostics. F8 resets the FPS HUD
and recorder; F9 downloads a local JSON, including the prior completed rAF
intervals. `?diagnostics=0` explicitly disables the recorder (useful for
controlled overhead comparison; no frame collection and no diagnostic GPU
query). No network, external telemetry, account, URL or asset-content collection.

The schema remains `version:2` for existing readers; `revision:4` adds optional GPU stage receipts while preserving all prior
fields. Earlier `revision:3` adds
fields. A closed frame's rAF interval belongs to the previous callback.
Visibility suspension drops the open interval rather than creating a false
stall after returning to the tab. Basic recording covers actual playing
frames; detailed recording also covers authored presented cinematics,
dialogue and other visible non-playing modes. The unfinished callback is
clearly separate. Existing `frames`, `elapsedMs`, `meanFps`, `missed`,
`dropped`, `stalls`, `totalsMs`, `worst`, `last`, `heapBytes` and
`p95FrameMs` remain available.

## What the numbers mean

- **Wall interval budget:** exact total frames, elapsed wall interval, mean
  FPS/frame interval and fractions above 16.67/33.33/50/100 ms across the
  session. The 60 and 30 FPS targets show signed p50/p95/p99 headroom
  (target interval minus the observed percentile, negative means over
  budget). Percentiles use the explicitly labelled recent rolling window;
  the exact counts use all completed frames. These are not CPU or GPU
  allocation budgets and must not be added together.
- **CPU:** stage times are observed wall time inside the main-thread
  submission/callback, including driver wait. Unattributed time may include
  scheduling, browser composition, GPU/driver wait or other work. A largest
  stage is a clue, not a causal conclusion. The renderer markers distinguish
  matrix/culling, actual HDR target bind/resize and individual pass draws
  (see `docs/render-stall-causal.md`).
- **GPU:** optional asynchronous WebGL elapsed query, at most one outstanding;
  read only when ready and not disjoint. An unsupported/unavailable probe
  is null, not zero. Queries run in parallel with CPU and their sample count
  is not the number of recorded frames. The report includes capability
  status, submitted/completed/pending/disjoint/other counters and recent
  quantiles; late valid receipts attach to their original frame/group.
- **Optional GPU stage timing:** `?fps=1&gpuPasses=1` (or `?profile=1&gpuPasses=1`)
  alternates complete GPU-frame samples with one existing renderer phase at a
  time. The normal detailed mode still samples whole frames only. No nested
  or synchronous queries, extra draws, render targets or quality changes.
  `gpuPasses` (also per configuration group) has `planned`, `submitted`,
  `skipped`, `invalid`, `pending`, `count`, `mean`, p50/p95/p99 and max.
  Conditional phases with no actual draw (e.g. reused/reflection outside the
  frustum, absent hands or HDR) are skipped, never reported as zero. A submitted
  query may be discarded if the selected reflection did not capture. Whole
  and phase results come from different frames; do not sum phase percentiles.
  `lighting` covers the existing shadow/light/volumetry preparation;
  `reflection` all actual mirror captures that frame; `world` and `hands` the
  separate native draws; `hdrAO`, `hdrMeterBloom`, `hdrTemporal`, `hdrFinish`
  the existing AO, meter/highlight/bloom, temporal and final optics/tonemap
  draws respectively. A slow `hdrFinish` can motivate a matched motion-blur A/B
  rather than assuming that a map's moving camera caused the regression.
  Non-opt-in exports have empty `gpuPasses`; missing/invalid samples remain null.
- **Configuration denominators:** `renderGroups` aggregates recorded
  frames by mode, map, camera, quality, actual output/internal dimensions,
  resolution scale, HDR/DoF/motion-blur settings, backend, weather/rain.
  Counts/totals and target fractions are exact, and each group's
  quantiles/headroom have their own sample window. Target resize and program
  cache change counts are supporting facts, not compile duration. Overflow
  is explicitly grouped, never silently mistaken for a keyed configuration.
- **Memory:** Chromium's `performance.memory` is browser-reported JS heap,
  not total process or machine RAM. Detailed F9 can request an asynchronous
  browser-specific aggregate memory measurement at most once per 30 seconds
  (only 750 ms export wait); unsupported, pending or refused stays labelled
  and null. Never export its attribution breakdown.
- **Graphics resource estimates:** sampled renderer-reported geometry,
  texture, program counts, bounded scene input array bytes, known texture
  storage estimates, and nominal owned post-target color/depth bytes.
  These are different inventories, not total GPU VRAM; CPU scene resources
  may not yet have been uploaded. No allocation size is invented for an
  unsupported format or unobserved target. No driver readback, device name,
  shader recompile, or texture upload occurs to take the sample.
- **Long tasks:** optional browser observer retains only relative start and
  duration, without URL or attribution; correlation is not causality.

## Bounded collection

The default retains at most 8192 recent frame durations and 1024 full recent
slow-frame records; all-time counts and totals are exact. At most 64 distinct
configuration groups plus one explicit overflow, with 256 recent duration/GPU
samples per group (only up to eight additional GPU phase series when explicitly
requested); 16 resource snapshots (at most one per 2 seconds, capped
scene traversal) and 256 long-task samples. System/event names and values are
bounded. No report sorting or JSON serialization in the frame loop.
The basic recorder retains existing CPU labels; new detailed resource/GPU/
long-task measurements are opt-in. Off mode makes the hot-path recorder calls
no-ops and discards queued query receipts rather than attributing them to
another session.

## Evidence

`node --test tests/diagnostics.test.mjs tests/diagnostic-resources.test.mjs
tests/post.test.mjs` verifies exact denominators, bounded rings, asynchronous
query availability/disjoint/reset and transparent nominal byte arithmetic.
`node --expose-gc tools/diagnostics-benchmark.mjs` repeats the same **30.000**
synthetic frame calls, 40 marks per frame, in alternating order. Local
medians were disabled 0.64 µs, basic 11.63 µs, detailed 15.12 µs per frame;
retained Node heap roughly 3.2 MB after explicit GC and a ~1.90 MB full
stall-ring export. This is recorder-only CPU cost, not WebGL driver work,
allocation rate, hardware FPS or a speedup claim.

`node tools/build.mjs --test divina-comedia && node
tools/diagnostics-overhead-browser.mjs` launches the same offline game entry
point, performs real V/B toggles, downloads the real F9 JSON and verifies
denominators/resources/GPU/memory. Its separate same-scene ABBA comparison
uses a frozen actual scene and CPU wall submission times without GPU waits.
The initial native software run observed 18 complete frames across HDR 1P
and direct 3P, 6 resource samples taking ~1.88 ms each on average (maximum
one / 2 s), 2 available async GPU results and browser-reported 109 MB JS
heap; UA memory unavailable. An initial cold HDR re-enable cost 4.7 s,
so those native ABBA times were confounded by driver warm-up/scheduling;
the updated fixture explicitly warms before measuring. Do not infer
hardware overhead on other devices from software Chromium timing.

The causal marker harness uses deliberately injected positive controls
and verifies byte-identical actual PNGs; it proves attribution, not
reproduction of the user's severe hitch. Preserve raw user reports
locally; do not commit them.

Final exact F9 snapshot and warmed native proof: 19 real completed frames,
11 HDR 1P and 8 direct 3P, 5 bounded resource samples (~2.14 ms/sample
observed), 2 available non-disjoint elapsed queries, exact F9 budget
denominators, zero GL/network errors. Browser-reported JS heap 103 MB;
UA memory unavailable. Same fixed scene ABBA: 16 CPU submission observations
each, disabled median 4.45 ms (mean 7.22), detailed median 7.0 ms (mean
10.63), ranges 2.4–21.2 / 4.2–44 ms. The variance and asynchronous
driver/software rendering forbid a precise causal native overhead claim.
F9 captures counters before the asynchronous optional memory measurement;
the export-induced work is not included in that snapshot.

## GPU phase probe evidence

`node --test tests/gpu-pass-profiler.test.mjs tests/diagnostics.test.mjs tests/post.test.mjs tests/reflection.test.mjs` verifies query ownership, absent/skipped/disjoint stages, one live query, exact rendering plan and unchanged whole-frame receipts. `node tools/gpu-pass-profiler-browser.mjs` exercises actual WebGL2 asynchronous queries with exact matching RGBA. `node tools/build.mjs --test divina-comedia && node games/divina-comedia/tests/gpu-passes-browser.mjs` opens native offline Vendaval, uses actual F9 and verifies every HDR phase receipt plus whole-frame compatibility. The local SwiftShader proof obtained 12 whole-frame receipts and at least one valid actual receipt for each of eight phases (one reflection capture skipped), with zero GL or JS errors. A same-state frozen render comparison was exact; its chosen frame happened to have a pending query, while the separate small WebGL proof exercised active timer scopes. These are attribution checks, not representative hardware performance measurements or a causal diagnosis of a player's run.

## Optional native draw-category receipts

Use `?fps=1&gpuPasses=1&drawCategories=1` for a diagnostic run, then F9.
The extra flag is independent of the rotating GPU elapsed query. The ordinary
renderer (including F9 without this explicit flag) has no draw hook, scene
scan, extra pass, or category aggregation.

At most one actual `renderWorld` frame every two seconds is sampled. A
temporary native Three `renderBufferDirect` wrapper is restored in
`finally`, including on errors or nested capture. The existing renderer's
own call/triangle/point/line counters determine which submissions actually
draw; empty draw ranges are not counted as successful submissions. The
same world, reflected camera, shadow preparation and actual 1P overlay
camera are used. An absent or skipped reflection can have scope calls but
zero actual draw calls; this does not mean zero GPU milliseconds.

F9 remains schema version 2/revision 4. The opt-in **drawSubmissions** field
and corresponding render-group summary contain only bounded numerical
counts of native primitive/material/alpha/resource categories. Known
native water/sky flags and mapped-plane flags are descriptive resource
classification, not game/entity names. No object/material/asset IDs,
positions, URLs or names are exported. `instanceCopies` counts submitted
multiplicity for known instanced draws; unknown multi-draw multiplicity
is explicitly counted. `uniqueObjects` sums per sampled phase (not unique
across frames); `repeatTuples` is a cue for inspection, not proof of wasted
draws (e.g. transparent double-side passes are intentional). The aggregate
has a maximum of 64 category buckets per phase, including overflow;
one sample stops recording after 4096 direct submissions and is marked
truncated rather than forcing an extra render. Unsupported/partial samples
are labelled; raw samples are not retained in stall records.

These are **submission receipts**, not category GPU timing, VRAM, visible
pixel count or a performance improvement. Pair the existing per-stage
elapsed queries with the draw-category counts and a controlled same-scene
A/B before changing any production quality or rendering strategy.

`node --test tests/render-submissions.test.mjs tests/diagnostics.test.mjs
tests/gpu-pass-profiler.test.mjs tests/reflection.test.mjs tests/post.test.mjs`
checks counters, zero-draw case, scope restoration, reentrancy, privacy,
bounded cadence and unchanged existing rendering plans. After building both
test HTMLs, `node tools/draw-submissions-browser.mjs` checks the two actual
offline native consumers, F9 category receipts and a synchronous
nonblank same-state sampled/unwrapped raster comparison.
