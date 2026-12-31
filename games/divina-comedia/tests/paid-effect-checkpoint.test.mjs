import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh,key,remember,save} from '../src/memoria.js'
import {campaignLinkFor} from '../src/campaign-bridge-layout.js'
import {readCampaignLink} from '../src/campaign-bridge-state.js'

// Real checkpointStorage via the existing legacy profile port, with one
// controllable quota failure. No mocked cast bookkeeping or mastery.
function storage(t){
 const rows=new Map(),old=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
 let fail=null
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:k=>rows.get(k)??null,
  setItem(k,v){if(k===fail){fail=null;throw Error('fixture quota')}rows.set(k,String(v))},
  removeItem:k=>rows.delete(k),
 }})
 t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage})
 return {rows,failNext:k=>{fail=k}}
}
function setup(t,data,opts){
 const s=storage(t),receipts=[],events=[]
 const g=new Game(data,(type,payload)=>{
  events.push(type)
  if(type==='save')receipts.push({data:structuredClone(payload),ok:save(payload)})
 },opts)
 g.mode='play'
 t.after(()=>{g.disposeMotion();g.disposeForestVisit()})
 const read=()=>remember(key(g.data.name,false))
 return {g,s,receipts,events,read}
}
function near(g,o){Object.assign(g.p,{x:o.x+.7,z:o.z,y:0})}
function ritual(g){
 const first=g.trial.point;near(g,first);g.action('use');assert.equal(first.taken,true)
 const second=g.trial.point;near(g,second);assert.ok(g.equip('fire'));g.time+=5;g.p.wait=0
 return second
}
function bridge(g){
 const link=campaignLinkFor(g.i),checkpoint={id:link.id,version:1,seeds:[g.data.seeds[g.i],g.data.seeds[link.to]],checkpoint:'entry',defeated:[]}
 g.data.connection=checkpoint
 // A narrow adapter for the actual production bridge checkpoint interface.
 // Browser proof exercises the real adapter; the unit witness captures the
 // live player resources at the owner's requested durable commit.
 g.connection={active:true,onDefeat(m){if(!checkpoint.defeated.includes(m.id))checkpoint.defeated.push(m.id)},recordCheckpoint(){
  const p=g.p
  checkpoint.player={hp:p.hp,mana:p.mana,energy:p.energy,yaw:p.yaw,pitch:p.pitch,equipped:p.equipped,cooldowns:[...g.book.cooldowns].map(([id,at])=>[id,Math.max(0,at-g.time)]).filter(([,left])=>left>0)}
 }}
}
const seed={0:234890,5:234895,6:234896}
function arena(g){g.time=12;g.obstacles=[];g.p.x=0;g.p.z=0;g.p.hurt=0;g.p.dash=0;g.p.mana=100;g.p.wait=0;g.mobs=[]}
function victim(g,id,x=0){const m=g.enemy('loba',x,-2,id);m.hp=1;g.mobs.push(m);return m}

test('real Selva paid ritual persists collection and cast together, rejects poor mana and recarga without a duplicate',t=>{
 const {g,receipts,read}=setup(t,{...fresh('Ritual checkpoint'),seeds:{0:234890}})
 const target=ritual(g)
 assert.equal(receipts.length,1);assert.deepEqual(read().levels[0].taken,[0])
 g.p.mana=0;g.action('primary')
 assert.equal(receipts.length,1);assert.equal(target.taken,false);assert.equal(g.data.spells,0)
 g.p.mana=100;g.action('primary')
 assert.equal(target.taken,true);assert.deepEqual(g.level.taken,[0,1]);assert.equal(g.p.mana,88);assert.equal(g.data.spells,1)
 assert.equal(receipts.length,2);assert.equal(receipts.at(-1).ok,true);assert.deepEqual(read().levels[0].taken,[0,1]);assert.equal(read().spells,1)
 assert.ok(Math.abs(g.book.remaining('fire',g.time)-.4)<1e-8)
 g.action('primary');assert.equal(receipts.length,2);assert.equal(g.data.spells,1);assert.deepEqual(g.level.taken,[0,1])
})

