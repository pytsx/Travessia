import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {createVegetationCatalogue,decodeVegetationPack,canonicalProceduralTree,vegetationPartGeometry,vegetationParts,vegetationWorldSphere} from '../engine/src/vegetation-catalogue.js'
import {vegetationWindPadding,inspectVegetationBend,vegetationGeometry,createVegetationWindClock} from '../engine/src/vegetation.js'
import {vegetationPoseSnapshot,prepareVegetationPoseFrame} from '../engine/src/vegetation-pose.js'
const ids=['forest_oak_young','forest_oak_crooked','forest_oak_mature','forest_oak_spreading']
const transform=(x,y,z,a,sx,sy,sz)=>new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(.07,a,-.09)),new T.Vector3(sx,sy,sz))
const frustum=cam=>{cam.updateMatrixWorld(true);return new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))}
test('wind-padded native world sphere encloses all real authored LOD vertices under wind, scale, shear and large coordinates',()=>{
 const matrices=[transform(12,3,8,2.3,.72,.72,.72),transform(-17,4,9,1.1,.35,2.1,.9),new T.Matrix4().set(1,.5,0,12,0,1,.25,3,.2,0,.8,8,0,0,0,1),transform(49995,2,-49995,.72,-.82,1.1,.63)]
 const snapshots=[vegetationPoseSnapshot({tick:0,time:0,strength:0}),vegetationPoseSnapshot({tick:120,time:2,strength:2.6}),vegetationPoseSnapshot({tick:1044,time:17.4,strength:2.6}),vegetationPoseSnapshot({tick:1260,time:21,strength:2.6,origin:[400,-900]})]
 const q=new Float64Array(3),v=new T.Vector3(),sphere=new T.Sphere();let count=0,minMargin=Infinity
 for(const id of ids){const model=canonicalProceduralTree(id);for(const kind of ['wood','leaf'])for(const lod of model[kind]){
  const g=vegetationPartGeometry(kind,lod),p=g.getAttribute('position').array,b=g.getAttribute('bend').array,padding=vegetationWindPadding(inspectVegetationBend(g),vegetationParts[kind]);g.computeBoundingSphere();const neutral=g.boundingSphere.clone()
  try{for(const matrix of matrices){assert(vegetationWorldSphere(g,matrix,padding,sphere));assert.deepEqual(g.boundingSphere,neutral)
   for(const snapshot of snapshots){const evaluate=prepareVegetationPoseFrame(snapshot,{...vegetationParts[kind],space:'world',modelMatrix:Array.from(matrix.elements,Math.fround)})
    for(let i=0;i<b.length;i++){evaluate(p,i*3,b[i],null,0,null,0,q,0);const margin=sphere.radius-sphere.center.distanceTo(v.fromArray(q));minMargin=Math.min(minMargin,margin);assert(margin>=0,'posed vertex outside conservative sphere '+margin);count++}
   }
  }}finally{g.dispose()}
 }}
 console.log({posedVertices:count,minMargin});assert(count===436928);assert(minMargin>=0)
})
test('neutral bound can reject a real wind-displaced visible mesh; padded native frustum keeps it',()=>{
 const g=vegetationGeometry([[0,5,0,0,0,.08,5,0,1,0,0,5.08,0,0,1],[0,1,2]],{bendHeight:2.5}),p=g.getAttribute('position').array,b=g.getAttribute('bend').array,profile={amplitude:.09,flutter:false,space:'world'},matrix=new T.Matrix4(),padding=vegetationWindPadding(inspectVegetationBend(g),profile),q=new Float64Array(3),camera=new T.PerspectiveCamera(1,1,.045,80)
 try{
  g.computeBoundingSphere();let moved=null
  for(let tick=1;tick<240;tick++){const evaluate=prepareVegetationPoseFrame(vegetationPoseSnapshot({tick,time:tick/60,strength:2.6}),{...profile,modelMatrix:matrix.elements});evaluate(p,0,b[0],null,0,null,0,q,0);const v=new T.Vector3().fromArray(q);if(v.distanceTo(g.boundingSphere.center)>g.boundingSphere.radius+.2){moved=v;break}}
  assert(moved);camera.position.copy(moved).add(new T.Vector3(0,0,2));camera.lookAt(moved);const f=frustum(camera)
  assert(!f.intersectsSphere(g.boundingSphere),'neutral sphere should miss this wind displacement')
  assert(f.intersectsSphere(vegetationWorldSphere(g,matrix,padding)))
 }finally{g.dispose()}
})
test('catalogue opt-in uses Three pass frusta, retains shared geometry/LOD, and fail-opens invalid transform',async()=>{
 const bytes=readFileSync(new URL('../engine/assets/vegetation.gz',import.meta.url)),assets=await decodeVegetationPack(bytes,{texture:async()=>new T.Texture()}),clock=createVegetationWindClock(),cat=createVegetationCatalogue(assets,clock,{conservativeCulling:true}),a=cat.instantiate('forest_oak_mature'),b=cat.instantiate('forest_oak_mature'),scene=new T.Scene()
 try{
 scene.add(a.root,b.root);a.root.position.set(100,2,0);a.root.scale.setScalar(.82);b.root.position.set(0,2,0);b.root.scale.setScalar(.72);a.select(1);b.select(1);scene.updateMatrixWorld(true)
 const m=a.root.children[0].children[0],other=b.root.children[0].children[0];assert(m.frustumCulled&&other.frustumCulled);assert.equal(m.geometry,other.geometry);assert.equal(m.material,other.material);assert.equal(m.customDepthMaterial,other.customDepthMaterial)
 const main=new T.PerspectiveCamera(39,1.6,.045,80);main.position.set(0,4,10);main.lookAt(0,4,0)
 const shadow=new T.OrthographicCamera(-13,13,13,-13,1,45);shadow.position.set(92,15,-6);shadow.lookAt(100,2,0)
 assert.equal(m.intersectsFrustum(frustum(main)),false);assert.equal(m.intersectsFrustum(frustum(shadow)),true);assert.equal(a.root.visible,true);assert.equal(m.visible,true);assert.equal(other.intersectsFrustum(frustum(main)),true)
 const old=m.geometry;a.select(2);assert.notEqual(m.geometry,old);assert.equal(other.geometry,old);assert.equal(m.intersectsFrustum(frustum(main)),false)
 // Dynamic matrix is read per actual pass; no stale cached transform.
 a.root.position.set(1,2,0);scene.updateMatrixWorld(true);assert.equal(m.intersectsFrustum(frustum(main)),true);const matrix=m.matrixWorld.clone();m.matrixWorld.elements[12]=NaN;assert.equal(m.intersectsFrustum(frustum(main)),true);m.matrixWorld.copy(matrix)
 }finally{cat.dispose()}
})
