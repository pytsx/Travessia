import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {castGift} from '../src/dons.js'
import {prepareCampaignLink,adoptCampaignLink} from '../src/campaign-bridge-state.js'
import {masteryVisualScale} from '../src/gifts.js'
import {spellHandEffects} from '../src/spell-hand-effects.js'
import {spellPresentation} from '../src/spell-presentation.js'
import * as T from '@travessia/engine/three'
function arena(profile={}){
 const events=[],g=new Game({...fresh('Defeat mastery',true),seeds:{0:234890},gifts:profile},(type,data)=>events.push({type,data}),{defeatMastery:true})
 g.field={height:()=>0};g.obstacles=[];g.mobs=[];g.friends=[]
 Object.assign(g.p,{x:0,z:0,y:0,pitch:-.1,yaw:0})
 return {g,events}
}
function target(g,x=0,z=-4,hp=1000){const m=g.enemy('arauto',x,z,g.mobs.length+1);m.hp=m.max=hp;g.mobs.push(m);return m}
function cast(g,id,heavy=false){g.equip(id);castGift(g,id,heavy)}
function defeat(g,m){g.damage(m,5000,'espada')}
test('actual Brasa lethal contact plus explicitly migrated practice credit promote one sublevel, never a cutscene',()=>{
 const {g,events}=arena({ranks:{fire:1},practice:{fire:7}})
 cast(g,'fire');g.projectiles(.4);const m=target(g);defeat(g,m);assert.equal(g.book.progress('fire').earned,7,'miss and defeat without useful spell')
 g.time+=6;g.p.wait=0;g.p.mana=100;const enemy=target(g,0,-4,20);cast(g,'fire');const b=g.shots.at(-1);assert.equal(b.sublevel,1);g.shots=[b,b];g.projectiles(.4)
 assert.equal(enemy.hp,0);assert.equal(g.book.sublevel('fire'),2);assert.equal(g.book.rank('fire'),1);assert.equal(g.p.castSublevel,1);assert.equal(g.p.equippedSublevel,2)
 assert.equal(events.filter(e=>e.type==='abilitySublevelChanged').length,1);assert.equal(events.filter(e=>e.type==='abilityRankChanged').length,0)
 defeat(g,enemy);assert.equal(g.book.progress('fire').earned,0)
 const restored=new Game(structuredClone(g.data),()=>{},{defeatMastery:true});assert.equal(restored.book.sublevel('fire'),2);assert.equal(restored.releaseRank('fire',2),false)
})
test('all eight actual gifts become useful candidates; support needs effective action and sword finish',()=>{
 for(const id of ['fire','ice','pull','heal','ward','bolt','gust','drain']){
   const {g}=arena();const m=target(g);g.p.hp=42;cast(g,id)
   if(id==='fire')g.projectiles(.4)
   if(id==='ward'){g.shoot(m,g.p,'enemy',10);g.projectiles(.6)}
   assert.equal(g.book.progress(id).earned,0,id+' cast itself earns nothing')
   defeat(g,m);assert.equal(g.book.progress(id).earned,1,id);assert.equal(g.data.kills,1)
   for(const other of g.order.filter(name=>name!==id))assert.equal(g.book.progress(other).earned,0,other)
 }
})
test('multi-target lethal nova credits each actual defeat once, guide/poison/expired spell never credit',()=>{
 const {g}=arena();const a=target(g,0,-4,10),b=target(g,2,-4,10);cast(g,'ice');assert.equal(a.hp,0);assert.equal(b.hp,0);assert.equal(g.book.progress('ice').earned,2)
 defeat(g,a);const guide=target(g);g.damage(guide,5000,'guia');assert.equal(g.book.progress('ice').earned,2)
 g.periodicPlayerDamage(2,{});assert.equal(g.book.progress('ice').earned,2)
 g.time+=13;defeat(g,target(g));assert.equal(g.book.progress('ice').earned,2)
})
test('major threshold still queues exactly one earned scene and bonus victims earn no mastery',()=>{
 const {g,events}=arena({ranks:{ice:1},mastery:{ice:{rank:1,sublevel:3,defeats:7,legacyCredit:0}}});const a=target(g,0,-4,20);cast(g,'ice')
 assert.equal(a.hp,0);assert.equal(g.book.rank('ice'),2);assert.equal(g.book.sublevel('ice'),1);assert.equal(events.filter(e=>e.type==='abilityRankChanged').length,1)
 const b=target(g,0,-5,20);assert.equal(g.releaseRank('ice',2),true);assert.equal(b.hp,0);assert.equal(g.book.progress('ice').earned,0);assert.equal(g.releaseRank('ice',2),false)
})

test('free Brasa cinematic projectile and splash are real damage but never grant defeat credit',()=>{
 const {g}=arena({ranks:{fire:1},mastery:{fire:{rank:1,sublevel:3,defeats:7,legacyCredit:0}}});const a=target(g,0,-4,20);cast(g,'fire');g.projectiles(.4)
 assert.equal(a.hp,0);assert.equal(g.book.rank('fire'),2);assert.equal(g.book.progress('fire').earned,0)
 const b=target(g,0,-4,20),c=target(g,2,-4,20);assert.equal(g.releaseRank('fire',2),true);assert.equal(g.shots.at(-1).rankBonus,true)
 g.projectiles(.4);assert.equal(b.hp,0);assert.equal(c.hp,0);assert.equal(g.book.progress('fire').earned,0)
})
test('real bridge adoption retains permanent mastery and clears transient candidate',()=>{
 const data={...fresh('Mastery bridge'),origin:'ice',seeds:{0:234890,1:234891},gifts:{ranks:{ice:1},mastery:{ice:{rank:1,sublevel:2,defeats:3,legacyCredit:0}}}}
 const g=new Game(data,()=>{},{defeatMastery:true});const prepared=prepareCampaignLink(g);assert.ok(prepared.next.defeatMastery)
 g.level.taken.push(...g.items.map(x=>x.id));g.items.forEach(x=>x.taken=true);g.level.dead.push(g.mission.bossId);g.mission.refresh();g.mode='play'
 const old=g.book;const cast=old.castTracked('ice',0,100,()=>true);old.recordPractice(cast.token,0)
 adoptCampaignLink(g,prepared.next);assert.equal(g.book,old);assert.equal(g.book.sublevel('ice'),2);assert.equal(g.book.progress('ice').defeats,3)
 assert.equal(g.book.recordDefeat({},1),null);assert.equal(g.book.progress('ice').defeats,3)
})
test('Brasa native emitter has nine monotonically increasing sphere sizes; no extra effects',()=>{
 const emitter=spellHandEffects(),profile=spellPresentation('fire',1,'hold'),v=new T.Vector3()
 const sizes=[];for(let rank=1;rank<=3;rank++)for(let sublevel=1;sublevel<=3;sublevel++){const radii=[];const selected=spellPresentation('fire',rank,'hold');emitter.draw('fire',{state:{phase:selected.markers.prepared,gain:1,charging:true,profile:selected},palms:{l:v,r:v},anchor:v,t:1,point:(_position,r)=>radii.push(r),segment:()=>{},masteryScale:masteryVisualScale(rank,sublevel)});sizes.push(radii)}
 assert.equal(sizes.length,9);assert.ok(sizes.every(row=>row.length===sizes[0].length))
 assert.ok(sizes.slice(1).every((row,index)=>row[0]>sizes[index][0]));assert.ok(Math.abs(sizes[8][0]/sizes[0][0]-1.90)<1e-8);assert.equal(masteryVisualScale(0,1),1);assert.equal(masteryVisualScale(1,9),1)
})
