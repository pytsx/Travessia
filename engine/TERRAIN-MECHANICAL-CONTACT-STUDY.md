# Native homogeneous terrain mechanical contact feasibility

Private CPU-only study. Baseline: existing Rapier 0.19.3 streamed native ports and voxel opt-in native seam d44f764. No product module or game/default change.

The current `rigidWorld.addTerrain(id,vertices,indices)` uses native trimesh FIX_INTERNAL_EDGES, friction .65, restitution 0, friction Average (Rapier default), restitution Min, existing ground collision groups. `characterWorld` uses the same triangle positions/indices in a KCC query world but does not model material friction as a rigid dynamic body. `createTerrainPortGroup` forwards ID and triangles transactionally to existing native worlds. Existing PBR recipe roughness is optical, not these coefficients.

The test-only raw Rapier fixture copies exactly the streamed rigid collider settings and body solver parameters, changing only the native friction/restitution coefficients. Values are from the separately authored ARM study profiles, not PBR. Homogeneous left/right meshes meet at the original vertex seam, no triangle splitting or new simulation logic.

Results:
- Controlled locked-rotation body, same mass and initial velocity: sand .48 friction → 1.242533m, soil .68 → 1.077763m, stone .82 → .986255m. Sand and stone within the same neighboring pair reproduce both distances. Changing only restitution leaves the sliding distance identical.
- Native ball drop: soil restitution .05 → rebound speed .259541m/s, peak center height .305167m; stone restitution .28 → .978003m/s and .362543m; legacy zero terrain restitution → no positive rebound. Native Min combine preserves the lower coefficient of the contact pair.
- Actual supported crossing at the shared coplanar seam: legacy and mixed sand/stone both maximum absolute vertical center deviation .001006889m, native contact normal deviation from up zero, 11 seam samples, positive translation per tick, no sticking. This tests one bounded planar seam and body/trajectory, not every seam shape or speed.
- Existing production KCC and terrain-group test uses the exact same vertices and indices, confirms grounded seam crossing, actual normal, LOS, unchanged body under probeAdoption and stable registrations. The KCC test is intentionally existing geometry/support semantics, not a claim of native character locomotion friction.

## Narrow future API, not yet implemented
A validated optional mechanical profile on an explicitly homogeneous terrain registration could be forwarded by `createTerrainPortGroup.addTerrain(id,vertices,indices,profile)` to existing `rigidWorld.addTerrain`. Reuse the canonical profile validator, projecting only friction and restitution for terrain (soil density/excavation effort do not define a static rigid collider's mass). Omission keeps exact .65/0 and native flags/combines/groups. CharacterWorld geometry stays identical without manual velocity/pace coupling. Reject unknown or mixed material registrations rather than infer a single coefficient from appearance. Validate before registration, maintain stable IDs and current rollback. Test actual production wrapper after this optional API is approved and merged with the canonical profile owner.

Mixed voxel triangle chunks are explicitly outside this proof. Rapier offers collider-level coefficients, not per-triangle material properties using this supported path. Splitting chunks into colliders by material could create internal interfaces, overlap, omitted triangles or discontinuities; requires separate actual seam validation and ownership policy before adoption. No modifySolverContacts, synthetic forces, game changes or arbitrary native density extrapolation.

Run:
```sh
node --import ./tools/test-physics.mjs --test tests/terrain-material-contact.study.test.mjs
```

## Implemented optional homogeneous port (private)
The canonical `physicalMaterialProfile` from the exact CX/ARM mechanical child now validates an optional fourth argument in both the existing native terrain group and rigidWorld addTerrain. Invalid descriptors allocate no native registration; native partial-admission rollback retains existing semantics. Omitted vs explicit .65/0 produced deeply identical full native rigid and KCC/adoption traces. Homogeneous wrapper tests reproduce all measured material differences above. KCC geometry is unchanged, including support and query behavior.

## Mixed voxel partition counterexample (not implemented)
`node tools/voxel-material-partition-study.mjs` compares actual generated sloped cave terrain, then fills 33 samples of a rock mound, and partitions each existing render group into its own native collider. The index partition is proven exact, no duplicates or omitted triangles, all coefficients identical. Despite initial unedited top/cave routes matching exactly, an edited longitudinal top route differs 136/180 samples and up to 1.40846m; rigid ball differs 193/240 samples and .30141m. A single chunk becomes two registrations. This falsifies the claim that render-material partition is collision-transparent. Do not integrate mixed splitting or expose per-triangle mechanical contact through this path. Unified voxel collision and existing material-specific excavation remain valid.

The native rigidWorld also exposes `terrainMaterial(id)` as a read-only receipt: registered patch mode (`mechanical` or `uniform-fallback`), canonical immutable profile or null, actual Rapier friction and restitution via collider getters. It returns null after removal; no implicit assignment or geometry mutation. Mixed voxel host with no per-patch profile must report uniform native fallback, regardless of visually diverse material IDs or material-specific excavation cost.
