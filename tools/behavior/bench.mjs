import { performance } from 'node:perf_hooks'
import { createAgentBrain, createPerceptionScheduler, agentIntent, fixedStep } from '@travessia/engine'
import { compileBehavior, createBehavior, behaviorBatch } from '@travessia/engine/behavior'
import { characterWorld, prepareCharacters } from '@travessia/engine/character-controller'
import avoid from './avoid.json' with { type: 'json' }
import { session } from './session.js'
await prepareCharacters()
const controller = characterWorld({ height: () => 0 }, { extent: 12, resolution: 24 })
controller.sync([{ x: 0, z: -2, halfX: 1, halfZ: 0.2, bottom: 0, top: 1 }])
const target = { id: 'other', x: 0, z: 0, y: 0.5 }
function bench(size, context) {
  let rays = 0
  const clear = (a, b) => {
    rays++
    return controller.clearSegment(a, b)
  }
  const times = []
  const senses = { ...avoid.senses, range: 8 }
  const plan = compileBehavior({ ...avoid, senses })
  const scheduler = createPerceptionScheduler({ budget: 64 }),
    batch = behaviorBatch({ budget: 64 })
  global.gc?.()
  const heap = process.memoryUsage().heapUsed
  const rows = Array.from({ length: size }, (_, i) => {
    const angle = i * 2.4,
      r = 2 + (i % 9)
    const self = { x: -r * Math.sin(angle), z: r * Math.cos(angle), y: 0.5, yaw: angle, id: 'e' + i }
    return {
      frame: { self, target, clear, capabilities: ['rest', 'alert'] },
      behavior: context
        ? createBehavior(plan, { actor: self.id, visit: 'test', home: self })
        : createAgentBrain(senses),
    }
  })
  global.gc?.()
  const bytes = process.memoryUsage().heapUsed - heap
  for (let tick = 1; tick <= 660; tick++) {
    const t = tick * fixedStep
    target.x = Math.sin(t)
    const start = performance.now()
    if (context) batch.step(rows)
    else {
      const grants = scheduler.select(
        t,
        rows.map(({ behavior, frame }) => ({ id: frame.self.id, dueAt: behavior.next })),
      )
      for (const {
        behavior: b,
        frame: { self },
      } of rows)
        agentIntent(
          grants.has(self.id) ? b.observe(t, self, target, { sourceId: target.id, clear }) : b.read(t),
          { withdraw: false, follow: true },
        )
    }
    if (tick > 60) times.push(performance.now() - start)
  }
  times.sort((a, b) => a - b)
  const stats = context ? batch.stats() : scheduler.stats()
  return {
    size,
    context,
    rays,
    grants: stats.granted,
    p50ms: +times[299].toFixed(4),
    p95ms: +times[569].toFixed(4),
    usPerActor: +((times[299] * 1000) / size).toFixed(3),
    heapDelta: bytes,
  }
}
for (const size of [20, 100, 500])
  for (const context of [false, true]) {
    const runs = Array.from({ length: 3 }, () => bench(size, context))
    const median = (key) => runs.map((r) => r[key]).sort((a, b) => a - b)[1]
    console.log(JSON.stringify(Object.fromEntries(Object.keys(runs[0]).map((k) => [k, median(k)]))))
  }
controller.dispose()
for (const receive of [false, true]) {
  const s = await session(undefined, { receive })
  for (let i = 0; i < 660; i++) s.world.step(fixedStep)
  console.log({ receive, ...s.stats() })
  s.world.dispose()
}
