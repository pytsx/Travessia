# Physical properties (neutral Studio)

Optional authored entity field `rigidProperties` v1 exposes the existing Rapier rigid-body native material and mass settings. It is not a PBR visual material, character movement speed, foundation, or a second simulation. Example:

```json
{"version":1,"mass":4,"friction":0.2,"restitution":0.15}
```

- Supported entities: solid block and sphere. Friction/restitution range 0–1; mass (kg) 0.01–100 is only for dynamic bodies. Other kinds and disconnected collision are rejected. Non-finite numbers, unknown fields, versions other than 1, and empty explicit records are rejected before history. A field can be cleared; clearing the last override removes the property, without migrating legacy JSON. Turning off collision or making a mass-authored block static requires explicitly clearing the incompatible override; invalid toggles are rejected without losing edits.
- `compileRigidProperties` forwards only authored overrides to the existing `rigidWorld.add` contract. Without the optional field, the exact existing host defaults remain: block mass scale³, sphere mass 1; existing engine friction/restitution defaults, geometry, CCD, kinematic support, rotation constraints, terrain physics and contact combination rules remain unchanged.
- Mass changes physical impulse response, not the player capsule. Friction acts through actual native contacts. Restitution uses the existing minimum combination rule: both interacting colliders need restitution; ground intentionally has zero. No claim of ground bounce. Streamed restore reuses the same authored definition and captured native state, not another scheduler.
- The modular inspector uses existing document history and selection identity, no runtime state persistence. Physical properties are saved and embedded by the existing scene codec/export; actual Play uses the same `simulate` function. Read-only native interaction HUD is the acceptance oracle, not a synthetic simulation.

Focused contract and Rapier tests: `node --import ./tools/test-physics.mjs --test tests/studio-rigid-properties*.test.mjs`. Native production acceptance: build existing Studio and `node tools/studio-rigid-properties-browser.mjs` with `CHROME_BIN` pointing to actual Chromium. The browser test exercises visible edit/clear/invalid/static toggle/undo/save/reopen, true E push, unchanged authored data and standalone offline export. Exact browser and official CI evidence remain pending until executed. No game-specific content or changes to required CI.
