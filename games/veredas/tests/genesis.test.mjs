import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {landscape} from '../src/land.js'
import {selectWorldSlot} from '../src/world-slot.js'

const seed=4172,options={genesis:true}
test('v4 cannot be confused with existing v2 or v3 worlds or silently regenerate edited matter',async()=>{
 const readSlot=k=>k.includes(':4:')?null:'existing'
 const v4=selectWorldSlot({seed,readSlot,...options})
 assert.match(v4.slot,/:4:4172:genesis-v1$/);assert.equal(v4.raw,null)
 assert.equal(selectWorldSlot({seed,readSlot}).raw,'existing')
 assert.throws(()=>selectWorldSlot({seed,readSlot,...options,importMode:'v1'}))
 const state=generate(seed,options)
 await assert.rejects(farm({...state,genesis:{...state.genesis,age:500}}))
 await assert.rejects(farm({...state,version:3}))
 await assert.rejects(farm({...generate(seed),genesis:state.genesis}))
 const legacy=await farm(generate(seed,{climatologyKey:'regional-v1'}))
 try{await assert.rejects(farm({...state,matter:legacy.world.snapshot().matter}))}
 finally{legacy.world.dispose()}
})
test('opposite exploration orders and eviction reproduce negative/positive voxel inputs, entities and border fields',()=>{
 const a=landscape(seed,'regional-v1',true),b=landscape(seed,'regional-v1',true)
 const points=[[7,8],[8,8],[-9,-8],[-8,-8],[20,20],[123,-102],[702,440],[-60,80],[20,46],[41,13],[300,-206]]
 const sample=(w,[x,z])=>[w.entities(x,z),w.materialAt(x*6,z*6),w.heightAt(x*6,z*6),w.history.sampleAt(x*6,z*6)]
 const expected=points.map(q=>sample(a,q))
 for(let i=points.length-1;i>=0;i--)assert.deepEqual(sample(b,points[i]),expected[i])
 for(let i=0;i<points.length;i++)assert.deepEqual(sample(a,points[i]),expected[i])
 assert.equal(a.history.resident,6)
})
test('native gathering, tree felling, fence, cargo, eviction, weather debt and save/reopen',async()=>{
 const g=await farm(generate(seed,options))
 let copy
 try{
  await g.settle();g.update()
  const world=g.world
  for(const i of [0,1,2,5])g.gather('0:0:'+i)
  for(const t of ['axe','pick','hoe'])g.craft(t)
  g.gather('0:0:3','axe')
  const soil=g.dig(3,5.25,'hoe')
  g.craft('board');g.build('fence',3,.75)
  const before=world.snapshot()
  await world.settle({x:-90,z:58})
  g.stepEnvironment()
  assert.equal(g.cover.at('0,0'),undefined)
  world.data.tick=36000
  await g.settle()
  let slices=0
  copy=await farm(JSON.parse(JSON.stringify(world.snapshot())),{presentGenesis:async steps=>{
    for(const value of steps){assert.equal(value,undefined);slices++}
  }})
  assert(slices>0)
  await copy.settle()
  for(const game of [g,copy]){
   for(let t=36000;t<=36300;t+=30){
    game.world.data.tick=t;game.update()
    const r=game.cover.receipt;assert(r.visited<=2);assert.deepEqual(r.failures,[])
   }
   const s=game.world.snapshot()
   for(const key of ['removed','bag','matter','buildings'])assert.deepEqual(s[key],before[key])
   assert.equal(game.world.pages.carried()[0].massKg,soil.massKg)
   assert(!game.world.entities().some(q=>q.id==='0:0:3'))
   assert.equal(game.world.physics.clearSegment({x:3,y:4,z:2},{x:3,y:4,z:0}),false)
   assert.equal(game.cover.at('-1,1').tick,36000)
   assert.notEqual(game.cover.at('-1,1').growth,1)
  }
  assert.deepEqual(copy.cover.at('-1,1'),g.cover.at('-1,1'))
 }finally{g.world.dispose();copy?.world.dispose()}
})
