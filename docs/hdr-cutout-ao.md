# HDR screen-space AO confidence for authored cutouts

The HDR pass reconstructs a tangent plane from the depth buffer. Alpha-tested
thin foliage often has multiple discontinuous depths within a local footprint.
This can make randomized screen-space occlusion appear as dark granular patches
after fog has already been applied. It is not a change to fog density or ground
shadows. A controlled native Selva diagnostic (seed 234890, medium quality,
1100×680, static optical/time/camera state) isolated that cause by disabling only
AO, then tested a selective partial response.

The generic graphics API `attachCutoutAOConfidence(material, confidence)`
accepts a supported built-in, opaque, alpha-tested, depth-writing material and
a finite confidence 0–1. It composes native shader hooks and returns a detach
function. It writes signed confidence metadata only during the exact HDR world
scene and target; first-person overlay, ordinary targets, reflections,
transparent material and shadow/depth passes do not receive the marker.
Ordinary positive alpha is never interpreted as reduced confidence. The
existing temporal pass consumes the metadata, without another render target
or pass; native resolution reuses the color texel. Standard transparency can
move negative metadata back toward ordinary confidence. Custom destination-alpha
RGB blending would need separate compatibility assessment before adopting
the opt-in contract; the current native engine does not use it.

The shared authored foliage catalogue declares 0.20 residual confidence for
leaf and grass; trunks, stone, solid terrain, other models, and unconfigured
materials keep full AO. The raw AO map, alpha-test coverage, movement, physical
shadow caster, HDR tone and atmospheric optics are not changed.

Validation:

- `node --test tests/cutout-ao.test.mjs tests/post.test.mjs tests/vegetation-catalogue.test.mjs tests/vegetation.test.mjs`
- `node tools/post-browser.mjs`: native HDR with mixed transparent/additive
  materials, the first-person depth/scene, external target, raw RGB/AO, resize
  and toggle.
- `node tools/build.mjs --test divina-comedia && node games/divina-comedia/tests/hdr-foliage-browser.mjs`:
  actual authored Selva, fixed camera/weather/clock; baseline bypasses only
  confidence resolve and candidate runs unmodified product code. Comparison
  images and raw AO/confidence readback are emitted in `dist/hdr-foliage-diagnostic`.
  Set `CHROME_BIN` to a local Chromium executable if needed.

Software-rendered diagnostics establish image/pipeline behavior, not FPS on
the user's hardware.

Native production-candidate evidence (same 1100×680 scene, seed and optical
state): canopy luminance high-pass RMS 3.536 → 2.760 (−21.9%); selected near-ground
ROI 100% RGB-identical; trunk/contact ROI 97.09% RGB-identical, maximum changed
channel 2/255. Raw AO texture statistics were exactly unchanged (min 0.5200,
mean 0.9427 in the comparison ROI), and each HDR frame retained 73 draw calls
and 136,338 triangles. The native mixed-material test observed zero HDR RGB
or raw AO delta, all 1,312 overlay pixels free of confidence metadata, 844
cutout pixels positively affected by the resolve, unchanged ordinary history
pixels, and zero GL errors after resize, external render and HDR toggle.
