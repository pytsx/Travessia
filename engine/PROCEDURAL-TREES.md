# Procedural broadleaf trees — bounded authoring pilot

This is an original deterministic geometric generator, not a botanical simulator.
The design is informed by the branch hierarchy/taper in [Weber & Penn,
1995](https://courses.cs.duke.edu/fall01/cps124/resources/p119-weber.pdf), the
space-competition principle in [Runions, Lane & Prusinkiewicz,
2007](https://www.algorithmicbotany.org/papers/colonization.egwnp2007.html), and
developmental [L-systems](https://www.algorithmicbotany.org/papers/asl.acta2004.html).
No code, mesh or artwork from these papers is copied. Existing Poly Haven
tree bark and foliage atlas remain CC0 as documented in
`engine/licenses/Vegetation-PolyHaven.txt`.

## Contract and ownership
`@travessia/engine/procedural-trees` exposes a validated v1 recipe
`{version:1,species:'forest-oak',seed:uint32,age:0.6..1.4}` and four stable
authored variants. The low-dimensional age parameter changes radius and height
non-linearly; seeded curvature, phyllotaxis, vigour and asymmetrical canopy
envelope vary the architecture. Tapered connected branch tubes and buttress
roots support clusters of leaf cards at terminal twigs. This is *not* a literal
implementation of space colonization or a time-evolving growth simulation.
It does not provide a conifer species yet: the broadleaf texture is inappropriate
for pine needles.

The existing vegetation catalogue maps stable variant IDs to the same
`vegetation` document entity, shared CC0 materials/textures, wind clock,
cutout/ambient confidence, shadow maps, bounding/padding, visibility/segmentation
and LOD selection. Geometry is lazily cached once per variant+part+LOD; texture
and material ownership stays with the existing base templates. Disposal frees
procedural geometries, then existing pool resources once. No separate runtime,
renderer, per-leaf instance, new pass, shader or collider engine.

Studio: Content → Natureza, search Carvalho. Four named trees are placed using
the normal native ray/selection UI, saved/reopened/exported as stable catalogue IDs.
As for existing catalogue vegetation, neutral Studio foliage remains decoration
without collision; it does not silently acquire a trunk collider. Divina retains
its original authoritative scenery/obstacle data and native game collision.
Only its **test build** recognizes `?proceduralTree=forest_oak_mature` (or the
other three IDs); this replaces the visual wood/leaf geometry of existing batches
and normalizes the variation's center trunk height to the native 4.5m asset scale.
The test scene uses one variant across the batch with existing rotation and
size variation, not a mixed-species forest. Those statements describe the original pilot. The campaign host now selects
`forest_oak_young` or `forest_oak_mature` deterministically from chapter seed
and the authored tree coordinates, only in the two existing wooded chapters
(Selva and Jardim). Both parts retain the original CC0 bark and leaf atlases;
wood/leaf geometry is generated together so crowns follow branch tips. No
conifer species is implied for the existing `cypress` label, which already
used the same broadleaf atlas. The authored native root, trunk radius and
height set the transformation; root tips intersect the ground, the original
obstacle stays authoritative, and conservative bounds include every LOD and
wind. One geometry per variant/part/LOD per scene, sharing material and
texture resources; no new shader or per-tree mesh. The original scene
placement RNG is unchanged. The experimental voxel host retains the previous
pack unless a test explicitly requests a variant. In test HTML
`?proceduralTree=original` is the matched baseline; no-query selects the
campaign default. The original named A/B route remains available.

The campaign acceptance fixtures are `campaign-procedural-trees.test.mjs`,
`campaign-procedural-tree-browser.mjs` (both wooded chapters, native collision,
matched clear/storm HDR camera and render budget), and
`campaign-procedural-tree-production-browser.mjs` (actual normal offline menu).
The native default acceptance is separate from the historical pilot below;
CPU layout and geometry evidence alone are not visual approval.

## Bounded costs
Per model: all three LODs retain only two visible mesh parts and shared textures.

| Variant | Trunk height m | Near tris | Mid tris | Far tris | Geometry all LOD bytes |
|---|---:|---:|---:|---:|---:|
| young | 3.88 | 3792 | 1628 | 466 | 253872 |
| crooked | 4.31 | 4266 | 1806 | 506 | 285168 |
| mature | 4.72 | 4164 | 1774 | 502 | 278544 |
| spreading | 5.23 | 4842 | 2020 | 550 | 323400 |
| original tree_small_02 | — | 4211 | 1322 | 520 | existing |

Geometry bytes sum actual typed attributes and indices, not a GPU VRAM
measurement. Existing material and atlas dimensions are reused (wood512² and
leaf768²). Forest instancing remains batched by part/LOD/lighting partition,
not one draw per leaf.

### Native evidence
Production Studio actual catalogue insertion, all 4 distinct names, storm,
JSON save/reopen and exported HTML Play succeed, no JS/GL/network errors.
Native Selva seed234890 q1 HDR, identical authored tree and camera, fixed age,
same gameplay facts, resident vegetation instance total and 45 textures:

| Weather / distance | Base draws → pilot | Base triangles → pilot |
|---|---:|---:|
| clear / 8m | 42 → 43 | 123861 → 135984 |
| clear / 18m | 56 → 57 | 151013 → 158095 |
| storm / 8m | 40 → 41 | 103939 → 110160 |
| storm / 18m | 55 → 57 | 134027 → 137923 |

All 8 PNGs captured with native scene, no errors, equal camera/scene and
gameplay facts; initial strict draw-count equality failed because changed
geometry legitimately changes splits of the existing lighting volumes. The
fixture now validates equal resident instance count, equal points/lines and
bounded actual cost (max +2 draws / +15% triangles). The corrected comparison
was validated against the complete native receipts; no new browser run after
that assertion-only fix. No hardware FPS/GPU-time claim. The photographed
canopy shape and branch intersections remain an initial visual iteration;
there is no claim of photorealism or approval of a default campaign migration.
