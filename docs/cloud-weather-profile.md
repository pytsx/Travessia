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
