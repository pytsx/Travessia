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
