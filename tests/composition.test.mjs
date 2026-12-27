import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import { defineGame, gameSystems, objectives, generateWorld, spawnCharacter } from '@travessia/engine'
import { followCamera } from '@travessia/engine/graphics'
import { placePrefabs, retargetAction, loadModel, instantiateModel } from '@travessia/engine/assets'
import { rigidWorld } from '@travessia/engine/rigid-bodies'
import { characterController } from '@travessia/engine/character-controller'
import { routePlanner } from '@travessia/engine/navigation'
import { scene } from '@travessia/engine/scene'
import { recorder } from '../engine/src/diagnostics.js'
import { gameSpec as ocean } from '../games/titanic/game.js'
import { gameSpec as forest } from '../games/divina-comedia/game.js'
import { schema as forestSchema } from '../games/divina-comedia/schema.js'
import { schema as oceanSchema } from '../games/titanic/schema.js'
import { blank, makeWorld, simulate, validate } from '../studio/world.js'

const terrain = { generator: 'terrain', seed: 412, size: [16, 10], resolution: 32,
  biome: 'park', weather: 'clear', hour: 13 }

test('Contratos são JSON imutável, com validação antes de iniciar a simulação', () => {
  for (const spec of [ocean, forest]) {
    assert.deepEqual(defineGame(JSON.parse(JSON.stringify(spec))), spec)
    assert.ok(Object.isFrozen(spec.character) && Object.isFrozen(spec.world.size))
    assert.equal(spawnCharacter(spec).r, spec.character.radius)
  }
  for (const invalid of [
    { apiVersion: 0 }, { actions: ['swim'] }, { actions: ['walk', 'walk'] },
    { quests: [{ id: 'start', next: 'lost' }] }, { assets: {} }, { budgets: { voices: -1 } },
    { character: { ...forest.character, height: 0.5 } },
    { camera: { ...forest.camera, fov: 205 } },
    { world: { ...terrain, structures: [{ asset: 'courier', x: 0, z: 0 }] } },
    { world: { ...terrain, water: { components: [], current: ['a', 1] } } },
  ]) assert.throws(() => defineGame({ ...forest, ...invalid }))
  const pilot = { apiVersion: 1, step() {} }, rescue = { apiVersion: 1, step() {} }
  assert.deepEqual(gameSystems(ocean, { rescue, pilot }), [pilot, rescue])
  assert.throws(() => gameSystems(ocean, { pilot }), /rescue/)
  assert.throws(() => gameSystems(ocean, { pilot, rescue: { ...rescue, apiVersion: 2 } }), /rescue/)
  const cyclic = {}
  cyclic.ref = cyclic
  assert.throws(() => defineGame({ ...forest, rules: cyclic }), /rules/)
  assert.throws(() => objectives(ocean, { rescue: () => true }), /dock/)
  const next = objectives(ocean, { rescue: n => n === 9, dock: () => true })
  assert.equal(next('rescue', 8), 'rescue')
  assert.equal(next('rescue', 9), 'dock')
  assert.equal(next('dock'), null)
})

test('Divina opts into existing HDR by default; other games retain their existing default', () => {
  assert.equal(forest.visuals.postprocessing,true)
  assert.equal(ocean.visuals.postprocessing,undefined)
  assert.throws(()=>defineGame({...forest,visuals:{...forest.visuals,postprocessing:'true'}}),/visuals/)
  assert.equal(defineGame({...forest,visuals:{...forest.visuals,postprocessing:false}}).visuals.postprocessing,false)
})

