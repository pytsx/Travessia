import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {sectors} from '../engine/src/sectors.js'
const N=16
function make(columnMajor=false){
 const g=new T.PlaneGeometry(N,N,N,N).rotateX(-Math.PI/2),p=g.attributes.position
 for(let k=0;k<p.count;k++)p.setY(k,.15*Math.sin(p.getX(k))+.2*Math.cos(p.getZ(k)))
 const source=g.index.array.slice(),order=new source.constructor(source.length)
 if(columnMajor){for(let j=0;j<N;j++)for(let i=0;i<N;i++)order.set(source.subarray((j*N+i)*6,(j*N+i)*6+6),(i*N+j)*6);g.setIndex(new T.BufferAttribute(order,1))}
 const m=new T.Mesh(g,new T.MeshPhongMaterial());m.updateMatrixWorld();return {m,source}
}
function maskFixture(){const mask=new Uint8Array(N*N);for(let z=4;z<8;z++)for(let x=4;x<8;x++)mask[z*N+x]=1;mask[10*N+10]=1;return mask}
const lights={intersectsBox:b=>b.min.x<0}
function ids(mesh,source){const map=new Map();for(let i=0;i<source.length;i+=3)map.set(Array.from(source.subarray(i,i+3)).join(','),i/3)
 const out=new Set(),g=mesh.geometry,ar=g.index.array;for(let i=0;i<Math.min(g.drawRange.count,g.index.count);i+=3){const id=map.get(Array.from(ar.subarray(i,i+3)).join(','));assert.ok(Number.isInteger(id),'submitted a degenerate or foreign triangle');assert.ok(!out.has(id),'duplicate');out.add(id)}return out}
function eye(x,z){let c=new T.PerspectiveCamera(60,1.2,.05,65);c.position.set(x,4,z);c.lookAt(0,0,0);c.updateMatrixWorld(true);return c}
const groupReceipt=g=>g.groups.map(q=>[q.start,q.count,q.materialIndex])
for(const columnMajor of [false,true])test('immutable excluded row-major cells omit real triangles from all main and reflected selections; columnMajor='+columnMajor,()=>{
 const {m,source}=make(columnMajor),mask=maskFixture(),expected=mask.reduce((a,b)=>a+b,0),select=sectors(m,N,N,4,4,columnMajor,.06,lights,null,mask),g=m.geometry
 const initial=ids(m,source);assert.equal(initial.size,2*(N*N-expected));for(const id of initial)assert.equal(mask[id>>1],0)
 assert.equal(g.groups.reduce((s,v)=>s+v.count,0),g.drawRange.count)
 // Compiled mask is independent from caller memory after construction.
 const snap=mask.slice();mask.fill(0)
 try{for(const c of [eye(0,14),eye(14,0),eye(0,-14),eye(-14,0)]){
  let hiddenCalls=0;select(c,null,()=>{hiddenCalls++;return true});assert.equal(hiddenCalls,0)
  const main=ids(m,source),copy=g.index.array.slice(0,g.drawRange.count),groups=groupReceipt(g),frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse))
  const box=new T.Box3(),v=new T.Vector3(),p=g.attributes.position
  for(let i=0;i<source.length;i+=3){if(snap[i/6|0])continue;box.makeEmpty();for(let k=0;k<3;k++)box.expandByPoint(v.fromBufferAttribute(p,source[i+k]));if(frustum.intersectsBox(box))assert.ok(main.has(i/3),'visible triangle omitted')}
  for(const id of main)assert.equal(snap[id>>1],0)
  const restore=select.reflected({intersectsBox:()=>true}),mirror=ids(m,source)
  assert.deepEqual(mirror,initial);restore()
  assert.deepEqual(g.index.array.slice(0,g.drawRange.count),copy)
  assert.deepEqual(groupReceipt(g),groups)
 }
 assert.throws(()=>select.enableGridPositionEdits(),/replacement-aware/)
 }finally{g.dispose();m.material.forEach(v=>v.dispose())}
})
test('zero mask keeps old frustum, horizon and light selection unchanged; invalid masks fail before side effects',()=>{
 const {m:a}=make(),{m:b}=make(),sa=sectors(a,N,N,4,4,false,.06,lights),sb=sectors(b,N,N,4,4,false,.06,lights,null,new Uint8Array(N*N))
 try{for(const c of [eye(0,14),eye(14,0),eye(0,-14),eye(-14,0)]){
  let ca=0,cb=0;sa(c,null,q=>{ca++;return q.max.z<0});sb(c,null,q=>{cb++;return q.max.z<0})
  assert.ok(ca>0);assert.equal(ca,cb);assert.deepEqual(a.geometry.index.array,b.geometry.index.array)
  assert.equal(a.geometry.drawRange.count,b.geometry.drawRange.count);assert.deepEqual(groupReceipt(a.geometry),groupReceipt(b.geometry))
 }
 for(const mask of [new Uint8Array(1),new Uint8Array(N*N).fill(2),Array(N*N).fill(0)]){const {m}=make(),material=m.material;assert.throws(()=>sectors(m,N,N,4,4,false,.06,lights,null,mask),/Invalid sector cell mask/);assert.equal(m.material,material);m.geometry.dispose();material.dispose()}
 }finally{for(const m of [a,b]){m.geometry.dispose();m.material.forEach(v=>v.dispose())}}
})
