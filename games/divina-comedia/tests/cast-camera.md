# Câmera dos dons — apresentação na liberação real

The Game's accepted paid `castGift` release emits one `{direction,strength,type:'cast'}` into the **existing** transient camera queue. Rejections, cooling down, insufficient mana, canceled charge, and continuing to hold after release emit nothing. Ability ranks and charged versions modulate bounded visual strength; they do not change existing damage/aim/range/targets/recarga/cost or advance gameplay outside the original rules. Actual Brasa flight velocity and accepted Laço/Raio/Dreno targets give direction when available; ritual/radial effects use the authoritative caster heading. Nothing is written into save data.

Divina owns the distinct data profiles (`src/cast-camera.js`), not another solver: Brasa recoils, Geada drops/settles, Laço leans toward its bound target; Alento rises gently, Véu braces, Raio tips upward, Vendaval pushes back, Dreno leans inward/down. The unchanged cosmetic accumulator composes with the stronger fixed-step gameplay hit response and first-person gait; native obstacle sweeps and reduced-motion are unchanged. `cameraImpact=0` disables the common directional layer including these cast effects; it does not change casting or disable the accepted-damage aim condition. Preview poses never call an accepted `castGift`; #117 earned rank release uses `applyGift` without emitting a camera impulse. The existing rank vignette clears the transient queue when entering presentation.

Focused tests exercise all sixteen accepted normal/charged Game casts against the same gameplay with the presentation queue disabled and compare actual actor, projectile, enemy, spell count, cooldown and ability profile. They verify no double emission while holding, denied/canceled inputs and distinct bounded native Three first-person transformations, including reduced motion and overlap with a hit. The browser script exercises six actual Brasa/Geada/Laço cases in a controlled free-mode scene using the real input and spell routines, explicit fixed simulation steps, native renderer, and before/peak/recovered PNGs + JSON; true actor aim/state remains unchanged by camera calls. A reduced-motion real cast emits and consumes the event without any visual displacement. The browser fixture uses synthetic stationary enemies and no unrelated attacks, not a campaign victory or real-hardware performance claim.

```
npm ci
node --import ./tools/test-physics.mjs --test games/divina-comedia/tests/cast-camera.test.mjs
node tools/build.mjs --test divina-comedia
CHROME_BIN=/path/to/chromium SNAP_DIR=/absolute/output node games/divina-comedia/tests/cast-camera-browser.mjs
```
