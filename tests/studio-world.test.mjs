import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, makeWorld, simulate, validate } from '../studio/world.js'
import { rigidWorld } from '@travessia/engine/rigid-bodies'
import { terrainGrid } from '@travessia/engine'

const object = (id, kind, extra = {}) => ({
  id,
  kind,
  x: 0,
  y: 0,
  z: 0,
  scale: 1,
  yaw: 0,
  solid: true,
  ...extra,
})

test('Studio gera o mesmo relevo pela semente e reconstrói o corte ao editar fundações', () => {
  assert.equal(makeWorld(blank()).field.height(5, 5), 0)
  const world = { ...blank(), relief: 'hills', entities: [object(1, 'platform')] }
  const first = makeWorld(validate(world))
  assert.deepEqual(first.field.heights, makeWorld(world).field.heights)
  assert.ok(first.foundations.get(1).height > 0)
  assert.notDeepEqual(first.field.heights, makeWorld({ ...world, entities: [] }).field.heights)
  assert.throws(() => validate({ ...world, entities: [object(1, 'block'), object(1, 'ball')] }))
})

test('Studio usa o alcance contínuo do projétil e permite repetir a física a partir da cena editada', () => {
  const world = {
    ...blank(),
    entities: [object(1, 'ball', { y: 2 }), object(2, 'block', { x: 4 })],
  }
  const ground = makeWorld(world)
  const sim = simulate(world, ground)
  assert.throws(() => sim.impulse(1))
  for (let frame = 0; frame < 60; frame++) sim.step(1 / 60)
  assert.ok(Math.abs(sim.positions()[0].y) < 0.015, "Rapier ground contact stays within 1.5cm")
  sim.fire({ x: -3, y: 0.5, z: 0 }, { x: 1, y: 0, z: 0 }, 250, 0)
  sim.step(1 / 60)
  assert.equal(sim.stats.lastHit, 'Esfera física #1')
  let farthest = 0
  for (let frame = 0; frame < 90; frame++) {
    sim.step(1 / 60)
    farthest = Math.max(farthest, sim.positions()[0].x)
  }
  assert.ok(sim.stats.contacts > 0)
  assert.ok(farthest > 2 && farthest <= 3.001)
  const reset = simulate(world, ground)
  assert.deepEqual(reset.positions()[0], { id: 1, x: 0, y: 2, z: 0 })
  reset.dispose()
  sim.dispose()
})

