# Native default-framebuffer isolation probe

Diagnostic only. No product, renderer, browser selection, render options or
existing CI assertion changes. The reproduction starts with raw WebGL2 (no
Three.js imports), a single native context per page, a single triangle on
an opaque clear color, and the application's current Windows Chrome launch
flags. It deliberately does not create an FBO, invoke JS `blitFramebuffer`,
call `readPixels`, drain `getError`, disable antialiasing, or pin Chrome.

The official Studio traces show intermittent `GL_INVALID_OPERATION` blit
feedback without a JS blit receipt and with both exposed read/draw bindings
at default. In PR #285 job 161436584313 the error occurred with only one
`lab-canvas` context, immediately after resize/save/rejected-asset authoring,
before any screenshot in that route; multiple contexts and screenshot readback
are therefore not necessary conditions based on this evidence. In PR #295
job 161450725801 the focused lifecycle gate reached its final strict error
assertion and failed on the same native error. Lifecycle improvements remove
proven redundant allocation but do not eliminate the Windows failure.

Three.js's WebGLRenderer constructor currently requests native `alpha:true`
even when its public background option is false. The native baseline is thus
`antialias:true, alpha:true, premultipliedAlpha:true`, discard backbuffer
(or preserve in the body preview). The raw test varies alpha and preserve,
then compares both sets with and without actual compositor screenshots;
all cases keep AA active and assert a nonzero native sample count. Alpha and
preserve variants are diagnostic counterfactuals, never proposed options for
an actual application without evidence. Each case performs actual CSS resize,
hide/show and JSON save through browser UI using browser-native backing size.

The source of Chromium's DrawingBuffer explicit MSAA resolve invokes a native
read/draw blit, invisible to a JS blit wrapper:
https://chromium.googlesource.com/chromium/src/+/6cc1f3374451bd7fe40198ce27053ad16e2e8297/third_party/blink/renderer/platform/graphics/gpu/drawing_buffer.cc#1371
This makes a browser-internal resolve hypothesis plausible, not established.

Run with Chromium via `CHROME_BIN`:

```sh
node tools/webgl-default-surface-browser.mjs
```

Results include browser version, flags, OS, actual context attributes,
physical/CSS extent, sample count, per-phase native draw and resize counts,
no-JS-blit/default-binding assertions, CDP Log and console errors, and PNG
hashes. Every page is completed once if possible; all case traces are written
to `dist/webgl-default-surface-diagnostic/report.json`, including failures,
and **any** native GL or JS error, failed assertion, or unequal opaque RGB
capture hash fails the process. The test does not clear error state or retry
failed cases. A failure in raw WebGL is strong evidence that an application
renderer is not necessary to reproduce that failure. Passing a short raw
matrix is not evidence that the browser issue is solved. No product change
should follow without causal discrimination in the affected Windows runner.

Local execution completed: Chromium 141.0.7390.37, Linux, ANGLE SwiftShader,
8/8 cases, 48 phase checkpoints, 458 observed final native frames across
cases, all sampled default framebuffers reported four samples, zero console
or CDP errors, zero JS blits and all eight actual compositor PNGs had the same
SHA-256 `e72fd6f9dacb3d302131421971add5ee77e706ac5d422b0def8ee300108251de`.
That browser is not the affected hosted Windows Chrome 159, so no cause was
isolated by the local pass and no change to production is justified.

## Backend isolation (diagnostic follow-up; not a gate replacement)

The Chrome 159 Windows runner reproduced the native feedback warning in raw
WebGL with no JavaScript blit or application code. Keep all existing Windows
production tests and their native error assertions intact. This follow-up runs
three independent Chrome processes on the same hosted Windows runner, using
the installed Chrome executable without an upgrade, downgrade or version pin:

- control: existing explicit ANGLE SwiftShader arguments;
- counterfactual: ANGLE D3D11 WARP software rasterization;
- ordinary browser selection: no forced GL backend.

