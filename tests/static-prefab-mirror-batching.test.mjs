import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {placePrefabs,loadGLB} from '../engine/src/assets.js'
import {instance} from '../engine/src/meshes.js'
import {DepthPyramid,occluder} from '../engine/src/occlusion.js'

// One actually decoded glTF triangle with two ordinary nodes and one
// mirrored authored node. No external resource or synthetic renderer.
function embeddedMirror(){
 const payload=new Float32Array([-.5,-.5,0,.5,-.5,0,0,.5,0])
 const doc={asset:{version:'2.0'},buffers:[{byteLength:payload.byteLength}],
  bufferViews:[{buffer:0,byteOffset:0,byteLength:payload.byteLength,target:34962}],
  accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[-.5,-.5,0],max:[.5,.5,0]}],
  meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],materials:[{}],
  nodes:[{mesh:0,translation:[-1,0,0]},{mesh:0,translation:[0,0,0]},{mesh:0,translation:[1,0,0],scale:[-1,1,1]}],
  scenes:[{nodes:[0,1,2]}],scene:0}
 const raw=new TextEncoder().encode(JSON.stringify(doc)),pad=Math.ceil(raw.length/4)*4
 const b=new ArrayBuffer(28+pad+payload.byteLength),v=new DataView(b),u=new Uint8Array(b)
 for(const [off,n] of [[0,0x46546c67],[4,2],[8,b.byteLength],[12,pad],[16,0x4e4f534a],[20+pad,payload.byteLength],[24+pad,0x004e4942]])v.setUint32(off,n,true)
 u.fill(32,20,20+pad);u.set(raw,20);u.set(new Uint8Array(payload.buffer),28+pad)
 return b
}
function meshes(root){
 const rows=[];root.traverse(o=>{if(o.isMesh)rows.push(o)});return rows
}
function occurrences(root){
 const rows=[],m=new T.Matrix4()
 root.updateWorldMatrix(true,true)
 for(const o of meshes(root)){
  if(o.isInstancedMesh)for(let i=0;i<o.count;i++){
   o.getMatrixAt(i,m);rows.push({o,world:o.matrixWorld.clone().multiply(m),localDet:m.determinantAffine()})
  }
  else rows.push({o,world:o.matrixWorld.clone(),localDet:null})
 }
 return rows.sort((a,b)=>a.world.elements[12]-b.world.elements[12])
}
function matricesEqual(a,b){
 assert.equal(a.length,b.length)
 for(let i=0;i<a.length;i++)for(let k=0;k<16;k++)assert.ok(Math.abs(a[i].world.elements[k]-b[i].world.elements[k])<1e-6)
}
function nativeParity(rows){
 // WebGLRenderer r186 chooses frontFaceCW per Mesh matrixWorld before
 // issuing the draw. A negative instance cannot set its own GL winding.
 return rows.map(({o,world})=>Math.sign(world.determinantAffine())===Math.sign(o.matrixWorld.determinantAffine()))
}
test('native GLB placement keeps mirrored front-side asset transform separate from same-geometry normal cohort',async()=>{
 const model=await loadGLB(embeddedMirror()),source=meshes(model)
 const fixed={structures:[{asset:'part',x:0,y:0,z:-3},{asset:'part',x:4,y:0,z:-3}],vegetation:[]}
 const placed=await placePrefabs(fixed,{part:{kind:'prefab',collider:{shape:'box',halfX:1,halfZ:.5,height:1}}},{part:model})
 const reference=new T.Group()
 for(const item of fixed.structures){const clone=model.clone();clone.position.set(item.x,item.y,item.z);reference.add(clone)}
 const rows=occurrences(placed.root),expected=occurrences(reference)
 matricesEqual(rows,expected)
 assert.equal(placed.colliders.length,2)
 assert.deepEqual(nativeParity(rows),[true,true,true,true,true,true])
 const batch=meshes(placed.root).filter(o=>o.isInstancedMesh)
 assert.equal(batch.length,1);assert.equal(batch[0].count,4)
 assert.equal(rows.filter(r=>r.localDet===null&&r.world.determinantAffine()<0).length,2)
 for(const r of rows){assert.ok(r.o.geometry===source[0].geometry);assert.ok(r.o.material===source[0].material);assert.equal(r.o.material.side,T.FrontSide)}
})
test('a mirrored root retains local-positive batching and nested double mirror, while local-negative child keeps its own winding',()=>{
 const scene=new T.Scene(),root=new T.Group();root.scale.x=-1;root.position.z=-8;scene.add(root)
 const g=new T.PlaneGeometry(),m=new T.MeshStandardMaterial({side:T.FrontSide})
 const ordinary=new T.Mesh(g,m);ordinary.position.x=-2;root.add(ordinary)
 const mirrored=new T.Mesh(g,m);mirrored.position.x=.5;mirrored.scale.x=-1;root.add(mirrored)
 const nested=new T.Group();nested.scale.x=-1;nested.position.x=2;root.add(nested)
 const double=new T.Mesh(g,m);double.scale.x=-1;nested.add(double)
 for(const o of [ordinary,mirrored,double])o.castShadow=o.receiveShadow=true
 const before=occurrences(root);instance(root);const after=occurrences(root)
 matricesEqual(after,before);assert.deepEqual(nativeParity(after),[true,true,true])
 assert.ok(ordinary.parent===null&&double.parent===null&&mirrored.parent===root)
 const batch=meshes(root).find(o=>o.isInstancedMesh)
 assert.equal(batch.count,2);assert.equal(batch.castShadow,true);assert.equal(batch.receiveShadow,true)
 const mat=new T.Matrix4();batch.getMatrixAt(0,mat);assert.equal(mat.elements[12],-2)
 batch.getMatrixAt(1,mat);assert.equal(mat.elements[12],2)
 assert.ok(batch.geometry===g&&batch.material===m)
})
test('a separated mirrored source still contributes the same conservative registered root occluder',()=>{
 const scene=new T.Scene(),root=new T.Group();scene.add(root)
 const g=new T.BoxGeometry(5,5,.1),m=new T.MeshStandardMaterial()
 const mirror=new T.Mesh(g,m);mirror.scale.x=-1;mirror.position.z=-3;root.add(mirror)
 const positive=new T.Mesh(g,m);positive.position.set(20,0,-3);root.add(positive)
 occluder(mirror,4,4);instance(root);scene.updateMatrixWorld(true)
 const cam=new T.PerspectiveCamera(60,1,.05,100);cam.updateMatrixWorld(true)
 const vp=new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
 const pyramid=new DepthPyramid();assert.ok(pyramid.build([root],vp,800,800))
 assert.ok(pyramid.written>0)
 const behind=new T.Box3(new T.Vector3(-.1,-.1,-6.1),new T.Vector3(.1,.1,-5.9))
 assert.ok(pyramid.hidden(behind,vp))
 assert.ok(mirror.parent===root)
})
