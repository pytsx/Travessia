# Interactive optical camera (HDR WebGL2)

`Display.optics` exposes the generic presentation-only controller.
A game declares `visuals.opticalProfile` (validated by `defineGame`); it
can call `setIntent(id, profile, {priority})`, `release(id)`,
`clear()` and `setProfile(profile)`. Up to 32 intents, highest
priority then latest publication wins. Each resolves against the baseline;
release ramps back to the next winning profile. No action clock, aim,
FOV, collision, camera transform or combat result is modified.

Profile: `enabled`, `focus` (null for gameplay, manual .2–200m),
`farFocus` (null or fixed clear-through distance .2–200m),
`farStrength` (0–2 normalized far-plane response),
`aperture` (0–4 artistic coefficient, not literal f-number),
`maxBlur` (0–12 screen pixels), `shutter` (0–1 fraction of nominal
60Hz frame), `maxMotion` (0–16 px), `blend` (0–5s). Quality 0/1/2
caps both blur radii at 3/5/8 pixels. Display preferences independently gate
DoF and blur; reduced-motion disables both even during narrative intents.
Pause disables motion gathering. By default the engine is off; Divina declares
a fixed 24m clear-through range by default on supported HDR. The player can
choose dynamic subject focus instead, or disable DoF independently from motion
blur. Previous saved formats migrate once to the authored default; subsequent
mode and enabled choices persist. Reduced motion remains a hard cap.

In fixed mode only positive view depth beyond the declared range is eligible.
Its circle of confusion is bounded by maxBlur × farStrength × max(0, 1 − range/depth),
and clamped at maxBlur; there are no gaze rays, depth readbacks or added passes.
Divina uses strength 1.2 and the existing 2.5px cap (12/24m zero, 36m 1px,
60m 1.8px). Explicit narrative focus overrides the fixed range.

In dynamic mode, the existing HDR exposure meter stores temporally adapted reciprocal
subject distance in its unused G channel, semantic activation in B and
hostile prominence in A. Gameplay is **neutral unless an explicit,
visible subject occupies the central attention region**. It never
autofocuses anonymous terrain, sky or the viewmodel. The shared camera
resolver samples a bounded 0.12-NDC central field (6% of screen dimensions
from its center) against actual native geometry, then validates the hit
distance using rasterized world depth at the precise selected sample UV.
A host can supply actual living actors and registered discrete objects
(neutral/hostile/object), optional interaction relevance and a collision
visibility query; a prompt alone cannot activate an off-gaze subject.

The resolver limits candidates to eight within 45m, prioritizes center
then bounded neighboring rays, caches for up to 85ms with immediate
invalidation for leaving the region, visibility/LOS, death, detach and
movement. Static batched objects keep query-only native geometry/material
references and authored local transforms in a scene-local weak registry,
without extra render objects or GPU buffers. The same visibility contract
works for actors, stationary or interactive props; host registers the
objects important to its presentation rather than all ambient vegetation.

In dynamic gameplay only the farther plane is softened, with a 20% subject
safety band in reciprocal-depth space. Near objects, entire focused actor,
and hands stay sharp; a distant subject naturally yields less blur:
circle of confusion is proportional to max(0, .8/focusDistance - 1/depth).
Activation smoothly ramps on entry/exit, reaches exact zero on idle.
Explicit manual narrative focus can deliberately use both depth planes
and stronger aperture. Divina declares .30 aperture, maximum 2.5px,
and subtle +18% only while actual hostile confidence is present.

The existing HDR final pass skips all gathers when neither effect has
a visible pixel-radius; 4 circular taps for the bounded gameplay radius,
up to 8 for larger narrative profiles. Strong existing additive coverage
in the current linear HDR colour alpha (>1.025) is protected in both
center and neighboring taps; this conservatively preserves visible emissive
spell/particle coverage without pretending to have transparent depth.
Viewmodel-depth pixels remain untouched. Motion reconstructs camera
velocity from actual prior unjittered view-projection and current resolved
view depth; gather uses only the *current* rendered colour, never old colour
history. Cuts, pauses, slow frames over 120ms, and subpixel motion disable
gathering. Independent moving actors/projectiles are not motion blurred by
this pilot. No added passes, targets, geometry buffers or WebGPU dependency;
HDR disabled/unsupported retains native rendering. HUD DOM remains sharp.

Native regression: actual Selva, 920×640, GPU readback of exact same resolved
history/exposure/bloom with only optics switched off/on. Close neutral guide:
55,608 foreground / 70,339 hand pixels unmodified; 285,964 background pixels
changed. Guide left of attention while E prompt persists, free sky and
ground: zero pixels changed. Actual off-center torch/hostile 3P selected real
raster depth; 3P downward view with all eligible background CoC below
threshold remained sharp. Actual paid Brasa charge (94.12%, live graph) and
one accepted shot: 224,540/396,545 additive pixels unchanged. GL0, 7 exact
pass sequence in all ten cases. Native SwiftShader GPU timer, six alternating
isolated final-pass pairs, non-disjoint: idle median ~13.05→13.33ms,
active close subject ~18.34→30.50ms, with variable cold first sample.
These are software-renderer measurements, not hardware FPS predictions.
