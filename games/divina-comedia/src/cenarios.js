import {reserveCampaignBridgeLights} from './campaign-bridge-lights.js'
import {openView,streamFlora} from './open-view.js'
import {rainCover} from './rain-cover.js'
import {DEFAULT_CLOUD_PREFERENCE} from '@travessia/engine/spatial-sky'
import { gameSpec } from '../game.js'
import {colors,authoredRegionLighting} from './regional-lighting.js'
import {createVfxMotes,ambientFlameWeatherProfile,resolveAmbientFlameWeather} from '@travessia/engine/vfx'
import { monitor } from '@travessia/engine'
import {
  surfaceEffects,
  occluder,
  staticScenery, registerOpticalObject,
  sceneLighting,
  pointLightVolumes, ownSceneLease,
  hullGeometry,
  atmosphereVisibilityProfile, setSceneAtmosphereEnvelope, updateSceneAtmosphere,
} from '@travessia/engine/graphics'
import { braziers, skyline } from './luminares.js'
import {selvaTorchMaterial} from './torch-material.js'
import {createCrateFire} from './crate-fire.js'
import {torchSmokePresenter,torchSmokeRequested} from './torch-smoke.js'
import {authoredTorchExposure,torchExposureActive} from './torch-weather.js'
import {authoredTorchPresentation,createAuthoredTorchLight,authoredTorchIntensity,applyAuthoredTorchHalo} from './torch-presentation.js'
import {defineSpatialLightBudget,createSpatialPointLightPool} from '@travessia/engine/local-lights'
import { skyDome } from './ceu.js'
import { flora } from './flora.js'
import { landscapeSteps,continuationFor } from './paisagem.js'
import {riverFlankSilhouette} from '@travessia/engine/river-continuation'
import * as T from '@travessia/engine/three'
import { PI, group } from './arte.js'
import { ground, random, exit } from './mundo.js'

