# Static rock projectile contact

The Divina campaign's solid Rock07 vegetation model has an irregular surface and
a buried origin. Its previous finite cylinder was an appropriate conservative
locomotion footprint but not the visible projectile-contact surface. For example,
a rock's LOD0 maximum height is (0.86448h) above the authored ground at its
center, whereas the cylinder extended to (h). The cylinder also omitted some
rotated protrusions and rounded away empty corners.

The engine now supports optional indexed static meshes for native projectile
queries; the normal campaign's rocks supply the actual Rock07 LOD0 surface,
with the same authored pose, nonuniform scales, burial and yaw as the renderer.
The original KCC/navigation footprint, projectile radius, other obstacle
shapes, actor contact ordering and terrain handling remain unchanged. The
physical surface is fixed at LOD0 at every camera distance: switching visual
LOD must not change collision or make previously blocked projectiles pass.
LOD1 is a lower-detail presentation of the same object, not a second physical
body. Its maximum height and vertices are checked against LOD0 in the asset test.
The simplification can omit some small LOD0 protrusions (on the actual test
stone, sampled LOD0 vertices can be ~0.207 m from LOD1 triangles; conversely,
LOD1 vertices are within ~0.036 m of the physical surface). This is deliberately
not a claim of perfect distant visual equivalence. The player at the tested
3.98 m approach sees LOD0.

The vertex/triangle data is generated from the already distributed catalogue
asset (UV seams welded). Recreate it with `node tools/generate-stone-contact.mjs`
after changing the catalogue rock. An asset regression compares every triangle
in world space using the actual rendered geometry. The query cache owns only
static native BVHs, built on demand when the broad phase reaches a rock; it
cannot step a simulation or affect character colliders, and is disposed when
the map/obstacle collection changes. The broader exact radial bound enters the
projectile candidate grid without increasing locomotion clearance.

Regression coverage:
- same actual campaign rocks at seed 234890, above-tip and side-corner casts
  that hit the former cylinder but clear the true mesh;
- center impacts against the native triangle surface, independently measuring
  impact sphere center distance to the visible triangles (~0.09 m);
- actual Game terminal type and identity; legitimate terrain behind the cleared
  rock continues to stop projectiles;
- real offline Selva browser, paid Brasa clicks at the body, just above the
  visible body, and high over it, with native terminal receipts and no injected
  shot.
