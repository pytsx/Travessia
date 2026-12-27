# Camera presentation: continuous charge and one-shot impulses

The engine controls the presentation envelope, compositing and camera
collision. The application owns action availability, input, actual progress,
accepted release markers, costs, damage, and the visual profile. No camera
presentation may create a gameplay action, modify the player's input heading,
or infer that a target was hit.

## Charge / continuous action

```js
import { createCameraChargeTension, followCamera } from '@travessia/engine/graphics'
const charge = createCameraChargeTension({
  prime: {pattern:'mixed', cycles:5, maxTranslation:.035, maxRoll:.012,
    minHz:4, maxHz:8, attackRate:22, recoveryRate:36},
})
const tension = charge.update(dt, {
  action: activeActionId, progress: actualProgress,  // normalized 0..1
  enabled: motionPreference, released: acceptedRelease,
})
follow.update(dt, { ...normalCameraInputs, tension })
```

- `pattern`: mixed, lateral, vertical or depth. The principal axis follows
  the declared rhythm; smaller secondary harmonics avoid a mechanical line.
- `cycles`: optional normalized-progress oscillation count (1..16); exact
  count on the principal axis if the action traverses 0→1. During a partial
  progress pause the phase pauses; a sustained full charge and cancellation
  tail use the temporal rhythm. Without cycles, elapsed presentation time
  drives frequency between `minHz` and `maxHz` as progress increases.
- `maxTranslation` and `maxRoll` (metres/radians) bound the amplitude;
  the envelope increases with actual supplied progress.
- `attackRate` / `recoveryRate` (per second) control continuous response,
  never the action's duration. The game owns when and how fast progress moves.
- An accepted release clears tension on that frame. An interrupted same
  action fades quickly; an action switch, unavailable profile, scene reset
  or disabled motion clears it. No synthetic charge for a noncharge action.
- The follow camera combines tension with the existing world impact as one
  bounded displacement in the existing collision/boom sweep. For an aim
  distance it converges to the same aim anchor after displacement; roll does
  not change canonical aim. No extra GPU pass or noise texture.

The game may select a profile by rank/sublevel as part of its own policy; the
charge fraction supplied to the engine remains the actual independent action
progress. The engine knows no ability, weapon, mana or progression rule.

## One-shot / recoil and contact

The existing shared `createCameraImpact(profile).impulse(direction,strength)`
is the one-pulse envelope. Emit once from an accepted action/contact, with
its actual direction and application-configured strength. Multiple pulses
compose in its bounded damped spring. A sword swing or single-button release
does not invent charge; a separately configured impulse can present it.
Do not simulate one-shot feedback through a fake continuous progress timer,
and do not enqueue another pulse when a release already emits its recoil.

## Divina Comédia

`src/charge-camera.js` enumerates the existing eight gifts with charge modes
and distinct profiles. Game.tick/loadout authoritatively advances/denies
charge; the renderer only reads the equipped action, its actual progress,
and the accepted release/availability. Sword secondary is guard. Rank
vignettes, scene changes and reduced motion clear the continuous envelope.
No spell cost/cooldown/damage/projectile/threshold, native gesture or effect
has changed. Other games can opt in with their own configuration.

Validation: `node --import ./tools/test-physics.mjs --test tests/camera-tension.test.mjs tests/camera-impact.test.mjs games/divina-comedia/tests/charge-camera.test.mjs games/divina-comedia/tests/cast-camera.test.mjs games/divina-comedia/tests/strong-hit-aim.test.mjs`
covers eight real Game charge/cancel/normal releases, unavailable actions,
switch/disabled, precise routing/cycles, aim alignment and obstacles,
existing accepted hit/recoil/earned release behavior.

Optional native browser A/B proof (manual, does not add another CI browser
session): compile `node tools/build.mjs --test divina-comedia`, then use
`CHROME_BIN` for the available Chromium and run
`node games/divina-comedia/tests/charge-camera-browser.mjs`. The proof samples
Brasa/Geada from actual 60 Hz Game.tick, compares the same accepted authority
fields with/without camera charge and writes frames/metrics to
`SNAP_DIR` (default `dist/charge-camera-proof`).
