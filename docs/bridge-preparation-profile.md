# Diagnostic: attribute progressive bridge destination mount

This is measurement only, not a frame-time improvement. Previous daylight
cache work isolated first-use reflection compile variants; whole-scene
`compileAsync` created 24 programs and zero geometries without materially
reducing the cold reflection draw (see `daylight-streaming-cache.md`). Do not
repeat that optimization to explain a later `ponte: montar destino` sample
with no new reported programs. CPU wall time can include allocation, GC, and
driver waits; absence of program cache growth alone is not proof of cause.

The normal initial `attachCampaignLink()` drains the first destination during
loading. During play, arrival runs the **following** `next-link` lifecycle
iterator (`main.js` connection-arrival); `Render.draw()` calls bridge `work`,
whose queue uses a 3ms cooperative limit. A synchronous generator `.next()`
can take much longer than that budget. The old stage timing measured the
whole `makeLevelSteps.next()` and remains intact. This optional diagnostic
measures its exclusive child intervals, including each actual synchronous
terrain PBR `cache.acquire` (soil, trail, rock, optional deposit). It does not
warm a renderer, alter assets/material recipes, add/remove yields, re-time sim,
change pool ownership or make new GPU/CPU queries. Marked acquisition time
includes a cold build or actual cache lookup and is not GPU upload time.

Enable the existing detailed F9 mode with `?profile=1` (or `?fps=1`). Default
F9, initial loading, and non-progressive retry paths are unchanged. For the
progressive stage only, a frame receives `events.ponteMontagemFilhosMs` (flat,
24 bounded labels), `ponteMontagemTotalMs`, `ponteMontagemSlices`, context
`link/chapter/qN`, and the largest individual marked interval and slice
(`ponteMontagemMaiorFilho`, `ponteMontagemMaiorFilhoMs`,
`ponteMontagemMaiorFatiaMs`). Child values partition the exact measured
intervals, including `unattributed` remainder; do not add child totals again to
`systemsMs['ponte: montar destino']`. Multiple `.next()` calls in one frame
are aggregated. Time between resumed steps is never charged to this probe.
A frame with no active detailed receipt has no child data, not zero cost.

## Actual measurement

Build the current immutable candidate `node tools/build.mjs --test divina-comedia`.
Run the standalone native journey `BRIDGE_QUALITY=2 SNAP_DIR=dist/bridge-profile-r1 node games/divina-comedia/tests/bridge-preparation-profile-browser.mjs`.
Repeat serially with matched seeds/quality/backend/size and separate `SNAP_DIR`
(at least three fresh browser runs), no concurrent browser renderer or video.
The default fixture resumes a valid cleared Selva bridge checkpoint, then
walks via real keyboard controls to Aqueronte and allows actual next-link mount
of Vendaval. Test lab is read-only for route steering; no manual tick, renderer,
position or simulation mutation. It does not claim to replay prior combat.
`BRIDGE_CASE=0..5` selects another link with a following destination. Raw F9 and
route/receipt JSON retained separately; CPU tests do not prove native run.

On the normal production build with `?profile=1`, the player may instead play
through any completed bridge, remain in the chapter after arrival while the
following link prepares, and press F9. Entry-only tests and idle initial load
are not equivalent. Compare actual detailed F9 child shares and coarse parent
scope, no absolute-ms CI gate. Identify reproducible dominant child before
proposing an optimization; e.g., if actual per-layer acquire is confirmed,
profile the existing CPU paint producer, not another shader compile pass.
No hardware FPS claim from SwiftShader.

## Measured native N+2, composed after #398

One local Chromium/ANGLE SwiftShader run (1024×640, q2, normal campaign,
seed 234890/234891/234892). The real keyboard journey resumed the valid cleared
checkpoint, proceeded from route s74.26 to s156.33, rebased and arrived at
Aqueronte in play, 100 HP, no additional kills/deaths, no JS/GL/network
errors. The next actual Aqueronte→Vendaval link became staged while the
player remained in that chapter. Native F9 exported **19 distinct delayed
frames with validated progressive child receipts**; no forced draw or clock.

| Actual frame 135 | CPU wall submission time |
|---|---:|
| rAF interval | 1,383.4 ms |
| callback | 1,377.8 ms |
| coarse `ponte: montar destino` | 1,353.7 ms |
| child sum (no overlap) | 1,353.7 ms |
| PBR soil acquisition | 501.5 ms |
| PBR trail acquisition | 460.8 ms |
| PBR rock acquisition | 389.1 ms |
| remaining child work | 2.3 ms |
| new shader programs recorded | 0 |

The three real synchronous acquisitions consumed **1,351.4 ms**, or 99.83% of
the measured destination mount in this frame. The other marked child peaks
were sky 78.6 ms, water 67.6 ms, and sectors 33.5 ms. This confirms the PBR
acquisitions dominate this particular native gameplay mount; it is not merely
an isolated factory microbenchmark. The global worst software presentation
interval was frame208, 2,366.7 ms with only 20.0ms callback and no new recorded
programs, largely unattributed: not all stalls are caused by this producer.
One native run is not a hardware performance claim or temporal repeatability
proof. Follow-up optimization should target the confirmed existing synchronous
CPU producer and retain output/leases/cancel semantics; no optimization is
included here. The packed PBR, terrain horizon and water V2 from #398/#397
remain intact. Actual raw F9 and route JSON are separate evidence.
