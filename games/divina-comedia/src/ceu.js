import { atmosphereDome, sectors, registerAtmosphereHorizon } from '@travessia/engine/graphics'
import { noise } from './relevo.js'
import { divinaCloudProfile,shownDivinaCloudProfile,divinaStormAppearance,divinaRainFogDensity } from './cloud-profile.js'
import * as T from '@travessia/engine/three'
import {resolveCloudDetail,DEFAULT_CLOUD_PREFERENCE} from '@travessia/engine/spatial-sky'
import { random } from './mundo.js'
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
  const tint = new T.Color()
  const ridges = mountains(scene, game, fog, sky.uniforms.horizon.value, tint)
  return {
    ...sky,
    ridges,
    tint(s) {
      const k = (0.23 + 0.77 * s.day) * (1 - s.rain * 0.53)
      tint.setRGB(k, k + 0.03 * (1 - s.day), k + 0.17 * (1 - s.day))
      for (const ridge of ridges) {
        ridge.material.opacity = 1 - Math.min(1, s.fog + s.rain * 0.54)
        ridge.visible = ridge.material.opacity > 0.005
      }
    },
  }
}

// Two world-space ridges beyond the terrain boundary. The wraparound column
// uses the first sample again, including its neighbours for the normal.
function mountains(scene, game, fog, horizon, tint) {
  const rng = random(game.seed ^ 0x71c8),
    n = 512
  const ranges = []
  for (let layer = 0; layer < 2; layer++) {
    const field = noise(game.seed + layer * 231)
    const geo = new T.BufferGeometry(),
      pos = [],
      faces = [],
      colors = []
    const rows = 18
    for (let k = 0; k < n; k++) {
      const angle = (2 * Math.PI * k) / n
      for (let j = 0; j <= rows; j++) {
        const u = j / rows
        const radius = (layer ? 146 : 87) + u * (layer ? 98 : 68)
        const x = radius * Math.cos(angle),
          z = radius * Math.sin(angle)
        const ridge = (l, b) => 1 - Math.abs(field(x / l + b, z / l))
        const rough =
          0.52 * ridge(39, 8) + 0.28 * ridge(18, 1) + 0.14 * ridge(8, 6) + 0.06 * ridge(4, 2)
        const peak = 0.74 + field(x / 51, z / 51) * 0.46
        const height = (layer ? 97 : 66) * rough * peak + (game.i === 4 ? 16 : 0)
        const y = -10 + Math.sin(Math.PI * u) * (0.82 * height + 12) + (rng() - 0.5) * 2.2
        pos.push(x, y, z)
        if (j < rows) {
          const a = k * (rows + 1) + j,
            b = ((k + 1) % n) * (rows + 1) + j
          faces.push(a, b, a + 1, b, b + 1, a + 1)
        }
      }
    }
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setIndex(faces)
    geo.computeVertexNormals()
    const normal = new T.Vector3(),
      sun = new T.Vector3(-0.6, 0.42, -0.68).normalize(),
      base = new T.Color(fog)
    for (let k = 0; k < pos.length / 3; k++) {
      const y = pos[k * 3 + 1],
        s = normal.fromBufferAttribute(geo.attributes.normal, k).dot(sun)
      const c = base
        .clone()
        .multiplyScalar(0.45 + 0.27 * s)
        .lerp(horizon, Math.max(0, s) * 0.25)
      if (game.i >= 3 && y > 30 + rng() * 10 && normal.y > 0.34) c.lerp(new T.Color(0xffeee3), 0.44)
      c.lerp(base, 1 - T.MathUtils.smoothstep(y, 0, 26)).lerp(horizon, layer ? 0.52 : 0.08)
      colors.push(...c.toArray())
    }
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    const ridge = new T.Mesh(
      geo,
      new T.MeshBasicMaterial({ vertexColors: true, fog: false, side: T.DoubleSide }),
    )
    ridge.material.color = tint
    ridge.material.transparent = true
    ridge.material.depthWrite = true
    ridge.material.forceSinglePass = true
    ridge.renderOrder = -100 - layer
    ridge.name = 'Cordilheira'
    scene.add(ridge)
    registerAtmosphereHorizon(scene,ridge)
    const cull = sectors(ridge, n, rows, 4, rows, true, .4)
    ridge.userData.cull = cull
    ridge.userData.mirrorSectors = cull.reflected
    ranges.push(ridge)
  }
  return ranges
}
