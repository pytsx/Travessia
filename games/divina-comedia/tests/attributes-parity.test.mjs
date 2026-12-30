import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, fixedStep, random } from '@travessia/engine'
import { Game } from '../src/jogo.js'
import { fresh, save, key } from '../src/memoria.js'
import { manaShadow } from './attributes/shadow.js'

function trace(enabled) {
  const seed = 234890,
    original = Math.random,
    prior = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const cells = new Map(),
    frames = [],
    aims = [],
    contacts = [],
    saves = []
  const storage = {
    getItem: (k) => cells.get(k) ?? null,
    setItem: (k, v) => cells.set(k, String(v)),
    removeItem: (k) => cells.delete(k),
  }
  let g, world
  try {
    Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
    Math.random = random(seed)
    g = new Game({ ...fresh('Estação', true), seeds: { 0: seed } }, (kind, data) => {
      if (kind === 'save') {
        assert.equal(save(data), true)
        saves.push(cells.get(key(data.name, data.free)))
      }
    })
    g.mode = 'play'
    g.obstacles = []
    g.mobs = []
    g.friends = []
    const p = g.p
    p.yaw = 0
    p.pitch = -0.12
    const m = g.enemy('guarda', p.x + 0.15, p.z - 4, 99)
    m.hp = m.max = 500
    m.stun = 5
    g.mobs.push(m)
    g.equip('fire')
    const aim = g.aim.bind(g)
    g.aim = (...args) => {
      const target = aim(...args)
      aims.push({ args, target: target?.id })
      return target
    }
    g.onCombatEffect = (e) =>
      contacts.push([e.type, e.action, e.command, e.actionId, e.time, e.target?.id, e.detail?.amount])
    const rank = g.book.current('fire'),
      before = p.mana,
      casts = g.data.spells
    const shadow = enabled ? manaShadow('visit', before) : null
    function snapshot() {
      if (shadow) assert.equal(shadow.read(), p.mana)
      frames.push({
        time: g.time,
        mana: p.mana,
        hp: p.hp,
        energy: p.energy,
        position: [p.x, p.y, p.z],
        cooldown: g.book.remaining('fire', g.time),
        wait: p.wait,
        cast: p.cast,
        hit: p.hit,
        target: [m.x, m.y, m.z, m.hp, m.hurt, m.stun, m.awake, m.alerted],
        shots: g.shots.map(({ x, y, z, vx, vy, vz, life, damage }) => [
          x,
          y,
          z,
          vx,
          vy,
          vz,
          life,
          damage,
        ]),
      })
    }
    world = createWorld([
      ...(shadow ? [shadow.system] : []),
      {
        step(dt) {
          g.tick(dt, {})
          // This isolated trace stays in the normal walking branch for every tick.
          if (shadow) assert.equal(shadow.recover(dt * 6.7), true)
          snapshot()
        },
      },
    ])
    g.action('primary')
    assert.equal(g.data.spells, casts + 1)
    if (shadow) {
      assert.equal(shadow.paid('visit:player:1:paid', rank), true)
      assert.equal(shadow.paid('visit:player:1:paid', rank), false)
    }
    snapshot()
    const cost = before - p.mana
    for (let i = 0; i < 60; i++) world.step(fixedStep)
    g.save()
    assert.ok(saves.length && saves.at(-1) === JSON.stringify(g.data))
    return {
      cost,
      aims,
      frames,
      contacts,
      saves,
      cells: [...cells],
      damage: 500 - m.hp,
      mastery: g.book.progress('fire'),
    }
  } finally {
    world?.dispose()
    g?.disposeMotion()
    Math.random = original
    if (prior) Object.defineProperty(globalThis, 'localStorage', prior)
    else delete globalThis.localStorage
  }
}
test('Brasa normal: same seeded host action with and without the opt-in mana shadow', () => {
  const baseline = trace(false),
    candidate = trace(true)
  assert.deepEqual(candidate, baseline)
  const { cost, aims, damage, frames, contacts } = candidate
  assert.equal(cost, 12)
  // Rank-one assist now shares the authored 24 m physical reach.
  assert.deepEqual(aims, [{ args: [24, 0.135, true], target: 99 }])
  assert.equal(frames[0].cooldown, 0.4)
  assert.equal(frames[0].shots.length, 1)
  assert.equal(damage, 36)
  assert.ok(frames.some((f) => f.target[4] > 0 && f.hit > 0))
  assert.equal(contacts.filter((c) => c[2] === 'damage').length, 1)
  assert.equal(frames.at(-1).shots.length, 0)
})
