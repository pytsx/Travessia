# Guarda Dízimo — experimental dry-land pilot, not production activation

Historical #300 remains the reproducible earlier #298 integration. This successor source snapshot is stacked on #321 (33e081272aa5b3d61eec1374560837679ae37592), including final Max #306, read-only adoption #313 and monotonic pose clock #314 through #317. It keeps the already tested host implementation (explicit query, selected id0 in free Aqueronte, id100 in campaign Aqueronte), existing rig, ordinary paid Brasa/contact and all ordinary actor behavior when disabled. The pilot refuses acquisition in active connections, inappropriate/distant poses and unsafe terrain as in the prior experiment. There is no global activation or new balance table.

## Playable artifact and reproduction
The independently tested previous-base HTML is named Divina-Comedia-Dizimo-Experimental-Seco.html; SHA256 d5299521df4916ea21a7f1c344b26f89b156f90d375c882da9794dd552b964d5 (51,472,305 bytes). Use Chrome/Edge, append `?dizimo-body=1` to the local file URL, choose Modo livre → Aqueronte. Without query it is ordinary play. Normal production build does not expose this flag.

This source refresh preserves the exact tested host source and #321 response on the newer source base. It intentionally retains newer main's intervening river/scene/HUD and support-footprint changes; it is not a byte-identical rebuild of the delivered HTML. Focused tests on the refreshed source passed 10/10 (selected-only dispatch, native host move/adoption and sampled clock). A new browser regression is required before treating the refreshed build as playable evidence.

From repo root:
```sh
npm ci
node tools/build.mjs --test divina-comedia
node --import ./tools/test-physics.mjs --test --test-concurrency=1 tests/body-host-resolved.test.mjs tests/character-adoption.test.mjs tests/pose-clock.test.mjs games/divina-comedia/tests/dizimo-pilot.test.mjs
DIZIMO_PILOT_ONLY=1 DIZIMO_CASE=drySame node games/divina-comedia/tests/dizimo-brasa-browser.mjs
DIZIMO_PILOT_ONLY=1 DIZIMO_CASE=drySeed node games/divina-comedia/tests/dizimo-brasa-browser.mjs
DIZIMO_PILOT_ONLY=1 DIZIMO_CASE=lateDrySame node games/divina-comedia/tests/dizimo-brasa-browser.mjs
node games/divina-comedia/tests/dizimo-bridge-acquisition-diagnostic.mjs
node games/divina-comedia/tests/dizimo-death-browser.mjs
```
Set CHROME_BIN if required; use SNAP_DIR for independent receipts, never reuse a stale build.

## Native evidence from exact delivered experimental HTML (prior main base)
Actual ordinary paid launch cost12, damage36, cooldown .4s; actor HP90→54. Native Rapier articulated lease takes 14 joints, single read-only adoption returns to KCC, no concurrent movement, no secondary damage. Selected free cases returned/marched at 440/489, 461/510 and 445/494, no water during physical phase. Real campaign bridge then guard id100: controlled443, one accepted adoption444, movement493 (~2.448m/s), depth0, max native movement+probe per tick1. Terminal after three paid launches: exactly one kill, no assist, 14→0 joints and no revival. Exact response correction and measured baseline are in handoff/CAMPAIGN-SEEK.md.

## Remaining blockers
Water remains unsupported: a falling body entering water can fail to return to locomotion. This snapshot neither integrates optional fluid/admission (#326) nor adds a blocked-adoption retry/shore locomotion policy. Do not use it as evidence of swimming, safe recovery on submerged terrain, or general readiness. Do not activate all guards or remove the test query. No merge requested; retain draft until native reproof and water lifecycle are resolved.
