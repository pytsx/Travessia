# Floor plan v2 — authored optical finishes

The architectural catalogue already compiles actual metric geometry and
colliders and accepts borrowed Three materials per slot. The PBR factory
validates and normalizes versioned surface recipes and owns their generated
map leases. This change joins the **data** authorities without adding any
render pass, generator, collider, material response or game economy.

- Unpainted version-1 plans remain version 1 with their original serialized
  fields and geometry. The first actual finish operation upgrades its new
  document to version 2, leaving the original/undo history unchanged.
- Version 2 adds a bounded `surfaces` dictionary of complete canonical
  `surfaceRecipe` snapshots (max 32 distinct live recipe IDs) and optional
  `finish` slot→recipe references on individual pieces. Identical selected
  recipes reuse an existing ID. A new recipe can replace its sole-use
  predecessor at capacity; clearing/removing/replacing a piece prunes orphan
  recipes from only the new document. Undo/redo retains previous documents.
- Invalid/dangling/unused recipes, unsupported slots, and translucent
  structural finishes are rejected when read. A real glass slot may use a
  translucent recipe while its existing collision and cutaway behavior
  persists. A structural edit that eliminates a previously existing slot
  (e.g. door treads) prunes that unavailable finish in the new document;
  undo restores it.
- Compiled pieces expose `finishSlots` (actual native architecture material
  slots) and `finishRecipes` (the canonical recipes by slot). Nothing
  allocates a texture in the plan compiler. The renderer owner borrows from
  its existing `surfacePool` and passes shared immutable materials to
  `piece.instantiate({materials,cutaway})`; the instance owns geometry and
  fallback materials, the caller owns and releases every borrowed lease.

```js
const preview = editFloorPlan(session, {
  kind: 'finish', key: piece.key, level: piece.level,
  slot: 'wall', recipe: {version: 1, preset: 'stone', seed: 41}
}, {
  permitFinish(part) { /* host authorizes editing this existing piece */ },
  height, permit // unchanged structural ports
})
// preview.added/removed/updated are empty for an optical-only operation.
// preview.repainted contains the changed compiled piece.
// recipe:null explicitly restores that slot's default appearance.
```

A same-recipe or already-default finish request is a no-op with no history
entry. A paint-only operation does not resample foundations, check structural
collision permits, or alter piece quantities. If a structural edit also
changes available finishes, its existing structural authorization applies;
`repainted` is a presentation delta in addition to structural changes.

The Veredas host can persist this document in its existing world slot and
transaction after connecting the UI, and must author only optical cost zero
until separately designed physical-material semantics are available. This is
not a physical material substitution or new item recipe. The host must
avoid rebuilding terrain/colliders for paint-only changes, honor the existing
resource/save rollback, and never mutate shared borrowed materials when
showing a tinted ghost. A v2 document intentionally cannot be silently opened
by the historical v1-only plan reader.

CPU tests use the real architecture source, actual PBR pool and geometry,
canonical recipes, both versions, rollback-safe pure preview, slot and
budget validation, removal/replacement/undo/redo, identical metric
geometry/collider outputs and borrow/release authority. No host UI or native
browser visual claim is made by this engine-only checkpoint.
