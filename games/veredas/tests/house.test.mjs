import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'

test('campaign building transaction, physical door and wall, eviction and reload',async()=>{
 const g=await farm(),w=g.world
 let back
 try{
  await g.settle()
  const command={kind:'room',from:{x:.75,z:2.25}}
  assert.ok(g.previewPlan(command).reason)
  for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
  g.craft('axe')
  g.gather('0:0:3','axe')
  for(let i=0;i<4;i++)g.craft('board')
  assert.ok(g.previewPlan({...command,from:{x:3.1,z:3.2}}).reason)
  const shown=g.previewPlan(command)
  assert.equal(shown.reason,null,shown.reason)
  const old=w.snapshot(),native=w.physics.sync
  w.physics.sync=()=>{throw Error('refit')}
  assert.throws(()=>g.construct(shown),/refit/)
  w.physics.sync=native
  assert.deepEqual(w.snapshot(),old)
  assert.throws(()=>w.atomic(()=>g.construct(shown),()=>{throw Error('quota')}),/quota/)
  assert.equal(g.pieces().length,0)
  assert.deepEqual(w.snapshot(),old)
  g.construct(shown)
  assert.equal(w.data.bag.board,2)
  assert.throws(()=>g.construct(shown))
  function verify(world){
   const {physics}=world
   const y=world.data.plan.parts[0].deck+1
   const inside={x:.75,y,z:2.25}
   assert.equal(physics.clearSegment(inside,{x:2,y,z:2.25}),false)
   assert.equal(physics.clearSegment(inside,{x:.75,y,z:3.6}),true)
  }
  verify(w)
  g.construct(g.previewPlan({kind:'undo'}))
  assert.equal(w.data.bag.board,8)
  g.construct(g.previewPlan({kind:'redo'}))
  verify(w)
  assert.throws(()=>g.clear({x:1,z:2.25},.1))
  await w.settle({x:32,z:3})
  g.syncBuildings()
  assert.equal(w.obstacles.filter(c=>c.id.startsWith('plan/')).length,0)
  await g.settle()
  verify(w)
  back=await farm(w.snapshot())
  await back.settle()
  verify(back.world)
  assert.deepEqual(back.world.data.plan,w.data.plan)
  // Walk around the outside, through the open doorway, onto the native
  // slab, then into the side wall. No test pose override or teleport.
  const live=back.world
  function walk(dx,dz,n){for(let i=0;i<n;i++)live.step(dx,dz)}
  walk(0,.05,21)
  walk(-.05,0,45)
  walk(0,-.05,36)
  walk(0,0,6)
  const deck=live.data.plan.parts[0].deck
  assert.ok(live.player.z<2.65&&live.player.grounded&&Math.abs(live.player.y-deck)<.01)
  walk(.05,0,37)
  assert.ok(live.player.x>1&&live.player.x+live.player.r<=1.46&&live.player.grounded)
  const fallback=await farm(w.snapshot(),{mesher:'tetra'})
  try{
   await fallback.settle()
   verify(fallback.world)
   assert.deepEqual(fallback.world.data.plan,w.data.plan)
   assert.deepEqual(fallback.world.data.bag,w.data.bag)
  }finally{fallback.world.dispose()}
  const floating=w.snapshot()
  floating.plan.parts[0].deck++
  floating.plan.parts[0].base++
  const invalid=await farm(floating)
  try{await assert.rejects(invalid.settle(),/apoio/)}finally{invalid.world.dispose()}
  const tamper=w.snapshot()
  tamper.bag.board++
  await assert.rejects(farm(tamper))
 }finally{w.dispose();back?.world.dispose()}
})
