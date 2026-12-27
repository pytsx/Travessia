import { fixedStep } from '@travessia/engine'
import { Vector3 } from '@travessia/engine/three'
import { createVfx } from '@travessia/engine/vfx'
import { mountVfxPanel } from './panel.js'

// Adapter only. Lab owns the frame, scene, pose, selection and accepted hits.
export function vfxPreview({ scene, canvas, gl, cam, particles, selection, height }) {
  let fx, recipe, mode, binding, paused, time, delta = 0, steps = 0
  let previousSim, lastTime, seen, options, contacts = 0
  const path = new Vector3()
  function stop() {
    fx?.dispose()
    fx = binding = recipe = mode = options = seen = undefined
    paused = false
    steps = 0
    contacts = 0
    panel.clear()
  }
  function move(t) {
    // An editor sample transform. The exact same bindings work for a
    // native bone or a simulated object with no authored motion here.
    if (mode === 'path') {
      const phase = t * 2.35 - 1.4
      path.set(1.42 * Math.sin(phase), height() + 1.12 + .34 * Math.sin(2 * phase), .65 * Math.cos(phase))
    } else path.set(0, height() + .04, 0)
  }
  function start(next, anchor) {
    const root = selection()
    const target = anchor.startsWith('hand_') ? root?.getObjectByName(anchor)
      : anchor === 'selected' ? root : path
    if (!target) {
      stop()
      throw Error('Selecione ' + (anchor === 'selected' ? 'um objeto.' : 'um humano.'))
    }
    const sockets = Object.create(null)
    for (const component of next.components) if (component.socket) {
      const bone = root?.getObjectByName(component.socket)
      if (!bone) {
        stop()
        throw Error('Vínculo ausente · ' + component.socket)
      }
      sockets[component.socket] = bone
    }
    binding = target !== path || Object.keys(sockets).length ? root : undefined
    options = { follow:target, sockets }
    recipe = next
    mode = anchor
    time = steps = contacts = 0
    paused = false
    seen = undefined
    fx?.reset()
    move(0)
    fx ??= createVfx(scene,{particles, effects:4, segments:192, spheres:8})
    if (mode === 'impact') {
      seen = new WeakSet(previousSim?.impacts)
      delete options.follow
    } else fx.play(recipe, options)
    fx.update(0, cam.position)
    panel.metrics(fx.stats)
  }
  const panel = mountVfxPanel({
    start, stop, get active() { return !!fx }, get paused() { return paused },
    toggle() { paused = !paused; fx.freeze(paused) },
    step() { if (paused) steps = Math.min(240, steps + 1) },
  })

  function advance(dt) {
    if (mode !== 'impact') {
      time += dt
      move(time)
      if (!fx.stats.effects) {
        time = 0
        move(0)
        fx.play(recipe, options)
      }
    }
    fx.update(dt, cam.position)
  }
  if (typeof __TEST__ !== 'undefined' && __TEST__) {
    Object.defineProperty(canvas, '__vfxTest', {value: () => ({
      stats:fx ? {...fx.stats} : null, allocations:fx?.allocations,
      paused, time, contacts, calls:gl.info.render.calls, geometries:gl.info.memory.geometries,
    })})
  }
  return {
    stop,
    elapsed(dt) { delta = dt },
    draw(sim, clock, playing) {
      const dt = previousSim === sim ? Math.max(0, clock - lastTime) : 0
      previousSim = sim
      lastTime = clock
      if (!fx) return
      if (playing || (binding && binding !== selection())) return stop()
      if (paused && !steps) {
        if (seen) for (const hit of sim.impacts) seen.add(hit)
        return
      }
      if (mode === 'impact') {
        for (const hit of sim.impacts) if (!seen.has(hit)) {
          seen.add(hit)
          options.position = hit
          fx.play(recipe,options)
          contacts++
        }
        advance(dt)
      } else if (paused) {
        fx.freeze(false)
        for (let i = 0; i < steps; i++) advance(fixedStep)
        steps = 0
        fx.freeze()
      } else advance(delta)
      panel.metrics(fx.stats)
    },
  }
}
