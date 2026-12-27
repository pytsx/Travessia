# Interactive optical camera (HDR WebGL2)

`Display.optics` exposes the generic presentation-only controller.
A game declares `visuals.opticalProfile` (validated by `defineGame`); it
can call `setIntent(id, profile, {priority})`, `release(id)`,
`clear()` and `setProfile(profile)`. Up to 32 intents, highest
priority then latest publication wins. Each resolves against the baseline;
release ramps back to the next winning profile. No action clock, aim,
FOV, collision, camera transform or combat result is modified.

Profile: `enabled`, `focus` (null for autofocus, manual .2–200m),
`aperture` (0–4 artistic coefficient, not literal f-number),
`maxBlur` (0–12 screen pixels), `shutter` (0–1 fraction of nominal
60Hz frame), `maxMotion` (0–16 px), `blend` (0–5s). Quality 0/1/2
caps both blur radii at 3/5/8 pixels. Display preferences independently gate
DoF and blur; reduced-motion disables both even during narrative intents.
Pause disables motion gathering. By default the engine is off; Divina declares a conservative authored
optical profile enabled by default on supported HDR, with independent saved
DoF/motion preferences and the reduced-motion hard cap.

The existing HDR exposure meter stores temporally adapted reciprocal gaze
distance in its unused G channel. It samples actual rasterized world depth
at the reticle; hand-band depth is rejected, and when covered uses adjacent
samples or retains its prior focus. Hysteresis avoids small changes, faster
near focus and slower distant focus ease changes. A camera cut resets focus.
Transparent surfaces without depth writes do not drive autofocus. This is
screen-space optical approximation, not a full lens path tracer.

The existing HDR final pass uses resolved view distance and a bounded
circular colour gather, skipping the viewmodel and rejecting depth-edge
samples, reducing foreground/background leaking. Motion reconstructs
camera velocity from actual prior unjittered view-projection and current
resolved view depth; gather uses only the *current* rendered colour,
never old colour history. Cuts, pauses, slow frames over 120ms,
and zero motion disable motion gathering. There is no object velocity
target: independent moving actors/projectiles are not motion-blurred by
this pilot. No new passes, framebuffer, renderer, synchronous GPU readback
or WebGPU dependency is added. HDR disabled/unsupported retains native path.
HUD DOM untouched and remains sharp. The existing TAA still handles its
own history independently.

Optional semantic focus: the host presents a one-frame list of actual
resident actor roots (id, relation, alive, center/radius) with an optional
collision visibility query. The generic resolver uses the real camera ray
and actual visible mesh hits, up to eight candidates within 45m, with a
bounded sample interval and immediate invalidation on gaze, death, detach,
occlusion or movement. The GPU validates the hit distance against actual
rasterized scene depth; an occluded or hidden actor cannot become the focal
subject. Autofocus tracks that visible surface with the same temporal
adaptation. Hostile prominence adds only 18% aperture, capped by quality,
with gradual release when gaze exits. Manual narrative focus takes
precedence. No lock-on, aim, camera movement or gameplay transform.
