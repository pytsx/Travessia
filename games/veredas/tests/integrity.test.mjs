import {test} from 'node:test'
import assert from 'node:assert/strict'
import {farm,advanceBed,bedAt} from '../src/farming.js'
import {createVoxelPages} from '@travessia/engine/voxel-world'
import {landscape} from '../src/land.js'
test('seed, generator, material recipe and game contract are not interchangeable',async()=>{
 const original=landscape(4172), save=createVoxelPages(original).snapshot()
 for(const change of [{seed:42},{cellSize:.6},{generatorKey:'other'},{materials:[...original.materials].reverse()}])
   assert.throws(()=>createVoxelPages({...original,...change},save))
 const g=await farm()
 const saved=g.world.snapshot()
 g.world.dispose()
 await assert.rejects(()=>farm({...saved,recipe:'invalid'}))
 await assert.rejects(()=>farm({...saved,seed:4}))
})
test('tree, stock, tickets, visible page and native mesh roll back on failed refit or save',async()=>{
 const g=await farm(),w=g.world
 await g.settle()
 const {physics}=w, sync=physics.sync
 const fail=()=>{throw Error('injected')}
 try {
  for(const i of [0,1])g.gather('0:0:'+i)
  g.craft('axe')
  for(const phase of ['native','save']){
    function verify(fn){
      const before=w.snapshot(), y=w.surface(3,5.25).y, active=w.active.get('0,0')
      if(phase==='native')physics.sync=(...a)=>{sync(...a);fail()}
      assert.throws(()=>w.atomic(fn,phase==='save'?fail:null),/injected/)
      physics.sync=sync
      assert.deepEqual(w.snapshot(),before)
      assert.equal(w.active.get('0,0'),active)
      assert.equal(w.surface(3,5.25).y,y)
      assert.equal(physics.terrainCount,9)
    }
    verify(()=>g.gather('0:0:3','axe'))
    verify(()=>w.edit({center:w.top(3,5.25).center,mode:'dig',revision:0,workBudget:1e6}))
  }
  g.gather('0:0:3','axe')
  assert.throws(()=>w.atomic(()=>g.craft('board'),fail))
  assert.equal(w.data.bag.board,undefined)
 }finally{w.dispose()}
})
test('wet fallow, growing and ripe beds replay every moisture interval through a save',()=>{
 for(const phase of ['idle','growing','ripe']){
   const a={...bedAt(18,1,3.5,1,'dry-loam',0),planted:phase!=='idle',moisture:1,growth:phase==='ripe'?1:0}
   const b=JSON.parse(JSON.stringify(a))
   for(let i=1;i<=80;i++)advanceBed(18,a,i*60)
   advanceBed(18,b,80*60)
   assert.deepEqual(a,b)
   assert.notEqual(b.moisture,1)
   assert.equal(b.last,4800)
 }
})
