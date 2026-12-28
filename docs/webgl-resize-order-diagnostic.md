# WebGL default-surface resize order: bounded causal control

Diagnostic only. Never merge this experimental branch as product or replace
any required native gate. PR #296 already reproduced the same Chrome 159
Windows default framebuffer native feedback warning in raw WebGL2, without
Three.js, any JavaScript framebuffer creation, blit or readback. Subsequent
WARP and newer same-major official Chrome comparisons did not establish an
equivalent reliable native test environment. No environment changes are
proposed.

A new independently testable variable is resize ownership. In the original
raw probe a width-only CSS splitter change results in assignments to both
canvas.width and canvas.height, although height is unchanged. Chromium's
DrawingBuffer internally resolves native MSAA before compositor presentation
(the source makes an explicit native blit, invisible to JS wrappers). See
https://chromium.googlesource.com/chromium/src/+/6cc1f3374451bd7fe40198ce27053ad16e2e8297/third_party/blink/renderer/platform/graphics/gpu/drawing_buffer.cc#1371 .
That is an explanatory hypothesis, not proof of the exact invalid framebuffer
identity. Recent production native traces have shown the warning at JSON save
and publish as well, including with just one context and both JS-visible FBO
bindings default. It is not proven that a resize is necessary.

Run these four controls in the same installed Windows Chrome and explicit
ANGLE SwiftShader configuration. Each uses the identical initial allocation,
native RGBA/opaque alpha variants, discard backbuffer, actual antialias
samples, shader, triangle, viewport, minimum native frame counts per stage,
actual hide/show and save, and with/without actual compositor screenshot:

- stable: resize click leaves CSS/backing dimensions unchanged;
- redundant: width-only CSS resize and restore, writes both attributes;
- axis: same actual CSS/backing resize, writes only changed width;
- frame: same measured width-only backing write, deferred from ResizeObserver
  to the start of the existing next requestAnimationFrame draw, no extra
  sleeps, render suppression or extra synchronization.

The same CSS hide/show and active-draw behavior is present in every arm.
Native frames continue ordinarily while visible; observed totals are not
forced equal because browser automation and composition may consume extra
frames. Compare counts and phase exposures, not an unnormalized error rate.
The test asserts local backing and actual drawing buffer dimensions, exact
write-count delta 0/4/2/2 (after common initial allocation), unchanged restored
size, zero JS blits, no lost context, requested alpha/preserve and native AA
sample count, default read/draw binding and actual JSON save. Capture groups
require exact identical opaque RGB image hashes before/after and across
all arms. Every case persists phase timestamps/counts and CDP/console native
messages; any error, failed assertion or differing image fails the whole
run. No getError draining or retries. Current product workflow untouched.

Local Chrome 141.0.7390.37 Linux SwiftShader completed 16/16 cases, 96
checkpoints, 871 actual frames (46–62 per case), AA4 throughout, strict
write counts and zero native/JS errors. All 16 PNGs (793×424) exact same
SHA-256 e72fd6f9dacb3d302131421971add5ee77e706ac5d422b0def8ee300108251de.
This only validates the experiment and visual/output equivalence on local
Chrome; the known Windows error did not reproduce locally. One controlled
Windows run can discriminate whether this variable merits investigation.
If stable also fails, mutations are not needed. If the redundant baseline
fails while axis/frame controls pass, this is a directional clue, not proof
of a stable fix. If baseline passes, no mitigation can be inferred. No
production changes are authorized by the local proof or a single Windows
sample.
