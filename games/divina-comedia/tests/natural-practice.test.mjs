import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'
import { castGift } from '../src/dons.js'
function arena(profile={}){
  const events=[],g=new Game({...fresh('Practice',true),seeds:{0:234890},gifts:{...profile}},(type,data)=>events.push({type,data}))
  g.field={height:()=>0};g.obstacles=[];g.mobs=[];g.friends=[]
  Object.assign(g.p,{x:0,z:0,y:0,pitch:-.1,yaw:0})
  return {g,events}
}
function target(g,x=0,z=-4){
  const m=g.enemy('arauto',x,z,g.mobs.length+1);m.hp=m.max=1000;g.mobs.push(m);return m
}
const ready=id=>({ranks:{[id]:1},mastery:{[id]:{rank:1,sublevel:3,defeats:7,legacyCredit:0}}})
const defeat=(g,m)=>g.damage(m,5000,'espada')
function cast(g,id,heavy=false){
  g.equip(id);castGift(g,id,heavy)
}
test('Brasa only learns at actual contact, misses/cooldown do not count; upgrade retains projectile snapshot',()=>{
 const {g,events}=arena(ready('fire'))
 cast(g,'fire'); assert.equal(g.book.progress('fire').earned,7)
 g.projectiles(.4); assert.equal(g.book.progress('fire').earned,7)
 cast(g,'fire');assert.equal(g.data.spells,1)
 g.shots=[]; g.time+=5;g.p.wait=0;g.p.mana=100
 const m=target(g), other=target(g,2,-4)
 cast(g,'fire')
 const b=g.shots[0];assert.equal(b.rank,1);assert.equal(b.damage,36)
 g.shots.push(b);g.projectiles(.4)
 assert.equal(g.book.rank('fire'),1);assert.equal(m.hp,964);assert.equal(other.hp,1000)
 defeat(g,m);assert.equal(g.book.rank('fire'),2);assert.equal(g.p.castRank,1);assert.equal(g.p.castAbility,'fire');assert.equal(g.p.castVariant,'tap')
 assert.equal(events.filter(e=>e.type==='abilityRankChanged').length,1)
 assert.equal(g.learn(b.practiceToken),false)
 assert.equal(g.book.current('fire').damage,45)
})
test('Geada and Laço credit only distinct defeated targets; empty nova or blocked aim earns nothing',()=>{
 const {g}=arena(); cast(g,'ice');assert.equal(g.book.progress('ice').earned,0)
 const a=target(g),b=target(g,2,-4);g.time+=6;g.p.mana=100;cast(g,'ice')
 assert.ok(a.hp<1000&&b.hp<1000);assert.equal(g.book.progress('ice').earned,0)
 defeat(g,a);defeat(g,b);assert.equal(g.book.progress('ice').earned,2)
 const c=target(g,0,-4),d=target(g,2,-4);g.time+=6;g.p.mana=100;cast(g,'pull',true)
 assert.equal(g.book.progress('pull').earned,0);defeat(g,c);defeat(g,d);assert.equal(g.book.progress('pull').earned,2)
 const blocked=arena().g;target(blocked);blocked.obstacles=[{x:0,z:-2,r:.8}]
 cast(blocked,'pull');assert.equal(blocked.book.progress('pull').earned,0)
 assert.equal(blocked.p.mana,100-blocked.book.current('pull').cost);assert.equal(blocked.links.length,0)
})
test('Véu requires a real intercept, Alento needs useful healing; other effects learn only actual use',()=>{
 const {g}=arena();const m=target(g)
 cast(g,'ward');assert.equal(g.book.progress('ward').earned,0)
 g.shoot(m,g.p,'enemy',10);g.projectiles(.6)
 assert.equal(g.book.progress('ward').earned,0)
 g.shoot(m,g.p,'enemy',10);g.projectiles(.6)
 assert.equal(g.book.progress('ward').earned,0);defeat(g,m);assert.equal(g.book.progress('ward').earned,1)
 g.time+=12;g.p.mana=100;cast(g,'heal');assert.equal(g.book.progress('heal').earned,0)
 const h=target(g);g.p.hp=40;g.time+=12;g.p.mana=100;cast(g,'heal');assert.equal(g.book.progress('heal').earned,0);defeat(g,h);assert.equal(g.book.progress('heal').earned,1)
 for(const id of ['bolt','gust','drain']){const victim=target(g);g.time+=12;g.p.mana=100;cast(g,id);defeat(g,victim);assert.equal(g.book.progress(id).earned,1,id)}
})
test('An earned Geada release uses the new charged area only once, respects walls and spends no extra practice or mana',()=>{
 const {g,events}=arena(ready('ice'))
 const hit=target(g,0,-4), extended=target(g,9,0), outside=target(g,14,0), covered=target(g,0,6)
 g.obstacles=[{x:0,z:3,r:1}]
 assert.equal(g.releaseRank('ice',2),false)
 const lethal=target(g,2,-4);lethal.hp=20
 cast(g,'ice');assert.equal(lethal.hp,0)
 assert.equal(g.book.rank('ice'),2);assert.equal(hit.hp,966);assert.equal(extended.hp,1000)
 const mana=g.p.mana,cooldown=g.book.remaining('ice',g.time),spells=g.data.spells,time=g.time,castRank=g.p.castRank
 const novas=events.filter(e=>e.type==='nova').length
 let ritualCalls=0;g.trial={spell(){ritualCalls++;return true}}
 assert.equal(g.releaseRank('ice',2),true);assert.equal(ritualCalls,0)
 assert.ok(Math.abs(hit.hp-(966-38*1.65))<1e-8)
 assert.ok(Math.abs(extended.hp-(1000-38*1.65))<1e-8)
 assert.equal(outside.hp,1000);assert.equal(covered.hp,1000)
 assert.equal(g.releaseRank('ice',2),false)
 assert.equal(events.filter(e=>e.type==='nova').length,novas+1,'one real area event')
 assert.deepEqual(g.p.rankReleaseVisual,{id:'ice',rank:2,heavy:true,at:time,duration:.64})
 assert.equal(g.p.mana,mana);assert.equal(g.book.remaining('ice',g.time),cooldown)
 assert.equal(g.data.spells,spells);assert.equal(g.time,time);assert.equal(g.p.castRank,castRank)
 assert.equal(g.book.progress('ice').earned,0);assert.equal(events.filter(e=>e.type==='abilityRankChanged').length,1)
})
test('An earned Brasa release launches one normal swept charged projectile, including real splash and wall interception',()=>{
 const {g,events}=arena(ready('fire'))
 const hit=target(g), splash=target(g,2,-4), outside=target(g,10,-4)
 cast(g,'fire');g.projectiles(.4)
 assert.equal(hit.hp,964);defeat(g,target(g,2,-5));assert.equal(g.book.rank('fire'),2)
 const mana=g.p.mana,cd=g.book.remaining('fire',g.time)
 g.equip('sword')
 assert.equal(g.releaseRank('fire',2),true);assert.equal(g.releaseRank('fire',2),false)
 assert.equal(g.shots.length,1);assert.equal(g.shots[0].damage,45*1.65)
 assert.equal(g.shots[0].practiceToken,undefined)
 assert.equal(g.p.equipped,'sword');assert.equal(g.p.rankReleaseVisual.id,'fire')
 g.projectiles(.4)
 assert.ok(Math.abs(hit.hp-(964-45*1.65))<1e-8)
 assert.equal(splash.hp,962);assert.equal(outside.hp,1000);assert.equal(g.shots.length,0)
 assert.equal(g.p.mana,mana);assert.equal(g.book.remaining('fire',g.time),cd)
 assert.equal(g.book.progress('fire').earned,0);assert.equal(g.data.spells,1)
 assert.equal(events.filter(e=>e.type==='abilityRankChanged').length,1)
 const other=arena(ready('fire')).g
 const hidden=target(other);cast(other,'fire');other.projectiles(.4);defeat(other,target(other,2,-5))
 other.obstacles=[{x:0,z:-2,r:1}]
 assert.equal(other.releaseRank('fire',2),true);other.projectiles(.4)
 assert.equal(hidden.hp,964)
})
test('Cancelling or restoring a visit cannot replay an earned rank release',()=>{
 const {g}=arena(ready('ice'));target(g).hp=20
 cast(g,'ice');g.discardRankReleases()
 assert.equal(g.releaseRank('ice',2),false)
 const restored=new Game(JSON.parse(JSON.stringify(g.data)))
 assert.equal(restored.book.rank('ice'),2)
 assert.equal(restored.releaseRank('ice',2),false)
})

