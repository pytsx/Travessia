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