test('Mundo reproduzível, clareiras de caminhos e instâncias com colisão de prefab', async () => {
  const spec = { ...terrain, relief: [{ amplitude: 2, frequency: 0.25 }],
    vegetation: { asset: 'post', count: 100 },
    paths: [{ from: [-8, 1], to: [8, 1], width: 2 }],
    structures: [{ asset: 'post', x: 2, z: -3, radius: 2, scale: 2 }] }
  const a = generateWorld(spec), b = generateWorld(structuredClone(spec))
  assert.deepEqual(a.heights, b.heights)
  assert.deepEqual(a.vegetation, b.vegetation)
  assert.notDeepEqual(a.heights, generateWorld({ ...spec, seed: 413 }).heights)
  assert.deepEqual(a.bounds, { x: 8, z: 5 })
  assert.ok(a.vegetation.length > 0 && a.vegetation.length < 100)
  for (const { x, z, y } of a.vegetation) {
    assert.equal(y, a.height(x, z))
    assert.ok(Math.abs(z - 1) >= 1 && Math.hypot(x - 2, z + 3) >= 2)
  }
  const post = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial())
  const props = await placePrefabs(a, { post: { kind: 'prefab',
    collider: { shape: 'box', height: 1, halfX: 0.4, halfZ: 0.5 } } }, { post })
  assert.equal(props.colliders.length, a.vegetation.length + 1)
  assert.equal(props.colliders[0].halfX, 0.8)
  let batches = 0
  props.root.traverse(o => { if (o.isInstancedMesh) batches++ })
  assert.equal(batches, 1)
})

test('Cena autoral preserva altura e aceita a cápsula sem gerar relevo', () => {
  const field = generateWorld(ocean.world, { height: () => 2.1 })
  assert.equal(field.heights, undefined)
  assert.equal(field.structures[0].y, 2.1)
  const controller = characterController(ocean, field)
  try {
    const body = spawnCharacter(ocean)
    controller.sync([])
    for (let i = 0; i < 30; i++) controller.step(body, 1 / 60, { dz: 0.03 })
    assert.ok(body.grounded && body.z > 0.8 && Math.abs(body.support) < 0.01)
  } finally { controller.dispose() }
})

test('Câmera recua de uma caixa rotacionada, libera sobre degrau e preserva o corpo', () => {
  const camera = new T.PerspectiveCamera(forest.camera.fov)
  const follow = followCamera(camera, { ...forest.camera, shoulder: 0 })
  const body = Object.freeze(spawnCharacter(forest))
  const wall = { x: 0, z: 2, halfX: 0.1, halfZ: 2, yaw: Math.PI / 2, bottom: 0, top: 3 }
  const frame = { body, third: true, eye: 1.62, obstacles: [wall] }
  assert.ok(follow.update(1, frame))
  assert.ok(camera.position.z > 1.6 && camera.position.z < 1.8)
  wall.top = 0.3
  follow.update(1, frame)
  assert.ok(camera.position.z > 3.3)
  assert.equal(follow.update(1, { ...frame, third: false, zoom: 1 }), false)
  assert.equal(camera.position.z, 0)
  assert.equal(camera.fov, forest.camera.fov - forest.camera.zoom)
})

test('Rapier emite entrada e saída do sensor e integra força conforme a massa', () => {
  const world = rigidWorld(generateWorld(terrain))
  try {
    world.add({ id: 1, shape: 'box', x: 0, y: 0, z: 0, height: 3, halfX: 0.5, halfZ: 0.5, sensor: true })
    world.add({ id: 2, shape: 'ball', x: 0, y: 1, z: 0, height: 0.5, r: 0.25, dynamic: true, mass: 2 })
    const events = []
    world.step(event => events.push(event))
    assert.ok(world.force(2, 600, 0, 0))
    for (let i = 0; i < 20; i++) world.step(event => events.push(event))
    assert.deepEqual(events, [{ sensor: 1, body: 2, entered: true }, { sensor: 1, body: 2, entered: false }])
    assert.ok(world.pose(2).x > 1.4 && world.pose(2).x < 1.7)
    assert.throws(() => world.force(2, 0, NaN, 0))
  } finally { world.dispose() }
})

test('Rotas limitam consultas por passo, invalidam destino móvel e toleram setor indisponível', () => {
  const surface = { height: () => 0 }
  const planner = routePlanner({ path(a, b) {
    if (b.x > 5) throw Error('tile')
    return [a, { x: 0, z: 2 }, b]
  } }, surface, { agents: 2, queries: 1 })
  const a = { x: 0, z: 0 }, target = { x: 4, z: 0 }
  planner.begin()
  assert.equal(planner.waypoint(a, target, 0).z, 2)
  assert.equal(planner.waypoint({ ...a, navigation: null }, target, 1), target)
  assert.equal(planner.stats.queries, 1)
  target.x = 7
  planner.begin()
  assert.equal(planner.waypoint(a, target, 0), target)
  assert.equal(planner.stats.fallbacks, 1)
})

