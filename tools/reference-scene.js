import * as T from '@travessia/engine/three'
import { defineGame, generateWorld, monitor, spawnCharacter } from '@travessia/engine'
import { characterController, prepareCharacters } from '@travessia/engine/character-controller'
import { rigidWorld, rigidStep } from '@travessia/engine/rigid-bodies'
import { actors, humanCharacter, fittedOutfit } from '@travessia/engine/humans'
import { Display, followCamera } from '@travessia/engine/graphics'
import { placePrefabs } from '@travessia/engine/assets'

// Average blocks of actual framebuffer pixels to tolerate subpixel differences.
function thumbnail(gl) {
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight
  const data = new Uint8Array(w * h * 4)
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data)
  if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw Error('Framebuffer unavailable')
  const values = new Float64Array(32 * 18 * 3)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const pixel = 4 * (j * w + i)
    const bin = 3 * (Math.floor(j * 18 / h) * 32 + Math.floor(i * 32 / w))
    for (let c = 0; c < 3; c++) values[bin + c] += data[pixel + c]
  }
  return btoa(String.fromCharCode(...values.map(v => Math.round(v * 32 * 18 / (w * h)))))
}

const raf = () => new Promise(requestAnimationFrame)
export async function reference(game) {
  const spec = defineGame({
    ...game, variants: [],
    world: { generator: 'terrain', seed: 7203, size: [24, 24], resolution: 48,
      biome: 'meadow', weather: 'clear', hour: 11, relief: [{ amplitude: 0.3, frequency: 0.15 }],
      structures: [{ asset: 'post', x: -2, z: -2 }, { asset: 'post', x: 2, z: -2 }] },
    character: { ...game.character, motion: 'ground', outfit: 'reference', model: 'man' },
    actions: ['idle', 'walk', 'run'],
    assets: { ...game.assets, reference: { kind: 'outfit', coat: 0xb65731, trousers: 0x344157 },
      post: { kind: 'prefab', collider: { shape: 'box', halfX: 0.26, halfZ: 0.26, height: 2 } } },
    camera: { fov: 57, response: game.camera.response, distance: 3.7 },
    visuals: { quality: 0, far: 100, exposure: 1 },
  })
  const [library] = await Promise.all([actors(), prepareCharacters()])
  const display = Display.forGame(document.querySelector('canvas'), spec)
  const scene = new T.Scene()
  scene.background = new T.Color(0xbfdde7)
  const sun = new T.DirectionalLight(0xfff2d9, 2.1)
  sun.position.set(-3, 6, 2)
  scene.add(sun, new T.HemisphereLight(0xddfaff, 0x736156, 1.6))
  const field = generateWorld(spec.world)
  const ground = new T.PlaneGeometry(...spec.world.size, field.resolution, field.resolution).rotateX(-Math.PI / 2)
  field.heights.forEach((y, i) => ground.attributes.position.setY(i, y))
  ground.computeVertexNormals()
  const mesh = (geometry, color) => new T.Mesh(geometry, new T.MeshStandardMaterial({ color }))
  scene.add(mesh(ground, 0x729573))
  const post = mesh(new T.BoxGeometry(0.52, 2, 0.52).translate(0, 1, 0), 0xc5b38f)
  const props = await placePrefabs(field, spec.assets, { post })
  scene.add(props.root)
  const capsule = characterController(spec, field)
  const physics = rigidWorld(field)
  const ball = mesh(new T.SphereGeometry(0.32, 16, 12), 0xd38823)
  scene.add(ball)
  physics.add({ id: 3, shape: 'ball', r: 0.32, height: 0.64, dynamic: true, x: -1.1, y: 1.7, z: -0.8 })
  function actor(x, z, npc) {
    const root = new T.Group()
    scene.add(root)
    const rig = humanCharacter(root, library, spec, { model: npc ? 'woman' : 'man' })
    const body = spawnCharacter(spec, { x, z, yaw: npc ? Math.PI : 0 })
    const outfit = spec.assets[spec.character.outfit]
    fittedOutfit(rig, rig.source, { coat: new T.Color(npc ? 0x2c7690 : outfit.coat),
      trousers: new T.Color(outfit.trousers), skin: new T.Color(0xbe8b66), shoes: new T.Color(0x2d2624) })
    rig.face({})
    const motion = rig.motion({ floor: field.height })
    const arms = rig.perspective()
    return { body, arms, root, pose(t) {
      root.position.set(body.x, field.height(body.x, body.z) + body.y + (body.support ?? 0), body.z)
      root.rotation.y = Math.PI - body.yaw
      motion.pose(rigidStep, t, body)
    } }
  }
  const hero = actor(0, 2, false), npc = actor(1.1, -1, true)
  const camera = followCamera(display.cam, spec.camera)
  const obstacles = [...props.colliders, { id: 4, x: 1.1, z: -1, bottom: 0, top: 1.8, r: npc.body.r }]
  capsule.sync(obstacles)
  let frame = 0
  function draw(first) {
    const t = frame++ * rigidStep
    physics.step()
    const pos = physics.pose(3)
    ball.position.set(pos.x, pos.y + 0.32, pos.z)
    capsule.step(hero.body, rigidStep, { dx: 0, dz: -0.018 })
    hero.pose(t)
    npc.pose(t)
    const external = camera.update(rigidStep, { body: hero.body, eye: hero.root.position.y + 1.6,
      third: !first, pitch: first ? -0.64 : -0.19, height: field.height, obstacles })
    if (external === first) throw Error('Unexpected camera collision')
    hero.arms(!external)
    display.render(scene)
  }
  try {
    draw(false)
    const loadMs = performance.now() - window.referenceStart
    for (let i = 0; i < 8; i++) { await raf(); draw(false) }
    monitor.reset(spec.id)
    for (let i = 0; i < 90; i++) {
      const now = await raf()
      monitor.begin(now, true, performance.now())
      draw(i >= 45)
      monitor.end()
    }
    monitor.begin(await raf(), false, performance.now())
    const { meanFps, p95FrameMs, heapBytes, frames } = monitor.report()
    const images = []
    for (const first of [false, true]) {
      draw(first)
      images.push(thumbnail(display.gl.getContext()))
    }
    return { id: spec.id, loadMs, meanFps, p95FrameMs, heapBytes, frames, images }
  } finally {
    physics.dispose()
    capsule.dispose()
    display.dispose()
  }
}
