import test from 'node:test'
import assert from 'node:assert/strict'
import { createWorld, drive, slide, approachPoint } from '@travessia/engine'
import { simulation, wall, green } from '../src/city.js'
import { cityMap } from '../src/map.js'

function start() {
  const s = simulation(),
    world = createWorld()
  const step = (n = 1, input = { forward: 0, side: 0 }) => {
    for (let i = 0; i < n; i++) s.step(1 / 60, world, input)
  }
  step()
  return { s, world, step }
}
test('População muda sem deixar entidades órfãs ou congelar pedestres distantes', () => {
  const { s, world, step } = start()
  for (const level of [0, 1, 2, 0]) {
    s.level = s.traffic = level
    step()
    assert.equal(s.people.length, [20, 100, 500][level])
    assert.equal(world.size, s.people.length + [8, 32, 90][level])
    const before = s.people.map((a) => [a.x, a.z])
    step()
    s.people.forEach((a, i) => assert.notDeepEqual([a.x, a.z], before[i]))
  }
})
test('Sinal vermelho detém o fluxo e a aproximação do carro muda a rota a pé', () => {
  const { s, step } = start()
  const c = s.cars[0]
  c.z = 12
  const a = s.people[0]
  Object.assign(s.car, { x: a.x, z: a.z, speed: 2 })
  a.alert = 0
  step(10)
  assert.equal(c.z, 12)
  assert(a.alert > 0)
  s.time = 6
  step(10)
  assert(c.z < 12)
  for (let i = 0; i < 120; i++) assert(!(green(true, i / 10) && green(false, i / 10)))
})
test('Entrega, perseguição em movimento e resgate com embarque e desembarque', () => {
  const { s, step } = start()
  assert.equal(s.player.items.get('r')?.kind, 'parcel')
  s.interact()
  assert(s.driving)
  step(330, { forward: 1, side: 0, fast: true })
  assert.equal(s.job, 1)
  assert.equal(s.player.items.get('r'), undefined)
  const z = s.goal.z
  step(2)
  assert(s.goal.z < z)
  s.car.z = s.goal.z
  step()
  assert.equal(s.job, 2)
  Object.assign(s.car, s.goal, { speed: 0 })
  step()
  assert.equal(s.phase, 1)
  Object.assign(s.car, s.goal)
  step()
  assert.equal(s.score, 3)
  assert.equal(s.job, 0)
  assert.equal(s.player.items.get('r')?.kind, 'parcel')
  s.interact()
  assert(!s.driving)
  assert(!wall(s.player.x, s.player.z, s.player.r))
})
test('Deslocamento varrido respeita barreiras, fachadas, borda e deslizamento', () => {
  const p = { x: 6.8, z: -45, r: 1 }
  assert(slide(p, 0, -40, wall))
  assert(p.z > -55)
  Object.assign(p, { x: 0, z: 28 })
  assert(slide(p, 40, 10, wall))
  assert(p.x <= 11 && p.z > 37)
  assert(wall(499, 0, 2))
})
test('Veículo freia até parar, inverte o giro em ré e navegação não ultrapassa o destino', () => {
  const p = { x: 0, z: 0, yaw: 0, speed: 10 }
  drive(p, 0, 0, true, 1)
  assert.equal(p.speed, 0)
  drive(p, -1, 1, false, 1)
  assert(p.yaw < 0)
  assert(approachPoint(p, { x: 2, z: 0 }, 3))
  assert.equal(p.x, 2)
  assert.equal(p.yaw, Math.PI / 2)
})

test('Tráfego cruzado cede espaço sem prender os dois veículos na entrega sob carga', () => {
  const { s, step } = start()
  s.driving = true
  const input = { forward: 1, side: 0, fast: true }
  step(14, input)
  s.level = s.traffic = 2
  step(21, input)
  Object.assign(s.car, { z: 31, speed: 40 })
  const crossing = s.cars[37]
  assert.ok(crossing.h && crossing.x > s.car.x)
  for (let i = 0; i < 240 && s.car.z > -131; i++) {
    step(1, input)
    assert.ok(Math.hypot(s.car.x - crossing.x, s.car.z - crossing.z) >= s.car.r + 1.8)
  }
  assert.ok(s.car.z <= -131)
  assert.equal(s.score, 1)
  assert.ok(crossing.x < s.car.x)
})

