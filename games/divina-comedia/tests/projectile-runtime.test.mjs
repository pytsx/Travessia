import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
const dt=1/60
function arena(){
  const g=new Game({...fresh('Projétil',true),seeds:{0:234890}})
  g.mode='play';g.obstacles=[];g.mobs=[];g.friends=[];g.field={height:()=>0}
  Object.assign(g.p,{x:0,y:0,z:0,yaw:0,pitch:0})
  const add=(x,z,kind='guarda')=>{const m=g.enemy(kind,x,z,g.mobs.length+10);m.hp=m.max=500;m.stun=5;g.mobs.push(m);return m}
  const events=[];g.onProjectileEvent=e=>events.push(e)
  return {g,add,events}
}
test('actual projectile selection and expiry preserve nearest/wall precedence, no duplicate damage',()=>{
  for(const reason of ['actor','wall','expired']){
    const {g,add,events}=arena(),far=add(0,4),near=add(0,2)
    try{
      if(reason==='wall')g.obstacles=[{x:0,z:1,r:.2}]
      const shot={x:0,y:1,z:0,vx:0,vy:0,vz:360,life:reason==='expired'?dt/2:1,damage:10,kind:'fire',from:g.p}
      g.shots=[shot,shot]
      g.projectiles(dt)
      assert.equal(g.shots.length,0);assert.equal(far.hp,500)
      assert.equal(near.hp,reason==='actor'?490:500)
      assert.equal(events.length,1);assert.equal(events[0].reason,reason)
      assert.equal(events[0].projectile,shot)
      assert.equal(events[0].contactId,reason==='expired'?null:'1:0')
    }finally{g.disposeMotion()}
  }
})
test('actual guard/parry reflection uses same projectile identity and unique return, even with an alias',()=>{
  const {g,add,events}=arena(),a=add(0,-5,'arauto')
  try{
    Object.assign(g.p,{shield:true,guard:.1})
    g.shoot(a,g.p,'enemy',10)
    const b=g.shots[0];g.shots.push(b)
    g.projectiles(.6)
    assert.equal(g.p.hp,g.p.max);assert.equal(g.shots.length,1);assert.equal(g.shots[0],b)
    assert.equal(b.from,g.p);assert.equal(events.length,1)
    assert.equal(events[0].type,'reflected');assert.equal(events[0].source,a);assert.equal(events[0].owner,g.p)
    g.projectiles(.3)
    assert.equal(a.hp,490);assert.equal(g.shots.length,0)
    assert.equal(events.length,2);assert.equal(events[1].projectileId,events[0].projectileId)
    assert.equal(events[0].contactId,'1:0');assert.equal(events[1].contactId,'1:1')
  }finally{g.disposeMotion()}
})
test('actual Brasa volume preserves charged/rank3 damage, strict edge and wall LOS',()=>{
  for(const heavy of [false,true]){
    const {g,add}=arena(),v=add(0,-4),reach=heavy?5:3.5,inside=add(reach-.2,-4),edge=add(reach,-4),blocked=add(-2,-4)
    try{
      g.obstacles=[{x:-1,z:-4,r:.35,h:2}]
      g.shoot(g.p,v,'fire',60);Object.assign(g.shots.at(-1),{rank:3,heavy})
      g.projectiles(.4)
      assert.equal(v.hp,440);assert.equal(inside.hp,500-(heavy?38:20))
      assert.equal(edge.hp,500);assert.equal(blocked.hp,500)
    }finally{g.disposeMotion()}
  }
})

test('normal Selva procedural tree finite height: real Brasa shot hits trunk, flies above canopy and retains wall identity',()=>{
  const g=new Game({...fresh('Árvore',true),seeds:{0:234890}})
  try{
    const tree=g.obstacles.find(o=>o.kind==='tree'||o.kind==='cypress');assert.ok(tree)
    const {bottom,top,r}=g.motionSolid(tree)
    g.obstacles=[tree];g.mobs=[];g.friends=[];g.mode='play'
    const events=[];g.onProjectileEvent=e=>events.push(e)
    for(const [y,hit] of [[bottom+Math.min(1,tree.h/2),true],[top-.1,true],[top+.05,true],[top+.2,false]]){
      const shot={x:tree.x-r-1,y,z:tree.z,vx:360,vy:0,vz:0,life:1,damage:10,kind:'fire',from:g.p}
      events.length=0;g.shots=[shot];g.projectiles(dt)
      if(hit){assert.equal(g.shots.length,0);assert.equal(events.length,1);assert.equal(events[0].reason,'wall');assert.equal(events[0].target,tree)}
      else {assert.equal(g.shots.length,1);assert.equal(events.length,0);assert.ok(shot.x>tree.x+r)}
    }
  }finally{g.disposeMotion()}
})
