import { test } from 'node:test'
import assert from 'node:assert/strict'
import { characterWorld } from '../engine/src/character-controller.js'

test('KCC contact port shares native heightfield, signed volume and moving solid, no hidden step', () => {
  const host = characterWorld({resolution:16,step:.5,height:(x,z)=>x*.2-z*.1})
  const q = host.surfaces, p = { x: .3, y: .2, z: .2 }
  assert.equal(q.sample(p,1),null)
  host.sync([])
  const a = q.sample(p,1)
  assert.ok(Math.abs(a.gap-.16)<1e-5)
  assert.ok(a.normal.x<0 && a.normal.z>0)
  assert.ok(q.clearance(a.handle,p,.2)<0)
  assert.ok(q.clearance(a.handle,p,.1)>0)
  for(const r of [.2,.1]){
    const local=q.clearance(a.handle,p,r,.5,a.normal)
    assert.ok(Math.abs(local-q.clearance(a.handle,p,r))<.0001)
  }
  const box = { id: 'deck', x:0,z:0,halfX:.6,halfZ:.6,bottom:.1,top:.3 }
  host.sync([box])
  const b = q.sample(p,1)
  assert.ok(Math.abs(b.gap+.1)<1e-5)
  host.sync([{...box,x:.15}])
  assert.ok(Math.abs(q.frame(b.handle).position.x-.15)<1e-6)
  host.sync([])
  assert.equal(q.frame(b.handle),null)
  assert.throws(()=>q.sample(p,Infinity))
  host.dispose()
  assert.equal(q.sample(p,1),null)
})

test('optional native footprint witness never turns edge/dirty/disposed support into ground',()=>{
 const host=characterWorld({resolution:16,step:.5,height:()=>0}),q=host.surfaces
 const inside={x:3.5,y:0,z:.7},outside={x:4.001,y:0,z:.7}
 assert.equal(q.sampleFootprint(inside,1),null)
 host.sync([])
 assert.deepEqual(q.sampleFootprint(inside,1),q.sample(inside,1),'normal centre hit unchanged')
 assert.equal(q.sample(outside,1),null)
 assert.ok(q.sample({...outside,x:3.999},1),'inside half of footprint really supported')
 assert.equal(q.sampleFootprint(outside,1),null,'missing outside half cannot be synthesized')
 host.dispose();assert.equal(q.sampleFootprint(inside,1),null)
})
