import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {document,makeGLB,triangle} from './fixtures/studio-glb.mjs'
import {loadGLB,instantiateModel,modelSurfaceSlots,modelSurfaceSlotAt,modelSurfaceSlotMeshes} from '@travessia/engine/assets'
import {studioAssetAdmission} from '../studio/asset-admission.js'

const meshes=root=>{const items=[];root.traverse(o=>{if(o.isMesh)items.push(o)});return items}
const describe=(root)=>modelSurfaceSlots(root).map(({id,eligible,meshCount,reasons})=>({id,eligible,meshCount,reasons}))
function fixture({noUV=false,noNormal=false,morph=false,instanced=false,mixed=false,animated=false,skinned=false}={}){
 const doc=document(),uv=new Float32Array([0,0,1,0,0,1]),chunks=[new Uint8Array(triangle.buffer)]
 const append=(data,componentType,count,type)=>{
  const offset=chunks.reduce((n,chunk)=>n+chunk.byteLength,0),bytes=new Uint8Array(data.buffer)
  chunks.push(bytes);doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.byteLength})
  doc.accessors.push({bufferView:doc.bufferViews.length-1,componentType,count,type});return doc.accessors.length-1
 }
 const uvIndex=append(uv,5126,3,'VEC2'),normalIndex=append(new Float32Array([0,0,1,0,0,1,0,0,1]),5126,3,'VEC3'),attributes={POSITION:0,...(!noUV?{TEXCOORD_0:uvIndex}:{}),...(!noNormal?{NORMAL:normalIndex}:{})}
 doc.materials=[{name:'Mesmo nome',pbrMetallicRoughness:{baseColorFactor:[.2,.3,.4,1]}},{name:'Mesmo nome',pbrMetallicRoughness:{baseColorFactor:[.8,.1,.3,1]}}]
 doc.meshes=[{name:'glb test',extras:{materialSlot:'fabricated'},primitives:[{attributes,material:0},{attributes:mixed?{POSITION:0}:attributes,material:mixed?0:1},{attributes}]}]
 if(morph){const target=append(new Float32Array([0,0,.1,0,0,.1,0,0,.1]),5126,3,'VEC3');Object.assign(doc.accessors[target],{min:[0,0,.1],max:[0,0,.1]});for(const p of doc.meshes[0].primitives)p.targets=[{POSITION:target}];doc.meshes[0].weights=[0]}
 if(instanced){
  const translation=append(new Float32Array([0,0,0,3,0,0]),5126,2,'VEC3')
  doc.extensionsUsed=['EXT_mesh_gpu_instancing'];doc.extensionsRequired=doc.extensionsUsed
  doc.nodes=[{mesh:0,extensions:{EXT_mesh_gpu_instancing:{attributes:{TRANSLATION:translation}}}}]
 }else doc.nodes=[{mesh:0,name:'Duplicado'},{mesh:0,name:'Duplicado',translation:[0,0,2]}]
 if(skinned){const joints=append(new Uint16Array(12),5123,3,'VEC4'),weights=append(new Float32Array([1,0,0,0,1,0,0,0,1,0,0,0]),5126,3,'VEC4');for(const primitive of doc.meshes[0].primitives)primitive.attributes={...primitive.attributes,JOINTS_0:joints,WEIGHTS_0:weights};doc.nodes=[{mesh:0,skin:0},{name:'Joint'}];doc.skins=[{joints:[1],skeleton:1}]}
 if(animated){const input=append(new Float32Array([0,1]),5126,2,'SCALAR'),output=append(new Float32Array([0,0,0,0,1,0]),5126,2,'VEC3');Object.assign(doc.accessors[input],{min:[0],max:[1]});doc.animations=[{samplers:[{input,output}],channels:[{sampler:0,target:{node:0,path:'translation'}}]}]}
 doc.scenes=[{nodes:doc.nodes.map((_,i)=>i)}]
 const bytes=new Uint8Array(chunks.reduce((n,chunk)=>n+chunk.byteLength,0));let offset=0
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
 doc.buffers[0].byteLength=bytes.length
 return makeGLB(doc,bytes)
}
test('stable native material index and default primitive slot across repeated decoded meshes and duplicate names',async()=>{
 const donor=await loadGLB(fixture()),slots=modelSurfaceSlots(donor)
 assert.deepEqual(describe(donor),[
  {id:'material:0',eligible:true,meshCount:2,reasons:[]},
  {id:'material:1',eligible:true,meshCount:2,reasons:[]},
  {id:'primitive:0:2',eligible:true,meshCount:2,reasons:[]}
 ])
 assert.equal(slots[0].label,slots[1].label)
 assert.ok(Object.isFrozen(slots)&&slots.every(s=>Object.isFrozen(s)&&Object.isFrozen(s.reasons)))
 assert.throws(()=>slots[0].id='bad')
 assert.equal(meshes(donor).length,6)
 assert.equal(modelSurfaceSlotAt(donor,meshes(donor)[0]),undefined)
 assert.throws(()=>modelSurfaceSlotMeshes(donor,'material:0'),/indisponível/)
})
test('instance pairing shares exact donor resources but material choice handles only its own meshes',async()=>{
 const donor=await loadGLB(fixture()),a=instantiateModel(donor),b=instantiateModel(donor)
 const donorMeshes=meshes(donor),am=meshes(a.root),bm=meshes(b.root)
 assert.deepEqual(describe(a.root),describe(donor));assert.deepEqual(describe(b.root),describe(donor))
 for(let i=0;i<donorMeshes.length;i++){
  assert.equal(am[i].geometry,donorMeshes[i].geometry);assert.equal(am[i].material,donorMeshes[i].material)
  assert.equal(bm[i].geometry,donorMeshes[i].geometry);assert.equal(bm[i].material,donorMeshes[i].material)
  assert.notEqual(am[i],bm[i]);assert.notEqual(am[i],donorMeshes[i])
 }
 const targets=modelSurfaceSlotMeshes(a.root,'material:0')
 assert.equal(targets.length,2);assert.ok(Object.isFrozen(targets))
 assert.equal(modelSurfaceSlotAt(a.root,targets[0]).id,'material:0')
 assert.equal(modelSurfaceSlotAt(b.root,targets[0]),undefined)
 const before=donorMeshes.map(n=>n.material),replacement=new T.MeshStandardMaterial({color:0xffffff})
 try{
  for(const target of targets)target.material=replacement
  assert.equal(am.filter(n=>n.material===replacement).length,2)
  assert.deepEqual(donorMeshes.map(n=>n.material),before);assert.deepEqual(bm.map(n=>n.material),before)
  assert.ok(modelSurfaceSlotMeshes(a.root,'material:1').every(n=>n.material!==replacement))
 }finally{replacement.dispose()}
 assert.throws(()=>modelSurfaceSlotMeshes(a.root,'material:404'),/indisponível/)
})
test('exact embedded bytes decoded again and admitted under a new asset ID preserve stable slot identities',async()=>{
 const buffer=fixture(),bytes=new Uint8Array(buffer),original=await loadGLB(buffer),reopened=await loadGLB(buffer.slice(0))
 assert.deepEqual(modelSurfaceSlots(reopened),modelSurfaceSlots(original))
 const assets=new Map(),batch=studioAssetAdmission({assets,assetId:8,assetBytes:0,limit:12*1024*1024,loadModel:loadGLB,disposeModel(){}})
 const imported=await batch.admit(bytes,'glb-1');assert.equal(imported.id,'glb-9');batch.commit()
 assert.deepEqual(modelSurfaceSlots(imported.model),modelSurfaceSlots(original))
 assert.deepEqual(modelSurfaceSlots(instantiateModel(imported.model).root),modelSurfaceSlots(original))
})
test('no UV, mixed compatible and incompatible use of the same slot, morph and LOD fail closed without changing imports',async()=>{
 const missing=await loadGLB(fixture({noUV:true}));assert.ok(modelSurfaceSlots(missing).every(s=>!s.eligible&&s.reasons.includes('uv0')))
 assert.throws(()=>modelSurfaceSlotMeshes(instantiateModel(missing).root,'material:0'),/indisponível/)
 const mixed=await loadGLB(fixture({mixed:true})),m=modelSurfaceSlots(mixed)
 assert.equal(m.find(s=>s.id==='material:0').eligible,false);assert.equal(m.find(s=>s.id==='material:0').meshCount,4)
 assert.equal(m.find(s=>s.id==='primitive:0:2').eligible,true)
 const noNormals=await loadGLB(fixture({noNormal:true}));assert.ok(modelSurfaceSlots(noNormals).every(s=>!s.eligible&&s.reasons.includes('normal')))
 const animation=await loadGLB(fixture({animated:true}));assert.ok(modelSurfaceSlots(animation).every(s=>!s.eligible&&s.reasons.includes('animated')));assert.equal(typeof instantiateModel(animation).animate,'function')
 const morph=await loadGLB(fixture({morph:true}));assert.ok(modelSurfaceSlots(morph).every(s=>!s.eligible&&s.reasons.includes('morph')))
 assert.equal(meshes(morph).length,6)
 const base=await loadGLB(fixture()),lod=instantiateModel(base,{levels:[{distance:3,model:base}]})
 assert.ok(modelSurfaceSlots(lod.root).every(s=>!s.eligible&&s.reasons.includes('lod')))
 assert.equal(meshes(lod.root).length,12);assert.throws(()=>modelSurfaceSlotMeshes(lod.root,'material:0'),/indisponível/)
})
test('native EXT_mesh_gpu_instancing remains decoded but slots are explicitly unsupported',async()=>{
 const donor=await loadGLB(fixture({instanced:true})),slots=modelSurfaceSlots(donor)
 assert.equal(meshes(donor).length,3);assert.ok(meshes(donor).every(n=>n.isInstancedMesh&&n.count===2))
 assert.equal(slots.length,3);assert.ok(slots.every(s=>!s.eligible&&s.reasons.includes('instanced')))
 assert.throws(()=>modelSurfaceSlotMeshes(instantiateModel(donor).root,'material:0'),/indisponível/)
})

test('native skinned donor and its independent skeleton instances keep imported materials out of the override contract',async()=>{
 const donor=await loadGLB(fixture({skinned:true})),a=instantiateModel(donor),b=instantiateModel(donor)
 assert.ok(meshes(donor).every(n=>n.isSkinnedMesh))
 assert.ok(modelSurfaceSlots(donor).every(s=>!s.eligible&&s.reasons.includes('skinned')))
 assert.notEqual(meshes(a.root)[0].skeleton,meshes(b.root)[0].skeleton)
 assert.equal(meshes(a.root)[0].material,meshes(b.root)[0].material)
 assert.throws(()=>modelSurfaceSlotMeshes(a.root,'material:0'),/indisponível/)
})
