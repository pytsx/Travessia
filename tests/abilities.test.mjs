import test from 'node:test'
import assert from 'node:assert/strict'
import { AbilityBook, Channel } from '@travessia/engine'
const specs = {
  bolt: {
    ranks: [
      { cost: 8, cooldown: 3 },
      { cost: 5, cooldown: 2 },
    ],
  },
}

test('A habilidade só consome recarga após um efeito válido e o perfil só paga uma vez', () => {
  const data = {}
  const b = new AbilityBook(specs, data)
  const cast = (now, mana, ok = true) => b.cast('bolt', now, mana, () => ok)
  assert.equal(cast(0, 10), null)
  assert.equal(b.unlock('bolt'), true)
  assert.equal(b.improve('bolt'), false)
  assert.equal(cast(1, 7), null)
  assert.equal(cast(1, 8, false), null)
  assert.equal(cast(1, 8).cost, 8)
  assert.equal(cast(3, 10), null)
  assert.ok(b.reward('one', 2))
  assert.equal(b.reward('one'), false)
  assert.equal(b.improve('missing'), false)
  assert.ok(b.improve('bolt'))
  assert.equal(b.improve('bolt'), false)
  assert.equal(b.remaining('bolt', 3), 1)
  assert.equal(cast(4, 5).cost, 5)
  const next = new AbilityBook(specs, structuredClone(data))
  assert.equal(next.remaining('bolt', 0), 0)
  assert.equal(next.rank('bolt'), 2)
  assert.equal(next.reward('one'), false)
  assert.equal(next.profile.points, 1)
  assert.throws(() => new AbilityBook({ a: { ranks: [{ cost: -1, cooldown: 0 }] } }, {}))
})
test('Mudar ou perder o alvo zera a concentração', () => {
  const c = new Channel()
  assert.equal(c.update('a', 1, 2), 0.5)
  assert.equal(c.update('b', 1, 2), 0.5)
  assert.equal(c.update(null, 3, 2), 0)
  assert.equal(c.update('b', 1, 2), 0.5)
  assert.equal(c.update('b', 2, 2), 1)
  assert.equal(c.update(0, 1, 2), 0.5)
  assert.throws(() => c.update(0, 1, 0), RangeError)
})