// Fog, sky light, rim, ground and zenith colors are in sRGB.
const bridgeFog=atmosphereVisibilityProfile(gameSpec.visuals.atmosphereProfiles.bridge)
const torchLightBudget=defineSpatialLightBudget({low:4,high:6,aperture:6,hysteresis:.85,fadeSeconds:.28})
// Original authored torch geometry, shared unchanged with the dry Selva crop.
export function mountAuthoredTorch({scene,a,p,o,dark,torchBrass,flame,fires,mesh=a.mesh.bind(a),beam=a.beam.bind(a),presentation=authoredTorchPresentation()}){
  const {x,y,z}=o
  mesh(p, 'rod', dark, 0, 0.9, 0, 0.14, 1.8, 0.14)
  mesh(p, 'limb', torchBrass, 0, 1.78, 0, 0.46, 0.48, 0.46).rotation.z = PI
  mesh(p, 'rod', torchBrass, 0, 0.18, 0, 0.45, 0.36, 0.45)
  for (const y of [1.54, 1.94, 2])
    mesh(p, 'rod', torchBrass, 0, y, 0, y < 1.7 ? 0.32 : 0.465, 0.033, y < 1.7 ? 0.32 : 0.465)
  for (let j = 0; j < 8; j++) {
    const angle = (j * PI) / 4
    const x = Math.cos(angle),
      z = Math.sin(angle)
    beam(p, [x * 0.3, 1.57, z * 0.3], [x * 0.54, 2.17, z * 0.54], 0.048, torchBrass, 'spike')
  }
  // The outer air of the lit brazier extends to the rim (~0.6 m). A flat
  // central slice behind the metal was cutting the visible haze at its edge.
  const halo = a.glow(scene, flame, x, y + 2.34, z, 4.2, 0.85, 0.6)
  applyAuthoredTorchHalo(halo,presentation)
  // The fuel grate is also the base of the existing instanced flame (2.2−.26).
  fires.push({ x, y: y + 2.2, z, halo, combustionY: y + 1.94 })
}
export function makeLevel(scene, a, game, quality, cloudPreference=DEFAULT_CLOUD_PREFERENCE) {
  const jobs=makeLevelSteps(scene,a,game,quality,null,null,cloudPreference);let result;do result=jobs.next();while(!result.done);return result.value
}
// The synchronous loading path and the progressive detached-scene builder
// share exactly the same geometry, RNG order and authored materials.
export function* makeLevelSteps(scene, a, game, quality, preparation=null,pbrWorkerFactory=null,cloudPreference=DEFAULT_CLOUD_PREFERENCE) {
  const high = quality === 2, torchPresentation=authoredTorchPresentation()
  const i = game.i,
    rng = random(game.seed ^ 78145),
    [fog, light, sun, earth, top] = colors[i],
    bright = i >= 4
  const stone = new T.MeshPhongMaterial({
    color: bright ? (i === 6 ? 0x8391ad : 0xe1d1af) : 0x908887,
    map: a.tex.tiles[bright ? 3 : 1],
    shininess: 13,
  })
  const dark = new T.MeshPhongMaterial({ color: bright ? 0x8a7159 : 0x504b49, map: a.tex.tiles[1] })
  const brass = '@#ba8951',
    fire = bright ? '!#fff6c6' : '!#ffad43',
    flame = i === 3 ? '#5adcff' : bright ? '#ffe79a' : '#ff6f1c'
  const sky = skyDome(scene, a.tex.sky, game, top, fog,quality,cloudPreference)
  preparation?.mark('sky')
  yield
  // The public campaign uses the authored solar profile. Native test A/B
  // may request the prior illumination; production has no query override.
  const previousLight=typeof __TEST__!=='undefined'&&__TEST__&&new URLSearchParams(globalThis.location?.search).get('solarLighting')==='original'
  const previousShade=typeof __TEST__!=='undefined'&&__TEST__&&new URLSearchParams(globalThis.location?.search).get('canopyShade')==='original'
  const previousPrecipitation=typeof __TEST__!=='undefined'&&__TEST__&&new URLSearchParams(globalThis.location?.search).get('precipitationLighting')==='original'
  const previousNightPrecipitation=typeof __TEST__!=='undefined'&&__TEST__&&new URLSearchParams(globalThis.location?.search).get('nightPrecipitationLighting')==='original'
  const previousFogRadiance=typeof __TEST__!=='undefined'&&__TEST__&&new URLSearchParams(globalThis.location?.search).get('fogRadiance')==='original'
  const { rig: sunRig, applyWeather } = sceneLighting(scene, authoredRegionLighting(i,{campaign:!previousLight,canopy:!previousShade&&!previousLight,precipitation:!previousPrecipitation,nightPrecipitation:!previousNightPrecipitation,fogRadiance:!previousLight&&!previousFogRadiance}), { sky, quality, incrementalShadows: true, reflections: { version: 1, maxCaptures: 1, reuse: 2, specular: true } })

  const env = group(scene),
    fires = [],
    wings = [],
    rings = []
  const volumes = pointLightVolumes(scene)
  preparation?.mark('lighting')
  yield
  const water = yield* landscapeSteps(scene, env, a, game, sky.uniforms, volumes,quality,preparation,pbrWorkerFactory)
  yield
  const mesh = a.mesh.bind(a),
    beam = a.beam.bind(a)
  function col(p, h, r) {
    occluder(mesh(p, 'rod', stone, 0, h / 2, 0, r * 0.75, h, r * 0.75), 1.85, 0.97)
    for (const [y, w, t] of [
      [0.15, 1.38, 0.3],
      [0.39, 1.14, 0.2],
      [0.6, 1, 0.16],
      [h - 0.35, 0.94, 0.19],
      [h - 0.1, 1.26, 0.28],
    ])
      mesh(p, 'rod', y === 0.6 || y === h - 0.35 ? brass : stone, 0, y, 0, w * r, t, w * r)
    for (let j = 0; j < 8; j++) {
      const ang = (PI * j) / 4
      mesh(
        p,
        'rod',
        stone,
        Math.cos(ang) * r * 0.73,
        h * 0.5,
        Math.sin(ang) * r * 0.73,
        r * 0.108,
        h - 0.48,
        r * 0.108,
      )
    }
  }
  function arch(p, r, h, gothic = true) {
    for (const s of [-1, 1]) {
      col(group(p, r * s, 0, 0), h, 0.58)
      if (gothic) {
        mesh(p, 'spike', dark, r * s, h + 1.47, 0, 0.66, 3, 0.66)
        mesh(p, 'spike', brass, r * s, h + 3.36, 0, 0.12, 0.9, 0.12)
      }
      let prev = [r * s, h, 0]
      for (let j = 1; j <= 9; j++) {
        const t = (PI * 0.5 * j) / 9
        const next = [r * s * Math.cos(t), h + r * (Math.sin(t) + (gothic ? 0.38 * t : 0)), 0]
        beam(p, prev, next, 0.48, stone, 'rod')
        beam(
          p,
          [prev[0], prev[1] - 0.28, 0.32],
          [next[0], next[1] - 0.28, 0.32],
          0.075,
          brass,
          'rod',
        )
        prev = next
      }
    }
  }
  const vegetation = game.open?streamFlora(scene,a.tex.plants,game,high,volumes,sunRig):flora(scene,a.tex.plants,game,high,volumes)
  const localRainCover=rainCover(game,vegetation)
  preparation?.mark('flora')
  yield
  const torchFinish=selvaTorchMaterial(scene,i,quality,game.scenery.some(o=>o.kind==='torch'))
  if(torchFinish){sunRig.bindMaterial(torchFinish);preparation?.mark('torch');yield}else preparation?.mark('torch')
  const torchBrass=torchFinish??brass
  let sceneryBudget=0
  for (const o of game.scenery) {
    if(++sceneryBudget%12===0){preparation?.mark('scenery');yield}
    const { x, y, z, r, h, kind } = o
    if (['rock', 'tree', 'cypress'].includes(kind)||game.open&&kind==='ice') continue
    const p = group(env, x, y, z)
    p.rotation.y = o.spin
    if (o.foundation) {
      const f = o.foundation
      mesh(env, 'box', stone, x, f.y, z, f.width, f.height, f.depth)
    }
    if (kind === 'pillar') {
      col(p, h, r)
      if (h > 7) {
        mesh(p, 'spike', brass, 0, h + 0.91, 0, 0.55, 1.9, 0.55)
        mesh(p, 'ball', fire, 0, h + 1.98, 0, 0.12)
      }
    } else if (kind === 'ice') {
      mesh(p, 'diamond', '@#6faac6', 0, 0.19, 0, r, h * 1.5, r).rotation.z = rng() * 0.47
    } else if (kind === 'torch') {
      mountAuthoredTorch({scene,a,p,o,dark,torchBrass,flame,fires,mesh,beam,presentation:torchPresentation})
    }
    registerOpticalObject(scene,p,{id:o,object:o,batched:true})
  }
  preparation?.mark('scenery')
  yield
  // The normal campaign opts in one existing exposed Selva fixture.
  // A test-only legacy comparison cannot affect production URLs.
  const previousTorchWeather=typeof __TEST__!=='undefined'&&__TEST__&&new URLSearchParams(globalThis.location?.search).get('torchWeather')==='original'
  const exposedTorch=previousTorchWeather?null:authoredTorchExposure(game,fires)
  if(exposedTorch){exposedTorch.weatherExposure=ambientFlameWeatherProfile({version:1,exposed:true,minGain:.8});exposedTorch.weatherGain=1}
  let exposureEnabled=!!exposedTorch,weatherRevision,sourceWeather
  const flicker = braziers(scene, fires, flame, !!exposedTorch)
  const smoke=torchSmokeRequested()?torchSmokePresenter(scene,fires,quality):null
  if(!game.open)skyline(scene, game, fog, flame)
  preparation?.mark('torch')
  const door = group(env, 0, ground(game.field, 0, exit.z), exit.z)
  if (i === 1 || i === 5 || i === 7) {
    for (const s of [-1, 1]) col(group(door, 2.96 * s, 0, 0), i === 7 ? 3.8 : 5.35, 0.77)
    if (i === 1) mesh(door, 'box', dark, 0, 5.6, 0, 7.83, 0.71, 1.4)
  } else arch(door, 2.96, i === 3 ? 3.2 : 4.3, i < 5)
  if (i === 1) {
    for (const s of [-1, 1]) {
      for (let k = 0; k < 16; k++) {
        const t = k / 15
        const link = mesh(
          env,
          'band',
          brass,
          s * 8.5,
          3.7 + 4 * (t - 0.5) ** 2,
          -6 + 12 * t,
          0.22,
          0.48,
          0.22,
        )
        link.rotation.y = k % 2 ? 1.55 : 0.71
        link.rotation.x = 1.57
      }
    }
  }
  if (i === 2) {
    for (let k = 0; k < 38; k++) {
      const t = rng() * PI * 2,
        r = 11 + rng() * 10
      const page = mesh(
        env,
        'box',
        '#c5aa88',
        Math.cos(t) * r,
        2 + rng() * 8,
        Math.sin(t) * r,
        0.36,
        0.028,
        0.5,
      )
      page.rotation.set(rng() * 3, t, rng())
    }
  }
  if (i === 5)
    for (const { x, z } of game.items) {
      const f = group(env, x, ground(game.field, x, z), z)
      mesh(f, 'rod', stone, 0, 0.11, 0, 1.51, 0.18, 1.51)
      mesh(f, 'rod', '@#54b0cb', 0, 0.2, 0, 1.37, 0.04, 1.37)
      mesh(f, 'band', brass, 0, 0.24, 0, 1.5).rotation.x = PI / 2
    }
  preparation?.mark('chapter-ornaments')
  yield
  const doorGlow = a.glow(scene, flame, 0, ground(game.field, 0, exit.z) + 2.65, exit.z, 10, 0.64)
  for (let j = 0; j < 3; j++) {
    const r = 2.48 - j * 0.21
    const hoop = mesh(
      scene,
      'ring',
      j === 0 ? brass : fire,
      0,
      ground(game.field, 0, exit.z) + 3,
      exit.z,
      r,
      r,
      0.6,
    )
    if (game.connectionMouth !== -1&&!game.open) rings.push(hoop)
    else hoop.visible = false
  }
  if (!game.open&&[0, 1, 2, 4, 5].includes(i)) {
    const continuation=continuationFor(game)
    for (let k = 0; k < 40; k++) {
      const x = (65 + rng() * 11) * (k % 2 ? 1 : -1),
        z = rng() * 132 - 66,
        h = rng() * 16 + 2
      const site=continuation?riverFlankSilhouette(game.field,continuation,{x,z,halfX:6,halfZ:7}):{x,z,y:game.field.bed(x,z)-3}
      mesh(env, 'rock', dark, site.x, site.y, site.z, 6, h, 7)
      if (i === 1 || i === 2) {
        // Distant ornaments are one local visual cluster, never independent
        // collision/mission props. Retain the base-relative pose and RNG.
        const lift=continuation?site.y-(game.field.bed(x,z)-3):0
        mesh(env, 'box', dark, site.x, h * 0.48+lift, site.z, 3, h, 3)
        mesh(env, 'spike', dark, site.x, h + 4+lift, site.z, 2.11, 9, 2.11)
        for (let n = 0; n < 4; n++)
          mesh(env, 'box', fire, site.x - Math.sign(x) * 1.51, h - n * 2 - 1+lift, site.z, 0.04, 1, 0.25)
      }
    }
  }
  if (i === 0 || i === 5 || i === 4) {
    for (let k = 0; k < 1900; k++) {
      if(k%100===0){preparation?.mark('chapter-ornaments');yield}
      const z = rng() * 108 - 54,
        x = (1.8 + rng() * 53) * (k % 2 ? 1 : -1)
      if (game.field.bank(x, z) < 0.1 || Math.abs(x - game.field.path(z)) < 1.5) continue
      const y = ground(game.field, x, z)
      if (i === 5 && k % 4 === 0) {
        mesh(env, 'rod', '#435329', x, y + 0.13, z, 0.012, 0.32, 0.012)
        mesh(env, 'small', k % 3 ? '#e2a0aa' : '#fff3cb', x, y + 0.29, z, 0.084, 0.066, 0.084)
      }
    }
  }
  preparation?.mark('chapter-ornaments')
  yield
  let moored = null
  if (i === 1) {
    const boat = (moored = group(scene, -14, game.field.surface(-14) - 0.74, game.field.river(-14)))
    boat.scale.setScalar(0.68)
    boat.rotation.y = -Math.atan((game.field.river(-12) - game.field.river(-16)) / 4)
    const fittings = group(boat)
    const timber = new T.MeshPhongMaterial({ color: 0x5d2b1b, side: T.DoubleSide })
    mesh(boat, hullGeometry(5, 1.45, 0.35, 1.44), timber, 0, 0, 0)
    for (const side of [-1, 1]) {
      function point(j, y) {
        const u = j / 10
        return [
          5 * u,
          y + 0.2465 * u ** 4,
          side * 1.45 * (1 - 0.987 * Math.pow(Math.abs(u), u < 0 ? 5 : 3.7)),
        ]
      }
      for (let j = -10; j < 10; j++) {
        beam(fittings, point(j, 1.53), point(j + 1, 1.53), 0.087, '#301813', 'rod')
        beam(fittings, point(j, 1.62), point(j + 1, 1.62), 0.036, brass, 'rod')
      }
      beam(fittings, [side * 5, 1.38, 0], [side * 5.26, 2.42, 0], 0.11, brass, 'rod')
      beam(fittings, [side * 5.26, 2.42, 0], [0.2, 9.8, 0], 0.024, '#ceb481', 'rod')
      beam(fittings, [0.32, 1.69, side * 0.56], [-1.86, 1.03, side * 2.55], 0.067, '#ad7238', 'rod')
      beam(fittings, [-1.86, 1.03, side * 2.55], [-2.64, 0.82, side * 3.27], 0.15, '#683622', 'rod')
    }
    for (const x of [-3, -1.5, 1.5, 3])
      mesh(fittings, 'box', '#98512b', x, 1.52, 0, 0.54, 0.12, Math.abs(x) > 2 ? 2.42 : 2.76)
    a.instance(fittings)
    beam(boat, [0, 0.5, 0], [0.2, 10, 0], 0.11, brass)
    a.panel(
      boat,
      [
        [0.2, 9, 0],
        [0.1, 3, 0],
        [-3.5, 3, -0.8],
      ],
      '#842416',
    )
  }
  if (!game.open&&(i === 2 || i === 4 || i >= 6)) {
    for (let k = 0; k < 14; k++) {
      const t = (2 * PI * k) / 14
      const p = group(
        env,
        64 * Math.sin(t),
        game.field.bed(64 * Math.sin(t), 64 * Math.cos(t)) - 4,
        64 * Math.cos(t),
      )
      p.rotation.y = t
      if (i !== 4 || Math.abs(Math.sin(t)) > 0.5) arch(p, 5.45, 10.7, i === 2)
    }
  }
  if (!game.open&&i === 3) {
    const p = group(scene, 0, game.field.bed(0, -59) - 3, -59)
    mesh(p, 'ball', dark, 0, 6, 0, 5, 9, 3.75)
    for (let j = -1; j <= 1; j++) {
      const head = group(p, j * 2.65, 15 - Math.abs(j), 1.2)
      head.rotation.y = j * 0.51
      mesh(head, 'rock', dark, 0, 0, 0, 2.45, 3, 2.2)
      for (const s of [-1, 1]) {
        beam(head, [s * 1.45, 1.3, 0], [s * 2.45, 5, -0.64], 0.76, dark, 'spike')
        mesh(head, 'ball', '!#ff531c', s * 0.73, 0.15, 2, 0.53, 0.13, 0.21)
        a.glow(head, '#ff280d', s * 0.73, 0.15, 2.32, 2.5)
      }
    }
    for (const s of [-1, 1])
      for (let j = 0; j < 3; j++) {
        const wing = group(p, 2.4 * s, 9 - j * 2, 0)
        wing.scale.x = s
        wing.rotation.z = 0.3 - j * 0.52
        a.panel(
          wing,
          [
            [0, 0, 0],
            [9, 10, -1],
            [24, 13, 0],
            [19, 6, 1],
            [16, 7, 0],
            [12, 1, 0],
            [9, 3, 0],
            [6, -2, 1],
          ],
          '#192333',
        )
        for (const [x, y] of [
          [9, 10],
          [24, 13],
          [19, 6],
          [12, 1],
          [6, -2],
        ])
          beam(wing, [0, 0, 0], [x, y, 0], 0.56, dark, 'spike')
        wings.push(wing)
      }
  }
  if (i >= 6) {
    const orb = group(scene, 0, 20, -59)
    for (let j = 0; j < (i === 6 ? 9 : 3); j++) {
      const r = i === 6 ? 6 + j * 1.55 : 8
      const o = mesh(orb, 'ring', j % 2 ? '!#ffdc87' : '!#fff8de', 0, 0, 0, r, r, 0.59)
      o.rotation.y = j * 1.04
      o.rotation.x = j * 0.69
      rings.push(o)
    }
    if (i === 7)
      for (let j = 0; j < 48; j++) {
        const petal = group(orb)
        petal.rotation.z = (j * PI) / 8 + (j % 3) * 0.14
        const r = 6 + (j % 3) * 3.6
        mesh(
          petal,
          'ball',
          j % 3 ? '#fff0d1' : '#f4dfc7',
          0,
          r,
          -4 - (j % 3),
          2.6,
          r,
          0.9,
        ).rotation.x = 0.46
      }
    mesh(orb, 'ball', '!#fff3be', 0, 0, 0, 3.4)
    a.glow(orb, '#ffde91', 0, 0, 3, 38, 1)
  }
  preparation?.mark('chapter-ornaments')
  yield
  const pickups = game.items.map((it) => {
    const { x, z } = it,
      y = ground(game.field, x, z)
    const root = group(scene, x, y, z)
    if (!game.trial || ![1, 2, 7].includes(i)) {
      mesh(root, 'rod', stone, 0, 0.28, 0, 0.51, 0.56, 0.51)
      mesh(root, 'rod', brass, 0, 0.62, 0, 0.64, 0.11, 0.64)
    }
    const rune = group(root, 0, 1.46, 0)
    const c =
      i === 6
        ? ['!#ff904a', '!#8de4ff', '!#7bf2ce', '!#c9acff'][it.id]
        : i === 1 || (i === 5 && it.id === 0)
          ? '!#82f6ff'
          : fire
    const halo = mesh(rune, 'ring', c, 0, 0, 0, 0.48)
    if (i === 1 && game.trial) {
      mesh(rune, 'ball', c, 0, 0.19, 0, 0.115, 0.15, 0.12)
      mesh(rune, 'spike', c, 0, -0.14, 0, 0.18, 0.51, 0.13).rotation.z = PI
      mesh(rune, 'ring', c, 0, 0.42, 0, 0.17).rotation.x = PI / 2
    } else if (i === 7) {
      for (let k = 0; k < 3; k++)
        mesh(rune, 'ring', k === 0 ? brass : c, 0, 0, 0, 0.95 + 0.21 * k).rotation.y = (k * PI) / 3
      mesh(rune, 'ball', c, 0, 0, 0, 0.19)
    } else if (i === 2) {
      mesh(rune, 'box', '#ffe6ae', 0, 0, 0, 0.48, 0.58, 0.04)
      for (let j = 0; j < 6; j++)
        mesh(rune, 'box', '#774630', 0, 0.17 - j * 0.062, 0.025, 0.34, 0.012, 0.012)
    } else if (i === 3) {
      for (let j = -1; j <= 1; j++) {
        const link = mesh(rune, 'ring', brass, 0, j * 0.32, 0, 0.15, 0.25, 0.15)
        link.rotation.y = j * 1.34
      }
    } else if (i === 6) {
      mesh(rune, 'ball', c, 0, 0, 0, 0.26)
      mesh(rune, 'ring', brass, 0, 0, 0, 0.36).rotation.x = 1.25
    } else if (i === 0) {
      mesh(rune, 'spike', '!#ff8338', 0, 0, 0, 0.18, 0.61, 0.18)
    } else mesh(rune, 'diamond', c, 0, 0, 0, 0.21, 0.41, 0.21)
    a.glow(rune, c.slice(1), 0, 0, 0, 2.8)
    registerOpticalObject(scene,root,{id:it,object:it})
    return { it, root, rune, halo }
  })
  const relic = group(
    scene,
    game.star.x,
    ground(game.field, game.star.x, game.star.z) + 1.15,
    game.star.z,
  )
  for (let n = 0; n < 4; n++)
    mesh(relic, 'diamond', '!#98f6ff', 0, 0, 0, 0.08, n % 2 ? 0.35 : 0.52, 0.08).rotation.z =
      (n * PI) / 4
  a.glow(relic, '#66cbff', 0, 0, 0, 3.4, 0.98)
  registerOpticalObject(scene,relic,{id:game.star,object:game.star})
  preparation?.mark('pickups')
  a.instance(env)
  preparation?.mark('instance')
  staticScenery(scene, env)
  preparation?.mark('static-scenery')
  const torchLights=createSpatialPointLightPool(scene,fires,{quality,budget:torchLightBudget,
    createLight:()=>createAuthoredTorchLight(flame,torchPresentation),
    intensityFor:f=>authoredTorchIntensity(11+f.intensity*5,torchPresentation,f===exposedTorch?f.weatherGain:1)})
  ownSceneLease(scene,[torchLights,...torchLights.lights,...torchLights.lights.map(l=>l.shadow)],()=>torchLights.dispose())
  if(game.connectionMouth===-1&&!game.data.free)reserveCampaignBridgeLights(scene)
  const arr = new Float32Array((high ? 1250 : 570) * 3)
  for (let k = 0; k < arr.length; k += 3) {
    arr[k] = rng() * 112 - 56
    arr[k + 1] = rng() * 16
    arr[k + 2] = rng() * 112 - 56
    arr[k + 1] += game.field.height(arr[k], arr[k + 2])
  }
  const motes=createVfxMotes(scene,{positions:arr,texture:a.tex.light,color:i===3?0xe1fcff:bright?0xffeaac:0xff9a46,
    size:.079,extent:56,height:16,mode:i===2?'linear':'sine',speed:4.7,amplitude:.31,frequency:8,verticalSpeed:i===3?-1.2:.48})
  preparation?.mark('motes')
  yield
  const marks = surfaceEffects(scene, (x, z) => game.field.height(x, z))
  const crate = group(scene),
    boxFire = group(crate, 0, 0.87, 0)
  crate.name='Caixa de madeira'
  const organicFire=createCrateFire(boxFire,a)
  // Test-only reconstruction of the exact previous geometry for one-scene
  // A/B. Direct compile-time guard removes this entire branch in production.
  let oldFire=null,showOld=false
  if(typeof __TEST__!=='undefined'&&__TEST__&&new URLSearchParams(globalThis.location?.search).get('crateFireComparison')==='1'){
    oldFire=group(crate,0,.87,0)
    for (const j of [-1,0,1])
      mesh(oldFire,'spike',j ? '!#ff6817' : '!#ffda67', j*.18,.24,0,.19,j ? .7 : 1,.21)
    a.glow(oldFire,'#ff7722',0,.22,0,3.5)
    oldFire.visible=false
  }
  mesh(crate, 'box', '#894c2d', 0, 0.44, 0, 0.9, 0.88, 0.9)
  for (const x of [-0.3, 0.3]) mesh(crate, 'box', '#38271f', x, 0.45, 0, 0.065, 0.93, 0.932)
  const wilderness=game.open&&openView(scene,a,game)
  const animate = (t, dt, camera, motion=true) => {
    wilderness?.(t)
    marks(game.environment)
    const box = game.crate
    crate.visible = !!box?.strength
    if (crate.visible) {
      crate.position.set(box.x, ground(game.field, box.x, box.z), box.z)
    }
    const heat=crate.visible?box.heat:0
    organicFire.update(t,showOld?0:heat)
    if(typeof __TEST__!=='undefined'&&__TEST__&&oldFire){
      oldFire.visible=showOld&&heat>0
      if(oldFire.visible)oldFire.scale.y=heat*(1+.19*Math.sin(t*21))
    }
    relic.visible = !game.star.taken
    relic.rotation.y = t * 1.48
    relic.rotation.z = 0.22 * Math.cos(t * 1.62)
    relic.position.y =
      ground(game.field, game.star.x, game.star.z) + 1.15 + Math.sin(t * 2.4) * 0.18
    const climate = game.climate.state
    monitor.mark('cenário')
    const skyField=game.climate.skyFor?.(i)??(game.climate.fieldChapter===i?game.climate.skyField?.():null)
    applyWeather(climate,skyField,climate.rain>.005?localRainCover(camera):undefined)
    monitor.mark('chuva e clima visual')
    motes.update(t,1-climate.rain)
    sky.tint(climate)
    const mist = animate.connectionFog ?? 0
    updateSceneAtmosphere(scene,{heightOrigin:ground(game.field,game.p.x,game.p.z),time:climate.windTravel,worldOffset:[0,0,animate.atmosphereOrigin??0]})
    // Shared scoped profile owns optical visibility, sky, distant skyline and
    // custom water/fire uniforms. Lighting keeps its authored bridge palette.
    setSceneAtmosphereEnvelope(scene,bridgeFog,mist)
    if(mist>0){
      const neutral=new T.Color(0x37434a)
      sunRig.sun.color.lerp(neutral,mist*.8)
      sunRig.hemisphere.color.lerp(neutral,mist*.65)
    }
    sunRig.update(t)
    for (const ridge of sky.ridges) if (ridge.visible) ridge.userData.cull(camera)
    if (moored) {
      const b = game.mount.vehicle
      moored.position.x = b.x
      moored.position.z = b.z
      moored.rotation.y = -Math.atan((game.field.river(b.x + 2) - game.field.river(b.x - 2)) / 4)
      const f = game.field,
        { x, z } = moored.position
      const pose = f.swell.float(
        { x, z, yaw: Math.PI / 2 - moored.rotation.y },
        game.time,
        5,
        1.8,
        climate.swell,
      )
      moored.position.y = f.surface(x) - 0.74 + pose.height
      moored.rotation.order = 'YXZ'
      moored.rotation.z = pose.pitch - 0.012
      moored.rotation.x = -pose.roll
    }
    flicker(t)
    for (const f of fires) {
      f.dist = (camera.position.x - f.x) ** 2 + (camera.position.z - f.z) ** 2
      f.intensity = 0.67 + Math.sin(t * 9 + f.x) * 0.115 + Math.sin(t * 21 + f.z) * 0.082
      f.halo.material.opacity = 0.64 + 0.28 * f.intensity
    }
    if(exposedTorch){
      // Existing field bucket revision is the sampling cadence, not a new
      // clock or player/camera rain. The authored flicker stays authoritative.
      const revision=game.materialRegion?.climate?.field?.revision
      if(revision!==weatherRevision){weatherRevision=revision;sourceWeather=game.materialRegion?.weatherAt(exposedTorch)}
      exposedTorch.weatherGain=exposureEnabled&&torchExposureActive(exposedTorch,fires,game,mist)?resolveAmbientFlameWeather(exposedTorch.weatherExposure,sourceWeather,exposedTorch.intensity):1
      flicker.setSourceGain(exposedTorch,exposedTorch.weatherGain)
    }
    fires.sort((a, b) => a.dist - b.dist)
    smoke?.update(dt,camera,game.materialRegion?(p=>game.materialRegion.weatherAt(p)):climate.wind,motion&&!game.connection?.active&&mist<.01)
    torchLights.update(camera,dt)
    const changed = volumes.update()
    monitor.mark('cenário')
    water(t, camera)
    monitor.mark('água')
    vegetation(camera, changed,dt)
    monitor.mark('vegetação')
    for (const w of wings) w.rotation.y = Math.sin(t * 0.73) * 0.46
    rings.forEach((r, j) => {
      r.rotation.y = j < 3 ? 0.19 * Math.sin(t + j) : t * (0.14 + j * 0.018) + j * 1.4
    })
    doorGlow.material.opacity = game.open||game.connectionMouth===-1 ? 0 : game.data.free || game.target === exit ? 0.95 : 0.28
    for (const { it, root, rune, halo } of pickups) {
      const obj = game.items[it.id]
      root.visible = !obj.taken
      if (!root.visible) continue
      if (game.trial && i === 1) root.position.y = game.field.surface(obj.x) - 0.7
      if (game.trial && i === 2) root.position.set(obj.x, ground(game.field, obj.x, obj.z), obj.z)
      const frozen = obj.frozen > game.time || obj.brittle > game.time
      if (i === 2 || i === 3) halo.material = a.mat(frozen ? '!#67e9ff' : fire)
      const pulse = game.trial?.point === obj ? 1 + 0.14 * Math.sin(t * 3) : 1
      rune.scale.setScalar(frozen ? 1.32 : pulse)
      rune.position.y = 1.52 + 0.12 * Math.sin(t * 2 + it.id)
      rune.rotation.y = frozen ? 0 : t * (i === 7 ? 0.36 : 1.41)
    }
  }
  animate.daylight = sunRig
  if(smoke)animate.torchSmoke=smoke
  if(vegetation.rebindForest)animate.rebindForest=vegetation.rebindForest
  if(typeof __TEST__!=='undefined'&&__TEST__&&vegetation.ultraDetail)animate.ultraDetail=vegetation.ultraDetail
  if(typeof __TEST__!=='undefined'&&__TEST__&&exposedTorch)animate.ambientFlameWeather={
    usePilot(value){exposureEnabled=!!value},
    get receipt(){return {source: [exposedTorch.x,exposedTorch.combustionY,exposedTorch.z],instanceSlot:flicker.instanceSlot(exposedTorch),gain:exposedTorch.weatherGain,flicker:exposedTorch.intensity,weather:sourceWeather,revision:weatherRevision,smoke:smoke?.exposure??[]}},
  }
  if(typeof __TEST__!=='undefined'&&__TEST__&&oldFire)animate.crateFireComparison={useLegacy(value){showOld=!!value},crate,boxFire,oldFire,organicFire}
  preparation?.mark('level-final')
  return animate
}
