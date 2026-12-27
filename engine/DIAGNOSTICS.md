# Local performance report (F9)

Use the ordinary game URL for the compatible basic recorder. Add
`?fps=1` (or `?profile=1`) for detailed diagnostics. F8 resets the FPS HUD
and recorder; F9 downloads a local JSON, including the prior completed rAF
intervals. `?diagnostics=0` explicitly disables the recorder (useful for
controlled overhead comparison; no frame collection and no diagnostic GPU
query). No network, external telemetry, account, URL or asset-content collection.

The schema remains `version:2` for existing readers; `revision:3` adds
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
samples per group; 16 resource snapshots (at most one per 2 seconds, capped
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
