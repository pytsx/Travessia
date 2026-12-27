import * as T from '@travessia/engine/three'
import { Display, dispose } from '@travessia/engine/graphics'
import { ActorPool, createWorld, fixedStep, spatialAudio, createAudioCues, random } from '@travessia/engine'
import { humanCharacter, fittedOutfit } from '@travessia/engine/humans'
import { bodyClips, createBodyActions } from '@travessia/engine/body-actions'
import { createFacialPresentation } from '@travessia/engine/facial'
import { createVfx } from '@travessia/engine/vfx'
import { actionRuntime, compileAction } from '@travessia/engine/actions'
import { physicalHost, layout, source, goal } from './host.js'
import { input, facts, library } from './pilots.js'

// Three local non-musical cues, generated once. Spatialization and lifetime stay with the engine.
export function soundBank(context) {
  const mixer = spatialAudio(context.destination, { limit: 6 })
  function noise(length, filter) {
    const buffer = context.createBuffer(1, Math.floor(context.sampleRate * length), context.sampleRate)
    const data = buffer.getChannelData(0),
      rng = random(415)
    let value = 0
    for (let i = 0; i < data.length; i++) {
      const p = i / data.length
      value += (rng() * 2 - 1 - value) * filter
      data[i] = value * (length > 0.6 ? p : Math.exp(-6 * p))
    }
    return () => buffer
  }
  const audio = createAudioCues(
    mixer,
    Object.fromEntries(
      ['wind', 'click', 'chime'].map((k, i) => [
        k,
        {
          category: 'foley',
          priority: 2,
          anchor: 'world',
          asset: noise([0.85, 0.16, 0.36][i], [0.07, 0.68, 0.21][i]),
          options: { level: 0.32 },
        },
      ]),
    ),
    { limit: 6 },
  )
  return {
    audio,
    dispose() {
      audio.dispose()
      mixer.dispose()
    },
  }
}
function model(scene, geometry, color, x, y, z) {
  const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({ color, roughness: 0.72 }))
  mesh.position.set(x, y, z)
  mesh.receiveShadow = mesh.castShadow = true
  scene.add(mesh)
  return mesh
}
function environment(scene, blocks, scenario) {
  scene.background = new T.Color(0xe0e4db)
  scene.fog = new T.FogExp2(0xe0e4db, 0.13)
  const sun = new T.DirectionalLight(0xffefd9, 2.45)
  sun.position.set(-2, 4, 3)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 })
  sun.shadow.normalBias = 0.009
  sun.shadow.mapSize.set(768, 768)
  scene.add(sun, new T.HemisphereLight(0xf0fbff, 0xffe2ce, 1.7))
  const floor = model(scene, new T.PlaneGeometry(100, 100), 0xc6ccc4, 0, -0.004, 0)
  floor.rotation.x = -Math.PI / 2
  floor.castShadow = false
  const grid = new T.GridHelper(28, 56, 0x83948b, 0x83948b)
  grid.material.transparent = true
  grid.material.opacity = 0.19
  scene.add(grid)
  let box
  for (const b of blocks) {
    const mesh = model(
      scene,
      new T.BoxGeometry(b.halfX * 2, b.height, b.halfZ * 2),
      [0, 0xcf6329, 0x456366, 0x667c79][b.id],
      b.x,
      b.y + b.height / 2,
      b.z,
    )
    if (b.id === 1) {
      box = mesh
      for (const x of [-0.087, 0.087]) model(box, new T.BoxGeometry(0.019, 0.315, 0.244), 0x633c2d, x, 0, 0)
    }
  }
  if (['hold', 'tap'].includes(scenario)) {
    model(scene, new T.CylinderGeometry(0.035, 0.05, 1.3), 0x475559, goal.x, 0.65, goal.z)
    for (let i = 0; i < 3; i++) {
      const m = model(
        scene,
        new T.CylinderGeometry(0.32 - 0.11 * i, 0.32 - 0.11 * i, 0.034, 40),
        i === 1 ? 0xf8e4bd : 0xc94d2d,
        goal.x,
        goal.y,
        goal.z - i * 0.022,
      )
      m.rotation.x = Math.PI / 2
    }
  }
  const ball = model(scene, new T.SphereGeometry(0.082, 16, 12), 0xff8128, 0, 0, 0)
  ball.material.emissive.setHex(0xff5210)
  ball.visible = false
  return { box, ball }
}
function actor(scene, data) {
  const rig = humanCharacter(scene, data, {
    character: { model: 'man', motion: 'actions' },
    actions: bodyClips,
  })
  const skin = new T.Color(0xc38c6e),
    hair = new T.Color(0x38271f)
  fittedOutfit(rig, rig.source, {
    skin,
    hair,
    coat: new T.Color(0x1a7273),
    trousers: new T.Color(0x293843),
    shoes: new T.Color(0x332524),
    fullHead: false,
  })
  const face = createFacialPresentation(rig.face({ hair, skin }))
  const base = rig.motion({ floor: () => 0 })
  const body = { ...source }
  for (let i = 0; i < 20; i++) base(fixedStep, body)
  return {
    rig,
    face,
    body,
    base,
    bones: rig.bones,
    clips: data.clips,
    sockets: { tip: rig.bones.hand_r },
    pose: createBodyActions(rig, data.clips, base),
    mask: rig.perspective(),
  }
}
function stage(data, audio, label) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(43, 1, 0.04, 42)
  const pool = new ActorPool({ archetype: () => label })
  const prepared = pool.reserve(label, () => actor(scene, data))
  const fx = createVfx(scene, { particles: 96, segments: 192, effects: 3, spheres: 8 })
  let charge = 0,
    shake = {},
    sound = '—',
    permission = true,
    host,
    blocks,
    arena,
    run,
    engine,
    timing,
    document,
    edge = 0
  const lib = library((meta) => {
    if (!pool.available(label)) return null
    const slot = pool.acquire(meta.id)
    return {
      ...slot,
      fx,
      audio,
      resolve(step) {
        const block = blocks.find((b) => b.id === 1)
        if (step.target !== 'box' || !block || !permission) return null
        const position = host ? host.anchor() : { x: block.x, y: block.y + 0.155, z: block.z - 0.12 }
        return position ? { authorized: true, targetId: step.target, position } : null
      },
      release() {
        pool.release(slot)
        slot.face.neutralize(true)
      },
      suspend: (b) => fx.freeze(b),
      progress: (v) => (charge = v),
      camera: (v) => (shake = v),
      sound: (status) => (sound = status),
    }
  })
  const room = new T.Group()
  scene.add(room)
  function clean() {
    engine?.dispose()
    host?.dispose()
    host = null
    fx.reset()
    if (arena) {
      dispose(room)
      room.clear()
      arena = null
    }
  }
  function validate(doc) {
    const plan = compileAction(doc, lib.registry)
    if (plan.tracks.some((t) => t.kind === 'vfx' && !['tip', '$socket'].includes(t.params.socket)))
      throw Error('Socket indisponível no ator')
    // Dry admission validates dependent tracks and combined native recipes without acquiring.
    const dry = actionRuntime({
      registry: lib.registry,
      present: (meta) => {
        lib.present(meta)
        return () => null
      },
      session: 'check',
      mode: 'preview',
    })
    dry.start(plan, input, { edge: 1, facts })
    dry.dispose()
    return plan
  }
  function start(plan, scenario, condition, live) {
    clean()
    document = plan
    permission = condition === 'ok'
    sound = '—'
    shake = {}
    charge = 0
    if (live) host = physicalHost(scenario, condition)
    blocks = layout(scenario, condition)
    arena = environment(room, blocks, scenario)
    scene.background = room.background
    scene.fog = room.fog
    prepared.mask(false)
    for (let i = 0; i < 30; i++) prepared.base(fixedStep, prepared.body)
    engine = actionRuntime({
      ...lib,
      session: label,
      mode: live ? 'live' : 'preview',
      host: host ?? undefined,
      limit: 1,
    })
    run = engine.start(plan, input, { edge: ++edge, facts })
    timing = 0
    fx.update(0)
    return plan.duration
  }
  function step() {
    timing++
    if (engine.active) run.tick()
    else prepared.base(fixedStep, prepared.body)
    host?.step()
    fx.update(fixedStep)
  }
  function draw(gl, w, h, first) {
    const box = host?.box
    if (box) arena.box.position.set(box.x, box.y + 0.155, box.z)
    arena.ball.visible = !!host?.shot
    if (host?.shot) arena.ball.position.copy(host.shot)
    prepared.mask(first)
    if (first) {
      camera.fov = 85
      camera.position.set(0, 1.605, -0.06)
      camera.lookAt(0, 1.29, 0.65)
    } else {
      camera.fov = 40
      camera.position.set(-1.93, 1.55, 2.34)
      camera.lookAt(0, 0.94, 0.19)
    }
    camera.position.x += shake.x || 0
    camera.position.y += shake.y || 0
    camera.rotateZ(shake.roll || 0)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    gl.clear()
    gl.render(scene, camera)
    const status = run.inspect()
    return {
      ...status,
      time: timing,
      duration: document.duration,
      charge,
      sound,
      events: status.events,
      physical: host?.events ?? [],
      calls: gl.info.render.calls,
      particles: fx.stats.particles,
      peak: fx.stats.peakParticles,
      effects: fx.stats.effects,
      leases: pool.stats().active,
    }
  }
  return {
    start,
    validate,
    step,
    draw,
    get run() {
      return run
    },
    dispose() {
      clean()
      pool.retire(prepared)
      fx.dispose()
      prepared.face.dispose()
      prepared.rig.skeleton.dispose()
      dispose(scene)
    },
  }
}
export function comparison(canvas, data, audio) {
  const display = new Display(canvas),
    gl = display.gl
  gl.shadowMap.enabled = true
  gl.setScissorTest(true)
  const pair = ['a', 'b'].map((label) => stage(data, audio, label))
  const clock = createWorld([
    {
      step() {
        for (const s of pair) s.step()
      },
    },
  ])
  function draw(first) {
    const ratio = Math.min(window.devicePixelRatio, 1.5, 1440 / canvas.clientWidth)
    const w = Math.floor((canvas.clientWidth * ratio) / 2),
      h = Math.floor(canvas.clientHeight * ratio)
    if (canvas.width !== w * 2 || canvas.height !== h) gl.setDrawingBufferSize(w * 2, h, 1)
    return pair.map((stage, i) => {
      gl.setViewport(i * w, 0, w, h)
      gl.setScissor(i * w, 0, w, h)
      return stage.draw(gl, w, h, first)
    })
  }
  return {
    clock,
    pair,
    draw,
    dispose() {
      clock.dispose()
      pair.forEach((s) => s.dispose())
      display.dispose()
    },
  }
}
