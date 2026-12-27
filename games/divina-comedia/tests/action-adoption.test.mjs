import test from 'node:test'
import assert from 'node:assert/strict'
import { fixedStep, indexObstacles } from '@travessia/engine'
import { actionRuntime, compileAction, nativeActions } from '@travessia/engine/actions'
import { Game } from '../src/jogo.js'
import { castGift } from '../src/dons.js'
import { fresh } from '../src/memoria.js'
import tap from '../examples/brasa-tap.json' with { type: 'json' }
import holdRecipe from '../examples/brasa-hold.json' with { type: 'json' }
import { actor, humans, data } from '../../../tests/body-rig.mjs'
import { createBodyActions, bodyClips } from '@travessia/engine/body-actions'
import { createFacialPresentation } from '@travessia/engine/facial'
import { createVfx } from '@travessia/engine/vfx'
import { Scene } from '@travessia/engine/three'
const recipes = { tap, hold: holdRecipe }

function setup(rank, condition) {
  const casts = []
  const g = new Game(
    { ...fresh('Amostra', true), seeds: { 0: 234890 }, gifts: { ranks: { fire: rank } } },
    (type, id) => {
      if (type === 'cast') casts.push([g.time, id])
    },
  )
  const p = g.p
  g.obstacles = []
  g.friends = []
  g.mobs = []
  const target = g.enemy('guarda', p.x + 0.25, p.z - 5, 99)
  target.hp = target.max = condition === 'defeat' ? 5 : 500
  target.stun = 6
  target.wait = 9
  target.nextPower = g.time + 20
  g.mobs.push(target)
  if (condition === 'wall') {
    g.obstacles.push({ kind: 'rock', x: p.x, z: p.z - 2, r: 0.8, h: 4 })
    indexObstacles(g.obstacles)
  }
  g.equip('fire')
  p.yaw = 0
  p.pitch = -0.04
  if (condition === 'empty') p.mana = 0
  if (condition === 'cooldown') g.book.cooldowns.set('fire', g.time + 2)
  return { g, target, casts }
}
function snapshot({ g, target, casts }) {
  const p = g.p
  return {
    time: g.time,
    casts,
    book: g.book.profile,
    cd: [...g.book.cooldowns],
    aim: g.effectiveAim(),
    state: [
      p.x,
      p.y,
      p.z,
      p.mana,
      p.hp,
      p.energy,
      p.charge,
      p.cast,
      p.wait,
      p.castRank,
      p.castVariant,
      p.castDuration,
      p.heavy,
    ],
    progress: [g.data.spells, g.data.kills, g.data.gifts],
    impacts: g.playerImpacts,
    target: [target.x, target.z, target.hp, target.stun, target.frozenUntil],
    shots: g.shots.map((s) => [
      s.x,
      s.y,
      s.z,
      s.vx,
      s.vy,
      s.vz,
      s.life,
      s.damage,
      s.heavy,
      s.rank,
      s.sublevel,
    ]),
  }
}
// Test seam only. Preserve the original order inside Game.tick, before look, AI
// and projectile stepping. Never run the stock emission as well as the candidate.
function candidate(g, variant) {
  const heavy = variant === 'hold'
  let released = !heavy,
    progress = 0
  const { rig, clips } = actor()
  const face = createFacialPresentation(humans.humanHead(rig, data.man, 0x332212))
  const pose = createBodyActions(
    rig,
    clips,
    humans.groundActionMotion(rig, clips, { contextual: bodyClips, floor: () => 0 }),
  )
  const fx = createVfx(new Scene(), { particles: 64, segments: 128, effects: 2 })
  const lib = nativeActions({
    ports: ['emit'],
    effects: {
      flare: {
        version: 1,
        seed: 83,
        components: [{ type: 'sparks', color: '#ff904a', duration: 0.3, burst: 18, life: 0.25 }],
      },
    },
    acquire: () => ({
      body: { x: 0, y: 0, z: 0, yaw: Math.PI, moving: 0, grounded: true },
      bones: rig.bones,
      pose,
      clips,
      face,
      fx,
      sockets: { tip: rig.bones.hand_r },
      release() {},
      camera() {},
      progress: (v) => (progress = v),
    }),
  })
  const plan = compileAction(recipes[variant], lib.registry)
  const host = {
    inspect: () => g.mode === 'play' && g.p.equipped === 'fire' && !g.mount?.rider,
    request(r) {
      if (r.port !== 'emit' || !released || g.p.charge) return false
      const before = g.data.spells
      castGift(g, 'fire', heavy)
      return g.data.spells === before + 1
    },
  }
  const runtime = actionRuntime({ ...lib, mode: 'live', host, session: 'comparison' })
  const s = runtime.start(
    plan,
    {
      actor: 'player',
      level: g.book.rank('fire'),
      intensity: 1,
      target: 'aim',
      position: [g.p.x, g.p.y, g.p.z],
      direction: [0, 0, -1],
      hand: 'r',
      charge: 0,
      duration: 51,
      socket: 'tip',
    },
    { edge: 1, facts: { permitted: !heavy } },
  )
  const hold = g.loadout.hold.bind(g.loadout)
  g.loadout.hold = (dt, down, duration, ready) => {
    const release = hold(dt, down, duration, ready)
    if (!heavy) {
      s.tick()
      fx.update(dt)
      return release
    }
    released = release
    g.p.charge = g.loadout.charge
    if (!g.loadout.spent && (!ready || !down)) s.cancel('interrupted')
    s.tick(1, { permitted: release })
    fx.update(dt)
    if (g.p.charge > 0 && !g.loadout.spent && s.inspect().state === 'running')
      assert.ok(Math.abs(progress - g.p.charge) < 1e-8)
    return false
  }
  return {
    s,
    dispose() {
      runtime.dispose()
      face.dispose()
      fx.dispose()
      rig.skeleton.dispose()
    },
  }
}
for (const variant of ['tap', 'hold'])
  test(
    'native A/B ' +
      variant +
      ': input, aim, payment, trajectory, damage, progression and serialized profile',
    () => {
      for (const [rank, condition] of [
        [1, 'ok'],
        [2, 'ok'],
        [3, 'ok'],
        [1, 'wall'],
        [1, 'defeat'],
        [1, 'empty'],
        [1, 'cooldown'],
        ...(variant === 'hold' ? [[1, 'interrupt']] : []),
      ]) {
        const a = setup(rank, condition),
          b = setup(rank, condition)
        let trial
        try {
          const check = () =>
            assert.deepEqual(snapshot(a), snapshot(b), variant + ' rank ' + rank + ' ' + condition)
          check()
          if (variant === 'tap') a.g.action('primary')
          trial = candidate(b.g, variant)
          check()
          let first = a.casts.length ? 0 : null
          for (let tick = 1; tick <= 95; tick++) {
            const input = {
              secondary: variant === 'hold' && (condition !== 'interrupt' || tick < 36),
              look: tick === 51 ? 0.25 : 0,
            }
            a.g.tick(fixedStep, input)
            b.g.tick(fixedStep, input)
            check()
            if (first === null && a.casts.length) first = tick
          }
          const expected = ['interrupt', 'empty', 'cooldown'].includes(condition)
            ? null
            : variant === 'hold'
              ? 51
              : 0
          assert.equal(first, expected)
          assert.equal(a.casts.length, expected === null ? 0 : 1)
          assert.deepEqual(
            trial.s
              .inspect()
              .events.filter((e) => e.type === 'accepted')
              .map((e) => e.tick),
            expected === null ? [] : [expected],
          )
          if (condition === 'wall') assert.equal(a.target.hp, 500)
          if (condition === 'ok') assert.ok(a.target.hp < 500)
          if (condition === 'defeat') assert.ok(a.target.hp <= 0)
          assert.deepEqual(JSON.parse(JSON.stringify(a.g.data)), JSON.parse(JSON.stringify(b.g.data)))
        } finally {
          trial?.dispose()
          a.g.disposeMotion()
          b.g.disposeMotion()
        }
      }
    },
  )
