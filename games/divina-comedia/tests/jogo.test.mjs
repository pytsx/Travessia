import { strike, finishSword } from './prova.mjs'
import { perform } from './prova.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { fresh, dialogue, key, memory } from '../src/memoria.js'
import { exit, dist, move, layout, regions } from '../src/mundo.js'

test('Perfis e modos independentes. Só golpes finais do jogador contam como suas vitórias', () => {
  assert.notEqual(key('Ana', true), key('Ana', false))
  assert.notEqual(key('Ana', false), key('João', false))
  const s = fresh('Ana Lívia', true),
    game = new Game(s)
  game.damage(game.mobs[0], 200, 'guia')
  game.damage(game.mobs[1], 200, 'espada')
  assert.equal(s.kills, 1)
  assert.equal(s.assists, 1)
  assert.match(memory(s, 'count'), /Ana Lívia, você derrotou 1 sombra\./)
  game.damage(game.mobs[2], 200, 'magia')
  assert.match(dialogue(s, 0).answers[0].result, /2 sombras/)
  assert.deepEqual(
    new Game(structuredClone(s)).alive.map((m) => m.kind),
    ['Fome da Loba'],
  )
})
test('Ataques, aparo na janela inicial, resistência e segunda fase', () => {
  const g = new Game(fresh('Lua', true)),
    m = g.mobs[0]
  m.x = 0
  m.z = g.p.z - 1.7
  strike(g, 'sword')
  finishSword(g)
  assert.equal(m.hp, 22)
  strike(g, 'sword')
  finishSword(g)
  assert.equal(m.hp, 22)
  g.p.swing = 0
  g.tick(0.01, { secondary: true })
  g.hurt(m, 30)
  assert.equal(g.p.hp, 100)
  assert.ok(m.stun > 0)
  g.load(6)
  const boss = g.boss
  g.damage(boss, 100, 'espada')
  assert.equal(boss.hp, boss.max - 23)
  g.damage(boss, boss.max / 3, 'magia')
  assert.equal(boss.phase, 2)
})
test('Nenhum alvo obrigatório bloqueado. Colisão com deslocamento rápido', () => {
  for (const i of regions.keys()) {
    const { items, obstacles } = layout(i)
    for (const o of [...items, exit]) assert.ok(obstacles.every((b) => dist(b, o) > b.r + 0.4))
  }
  const b = { x: 0, z: 3, r: 0.4 }
  move(1, [{ x: 0, z: 0, r: 1 }], b, 0, -6)
  assert.ok(b.z >= 1.39)
})
test('Percurso das oito regiões com portões, diálogos e escolhas', () => {
  const s = fresh('Ana')
  let talk
  const g = new Game(s, (type, data) => {
    if (type === 'dialog') talk = data
  })
  for (let i = 0; i < 8; i++) {
    assert.equal(g.i, i)
    g.mode = 'play'
    Object.assign(g.p, exit)
    g.use()
    assert.equal(g.mode, 'play')
    for (const a of g.alive) g.damage(a, 5000, 'magia')
    for (const point of g.items) {
      perform(g)
      assert.ok(point.taken,'chapter='+i+' point='+point.id+' seed='+g.seed)
    }
    if (g.questNPC) {
      Object.assign(g.p, { x: g.questNPC.x, z: g.questNPC.z })
      g.use()
      assert.equal(g.mode, 'talk')
      g.answer(talk.answers[0].choice)
      g.mode = 'play'
    }
    if (g.mission.duel)
      for (let phase = 1; phase <= 3; phase++) {
        assert.equal(g.boss.phase, phase)
        g.damage(g.boss, 5000, 'magia')
      }
    assert.equal(g.target, exit)
    Object.assign(g.p, exit)
    g.use()
    assert.equal(g.mode, 'outro')
    g.advance()
  }
  assert.ok(s.done)
  assert.equal(s.blessing, 1)
  assert.match(memory(s, 'past'), /Francesca/)
})
test('Exploração não cria travas e roda o combate autônomo', () => {
  const g = new Game(fresh('Rio', true))
  for (const i of regions.keys()) {
    g.load(i)
    assert.equal(g.target, null)
    for (let j = 0; j < 700; j++) g.tick(1 / 60, { z: 1 })
    assert.ok(g.mobs.every((a) => isFinite(a.z) && isFinite(a.x)))
  }
})

