import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import {loadGLB,instantiateModel,placePrefabs} from '@travessia/engine/assets'
import {releasePresentationResources} from '@travessia/engine'
import {mountImportedSurfaceMaterials} from '../studio/glb-material-presentation.js'
import {document,triangle,makeGLB} from './fixtures/studio-glb.mjs'

function glb(animated=true){
 const d=document(),bytes=new Uint8Array(animated?192:160)
 bytes.set(new Uint8Array(triangle.buffer))
 new Float32Array(bytes.buffer,48,12).set([1,0,0,0,1,0,0,0,1,0,0,0])
 new Float32Array(bytes.buffer,96,16).set([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])
 d.buffers[0].byteLength=bytes.length
 d.bufferViews.push({buffer:0,byteOffset:36,byteLength:12},{buffer:0,byteOffset:48,byteLength:48},{buffer:0,byteOffset:96,byteLength:64})
 d.accessors.push({bufferView:1,componentType:5121,count:3,type:'VEC4'},{bufferView:2,componentType:5126,count:3,type:'VEC4'},{bufferView:3,componentType:5126,count:1,type:'MAT4'})
 Object.assign(d.meshes[0].primitives[0].attributes,{JOINTS_0:1,WEIGHTS_0:2})
 d.nodes=[{mesh:0,skin:0},{name:'bone'}];d.scenes=[{nodes:[0,1]}];d.skins=[{joints:[1],inverseBindMatrices:3,skeleton:1}]
 if(animated){
  new Float32Array(bytes.buffer,160,2).set([0,1])
  new Float32Array(bytes.buffer,168,6).set([0,0,0,1,0,0])
  d.bufferViews.push({buffer:0,byteOffset:160,byteLength:8},{buffer:0,byteOffset:168,byteLength:24})
  d.accessors.push({bufferView:4,componentType:5126,count:2,type:'SCALAR',min:[0],max:[1]},{bufferView:5,componentType:5126,count:2,type:'VEC3'})
  d.animations=[{channels:[{sampler:0,target:{node:1,path:'translation'}}],samplers:[{input:4,output:5}]}]
 }
 return makeGLB(d,bytes)
}
const skin=root=>root.getObjectByProperty('isSkinnedMesh',true)
const skins=root=>{const out=[];root.traverse(o=>{if(o.isSkinnedMesh)out.push(o.skeleton)});return out}
function texture(skeleton){
 // The real Three allocation path used by WebGLRenderer for skinned draws.
 // No WebGL/physical GPU timing claim in this native CPU proof.
 skeleton.computeBoneTexture()
 const value=skeleton.boneTexture,receipt={count:0,value}
 value.addEventListener('dispose',()=>receipt.count++)
 return receipt
}
function donorCleanup(model){
 const mesh=skin(model);mesh.skeleton.dispose();mesh.geometry.dispose();mesh.material.dispose()
}
const source=readFileSync(new URL('../studio/viewport.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
const between=(a,b)=>{const start=source.indexOf(a),end=source.indexOf(b,start);assert.ok(start>=0&&end>start);return source.slice(start,end)}
const putCode=between('  function removeObj(visual) {','  const vfx = editor ?')
const rebuildCode=between('      const importedPresentations=[]','    },\n    select(id)')
const makeHost=Function('T','assets','instantiateModel','mountImportedSurfaceMaterials','library','materials','releasePresentationResources','doc','field','foundations','fault','beforeFault',`
 const visuals=new Map(),objects=new T.Group(),outdoor=false;let windObjects=0
 ${putCode}
 return {visuals,objects,put,removeObj,rebuild(){
  const localLights={sync(){beforeFault(visuals);throw fault}},compileStudioLocalLights=()=>[],activeExtent=32
  ${rebuildCode}
 }}
`)
const entity=id=>({id,kind:'glb',asset:'glb-1',solid:true,x:id,y:0,z:5,yaw:0,scale:1})
const field={height:()=>0}
const host=(model,{ids=[1],mount=mountImportedSurfaceMaterials,beforeFault=()=>{},fault=new Error('later native scene failure'),instantiate=instantiateModel}={})=>makeHost(
 T,new Map([['glb-1',{model}]]),instantiate,mount,{bindings:[]},null,releasePresentationResources,{entities:ids.map(entity)},field,new Map(),fault,beforeFault)

test('actual Studio GLB rebuild removal releases three private skeleton textures and mixers once, retaining donor and sibling',async()=>{
 const model=await loadGLB(glb()),donor=skin(model),shaderTexture=new T.Texture()
 donor.material.map=shaderTexture
 const donorTex=texture(donor.skeleton)
 let shared=0
 for(const r of [donor.geometry,donor.material,shaderTexture])r.addEventListener('dispose',()=>shared++)
 const h=host(model),receipts=[],clones=[],afterRetirement=[]
 try{
  h.put(entity(99),null,field)
  const survivor=h.visuals.get(99),sibling=skin(survivor.root),siblingTex=texture(sibling.skeleton)
  survivor.animate(.25);assert.equal(sibling.skeleton.bones[0].position.x,.25)
  for(let i=0;i<3;i++){
   h.put(entity(1),null,field)
   const vis=h.visuals.get(1),mesh=skin(vis.root),skeleton=mesh.skeleton
   assert.notEqual(skeleton,donor.skeleton);assert.notEqual(skeleton,sibling.skeleton)
   assert.equal(mesh.geometry,donor.geometry);assert.equal(mesh.material,donor.material);assert.equal(mesh.material.map,shaderTexture)
   vis.animate(.75);assert.equal(skeleton.bones[0].position.x,.75)
   const receipt=texture(skeleton);receipts.push(receipt);clones.push(skeleton)
   h.removeObj(vis);h.removeObj(vis)
   assert.equal(vis.root.parent,null)
   const after=skeleton.bones[0].position.x;vis.animate(.5)
   afterRetirement.push(skeleton.bones[0].position.x===after)
  }
  console.log('GLB instance retirement witness',JSON.stringify({retired:receipts.map(r=>r.count),afterRetirement}))
  assert.deepEqual(receipts.map(r=>r.count),[1,1,1],'three real cloned bone textures retire once')
  assert.deepEqual(afterRetirement,[true,true,true],'retired mixer cannot restart')
  assert.ok(clones.every(s=>s.boneTexture===null))
  assert.equal(shared,0);assert.equal(donorTex.count,0);assert.equal(siblingTex.count,0)
  assert.equal(sibling.skeleton.bones[0].position.x,.25)
  survivor.animate(.5);assert.equal(sibling.skeleton.bones[0].position.x,.5)
  assert.equal(donor.skeleton.bones[0].position.x,0)
  h.removeObj(survivor);assert.equal(siblingTex.count,1);assert.equal(donorTex.count,0)
 }finally{
  for(const s of clones)s.dispose()
  for(const v of h.visuals.values())for(const s of skins(v.root))s.dispose()
  shaderTexture.dispose();donorCleanup(model)
 }
})

test('native public instance owns animated main and unanimated LOD rigs, with idempotent disposal and shared donor resources',async()=>{
 const model=await loadGLB(glb()),detail=await loadGLB(glb(false))
 const a=instantiateModel(model,{levels:[{distance:8,model:detail}]})
 const b=instantiateModel(model)
 const privateRigs=skins(a.root),receipts=privateRigs.map(texture),peer=texture(skin(b.root).skeleton)
 try{
  assert.equal(privateRigs.length,2);assert.ok(a.ownsInstance)
  a.animate(.6);assert.ok(Math.abs(privateRigs[0].bones[0].position.x-.6)<1e-6)
  assert.equal(privateRigs[1].bones[0].position.x,0)
  b.animate(.2);assert.ok(Math.abs(skin(b.root).skeleton.bones[0].position.x-.2)<1e-6)
  a.dispose();a.dispose()
  assert.deepEqual(receipts.map(r=>r.count),[1,1]);assert.equal(peer.count,0)
  b.animate(.4);assert.ok(Math.abs(skin(b.root).skeleton.bones[0].position.x-.4)<1e-6)
  b.dispose();assert.equal(peer.count,1)
  assert.equal(skin(model).skeleton.boneTexture,null);assert.equal(skin(detail).skeleton.boneTexture,null)
 }finally{for(const s of [...privateRigs,...skins(b.root)])s.dispose();donorCleanup(detail);donorCleanup(model)}
})

test('actual GLB put failure and later scene rebuild failure retire all admitted private rigs; primary preserved',async()=>{
 const model=await loadGLB(glb()),failure=new Error('material preparation'),prepared=[]
 const prep=host(model,{mount(){throw failure},instantiate(source){const instance=instantiateModel(source);prepared.push(texture(skin(instance.root).skeleton));return instance}})
 try{
  assert.throws(()=>prep.put(entity(1),null,field),error=>error===failure)
  assert.deepEqual(prepared.map(r=>r.count),[1]);assert.equal(prep.visuals.size,0);assert.equal(prep.objects.children.length,0)
  const installation=[],install=host(model,{instantiate(source){
   const instance=instantiateModel(source);installation.push(texture(skin(instance.root).skeleton));return instance
  }})
  const added=new Error('native added event'),add=install.objects.add.bind(install.objects)
  install.objects.add=root=>{root.addEventListener('added',()=>{throw added});return add(root)}
  assert.throws(()=>install.put(entity(1),null,field),error=>error===added)
  assert.deepEqual(installation.map(r=>r.count),[1]);assert.equal(install.visuals.size,0);assert.equal(install.objects.children.length,0)
  const removal=host(model);removal.put(entity(1),null,field)
  const visual=removal.visuals.get(1),removed=new Error('native removed event'),retired=texture(skin(visual.root).skeleton)
  visual.root.addEventListener('removed',()=>{throw removed})
  assert.throws(()=>removal.removeObj(visual),error=>error===removed);assert.equal(retired.count,1)
  assert.equal(removal.objects.children.length,0);removal.removeObj(visual);assert.equal(retired.count,1)
  const receipt=[],fault=new Error('later scene'),cleanup=new Error('texture disposer after event')
  const h=host(model,{ids:[1,2],fault,beforeFault(visuals){
   for(const visual of visuals.values()){
    const s=skin(visual.root).skeleton,r=texture(s);receipt.push(r)
    if(receipt.length===1)r.value.addEventListener('dispose',()=>{throw cleanup})
   }
  }})
  assert.throws(()=>h.rebuild(),error=>error instanceof AggregateError&&error.errors[0]===fault&&error.errors[1]===cleanup)
  assert.deepEqual(receipt.map(r=>r.count),[1,1]);assert.equal(h.visuals.size,0);assert.equal(h.objects.children.length,0)
 }finally{donorCleanup(model)}
})
test('public prefab collection retires private rig leases on success or partial preparation failure without disposing donor',async()=>{
 const model=await loadGLB(glb()),donor=skin(model)
 let shared=0;donor.geometry.addEventListener('dispose',()=>shared++);donor.material.addEventListener('dispose',()=>shared++)
 const item=asset=>({asset,x:0,y:0,z:0}),descriptor={kind:'prefab'},assets={one:descriptor,missing:descriptor},sources={one:model}
 const world={structures:[item('one'),item('one')],vegetation:[]}
 const collection=await placePrefabs(world,assets,sources),rigs=skins(collection.root),receipts=rigs.map(texture)
 try{
  assert.equal(rigs.length,2)
  collection.animate(.4)
  assert.ok(rigs.every(s=>Math.abs(s.bones[0].position.x-.4)<1e-6))
  collection.dispose();collection.dispose();assert.deepEqual(receipts.map(r=>r.count),[1,1]);assert.equal(shared,0)
  const original=T.Skeleton.prototype.dispose,retired=[]
  T.Skeleton.prototype.dispose=function(){retired.push(this);return original.call(this)}
  try{
   await assert.rejects(placePrefabs({structures:[item('one'),item('missing')],vegetation:[]},assets,sources),/Missing prefab/)
   assert.equal(retired.length,1);assert.notEqual(retired[0],donor.skeleton);assert.equal(shared,0)
  }finally{T.Skeleton.prototype.dispose=original}
 }finally{for(const s of rigs)s.dispose();donorCleanup(model)}
})
