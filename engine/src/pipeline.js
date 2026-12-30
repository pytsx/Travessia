import { configureReflections } from './reflection-budget.js'
import * as T from 'three'
import { daylight } from './daylight.js'
import { weather, rainfall } from './weather.js'
import {configureSceneAtmosphere} from './atmosphere-runtime.js'

// Lighting is rebuilt with the scene. The display and its post history may
// outlive multiple maps. Indoor or simplified skies can supply just uniforms.
export function sceneLighting(scene, profile, { sky, quality = profile.quality, beam, reflections, incrementalShadows = false } = {}) {
  const { fog, sunlight, rim, span, range, shadowOrbitTolerance, shadowShade } = profile
  if (reflections) configureReflections(scene, reflections)
  if(fog)configureSceneAtmosphere(scene,fog)
  const rig = daylight(scene, { sky: sky.uniforms ?? sky, quality, span, range, incrementalShadows, ...sunlight, beam, shadowOrbitTolerance, shadowShade })
  if (!rim) return { rig, rain: rainfall(scene, quality) }
  const fill = new T.DirectionalLight(rim.color, rim.intensity)
  fill.position.fromArray(rim.position)
  scene.add(fill)
  const applyWeather = weather(scene, {
    sky, rig, quality, fill, nightPalette: profile.nightPalette, nightLighting:profile.nightLighting, precipitationLighting:profile.precipitationLighting, fogRadiance:profile.fogRadiance,
    flashes: !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  })
  return { rig, applyWeather }
}
