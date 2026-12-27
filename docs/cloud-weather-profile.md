# Authored atmospheric cloud response

The current atmospheric dome already shares a five-octave periodic 3D noise
field with the analytic water reflection. Weather updates overcast, colors,
solar visibility, rain, fog, wind travel and water light from the fixed climate
clock. In Divina, base cover is 1, so `base + (1-base)*overcast` never varies its
opacity multiplier, even though overcast already shifts the noise threshold.

The optional `cloudProfile` dome setting, validated by the public graphics
helpers `defineCloudProfile` and `sampleCloudProfile`, declares clear, rain,
storm and fog endpoints for coverage ([0,1]), density bias ([-.25,.25]) and
angular formation scale ([.5,2]). It follows actual bounded climate rain/fog/
storm intensities (including interrupted or automatic fronts), never the
requested mode or frame time. The existing five volume samples and continuous
wind offset remain; no new texture, geometry, renderer, passes or raymarch.
The water shader receives the same uniform references. Existing consumers
without a profile retain the original coverage and shape, and older uniform
bundles default to identity scale and density bias. Existing lighting,
palettes, atmospheric optical profiles, rain, hazards and water motion are
not modified by this purely visual candidate.

Divina's game-owned profile is the default in the validated candidate.
Only test builds can request the old recipe using `?cloudProfile=legacy` for
controlled comparison. No other consumer opts in implicitly.

## CPU evidence

Existing volume trilinear sample oracle: on three seeds, clear cloud opacity
contribution ~0.395–0.410→0.198–0.209; rain ~0.74–0.76 retains dense coverage,
storm ~0.914–0.920→0.937–0.939 with broader formations, fog contribution
changes less than .09. This is a CPU mask contribution, not a measured
percentage of volumetric sky coverage or device FPS. Fixed-tick transitions,
interruption, immutable validation and the existing native water uniform
identity/lighting/fog/rain parity are tested.

`node --test tests/cloud-profile.test.mjs tests/climate.test.mjs`

Native A/B: `node tools/build.mjs --test divina-comedia &&
node games/divina-comedia/tests/cloud-weather-browser.mjs`. Uses the same
HTML, actual Selva seed 234890, fixed camera at the crossing, real climate
clear/rain/storm/fog transitions, closed network and same sky/water renderer.

Native actual four-mode proof over main b8df32e: same seed, camera,
weather/clock, fog, palette, shared water uniforms and scene actor state.
The new clear sky opens more blue gaps, rain keeps a dense ceiling, storm has
broader darker formations, and fog remains optically unchanged. Each A/B pair
kept exactly the same draw/triangle counts: clear 95/288760, rain 97/288612,
storm 51/143542, fog 88/257892. Zero GL errors or network requests. The
initial test artifact enabled the profile via an opt-in query; the final
candidate makes that exact profile default, preserving a test-only legacy
comparison query.

## Revised rain and storm direction (native comparison pending)

The user requested the previously shown storm sky for ordinary rain, and a
darker, slightly less foggy severe storm. Rain reuses the shown storm's
coverage/density-bias/formation scale and explicit optical sky overcast 1.
Optical sky overcast is separate from physical climate: rain's native fog
density/color, lights, water, rain drops and hazard intensities are unchanged.
The optional override must be provided for all four endpoints or none.

The generic optional `stormAppearance` provides four bounded multipliers
`skyLight`, `fogLight`, `fogDensity`, `ambientLight` (unit values neutral).
They respond continuously to the native storm intensity, not a mode flag.
The candidate Divina configuration is .55/.46/.82/.72. The previous storm
fully mixed fog to a light daytime haze and used 2.5× base optical density;
it also increased hemisphere ambient to 1.19×. The revision darkens the
actual fog color and sky palette before the additive lightning contributions,
uses 18% lower storm optical density, and attenuates only non-flash ambient.
Direct sun, local effects, physical rain, water motion and weather state
are unchanged. Clear and fog settled appearances remain exact, rather than
globally grading the screen.

The native harness compares `?cloudProfile=shown` (previous shown profile),
`?cloudProfile=palette` (only the darker storm palette, same fog density and
ambient), and default (revised candidate), on the same test HTML. It reads
the real HDR exposure meter; no extra render pass in the product. Native
visibility/cull draw counts are allowed to change with the authored reduction
in storm density; there is no new texture/geometry allocation contract.
The candidate remains isolated pending that native proof.

Initial revised native render: actual shown vs revised rain/storm images
show the requested darker ceiling and storm mood. Storm screenshot mean
luminance 154.70 → 112.52 (−27.3%), central fog 171.96 → 128.22 (−25.4%),
ground sample 134.43 → 92.30; rain sky sample 170.12 → 144.98 with ground
119.15 → 118.66. Clear image byte-identical; settled fog 99.78% RGB-identical
(mean absolute channel difference .00086/255). Storm visible draws 51→52
and triangles 143542→144344 (+.56%), because density was intentionally
reduced. The isolated palette-only native intermediate showed the major
brightness reduction, but its initial fixture skipped previous raster frames,
so its geometry cache was not comparable; the fixture now renders the
preceding clear/rain stages before the palette-only storm. Final strict native
recheck is still required.
