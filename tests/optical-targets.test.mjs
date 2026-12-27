import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createOpticalTargetResolver,registerOpticalObject,registeredOpticalObjects} from '../engine/src/optical-targets.js'

function setup(){
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(70,1,.05,100)
  cam.updateMatrixWorld()
  function target(id,x,z,relation='hostile'){
    const root=new T.Group(),mesh=new T.Mesh(new T.SphereGeometry(.55,16,12),new T.MeshBasicMaterial())
    root.add(mesh);root.position.set(x,0,z);scene.add(root);root.updateMatrixWorld(true)
    return {id,root,center:[x,0,z],radius:.65,relation,alive:true,mesh}
  }
  return {scene,cam,target,resolver:createOpticalTargetResolver()}
}
test('actual gaze selects the nearest visible hostile surface, tracks moving target, never mutates camera or actor',()=>{
  const {cam,target,resolver}=setup(),near=target('near',0,-3),far=target('far',0,-8),other=target('unregistered',0,-1,'ambient')
  const cameraBefore=cam.matrixWorld.toArray(),actorBefore=near.root.matrixWorld.toArray()
  const result=resolver.sample(cam,[far,near,other],0)
  assert.equal(result.id,'near');assert.ok(Math.abs(result.distance-2.45)<.02)
  assert.deepEqual(cam.matrixWorld.toArray(),cameraBefore);assert.deepEqual(near.root.matrixWorld.toArray(),actorBefore)
  near.root.position.z=-4;near.center[2]=-4;near.root.updateMatrixWorld(true)
  assert.ok(Math.abs(resolver.sample(cam,[near,far],.03).distance-3.45)<.02)
  cam.lookAt(3,0,-4);cam.updateMatrixWorld()
  assert.equal(resolver.sample(cam,[near,far],.04),null)
})
test('death, detach, hidden or actual occlusion drops a target immediately without aim lock',()=>{
  const {cam,target,resolver}=setup(),a=target('a',0,-3),b=target('b',0,-6)
  assert.equal(resolver.sample(cam,[a,b],0).id,'a')
  a.alive=false
  assert.equal(resolver.sample(cam,[a,b],.01).id,'b')
  b.root.visible=false
  assert.equal(resolver.sample(cam,[a,b],.02),null)
  b.root.visible=true;resolver.reset()
  assert.equal(resolver.sample(cam,[b],.03,{clearSegment:()=>false}),null)
  assert.equal(resolver.sample(cam,[b],.13,{clearSegment:()=>true}).id,'b')
  assert.equal(resolver.sample(cam,[b],.14,{clearSegment:()=>false}),null)
  resolver.reset();b.root.removeFromParent()
  assert.equal(resolver.sample(cam,[b],.23),null)
})
test('nearest bounding sphere is not enough: actual reticle must hit native geometry',()=>{
  const {cam,target,resolver}=setup(),a=target('a',0,-3)
  a.mesh.position.x=1.1;a.root.updateMatrixWorld(true)
  assert.equal(resolver.sample(cam,[a],0),null)
  a.mesh.position.x=0;a.mesh.visible=false;a.root.updateMatrixWorld(true);resolver.reset()
  assert.equal(resolver.sample(cam,[a],.1),null)
  a.mesh.visible=true;a.mesh.material.transparent=true;a.mesh.material.opacity=.2;resolver.reset()
  assert.equal(resolver.sample(cam,[a],.2),null)
})

test('explicit neutral and object roots are eligible; prompt cannot force distant off-gaze focus',()=>{
  const {cam,target,resolver}=setup(),neutral=target('guide',0,-2,'neutral')
  assert.equal(resolver.sample(cam,[neutral],0).relation,'neutral')
  neutral.root.position.x=1.4;neutral.center[0]=1.4;neutral.root.updateMatrixWorld(true);neutral.prompt=true
  assert.equal(resolver.sample(cam,[neutral],.1),null)
  neutral.root.position.x=.59;neutral.center[0]=.59;neutral.root.updateMatrixWorld(true);resolver.reset()
  const subtle=resolver.sample(cam,[neutral],.2)
  assert.equal(subtle.id,'guide');assert.ok(subtle.uv[0]>.5&&subtle.uv[0]<=.56)
})
test('batched static object retains exact native mesh geometry and no extra scene render object',()=>{
  const {scene,cam,resolver}=setup(),env=new T.Group(),root=new T.Group()
  scene.add(env);env.add(root);root.position.z=-4
  const geometry=new T.BoxGeometry(.6,1,.8),mat=new T.MeshBasicMaterial(),mesh=new T.Mesh(geometry,mat)
  root.add(mesh);scene.updateMatrixWorld(true)
  const identity={}
  assert.equal(registerOpticalObject(scene,root,{id:'torch',object:identity,batched:true}),true)
  // Equivalent to native batching: original mesh is removed from its source
  // group, and an instance holds the same geometry/material in env.
  const batch=new T.InstancedMesh(geometry,mat,1)
  batch.setMatrixAt(0,mesh.matrixWorld);env.add(batch);mesh.removeFromParent();scene.updateMatrixWorld(true)
  const list=registeredOpticalObjects(scene)
  assert.equal(list.length,1);assert.equal(list[0].parts[0].query.geometry,geometry)
  assert.equal(list[0].parts[0].query.parent,null);assert.equal(root.children.length,0)
  let owner
  const hit=resolver.sample(cam,list,0,{clearSegment:(a,b,target)=>{owner=target.object;return true}})
  assert.equal(owner,identity);assert.equal(hit.relation,'object');assert.ok(Math.abs(hit.distance-3.6)<.02)
  env.removeFromParent();assert.equal(registeredOpticalObjects(scene).length,0)
  assert.equal(resolver.sample(cam,registeredOpticalObjects(scene),.1),null)
})
