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
bundles default to identity scale and density bias. The initial formation profile does not modify lighting, palettes, atmospheric
optical profiles, rain, hazards or water motion. Optional optical modifiers
below adjust only appearance, not authoritative climate or physical rain.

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

## Revised rain and storm direction

The user requested the previously shown storm sky for ordinary rain, and a
darker, slightly less foggy severe storm. Rain reuses the shown storm's
coverage/density-bias/formation scale and explicit optical sky overcast 1.
Optical sky overcast is separate from physical climate: rain's native fog color, lights, water, rain drops and hazard intensities
are unchanged; density character is a separate modifier below.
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
The candidate was tested offline against the same authored scene.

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
preceding clear/rain stages before the palette-only storm. The strict rerun below confirms the palette-only mechanism with matched history.

The follow-up rain direction reduces only rain-front fog density by 17%
(`rainFogDensity=.83`), using actual rain intensity and yielding continuously
to the independent storm density. It preserves the approved rain sky recipe,
fog color, physical rain, all lights and water. Clear, pure fog and settled
storm get a neutral rain multiplier. Native comparison now asserts the
specific density change rather than unchanged density and allows visibility
culling to reflect the intentionally clearer rain.


## Final strict native comparison

Exact product tree 3e9a539a7135513050845b9b9ed4a8e311c5ce6a on main
440a4cf5282dec99d260a2bc8be5c659e6d5bd52: all nine actual captures and
strict invariants passed (offline Chromium/SwiftShader, 1100×680, HDR on).
Clear RGB pixels were 100% identical, and pure fog 99.914% identical by
color channel (mean absolute difference .00086/255); both keep exact
uniforms and geometry counts. Rain density .0428064→.035529312 (−17%),
unchanged fog color, identical sky formation to the prior shown storm,
97→97 draws and 288612→297240 triangles (+2.99% due visibility).
Storm density .06→.0492 and central fog sample luminance 171.96→128.22;
actual exposure compensation .85986→1.083. The palette-only diagnostic
keeps exact preceding raster history and 51 draws/143542 triangles;
final storm 52 draws/144344 triangles. The fixed climate, camera,
actor snapshot, water uniform references and pass list remained equal.
Zero GL errors, zero network requests. No additional renderer, pass or
physical change; these observations are not hardware FPS measurements.
