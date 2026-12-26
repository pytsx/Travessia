# First real campaign connection: Selva Escura → Aqueronte

The **normal original campaign** now connects the actual Selva exit to
Aqueronte after its existing mission gate, in production and test builds.
It is not the synthetic `bridgePrototype=1` mode. Free exploration, authored
Studio campaigns/scenes and the remaining region transitions are unchanged.
Do not call all eight chapters connected.

```sh
npm ci
npm run test:divina
node tools/build.mjs --test divina-comedia
CHROME_BIN=/absolute/path/to/chrome SNAP_DIR=/absolute/output \
  node games/divina-comedia/tests/campaign-bridge-browser.mjs
CHROME_BIN=/absolute/path/to/chrome SNAP_DIR=/absolute/output \
  node games/divina-comedia/tests/campaign-bridge-checkpoint-browser.mjs
node tools/build.mjs divina-comedia
CHROME_BIN=/absolute/path/to/chrome \
  node games/divina-comedia/tests/campaign-bridge-production-browser.mjs
```

Build production with `node tools/build.mjs divina-comedia` and open
`dist/index.html`, or the existing test build without a URL query. Start
the **normal Campanha**. Complete the three faróis and Fome da Loba; the
visible physical gate opens. Walk through the existing central arch (no E),
follow the curved stone span through rain/mist, defeat its two reserved
native shadows, then walk onto the real Aqueronte map. E interaction, spell
book, movement, camera and combat remain the existing application methods.
Other chapter transitions still use their old behavior. Pressing E at the
first arch no longer opens a portal; the HUD shows walking instructions.

## Design

- Game declares the first link and reserved encounters; the reusable engine
  owns continuous zone activation, bounded prefetch, actor-footing retention,
  fail-closed native collider preparation and single daylight-material
  ownership. A generic ribbon provides the exact same walkable triangles to
  graphics and native Rapier.
- Source and destination remain real seeded game maps. The only terrain
  adaptation is a bounded cut through their otherwise steep 72m rims. The
  original mission locations, boat, Caronte and regional trial remain intact.
  The approximately 127.55m curved span runs between the rims; both approaches
  also retain their original terrain outside the narrow road cut.
- Physics uses a single global coordinate frame while crossing. Rendering
  re-expresses the local origin in dense mist to retain the original regions'
  authored local-coordinate weather, terrain, landmarks and lighting. All
  actors, the camera, effect positions and the identical bridge geometry are
  translated together; the player's absolute position never changes in that
  operation. Before arrival the source stage is kept available for reverse
  traversal. After arrival the source native resources are released, and a
  nearest bridge section remains as the destination horizon silhouette;
  collision is no longer available behind the completed chapter's normal
  playable boundary. Return to previous chapters is not yet a campaign feature.
- The destination's actual terrain/scenery and actor pool are staged during
  the initial load, without priming an entire second reflective GPU scene.
  Original region resources are swapped in dense mist. Actual GPU compile
  cost on first arrival, and visual details, still require hardware profiling.
- Checkpoint records bind to both terrain seeds and two stable encounter IDs.
  A cleared gate can never be restored with either encounter still missing.
  Ordinary bridge reload preserves bounded health/mana/energy, equip and
  remaining cooldowns at a safe checkpoint; held input is never replayed.
  Death follows the game's existing full health restart policy. Chapter and
  unlocked gifts advance exactly once at the actual arrival. The real
  protagonist, camera, guide, input state and current ability resources are
  retained, including the exact live AbilityBook and its in-flight visit-local
  paid-cast practice token registry. A regression proves an accepted token
  can contribute one true rank change after arrival, never twice. The Aqueronte introduction plays its actual two voice lines
  in-world rather than switching camera to a cutscene.
- The remaining six links should declare their own mouths, geographic
  transforms, authored intermediary environment, reserved encounter identity,
  destination progression and checkpoint. Preserve special departure films,
  moral choices and region-specific passage requirements; do not blindly
  replace them all with an identical bridge or remove existing story conditions.

## Evidence and limitations

Native tests: **287/287** shared engine + Divina initially verified after enabling the normal walk-through; the additional native locked-gate capsule regression also passed,
including both real seeds' native terrain/bridge round trips (5,306 fixed ticks
each, max observed 0.07001m step), real chapter adoption preserving state,
and repeated shader/material ownership transfer across two daylight rigs.
Production invariants remain tested in the default build paths.

Optionally set SEAM_FRAMES=/absolute/output for a continuous sequence of actual
renderer samples across the origin change at five samples per simulation
second. This is an offline deterministic capture, not a runtime FPS measure.

The Chromium test begins with the real persisted completed-Selva mission
checkpoint (it does **not** claim to replay the Selva boss in this browser).
It walks from its original start to the existing gate, walks through the actual
mission-conditioned arch without E, crosses the bridge, defeats both actual native enemies and
reaches the actual Aqueronte. It asserts same Game/player/camera identity,
automatic entry only at the central arch after mission completion, maximum physical displacement <0.42m/fixed tick, exactly zero camera origin
jump, both encounter IDs, exactly one arrival, chapter 1, and no loading
screen or browser/GL error. The final local native proof observed 100HP,
max 0.12985m physical step, camera rebase delta 0, and source/bridge release.
It saves actual renderer captures in both first and third person, including
the real Aqueronte arrival; HUD composition is not included in these raw
canvas readbacks. This is software Chromium at low quality, not a FPS claim.
The browser fixture freezes automatic rAF only after real loading and drives
actual fixed-step input and rendering, never forcing actor coordinates or HP.
Preliminary compositor screenshot crashes and a duplicate cross-scene
daylight shader hook were detected; the latter is corrected with a focused
native engine ownership test.

A separate actual browser proof restores a valid persisted low-health entry
checkpoint with no defeated bridge enemies, then suffers genuine combat
death, presses the original retry modal button, and verifies normal health
restoration and exactly one persisted death. It wins the real reserved
encounters, reads the browser's persisted cleared save, performs page
navigation/reload and resumes it; both IDs remain defeated, no kill/assist
is counted again, and actual Aqueronte is committed once. Observed death
at 795 fixed ticks, one death persisted, final 92.9HP; actual renderer image
after the native six-second fog fade shows the real boat, river, braziers
and red Aqueronte landscape. No JS/GL errors.

Still pending: actual hardware smoothness and appearance on the user's
machine, final art review, and the other six connections. Keep this branch
experimental until the first-link acceptance criteria are reviewed.