for(const defeatMastery of [true,false])test('fully mastered Geada paid defeat preserves exact cooldown, mana and kill in one bridge checkpoint, mastery='+defeatMastery,t=>{
 const {g,receipts,read}=setup(t,{...fresh('Geada mestre '+defeatMastery),chapter:5,seeds:seed,gifts:{ranks:{ice:3},mastery:{ice:{rank:3,sublevel:3,defeats:0,legacyCredit:0}}}},{defeatMastery})
 arena(g);bridge(g);assert.ok(g.equip('ice'))
 const m=victim(g,8051);g.save();assert.equal(receipts.length,1)
 g.p.mana=0;g.action('primary');assert.equal(receipts.length,1);assert.equal(m.hp,1);assert.equal(g.data.spells,0)
 g.p.mana=100;g.action('primary')
 assert.equal(m.hp,0);assert.equal(g.data.kills,1);assert.equal(g.data.spells,1);assert.equal(g.p.mana,77);assert.equal(g.book.remaining('ice',g.time),3)
 assert.equal(receipts.length,2);assert.equal(receipts.at(-1).ok,true)
 const persisted=read(),checkpoint=readCampaignLink(persisted)
 assert.equal(persisted.spells,1);assert.equal(persisted.kills,1);assert.deepEqual(checkpoint.defeated,[8051]);assert.equal(checkpoint.player.mana,77);assert.deepEqual(checkpoint.player.cooldowns,[['ice',3]])
 g.action('primary');assert.equal(g.data.kills,1);assert.equal(g.data.spells,1);assert.equal(receipts.length,2)
})

test('one lethal area cast commits both actor defeats and all mastery credits, without extra writes or token replay',t=>{
 const {g,receipts,read,events}=setup(t,{...fresh('Geada múltipla'),chapter:5,seeds:seed,gifts:{ranks:{ice:1}}})
 arena(g);bridge(g);assert.ok(g.equip('ice'))
 const a=victim(g,8051),b=victim(g,8052,1);g.action('primary')
 assert.equal(a.hp,0);assert.equal(b.hp,0);assert.equal(g.data.spells,1);assert.equal(g.data.kills,2);assert.equal(g.book.progress('ice').earned,2)
 assert.equal(receipts.length,1);assert.equal(events.filter(e=>e==='save').length,1)
 const persisted=read();assert.equal(persisted.spells,1);assert.equal(persisted.kills,2);assert.equal(persisted.gifts.mastery.ice.defeats,2);assert.deepEqual(persisted.connection.defeated,[8051,8052])
 g.damage(a,100,'magia');assert.equal(g.data.kills,2);assert.equal(g.book.progress('ice').earned,2);assert.equal(receipts.length,1)
})

test('existing storage rollback and retry preserves live accepted effect without repeating gesture or collection',t=>{
 const {g,s,receipts,read}=setup(t,{...fresh('Ritual quota'),seeds:{0:234890}})
 const target=ritual(g),old=read(),oldBytes=[...s.rows]
 s.failNext(key(g.data.name,false));g.action('primary')
 assert.equal(target.taken,true);assert.equal(g.p.mana,88);assert.equal(g.data.spells,1)
 assert.equal(receipts.length,2);assert.equal(receipts.at(-1).ok,false);assert.deepEqual(read(),old);assert.deepEqual([...s.rows],oldBytes)
 // A later ordinary save retains the same accepted outcome. There is no
 // compensating recast, extra reward, or durable partial record to replay.
 g.save()
 assert.equal(receipts.length,3);assert.equal(receipts.at(-1).ok,true);assert.deepEqual(read().levels[0].taken,[0,1]);assert.equal(read().spells,1)
 assert.equal(g.p.mana,88);assert.equal(g.data.spells,1)
})

test('nested resolution coalesces save requests; abrupt failure never leaves a stuck or partially published scope',t=>{
 const {g,receipts,read}=setup(t,{...fresh('Fronteira save'),seeds:{0:234890}})
 g.withDefeatResolution(()=>{
  g.save()
  g.withDefeatResolution(()=>{g.save()})
  assert.equal(receipts.length,0)
  g.data.spells=1
 })
 assert.equal(receipts.length,1);assert.equal(read().spells,1)
 assert.throws(()=>g.withDefeatResolution(()=>{g.save();throw Error('interrupted')}),/interrupted/)
 assert.equal(receipts.length,1)
 g.save();assert.equal(receipts.length,2);assert.equal(read().spells,1)
})

test('real lethal enemy projectile still saves death exactly once and ordinary retry keeps canonical reset',t=>{
 const {g,receipts,read,events}=setup(t,{...fresh('Morte com projétil'),chapter:5,seeds:seed})
 arena(g);bridge(g);g.p.hp=1
 const attacker=victim(g,8051);attacker.hp=100
 g.shoot(attacker,g.p,'enemy',50)
 g.projectiles(.35)
 assert.equal(g.mode,'dead');assert.equal(g.p.hp,0);assert.equal(g.data.deaths,1)
 assert.equal(receipts.length,1);assert.equal(events.filter(e=>e==='dead').length,1)
 const persisted=read(),checkpoint=readCampaignLink(persisted);assert.equal(persisted.deaths,1);assert.equal(checkpoint.player.hp,0)
 g.load(g.i);assert.equal(g.p.hp,g.p.max);assert.equal(g.p.mana,100);assert.equal(g.data.deaths,1)
})
