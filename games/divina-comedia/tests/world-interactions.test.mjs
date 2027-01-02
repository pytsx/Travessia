import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'
import { angle, dist, turn, exit } from '../src/mundo.js'
import { focus, indexObstacles } from '@travessia/engine'

// Oracle from the previous main. No mutation or new engine used to choose.
function prior(g) {
  const p=g.p
  if(g.mount?.rider) return g.mount.vehicle
  const device=g.boss?.duel.device(g)
  if(device)return device
  const options=[...(g.mount?[g.mount.vehicle]:[]),...g.friends,
    ...(g.star.taken?[]:[g.star]),...g.items.filter(o=>!o.taken),
    ...(g.connection?.active?[]:[exit])].filter(o=>dist(p,o)<(o===exit?3.15:2.9))
  return focus(p,options,{radius:3.15,priority:g.target,
    accept:o=>o.kind!=='friend'||Math.abs(turn(p.yaw,angle(p,o)))<1.45}) ??
    (g.crate?.strength&&dist(p,g.crate)<2.7&&Math.abs(turn(p.yaw,angle(p,g.crate)))<1.15?g.crate:undefined)
}
const seeded = (i,free=false) => {
  const s=fresh('Interaction',free); s.chapter=i;s.seeds={[i]:234890+i};return s
}
test('all authored chapter prompt selections retain legacy priority/range/cone and never change profile',()=>{
  let samples=0
  for(const free of [false,true])for(let i=0;i<8;i++){
    const g=new Game(seeded(i,free))
    const save=JSON.stringify(g.data), time=g.time
    const points=[...g.friends,g.star,...g.items,exit,g.crate,g.mount?.vehicle].filter(Boolean)
    for(const o of points)for(const d of [0,1,2.69,2.7,2.89,2.9,3.15,3.16])for(const yaw of [0,.9,1.45,2.8]){
      Object.assign(g.p,{x:o.x,z:o.z+d,yaw})
      assert.equal(g.interact()?.o,prior(g),`chapter=${i}, free=${free}, target=${o.kind}, d=${d}, yaw=${yaw}`)
      samples++
    }
    assert.equal(JSON.stringify(g.data),save)
    assert.equal(g.time,time)
  }
  assert.ok(samples>2500)
})
test('crate E uses exactly the original bounded fixed displacement, collision/bank denial and persisted collider',()=>{
  const s=seeded(0,true),g=new Game(s),o=g.crate
  Object.assign(g.p,{x:o.x,z:o.z+1.6,yaw:0})
  assert.equal(g.interact()?.o,o)
  assert.match(g.interact().text,/Empurrar caixa/)
  const x=o.x,z=o.z,before=g.time
  // Actual blocking solid on the swept crate route; not a fake authorization callback.
  const wall={x,z:z-.8,r:.4}
  g.obstacles.push(wall);indexObstacles(g.obstacles)
  g.action('use')
  assert.deepEqual([o.x,o.z],[x,z])
  g.obstacles=g.obstacles.filter(a=>a!==wall);indexObstacles(g.obstacles)
  g.action('use')
  assert.deepEqual([o.x,o.z],[x,z-1.2])
  assert.equal(g.time,before)
  assert.ok(g.obstacles.includes(o))
  assert.equal(g.interact(),null,'moved beyond range')
  g.action('use')
  assert.deepEqual([o.x,o.z],[x,z-1.2])
  const copy=new Game(structuredClone(s))
  assert.deepEqual([copy.crate.x,copy.crate.z],[x,z-1.2])
  assert.ok(copy.obstacles.includes(copy.crate))
})
test('boat E mount and leave keep native collider authority, blocked disembark denies then real exit restores collider',()=>{
  const g=new Game(seeded(1,true)), b=g.mount.vehicle
  Object.assign(g.p,{x:b.x,z:b.z+2.5,yaw:0})
  assert.equal(g.interact()?.o,b)
  g.action('use')
  assert.equal(g.mount.rider,g.p)
  assert.ok(!g.obstacles.includes(b))
  assert.equal(g.interact().text,'Desembarcar')
  const blockers=[{x:b.x,z:b.z-2.7,r:1},{x:b.x,z:b.z+2.7,r:1}]
  g.obstacles.push(...blockers);indexObstacles(g.obstacles)
  g.action('use')
  assert.equal(g.mount.rider,g.p)
  assert.ok(!g.obstacles.includes(b))
  g.obstacles=g.obstacles.filter(o=>!blockers.includes(o));indexObstacles(g.obstacles)
  g.action('use')
  assert.equal(g.mount.rider,null)
  assert.equal(g.p.deck,0)
  assert.equal(g.obstacles.filter(o=>o===b).length,1)
  g.load(1)
  assert.equal(g.mount.rider,null)
  assert.equal(g.mount.vehicle.x,-14)
})

test('a nearby visible opponent keeps primary combat available without removing explicit dialogue',()=>{
  const g=new Game(seeded(2,true))
  const guide=g.friends[0],enemy=g.alive[0]
  Object.assign(g.p,{x:0,z:43,yaw:0})
  Object.assign(guide,{x:0,z:42})
  Object.assign(enemy,{x:0,z:41})
  g.mobs=[enemy]
  assert.equal(g.interact()?.o,guide)
  assert.equal(g.canSee(g.p,enemy),true)
  assert.notEqual(g.interact(true)?.o,guide)
  enemy.hp=0
  assert.equal(g.interact(true)?.o,guide)
})
