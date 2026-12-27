# Camera effects composition (#136)
The host maintains its own accepted event authority, base body heading and
simulation clock. The engine accepts an explicit consequence magnitude and
reference unit, converts actual travel or source position to a bounded impulse,
then optionally computes a temporary aiming condition from an accepted sample.
It never moves a body, emits a projectile, awards damage, or advances the
simulation in the render clock.

* `acceptedImpactImpulse`: accepted magnitude and explicit profile, no spell,
  damage type, effect, or game data known to the engine.
* `acceptedImpactEvent`: immutable direction, normalized strength, explicit pose
  snapshot and actual point when known, otherwise labelled pose fallback. No
  fabricated hitpoint and no live actor reference.
* `impactAim`: optional effective heading/roll from an accepted spring sample.
  Caller applies the same heading to targeting and rendering; base heading is
  not overwritten. Directionless consequences do not invent a direction.
* `createComposedCameraImpact`: cosmetic spring advanced by render dt; accepted
  spring advanced only by the host's simulation dt. Sum in metres and smoothly
  bound, retain aim lock in reduced motion. Follow camera still owns obstacle
  sweep and final pose.
* `createContactCameraImpact`: stable native controller contact IDs; one pulse
  per contiguous observed contact, bounded by the host camera profile, no
  second contact query or physics integration. Clear/reset at scene/focus loss.

Divina uses the same accepted/cosmetic numbers and existing hit, cast, charge
and recoil profiles. Studio uses its actual controller collider callback and
translation-only profile (10 cm maximum; no rotation, no aim drift); the approved
A/B presentation is enabled by default with `?contactCamera=0` diagnostic
opt-out, and OS reduced-motion preference disables it. Real input path matched
exactly across both versions. Body/collider resolution, saved world and
projectile authority remain unchanged.

The terrain gait profiles shown below are a separately approved visual
increment. A distinct sword-release pulse remains separate from this accepted
impact contract. No terrain/gesture authoring or virtual collision
classification is assumed.

Native proof: `CHROME_BIN=<chromium> node tools/studio-camera-contact-browser.mjs`
uses a standalone exact Studio source bundle with observation-only camera pose
snapshot and trusted double-tap input. Same authored static block, seed, input
and fixed-step camera sample clock for default/opt-out/reduced. The approved
actor collision A/B had identical body paths; the subsequent block comparison
measured 7.56 cm camera pulse, under 0.045 mm body variance across browser
processes, 0 quaternion difference, and under 0.046 mm camera discrepancy
with OS reduced motion. Same-process native unit test requires exact body
state equality.

## Surface-dependent gait (approved presentation)

`createCameraGait({surfaceProfiles, surfaceResponse})` accepts neutral,
bounded material modifiers (`bob`, `lateral`, `inertia`, `settle`, `shape`).
An actual accepted footfall material is supplied to update; unknown material
uses 1.0. Profiles smoothly converge at the render clock, but the phase stays
the same actual contact clock used by sound and footprints. Shaping the same
wave changes the firmness and duration of a step, never the cadence, time,
root speed or simulation. Bounds remain 10 cm vertical, 7.5 cm lateral,
2.5 cm longitudinal and existing rotation limits. Reset/reduced motion clears
the presentation state. Without profiles this is the existing camera.

Divina consumes the material returned by its existing environment reaction,
including soil→mud under actual wetness and stone. These three profiles were
approved in the native A/B; ice, water and any unknown material remain neutral.
No material is invented based on color. Studio's current visual ground does not publish a
surface material/contact contract, so its default contact camera is unchanged;
no synthetic second footstep clock is added. Divina defaults to the approved
profile. The test build accepts `?cameraSurface=0` for the unmodified baseline;
production respects the existing motion setting/first-person gate.
Native A/B takes a real Divina scene through fixed-step Game tick and View,
with its existing terrain/weather classifier, same seed and input in each
surface comparison. No replacement surface callback or default art change.

### Ground attitude (generic opt-in capability; Divina default)

`characterWorld.step(body,dt,{onSupport})` reports a read-only outward native
support normal or null. Grounded downhill snap may have no computed collision:
the optional observer queries the final capsule, same native world, down within
snap + controller offset; if its initial overlapping-edge normal is not
walkable, fall back to an actual upward collision already accepted by the
KCC (preferring the same collider). No movement, collider mutation or height derivative.
It runs only when requested, never for NPCs automatically. The host must clear
its observation on map/controller replacement and not use it for authority.

`createCameraSlope` in graphics projects the normal into camera-horizontal
forward/right axes; continuous 0.015 rad dead zone rejects tiny capsule/triangle
noise. Proportional pitch/roll gains .65/.8, stationary .35, reaching full gain
at walk pace, capped 20°/22.5°. Existing ground gait coefficients remain intact.
The render-clock response is exponential (9/s on support, 12/s recovery).
Unknown/airborne relax to zero; reduced motion and 3P reset instantly.
`followCamera` composes slope orientation after all existing translation sweeps
and aim convergence, exposes the actual effective aim's projection
(`presentationAim`) so a host can move a reticle without feeding pitch or roll
back into combat, look, physics, collision or controls. Divina enables the profile on its real character support; other hosts opt in.
Test-only `?cameraSlope=0` is the exact baseline for A/B. The 10m aim reference
is the existing follow-camera convergence distance, not a promise of universal
hitpoint for variable-depth targets.

### Travessia Studio · suporte de terreno
O Play e o HTML publicado do Studio agora encaminham o resultado nativo de
`characterController.step(...,{onSupport})`, inclusive nas trajetórias de
esquiva, rio e setores residentes. `createCameraSlope` e `followCamera` são os
mesmos da Divina; o host não calcula gradiente de altura. A edição orbital e a
3P não recebem inclinação. A preferência de movimento/redução do sistema
desativa a apresentação. O getter genérico `presentationDirection` expõe o
raio exato imediatamente antes da inclinação; o Studio mantém seu disparo
anterior e projeta a mira pela própria câmera. Não muda posição, entrada,
colisão, animação, ponto inicial, documento ou exportador.
A prova nativa em colinas autoradas seed42/amplitude8 mediu 5.09° em repouso
e pico 20.35° caminhando, com 120 amostras de mira invariantes e corpos A/B
idênticos. Na costura plana nativa existe ruído preexistente (pico ~0.89°,
zero após assentamento); o teste verifica limite .02 rad e recuperação,
sem mudar o KCC. O script `tools/studio-camera-slope-browser.mjs` verifica
Play real, POV, movimento reduzido e HTML exportado offline.
