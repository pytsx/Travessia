# Authored torch light presentation

Ordinary authored braziers keep the native point-light pool, fire, smoke
and weather/exposure ownership. The visible camera-facing glow billboard
is suppressed without retiring its scene object (existing source visibility
still drives smoke and precipitation). The existing physical light changes
from radius 8m to 10m with 0.92 intensity gain and unchanged decay 1.7.
Other optical glows and prototype bridge lanterns are not modified.

In the ordinary nightly Selva and Aqueronte campaign, controlled A/B and
selected-source-off samples show added illumination on actual terrain at
6m and at previously unlit 8m points, while 2m illumination decreases
slightly. Test-only legacy presentation is retained for causal comparisons.
The fixture resets the existing reflection cache and verifies native
reflection cadence/ordered pass names; alternating HDR history and
exposure buffer identities are normalized only after verifying their phase.
No scene-wide ambient increase, added point lights or post-processing passes.
