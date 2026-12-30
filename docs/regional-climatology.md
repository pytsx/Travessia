# Regional climatology (opt-in, recipe v1)

Climatology describes **long-term environmental suitability**, not the currently rendered weather or measured climate records. Its four dimensionless 0–1 indices are `humidity`, `precipitation` (potential for more frequent/stronger automatic precipitation), `temperature`, and `exposure` (long-term exposed habitat tendency; not actual terrain occlusion or wind speed). No unit conversion to Celsius, millimetres/year or hours of sunlight is implied. The game's existing solar clock, manual weather controls, pressure-driven moving weather, soil state, and Atlas remain their own authorities.

```js
const climatology={version:1,seed:1024,scaleM:650,originX:0,originZ:0,
 humidity:[.70,.15],precipitation:[.78,.12],temperature:[.50,.20],exposure:[.40,.15]}
```

Each pair is `[center, variation]`; variation must keep the possible field in 0–1. `scaleM` is the coarse spatial scale (64–1,000,000 m). Shared seeded low-frequency noise correlates humidity and precipitation; temperature and exposure have separate seeded channels. `createRegionalClimatology(climatology).sampleAt(worldX,worldZ)` is a pure immutable-config sampler, independent of tick, observer and region ownership. `.local.sampleAt(localX,localZ)` applies only the recipe's region origin. Every adjacent region of the same logical world must reuse the same profile and seed, changing only origin; changing centers independently would create an authored seam. The profile should be stored in the world/project recipe, not weather checkpoint state.

## Generation order and habitat

1. Select or generate climatology from world seed before selecting terrain/material/vegetation recipes. The public sampler can be used before `generateWorld` to select existing biome/terrain recipes or author parameters informed by regional normals. No automatic terrain deformation, erosion or biome substitution is done by v1.
2. Put that same JSON recipe in `spec.climatology`. The existing `generateWorld` compiles the sampler before terrain generation, exposes `field.climatology` to preparation and placement, and optionally filters existing generic vegetation candidates through `spec.vegetation.habitat`, e.g. `{humidity:[.45,1],precipitation:[.55,1]}`. Candidate RNG remains unchanged: habitat is a subset of the original locations and yaws, not a reroll. Omit `habitat` for unchanged placement. Habitat describes suitability, not weather effects on living plants.
3. Construct `worldClimate(spec,{spatial:{seed,frontProfile:'air-mass-v2',cell:26,sky:true}})` with the same recipe. A single weather field is required by the opt-in recipe; its origin must match. Existing direct meteorology callers may likewise supply the validated recipe and aligned origin. There is no duplicate precipitation model, renderer, HUD or Atlas.

For a moss material or vegetation colonization, `field.climatology?.sampleAt(x,z)` is the **local static** profile. Combine long-term humidity, precipitation, and temperature with actual host material, shade, slope, water proximity and surface exposure. Do not use `game.climate.state.rain`, local transient humidity or current soil wetness to choose a persistent colony. Live weather may influence appearance/wetness afterward. Do not claim actual soil water, real sunlight or actual biomass from these indices.

## Weather coupling and resource limits

The existing meteorology lattice precomputes two static float offsets per resident sample: `0.35*(humidity−.5)+0.55*(precipitation−.5)` for atmospheric humidity, `0.60*(temperature−.5)` for temperature. They feed the existing two-snapshot interpolated field, so the same raw humidity still governs sky coverage and local precipitation via the existing gate. Automatic global weather envelope, pressure/advection, solar time, water swell, and manual rain/storm remain unchanged. A wet region still has clear periods; an arid region is not forbidden from raining, and forced manual weather retains its existing endpoints. Relative frequency responds over the existing envelope, not a new schedule. `exposure` is exposed for habitat consumers only; this revision does not alter physical wind speed.

Static memory is 8 KiB for a 32×32 field, 32 KiB maximum with existing 64×64 bound. No new weather field, simulation clock, shader pass or GPU texture. The option is disabled unless explicitly authored. Absent and neutral profiles preserve the old weather and sky/wind bytes in deterministic tests. The existing grid approximates normals via sampled offsets; aligned regional windows match at overlap.

## Scope and verification

The opt-in primitive and generic habitat are verified by targeted CPU tests (`node --test tests/regional-climatology.test.mjs`). Divina's chapter layout and scenery use their own authored placement/host rules, not generic `spec.vegetation` for every tree. They must explicitly provision the stable world recipe before terrain/layout, propagate identical global origin to adjacent chapter and bridge preparation, and use habitat in the existing asset-scatter logic. Old saves require a stable recipe migration policy before campaign activation (never regenerate existing layout silently). No campaign default was changed; no native visual or full CI proof has been performed. The example is a relative authored procedural model, not a climate-science calibration or real evapotranspiration/terrain erosion model.
