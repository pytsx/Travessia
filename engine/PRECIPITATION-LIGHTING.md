# Precipitation radiance and optical depth (v1)

Optional `sceneLighting` profile:
```js
precipitationLighting: {
  version: 1,
  rain:  {direct:.72,ambient:.46,fill:.60,sky:.64,fog:.62,water:.75,fogDensity:1.18},
  storm: {direct:.45,ambient:.31,fill:.36,sky:.45,fog:.42,water:.62,fogDensity:1.28},
}
```

Channels are multipliers to the existing solar/weather radiance, not screen
filters. Actual continuous local precipitation interpolates clear→rain
(at native rain=.58)→storm. Direct sun, diffuse hemisphere, fill, sky,
fog color and reflected water are daylight-weighted so the existing deep
night calibration remains unchanged. Actual precipitation increases the
existing atmospheric optical density in day and night, continuously.
Dry conditions, including dry fog, are exactly neutral. The original fog,
rain and storm optics remain authoritative, and there is no new pass,
buffer, clock, shader, or gameplay mechanism. Existing local point lights,
ambient palettes, sun/moon direction and additive lightning remain intact;
native fog can naturally obscure a light at distance.

The generic default is unchanged without the profile. Ordinary Divina
authored regional scenes opt in; voxel preview and other consumers are not
changed. Independent solar tests disable this profile so they continue
to test the original night calibration; precipitation tests exercise
native day and night, local weather, density, and actual lightning.

### Optional nocturnal radiance

A v1 recipe may additionally supply `night:{rain,storm}` with the six
radiance channels (not fogDensity). With no night profile the previous
daylight-only grade is exact. The native continuous daylight factor blends
night and day responses; completely dry moonlight and every daytime
coefficient remain identical. Actual rain and storm attenuate the residual
moon, diffuse sky, fog color, and reflected water at night while native
cloud cover already masks the lunar disk. Fog density does not change from
the separately authored precipitation response. Local lights and additive
lightning remain independent.

The existing native daytime comparator preserves its original scope by
disabling the optional nocturnal grade on both sides. The same actual
Selva weather and natural flash fixture can compare the nocturnal profile
alone with `--night-grade`, requiring identical approved daytime values
and fog density and lower nighttime radiance.