const settle = (sim, frames = 360, dt = 1 / 60) => {
  for (let frame = 0; frame < frames; frame++) sim.step(dt)
}
const at = (sim, id) => sim.positions().find(p => p.id === id)
const near = (actual, expected, tolerance = 0.02) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} not near ${expected} ±${tolerance}`)

test('Rapier é a autoridade dos corpos do Studio: empilhamento, contato, pose e reset exato', () => {
  const world = validate({ ...blank(), entities: [object(1, 'block', { dynamic: true }),
    object(2, 'block', { dynamic: true, y: 2 }), object(3, 'ball', { y: 4 })] })
  const authored = structuredClone(world), terrain = makeWorld(world)
  const sim = simulate(world, terrain)
  const initial = sim.positions()
  assert.deepEqual(initial.map(p => p.y), [0, 2, 4])
  assert.throws(() => sim.impulse(3), /apoiado/)
  settle(sim)
  const settled = sim.positions()
  for (const [index, pose] of settled.entries()) {
    near(pose.y, index)
    near(pose.x, 0);near(pose.z, 0)
  }
  assert.ok(sim.stats.contacts >= 3)
  const colliders = sim.colliders()
  for (const [index, collider] of colliders.entries()) {
    near(collider.bottom, settled[index].y, 1e-8)
    near(collider.top, settled[index].y + 1, 1e-8)
  }
  assert.ok(colliders[0].walkable && colliders[1].walkable)
  assert.equal(colliders[2].shape, 'ball')
  // Document/undo/export own authored transforms, never physics poses.
  assert.deepEqual(world, authored)
  sim.dispose();sim.dispose()
  assert.throws(() => sim.step(1 / 60), /encerrada/)
  const replay = simulate(world, terrain)
  assert.deepEqual(replay.positions(), initial)
  settle(replay, 180, 1 / 30)
  assert.deepEqual(replay.positions(), settled, 'exact deterministic fixed-step partition on same engine')
  replay.dispose()
})

test('Rapier preserva fundação, bloco fixo e colisão desativada sem atravessar terreno', () => {
  const world = validate({ ...blank(), relief: 'hills', seed: 173, entities: [
    object(1, 'platform', { x: 0, z: 0, scale: 2 }),
    object(2, 'ball', { x: 0, z: 0, y: 4 }),
    object(3, 'block', { x: 8, z: 2, yaw: 35 }),
    object(4, 'ball', { x: 8, z: 2, y: 4, solid: false }),
  ] })
  const terrain = makeWorld(world), sim = simulate(world, terrain)
  const deck = terrain.foundations.get(1).level + 0.36
  const before = at(sim, 3)
  settle(sim)
  near(at(sim, 2).y, deck, 0.025)
  assert.deepEqual(at(sim, 3), before, 'legacy block remains fixed by default')
  const ghost = at(sim, 4)
  near(ghost.y, terrain.field.height(ghost.x, ghost.z), 0.25)
  assert.equal(sim.colliders().some(c => c.id === 4), false)
  assert.throws(() => sim.impulse(4), /apoiado/)
  assert.throws(() => sim.impulse(3), /apoiado/)
  const deckProxy = sim.colliders().find(c => c.id === 1)
  near(deckProxy.top, deck, 1e-8)
  near(deckProxy.bottom, terrain.foundations.get(1).level - terrain.foundations.get(1).height, 1e-8)
  sim.dispose()
})

test('Rapier contém o impulso máximo na borda, incluindo corpo pequeno, sem correção manual de posição', () => {
  for (const kind of ['ball', 'block']) {
    const world = validate({ ...blank(), entities: [object(1, kind, { x: 28, scale: 0.25,
      ...(kind === 'block' ? { dynamic: true } : {}) })] })
    const sim = simulate(world, makeWorld(world))
    sim.impulse(1, 100, 0)
    let farthest = 0
    for (let frame = 0; frame < 180; frame++) {
      sim.step(1 / 60)
      const pose = at(sim, 1)
      assert.ok([pose.x, pose.y, pose.z].every(Number.isFinite))
      farthest = Math.max(farthest, pose.x)
      assert.ok(Math.abs(pose.x) <= 32 - 0.125 + 0.04)
    }
    assert.ok(farthest > 30)
    assert.ok(sim.stats.contacts > 0)
    assert.throws(() => sim.step(-1), /inválido/)
    sim.dispose()
  }
})

test('Studio valida corpo dinâmico opt-in somente para bloco, sem quebrar v1 anterior', () => {
  assert.equal(validate({ ...blank(), entities: [object(1, 'block')] }).entities[0].dynamic, undefined)
  assert.equal(validate({ ...blank(), entities: [object(1, 'block', { dynamic: true })] }).entities[0].dynamic, true)
  for (const e of [object(1, 'block', { dynamic: 'true' }), object(1, 'platform', { dynamic: true })])
    assert.throws(() => validate({ ...blank(), entities: [e] }), /Objeto inválido/)
  // No hidden catch-up loops across tab stalls; the bounded step is replayable.
  const world = { ...blank(), entities: [object(1, 'ball', { y: 5 })] }
  const a = simulate(world, makeWorld(world)), b = simulate(world, makeWorld(world))
  a.step(10);settle(b, 8)
  assert.deepEqual(a.positions(), b.positions())
  a.dispose();b.dispose()
})

test('Apoio exige normal de contato para cima; teto não libera impulso manual', () => {
  for (const ceilingFirst of [true, false]) {
    const field = terrainGrid(4, 16, () => 0)
    const physics = rigidWorld(field)
    const ceiling = { id: 1, shape: 'box', x: 0, y: 2, z: 0, halfX: 1, halfZ: 1, height: 1 }
    const ball = { id: 2, shape: 'ball', x: 0, y: 1.025, z: 0, r: 0.5, height: 1, dynamic: true }
    for (const body of ceilingFirst ? [ceiling, ball] : [ball, ceiling]) physics.add(body)
    assert.ok(physics.step() > 0, 'actual initial ceiling contact')
    assert.equal(physics.supported(2), false)
    for (let frame = 0; frame < 180; frame++) physics.step()
    assert.equal(physics.supported(2), true, 'actual ground contact in either insertion order')
    physics.dispose()
  }
})

test('same registered projectile contact reports dynamic, static and terrain once without fabricated health or edited transforms',()=>{
  for(const scenario of ['ball','wall','terrain']){
    const entities=scenario==='ball'?[object(1,'ball',{y:2})]:
      scenario==='wall'?[object(1,'block',{x:-1}),object(2,'ball',{x:1})]:[]
    const world=validate({...blank(),entities}),authored=structuredClone(world)
    const sim=simulate(world,makeWorld(world))
    try{
      settle(sim,60)
      const before=sim.positions()
      assert.throws(()=>sim.fire({x:0,y:1,z:0},{x:2,y:0,z:0},250,0),/Projétil inválido/)
      assert.equal(sim.shots.length,0)
      sim.fire(scenario==='terrain'?{x:-3,y:1,z:0}:{x:-3,y:.5,z:0},
        scenario==='terrain'?{x:0,y:-1,z:0}:{x:1,y:0,z:0},250,0)
      sim.step(1/60)
      assert.equal(sim.stats.hits,1)
      assert.equal(sim.stats.lastHit,{ball:'Esfera física #1',wall:'Bloco #1',terrain:'Terreno'}[scenario])
      assert.equal(sim.shots.length,0)
      assert.equal(sim.impacts.length,1)
      assert.equal(sim.impacts[0].life,.24)
      settle(sim,60)
      assert.equal(sim.stats.hits,1);assert.equal(sim.impacts.length,0)
      if(scenario==='ball')assert(sim.positions()[0].x>before[0].x+1)
      if(scenario==='wall'){
        assert.equal(sim.positions()[0].x,-1)
        assert.ok(Math.abs(sim.positions()[1].x-before[1].x)<.01)
      }
      assert.deepEqual(world,authored)
    }finally{sim.dispose()}
  }
})

test('Studio only accepts an explicit optional vegetation wind flag on imported GLB entities',()=>{
 const original=object(1,'glb',{asset:'glb-1'})
 assert.equal(validate({...blank(),entities:[original]}).entities[0].wind,undefined)
 assert.equal(validate({...blank(),entities:[{...original,wind:true}]}).entities[0].wind,true)
 assert.equal(validate({...blank(),entities:[{...original,wind:false}]}).entities[0].wind,false)
 for(const e of [{...original,wind:'yes'},object(2,'block',{wind:true})])assert.throws(()=>validate({...blank(),entities:[e]}),/Objeto inválido/)
})

test('shared projectile motion preserves lab gravity, first contact, elapsed lifetime and bounds',()=>{
  for(const scenario of ['ballistic','expiry','extent']){
    const world={...blank(),entities:scenario==='ballistic'?[object(1,'target',{y:1.5})]:[]}
    const sim=simulate(world,makeWorld(world)),authored=structuredClone(world)
    try{
      sim.fire(...(scenario==='ballistic'?[{x:-3,y:2,z:0},{x:1,y:0,z:0},55,9.81]:
        scenario==='expiry'?[{x:0,y:10,z:0},{x:0,y:1,z:0},1,0]:[{x:31.8,y:2,z:0},{x:1,y:0,z:0},55,0]))
      let ticks=0
      while(sim.shots.length&&ticks<305){sim.step(1/60);ticks++}
      assert.equal(sim.shots.length,0)
      assert.equal(ticks,{ballistic:3,expiry:301,extent:1}[scenario])
      assert.equal(sim.stats.hits,scenario==='ballistic'?1:0)
      assert.equal(sim.stats.lastHit,scenario==='ballistic'?'Alvo #1':'')
      assert.deepEqual(world,authored)
    }finally{sim.dispose()}
    assert.throws(()=>sim.step(1/60),/encerrada/)
  }
})
