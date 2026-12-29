# Procedural branch articulation and contact

The normal Selva campaign uses the existing game-owned forest visit. Other
hosts, the editable terrain and the classic tree selectors retain their
previous behavior. Articulation is optional in the generic tree generator.

The generator associates woody vertices, bark plates and leaves with
stable primary-limb groups. Stiffness follows effective cantilever
compliance (length cubed over radius to the fourth) and is bounded; the
trunk and graft collars remain attached. Authored rest geometry, indices,
LOD topology and material identities are not changed. Wind samples the
same committed spatial field as the existing forest. No rigid body is
created for each branch or tree.

A paid projectile uses the existing winning native collision receipt.
Only an unambiguous triangle-group witness can address a local limb;
ambiguous bark seams and mixed joints fall back to the existing root
response. The stimulus is projected transverse to the limb and allocated
exclusively. The sparse existing fixed-step reaction solver owns the
branch state with bounded effective mass, impulse and deflection; unused
energy dissipates. Unaffected groups remain at rest. Ownership stays
independent of draw-list compaction, render quality and LOD, and the GPU
and CPU use the same committed pose table. The branch table is bounded
and a failure to allocate preserves root-level behavior.

The canonical native contact path prepares transforms, field samples,
structural determinants and current response bounds once per owner and
tick. It emits independent compact candidate meshes from a conservative
BVH. A mesh returned to Rapier never aliases scratch arrays from another
query. No extra drawing pass or per-frame tree mesh rebuild is needed.
The local-response shader skips hash/texture lookup while there are no
active branch poses; active responses do add shader work.

Reproduction:

```sh
npm test
node tools/build.mjs --test divina-comedia
node tools/posed-vegetation-branch-gpu-proof.mjs
node --import ./tools/test-physics.mjs tools/campaign-branch-response-browser.mjs
node --import ./tools/test-physics.mjs tools/posed-wood-budget.mjs
```

The native browser proof uses trusted menu, movement, camera and spell
inputs, normal saved campaign seed 234890, and read-only authoring
diagnostics to find actual branch targets. Independent CPU comparisons
must include native contact identity, precise geometry and exclusive
energy allocation, not just visual motion. The WebGL transform-feedback
proof is shader/CPU pose parity under real WebGL2; software timing and
query stress do not establish physical GPU FPS.
