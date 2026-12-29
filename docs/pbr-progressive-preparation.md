# Bridge destination: bounded offline PBR worker

A real q2 next-link journey (Selva → Aqueronte, then progressive Vendaval preparation) measured 1,353.7 ms of destination preparation in one callback: soil 501.5 ms, trail 460.8 ms, rock 389.1 ms. The three material layers accounted for 99.83% of that particular interval, without shader program creation. Other stalls were not attributed to these materials.

A row-sliced intermediate candidate reduced the largest pure PBR interval to 13.7 ms but increased actual q2 software-rendered arrival-to-readiness from 13.03 s to 63.42 s of simulation (371.92 s wall). That candidate is **not activated**. A fixed number of render frames is not a reasonable schedule for cold PBR generation.

The new candidate uses the existing build-time embedded IIFE/Blob Worker convention of the offline game. Only progressive bridge destination preparation can request a worker. The same pure paint, normal and packed roughness routines produce exactly the same three RGBA maps in either thread. No Three.js or rendering code is included in the worker. The render thread receives transferred byte arrays; the existing surface pool creates and owns the textures and standard material atomically. The initial loading, synchronous API, Studio authored scenes and engines without this host port keep their previous synchronous behavior. The exported offline Divina HTML embeds the worker source; there is no external request or runtime code evaluation.

A factory permits one active worker per View; no background queue. A 20 s timeout, error, malformed ticket or missing Worker disables off-thread preparation for that factory and falls back to the original synchronous generation behavior (not the rejected frame-row schedule). On cancellation the worker is terminated, its URL revoked, pending reservation released, and previous layer leases returned. No incomplete target is activated. The entrance gate opens only after the existing scene handoff checks and mission conditions.

Verification:
- Exact concatenated RGBA hashes match the previous authored q2 Vendaval, q1 Selva, q0 Jardim profiles and optional river-sand deposit. The actual worker thread also matches the q2 hash and transfers 9,437,184 bytes for all nine maps.
- Tests verify shared pending ownership, cancellation, reserve limits, stale cancellation/reentry, malformed/unsupported worker fallback, close and existing target gate/state. No second GPU renderer, pass, collider or map.
- `node --test tests/pbr-worker.test.mjs` executes the same worker entry inside a real Node worker thread; `node tools/pbr-worker-benchmark.mjs` runs the production capped queue with 30/60Hz wall scheduling and a synthetic 2 ms main-thread contention. This is not real game hardware FPS.
- Actual native F9: `BRIDGE_QUALITY=2 node games/divina-comedia/tests/bridge-preparation-profile-browser.mjs` after building the test HTML. Same persisted cleared checkpoint and trusted keyboard input. Report worker count, paint/wall time, actual readiness, render-thread mount tail and errors. Detailed diagnostics also observe actual texture upload count and byte size through Three.js onUpdate without initiating upload. This does not measure GPU command duration; renderer timings and hardware data remain separate.

If Worker support fails, the old synchronous stall may still occur. No claim of universal 3ms or GPU frame-time ceiling is made.

## Native A/B receipt (q2, SwiftShader)

The native worker test was performed on exact private source tree `54839cf0d3452d0238416e3f2eda756c9afffab8` based on the verified #398 main. #399 was subsequently composed byte-for-byte on its 18 disjoint structural-vegetation paths; no overlapping worker/bridge/PBR changes. The same real resumed cleared bridge checkpoint was traversed using trusted keyboard inputs. The destination was not artificially teleported or rendered. HP100, kills3, deaths0, offline network/GL/JS errors0 throughout.

| Measurement | Atomic baseline | Worker candidate |
|---|---:|---:|
| Arrival → preparation, simulation seconds | 13.0333 | 12.9333 |
| Arrival → preparation, software wall ms | Not recorded | 72,070 |
| PBR main-thread total, ms | 1,351.4 | 5.7 |
| Largest individual PBR interval, ms | 501.5 | 2.4 |
| Largest complete mount frame interval, ms | 1,353.7 | 120.3 |
| Complete mount observations | 19 | 22 |

The candidate's complete mount frame p50/p95 was 3.55/40.8 ms. Three worker jobs completed, 1,484.7 ms worker CPU paint elapsed, 1,548.2 ms dispatch-to-response wall, 9,437,184 transferred bytes, 0 failures/cancellations/busy/pending. The largest remaining mount interval was water (117.5ms); no claim this patch resolved it. The global worst software frame was 2,349.9 ms wall / 14.4 ms CPU callback, unrelated to PBR. The target was still detached, so no GPU texture uploads were observed during this route; diagnostics observe real subsequent uploads without forcing them. No physical Intel Arc FPS claim.
