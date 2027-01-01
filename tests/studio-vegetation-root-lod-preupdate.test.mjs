import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {createVegetationCatalogue,decodeVegetationPack} from '../engine/src/vegetation-catalogue.js'
import {createVegetationWindClock,vegetationPolicy,vegetationFogRange} from '../engine/src/vegetation.js'
import {sceneAtmosphereDensity} from '../engine/src/atmosphere-runtime.js'
import {setStudioVisibility} from '../studio/scene-transition.js'

const source=readFileSync(new URL('../studio/viewport.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
const start=source.indexOf('for(const v of visuals.values())if(v.wind){')
const end=source.indexOf('\n      }\n      if(water){',start)
assert(start>=0&&end>start)
const actual=source.slice(start,end)
const baseline='v.root.updateMatrixWorld(true)'
const optimized='if(v.vegetation&&scene.matrixWorldAutoUpdate)v.root.updateWorldMatrix(false,false,true);else v.root.updateMatrixWorld(true)'
const compile=code=>new Function('visuals','scene','cam','windFrustum','windPolicy','vegetationFogRange','sceneAtmosphereDensity','setStudioVisibility',code)
const selectA=compile(actual.replace(optimized,baseline)),selectB=compile(actual)
const frustum=c=>new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse))
const policy=()=>vegetationPolicy({near:15,mid:30,range:45,smallRadius:0})
const run=(fn,ctx,cam,fr)=>fn(ctx.visuals,ctx.scene,cam,fr,policy(),vegetationFogRange,sceneAtmosphereDensity,setStudioVisibility)
const matrices=root=>{const rows=[];root.traverse(o=>rows.push([...o.matrixWorld.elements]));return rows}

test('native catalogue LOD root-only preupdate reduces matrix work, exact drawable child transforms after existing scene traversal',async()=>{
 const assets=await decodeVegetationPack(readFileSync(new URL('../engine/assets/vegetation.gz',import.meta.url)),{texture:async()=>new T.Texture()}),
  cat=createVegetationCatalogue(assets,createVegetationWindClock(),{conservativeCulling:true}),ids=['forest_oak_young','forest_oak_crooked','forest_oak_mature','forest_oak_spreading','shrub_02','grass_bermuda_01']
 function make(){const scene=new T.Scene(),objects=new T.Group(),visuals=new Map();scene.add(objects)
  objects.position.set(3,1,-3);objects.rotation.y=.17;objects.scale.setScalar(.96)
  for(let i=0;i<128;i++){const root=new T.Group(),vegetation=cat.instantiate(ids[i%ids.length]);root.add(vegetation.root);objects.add(root)
   visuals.set(i,{root,vegetation,wind:{base:vegetation.base,padding:vegetation.padding,policy:vegetationPolicy({...vegetation.definition,smallRadius:0}),item:{x:0,z:0,bounds:new T.Sphere()}}})
  }scene.updateMatrixWorld(true);return {scene,objects,visuals}}
 const A=make(),B=make(),cam=new T.PerspectiveCamera(66,16/9,.1,120),shadow=new T.OrthographicCamera(-40,40,40,-40,1,100)
 shadow.position.set(20,50,30);shadow.lookAt(0,0,0);shadow.updateMatrixWorld(true);const sf=frustum(shadow)
 const old=T.Object3D.prototype.updateMatrix;let calls=0,counting=false,removed=0
 T.Object3D.prototype.updateMatrix=function(){if(counting)calls++;return old.call(this)}
 try{
  for(let f=0;f<16;f++){
   cam.position.set(Math.sin(f*.23)*14,5,24-Math.cos(f*.13)*8);cam.lookAt(0,1,-4);cam.updateMatrixWorld(true);const fr=frustum(cam)
   for(const ctx of [A,B]){ctx.scene.fog=new T.FogExp2(0x8899aa,f%2?.03:.012)
    for(const [i,v] of ctx.visuals){v.root.position.set(i%16*3.1-23+Math.sin(i+f*.1)*.15,Math.sin(i*.4)*.3,Math.floor(i/16)*3.1-12)
     v.root.rotation.y=i*.17+f*.005;v.root.scale.setScalar(.7+i%9*.06)
     setStudioVisibility(v,{segment:(i+f)%7!==0})
    }}
   const counts=[]
   for(const [i,ctx] of [A,B].entries()){calls=0;counting=true;run(i?selectB:selectA,ctx,cam,fr);ctx.scene.updateMatrixWorld();counting=false;counts.push(calls)}
   assert.ok(counts[1]<counts[0]);removed+=counts[0]-counts[1]
   for(const [id,a] of A.visuals){const b=B.visuals.get(id);assert.equal(a.root.visible,b.root.visible);assert.equal(a.lodVisible,b.lodVisible);assert.equal(a.segmentVisible,b.segmentVisible);assert.equal(a.vegetation.lod,b.vegetation.lod)
    assert.deepEqual(a.wind.item.bounds,b.wind.item.bounds);assert.deepEqual(matrices(a.root),matrices(b.root))
    const pass=v=>{const out=[];v.root.traverse(o=>{if(o.isMesh)out.push([o.geometry.index.count,o.intersectsFrustum(fr),o.intersectsFrustum(sf)])});return out}
    assert.deepEqual(pass(a),pass(b))
   }
  }
  assert(removed>3000)
 }finally{T.Object3D.prototype.updateMatrix=old;cat.dispose()}
})
test('imported/noncatalogue and explicitly frozen scene retain deep update before native draw',()=>{
 for(const [catalogue,automatic] of [[false,true],[true,false],[false,false]]){
  const scene=new T.Scene(),root=new T.Group(),child=new T.Group(),grandchild=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial())
  root.add(child);child.add(grandchild);scene.add(root);scene.updateMatrixWorld(true)
  scene.matrixWorldAutoUpdate=automatic
  const cam=new T.PerspectiveCamera(66,1,.1,120);cam.position.set(0,4,12);cam.lookAt(0,0,0);cam.updateMatrixWorld()
  const v={root,...(catalogue?{vegetation:{lod:0,levels:1,select(){}}}:{}),wind:{base:new T.Sphere(new T.Vector3(),1),padding:.2,policy:policy(),item:{x:0,z:0,bounds:new T.Sphere()}}}
  root.position.set(2,1,-2);child.position.set(1,3,2);grandchild.position.set(0,1,1)
  try{run(selectB,{scene,visuals:new Map([[1,v]])},cam,frustum(cam));assert.deepEqual(new T.Vector3().setFromMatrixPosition(grandchild.matrixWorld).toArray(),[3,5,1]);assert.equal(grandchild.matrixWorldNeedsUpdate,false)}
  finally{grandchild.geometry.dispose();grandchild.material.dispose()}
 }
})
