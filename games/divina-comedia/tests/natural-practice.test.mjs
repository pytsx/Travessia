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
function cast(g,id,heavy=false){
  g.equip(id);castGift(g,id,heavy)
}
test('Brasa only learns at actual contact, misses/cooldown do not count; upgrade retains projectile snapshot',()=>{
 const {g,events}=arena({ranks:{fire:1},practice:{fire:7}})
 cast(g,'fire'); assert.equal(g.book.progress('fire').earned,7)
 g.projectiles(.4); assert.equal(g.book.progress('fire').earned,7)
 cast(g,'fire');assert.equal(g.data.spells,1)
 g.shots=[]; g.time+=5;g.p.wait=0;g.p.mana=100
 const m=target(g), other=target(g,2,-4)
 cast(g,'fire')
 const b=g.shots[0];assert.equal(b.rank,1);assert.equal(b.damage,36)
 g.shots.push(b);g.projectiles(.4)
 assert.equal(g.book.rank('fire'),2);assert.equal(g.p.castRank,1);assert.equal(g.p.castAbility,'fire');assert.equal(g.p.castVariant,'tap');assert.equal(m.hp,964);assert.equal(other.hp,1000)
 assert.equal(events.filter(e=>e.type==='abilityRankChanged').length,1)
 assert.equal(g.learn(b.practiceToken),false)
 assert.equal(g.book.current('fire').damage,45)
})
test('Geada and Laço area/multi-target each earn once; empty nova or blocked aim earns nothing',()=>{
 const {g}=arena(); cast(g,'ice');assert.equal(g.book.progress('ice').earned,0)
 const a=target(g),b=target(g,2,-4);g.time+=6;g.p.mana=100;cast(g,'ice')
 assert.ok(a.hp<1000&&b.hp<1000);assert.equal(g.book.progress('ice').earned,1)
 g.time+=6;g.p.mana=100;cast(g,'pull',true)
 assert.equal(g.book.progress('pull').earned,1)
 const blocked=arena().g;target(blocked);blocked.obstacles=[{x:0,z:-2,r:.8}]
 cast(blocked,'pull');assert.equal(blocked.book.progress('pull').earned,0)
 assert.equal(blocked.p.mana,100)
})
test('Véu requires a real intercept, Alento needs useful healing; other effects learn only actual use',()=>{
 const {g}=arena();const m=target(g)
 cast(g,'ward');assert.equal(g.book.progress('ward').earned,0)
 g.shoot(m,g.p,'enemy',10);g.projectiles(.6)
 assert.equal(g.book.progress('ward').earned,1)
 g.shoot(m,g.p,'enemy',10);g.projectiles(.6)
 assert.equal(g.book.progress('ward').earned,1)
 g.time+=12;g.p.mana=100;cast(g,'heal');assert.equal(g.book.progress('heal').earned,0)
 g.p.hp=40;cast(g,'heal');assert.equal(g.book.progress('heal').earned,1)
 for(const id of ['bolt','gust','drain']){g.time+=12;g.p.mana=100;cast(g,id);assert.equal(g.book.progress(id).earned,1,id)}
})
test('An earned Geada release uses the new charged area only once, respects walls and spends no extra practice or mana',()=>{
 const {g,events}=arena({ranks:{ice:1},practice:{ice:7}})
 const hit=target(g,0,-4), extended=target(g,9,0), outside=target(g,14,0), covered=target(g,0,6)
 g.obstacles=[{x:0,z:3,r:1}]
 assert.equal(g.releaseRank('ice',2),false)
 cast(g,'ice')
 assert.equal(g.book.rank('ice'),2);assert.equal(hit.hp,966);assert.equal(extended.hp,1000)
 const mana=g.p.mana,cooldown=g.book.remaining('ice',g.time),spells=g.data.spells,time=g.time,castRank=g.p.castRank
 let ritualCalls=0;g.trial={spell(){ritualCalls++;return true}}
 assert.equal(g.releaseRank('ice',2),true);assert.equal(ritualCalls,0)
 assert.ok(Math.abs(hit.hp-(966-38*1.65))<1e-8)
 assert.ok(Math.abs(extended.hp-(1000-38*1.65))<1e-8)
 assert.equal(outside.hp,1000);assert.equal(covered.hp,1000)
 assert.equal(g.releaseRank('ice',2),false)
 assert.equal(g.p.mana,mana);assert.equal(g.book.remaining('ice',g.time),cooldown)
 assert.equal(g.data.spells,spells);assert.equal(g.time,time);assert.equal(g.p.castRank,castRank)
 assert.equal(g.book.progress('ice').earned,0);assert.equal(events.filter(e=>e.type==='abilityRankChanged').length,1)
})
test('An earned Brasa release launches one normal swept charged projectile, including real splash and wall interception',()=>{
 const {g,events}=arena({ranks:{fire:1},practice:{fire:7}})
 const hit=target(g), splash=target(g,2,-4), outside=target(g,10,-4)
 cast(g,'fire');g.projectiles(.4)
 assert.equal(hit.hp,964);assert.equal(g.book.rank('fire'),2)
 const mana=g.p.mana,cd=g.book.remaining('fire',g.time)
 assert.equal(g.releaseRank('fire',2),true);assert.equal(g.releaseRank('fire',2),false)
 assert.equal(g.shots.length,1);assert.equal(g.shots[0].damage,45*1.65)
 assert.equal(g.shots[0].practiceToken,undefined)
 g.projectiles(.4)
 assert.ok(Math.abs(hit.hp-(964-45*1.65))<1e-8)
 assert.equal(splash.hp,962);assert.equal(outside.hp,1000);assert.equal(g.shots.length,0)
 assert.equal(g.p.mana,mana);assert.equal(g.book.remaining('fire',g.time),cd)
 assert.equal(g.book.progress('fire').earned,0);assert.equal(g.data.spells,1)
 assert.equal(events.filter(e=>e.type==='abilityRankChanged').length,1)
 const other=arena({ranks:{fire:1},practice:{fire:7}}).g
 const hidden=target(other);cast(other,'fire');other.projectiles(.4)
 other.obstacles=[{x:0,z:-2,r:1}]
 assert.equal(other.releaseRank('fire',2),true);other.projectiles(.4)
 assert.equal(hidden.hp,964)
})
test('Cancelling or restoring a visit cannot replay an earned rank release',()=>{
 const {g}=arena({ranks:{ice:1},practice:{ice:7}});target(g)
 cast(g,'ice');g.discardRankReleases()
 assert.equal(g.releaseRank('ice',2),false)
 const restored=new Game(JSON.parse(JSON.stringify(g.data)))
 assert.equal(restored.book.rank('ice'),2)
 assert.equal(restored.releaseRank('ice',2),false)
})
