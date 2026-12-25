import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, createLoop, fixedStep } from '@travessia/engine'
import { Game } from '../games/divina-comedia/src/jogo.js'
import { fresh } from '../games/divina-comedia/src/memoria.js'
import { Voyage } from '../games/titanic/src/voyage.js'

test('As identidades pertencem ao mundo, não ao número local', () => {
  const changes = []
  const a = createWorld([], { onEntity: (e) => changes.push([e.type, e.entity.id, e.value]) })
  const b = createWorld()
  const value = { x: 3 }
  const first = a.create(value),
    other = b.create(value)
  assert.equal(first.id, other.id)
  assert.equal(a.get(first), value)
  assert.equal(a.remove(other), false)
  assert.equal(a.remove(first), true)
  assert.equal(a.remove(first), false)
  const second = a.create(9)
  assert.notEqual(second.id, first.id)
  a.dispose()
  a.dispose()
  assert.deepEqual(changes, [
    ['created', 1, value],
    ['removed', 1, value],
    ['created', 2, 9],
    ['removed', 2, 9],
  ])
  assert.equal(a.size, 0)
  assert.throws(() => a.create(0), /disposed/)
  assert.equal(b.get(other), value)
})
test('Ordem fixa, interrupção do lote, pausa e descarte reverso', () => {
  const trace = []
  const world = createWorld([
    {
      step(dt, w) {
        assert.equal(dt, fixedStep)
        trace.push('a')
        return w.ticks !== 2
      },
      dispose() {
        trace.push('-a')
      },
    },
    {
      step() {
        trace.push('b')
      },
      dispose() {
        trace.push('-b')
      },
    },
  ])
  assert.equal(world.step(0.1), 2)
  assert.equal(world.step(0.012), 0)
  world.pause()
  assert.equal(world.step(5), 0)
  world.pause(false)
  assert.equal(world.step(0.006), 0)
  assert.equal(world.step(0.012), 1)
  world.dispose()
  assert.equal(world.step(0.1), 0)
  assert.deepEqual(trace, ['a', 'b', 'a', 'a', 'b', '-b', '-a'])
})
test('O loop libera recursos uma vez, mesmo se um sistema falhar ao encerrar', () => {
  const log = []
  const frame = createLoop({
    apiVersion: 1,
    prepare: () => true,
    systems: [
      {
        step() {
          log.push(1)
        },
        dispose() {
          log.push(4)
        },
      },
      {
        step() {
          log.push(2)
        },
        dispose() {
          throw Error('test')
        },
      },
    ],
    render() {
      log.push(3)
    },
    dispose() {
      log.push(5)
    },
  })
  frame(0)
  assert.throws(() => frame.dispose(), AggregateError)
  frame.dispose()
  frame(20)
  assert.deepEqual(log, [1, 2, 3, 4, 5])
})
test('O núcleo limita atrasos e recusa tempo inválido e reentrada', () => {
  const w = createWorld([
    {
      step(dt, world) {
        assert.throws(() => world.step(dt), /Recursive/)
      },
    },
  ])
  assert.equal(w.step(3), 7)
  for (const n of [NaN, Infinity, -1]) assert.throws(() => w.step(n), RangeError)
})
test('As duas simulações têm o mesmo resultado a 30, 60 e 144 Hz', () => {
  function simulate(hz) {
    const state = fresh('Teste', true)
    state.seeds = { 0: 234890 }
    const d = new Game(state),
      t = new Voyage(true)
    const world = createWorld([
      {
        step(dt) {
          d.tick(dt, { z: 1 })
        },
      },
      {
        step(dt) {
          t.tick(dt, { power: 0.8, helm: 0.4 })
        },
      },
    ])
    for (let i = 0; i < 3 * hz; i++) world.step(1 / hz)
    assert.equal(world.ticks, 180)
    world.dispose()
    return [d.time, d.p.x, d.p.z, d.p.hp, t.time, t.boat, t.survivors]
  }
  const reference = simulate(60)
  for (const hz of [30, 144]) assert.deepEqual(simulate(hz), reference)
})
