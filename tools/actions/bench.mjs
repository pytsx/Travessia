import assert from 'node:assert/strict'
import os from 'node:os'
import { Scene } from 'three'
import { actor, data, humans } from '../../tests/body-rig.mjs'
import { createBodyActions, bodyClips } from '@travessia/engine/body-actions'
import { createFacialPresentation } from '@travessia/engine/facial'
import { actionRuntime, compileAction } from '@travessia/engine/actions'
import { ActorPool, fixedStep } from '@travessia/engine'
import { createVfx } from '@travessia/engine/vfx'
import { examples, input, library, facts } from './pilots.js'
import { source } from './host.js'

const heap = () => {
  global.gc?.()
  return Math.round(process.memoryUsage().heapUsed / 1024)
}
function summary(c) {
  c.sort((a, b) => a - b)
  return [0.5, 0.95].map((p) => +c[Math.ceil(c.length * p) - 1].toFixed(4))
}
const run = (n) => {
  const before = heap(),
    fx = createVfx(new Scene(), { particles: n * 64, effects: n * 2, spheres: n * 2, segments: n * 80 })
  const pool = new ActorPool({ archetype: () => 1 })
  for (let i = 0; i < n; i++)
    pool.reserve(i, () => {
      const { rig, clips } = actor()
      const base = humans.groundActionMotion(rig, clips, { floor: () => 0, contextual: bodyClips })
      const face = createFacialPresentation(humans.humanHead(rig, data.man, 0x442112))
      return {
        rig,
        body: { ...source },
        base,
        pose: createBodyActions(rig, clips, base),
        clips,
        bones: rig.bones,
        face,
        fx,
        sockets: { tip: rig.bones.hand_r },
        camera() {},
        progress() {},
      }
    })
  const lib = library((m) => {
    const slot = pool.acquire(m.id)
    return {
      ...slot,
      release() {
        slot.face.neutralize(true)
        pool.release(slot)
      },
    }
  })
  const runtime = actionRuntime({ ...lib, session: 'measure', mode: 'preview', limit: n })
  const compile = [],
    tick = []
  let plan
  for (let i = 0; i < 100; i++) {
    const t = performance.now()
    plan = compileAction(examples.hold, lib.registry)
    if (i >= 20) compile.push(performance.now() - t)
  }
  const prepared = heap()
  let active, afterCancel
  for (let j = 0; j < 5; j++) {
    const all = Array.from({ length: n }, (_, i) =>
      runtime.start(plan, { ...input, actor: 'actor-' + i }, { edge: j + 1, facts }),
    )
    for (let i = 0; i < 72; i++) {
      const t = performance.now()
      for (const a of all) a.tick()
      fx.update(fixedStep)
      if (j > 0) tick.push((performance.now() - t) / n)
      if (i === 31 && j === 0) active = heap()
    }
    all.forEach((a) => a.cancel())
    for (let k = 0; k < 10; k++) {
      for (const a of all) a.tick()
      fx.update(fixedStep)
    }
    afterCancel = {
      leases: pool.stats().active,
      effects: fx.stats.effects,
      particles: fx.stats.particles,
      instances: runtime.active,
    }
    assert.deepEqual(Object.values(afterCancel), [0, 0, 0, 0])
  }
  const peak = fx.stats.peakParticles
  runtime.dispose()
  fx.dispose()
  for (const slot of [...pool.slots]) {
    slot.face.dispose()
    slot.rig.skeleton.dispose()
    pool.retire(slot)
  }
  return {
    n,
    compileMs: summary(compile),
    tickMs: summary(tick),
    peak,
    afterCancel,
    heapKiB: { before, prepared, active, disposed: heap() },
  }
}
console.log(
  JSON.stringify(
    {
      node: process.version,
      cpu: os.cpus()[0].model,
      platform: os.platform(),
      available: os.availableParallelism(),
      runs: [1, 10, 50].map(run),
    },
    null,
    2,
  ),
)
