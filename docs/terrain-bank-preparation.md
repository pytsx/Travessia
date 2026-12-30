# Native terrain bank preparation: reuse immutable column samples

The existing native river defines signed bank distance exactly as
`Math.abs(z-river(x))-radius(x)`. Both x-only functions include multiple
noise/trigonometric evaluations. Normal campaign terrain has 193×193 vertices;
the material mask previously recalculated these values for every vertex,
then the water-bed receiver recalculated them on the same grid for Selva,
Aqueronte and Jardim. These are real preparation stages, distinct from the
already optimized water geometry and PBR worker. No new terrain, field,
shader, render pass, culling or physics logic is introduced.

The engine's immutable native bank owns a private separability token. The
bounded construction cache is used only by the native campaign's terrain
material-mask and bed-depth preparation; arbitrary or replaced callbacks
retain their exact original invocation semantics. A callback copied by
reference retains its original native contract; a wrapper does not.
At a 193-column grid at most 193 entries exist. After the cap, uncommon
arbitrary coordinates use the native bank directly rather than growing the
cache. No global cache, persistent resource, per-frame new operation, or
change to the progressive yield schedule. Continuation patches retain their
original custom bank port. Existing physical terrain and height edits retain
the same material, normals, positions and collision logic.

CPU proof: all eight actual authored chapters mounted through
`soilSteps`, with original per-vertex callback versus the new native token.
All geometry attributes (including deposit and signed bed depth where
present), indices, bounds, draw ranges, mesh names and material program keys
matched exactly. The capped cache's direct/fallback calls are tested across
all eight native fields; an ordinary stateful callback is never cached.

Reproduce on the real CPU construction entry point:

```sh
node --import ./tools/test-physics.mjs --test games/divina-comedia/tests/terrain-bank-preparation.test.mjs
node --import ./tools/test-physics.mjs tools/terrain-bank-preparation-benchmark.mjs
```

The benchmark alternates eight pairs per chapter (seeds 234890–234895,
quality 0, generated material) on the same Game and actual progressive
stage probe. Its forwarding control deliberately has no column token and
invokes the old bank for each vertex; it adds one ordinary JS forwarding
call. This is CPU elapsed construction, not GPU timing, not native runtime
FPS. The observed paired median total soil-construction savings were 12.59,
5.52, 3.90 and 3.71 ms for Selva, Aqueronte, Vendaval and Jardim respectively.
The bed-depth stage p50 was 6.26→3.14, 8.54→2.88 and 7.52→2.76 ms in the
three relevant regions. The terrain-grid p50 was 34.97→27.05, 30.19→30.66,
26.36→20.42 and 28.67→24.54 ms. Tail results varied; Aqueronte total p95
increased and Vendaval maximum-slice paired median slightly worsened.
No universally better p95 or frame budget is claimed. This optimization
does not address the remaining larger synchronous PBR/continuation mounts
or driver stalls. The native bridge journey and hardware profiling remain
necessary before promoting a performance claim.
