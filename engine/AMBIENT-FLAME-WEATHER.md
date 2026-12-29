# Optional ambient flame weather presentation

Weather exposure is explicitly authored, separate from combustion, heat,
damage, fuel, or gameplay. The existing meteorological field is authoritative.
An absent/protected profile is exactly neutral. Dry air also returns gain 1,
even in wind; wet exposure is capped by `minGain >= .8`:

```js
const profile = ambientFlameWeatherProfile({version:1, exposed:true, minGain:.8})
const gain = resolveAmbientFlameWeather(profile, sourceLocalWeather, authoredFlicker)
```

The gain is `1-(1-minGain)*rain*(.75+.20*windNormalized+.05*(1-flicker))`.
The host samples the existing source-local weather field on its existing
revision cadence; the current authored flicker is not a new clock. Invalid
or unavailable weather is neutral, never substituted with observer rain.

`createVfxFlames(...,{sourceGain:true})` consumes a single optional float
per existing instance. The original instance matrix, shader noise,
color, fuel base, size and draw remain. Source identity maps to a stable
instance slot even when a host sorts sources for its local-light budget.
The same gain multiplies the existing selected native direct light's authored
intensity and a V2 smoke graph's rate binding (new births only, at most 9/s).
No additional particle pool, light, render pass, sampler, halo, texture,
wall shadow, or flame geometry is introduced.

Divina normal campaign: ordinary Selva only, one existing authored flame
at (x=4.6,z=38) when present. No URL activation in production. Test build
`?torchWeather=original` preserves the legacy comparison. All other
flames, halos, smoke recipes, light range/decay, geometry and collision
stay the same. Hidden/retired sources and bridge transitions are neutral.
The gain affects presentation only; it neither extinguishes the flame nor
models thermodynamics. Test recipe: `node --import ./tools/test-physics.mjs
tools/ambient-flame-weather-browser.mjs` after the Divina test build.
