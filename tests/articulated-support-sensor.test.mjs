import {test} from 'node:test'
import assert from 'node:assert/strict'
import R from '@dimforge/rapier3d-compat'
import {Bone,BoxGeometry,Mesh,MeshBasicMaterial,Quaternion,SkinnedMesh,Uint16BufferAttribute,Float32BufferAttribute,Vector3} from 'three'
import {onFace,capacity,region} from '../engine/src/articulation/support-sensor.js'
await R.init()
test('rigid footwear contributes material vertices, hidden attachments and hand props do not',()=>{
  const foot=new Bone()
  foot.name='distal'
  const shell=new Mesh(new BoxGeometry(.1,.02,.2),new MeshBasicMaterial())
  shell.position.y=.01
  const skin=new SkinnedMesh(new BoxGeometry(.09,.03,.19),shell.material)
  const count=skin.geometry.attributes.position.count
  skin.geometry.setAttribute('skinIndex',new Uint16BufferAttribute(new Uint16Array(count*4),4))
  skin.geometry.setAttribute('skinWeight',new Float32BufferAttribute(Array.from({length:count*4},(_,i)=>i%4?0:1),4))
  skin.bind({bones:[foot]},skin.matrixWorld)
  skin.skeleton.boneInverses=[foot.matrixWorld.clone()]
  skin.position.y=.045
  const ghost=shell.clone()
  ghost.visible=false
  ghost.position.y=.009
  foot.add(shell,ghost,skin)
  foot.updateMatrixWorld(true)
  const sample=role=>region(skin,{skeleton:skin.skeleton},{role,bone:foot,s:{from:foot.name}})
  const sole=sample('sole'),normal=v(0,1,0),p=v(.02,-.001,0)
  const a=sole(p,normal,1)
  assert.equal(a.source,'mounted')
  assert.ok(Math.abs(a.gap-.001)<1e-7)
  shell.position.x=.01
  foot.updateMatrixWorld(true)
  assert.ok(Math.abs(sole(p,normal,2,a).tracked.x-.03)<1e-6)
  assert.equal(sample('palm')(p,normal,1).source,'skin')
  shell.visible=false
  assert.equal(sample('sole')(p,normal,1).source,'skin')
  const instances=new WeakSet([shell])
  const batch=()=>region(skin,{skeleton:skin.skeleton},{role:'sole',bone:foot,s:{from:foot.name}},instances)
  assert.equal(batch()(p,normal,1).source,'mounted')
  foot.visible=false
  assert.equal(batch()(p,normal,1).source,'skin')
  skin.geometry.dispose();shell.geometry.dispose();shell.material.dispose()
})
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
