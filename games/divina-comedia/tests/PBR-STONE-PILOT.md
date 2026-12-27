# Selva test-only architectural stone material A/B

This study does not replace any shipped material. The `lab.stonePilot`
entry exists only in a `__TEST__` build; the production bundle excludes
the pilot. The module borrows only the dedicated architecture Phong
material of Selva (not terrain, vegetation, armor, lights or effects),
applies the existing engine PBR recipe/pool and restores every original
material before releasing all three owned maps.

## Existing material path
- `arte.js`: color-keyed Phong cache; `alloy` for metal; local stone and
  clothing atlases (cloth/leather/steel/brass), diffuse and bump.
- `paisagem.js`, `engine/src/terrain-surface.js`: native Phong terrain
  material with 3-layer blend, mask/shadow/contact tint, bump and weather
  finish. Existing shared PolyHaven CC0 terrain textures. It is not
  equivalent to a single generic PBR preset; no terrain replacement.
- `cenarios.js`: dedicated architecture Phong material with local stone
  atlas. Pilot changes exactly this one material in chapter I; geometry,
  instancing, shadow flags, physics and mission remain unchanged.

Production ownership must be addressed before any default adoption:
`disposeSteps` currently collects material.map only, not normal/ORM
maps. The generic public material pool owns those maps and its lease
must be released at the correct lifecycle seam, on all scene/streaming
disposal paths, not via one-off per-game cleanup. This test restores
stock references before pool release, so it needs no production lifecycle
patch.

## Reproduce
```sh
node --test games/divina-comedia/tests/pbr-stone-pilot.test.mjs tests/pbr-surfaces.test.mjs
node tools/build.mjs divina-comedia
node tools/build.mjs --test divina-comedia
CHROME_BIN=/path/to/chrome node games/divina-comedia/tests/pbr-stone-browser.mjs --film
```

Native test opens actual Divina offline, chapter I free mode, seed
234890, quality 1, HDR on. Same scene is frozen at the same simulation
state, native camera takes two exact scenic views and 18 matching camera
positions per variant. These are test camera viewpoints, not gameplay
teleports. No second renderer, no network, no music. The capture is a
visual comparison, not an actual frame-rate benchmark.

Final darker, rougher calibration: 5 native draw groups, 41/29 visible
instances; both material variants 57/56 draw calls and 84,881/72,226
triangles in the two views, 86 geometries. Native texture count 42→45→42
and program count 56→57→56. Pool allocation 1,048,572 bytes for three
RGBA8 mip chains (theoretical, excluding driver), returned zero after
restore/release. Initial generation 67.6ms on the cloud CPU/browser.
Eight warmed JS submission samples per view, median ~2.15→3.4ms wide,
2.45→2.05ms detail: small uncontrolled software-renderer sample, not
GPU time or FPS. All state snapshots and paired camera matrices match;
no GL, console or network errors. The 36 actual captured motion frames
are shown in a silent six-second comparison, with repeated frames for
playback; no artificial interpolation. Initial lighter recipe was visibly
too bright in this atmosphere. The dark PBR maintains the mood better,
but the original atlas remains more visibly textured in this comparison.
Visual approval is required before considering any permanent change.
