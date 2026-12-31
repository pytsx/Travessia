# Veredas: visual material factory in the construction editor

The normal construction editor has a separate **Acabamentos** mode. Select a
real visible architectural mesh in the current storey; select one of its
actual compiled slots (wall, floor surface, window frame/glass, etc.). The
catalogue entries are the existing engine `materialCatalogue`, not
invented color swatches. The selected complete normalized recipe can adjust
seed, albedo color, roughness, normal strength and scale. Other catalogue
parameters and version are preserved. **Gerar prévia** invokes the shared
`catalogueMaterialPreview` at quality 0 and displays its actual 128×128
albedo bytes as a PNG. Its temporary pool releases before returning; the UI
retains at most 12 such immutable images. A changed field invalidates the
proposal and cannot silently apply the old preview. A default restore is
an explicit null recipe, not deletion of a structural piece. The parameters
and swatch can scroll independently; the generate/restore/apply controls
remain visible at the bottom of the panel while editing.

The actual candidate mesh and recipe target are selected using the
existing editor ray/compiled piece ID, not a synthetic preview assembly.
Application uses the same pure `previewPlan` and atomic
`construct`/storage action as construction. It requires the same actual
editor proposal and plan session after presentation. Undo/redo uses the
existing history, and normal reload uses the existing save slot. The
legacy floor plan v1 remains untouched until actual paint; the v2 plan
contains canonical recipe snapshots, bound to the piece/slot. Current
world recipe identity, climatology, voxel matter, economy, actual
collision and physical support are unchanged. The UI explicitly labels
this as **Acabamento visual · 0 tábuas**. No stone/metal/wood physical
substitution, durability or structural upgrade is implied.

The host separates structural revision from optical document revision.
A successful paint-only transaction retains all compiled metric and
cutaway group identities, and does not resample the native terrain,
refit Rapier, change resources, or regenerate streamed ground/vegetation.
Only the affected existing architecture mesh materials are swapped. Its
original fallback material stays owned by the architecture instance for
default restore. The small construction pool (33 × quality-0 recipe budget,
one replacement margin over the plan's max 32 distinct live recipes)
acquires the new material before retiring the previous lease. Shared map
and material references are never mutated by tint/ghost previews. Stale
or failed applications follow the existing atomic rollback. Streaming
retire and non-BFCache pagehide release all construction leases and owned
geometry; default materials are disposed by their original owner.

## Tests and limits

```sh
node --import ./tools/test-physics.mjs --test games/veredas/tests/material-factory.test.mjs games/veredas/tests/house.test.mjs games/veredas/tests/construction-catalogue.test.mjs tests/floor-plan*.test.mjs tests/catalogue-preview.test.mjs
node tools/build.mjs --test veredas
node --import ./tools/test-physics.mjs games/veredas/tests/material-factory-browser.mjs
```

The browser fixture starts a valid saved house built with real earned
resources. It uses the normal UI, selects the actual floor mesh, generates
a customized real catalogue recipe, verifies preview invalidation and
compares the visible swatch's decoded albedo bytes against the actual
bound mesh map. It also checks geometry, streamed terrain, collision
counts, resources, undo/redo and reopens the same save. It has no game
state writes after navigation. The reference-only CPU mode is
`VEREDAS_REFERENCE_ONLY=1`. Browser screenshots and receipt use
`VEREDAS_PROOF`; supplied test HTML is `VEREDAS_TEST_HTML`.

CPU and normal offline browser verified real farm, native collider
authority, actual borrowed PBR materials, exact swatch/mesh texture bytes,
immutable geometry, resources and terrain, undo/redo and reload. The
1100×700 native UI proof used trusted clicks, including the visible
Apply button after changing and regenerating the preview. No JS, GL or
external network errors were reported. Hardware GPU cost and user visual
approval are not claimed. This checkpoint does not create physical
material costs or another renderer.
