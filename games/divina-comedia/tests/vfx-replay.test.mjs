import assert from 'node:assert/strict'
import test from 'node:test'
import { Object3D, Scene } from '@travessia/engine/three'
import { fixedStep } from '@travessia/engine'
import { createVfx } from '@travessia/engine/vfx'
import { family } from '../experiments/vfx/palette.js'
import { record } from '../experiments/vfx/record.mjs'
import { adapter } from '../experiments/vfx/presentation.js'
import { compileSet } from '../../../tools/vfx-lab/preview.js'

function observer(kind, enhanced) {
  const hero = new Object3D()
  for (const name of ['Chama', 'Chama suporte']) {
    const hand = new Object3D()
    hand.name = name
    hand.position.set(name === 'Chama' ? -0.12 : 0.12, 3, 42.65)
    hero.add(hand)
  }
  const plans = compileSet(JSON.parse(JSON.stringify(family(kind, enhanced))))
  const height = () => 0,
    world = createVfx(new Scene(), { height })
  const presenter = adapter({ world, hero, plans, vm: { active: false, root: hero }, height })
  let tick = 0,
    peak = 0
  return {
    observe(f) {
      const before = JSON.stringify(f)
      presenter.sample(f, ++tick)
      presenter.sample(f, tick)
      world.update(fixedStep)
      assert.equal(JSON.stringify(f), before)
      peak = Math.max(peak, world.stats.segments)
    },
    finish(accepted) {
      if (accepted) assert.ok(peak > 0)
      for (const k of [
        'droppedEffects',
        'droppedSegments',
        'droppedParticles',
        'droppedInstances',
        'lostAnchors',
      ])
        assert.equal(world.stats[k], 0, k)
      world.reset()
      assert.equal(world.stats.effects + world.stats.particles, 0)
      world.dispose()
    },
  }
}
for (const [kind, options] of [
  ...[1, 2, 3].flatMap((rank) => [true, false].map((hold) => ['fire', { rank, hold }])),
  ['fire', { interrupt: true }],
  ['fire', { denied: true }],
  ['ice', {}],
  ['bolt', {}],
  ['ward', {}],
])
  test('VFX Game A/B/C: ' + kind + ' ' + JSON.stringify(options), () => {
    const a = record(kind, options)
    const accepted = !options.denied && !options.interrupt
    assert.equal(a.tape.at(-1).casts, Number(accepted))
    if (kind === 'fire' && accepted) {
      assert.ok(a.tape.some((f) => f.shots.length))
      assert.ok(a.tape.some((f) => f.events.some((e) => e.hit)))
      assert.ok(a.tape.at(-1).m.hp < 500)
    }
    for (const enhanced of [false, true]) {
      const sink = observer(kind, enhanced)
      const b = record(kind, { ...options, observe: sink.observe })
      for (const [tick, value] of a.history.entries())
        assert.equal(b.history[tick], value, 'tick ' + (tick + 1))
      sink.finish(accepted)
    }
  })
