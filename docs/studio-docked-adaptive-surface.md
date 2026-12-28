# Docked Studio adaptive viewport ownership

The official #299 studio-authoring job 161465744622 failed a strict native
lifecycle check with world backing extent `[1050,712]` instead of `[792,498]`
(Chrome 159, viewport 1120×760, DPR 1.25). This was not the intermittent native
GL blit warning: the assertion failed before a body context was created.

There are two size owners in the previous implementation. Studio observes
its actual CSS canvas and sizes it with its existing 1.5 DPR cap/1.7M pixel
budget, but when `Display.presentScene` changes the adaptive scale it calls
`Display.resize`, which used the **entire window**. At scale .75 this gives
`floor(1120×1.25×.75)=1050` and `floor(760×1.25×.75)=712` exactly. Exercising
the existing `resolution()` with 40 ms frame intervals and the actual
`Display.prototype.resize` reproduced both values and the wrong camera aspect
1120/760 (1.47368). The dock was 634×399 CSS (aspect 1.58897); at .75 the
correct backing extent is 594×374, not either original assertion value.

## Contract

`Display` accepts an optional host-owned `surfaceSize()` callback returning
`{width,height,pixelRatio}` in **CSS logical pixels** and unscaled effective
DPR (`null` while hidden). The renderer applies the same existing adaptive
scale to the backing ratio for direct rendering; HDR still keeps its output
backing unscaled and owns internal resolution separately. Camera aspect is
always the logical surface aspect. Fullscreen callers without the optional
callback keep their original window and quality-budget behavior unchanged.
No AA, quality, time, physics or simulation changes.

Studio supplies the existing dock CSS extent/DPR policy; activation,
ResizeObserver and adaptive resizing now use exactly one `Display` owner.
The backing-size idempotence helper verified by #294 is shared; no repeated
identical pair assignment. A hidden dock cannot allocate the full window.
An explicitly disabled optional adapt callback does not change the scale.

## Gates

29/29 focused tests pass locally, including native `resolution()` 75% scale
calculation, dock-vs-fullscreen resize semantics, hidden/real resize, no-op
repeated dimensions, and unscaled HDR backing. The existing Windows Studio
lifecycle browser check still requires same worlds, AA, strict GL errors,
unchanged portrait dimensions, no inactive/disposed draws and complete
context retirement. It now verifies every native width+height assignment
against the actual dock CSS and one of the existing adaptive scales; each
pair must genuinely change. A legitimate scale transition is not treated as
a fixed-size reactivation. A bounded positive control applies real CPU
pressure to the existing RAF loop (no injected scale, resize or drawing) and
requires the actual native backing at .75. Failure traces include native
extent and all resize pairs, even if an assertion fails.

The baseline-only diagnostic options `STUDIO_GL_ADAPT_ONLY=1` with
`STUDIO_GL_ADAPT_BASELINE=1` deliberately require the old incorrect full-window
adaptive backing on unmodified production HTML. Neither is used by CI.

Native actual A/B pending at initial publication; do not merge on the CPU
proof alone. This addresses a specific product bug independently of the
separate raw Windows driver diagnostic #296.
