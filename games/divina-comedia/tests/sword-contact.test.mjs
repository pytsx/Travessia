import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {gameSpec} from '../game.js'
const dt=1/60
function arena(){
  const g=new Game({...fresh('Nina',true),seeds:{0:234890}})
  g.mode='play';g.obstacles=[];g.mobs=[];g.friends=[]
  g.p.yaw=0;g.p.pitch=0
  const add=(offset=0,d=2)=>{
    const a=g.enemy('guarda',g.p.x+Math.sin(offset)*d,g.p.z-Math.cos(offset)*d,g.mobs.length+100)
    a.hp=a.max=500;a.stun=5;g.mobs.push(a);return a
  }
  return {g,add}
}
const frames=(g,n,inputs={})=>{for(let i=0;i<n;i++)g.tick(dt,inputs)}
test('real swing waits for cutting phase, hits each target once, not before and not twice',()=>{
  const {g,add}=arena(),a=add(.35),b=add(-.35)
  const hit=[];g.onCombatEffect=e=>{if(e.action==='sword')hit.push(e)}
  g.action('primary')
  assert.equal(a.hp,500);assert.equal(b.hp,500)
  frames(g,8)
  assert.equal(a.hp,500);assert.equal(b.hp,500)
  frames(g,16)
  assert.equal(a.hp,466);assert.equal(b.hp,466)
  assert.equal(hit.length,2);assert.equal(new Set(hit.map(e=>e.actionId)).size,1)
  assert.ok(hit.every(e=>e.time>=gameSpec.combat.actions.sword.window[0]-1e-8&&e.time<=gameSpec.combat.actions.sword.window[1]+1e-8))
  assert.ok(hit[0].time<hit[1].time)
})
test('gear change, dash, damage and native obstacle interrupt/deny pending contact',()=>{
  for(const verb of ['slot','dash','hurt','wall']){
    const {g,add}=arena(),a=add()
    if(verb==='wall')g.obstacles=[{x:g.p.x,z:g.p.z-1,r:.3,h:2}]
    g.action('primary');frames(g,5)
    if(verb==='slot')g.equip('fire')
    else if(verb==='dash')g.action('dash')
    else if(verb==='hurt')g.hurt(a,5)
    frames(g,20)
    assert.equal(a.hp,500,verb)
  }
})
test('free camera orbit does not alter authoritative hit timing or damage',()=>{
  const traces=[]
  for(const free of [false,true]){
    const {g,add}=arena(),a=add()
    const hit=[];g.onCombatEffect=e=>{if(e.action==='sword')hit.push(e.time)}
    g.action('primary');frames(g,24,free?{free:true,look:1,tilt:.5}:{})
    traces.push({hp:a.hp,hit,yaw:g.p.yaw})
    assert.equal(a.hp,466)
    if(free)assert.ok(g.view.yaw!==0)
  }
  assert.deepEqual(traces[0],traces[1])
})

test('frozen chain keeps its authored ritual alignment on the measured contact frame',()=>{
  const g=new Game({...fresh('Nina'),chapter:3,seeds:{3:691166463}})
  g.mode='play'
  const point=g.trial.point
  Object.assign(g.p,{x:point.x,z:point.z,mana:100,yaw:0,pitch:0})
  assert.ok(g.equip('ice'));g.action('primary')
  assert.ok(point.brittle>g.time)
  assert.ok(g.equip('sword'));g.action('primary')
  assert.equal(point.taken,false)
  frames(g,8);assert.equal(point.taken,false)
  frames(g,8);assert.equal(point.taken,true)
})
