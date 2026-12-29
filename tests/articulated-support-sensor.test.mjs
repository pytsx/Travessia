import {test} from 'node:test'
import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import {Quaternion,Vector3} from 'three'
import {onFace,capacity} from '../engine/src/articulation/support-sensor.js'
await R.init()
const v=(x,y,z)=>new Vector3(x,y,z)
test('a tread, a lower tread and the riser have distinct finite faces',()=>{
  const w=new R.World(v(0,-9.81,0))
  try{
    const top=w.createCollider(R.ColliderDesc.cuboid(.4,.1,.2).setTranslation(0,.1,.2))
    const low=w.createCollider(R.ColliderDesc.cuboid(.4,.05,.2).setTranslation(0,.05,-.2))
    const n=v(0,1,0),p=v(0,.2,.001),outside=v(0,.201,-.001)
    assert.ok(onFace(top,p,n,v(0,.202,.001)))
    assert.ok(!onFace(top,p,n,outside))
    assert.ok(!onFace(low,p,n,outside))
    assert.ok(onFace(low,v(0,.1,-.001),n,outside))
    assert.ok(onFace(top,v(0,.1,0),v(0,0,-1),v(0,.12,-.001)))
  }finally{w.free()}
})
test('tilted pressure hull reports residual instead of snapping the resultant',()=>{
  const q=new Quaternion().setFromAxisAngle(v(0,0,1),.34)
  const p=(x,z)=>v(x,0,z).applyQuaternion(q)
  const n=v(0,1,0).applyQuaternion(q)
  const hull=[p(-.05,-.1),p(.05,-.1),p(.05,.1),p(-.05,.1)]
  assert.equal(capacity(hull,p(0,0),n).residual,0)
  const center=p(.08,0)
  assert.ok(Math.abs(capacity(hull,center,n).residual-.03)<1e-8)
  assert.ok(center.equals(p(.08,0)))
  assert.equal(capacity([],center,n).residual,null)
  assert.ok(Math.abs(capacity([p(0,0)],center,n).residual-.08)<1e-8)
})
