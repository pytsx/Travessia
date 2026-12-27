import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {signalNpc} from '../src/npc-memory.js'
const make=()=>{
 const g=new Game({...fresh('NPC memory',true),seeds:{0:234890}})
 g.mode='play';g.friends=[];g.mobs=[];g.obstacles=[]
 return g
}
test('real guard and herald patrol/track/commit preserve exact movement and attack timings against legacy',()=>{
 for(const kind of ['guarda','arauto']){
  const a=make(),b=make()
  try{
   const setup=g=>{const e=g.enemy(kind,0,0,990);e.yaw=0;e.wait=.2;g.mobs=[e];Object.assign(g.p,{x:0,z:-5.2,yaw:Math.PI,cast:0,swing:0,moving:0});return e}
   const x=setup(a),y=setup(b);y.brain=null
   for(let i=0;i<180;i++){
    a.time=b.time=i/60
    if(i===50)x.stun=y.stun=1/120
    a.ai(1/60);b.ai(1/60)
    for(const k of ['x','z','yaw','wind','wait','moving','hp','awake','firing'])assert.equal(x[k],y[k],kind+' '+k+' tick '+i)
    assert.equal(a.shots.length,b.shots.length)
    assert.equal(a.p.hp,b.p.hp)
   }
   assert.ok(a.npcScheduler.stats().granted>0)
  }finally{a.disposeMotion();b.disposeMotion()}
 }
})
test('damage from a hidden source preserves actual impact position rather than copying hidden player; then reacquires',()=>{
 const g=make()
 try{
  const guard=g.enemy('guarda',0,0,991);guard.yaw=0;g.mobs=[guard]
  g.obstacles=[{x:0,z:-3,r:1}]
  Object.assign(g.p,{x:0,z:-6,cast:0,swing:0,moving:0})
  g.time=.1
  g.effects.apply('damage',guard,g.time,{amount:1},g.p)
  assert.ok(guard.hp<guard.max)
  const observed=guard.brain.snapshot(g.time).find(s=>s.kind==='damage')
  assert.deepEqual(observed.position,{x:0,z:0})
  assert.equal(observed.sourceId,'impact')
  g.ai(1/60)
  assert.equal(guard.senses.mode,'investigate')
  assert.notDeepEqual(guard.senses.point,{x:g.p.x,z:g.p.z})
  Object.assign(g.p,{x:8,z:-10})
  g.time+=.4;g.ai(1/60)
  assert.deepEqual(guard.senses.point,{x:0,z:0})
  g.obstacles=[];guard.yaw=0;Object.assign(g.p,{x:guard.x,z:guard.z-5})
  g.time+=.5;g.ai(1/60)
  assert.equal(guard.senses.mode,'track')
  assert.deepEqual(guard.senses.point,{x:g.p.x,z:g.p.z})
 }finally{g.disposeMotion()}
})
test('scripted reinforcement copies the event once, translates remembered world coordinates, and leaves beasts/boss on old path',()=>{
 const g=make()
 try{
  const guard=g.enemy('arauto',0,0,993),beast=g.enemy('loba',0,2,994),boss=g.enemy('Fome da Loba',0,3,995)
  assert.ok(guard.brain);assert.equal(beast.brain,null);assert.equal(boss.brain,null)
  signalNpc(guard,g.time,{x:3,z:-7});assert.equal(guard.awake,true)
  guard.brain.translate(0,120)
  assert.deepEqual(guard.brain.read(g.time).point,{x:3,z:113})
  assert.equal(guard.brain.read(4).mode,'idle')
 }finally{g.disposeMotion()}
})
