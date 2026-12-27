# Optical visibility profiles

`atmosphereVisibilityProfile({distance,transmittance,color,horizon,layer})` configures a temporary optical visibility envelope; `layer` optionally describes `{near,height,variation,frequency,far}`. `distance` and `near` are world metres, `height` is the vertical decay length, `variation` is a bounded density multiplier and `frequency` controls smooth spatial changes and `far` is the mandatory fully obscured range (defaults to 1.35× distance). This is a deterministic analytic approximation, not volumetric ray marching or a simulation of wind.

`enableLayeredAtmosphere(scene)` prepares standard fog-aware materials, and the existing daylight collection also binds newly visible materials in enabled scenes. For scenes without daylight, call enable during construction/resource attachment (the first active layer automatically enables existing materials). Standard Three Fog/FogExp2 behaviour is retained when the layer is inactive. The layer computes radial distance from the rendered eye, a smooth world-space midpoint height and two low-frequency bounded density terms; far rays saturate and sky/explicit horizon participants agree on tint. Additive glow loses energy instead of adding a second fog tint. Water uses the same optical factor, preserving its reflection path. Existing HDR resolve attenuates only distant ambient occlusion in the active envelope, so occlusion cannot redraw distant foliage into already scattered fog.

`withAtmosphereVisibility(scene,profile,amount,render,{heightOrigin,time,worldOffset})` is synchronous, scoped and nestable. Supply a ground-relative world height and a presentation/environment clock; render and restore in the same callback. No texture allocation, extra pass, raymarch or process-wide material chunk replacement; ordinary weather and unrelated scenes remain unchanged. Preview profiles do not change the simulation, physics or permanent weather. The pixel fixture compares native depth fog to both dense and medium layered profiles, including exact restoration and differential attenuation at equal depth. Actual GPU time depends on hardware and coverage; no universal FPS claim.

## Shared consumer lifecycle

Use `configureSceneAtmosphere(scene,{color,density|near/far,layer})` when creating a scene (the lighting pipeline does this automatically). The optional persistent policy `{height,variation,frequency,strength,clear}` keeps the original linear or exponential weather visibility as its calibration; `strength` determines the amount of optical variation. Update native climate parameters with `updateSceneAtmosphere(scene,{color,density,near,far,heightOrigin,time,worldOffset})`. `Display.present` applies the declared policy around the entire real world/HDR render and restores the native weather exactly. Direct legacy scenes without an optical policy keep their original native fog. The renderer also respects a more specific transient scope already active (e.g. rank presentation).

`setSceneAtmosphereEnvelope(scene,profile,amount)` adds an explicit temporary transition while keeping weather state authoritative. It continuously interpolates optical density and profile attributes; the bridge uses this instead of separate per-game sky/tint/fog mutations. `sceneAtmosphereDensity(scene)` lets existing vegetation LOD use effective distance without leaving fog permanently changed. A world-offset vector keeps the optical field continuous when a streamed region rebases its local coordinates; it does not move render or physics objects. No new scene pass. Actor/world physics, weather clock, save data and camera are not changed. Studio uses its existing clear editing range and common optical shader for world objects; the nonphysical grid, transform gizmo and selection marker remain usable editor guides, not climate geometry.

Consumer policies: Divina normal weather preserves the eight region densities/palettes with mild world variation; rank/bridge remain separate authored envelopes. Titanic retains ocean weather/night colour and long exponential range, with water and reflection on the same scope. Studio retains 43–105m editor overview. The browser proof records real next-frame native fallback and optical snapshots, scope restoration and GL errors; it is not a GPU FPS benchmark.

## HDR fog composition

The direct Three.js presentation composes native fog after its sRGB output
transfer; a linear HDR target ordinarily mixes the same colours in a
different domain, producing much lighter/cooler mid-distance surfaces.
Choose `configureSceneAtmosphere(scene,{...,hdrFogComposition:'display'})`
to preserve the direct scene's authored fog appearance within HDR. Ordinary
and layered native fog share their exact existing optical factor, interpolate
in the display transfer domain, then decode into linear HDR before exposure,
bloom, AO/TAA and the finish. The default `'linear'` preserves prior behaviour
for consumers absent this policy. Native scene materials are bound by the
existing scene lighting/atmosphere material pipeline; unconfigured scenes
remain unchanged. Exact HDR scene/target scoping excludes reflection, direct
output, first-person overlay and additive effects. Custom water, sky and
ShaderMaterial fog retain their existing authored semantics; no new
renderer, texture, framebuffer, pass or lighting algorithm is introduced.

Divina declares the display-domain policy for all campaign regions. Native
fixed seed 234890 riverbank proof (actual same two resident actors, camera,
weather and HDR): rain bank mean luminance OFF/current ON/revised ON
74.90/121.94/93.45 (8-bit), colour B−R 2.13/30.80/6.61; clear 52.16/98.20/61.64,
storm 73.32/108.92/91.55. Both resident local contrasts improved in all
three climates. Unlayered native fog repeats the same transfer-domain effect.
All native A/B cases preserve exact AO/depth/cutout metadata, native main
draw sequences, physical weather, and actor state; zero GL/network errors.
The actual configured product default independently matched the approved
experimental fog output with RGB MAE .032/255 (max channel 1) on rain,
consistent with minor exposure-meter rounding. This is offline software
render evidence, not hardware FPS. Cutout temporal edge stability is
a separate experiment, excluded from this product change.

Reproduce: `node tools/build.mjs --test divina-comedia && node
games/divina-comedia/tests/hdr-rain-river-browser.mjs`.
