# Native water bed optics (v1)

`waterSurface(scene, { ..., bedOptics })` optionally reveals the existing opaque
river-bed terrain, after its ordinary shader/lighting/shadow/fog, by normal
compositing. It keeps the native reflection target, wave/displacement, rain,
foam, contact ripples, wake, lifetime and depth-test/write behavior. Without a
profile (or for frozen water), the old opaque fragment result is unchanged.

`defineWaterBedOptics` validates the six closed fields: version 1, clarity
0–1, absorption .05–4 per metre, rainTurbidity 0–4, caustics 0–.45 and
causticScale .025–.3. The surface uses the true rest depth already supplied in
its geometry. Transmission is bounded by remaining non-reflected energy,
decays with submerged optical path, rain and distance; foam reduces it
further. The same old reflection contribution is retained rather than scaled
down indiscriminately by alpha.

Two samples of the existing seamless water ripple texture, in projected
bed-world coordinates, give lightweight animated curved light ridges. Their
gain is controlled by depth, water transparency, rain, cloud cover, existing
incident sky radiance/daylight, shadow and distance. This is an optical
approximation, not screen-space refracted scene color or an underwater light
transport simulation. The displayed bed is actual underlying geometry, not a
new painted texture. There are no extra render targets, draw calls, new
texture resources or physics changes; opted-in rasterization incurs blending
and two bounded additional native texture samples in the visible near-water
zone. Hardware FPS must be measured independently; SwiftShader is a
compatibility/presentation proof, not a physical GPU benchmark.

The campaign policy adopts it in Selva and Jardim and a more absorptive,
less emissive Aqueronte. The frozen lake and other chapter palettes remain
unchanged. `tests/water-bed-optics.test.mjs` verifies the parameter boundary,
optical budget and material/resource contract.
