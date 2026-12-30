import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'
import { finishSword } from './prova.mjs'
import { slots } from '../src/dons.js'
import { preparePower, releasePower, tactics } from '../src/sombras.js'

function arena() {
  const g = new Game({ ...fresh('Noite', true), seeds: { 0: 234890 } })
  g.obstacles = []
  g.mobs = []
  g.friends = []
  return g
}
function add(g, z = 4, x = 0) {
  const m = g.enemy('guarda', g.p.x + x, g.p.z - z, g.mobs.length)
  m.max = m.hp = 500
  g.mobs.push(m)
  return m
}
function hold(g, n) {
  for (let i = 0; i < n; i++) g.tick(1 / 60, { secondary: true })
}
test('Teclas selecionam, comandos diretos não lançam e a roda ignora os dons bloqueados', () => {
  const g = new Game({ ...fresh('Marta'), origin: 'pull' })
  g.mode = 'play'
  assert.equal(g.p.equipped, 'sword')
  assert.equal(g.equip('fire'), false)
  assert.equal(g.loadout.cycle(1), 'pull')
  assert.ok(g.equip('pull'))
  for (const id of slots) g.action(id)
  assert.equal(g.data.spells, 0)
  assert.equal(g.p.mana, 100)
  assert.equal(g.loadout.cycle(1), 'sword')
  assert.equal(g.loadout.cycle(-1), 'pull')
})
test('A carga é interrompida ao soltar ou trocar. Um único meteoro por pressão contínua', () => {
  const g = arena()
  g.equip('fire')
  hold(g, 49)
  assert.equal(g.shots.length, 0)
  g.tick(1 / 60)
  assert.equal(g.p.charge, 0)
  hold(g, 25)
  g.equip('ice')
  assert.equal(g.p.charge, 0)
  assert.equal(g.p.mana, 100)
  g.equip('fire')
  // A troca aposenta a pressão inteira; voltar ao mesmo dom não rearma.
  hold(g, 90)
  assert.equal(g.shots.length, 0)
  assert.equal(g.data.spells, 0)
  assert.equal(g.p.mana, 100)
  assert.equal(g.p.charge, 0)
  assert.equal(g.book.remaining('fire', g.time), 0)
  g.tick(1 / 60) // soltar de verdade antes de uma nova pressão
  hold(g, 51)
  assert.ok(g.shots[0].heavy)
  assert.ok(g.shots[0].damage > 36)
  assert.ok(g.book.remaining('fire', g.time) > 0.6)
  hold(g, 90)
  assert.equal(g.data.spells, 1)
})
test('Guarda glacial protege a frente e deixa as costas expostas', () => {
  const g = arena(),
    front = add(g, 2),
    back = add(g, -2)
  hold(g, 1)
  g.hurt(front, 30)
  assert.ok(front.frozenUntil > g.time)
  assert.equal(g.p.hp, 100)
  g.hurt(back, 30)
  assert.equal(g.p.hp, 70)
  assert.ok(!back.frozenUntil)
  g.equip('heal')
  assert.ok(!g.p.shield)
})
test('Cada slot de magia lança os dois efeitos com custos e recargas diferentes', () => {
  for (const id of slots.slice(1)) {
    const results = []
    for (const heavy of [false, true]) {
      const g = arena()
      const enemy = add(g)
      enemy.stun = 5
      g.p.hp = 45
      g.p.pitch = -0.12
      g.equip(id)
      if (heavy) hold(g, 51)
      else g.action('primary')
      assert.equal(g.data.spells, 1, id)
      results.push([g.p.mana, g.book.remaining(id, g.time)])
    }
    assert.ok(results[0][0] > results[1][0] && results[0][1] < results[1][1], id)
  }
})
test('Laço conduz o Raio a outra sombra e Geada amplifica o Vendaval', () => {
  const g = arena(),
    a = add(g),
    b = add(g, 5, 2)
  g.p.pitch = -0.13
  g.equip('pull')
  g.action('primary')
  g.equip('bolt')
  g.action('primary')
  assert.ok(b.hp < b.max)
  g.equip('ice')
  g.action('primary')
  const hp = a.hp
  g.equip('gust')
  g.action('primary')
  assert.equal(hp - a.hp, 45)
  assert.ok(a.push)
})
test('Oito táticas sinalizadas com tempo de reação, efeitos e intervalo próprios', () => {
  const g = arena(),
    m = add(g)
  assert.equal(new Set(tactics.map((t) => t.name)).size, 8)
  for (let i = 0; i < 8; i++) {
    g.i = i
    m.nextPower = m.wait = m.wind = 0
    preparePower(g, m, 4, false)
    assert.ok(!m.special)
    preparePower(g, m, 4, true)
    assert.ok(m.special && m.wind > 0)
    m.wind = 0
    if (i === 5) m.hp -= 24
    const before = g.shots.length
    releasePower(g, m)
    assert.ok(
      [
        m.leap,
        g.shots.at(-1)?.siphon,
        g.p.vz,
        g.warnings.at(-1)?.chill,
        m.aegis,
        m.hp === 496,
        g.shots.length - before === 3,
        g.warnings.at(-1)?.judgment,
      ][i],
      String(i),
    )
    preparePower(g, m, 4, true)
    assert.ok(!m.special)
  }
})

test('O catálogo de efeitos do gameSpec executa golpes, dons, combinações e resistência no jogo real',()=>{
  const g=arena(),a=add(g,3),boss=add(g,4)
  boss.boss=true
  const events=[]
  g.onCombatEffect=e=>events.push(e)
  g.p.pitch=-.13
  g.equip('ice');g.action('primary')
  assert.ok(a.frozenUntil>g.time)
  assert.equal(a.hp,466)
  assert.ok(events.some(e=>e.action==='freeze'&&e.command==='status'&&e.target===a))
  assert.ok(events.some(e=>e.action==='freeze'&&e.command==='damage'&&e.target===a))
  g.equip('gust');g.action('primary')
  assert.equal(a.hp,421)
  assert.equal(a.frozenUntil,0)
  assert.equal(a.push.duration,.32)
  assert.equal(boss.push,undefined)
  assert.ok(events.some(e=>e.name==='shatter'&&e.multiplier===2.5))
  assert.ok(events.some(e=>e.type==='resisted'&&e.action==='impulse'&&e.target===boss))
  g.p.mana=100;g.p.hp=30
  g.equip('heal');g.action('primary')
  assert.equal(g.p.hp,72)
  assert.ok(events.some(e=>e.action==='restore'&&e.target===g.p))
  const freshTarget=add(g,2);freshTarget.stun=1
  g.p.wait=0;g.equip('sword')
  g.action('primary');finishSword(g)
  assert.ok(events.some(e=>e.action==='sword'&&e.target===freshTarget&&e.command==='damage'))
  const before=g.effects
  g.load(0)
  assert.notEqual(g.effects,before,'new visit owns a new effect registry')
})