test('rank lift and landing each push nearby living unguarded mobs gently through KCC, without advancing combat',()=>{
 const {g,events}=arena(ready('ice'))
 const hit=target(g,0,-4),near=target(g,1.5,0),blocked=target(g,0,2),far=target(g,4,0),guarded=target(g,-1.5,0),boss=target(g,0,-2)
 boss.boss=true;guarded.aegis=g.time+10
 g.obstacles=[{x:0,z:1,r:.4,h:2}]
 target(g,2,-4).hp=20;cast(g,'ice')
 assert.equal(g.book.rank('ice'),2)
 const mobs=[hit,near,blocked,far,guarded,boss],before=mobs.map(m=>({x:m.x,z:m.z,hp:m.hp,stun:m.stun,wait:m.wait,vx:m.vx,vz:m.vz}))
 const time=g.time,mana=g.p.mana,spells=g.data.spells
 assert.equal(g.beginRankEntry('ice',2,'lift'),true)
 assert.equal(g.beginRankEntry('ice',2,'lift'),false)
 g.advanceRankEntry(.16);assert.ok(near.x>before[1].x)
 g.finishRankEntry();const afterLift=near.x
 assert.ok(afterLift>before[1].x&&afterLift-before[1].x<=.65)
 assert.equal(g.beginRankEntry('ice',2,'land'),true)
 assert.equal(g.beginRankEntry('ice',2,'land'),false)
 g.finishRankEntry();assert.ok(near.x>afterLift&&near.x-afterLift<=.45)
 for(let i=0;i<mobs.length;i++){
   const m=mobs[i],b=before[i]
   if(m!==near)assert.deepEqual([m.x,m.z],[b.x,b.z])
   assert.deepEqual([m.hp,m.stun,m.wait,m.vx,m.vz],[b.hp,b.stun,b.wait,b.vx,b.vz])
   assert.ok(!m.push)
 }
 assert.equal(g.time,time);assert.equal(g.p.mana,mana);assert.equal(g.data.spells,spells)
 assert.equal(events.filter(e=>e.type==='abilityRankChanged').length,1)
 assert.equal(g.releaseRank('ice',2),true);assert.equal(g.releaseRank('ice',2),false)
 assert.equal(g.beginRankEntry('ice',2,'land'),false)
})
test('entry pulse cannot sweep an otherwise visible mob through a solid behind it',()=>{
 const {g}=arena(ready('ice'));const m=target(g,1.5,0)
 const stone={x:2.2,z:0,r:.2,h:2};g.obstacles=[stone]
 target(g,0,-4).hp=20;cast(g,'ice');const hp=m.hp
 assert.ok(g.canSee(g.p,m))
 assert.ok(g.beginRankEntry('ice',2,'lift'));g.finishRankEntry()
 assert.ok(g.beginRankEntry('ice',2,'land'));g.finishRankEntry()
 assert.ok(m.x>1.5&&m.x<1.75,'native capsule stops at wall')
 assert.ok(Math.hypot(m.x-stone.x,m.z-stone.z)>=m.r+stone.r-.02)
 assert.equal(m.hp,hp);assert.equal(g.time,0)
})