test('Studio valida ambos os jogos e mantém compatibilidade com documentos sem modelo', () => {
  for (const schema of [forestSchema, oceanSchema]) {
    const edited = schema.initial()
    const load = scene(schema).load
    assert.deepEqual(load(edited), edited)
    edited.entities[0].x = schema.x + 1
    assert.throws(() => load(edited), /fora/i)
  }
  const forestDoc = forestSchema.initial()
  Object.assign(forestDoc.entities[0], { x: 0, z: 43 })
  assert.throws(() => scene(forestSchema).load(forestDoc), /Libere a entrada/)
  const oceanDoc = oceanSchema.initial()
  oceanDoc.entities.splice(1, 1)
  assert.throws(() => scene(oceanSchema).load(oceanDoc), /Preserve as nove pessoas/)
  assert.doesNotThrow(() => validate(blank()))
  assert.throws(() => validate({ ...blank(), model: 'unknown' }))
})

test('glTF embutido compartilha recursos, traz colisor e reproduz animação em instâncias independentes', async () => {
  const data = new Float32Array([0,0,0, 1,0,0, 0,1,0, 0,1, 0,0,0, 1,0,0])
  const json = {
    asset: { version: '2.0', extras: { travessia: { collider: { shape: 'box', height: 1, halfX: 0.4, halfZ: 0.25 } } } },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'Cube', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: 68, uri: 'data:application/octet-stream;base64,' + Buffer.from(data.buffer).toString('base64') }],
    bufferViews: [{ buffer: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 8 },
      { buffer: 0, byteOffset: 44, byteLength: 24 }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0,0,0], max: [1,1,0] },
      { bufferView: 1, componentType: 5126, count: 2, type: 'SCALAR', min: [0], max: [1] },
      { bufferView: 2, componentType: 5126, count: 2, type: 'VEC3' },
    ],
    animations: [{ channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }],
      samplers: [{ input: 1, output: 2 }] }],
  }
  const encode = () => new TextEncoder().encode(JSON.stringify(json)).buffer
  const input = encode()
  const model = await loadModel(input)
  assert.equal(model, await loadModel(input))
  const a = instantiateModel(model), b = instantiateModel(model)
  a.animate(0.5)
  assert.equal(a.root.getObjectByName('Cube').position.x, 0.5)
  assert.equal(b.root.getObjectByName('Cube').position.x, 0)
  const doc = blank()
  doc.entities.push({ id: 1, kind: 'glb', asset: 'glb-1', x: 0, y: 0, z: 0, yaw: 0, scale: 2, solid: true })
  const sim = simulate(doc, makeWorld(doc), new Map([['glb-1', { model }]]))
  try { assert.equal(sim.colliders()[0].halfZ, 0.5) } finally { sim.dispose() }
  json.asset.extras.travessia.collider.height = -1
  await assert.rejects(loadModel(encode()))
})

test('Retarget adapta rotação local sem mudar o comprimento dos ossos', () => {
  const a = new T.Bone(), b = new T.Bone()
  b.rotation.y = 0.57
  b.position.y = 2
  const clip = new T.AnimationClip('test', 1, [new T.QuaternionKeyframeTrack('a.quaternion', [0], [0,0,0,1])])
  const result = retargetAction(clip, { a }, { b }, { a: 'b' })
  assert.equal(result.tracks[0].name, 'b.quaternion')
  assert.ok(Math.abs(result.tracks[0].values[1] - b.quaternion.y) < 1e-6)
  assert.equal(b.position.y, 2)
})

test('p95 considera os últimos intervalos completos e o reset elimina amostras', () => {
  const log = recorder(() => 0, 20)
  let t = 0
  for (const dt of [999, ...Array(18).fill(15), 21, 58]) {
    log.begin(t, true, t)
    log.end()
    t += dt
  }
  log.begin(t, false, t)
  assert.equal(log.report().p95FrameMs, 21)
  log.reset()
  assert.equal(log.report().p95FrameMs, null)
})
