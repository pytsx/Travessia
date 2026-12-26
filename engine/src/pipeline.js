import * as T from 'three'
import { daylight } from './daylight.js'
import { weather, rainfall } from './weather.js'

// Lighting is rebuilt with the scene. The display and its post history may
// outlive multiple maps. Indoor or simplified skies can supply just uniforms.
export function sceneLighting(scene, profile, { sky, quality = profile.quality, beam } = {}) {
  const { fog, sunlight, rim, span, range } = profile
  if (fog) scene.fog = fog.density != null ? new T.FogExp2(fog.color, fog.density)
    : new T.Fog(fog.color, fog.near, fog.far)
  const rig = daylight(scene, { sky: sky.uniforms ?? sky, quality, span, range, ...sunlight, beam })
  if (!rim) return { rig, rain: rainfall(scene, quality) }
  const fill = new T.DirectionalLight(rim.color, rim.intensity)
  fill.position.fromArray(rim.position)
  scene.add(fill)
  const applyWeather = weather(scene, {
    sky, rig, quality, fill, nightPalette: profile.nightPalette,
    flashes: !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  })
  return { rig, applyWeather }
}
