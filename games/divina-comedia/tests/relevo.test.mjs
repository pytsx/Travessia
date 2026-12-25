import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'
import { start, exit, blocked, layout, regions, move } from '../src/mundo.js'
import { limit } from '../src/relevo.js'

test('Mesma região e seed reproduzem relevo, margens, obstáculos e itens', () => {
  const a = layout(5, 234890),
    b = layout(5, 234890),
    c = layout(5, 803196)
  assert.deepEqual(a.field.heights, b.field.heights)
  assert.deepEqual(a.scenery, b.scenery)
  assert.deepEqual(a.items, b.items)
  assert.deepEqual(a.star, b.star)
  assert.notDeepEqual(a.field.heights, c.field.heights)
  assert.notEqual(a.field.river(33), c.field.river(33))
  assert.notDeepEqual(a.scenery, c.scenery)
})

test('Perfis antigos recebem seeds por visita e trocar uma região mantém as demais e o progresso', () => {
  const data = fresh('Flora', true)
  delete data.seeds
  const g = new Game(data)
  const seed = g.seed
  assert.ok(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff)
  assert.deepEqual(Object.keys(data.seeds), ['0'])
  g.load(1)
  const river = g.field.river(36)
  data.levels[1].taken.push(0)
  data.levels[1].dead.push(1)
  data.stars.push(1)
  const saved = JSON.parse(JSON.stringify(data))
  const loaded = new Game(saved)
  assert.equal(loaded.field.river(36), river)
  saved.seeds[1] = 0
  loaded.load(1)
  assert.equal(loaded.seed, 0)
  assert.equal(loaded.items[0].taken, true)
  assert.equal(loaded.star.taken, true)
  assert.ok(!loaded.mobs.some((m) => m.id === 1))
  loaded.load(0)
  assert.equal(loaded.seed, seed)
})

test('Oito regiões com margens transitáveis, ponte seca e passagem livre em 64 terrenos', () => {
  for (const i of regions.keys())
    for (const seed of [0, 1, 234890, 803196, 3776, 0x80000000, 0xff002211, 0xffffffff]) {
      const { field: f, obstacles, star, items } = layout(i, seed)
      assert.equal(blocked(obstacles, { x: 0, z: start }, exit, 0.4), false)
      for (const p of [...items, star, exit, { x: 0, z: start }]) {
        assert.ok(Math.max(Math.abs(p.x), Math.abs(p.z)) < limit)
        assert.equal(f.depth(p.x, p.z), 0)
        assert.equal(blocked(obstacles, p, p, 0.4), false)
      }
      const z = f.crossing
      assert.ok(f.depth(0, z) > 0)
      assert.equal(f.height(0, z), f.deck(z))
      assert.equal(f.pace(0, z), 1)
      for (const x of [-24, 24]) {
        const center = f.river(x)
        if (i === 3) {
          assert.equal(f.height(x, center), f.surface(x))
          assert.equal(f.pace(x, center), 1)
        } else {
          assert.ok(f.depth(x, center) > 0.35)
          assert.ok(f.pace(x, center) < 1)
        }
      }
      const p = { x: 0, z: start, r: 0.38 }
      move(f, obstacles, p, 0, exit.z - start)
      assert.ok(Math.abs(p.z - exit.z) < 1e-6)
      move(f, [], p, 90, -90)
      assert.equal(p.x, limit - p.r)
      assert.equal(p.z, -limit + p.r)
    }
})

test('Água aplica correnteza só a corpos imersos. Ponte, salto e gelo ficam estáveis', () => {
  for (const i of [1, 3, 5]) {
    const { field: f } = layout(i, 234890)
    const zero = { dx: 0, dz: 0 }
    assert.deepEqual(f.drift({ x: 0, z: f.crossing }, 1, 1), zero)
    for (const x of [-24, 24]) {
      const p = { x, z: f.river(x) }
      assert.deepEqual(f.drift({ ...p, y: 1.2 }, 1, 1), zero)
      if (i === 3) assert.deepEqual(f.drift(p, 1, 1), zero)
      else {
        assert.ok(f.drift(p, 1, 1).dx > 0.1)
        assert.notEqual(f.submerged(p, 0), f.submerged(p, 1))
      }
    }
  }
})
