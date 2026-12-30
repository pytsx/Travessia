import test from 'node:test'
import assert from 'node:assert/strict'
import { generate,openWorld } from '../src/world.js'
import { size } from '../src/land.js'

test('walk out with a dig on a seam, retire, return and reopen the same native ground',async()=>{
 const world=await openWorld()
 await world.settle()
 const height=()=>world.surface(0,3).y
 const before=height(), {center}=world.top(0,3)
 const q=world.entities().find(e=>e.kind==='tree' && e.id.startsWith('0:0:'))
 world.remove(q.id)
 world.edit({mode:'dig',center,revision:0,workBudget:1e5})
 const after=height()
 assert.ok(before-after>.15)
 for(let i=0;i<60;i++)world.step(0,0)
 assert.ok(world.player.grounded)
 assert.equal(world.physics.terrainCount,9)
 for(const x of [size+1,2*size+1,3*size+1]) await world.settle({x,z:3})
 assert.ok(!world.active.has('0,0'))
 assert.equal(world.surface(0,3),null)
 await world.settle()
 assert.equal(height(),after)
 const snap=world.snapshot()
 const fresh=await openWorld(JSON.parse(JSON.stringify(snap)))
 await fresh.settle()
 assert.equal(fresh.surface(0,3).y,after)
 assert.equal(fresh.pages.carried().length,1)
 assert.ok(!fresh.entities().some(e=>e.id===q.id))
 assert.throws(()=>fresh.remove(q.id))
 assert.ok(fresh.active.size===25 && fresh.pages.cached<=12)
 console.log({before,after,bytes:JSON.stringify(snap).length})
 fresh.dispose()
 world.dispose()
 await assert.rejects(()=>openWorld({...generate(),generator:2}))
})
