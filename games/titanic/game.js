import { defineGame } from '@travessia/engine'

export const gameSpec = defineGame({
  apiVersion: 1, id: 'titanic',
  world: {
    generator: 'scene', size: [264, 228], seed: 1912, biome: 'ocean',
    weather: 'auto', hour: 1, daySeconds: 480,
    structures: [{ asset: 'liner', x: -17, z: -29 }, { asset: 'refuge', x: -96, z: 57, offsetX: -7 }],
    water: { components: [[0.198, 0.124, 1.36, 0.38], [-0.31, 0.24, 1.73, 0.21],
      [0.68, -0.27, 2.65, 0.083], [0.41, 1.11, 3.23, 0.041]], sharpness: 0.24 },
  },
  character: { rig: 'humanoid', model: 'man', motion: 'aquatic', outfit: 'survivor',
    radius: 0.36, height: 1.8, maxStep: 0.28, acceleration: 9.81, jumpSpeed: 5.2 },
  systems: ['pilot', 'rescue'],
  actions: ['tread', 'swim', 'sit'],
  camera: { fov: 70, distance: 10, response: 6, elevation: 2.6, speedGain: 0.18 },
  visuals: { quality: 1, far: 540, exposure: 1, span: 80, range: 120,
    fog: { color: 0x183349, density: 0.0047,layer:{height:105,variation:.10,frequency:.018,strength:.68,clear:1.5} },
    sunlight: { color: 0xadcdff, intensity: 3.48, fill: 0xb1d6ff, ground: 0x577496, ambient: 1.05, strength: 0.158 },
    rim: { color: 0xffcf91, intensity: 0.82, position: [1,2,5] }, nightPalette: true },
  assets: { survivor: { kind: 'outfit', headScale: 0.77, skin: 0xd68e68, trousers: 0x192332 },
    liner: { kind: 'prefab' }, refuge: { kind: 'prefab' } },
  budgets: { voices: 12, particles: 24 },
  rules: { start: { x: 0, z: 72 }, duration: 240, transferSeconds: 2, pickupRadius: 6, dockRadius: 10, speedLimit: 2, cargoMass: 34 },
  quests: [{ id: 'rescue', next: 'dock' }, { id: 'dock' }],
})
