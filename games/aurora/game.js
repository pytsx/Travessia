import { defineGame } from '@travessia/engine'

export const gameSpec = defineGame({
  apiVersion: 1, id: 'aurora',
  world: { generator: 'terrain', size: [1000, 1000], resolution: 500, seed: 17836,
    biome: 'city', weather: 'clear', hour: 10,
    districts: { cell: 100, edge: 12, splitChance: 0.38, laneChance: 0.56, laneWidth: 8, floorRange: [6,10,3,5] },
    relief: [{ amplitude: 8, frequency: 1/165 }, { amplitude: 1.3, frequency: 1/72, x: 12, z: -5 }] },
  character: { rig: 'humanoid', model: 'man', motion: 'ground', outfit: 'courier',
    radius: 0.36, height: 1.8, maxStep: 0.28, acceleration: 9.81, jumpSpeed: 5.2, eye: 1.62 },
  systems: ['city'],
  actions: ['idle', 'walk', 'run', 'drive', 'interact'],
  camera: { fov: 68, distance: 4.8, response: 8, vehicleDistance: 8, elevation: 0.34, tilt: 0.37 },
  visuals: { quality: 0, far: 260, exposure: 1, span: 78, range: 50,
    fog: { color: 0xffdfb9, near: 60, far: 195,layer:{height:95,variation:.10,frequency:.025,strength:.65} },
    sunlight: { color: 0xffdfb0, fill: 0xc2e1ff, ground: 0xffbb99 } },
  assets: { courier: { kind: 'outfit', face: 0, coat: 0xed9529, trousers: 0x283c57, skin: 0xc58960, hair: 0x34251e } },
  budgets: { voices: 12, particles: 256 },
  rules: { walk: 4, sprint: 8, start: { x: 6, z: 34 }, vehicle: { x: 3, z: 31 },
    hospital: { x: 9, z: 105 }, population: [20, 100, 500], traffic: [8, 32, 90],
    navigation: { extent: 104, spacing: 2, agents: 6, queries: 2 } },
  quests: [
    { id: 'deliver', next: 'pursue', radius: 6, x: 3, z: -109 },
    { id: 'pursue', next: 'rescue', radius: 9, x: 3, z: -165 },
    { id: 'rescue', next: 'deliver', radius: 6, x: -91, z: 9 },
  ],
})