Each arm executes the same eight-case matrix, same antialiasing and sample
assertions, same real UI actions, and same intra-arm opaque RGB image equality.
CDP SystemInfo reports actual graphics implementation; each sampled WebGL
context records its unmasked renderer. The counterfactual must actually report
Microsoft Basic Render/WARP; a failed creation, unavailable AA, backend fallback
or any GL/JS error is not a pass. Ordinary selection is independent only if its
actual backend differs. Each arm completes without retries and the overall
diagnostic job fails if ANY arm fails; artifacts retain all completed traces.
Cross-backend PNGs are retained for offline pixel comparison (different edge
coverage may be valid; do not infer parity solely from passing semantic tests).

Chromium sources document D3D11 WARP as a supported software renderer and a
fix to honor its explicit flag independently of fallback policy:
https://chromium.googlesource.com/chromium/src.git/+/cb1b55a689b912032d11b6c4b20fa29c6db38b2d
The current backend selection source distinguishes SwiftShader and WARP:
https://chromium.googlesource.com/chromium/src/+/refs/heads/main/ui/gl/gl_implementation.cc
No specific upstream bugfix for this observed feedback warning has been
verified. A raw pass is insufficient: next test the unmodified full production
Studio routes, AA, offline behavior and visual parity on the exact candidate
using the genuinely independent backend. No existing gate or product is
modified by this diagnostic follow-up.

The first official backend matrix (run 52217712203; Windows installed Chrome
159.0.8154.59; ANGLE 2.1.29420, hash 2ec7b6db14f2) completed 24 cases.
SwiftShader: eight passed, 596 observed frames, AA4, all eight PNG hashes
identical. Explicit WARP: eight passed, 485 frames, AA4, all eight PNG hashes
identical; actual Microsoft Basic Render Driver confirmed. The ordinary
selection was also WARP in all actual contexts (even though initial CDP
featureStatus was unavailable_software); its alpha true/false captures were
not byte-identical, so the existing strict matrix correctly failed overall.
No GL or JS error occurred in this short run, including the historical
SwiftShader control. Thus this sample does not prove WARP statistically more
stable. Raw captured opaque triangle: 793×424 pixels, SwiftShader versus
explicit WARP mean absolute RGB error 0.011/255, 0.0402% of pixels differ
by more than 10 levels in any channel, 0.00744% more than 30; center and
background match exactly. Differences at subpixel edges are expected.

The next test independently checks the exact cumulative product candidate
53f287f47560def5fd30a1754a2e19704a80c464 on the two supported explicit
software backends, with six existing production Studio scripts and their
assertions unchanged. An isolated Node preload requests only the alternative
ANGLE backend and records actual CDP backend at open and close; production
source is not modified. Both diagnostic jobs run the same tests in full,
retain all failures, and keep screenshots for visual comparison. This is
not a required-gate replacement and still cannot establish statistical
stability from one full pass.

Second official run 52218303593 confirmed raw SwiftShader intermittent native
feedback even on alpha:true, while explicit WARP again passed all eight
cases. Full SwiftShader exact candidate passed five of six native routes;
editor-tabs reached live game and failed the 30-second screenshot deadline
with no GL/JS errors or network requests. WARP lifecycle passed, including
AA and exact dock sizing, but its authoring route consumed the remaining
25-minute job budget and was cancelled, not fail-fast. Its first world-to-hands
phase alone took 11 minutes. No full-route equivalence or superior stability
has been established. Four lifecycle PNGs with equal capture dimensions show
WARP versus SwiftShader RGB mean absolute error (0–255): scene 0.816, face
0.104, hands 0.136, body 0.257. Scene captures used different valid adaptive
internal resolutions; this is visual evidence, not same-resolution parity.

The next diagnostic separates each WARP route into an independent job,
fail-fast false, preserving original test deadlines and the same 25-minute
job budget. This avoids one stalled route preventing execution of the other
original scripts; it is not a change to production CI. In parallel compare
the newer official same-major Chrome for Testing 159.0.8154.112 (verified
against the published Google Chrome for Testing manifest; exact product
version verified; archive SHA-256 recorded) using the unchanged SwiftShader
raw/lifecycle/editor-tabs probes. This is only a counterfactual, not a
version pin for product CI. Neither the previous failure nor screenshot
assertion is hidden, skipped or relaxed; if the newer build is unavailable
or fails, the diagnostic fails. No product gates are changed.
