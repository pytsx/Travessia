# Neutral Studio / Travessia public capability map (#140)

Baseline audit b848b74b7597678e6d1a19a575d30f26e9ad8a0d. Evidence from package exports, engine/src/index.js and neutral Lab. **P** = present; **~** = partial; **—** = no real neutral authoring/runtime path. Game-scene editing embeds the game; it does not count as a neutral consumer. Internal helpers of a public renderer are grouped by capability. No private game code imported into neutral Lab.

| Public engine contract | Authorship / preview-play / persistence-export | Actual evidence and gap |
|---|---|---|
| defineGame, validateWorld, gameSystems, createWorld/fixedStep, mount/createLoop, scene codec (game/world/core/runtime/scene) | ~ / ~ / ~ | world.js fixed studioSpec; main.js edits game-specific schemas; lab.js fixed host. Need declarative session composition, not another runtime. |
| terrainGrid/support, generateWorld/Steps, noise/random, river valley, ribbonSurface, paths/districts, prefab placement (terrain/world/physics/assets) | ~ / ~ / ~ | world.js relief/seed/amplitude/foundations, fixed 64m grid. No authored extent, biome layers, rivers, paths, prefab batches/vegetation. |
| GLB validation/decode/embedded glTF/instances/animation/LOD/retargeting (assets) | ~ / ~ / ~ | viewport.js/lab.js embedded GLB; no authored collider metadata controls, LOD sets/retarget mapping, animation clip choice; #141. |
| Display/quality/resolution/HDR, atmosphereDome, sceneLighting/daylight/weather/layered fog (graphics) | ~ / ~ / ~ | fixed lab colors and grid before slice; optional outdoor profile adds hour/weather/material color/HDR via real renderer. Need quality, material, terrain texture and full fog profiles. |
| indirect lighting, static/rigid scenery, instances/sectors/pass filters, DepthPyramid/occluder, surfaceEffects/wetFinish/brushTransform (graphics) | — / ~ / — | shared renderer internals, no authored probes, residency/LOD/vegetation wind/footprints/wet materials; #141 in progress. |
| waves/wade/buoyancy/waterSurface, waveTexture, reflection (waves/graphics) | — / — / — | real water in games; no authored water bodies/levels or neutral buoyancy/shore interface. |
| Rapier KCC/rigid bodies, contact/obstacles, terrainPace/mobility, ground/support (character-controller/rigid-bodies/contacts/physics/player/mobility) | ~ / P / ~ | real world.js sim/player.js; solid/dynamic persisted. Fixed extent, shape/mass/joint/material parameters, query traces and vehicle/mount absent. |
| humanCharacter/actors/aquaticActors/outfits, rig/motion/catalog/clip matching, posture, humanoid proportion, quadruped gait/rise, hand poses/spell hands (humans/hand-poses/spell-hands/posture-controller/quadruped-presentation) | ~ / ~ / ~ | actor model/action fields, native rig/motion/outfit; partial catalog, no full pose/gesture/hand/motion choice, aquatic/creature profile/body reaction. #135 timeline. |
| viewmodel/first/third view, followCamera, camera impact/tension/gait, rotateView/capture/moveRelative, keyboard double-tap/controller (humans/graphics/look/player/keyboard-input/gamepad) | ~ / ~ / ~ | movement profiles, V, WASD/Shift/dash, native camera. No authored camera/recoil/tension/reduced-motion or controller mapping/lifecycle; #145. |
| awareness/LOS/steer, createAgentBrain/scheduler/agentIntent, Recast mesh/planner/advanceAgent (awareness/agent-brain/navigation) | — / — / — | actors assigned animation only; no AI. Need editable profile/patrol, actual stimuli, route/LOS diagnostics; #133. |
| interaction definitions/resolver, focus, heldItems/Mount (world-interaction/player/items) | ~ / ~ / ~ | E push real validated fixed tick Rapier. No action authoring/held slots, pickup/drop, articulated mechanisms. #132/#138. |
| AbilityBook/Loadout/Channel, combatEffects, periodicEffects, strike envelope/blade windows, projectile casts (abilities/combat-effects/periodic-effects/strike-envelope/contacts) | ~ / ~ / — | real lab projectile/impulse; no generic effect/action authoring, HP/status/cost/proficiency/cancellation trace; #98/#142. Do not copy magic. |
| streakBatch/instances/pointLightVolumes/environment surface & footfall events (graphics/environment) | — / ~ / — | native projectile visuals; no configurable timing/particle authoring or audio-surface binding. |
| spatialAudio/createAudioCues, weatherAudio/footsteps (acoustics/climate) | — / — / — | neutral audio director/emitter/cue/mixer/cleanup absent; #134. |
| TimedSequence and authored pose timeline/simulation gate (timed-sequence/humans) | — / — / — | neutral scrub/sequence absent; #135 in progress. |
| objectives/createObjectiveRun, rulePorts/gameSystems (game) | — / — / — | game-specific mission editor; no neutral mission/fact host. #139. |
| worldStream/preparation/continuousScenes/sceneTaskQueue (stream/preparation/scene-transition) | — / — / — | single 64m world; no zone authoring, staging inspection/progressive release; #137. |
| monitor/recorder/profiler, simulation/render diagnostics (diagnostics/graphics) | ~ / ~ / — | FPS/contact/projectile/capsule; no capabilities/rule/path/event/resource trace. |
| document versions/history/export (scene/game state snapshots) | ~ / ~ / P | v1 scene, assets/history, self-contained HTML. No generic runtime checkpoint/mission/rule state migration; #145. |
| generic map/radar | — / — / — | editor orbit and game-specific maps only; #146. |

