import test from 'node:test'
import assert from 'node:assert/strict'
import { Voyage, limit } from '../src/voyage.js'
import { angle, turn, dist, clamp } from '@travessia/engine'
const dt = 1 / 60
test('Três resgates e desembarque com o leme e o freio, sem reposicionar a lancha', () => {
  const g = new Voyage()
  function pilot(goal, assist = false) {
    for (let i = 0; i < 60 * 45; i++) {
      const b = g.boat,
        d = dist(b, goal),
        error = turn(b.yaw, angle(b, goal))
      const stop = d < 6
      g.tick(dt, {
        helm: stop ? 0 : clamp(error * 2, -1, 1),
        power: Math.abs(error) < 0.27 && !stop ? 1 : 0,
        brake: stop || Math.abs(error) > 0.44,
        assist,
      })
      if (assist ? g.target !== goal || g.state === 'won' : stop) return
    }
    assert.fail(JSON.stringify([g.boat, goal, g.state]))
  }
  pilot(g.target, true)
  assert.equal(g.people, 3)
  pilot({ x: -59, z: 15 })
  pilot(g.target, true)
  assert.equal(g.people, 7)
  pilot({ x: -24, z: -8 })
  pilot({ x: 18, z: -9 })
  pilot(g.target, true)
  assert.equal(g.people, 9)
  assert.equal(g.state, 'play')
  pilot({ x: 35, z: 65 })
  pilot({ x: -40, z: 73 })
  pilot(g.target, true)
  assert.equal(g.state, 'won')
  assert.equal(g.integrity, 100)
  console.log('Resgate concluído em', Math.round(g.time), 's')
})
test('O resgate exige distância, velocidade e dois segundos contínuos. Trocar de alvo cancela a ação', () => {
  const g = new Voyage()
  const hold = (n) => {
    while (n--) g.tick(dt, { assist: true })
  }
  hold(124)
  assert.equal(g.people, 0)
  Object.assign(g.boat, { x: g.target.x, z: g.target.z, speed: 4 })
  hold(1)
  assert.equal(g.transfer, 0)
  g.boat.speed = 0
  hold(82)
  assert.ok(g.transfer > 0)
  g.select()
  assert.equal(g.transfer, 0)
  g.select()
  g.select()
  hold(60)
  g.tick(dt)
  hold(70)
  assert.equal(g.people, 0)
  hold(60)
  assert.equal(g.people, 3)
})
test('Impacto, prazo e treino sem danos', () => {
  for (const training of [false, true]) {
    const g = new Voyage(training)
    Object.assign(g.boat, { x: 18, z: 46.6, speed: 10 })
    g.tick(dt, { power: 1 })
    assert.equal(g.integrity === 100, training)
    assert.ok(g.boat.z >= 46.49)
    g.time = limit - 0.001
    g.tick(dt)
    assert.equal(g.state, training ? 'play' : 'timeout')
  }
  const g = new Voyage()
  g.integrity = 1
  Object.assign(g.boat, { x: 18, z: 46.6, speed: 10 })
  g.tick(dt, { power: 1 })
  assert.equal(g.state, 'wreck')
})
