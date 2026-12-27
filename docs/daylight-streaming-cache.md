# Reuse daylight shader variants across streamed scenes

## Scope and causal method

The regional bridge already stages destination CPU geometry, collision and actors, switches
scene/origin deep in the mist, and releases old geometry incrementally. Do not warm a second
complete reflective renderer: this previously caused a memory failure. No region boundaries,
shadow logic, fog, draw content, quality, simulation or input are changed here.

The old daylight shader cache key appended a unique **rig identity**. The hook is installed
during actual depth preparation immediately before the reflection pass. Identical GLSL could
therefore be compiled again for each regional scene, even though the scene variation was only
uniform data. The identity also prevented a stale reference when the same material crossed
scenes. Removing it alone would be incorrect.

The candidate keys by original material key plus all daylight GLSL choices (high quality,
beam, interpolation, water, sky, transition mist). Three still owns shader/pipeline
parameters for material, scene lights, fog, render target, etc. Per-material uniform holders
retain the same identity throughout visits; their data source follows the active rig.
The old rig's release does not restore a newer owner, and release clears the old data source.
Independent materials have independent holders. The GLSL bodies are unchanged.

## Actual controlled Chromium evidence

Local Chromium 141 SwiftShader, real Divina test bundle, independent synthetic fixture:
seed 234890/234891, HDR q1, fixed 1024×640 and scale 1. Actual mission exit, native
bridge battle and regional rebase, first draw and repeated captures at the same authority
pose/time. This is **sparse controlled frame submission time on a software renderer**;
not a physical GPU benchmark or continuous FPS claim.

| Actual local sample | Old scene identity | Stable variant |
|---|---:|---:|
| First seam presentation CPU | 1817.3 ms | 396.1 ms |
| First reflected scene submission | 1600.7 ms | 283.1 ms |
| New reflected shader programs | 12 | 3 |
| Newly uploaded reflected geometries | 9 | 9 |
| Reflected triangles | 136353 | 136353 |
| First HDR main-world submission | 184.6 ms | 93.3 ms |
| Program cache after first seam frame | 109 | 100 |
| Stabilized native frame PNG SHA-256 | `e8dbb136ffae4aa4209ddafed47f5554c382b0a2656b01b23ede5f4aa0a3a69d` | identical |

Both runs preserved actual player/guide/scene progression, native collision, camera object
identity and rebase continuity; same pose, time, camera, rain, live NPCs and draw geometry;
both arrived in chapter 1, all sampled GL errors zero. The reduced first-use draw retained
the same scene geometry and native image. A separate cold/warm control showed warmed actual
reflections cost around 1–2ms submission, and disposing/recreating only the mirror target
did not restore the large hitch. A separate whole-scene `compileAsync` before the seam
created 24 extra programs and zero geometries but did **not** materially decrease the first
reflection draw; it is not included in this change.

A second cold pair reproduced the seam result: CPU 1490.4 → 322.3 ms,
reflected draw 1335.0 → 211.5 ms, again 12 → 3 new reflected programs.
The 48 paced warm submissions (real rAF, frozen authoritative time) had median
6.6 → 6.5 ms; p95 10.9 → 16.0 ms and p99 19.0 → 20.5 ms. The software
compositor wall p95 was about 433 ms in both. These small samples do not
prove steady-state improvement or equivalence; they also do not measure physical GPU time.

With an additional immediate first-frame readback, the second pair did not produce
byte-identical PNGs (mean absolute RGB difference 0.125 on a 0–255 scale,
0.092% of pixels differed by more than 10). The visual clock was not controlled:
presentation age and the HDR meter's wall-time adaptation are separate from
the authoritative simulation clock. A third isolated visual-control pair fixed
presentation age/history and the meter timestamp while measuring CPU with the
original native clock. It again reproduced the first seam contrast (1501.6 → 385.2
ms; reflection 1369.3 → 286.2ms). The first-frame difference fell to 0.00230
mean, 21 of 655360 pixels >10; stabilized difference 0.00257 mean, 35 pixels >10.
The remaining sparse streak differences are not explained or claimed to be exact
whole-game parity; no new visual effect is implied.

A separate **actual WebGL2 two-scene material oracle** is now in the existing
`tools/daylight-browser.mjs` fixture. Independent warm/cool rigs with water
reflection produce visibly different output (mean RGB/RGBA channel differences
28.95 scene, 32.36 reflection). The *same* material used across A→B→A→B, then
after disposing A while B remains live, matched all five respective independent
material oracles exactly: **zero channel differences** in scene, real reflection
and volumetric buffer, with six programs resident throughout and GL error zero.
Existing three-quality native PCF and static-depth checks also passed. This
directly verifies the shader/uniform ownership mechanism, independently of
game-weather/temporal variation.

The confirmed cause is **redundant scene-identity shader variants** as a substantial part
of this controlled first-use hitch. Other new target material variants and uploads remain;
the candidate still has a cold seam cost, and sparse unrelated route spikes were not all
eliminated. Do not attribute all stutters to this mechanism. Physical GPU/driver costs
depend on hardware. No private performance telemetry was used as test fixture or published.

## Reproduce

Build the exact baseline and candidate with `node tools/build.mjs --test divina-comedia`;
keep the two generated `test-index.html` files in the same worktree as the test runner.
Run each separately (same Chromium binary/flags; no concurrent renderer):

```sh
BRIDGE_HTML=dist/base-test-index.html BRIDGE_IMAGE=dist/base-seam.png   node games/divina-comedia/tests/bridge-cache-causal-browser.mjs
BRIDGE_HTML=dist/test-index.html BRIDGE_IMAGE=dist/candidate-seam.png   node games/divina-comedia/tests/bridge-cache-causal-browser.mjs
```

Optional `BRIDGE_WARM=48` adds up to 120 real rAF warm samples;
`BRIDGE_FIRST_IMAGE=...` captures the first native seam frame after its measured
submission. `BRIDGE_FIXED_VISUAL=1` is a separate visual-control mode, not a
production timing benchmark. Run `node tools/daylight-browser.mjs` for the direct
material oracle and existing PCF checks. Set `CHROME_BIN` to an available Chromium
executable when needed. Compare the
`BRIDGE_SAMPLES` rows and images; do not gate CI on absolute milliseconds. The sampler
temporarily records native renderer calls from a diagnostic test, then releases the
observation-only isolated browser. The product does not perform these extra draws,
target recreation or synchronous image readback.
