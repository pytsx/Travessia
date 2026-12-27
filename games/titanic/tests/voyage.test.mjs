import test from 'node:test'
import assert from 'node:assert/strict'
import { Voyage, limit } from '../src/voyage.js'
import { angle, turn, dist, clamp, awareness, observe } from '@travessia/engine'
const dt = 1 / 60
test('Nove resgates individuais e desembarque com o leme e o freio, sem reposicionar a lancha', () => {
  const g = new Voyage()
  assert.equal(g.quest, 'rescue')
  assert.deepEqual(g.objectiveState.completed, [])
  function pilot(goal, assist = false) {
    for (let i = 0; i < 60 * 45; i++) {
      const b = g.boat,
        d = dist(b, goal),
        error = turn(b.yaw, angle(b, goal))
      const stop = d < 4.6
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
  for (let n = 0; n < 3; n++) pilot(g.target, true)
  assert.equal(g.people, 3)
  assert.equal(g.quest, 'rescue')
  assert.deepEqual(g.objectiveState.completed, [])
  pilot({ x: -59, z: 15 })
  for (let n = 0; n < 4; n++) pilot(g.target, true)
  assert.equal(g.people, 7)
  pilot({ x: -24, z: -8 })
  pilot({ x: 18, z: -9 })
  for (let n = 0; n < 2; n++) pilot(g.target, true)
  assert.equal(g.people, 9)
  assert.equal(g.state, 'play')
  assert.equal(g.quest, 'dock')
  assert.deepEqual(g.objectiveState.completed, ['rescue'])
  assert.equal(g.objectiveState.current, 'dock')
  pilot({ x: 35, z: 65 })
  pilot({ x: -40, z: 73 })
  pilot(g.target, true)
  assert.equal(g.state, 'won')
  assert.equal(g.quest, 'dock', 'historic completed label')
  assert.equal(g.objectiveState.current, null)
  assert.deepEqual(g.objectiveState.completed, ['rescue', 'dock'])
  assert.equal(g.tick(dt, { assist: true }), false)
  assert.deepEqual(g.objectiveState.completed, ['rescue', 'dock'])
  assert.deepEqual(new Voyage().objectiveState.completed, [], 'new visit has no carried progress')
  assert.deepEqual(g.survivors.map((p) => p.seat).sort(), [0, 1, 2, 3, 4, 5, 6, 7, 8])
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
  for (let i = 1; i < 9; i++) g.select()
  hold(60)
  g.tick(dt)
  hold(70)
  assert.equal(g.people, 0)
  hold(60)
  assert.equal(g.people, 1)
  assert.equal(g.survivors[0].seat, 0)
  assert.equal(g.pending.length, 8)
  assert.ok(!g.pending.includes(g.survivors[0]))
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

test('Os nadadores derivam, desviam do casco e cada partida tem posições independentes', () => {
  const g = new Voyage(),
    copy = new Voyage()
  const first = g.target
  for (let i = 0; i < 35; i++) g.tick(dt)
  assert.ok(dist(first, copy.target) > 0.01)
  assert.ok(Math.abs(g.pose.pitchRate) > 1e-5)
  Object.assign(g.boat, { x: first.x, z: first.z, yaw: 1 })
  g.tick(dt)
  assert.ok(dist(g.boat, first) > 1.48)
  assert.equal(copy.target.x, -18)
  assert.equal(copy.target.z, 34)
})

test('A linha traz o nadador até a borda sem atravessar o casco. Soltar mantém sua posição', () => {
  const g = new Voyage()
  const p = g.target
  Object.assign(g.boat, { x: p.x, z: p.z + 5.5 })
  for (let i = 0; i < 118; i++) {
    g.tick(dt, { assist: true })
    const dx = p.x - g.boat.x,
      dz = Math.max(0, Math.abs(p.z - g.boat.z) - 1.88)
    assert.ok(Math.hypot(dx, dz) >= 1.489)
  }
  assert.ok(g.range < 2)
  const previous = { ...p }
  g.tick(dt)
  assert.ok(dist(p, previous) < 0.05)
  assert.equal(g.transfer, 0)
  assert.equal(g.people, 0)
})

test('A proa empurra carga à deriva, desacelera e mantém flutuação e ré', () => {
  const g = new Voyage(),
    other = new Voyage()
  const cargo = g.debris[0]
  Object.assign(cargo, { x: 0, z: 68.5 })
  g.boat.speed = other.boat.speed = 10
  g.tick(dt, { power: 1 })
  other.tick(dt, { power: 1 })
  assert.equal(g.lastImpact, g.time)
  assert.equal(g.environment.effects.at(-1).type, 'splash')
  assert.ok(Number.isFinite(g.spray.y))
  assert.ok(cargo.vz < 0 && cargo.z < 68.5)
  assert.ok(g.boat.speed < other.boat.speed)
  assert.equal(g.integrity, 100)
  assert.notEqual(g.debris[0], other.debris[0])
  for (let i = 0; i < 180; i++) g.tick(dt, { power: -1 })
  assert.ok(g.boat.speed < 0)
  assert.ok(Number.isFinite(g.pose.height))
})

test('Náufrago nada em direção ao bote lento e se afasta do casco em velocidade', () => {
  const run = (speed) => {
    const g = new Voyage(),
      p = g.target
    Object.assign(g.boat, { x: p.x, z: p.z + 8, speed })
    g.tick(dt)
    assert.equal(p.senses.mode, 'track')
    assert.equal(g.people, 0)
    return p.z - p.homeZ
  }
  assert.ok(run(0) > 0)
  assert.ok(run(8) < 0)
})

test('shared sensory memory preserves swimmer movement and mission state on an identical boat input trace',()=>{
  const a=new Voyage(true),b=new Voyage(true)
  for(const p of b.survivors){
    const prior=awareness({range:24,halfAngle:Math.PI,memory:1.2})
    const result=()=>({mode:prior.mode,point:prior.mode==='idle'?null:{...prior.point}})
    p.brain={get next(){return prior.next},observe(t,self,target,{noise}){observe(prior,t,self,target,{noise});return result()},read(t){observe(prior,t,p,b.boat,{noise:Math.abs(b.boat.speed)>3?33:0});return result()}}
  }
  for(let i=0;i<420;i++){
    const input={power:i<160?1:i<270?0:-1,helm:i<90?.15:0,brake:i>=160&&i<240,assist:false}
    a.tick(dt,input);b.tick(dt,input)
    for(let j=0;j<a.survivors.length;j++){
      const x=a.survivors[j],y=b.survivors[j]
      assert.deepEqual([x.x,x.z,x.yaw,x.senses.mode],[y.x,y.z,y.yaw,y.senses.mode],'swimmer '+j+' tick '+i)
    }
    assert.deepEqual([a.people,a.transfer,a.integrity,a.state],[b.people,b.transfer,b.integrity,b.state])
  }
  assert.ok(a.sensoryScheduler.stats().granted>0)
})
