# Native water optical depth and bottom illumination (V2)

The native Selva, Aqueronte and Jardim rivers are shallow authored water, not a
new excavation or bathymetry system. A sampled actual native seed has maximum
rest depth 0.761/0.769/0.762 m respectively; the physical field, water mesh,
Rapier, shores and waves remain unchanged. The older V1 surface mixed a minimum
13.5% reflection even looking straight down and added a pale caustic directly
on the transparent interface; these were major causes of a milky appearance.

V2 uses dielectric Fresnel F0=.020373, Schlick angular power 5 (cap .98),
Beer–Lambert optical path along the direction refracted into water at IOR1.333,
and the actual wave-displaced surface over the existing rest bed depth. The
profile provides moderate absorption and body tint extinction; the straight
alpha result derives from a premultiplied energy budget with reflection and
transmission not counted twice. The reflection capture, projection, scheduler,
mirror target, waves, rain impacts, wakes and shore foam remain the originals.
The direct sunlight glint shares reflection energy and a narrower lobe; it is
not a second broad white layer. The old V1/absent/frozen profiles retain their
legacy paths. Aqueronte retains the existing red/orange deep/shallow palette.

Actual opaque terrain receives an optional signed depth attribute derived from
its mesh vertices and the same authored water surface/ribbon bounds, including
native river continuation. The caustic light is applied in the existing first
directional direct-light branch after the daylight shadow resolve, with
refracted sun footprint, incident optical attenuation, and restrained analytic
lens-like bright paths and darker surroundings. Shore mask, actual depth,
night, overcast, rain, source and shadow suppress caustics. No above-water
terrain is lit. The water surface V2 entirely compiles out the old two caustic
ripple texture samples. The bed receiver adds no sampler, draw or render pass;
its caustic pattern is skipped entirely when projected contribution is below
.003, and the dry path exits before optical math. The result is a restrained
approximation, not full spectral ray-tracing and not screen-space refraction.
The already-rendered opaque bed is transmitted by normal alpha compositing;
its image is not spatially warped because no separate opaque scene capture
exists. No new capture was introduced. Native terrain only is the receiver;
objects submerged independently are not new caustic receivers.

CPU tests: `node --import ./tools/test-physics.mjs --test tests/water-depth-optics.test.mjs tests/water-bed-optics.test.mjs`.
Actual normal native render: `node tools/build.mjs --test divina-comedia` then
`node games/divina-comedia/tests/water-depth-optics-browser.mjs`. The fixture
uses actual campaign data, test-only matched camera/weather and presentation
controls for old surface, old caustics off, Fresnel only, new bed caustics
on/off, steep/grazing/storm/night. It checks unchanged geometry/state, linked
sampler counts, frame submissions and actual render target receipts. It is not
a trusted-control walkthrough or a physical GPU FPS guarantee. The historical
`water-bed-optics-browser.mjs` explicitly retains the V1 optical regression
control even when the actual campaign authors V2.
