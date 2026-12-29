import { strike, finishSword } from './prova.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'
import { perform } from './prova.mjs'
function create(chapter = 0, origin = 'fire') {
  const g = new Game({ ...fresh('Lua'), chapter, origin, seeds: { [chapter]: 234890 + chapter } })
  g.mode = 'play'
  return g
}
test('Um único dom, recompensa por prova, evolução durável e nenhuma duplicação ao retomar', () => {
  const g = create(0, 'pull')
  strike(g, 'fire')
  strike(g, 'ice')
  strike(g, 'pull')
  assert.equal(g.p.mana, 100-g.book.current('pull').cost)
  assert.equal(g.data.spells, 1) // unlocked Laço may release without a target
  assert.equal(g.links.length,0);assert.equal(g.book.progress('pull').earned,0)
  perform(g)
  assert.equal(g.book.profile.points, 1)
  assert.equal(g.improve('pull'),false,'no manual spending')
  g.book.profile.mastery.pull={rank:1,sublevel:3,defeats:7,legacyCredit:0}
  g.trial=null;g.field={height:()=>0};g.obstacles=[];g.mobs=[g.enemy('arauto',0,-4,90)];g.mobs[0].hp=5;Object.assign(g.p,{x:0,z:0,y:0,yaw:0,pitch:-.1,mana:100});g.book.cooldowns.delete('pull');strike(g,'pull');assert.equal(g.mobs[0].hp,0)
  const next = new Game(JSON.parse(JSON.stringify(g.data)))
  assert.equal(next.book.rank('pull'), 2)
  assert.equal(next.book.profile.points, 1)
  next.load(1)
  assert.deepEqual(
    next.order.map((id) => next.book.rank(id)),
    [2, 1, 0, 0, 0, 0, 0, 0],
  )
  next.load(5)
  assert.deepEqual(
    next.order.map((id) => next.book.rank(id)),
    [2, 1, 1, 1, 1, 1, 0, 0],
  )
})
test('Um perfil antigo recupera dons e memórias já conquistados. O modo livre é independente', () => {
  const s = fresh('Lua')
  s.chapter = 3
  s.levels[0] = { taken: [0] }
  s.stars = [0]
  const g = new Game(s)
  assert.equal(g.book.profile.points, 2)
  assert.equal(g.book.rank('ward'), 0)
  const free = new Game(fresh('Lua', true))
  assert.equal(free.book.profile.points, 16)
  assert.equal(free.book.rank('ward'), 1)
  assert.equal(g.book.profile.points, 2)
})
test('Uma corrente exige Geada seguida de espada antes do degelo', () => {
  const g = create(3),
    o = g.target
  Object.assign(g.p, { x: o.x, z: o.z })
  g.action('use')
  strike(g, 'sword')
  finishSword(g)
  assert.ok(!o.taken)
  strike(g, 'ice')
  assert.ok(o.brittle > 0)
  g.time += 7
  g.p.wait = 0
  strike(g, 'sword')
  finishSword(g)
  assert.ok(!o.taken)
  perform(g)
  assert.ok(o.taken)
})
function arena() {
  const g = new Game(fresh('Lua', true))
  g.mobs = [g.enemy('arauto', 0, -5, 1)]
  g.mobs[0].hp = 200
  g.field = { height: () => 0 }
  g.obstacles = []
  Object.assign(g.p, { x: 0, z: 0, pitch: -0.1 })
  return g
}
test('Geada seguida de Brasa provoca ruptura, e paredes impedem o Laço', () => {
  const g = arena(),
    m = g.mobs[0]
  g.obstacles.push({ x: 0, z: -3, r: 0.5 })
  strike(g, 'pull')
  assert.equal(g.p.mana, 100-g.book.current('pull').cost)
  assert.equal(g.data.spells,1);assert.equal(m.hp,200);assert.equal(g.links.length,0)
  g.obstacles = []
  strike(g, 'ice')
  assert.ok(m.frozenUntil > 0)
  strike(g, 'fire')
  g.projectiles(0.4)
  assert.equal(m.frozenUntil, 0)
  assert.ok(m.hp < 200 - 34 - 36)
  g.time+=g.book.remaining('pull',g.time)+.01
  strike(g, 'pull')
  assert.ok(m.pulling > 0)
  assert.ok(m.boundUntil > 0)
})
test('Véu absorve projéteis no primeiro nível e devolve no terceiro', () => {
  for (const rank of [1, 3]) {
    const g = arena(),
      m = g.mobs[0]
    g.book.profile.ranks.ward=rank // pre-existing earned profile, not manual purchase
    strike(g, 'ward')
    g.shoot(m, g.p, 'enemy', 10)
    g.projectiles(0.6)
    assert.equal(g.p.hp, g.p.max)
    assert.equal(g.shots.length, rank === 3 ? 1 : 0)
    if (rank === 3) assert.equal(g.shots[0].from, g.p)
  }
})
test('Desviar o olhar interrompe a contemplação mesmo perto do círculo', () => {
  const g = create(7),
    o = g.target
  Object.assign(g.p, { x: o.x, z: o.z + 1.6, pitch: 0, yaw: 0, aim: true })
  g.trial.tick(1)
  assert.ok(g.trial.fraction > 0)
  g.p.yaw = Math.PI
  g.trial.tick(1)
  assert.equal(g.trial.fraction, 0)
  assert.ok(!o.taken)
})

test('Contemplação no relevo de seed 2292118801 exige a elevação real do olhar', () => {
  const g = new Game({ ...fresh('Lua'), chapter: 7, seeds: { 7: 2292118801 } })
  g.mode = 'play'
  perform(g)
  const o = g.trial.point
  assert.equal(o.id, 1)
  Object.assign(g.p, { x: o.x, z: o.z + 2, pitch: 0, yaw: 0, aim: true })
  assert.ok(g.canSee(g.p, o))
  const required = Math.atan2(g.field.height(o.x, o.z) + 1.5 - g.eye(g.p), 2)
  assert.ok(required > .12 + .7 / 2, 'horizontal gaze is outside original narrow cone')
  g.trial.tick(1.7)
  assert.equal(o.taken, false, 'wrong aim must still be rejected')
  perform(g)
  assert.ok(o.taken, 'ordinary terrain-relative aim completes the same ritual')
  assert.ok(Math.abs(g.p.pitch - required) < 1e-9)
})