test('Coleção opcional persistente e independente de repovoar o mapa', () => {
  const s = fresh('Íris', true),
    g = new Game(s)
  for (let i = 0; i < 8; i++) {
    g.load(i)
    assert.ok(g.obstacles.every((o) => dist(o, g.star) > o.r + 0.44))
    Object.assign(g.p, { x: g.star.x, z: g.star.z })
    g.use()
    assert.ok(g.star.taken)
  }
  assert.equal(g.p.max, 132)
  delete s.levels[7]
  g.load(7)
  assert.ok(g.star.taken)
  assert.equal(s.stars.length, 8)
})

test('Um disparo rápido atinge o alvo mais próximo antes da parede ou para na cobertura', () => {
  for (const cover of [false, true]) {
    const g = new Game(fresh('Lua', true))
    const [far, near] = g.mobs
    g.mobs = [far, near]
    g.field = { height: () => 0 }
    g.obstacles = [{ x: 0, z: cover ? 1 : 3, r: 0.2 }]
    Object.assign(near, { x: 0, z: 2 })
    Object.assign(far, { x: 0, z: 4 })
    const before = [near.hp, far.hp]
    g.shots = [{ x: 0, z: 0, y: 1, vx: 0, vz: 360, vy: 0, life: 1, damage: 10, kind: 'fire' }]
    g.projectiles(1 / 60)
    assert.equal(g.shots.length, 0)
    assert.equal(far.hp, before[1])
    assert.equal(near.hp, before[0] - (cover ? 0 : 10))
  }
})

test('Aparo devolve um disparo, respeita cobertura e distingue a defesa tardia', () => {
  for (const mode of ['return', 'cover', 'late']) {
    const g = new Game(fresh('Lua', true))
    const attacker = g.enemy('arauto', 0, -5, 1)
    const hp = attacker.hp
    g.mobs = [attacker]
    g.field = { height: () => 0 }
    g.obstacles = []
    Object.assign(g.p, { x: 0, z: 0, shield: true, guard: mode === 'late' ? 0.4 : 0.1 })
    g.shoot(attacker, g.p, 'enemy', 10)
    g.projectiles(0.6)
    if (mode === 'late') {
      assert.equal(g.shots.length, 0)
      assert.equal(g.p.hp, g.p.max)
      assert.ok(attacker.frozenUntil > g.time)
      continue
    }
    assert.equal(g.p.hp, g.p.max)
    assert.equal(g.shots[0].from, g.p)
    assert.ok(g.shots[0].vz < 0)
    if (mode === 'cover') g.obstacles.push({ x: 0, z: -3, r: 0.4 })
    g.projectiles(0.3)
    assert.equal(g.shots.length, 0)
    assert.equal(attacker.hp, hp - (mode === 'cover' ? 0 : 10))
  }
})

test('O guarda investiga som sem enxergar através da cobertura e retoma a patrulha', () => {
  const g = new Game(fresh('Lua', true))
  const guard = g.enemy('guarda', 0, 0, 90)
  guard.yaw = 0
  g.mobs = [guard]
  g.obstacles = [{ x: 0, z: -3, r: 1 }]
  Object.assign(g.p, { x: 0, z: -6, cast: 0.2 })
  g.ai(1 / 60)
  assert.equal(guard.senses.mode, 'investigate')
  assert.equal(guard.wind, 0)
  Object.assign(g.p, { x: 30, z: 20, cast: 0 })
  g.time += 0.4
  g.ai(1 / 60)
  assert.deepEqual(guard.senses.point, { x: 0, z: -6 })
  g.time += 5
  g.ai(1 / 60)
  assert.equal(guard.awake, false)
})

test('A campanha orientada a dados solicita uma única chegada com o nome após a abertura', async () => {
  const { gameSpec } = await import('../game.js')
  const { createLoop, gameSystems } = await import('@travessia/engine')
  for (const seed of [0, 1, 234890, 0xffffffff]) {
    const data = fresh('Lívia')
    Object.assign(data, { origin: 'pull', seeds: { 0: seed } })
    const spoken = []
    const game = new Game(data, (type, payload) => { if (type === 'say') spoken.push(payload.line) })
    let loop
    try {
      await game.prepareMotion()
      game.mode = 'play' // same transition as endFilm
      loop = createLoop({ apiVersion: 1, prepare: () => true, render() {},
        systems: gameSystems(gameSpec, { adventure: { apiVersion: 1, step(dt) { game.tick(dt, {}); return true } } }),
      })
      for (let frame = 0; frame < 20; frame++) loop(frame * 1000 / 60)
      assert.equal(spoken.filter(line => line.includes('Lívia')).length, 1)
    } finally { loop?.dispose(); game.disposeMotion() }
  }
})
