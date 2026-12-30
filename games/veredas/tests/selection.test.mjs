import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {Mesh,MeshBasicMaterial,DoubleSide,Raycaster,Vector3} from 'three'
import {voxelGeometry,raycastVoxel} from '@travessia/engine/voxel-world'

test('native hit addresses its lot and rejects stale, occupied or too distant selection',async()=>{
 const g=await farm()
 const w=g.world
 try{
  await g.settle()
  for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
  g.craft('hoe')
  g.craft('pick')
  const hit=(x,z)=>raycastVoxel(new Raycaster(new Vector3(x,8,z),new Vector3(0,-1,0)),
    [...w.active.values()].filter(t=>!t.lod).map(t=>new Mesh(voxelGeometry(t.mesh),new MeshBasicMaterial({side:DoubleSide}))))
  const choose=(x,z,tool='hoe',ticket,brush='cell')=>g.preview(hit(x,z),tool,ticket,brush,0)
  assert.equal(choose(3,3).allowed,false)
  assert.equal(choose(7,3).reason,'reach')
  const a=choose(3,5.25)
  assert.deepEqual(a.cells[0].center,[4,4,7])
  const [lot]=g.sculpt(a,a)
  assert.equal(lot.home,a.cells[0].home)
  assert.throws(()=>g.sculpt(a,choose(3,5.25)))
  const b=choose(3,5.25,'place',lot.ticket)
  assert.equal(b.allowed,true,JSON.stringify(b))
  assert.deepEqual(b.cells[0].center,a.cells[0].center)
  g.sculpt(b,b)
  assert.deepEqual(w.pages.snapshot().deltas,[])
  const ramp=choose(3,5.25,'pick',null,'ramp')
  assert.equal(ramp.allowed,true,ramp.reason)
  assert.equal(ramp.cells.length,6)
  const prior=w.snapshot()
  assert.throws(()=>w.atomic(()=>g.sculpt(ramp,ramp),()=>{throw Error('quota')}),/quota/)
  assert.deepEqual(w.snapshot(),prior)
  const before=w.timings.length
  const lots=g.sculpt(ramp,ramp)
  assert.equal(lots.length,6)
  assert.ok(w.timings.length-before<=4,'one remesh per region')
  assert.deepEqual([2.25,3,3.75].map(x=>w.top(x,5.25).center[1]),[3,2,1])
  const reload=await farm(w.snapshot())
  await reload.settle()
  assert.deepEqual(reload.world.pages.carried(),w.pages.carried())
  assert.equal(reload.world.surface(3,5.25).y,w.surface(3,5.25).y)
  reload.world.dispose()
 } finally{w.dispose()}
})
