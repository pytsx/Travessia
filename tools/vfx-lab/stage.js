import * as T from '@travessia/engine/three'
import { Display, enableLayeredAtmosphere } from '@travessia/engine/graphics'
import { environment, worldClimate, fixedStep, random } from '@travessia/engine'
import { gameSpec } from '../../games/divina-comedia/game.js'
import { atlas, Art } from '../../games/divina-comedia/src/arte.js'
import { makeLevel } from '../../games/divina-comedia/src/cenarios.js'
import { Cast } from '../../games/divina-comedia/src/elenco.js'
import { magicEffects } from '../../games/divina-comedia/src/magia.js'
import { layout, regions } from '../../games/divina-comedia/src/mundo.js'
import tapes from '../../dist/vfx-tapes.json'
import { createVfx, compileVfx } from '@travessia/engine/vfx'
import dust from '../../studio/vfx/dust.json'

// Original visuals are owned by lane A only. The game is absent from this bundle.
function original({ root, overlay, hero, vm, g, camera }) {
  const a = magicEffects(root, hero, 0, {
    root: vm.root,
    camera: vm.camera,
    scene: overlay,
    get active() {
      return vm.active
    },
  }, {historicalFlight:true})
  const fx = createVfx(root),
    recipe = compileVfx(dust)
  let rng
  return {
    reset() {
      a.reset()
      fx.reset()
      rng = random(741)
    },
    step(f, kind, tick) {
      if (kind === 'dust') {
        if (tick === 1) fx.play(recipe, { position: g.dust })
        fx.update(fixedStep)
        return
      }
      for (const e of f.events) {
        if (e.type === 'nova') a.burst(e)
        else {
          const prev = Math.random
          try {
            Math.random = rng
            a.sparks(g.field, { ...e, at: e.source })
          } finally {
            Math.random = prev
          }
        }
      }
      a.draw(g, camera, g.time, fixedStep)
    },
    stats() {
      return {
        segments: a.stats.count + fx.stats.segments,
        dropped: a.stats.dropped,
        particles: fx.stats.particles,
      }
    },
  }
}
export async function stage(canvas, width = 512, height = 384, reference = true) {
  const display = Display.forGame(canvas, gameSpec, { quality: 0, postprocessing: true }),
    { gl, cam: camera } = display
  // Fix resolution for every submission, including under software rendering.
  display.adapt = () => 1
  gl.setDrawingBufferSize(width, height, 1)
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  const scene = new T.Scene(),
    tex = await atlas(),
    art = new Art(tex)
  const first = tapes.fire[0]
  const g = {
    ...layout(0, 234890),
    i: 0,
    region: regions[0],
    data: { free: true },
    view: { yaw: 0, pitch: 0 },
    friends: [],
    mobs: [{ ...first.m }],
    p: { ...first.p },
    time: 0,
    shots: [],
    links: [],
    environment: environment(),
    eye(o) {
      return this.eyes[o === this.p ? 0 : 1]
    },
    effectiveAim() {
      return this.aim
    },
  }
  g.climate = worldClimate(g.field.spec)
  const animate = makeLevel(scene, art, g, 0)
  enableLayeredAtmosphere(scene)
  const cast = new Cast(scene, art, g),
    hero = cast.hero.group,
    vm = cast.hero.run.viewmodel
  for (const job of cast.preparation()) job()
  const room = new T.Scene()
  room.background = new T.Color(0x101725)
  room.fog = new T.FogExp2(0x22293c, 0.065)
  const sun = new T.DirectionalLight(0xffdbbd, 3)
  sun.position.set(-4, 7, 2)
  room.add(sun, new T.HemisphereLight(0xd7edff, 0x916f67, 1.2))
  const floor = new T.Mesh(new T.PlaneGeometry(42, 42), new T.MeshStandardMaterial({ color: 0x414653 }))
  floor.rotation.x = -Math.PI / 2
  room.add(floor)
  const slab = new T.Mesh(
    new T.BoxGeometry(0.82, 0.45, 0.7),
    new T.MeshStandardMaterial({ color: 0xb0a691, roughness: 0.89 }),
  )
  slab.position.y = 0.225
  room.add(slab)
  g.dust = new T.Vector3(0, 0.02, 0.38)
  const lanes = []
  function add(factory) {
    const root = new T.Group(),
      overlay = new T.Group()
    const api = factory({ root, overlay, hero, vm, g, camera })
    lanes.push({ root, overlay, api })
    return api
  }
  // The isolated route never constructs the original renderer.
  if (reference) add(original)
  else
    add(() => ({
      reset() {},
      step() {},
      stats() {
        return {}
      },
    }))
  let cursor = 0,
    kind = 'fire',
    third = false,
    mode = 'forest',
    world = scene
  function detach() {
    for (const l of lanes) {
      l.root.removeFromParent()
      l.overlay.removeFromParent()
    }
  }
  function reset() {
    detach()
    cursor = 0
    for (const l of lanes) l.api.reset()
    for (const slot of cast.slots) {
      slot.run.reset?.()
      slot.last = -1
    }
    display.post?.reset()
  }
  function setup(options) {
    kind = options.kind
    third = options.third
    mode = options.mode ?? 'forest'
    world = kind === 'dust' ? room : scene
    reset()
  }
  function seek(to) {
    if (!Number.isInteger(to) || to < 1 || to > 120) throw RangeError('tick')
    if (to < cursor) reset()
    detach()
    while (cursor < to) {
      const f = (tapes[kind] ?? tapes.fire)[cursor++]
      g.time = f.time
      g.aim = f.aim
      g.eyes = f.eyes
      if (kind === 'dust') {
        camera.position.set(1.65, 1.15, 2.65)
        camera.lookAt(0, 0.45, 0)
        camera.updateMatrixWorld()
      } else {
        for (const k of Object.keys(g.p)) if (!(k in f.p)) delete g.p[k]
        for (const k of Object.keys(g.mobs[0])) if (!(k in f.m)) delete g.mobs[0][k]
        Object.assign(g.p, f.p)
        Object.assign(g.mobs[0], f.m)
        g.shots = f.shots.map((s) => ({ ...s, from: s.owner ? g.p : g.mobs[0] }))
        g.links = f.links
        const p = g.p
        camera.position.set(p.x + (third ? 1.32 : 0), g.eye(p) + (third ? 0.7 : 0), p.z + (third ? 2.65 : 0))
        camera.lookAt(p.x, g.eye(p) - (third ? 1 : 0.75), p.z - 7)
        camera.updateMatrixWorld()
        cast.draw(g.time, camera, third, -1, 0)
      }
      for (const l of lanes) l.api.step(f, kind, cursor)
    }
    if (kind !== 'dust') animate(g.time, 0, camera)
  }
  function draw(index) {
    detach()
    const { root, overlay, api } = lanes[index]
    world.add(root)
    const hands = kind !== 'dust' && vm.active
    if (hands) vm.scene.add(overlay)
    const fog = world.fog?.density,
      exposure = gl.toneMappingExposure
    if (mode === 'mist' && fog) world.fog.density = 0.095
    const lighting = []
    if (mode === 'light' || mode === 'dark')
      world.traverse((o) => {
        if (!o.isDirectionalLight && !o.isHemisphereLight) return
        lighting.push([o, o.intensity])
        o.intensity *= mode === 'light' ? 3.5 : 0.15
      })
    if (mode === 'light') gl.toneMappingExposure = 1.8
    if (mode === 'dark') gl.toneMappingExposure = 0.52
    display.post?.reset()
    gl.info.autoReset = false
    gl.info.reset()
    const start = performance.now()
    display.present(world, hands ? vm.scene : undefined, hands ? vm.camera : undefined)
    const result = {
      ...api.stats(),
      tick: cursor,
      charge: g.p.charge,
      first: !!hands,
      stock: reference && lanes[0].root.parent === world,
      stockConstructed: reference,
      renderMs: performance.now() - start,
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      ...gl.info.memory,
      programs: gl.info.programs.length,
      hdr: display.postprocessing,
    }
    if (fog) world.fog.density = fog
    for (const [o, power] of lighting) o.intensity = power
    gl.toneMappingExposure = exposure
    detach()
    return result
  }
  return { add, setup, reset, seek, draw, gl, canvas }
}
