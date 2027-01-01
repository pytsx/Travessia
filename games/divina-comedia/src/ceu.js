import { atmosphereDome } from '@travessia/engine/graphics'
import { divinaCloudProfile,shownDivinaCloudProfile,divinaStormAppearance,divinaRainFogDensity } from './cloud-profile.js'
import {resolveCloudDetail,DEFAULT_CLOUD_PREFERENCE} from '@travessia/engine/spatial-sky'
import {campaignSolarDirection} from './campaign-solar.js'

// Keep the cloud columns at world-space altitude, not near the canopy.
// The bounded weather image and its existing authored envelope still own
// the directional field; no remap or extrapolated weather is introduced.
const campaignCloudLayers=Object.freeze({version:1,layers:Object.freeze([Object.freeze({height:70,speed:1}),Object.freeze({height:116,speed:.55})]),edgeCells:2,cumulus:true,composition:true})
export function skyDome(scene, tex, game, zenith, fog, quality=1, cloudPreference=DEFAULT_CLOUD_PREFERENCE) {
  const id = game.region.sky
  const proof=typeof __TEST__!=='undefined'&&__TEST__?new URLSearchParams(globalThis.location?.search).get('cloudProfile'):null
  const pick = (colors) => colors[id]
  const sky = atmosphereDome(scene, {
    clouds: tex,
    cloudDetail:resolveCloudDetail(quality,cloudPreference),
    ...(game.climate?.field?.skyImage&&!(typeof __TEST__!=='undefined'&&__TEST__&&new URLSearchParams(globalThis.location?.search).get('spatialSky')==='original')?{spatialWeather:campaignCloudLayers}:{}),
    // The game authors this profile; only the native test build may request
    // the previous profile for a controlled A/B. Production always uses it.
    cloudProfile:proof==='legacy'?undefined:proof==='shown'||proof==='palette'?shownDivinaCloudProfile:divinaCloudProfile,
    stormAppearance:proof==='legacy'||proof==='shown'?undefined:proof==='palette'?{...divinaStormAppearance,fogDensity:1,ambientLight:1}:divinaStormAppearance,
    rainFogDensity:proof==='legacy'||proof==='shown'||proof==='palette'?undefined:divinaRainFogDensity,
    pole: zenith,
    horizon: pick([0x426679, 0xf57737, 0xffc69a, 0xffdfb3]),
    glow: pick([0xa5dfff, 0xff6a26, 0xffcf85, 0xffe4aa]),
    cloudDark: pick([0x061120, 0x290f21, 0x776486, 0x495791]),
    cloudLight: pick([0x50879b, 0xf65422, 0xffdee3, 0xfff4ec]),
    starDir: campaignSolarDirection(id),
    night: id === 0 || id === 3 ? 1 : 0,
    name: 'Firmamento',
    offset: (game.seed % 4096) / 4096,
    speed: game.i === 2 ? 0.006 : 0.00092,
  })
  // Distant land belongs to the native terrain/river continuation. The old
  // independently generated, fog-disabled annuli could overlap it and write
  // false silhouettes/depth in both the world pass and planar reflections.
  // Keep the existing host contract while removing only those decorations.
  return { ...sky, ridges: [], tint() {} }
}
