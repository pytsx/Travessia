// Isolated capability checks, separate from the continuous walking replay.
import {bindAdventure} from './adventure-node.mjs'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
const d=bindAdventure(process.argv[2])
const {Game}=await import('../games/divina-comedia/src/jogo.js')
const {fresh}=await import('../games/divina-comedia/src/memoria.js')
const {castGift}=await import('../games/divina-comedia/src/dons.js')
const traces=[]
for(const [id,spec] of Object.entries(d.spec.abilities)){
 for(const heavy of [false,true]){
   const g=new Game({...fresh('Mara'),chapter:7})
   g.mode='play'
   assert.ok(g.book.rank(id));g.equip(id)
   const mana=g.p.mana
   castGift(g,id,heavy)
   const cost=Math.ceil(spec.ranks[0].cost*(heavy?1.6:1))
   assert.equal(g.p.mana,mana-cost,id)
   const paid=g.book.remaining(id,g.time)
   assert.ok(paid>0)
   castGift(g,id,heavy)
   assert.equal(g.data.spells,1,'recarga de '+id)
   g.save()
   const saved=JSON.parse(JSON.stringify(g.data))
   const resume=new Game(saved)
   assert.equal(resume.p.equipped,id)
   assert.equal(resume.p.mana,g.p.mana)
   assert.equal(resume.book.remaining(id,resume.time),paid)
   if(id==='ward'){
     assert.ok(g.p.wardUntil>0)
     assert.equal(g.p.wardUntil,resume.p.wardUntil)
   }
   traces.push({id,name:spec.name,heavy,cost,remaining:paid,mana:resume.p.mana,ward:resume.p.wardUntil,shots:g.shots.length})
 }
}
const g=new Game(fresh('Mara'));g.mode='play'
for(let i=0;i<120;i++)g.tick(1/60,{x:0,z:1})
g.save()
const v=g.data.visit
assert.ok(v.at)
const next=new Game(JSON.parse(JSON.stringify(g.data)))
assert.deepEqual([next.p.x,next.p.z],[g.p.x,g.p.z])
assert.notEqual(next.p.z,43)
g.hurt({kind:'environment',x:1,z:1,hp:10},500,true)
assert.equal(g.mode,'dead')
assert.equal(g.data.visit,undefined)
const returned=new Game(JSON.parse(JSON.stringify(g.data)))
assert.equal(returned.p.hp,returned.p.max)
assert.equal(returned.p.z,43)
writeFileSync(process.argv[3],JSON.stringify({traces,position:v.at,deaths:returned.data.deaths},null,2))