## Delivery slices (same contracts, no extra simulation framework)
1. **Environment**: optional outdoor profile, natural lit terrain geometry, actual atmosphere/sky/weather/HDR. Strict v1 validation, legacy grid default, history/reopen/export, native weather reset. Vigília real consumer. Weather currently presentation only; wet physics, water, vegetation, textured terrain remain gaps.
2. **World/materials**: declarative extent/relief/water/surfaces/prefab vegetation with shared collision/render budget; #141 wind/LOD. Same scene/camera comparison, cleanup.
3. **Player/actors/action catalogue**: full public rigs/actions and profile, camera/input/colliders/pose, real interaction; #132/#135/#145. Assigned animation isn't AI.
4. **Behavior and nav**: authored route + actual obstacle, observer/event memory, shared Recast/intent/LOS trace and bounded scheduler; #133.
5. **Effects/audio/objectives**: shared rule ports, actual commit/cancel/once, cue/emitter lifetime, neutral objective; #98/#134/#139/#142. No duplicate authority or hardcoded powers.
6. **World session/export**: one generic composition boundary, progressive zones and runtime save migration, same host offline; #137/#145/#146. Vigília 256m manifest is not yet executable.

Each slice: version/legacy documents, invalid field rejection/history, native visual/physics evidence, offline export without network/JS/GL errors, no simulated edits to authored document, both maintained games+Studio builds and CI. Same scene/camera/hardware performance; software browser timings not physical FPS. Mark present only after real configurable run or documented non-applicable. Not every low-level implementation helper needs a control.

### Recorte 1 — evidência observada

Em Chromium 141 real via SwiftShader, o mesmo documento Vigília (59 entidades, 7 GLBs) foi aberto no Lab e alternado pelos controles nativos. Capturas do render real na mesma câmera: grade → exterior claro → neblina → chuva/HDR → HTML em 1P → grade legada. Densidade nativa .016 → .052 na neblina e .0285376 na chuva. Pós-processamento efetivamente ativo (não só checkbox), raio de interação e física existentes sem alteração. Passo do relógio 2.4 → 2.416666667 → reset 2.4; export abriu offline, movimento real D, Escape e reabertura, todos os campos e os bytes GLB preservados. Zero erros JS/GL e requests HTTP. 419/419 testes locais e os três builds de teste. Não é FPS de GPU física nem textura de paisagem equivalente à Divina.

O próximo gap de materiais está concretamente em `games/divina-comedia/src/paisagem.js:8–101`: máscaras de trilha/rocha/rampa, mistura de textura, bump, sombras de contato e setores hoje específicos. Extrair opção de material/geração reutilizável por dados/ports antes de expor no Studio; conteúdo/biome continua no jogo. Não copiar shader privado.
