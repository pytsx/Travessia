# Neutral wardrobe demonstration (#144)

The Studio NPC inspector offers a neutral utility vest as an explicit
option. The standard fitted outfit remains the default, so old version-one
world documents keep exactly the same appearance and simulation.

The Studio owns the recipe (colors, rows, bands, optional utility clip).
The Travessia wardrobe compiler owns skin binding, panel merging, registered
geometry/material lookup, and bone attachment. There is no game-specific
combat, spell, costume, or collision behavior in the recipe.

The selected outfit ID is validated in the version-one entity document and
serialized by the existing save/export path. Unknown IDs and outfits on
non-actor entities fail validation. The presentation actor pool's compatibility
key includes the outfit ID, preventing a neutral recipe from reusing a
standard-only rig. Resources are owned by the actor lease; the existing
retirement path disposes the merged panel and caller-registered materials/
geometry once, while preserving any shared references.

The vest uses two authored skinned panels (204 vertices total) merged to
one draw and two small pieces on a native spine_03 socket. Male and female
dimensions use the actual existing Quaternius bind rig. There are no new
external assets.

Focused evidence: all 554 male and 685 female bind torso vertices sampled
within the garment height lie inside the actual cross-section (maximum
normalized radii 0.9715 and 0.9732). Under idle, talk, pickup and dance the
largest panel edge stretch was 1.256 / 1.221; moving attachment and finite
skinning verified, exact reopened recipe buffers, ownership released once.
This is not cloth simulation or a claim that arbitrary clothing cannot
intersect in all poses. Actual native Studio browser proof selected the recipe through the inspector,
confirmed the 204-vertex panel and native spine_03 attachment, saved and
reopened JSON, and opened the exported standalone HTML offline with the
recipe still present. Close-up male/female captures were visually inspected.
The existing default outfit, editor and physics tests remain intact.
