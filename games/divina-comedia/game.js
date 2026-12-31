import { defineGame } from '@travessia/engine'
import { combat, swordEnvelope } from './src/combat.js'
import { gifts } from './src/gifts.js'

const landscapes = [
  ['dark-forest', 23, 10, 3.45, 'tree'],
  ['river', 17, 13, 5],
  ['ravine', 16, 15, 3.7],
  ['ice', 2, 9, 4],
  ['ascent', 7, 18, 2.9],
  ['garden', 11, 9, 3.9, 'cypress'],
  ['spheres', 21, 10, 3.25],
  ['summit', 10, 7, 3.8],
].map(([biome, hour, amplitude, radius, tree], variant) => ({
  biome, hour, tree: tree ?? null, density: tree ? 510 : 245,
  valley: { variant, amplitude, radius, ...(biome === 'dark-forest' ? { ridgeRoundness: .12,rockRelief:.14,earthRelief:.055,reliefPatchSize:10 } : {}), frozen: biome === 'ice', grade: biome === 'ascent' ? 0.227 : 0,
    ridges: ({ ravine: 'rings', spheres: 'rings', garden: 'waves', summit: 'radial' })[biome] ?? 'none' },
}))

export const gameSpec = defineGame({
  apiVersion: 1, id: 'divina-comedia',
  world: {
    generator: 'terrain', size: [112, 112], margin: 16, resolution: 192, seed: 234890,
    // One authored day lasts 30 minutes of simulation in every chapter.
    // Weather fronts and combat keep their independent real-time clocks.
    ...landscapes[0], weather: 'auto', daySeconds: 1800,
    water: { components: [[1.3, 0.86, 2, 0.052], [2.8, -0.82, 2.6, 0.023], [-0.45, 1.58, 1.94, 0.027]],
      sharpness: 0.18, current: [0.52, 0.04] },
  },
  variants: landscapes,
  // Authored regional climate contacts, independent of game difficulty,
  // player position or objectives. Only the open Vendaval corridor is enabled.
  environmentalHazards: {
    ravine: { target:'player', damage:14, recipe:{
      version:1,id:'vendaval-strike',effect:'electrical-contact',threshold:.62,
      interval:[300,540],warningTicks:72,radius:2.1,maxTargets:1,
      bounds:{minX:-5.5,maxX:5.5,minZ:10,maxZ:42},
    }},
  },
  character: { rig: 'humanoid', model: 'man', motion: 'actions', outfit: 'pilgrim',
    radius: 0.38, height: 1.8, maxStep: 0.42, acceleration: 16, jumpSpeed: 5.9, eye: 1.67 },
  systems: ['adventure'],
  input:{doubleTap:{windowMs:250,bindings:{
    KeyW:{action:'dash',direction:[0,1]},KeyA:{action:'dash',direction:[-1,0]},
    KeyS:{action:'dash',direction:[0,-1]},KeyD:{action:'dash',direction:[1,0]},
  }}},
  actions: ['idle', 'talk', 'attack', 'guard', 'cast', 'prepare', 'death', 'hit'],
  camera: { fov: 73, distance: 3.36, response: 6, shoulder: 0.64, zoom: 16, sway: 0.005, eyeResponse: 20 },
  visuals: { quality: 1, far: 365, exposure: 1, span: 46, range: 32, postprocessing: true,
    // A slower day permits a finer solar-depth step without returning to the
    // previous capture rate. Other shadow invalidations are unchanged.
    shadowOrbitTolerance: .4,
    opticalProfile:{enabled:true,farFocus:24,farStrength:1.2,aperture:.30,maxBlur:2.5,shutter:.18,maxMotion:5,blend:.35},
    atmosphereHDRComposition:'display',
    atmosphereWeather:{height:36,dryHeight:12,optics:'column-v1',variation:.11,frequency:.065,strength:.70,clear:.35},
    atmosphereProfiles:{rank:{distance:4.5,transmittance:.005,color:0x989693,horizon:1,layer:{near:.35,height:2.8,variation:.33,frequency:.62,far:9.5}},bridge:{distance:12,transmittance:.08,color:0x858784,horizon:1,layer:{near:1.1,height:4.8,variation:.24,frequency:.30}}} },
  assets: { pilgrim: { kind: 'outfit', robe: '#a12227', face: 2 } },
  budgets: { voices: 16, particles: 4096 },
  rules: { walk: 4.75, sprint: 7.35, guard: 2.32, collisionResolution: 288 },
  abilities: gifts,
  combat,
  // Authored profiles; wall precedes actor on an exact fraction tie.
  projectiles:{
    friendly:{speed:[23,23],lifetime:3.5,clock:'remaining',gravity:0,group:'friendly',
      sweeps:[{id:'wall',radius:.09},{id:'actor',radius:.36}],
      volumes:{charged:{shape:'disc',radius:5},advanced:{shape:'disc',radius:3.5}}},
    hostile:{speed:[9,9],lifetime:3.5,clock:'remaining',gravity:0,group:'hostile',
      sweeps:[{id:'wall',radius:.09},{id:'actor',radius:.36}]},
  },
  strike:swordEnvelope,
  quests: [
    { id: 'collect', next: 'decision' }, { id: 'decision', next: 'guardian' },
    { id: 'guardian', next: 'exit' }, { id: 'exit' },
  ],
})
