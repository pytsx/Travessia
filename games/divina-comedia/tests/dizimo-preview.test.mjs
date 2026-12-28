import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {dizimoPreviewData,prepareDizimoPreview,dizimoPreviewCases} from '../src/dizimo-preview.js'
import {selectedDizimo} from '../src/dizimo-pilot.js'
for(const id of Object.keys(dizimoPreviewCases))test('actual authored dry Dízimo roster and ordinary paid Brasa '+id,async()=>{
 const data=dizimoPreviewData(id)
 const normal=new Game({...fresh('Controle',true),chapter:1,seeds:{1:dizimoPreviewCases[id].seed}})
 const events=[],g=new Game(data,(type,data)=>events.push({type,data}),{dizimoPreview:true})
 try{
  assert(!normal.dizimoBodyEnabled&&normal.friends.length>0)
  assert.throws(()=>prepareDizimoPreview(normal),/Prévia/)
  const original=normal.mobs.filter(a=>selectedDizimo(normal,a))
  const guards=prepareDizimoPreview(g)
  assert.deepEqual(guards.map(a=>[a.id,a.x,a.z,a.hp,a.speed,a.damage]),original.map(a=>[a.id,a.x,a.z,a.hp,a.speed,a.damage]))
  assert.deepEqual(guards.map(a=>a.id),[0,2]);assert.equal(g.friends.length,0)
  const guard=guards[0]
  assert.equal(g.field.depth(guard.x,guard.z),0);assert.equal(g.field.depth(g.p.x,g.p.z),0)
  assert(g.canSee(g.p,guard));assert.equal(g.p.equipped,'fire');assert.equal(g.book.rank('fire'),1)
  await g.prepareMotion()
  for(let i=0;i<(id==='head'?21:20);i++)g.tick(1/60,{})
  const before=g.p.mana,base=g.book.current('fire')
  g.action('primary')
  assert.equal(before-g.p.mana,base.cost);assert.equal(g.shots.length,1)
  for(let i=0;i<90&&guard.hp===90;i++)g.tick(1/60,{})
  assert.equal(guard.hp,90-base.damage,'initial authored aim reaches actual first guard')
  assert.equal(guards[1].hp,90);g.save();assert(!events.some(e=>e.type==='save'))
 }finally{g.disposeMotion();normal.disposeMotion()}
})