test('Pedestre varre o trajeto com Rapier e respeita a barreira da via',()=>{
  const {s,step}=start()
  const a=s.people[0]
  Object.assign(a,{x:6.8,z:-58,next:0,path:[{x:6.8,z:-52}],speed:2,plan:null})
  step(150)
  assert.ok(a.z<-55.75 && a.z>-57)
  assert.equal(a.grounded,true)
})

test('Piloto Detour contorna a barreira real de Aurora; Rapier continua soberano',async()=>{
  async function run(navigation,seed=241){
    const map=cityMap(seed),s=simulation(map,{navigation}),world=createWorld(),input={forward:0,side:0}
    await s.prepareMotion()
    try{
      s.step(1/60,world,input)
      const actor=s.people[0],target={x:6.8,z:-52}
      Object.assign(actor,{x:6.8,z:-58,next:0,path:[target,{x:6.8,z:-48},{x:9,z:-48},{x:9,z:-58}],
        speed:2,plan:null,navigation:null,y:0,vy:0,support:0,grounded:true})
      let lateral=0,peakQueries=0,prior=s.navigationStats().queries
      for(let i=0;i<420&&actor.next===0;i++){
        s.step(1/60,world,input)
        assert.equal(wall(actor.x,actor.z,actor.r,map),false,'Every swept movement stays outside the static solids')
        lateral=Math.max(lateral,Math.abs(actor.x-6.8))
        const queries=s.navigationStats().queries
        peakQueries=Math.max(peakQueries,queries-prior);prior=queries
      }
      return{position:[actor.x,actor.z],next:actor.next,lateral,peakQueries,stats:s.navigationStats()}
    }finally{s.disposeMotion();world.dispose()}
  }
  const local=await run(false),routed=await run(true),repeat=await run(true)
  assert.equal(local.next,0,'Unchanged local steering correctly stops before the barrier')
  assert.equal(routed.stats.status,'ready')
  assert.ok(routed.stats.detours>0&&routed.lateral>2)
  assert.equal(routed.next,1,'Actual Detour waypoints complete the original patrol leg')
  assert.ok(Math.hypot(routed.position[0]-6.8,routed.position[1]+52)<0.035)
  assert.ok(routed.peakQueries<=2)
  assert.deepEqual(routed,repeat,'Identical map and fixed ticks produce the same route and movement')
  const browserSeed=await run(true,17836)
  assert.ok(browserSeed.stats.detours>0&&browserSeed.next===1)
  assert.ok(Math.hypot(browserSeed.position[0]-6.8,browserSeed.position[1]+52)<0.035)
})

test('Entrega original precisa ser observada na travessia, antes da próxima missão',async()=>{
  for(const seed of [17836,241]){
    const s=simulation(cityMap(seed),{navigation:false}),world=createWorld()
    await s.prepareMotion()
    try{
      s.step(1/60,world,{forward:0,side:0})
      s.interact()
      assert.equal(s.driving,true)
      assert.equal(s.player.items.get('r')?.kind,'parcel')
      Object.assign(s.car,{z:31,speed:40})
      const input={forward:1,side:0,fast:true}
      let crossed=false,later=false
      for(let tick=0;tick<600;tick++){
        s.step(1/60,world,input)
        if(!crossed&&s.car.z<=-131){
          assert.equal(s.score,1)
          assert.equal(s.job,1)
          assert.equal(s.player.items.get('r'),undefined)
          crossed=true
        }
        if(crossed&&s.score===2){later=true;break}
      }
      assert.ok(crossed&&later,'Keeping W/Shift held starts the pursuit before a delayed observation')
    }finally{s.disposeMotion();world.dispose()}
  }
})
