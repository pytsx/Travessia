import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {terrainHorizon,sectors} from '@travessia/engine/graphics'

const n=48
function fixture(){
 const geo=new T.PlaneGeometry(48,48,n,n).rotateX(-Math.PI/2),position=geo.attributes.position;
 for(let i=0;i<position.count;i++)if(Math.abs(position.getZ(i))<=2)position.setY(i,3)
 const mesh=new T.Mesh(geo,new T.MeshBasicMaterial()),cam=new T.PerspectiveCamera(60,1.6,.06,90);
 cam.position.set(0,2,12);cam.lookAt(0,0,0);cam.updateMatrixWorld(true)
 const target=new T.Vector3(0,0,-12),box=new T.Box3().setFromCenterAndSize(target,new T.Vector3(2,.2,2))
 const ray=new T.Raycaster(cam.position,target.clone().sub(cam.position).normalize(),0,cam.position.distanceTo(target)*.8)
 const horizon=terrainHorizon(mesh,n)
 const full=geo.index.array.slice()
 const outside=[]
 for(let i=0;i<full.length;i+=3)if([full[i],full[i+1],full[i+2]].every(id=>Math.abs(position.getZ(id))>3))outside.push(full[i],full[i+1],full[i+2])
 const fill=full.map((_,i)=>outside[i%outside.length])
 return {mesh,geo,position,cam,box,ray,horizon,full,outside,fill,dispose(){geo.dispose();mesh.material.dispose()}}
}
test('native ray is unblocked after replacing the grid index; old horizon must fail open',()=>{
 const f=fixture(),{geo,position,cam,box,ray,mesh,horizon,outside}=f
 try{
  assert.equal(horizon(cam)(box),true);assert.ok(ray.intersectObject(mesh,false).length>0)
  const version=position.version,identity=position
  geo.setIndex(outside)
  assert.equal(position.version,version);assert.equal(geo.attributes.position,identity)
  assert.equal(ray.intersectObject(mesh,false).length,0)
  assert.equal(horizon(cam),null,'retired grid must never reject a now visible object')
  assert.throws(()=>horizon.refreshHeights([0]),/Invalid horizon height edit/)
  assert.throws(()=>terrainHorizon(mesh,n),/square height field/)
 }finally{f.dispose()}
})
test('same BufferAttribute with replaced backing storage cannot retain old grid certificate',()=>{
 const f=fixture(),{geo,position,cam,box,ray,mesh,horizon,fill}=f
 try{
  assert.equal(horizon(cam)(box),true);assert.ok(ray.intersectObject(mesh,false).length>0)
  const index=geo.index,version=position.version,array=index.array
  index.array=fill
  assert.equal(geo.index,index);assert.notEqual(index.array,array);assert.equal(position.version,version)
  assert.equal(ray.intersectObject(mesh,false).length,0)
  assert.equal(horizon(cam),null)
 }finally{f.dispose()}
})
test('explicit invalidation retires a certificate before a noncanonical in-place topology edit',()=>{
 const f=fixture(),{geo,position,cam,box,ray,mesh,horizon,fill,full}=f
 try{
  assert.equal(horizon(cam)(box),true)
  const index=geo.index,array=index.array
  horizon.invalidateTopology();horizon.invalidateTopology()
  array.set(fill);index.needsUpdate=true
  assert.equal(geo.index,index);assert.equal(index.array,array)
  assert.equal(ray.intersectObject(mesh,false).length,0)
  assert.equal(horizon(cam),null)
  array.set(full);index.needsUpdate=true;position.needsUpdate=true
  assert.throws(()=>horizon.refreshHeights([0]),/Invalid horizon height edit/)
  assert.equal(horizon(cam),null,'refreshing heights must not accidentally re-certify an invalidated topology')
  assert.equal(terrainHorizon(mesh,n)(cam)(box),true,'an explicit new valid registration is allowed')
 }finally{f.dispose()}
})
test('canonical sector compaction, mirrors and height-only revisions keep the original horizon',()=>{
 const f=fixture(),{geo,position,cam,box,horizon,mesh}=f
 try{
  const index=geo.index,array=index.array,before=index.version,cull=sectors(mesh,n,n,2,2)
  cull.enableGridPositionEdits()
  cull(cam,null,horizon(cam))
  assert.equal(geo.index,index);assert.equal(index.array,array);assert.ok(index.version>before)
  assert.equal(horizon(cam)(box),true)
  const compact=geo.index.array.slice(0,geo.drawRange.count),restore=cull.reflected({intersectsBox:()=>true})
  assert.equal(geo.drawRange.count,geo.index.count);restore()
  assert.deepEqual(geo.index.array.slice(0,geo.drawRange.count),compact)
  position.setY(0,position.getY(0)+.01);position.needsUpdate=true
  assert.equal(horizon(cam),null)
  cull.refreshPositions([0]);horizon.refreshHeights([0]);assert.equal(horizon(cam)(box),true)
 }finally{f.dispose()}
})
