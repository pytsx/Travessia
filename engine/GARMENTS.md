# Rig wardrobe recipes

`@travessia/engine/garments` is optional, renderer-only composition over the existing native humanoid rig. No new skeleton, animation mixer, body physics, collision shape, game-specific style, or save field is introduced.

```js
const wardrobe = createRigWardrobe(rig, {
  materials: { cloth: material, buckle: () => applicationMaterials.buckle() },
  geometries: { plate: applicationGeometry },
})
const panel = wardrobe.panel({
  material: 'cloth',
  rows: [[.9, .23, .19], [1.3, .24, .18]],
  segments: 32,
  bands: [[.9, 'pelvis'], [1.3, 'spine_03']],
})
const socket = wardrobe.attachment({
  bone: 'spine_01', at: [0, 1.05, .18],
  pieces: [{ geometry: 'plate', material: 'buckle', at: [0, 0, 0], scale: [.1, .07, .02] }],
})
```

Panel rows are `[height, halfWidth, halfDepth, zOffset=0, shoulderDrop=0]` in the native rest space. Optional `arc`, `centre`, `widthScale`, `yOffset`, `fold`, `harmonics` (frequency/y-phase/amplitude triples), `dropWave` (amplitude/frequency), and `uv` (height origin/scale) describe the surface. Strictly ordered `bands` interpolate native bone weights; optional `baseBlend` specifies lateral two-bone blending into an anchor in the first band, and `cap` specifies a bone and height offset. Unknown material/geometry/bone IDs and invalid coordinates fail before adding meshes. Materials and geometry factories are registered by the app; the engine never infers fabric colors or shapes.

`attachment` uses the existing rest-space `rig.mount` socket, with piece transforms local to that bone. Optional socket and part `rotation` triples are local XYZ radians. The app may call the existing `instance()` on the socket; no cross-bone batching occurs. Registered resources are borrowed. Generated panel geometry and meshes belong to the scene. `wardrobe.merge(materialId)` combines only that factory's own pre-cache panels, freeing their temporary geometry and retaining materials. A published cached buffer cannot be merged/disposed by this operation.

`createRigSkinCache()` takes immutable draw descriptors with `capture(rig, recipeId, meshes)` and instantiates fresh meshes using the target's own skeleton via `bind(rig, recipeId)`. Keys are application recipe IDs within the actual rig source variant. It never owns/disposes shared material/geometry; `clear()` only drops references. The existing scene disposer deduplicates shared-buffer disposal. Scope each cache to its scene lifetime. Finalize merging before caching.

## Maintained consumers

- Divina: all existing tunic panel contours, folds, colors, collar cap and material-order merges are app recipes. Its authored enemy robe-reuse identity remains unchanged. The buckle uses the common rigid attachment contract. Body/face, equipment grips, motion, collision, narrative and saves remain untouched.
- Titanic: the existing rounded cork vest geometry, colors, shoulder panels and straps are app-owned. Its actual vest uses the same rig attachment contract, preserving native instancing, material sharing and swim/seat motion. Cap, face, silhouette and rescue rules remain unchanged.
- Studio retains its existing humanoid and imported GLB behavior. There is no new Studio-specific wardrobe format or UI. App recipes are recreated from existing state when reopening a scene; no generated buffers enter save files.

## Regression evidence

On the same local runtime, compared exact baseline `159a6df` with the extracted factory using actual `outfit`/`passengers` entry points, equal input and rest/motion snapshots. SHA-256 over geometry attribute bytes (position, normal, UV, color, skin index/weight), indices, material display properties, transforms, instanced matrices, and bone matrices matched every snapshot. Counts per snapshot were identical:

| Actual consumer | Draws | Vertices | Indices |
|---|---:|---:|---:|
| Divina player | 154 | 27204 | 68808 |
| Divina female friend | 32 | 20331 | 57048 |
| Divina guard | 26 | 11376 | 42324 |
| Divina cached guard | 26 | 11376 | 42324 |
| Titanic two passengers (rest/swim/rescue) | 28 | 19949 | 99450 |

This geometry/pose parity proves the extraction did not introduce new clipping or stretching; it is not a new cloth simulation or a claim that the original asset had no self-intersection. Permanent tests cover the original panel math on both native rigs, invalid inputs, moving socket, ownership/deduplicated disposal, actual consumer counts, independent skeletons, scene rebuild and motion. Full browser CI remains the visual/runtime gate.
