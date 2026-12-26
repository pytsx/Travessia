# Seven physical campaign connections · Selva Escura through Empíreo

The **normal original campaign** declares seven physical connections between all eight real original regions, after their existing mission gates, in production and test builds. This is not the synthetic `bridgePrototype=1` mode. Free exploration, authored Studio campaigns/scenes and the final Empíreo ending are unchanged.

```sh
npm ci
npm run test:divina
node tools/build.mjs --test divina-comedia
CHROME_BIN=/absolute/path/to/chrome SNAP_DIR=/absolute/output \
  node games/divina-comedia/tests/campaign-bridge-browser.mjs
CHROME_BIN=/absolute/path/to/chrome SNAP_DIR=/absolute/output \
  node games/divina-comedia/tests/campaign-bridge-checkpoint-browser.mjs
CHROME_BIN=/absolute/path/to/chrome SNAP_DIR=/absolute/output \
  node games/divina-comedia/tests/all-bridges-browser.mjs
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
Repeat for each actual regional exit. Pressing E at an arch does not open a portal; the HUD shows walking instructions. Caronte’s boat must be disembarked, and the original farewell v10 must finish or be explicitly skipped at Sete Marcas before walking further. The ending remains unchanged.

## Design

- Game declares all seven links and reserved encounters; the reusable engine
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
  protagonist, camera, input state and current ability resources are
  retained; the travelling guide is retained when the original role is the same
  and changes to the real new guide at the original narrative boundary, including the exact live AbilityBook and its in-flight visit-local
  paid-cast practice token registry. A regression proves an accepted token
  can contribute one true rank change after arrival, never twice. Each destination introduction plays its actual two voice lines
  in-world rather than switching camera to a cutscene.
- Intermediate chapters compose both bounded mouth cuts from the canonical
  terrain cache. The next link attaches to the exact resident scene without
  rebuilding the destination or resetting actor/camera/input. All seven IDs
  and encounter IDs are distinct; local stationary NPCs do not travel.
- The original v10 farewell runs on approach to the physical gate and saves
  a one-time acknowledgement before the player can walk through; existing
  moral choices, Caronte's boat and source mission predicates remain required.
  Rank vignette/pause/death cannot trigger a rebase or commit in the same tick.

| Link | Reserved native encounters |
|---|---|
| Selva → Aqueronte | guarda, arauto |
| Aqueronte → Vendaval | guarda, arauto |
| Vendaval → Cócito | arauto, guarda |
| Cócito → Sete Marcas | guarda, arauto |
| Sete Marcas → Éden | guarda, loba |
| Éden → Esferas | loba, onça |
| Esferas → Empíreo | arauto, guarda |

## Evidence and limitations

Native tests now include all 7 connections and a second Selva seed, actual native round-trip capsule movement (5,306–5,361 fixed ticks, max observed 0.070011m step), all narrative and chapter adoption gates, stable adapted terrain identity, and repeated shader/material ownership transfer across two daylight rigs.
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

The first connection was accepted on the user's machine. The remaining six use the same approved visual language. All six additional actual menu/Chromium journeys passed independently from original completed-mission saves: each physically approached the exit, won both live encounters, reached its actual next chapter without a loading screen, preserved player/camera/AbilityBook, and observed zero camera displacement at origin rebase. The Sete Marcas approach used one ordinary keyboard jump on its existing steep slope, then acknowledged the real v10 farewell once and changed to Beatriz; the last link changed to Bernardo. The native harness uses a fresh Chromium process per region to bound software-renderer resources (`BRIDGE_CASES=1,2,...,6`, default all 7). Earlier first three new links used the prior equivalent route build, last three including both guide switches used the final corrected fog/resource-life-cycle build. These are independent actual completed-mission checkpoints, not a full uninterrupted eight-chapter playthrough or a GPU/FPS claim. GPU performance/appearance of the six new passages remains subject to the user's hardware review.

Use `BRIDGE_CASE=4` with the checkpoint browser script to exercise the persisted farewell, death/retry and reload path on Sete Marcas; default is the original first-link checkpoint proof.
