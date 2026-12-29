import assert from 'node:assert/strict'
import test from 'node:test'
import { play } from '../src/play.js'
import { logs } from '../src/materials.js'

test('finite resources, real contacts, distinct resistance, reversible cargo and construction',async()=>{
  const g=await play()
  await g.settle()
  const {data,pages}=g.world
  assert.deepEqual(data.bag,{})
  assert.throws(()=>g.craft('axe'))
  assert.throws(()=>g.gather('0:0:3'))
  for(const i of [0,1,2,5])g.gather('0:0:'+i)
  assert.throws(()=>g.gather('0:0:0'))
  for(const t of ['axe','pick','hoe'])g.craft(t)
  assert.throws(()=>g.gather('0:0:3','pick'))
  g.gather('0:0:3','axe')
  assert.equal(data.bag.wood,logs)
  assert.throws(()=>g.dig(1.5,4.5,'hoe'))
  const rock=g.dig(1.5,4.5,'pick')
  assert.equal(rock.material,'fractured-scree')
  assert.equal(rock.massKg,.75**3*2200)
  g.place(1.5,4.5,rock.ticket)
  assert.throws(()=>g.place(1.5,4.5,rock.ticket))
  assert.equal(pages.snapshot().deltas.length,0)
  const soil=g.dig(3,5.25,'hoe')
  assert.equal(soil.material,'dry-loam')
  g.craft('board')
  g.build('fence',3,.75)
  assert.equal(data.bag.board,1)
  const save=g.world.snapshot()
  const copy=await play(save)
  await copy.settle()
  assert.equal(copy.world.entities().some(q=>q.id==='0:0:3'),false)
  assert.equal(copy.world.pages.carried()[0].massKg,soil.massKg)
  assert.equal(copy.world.physics.clearSegment({x:3,y:4,z:2},{x:3,y:4,z:0}),false)
  save.bag.wood++
  await assert.rejects(()=>play(save))
  g.world.dispose()
  copy.world.dispose()
})
