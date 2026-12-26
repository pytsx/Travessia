import { strike } from './prova.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { angle, dist, blocked, regions } from '../src/mundo.js'
import { fresh } from '../src/memoria.js'

// The traveller uses movement, casting, melee and normal interactions.
// No teleport, forced damage, invulnerability or item grants.
for (const origin of ['fire', 'ice', 'pull'])
  test('Jornada completa a pé e de barca a 60 Hz · ' + origin, () => {
    const s = fresh('Flora')
    s.origin = origin
    s.seeds = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [i, 234890 + i]))
    const attacks = new Set()
    let conversation,
      wins = 0,
      frames = 0
    const g = new Game(s, (type, data) => {
      if (type === 'dialog') conversation = data
    })
    const dt = 1 / 60
    for (let i = 0; i < 8; i++) {
      assert.equal(g.i, i)
      g.mode = 'play'
      let last = '',
        stuck = 0,
        prev = 999
      for (let tick = 0; tick < 60 * 180; tick++) {
        frames++
        const p = g.p
        const boss = g.boss
        if (boss?.duel.turn) attacks.add(boss.kind + boss.phase)
        if (boss?.duel.rings[1]?.passed) attacks.add('segunda onda')
        if (g.mode === 'outro') break
        if (g.mode === 'talk') {
          assert.ok(conversation.answers[0].choice)
          g.answer(conversation.answers[0].choice)
          g.mode = 'play'
          continue
        }
        assert.equal(g.mode, 'play', 'Caiu em ' + g.region.name)
        if (g.mount?.rider) {
          if (g.mission.itemsDone) g.action('use')
          else g.tick(dt, { z: Math.sign(g.target.x - p.x) })
          continue
        }
        const nearby=g.alive.filter(m=>dist(p,m)<6&&!blocked(g.obstacles,p,m))
        const close=g.nearest(nearby.filter(m=>!m.boss&&dist(p,m)<3.4))
        const foe=close??(g.boss&&dist(p,g.boss)<19&&!blocked(g.obstacles,p,g.boss)?g.boss:g.nearest(nearby))
        const goal = foe || g.target,
          d = dist(p, goal)
        p.yaw = angle(p, goal)
        p.pitch = foe ? Math.atan2(g.eye(foe) - 0.2 - g.eye(p), d) : 0
        const swinging=p.equipped==='sword'&&p.swing>0
        let guarding=false,retreat=false
        if (p.hp < 60&&!swinging&&g.book.rank('heal')&&!g.book.remaining('heal',g.time)) strike(g, 'heal')
        if (g.warnings.some((w) => w.life < 0.4 && w.life > 0.29 && dist(w, p) < w.r))
          g.action('jump')
        if (foe) {
          const threatened=foe.wind>0&&d<4 || foe.leap>0&&d<5
          if(threatened&&!swinging){
            g.equip('sword');guarding=true;retreat=d<1.8
          }else if(!swinging){
            if (d < 5 && p.mana > 55 && g.book.rank('ice')&&!g.book.remaining('ice',g.time)) strike(g, 'ice')
            else if (d < 3.1) strike(g, 'sword')
            else if (d < 19) strike(g, 'fire')
          }
        } else if (goal.kind === 'item' && d < 2.5) {
          const id = goal.id
          if (i === 0) strike(g, id ? origin : 'use')
          if (i === 2) strike(g, 'pull')
          if (i === 3) {
            if (goal.brittle > g.time) strike(g, 'sword')
            else strike(g, 'ice')
          }
          if (i === 4) {
            g.equip('sword')
            if ([1, 4].includes(id)) g.action('use')
            if (id === 3) g.action('dash')
            if (id === 5) g.action('jump')
          }
          if (i === 5) strike(g, id ? 'heal' : 'use')
          if (i === 6) strike(g, ['fire', 'ice', 'pull', 'ward'][id])
          g.tick(dt, {
            aim: i === 7 || (i === 4 && id === 2),
            secondary: i === 4 && [0, 6].includes(id),
          })
          continue
        } else if (d < (goal.kind === 'boat' ? 2.8 : 2.25) && g.interact()?.o === goal) {
          g.action('use')
          continue
        }
        if (last === goal && Math.abs(prev - d) < 0.02) stuck++
        else stuck = 0
        prev = d
        last = goal
        g.tick(dt, {
          z: retreat ? -.6 : guarding ? 0 : d > (foe ? 2.25 : 1.2) ? 1 : 0,
          x: stuck > 14 ? 0.9 : 0,
          secondary:guarding,
          walk: i === 5 && !!g.trial.memory,
        })
      }
      assert.equal(
        g.mode,
        'outro',
        'Parou em ' +
          g.region.name +
          ' / ' +
          g.goal +
          ' / ' +
          g.p.x +
          ',' +
          g.p.z +
          ' / ' +
          g.target?.x +
          ',' +
          g.target?.z,
      )
      wins++
      g.advance()
    }
    // Sustained ordinary attacks must leave time for each signature and both waves.
    for (const { boss } of regions)
      for (const phase of [1, 2, 3]) assert.ok(attacks.has(boss + phase), boss + ' · ' + phase)
    assert.ok(attacks.has('segunda onda'))
    assert.equal(wins, 8)
    assert.ok(s.done)
    assert.ok(s.kills + s.assists > 0)
    console.log(
      'Travessia',
      frames,
      'quadros ·',
      s.kills,
      'vitórias do jogador ·',
      s.assists,
      'dos guias',
    )
  })
