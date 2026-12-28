# Studio: WebGL canvas lifecycle and backing-store allocation

## What was observed (and what was not)

Windows hosted Chrome 159.0.8154.59 with SwiftShader intermittently reported
`glBlitFramebuffer: Blit feedback loop: the read and draw framebuffers are the same`.
The existing strict tracer in the production Studio routes captured no JS
`blitFramebuffer` call and read/draw both default at the error checkpoint.
For example:

- PR #277 job 161376012251: after hand editor and `change lab-file`.
- PR #280 job 161436145597: `change fx-seek`, after multiple editors.
- PR #285 job 161436584313: `click lab-save`, **only one** acquired WebGL
  context (`lab-canvas`) in the page at that point.

This rules out transient hand-context retirement as a necessary condition for
all observed failures. It does not prove causality inside ANGLE/Chromium.
The application does not issue a JS blit in these traces. The local browser
is Chromium 141, not the affected Windows/Chrome 159 pair; the historical
error itself was **not reproduced locally**. The following are independently
verified unnecessary backing-store reallocations and lifecycle hazards, not a
claim to have repaired a browser driver. Existing GL console/error assertions
remain strict.

## Narrow corrections

- Studio scene resize compares the renderer's logical extent, effective pixel
  ratio, and native backing dimensions before changing the buffer. A real
  dimension/DPR change still uses the same Three.js operation and same ratio.
- Portrait rendering no longer compares CSS dimensions directly with physical
  pixels. At non-unit DPR that comparison was always unequal, causing repeated
  `setSize` calls and attribute assignments on each redraw. The same native
  Three.js drawing-buffer sizing is now idempotent; projection changes when
  the extent/aspect changes. No output size, AA, quality or styling reduction.
- Hand stage owns a transient canvas. Detach it from the DOM before resource
  disposal and intentional context loss; a closed guard prevents reentrant
  or repeated render/dispose calls. Scene, face and body owners retain their
  existing context lifetimes, transport cancellation and native render path.

No new renderer, frame, timer, wait, GL-error suppression, forced readback,
blank frame, alternate scene, or change to physics, game, UI or AA settings.
No production tracing; the test installs bounded per-context native API
observations before offline navigation and retains the existing strict tracer.

## Native controlled A/B

Main `3f4d8a30` baseline vs candidate; actual production Studio HTML built
with real embedded game bundles. Chromium 141.0.7390.37, ANGLE SwiftShader,
1120×760 viewport, deviceScaleFactor 1.25. Same real insertion, save,
scene→face→hands (playing)→body→VFX→scene, reopen saved document and save again.
The portrait's CSS extent was 634×339, its physical backing 792×423 in both
variants. One initial keyboard pair establishes final layout; four more pairs
are actual keyboard slider changes and return to exactly the same angle.

| Native observation | Baseline | Candidate |
|---|---:|---:|
| Face backing attribute assignments during 8 stable-size redraws | 16 | 0 |
| Face repeated identical assignments in that interval | 16 | 0 |
| Same-size world canvas assignments on hands→scene | 4 | 0 |
| Hand canvas attached when explicit context loss requested | yes | no |
| World GL context identity | 1 | 1 |
| Draws after hand loss | 0 | 0 |
| Additional draws on inactive body/face/world in checked intervals | 0 | 0 |
| GL/page/network errors | 0 | 0 |

Four actual canvas screenshots were independently byte-identical across
variants (scene, face, hands, body), as were saved/reopened world state,
AA attributes and body preserveDrawingBuffer. The baseline's initial layout
can legitimately change height when the timeline appears; the steady-state
measurement does not count that genuine resizing as a no-op.

`npm run build` passed for baseline, then `node tools/build-studio.mjs` rebuilt
the candidate from the same game payloads (all product changes are Studio or
hand preview). Focused existing authoring/editor/model/camera tests plus the
new size unit tests: **27/27**. The local helper also tests actual logical
extent, effective DPR and external backing-size changes, including equal
physical extents with different logical extent/DPR.

Reproduce against a production build with `CHROME_BIN` set to its browser:

```sh
node studio/workspace/gl-lifecycle-browser.mjs
```

The optional `STUDIO_GL_EXPECT_LEGACY=1` diagnostic asserts the old behavior
against an unmodified baseline bundle. It is never set in CI. The Windows
workflow runs the candidate focused proof in addition to every existing
strict browser route; no previous checks or timeouts are reduced. A green
candidate on that runner corroborates the mitigation but does not alone prove
an intermittent platform-specific issue can never recur.
