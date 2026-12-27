# Rounded procedural valley ridges

The river valley generator combines broad and fine value-noise relief with
`1 - abs(noise)` ridges. The latter is continuous but has an unbounded
directional slope discontinuity at its crest. The real terrain is already
smooth-shaded with shared vertex normals; changing only normals would conceal
rather than correct the physical cusp.

The optional `world.valley.ridgeRoundness` setting (0–0.25 in noise-domain
units) rounds that cusp using a C1 quadratic joining the original absolute
value at both ends of the specified band. Outside the band the recipe is
exactly unchanged. The default 0 preserves the prior generation byte-for-byte.
The rounding applies only to the highland ridge component; smooth feature
weights protect the travel corridor (within 3m of its authored path), the
river and near shore (bank distance ≤2.5m), and native plateau/bridge
construction. It does not modify the general noise generator, terrain
resolution, slopes allowed by the KCC, water, fog, or collision implementation.

Divina's Selva Escura declares .12. The seven other regions retain the old
recipe. This is a focused terrain/navigation pilot, not a global smoothing
filter or a new physical terrain renderer.

## Native evidence

Same Selva seed 234890 and 192×192 grid, 37,249 vertices and 73,728 triangles.
Hills' worst adjacent diagonal normal change 96.31° → 42.56°; 95th percentile
12.83° → 12.55°. Rim P95 15.21° → 14.25°. Bank slopes remain intentionally
steep (P95 74.93° → 74.77°). Highest adjusted hill point 0.698m difference,
P95 0.224m; path/water protected vertices exact. Real path, river,
deck, side treads and campaign bridge-mouth central travel corridor retain
exact heights. Legacy byte hashes were reproduced for three seeds.

24 fixed-tick native Rapier KCC routes over three measured hill/rim crests,
same intended direction and walking speed, 76 ticks each (6.017m intended).
Aggregate forward travel 86.86m → 99.52m (+14.6%); frames without an accepted
support normal 1071 → 774 (−27.7%, not equivalent to airborne frames).
Every route retained progress within 0.15m of baseline or improved; all
but one remained grounded throughout and one was grounded 75/76 frames.
On a specific problematic ridge 2.367m → 5.382m forward travel; another
route's maximum valid support-normal change 44.72° → 27.59°. The protected
main path's real KCC result is identical. These are terrain-only native
capsule tests, not a claim about obstacle-free gameplay routes.

The render mesh uses the same authoritative field. Existing 288×288 collider
resampling remains unchanged; near-exact vertex ray error <0.1mm, native
between-grid discrepancy P95 ~4.1cm → 3.9cm, maximum 26.1cm → 21.2cm in the
same sampled points. Exactly shared-edge ray degeneracies occur in the same
locations in both recipes; offsetting 0.1mm into native cells yielded all
hits. The shape-based KCC tests independently cover actual movement.

Actual native Chromium comparison: same camera, weather, HDR, seed,
252 scenery identities and 3 quest items, actor state and four perspectives;
draw and triangle counts identical per view. The native game uses its
original scenery, terrain, materials, and lighting. Neither raster proof nor
CPU tests claim the user's device FPS.

## Reproduction

`node --import ./tools/test-physics.mjs --test tests/rounded-river-ridges.test.mjs`

For visual A/B, in separate/disposable checkouts of the same tree build
`node tools/build.mjs --test divina-comedia` once with Selva's roundness 0
and once with .12. Preserve the two resulting test-index HTMLs and invoke
`node games/divina-comedia/tests/rounded-terrain-browser.mjs BEFORE_HTML AFTER_HTML`.
Outputs are local under `dist/rounded-terrain-proof`. Set `CHROME_BIN` if
using a local Chromium executable.
