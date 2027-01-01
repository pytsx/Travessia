import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from '@travessia/engine/three'
import {releasePresentationResources} from '@travessia/engine'
import {loadGLB,instantiateModel,modelSurfaceSlotMeshes} from '@travessia/engine/assets'
import {surfacePool,surfaceBytes} from '@travessia/engine/pbr-surfaces'
import {document,makeGLB,triangle} from './fixtures/studio-glb.mjs'
import {blank,validate} from '../studio/world.js'
import {compileLibrary,checkModels} from '../studio/authoring/library.js'
import {materialAsset,applySurfaceSelection,removeImportedSurfaceSelection} from '../studio/material-library.js'
import {mountImportedSurfaceMaterials} from '../studio/glb-material-presentation.js'
import {publishedGameHtml} from '../studio/published-game-shell.js'
import {campaignData,campaignWorld,checkCampaign} from '../studio/campaign.js'
import {requireOperationModelBindings,createOperationAssetResolver} from '../studio/operation-model-capabilities.js'
import {history} from '../studio/history.js'

const source=readFileSync(new URL('../studio/viewport.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
const between=(a,b)=>{const start=source.indexOf(a),end=source.indexOf(b,start);assert.ok(start>=0&&end>start);return source.slice(start,end)}
const putCode=between('  function removeObj(visual) {','  const vfx = editor ?')
const rebuildCode=between('      const importedPresentations=[]','    },\n    select(id)')
const makeHost=Function('T','assets','instantiateModel','mountImportedSurfaceMaterials','library','materials','releasePresentationResources','doc','field','foundations','fault',`
 const visuals=new Map(),objects=new T.Group(),outdoor=false;let windObjects=0
 ${putCode}
 return {visuals,objects,put,removeObj,rebuild(){
  const localLights={sync(){throw fault}},compileStudioLocalLights=()=>[],activeExtent=32
  ${rebuildCode}
 }}
`)
const meshes=root=>{const out=[];root.traverse(o=>{if(o.isMesh)out.push(o)});return out}
const e=id=>({id,kind:'glb',asset:'glb-1',solid:true,x:id,y:0,z:5,yaw:0,scale:1})
const terrain={height:()=>0}
const r1=materialAsset('dry-loam').recipe,r2=materialAsset('smoked-glass').recipe
function buffer(){
 const d=document(),uv=new Float32Array([0,0,1,0,0,1]),normal=new Float32Array([0,0,1,0,0,1,0,0,1])
 const bytes=new Uint8Array(triangle.byteLength+uv.byteLength+normal.byteLength);bytes.set(new Uint8Array(triangle.buffer));bytes.set(new Uint8Array(uv.buffer),triangle.byteLength);bytes.set(new Uint8Array(normal.buffer),triangle.byteLength+uv.byteLength)
 d.buffers[0].byteLength=bytes.length
 d.bufferViews.push({buffer:0,byteOffset:triangle.byteLength,byteLength:uv.byteLength},{buffer:0,byteOffset:triangle.byteLength+uv.byteLength,byteLength:normal.byteLength})
 d.accessors.push({bufferView:1,componentType:5126,count:3,type:'VEC2'},{bufferView:2,componentType:5126,count:3,type:'VEC3'})
 d.materials=[{name:'A',pbrMetallicRoughness:{baseColorFactor:[.2,.4,.6,1]}},{name:'B',pbrMetallicRoughness:{baseColorFactor:[.7,.1,.4,1]}}]
 d.meshes[0].primitives=[{attributes:{POSITION:0,TEXCOORD_0:1,NORMAL:2},material:0},{attributes:{POSITION:0,TEXCOORD_0:1,NORMAL:2},material:1}]
 return makeGLB(d,bytes)
}
async function fixture(){
 const raw=buffer(),model=await loadGLB(raw),assets=new Map([['glb-1',{model,bytes:new Uint8Array(raw)}]])
 const modelFor=id=>assets.get(id)?.model,doc={...blank(),entities:[e(1),e(2)]}
 const bind=(d,id,slot,key,recipe=r1)=>applySurfaceSelection(d,key,recipe,id,{slot,modelFor})
 const admit=d=>{validate(d,assets);checkModels(d,modelFor);return d}
 return {doc,model,assets,modelFor,bind,admit}
}
function host(f,doc,pool,fault=new Error('later native scene failure')){
 return makeHost(T,f.assets,instantiateModel,mountImportedSurfaceMaterials,compileLibrary(doc),pool,releasePresentationResources,doc,terrain,new Map(),fault)
}
function assertDonorUnchanged(donor,snapshot){
 const nodes=meshes(donor)
 for(let i=0;i<nodes.length;i++){
  assert.equal(nodes[i].material,snapshot[i].material);assert.equal(nodes[i].geometry,snapshot[i].geometry)
  assert.equal(nodes[i].geometry.attributes.uv,snapshot[i].uv);assert.equal(nodes[i].geometry.attributes.normal,snapshot[i].normal)
 }
}
const snapshot=donor=>meshes(donor).map(n=>({material:n.material,geometry:n.geometry,uv:n.geometry.attributes.uv,normal:n.geometry.attributes.normal}))
test('actual viewport GLB put consumes only the bound native slot; same donor sibling, exact geometry and defaults unchanged',async()=>{
 const f=await fixture(),doc=f.doc,before=snapshot(f.model)
 f.bind(doc,1,'material:0','terra');f.admit(doc)
 const pool=surfacePool({budgetBytes:surfaceBytes(1)*2}),h=host(f,doc,pool)
 try{
  h.put(doc.entities[0],null,terrain);h.put(doc.entities[1],null,terrain)
  const a=h.visuals.get(1),b=h.visuals.get(2),am=meshes(a.root),bm=meshes(b.root)
  assert.equal(a.importedSurface,true);assert.equal(b.importedSurface,undefined)
  assert.notEqual(am[0].material,before[0].material);assert.ok(am[0].material.map&&am[0].material.normalMap&&am[0].material.roughnessMap)
  assert.equal(am[1].material,before[1].material)
  for(let i=0;i<2;i++){assert.equal(bm[i].material,before[i].material);assert.equal(am[i].geometry,before[i].geometry);assert.equal(bm[i].geometry,before[i].geometry)}
  assertDonorUnchanged(f.model,before);assert.equal(pool.stats.materials,1)
  let donorDisposals=0,ownedDisposals=0
  for(const {material,geometry} of before){material.addEventListener('dispose',()=>donorDisposals++);geometry.addEventListener('dispose',()=>donorDisposals++)}
  am[0].material.addEventListener('dispose',()=>ownedDisposals++)
  h.removeObj(a);h.removeObj(a);assert.equal(ownedDisposals,1);assert.equal(donorDisposals,0);assert.equal(pool.stats.bytes,0)
  assert.equal(am[0].material,before[0].material);assert.equal(h.objects.children.length,1)
  h.removeObj(b);assert.equal(donorDisposals,0);assertDonorUnchanged(f.model,before)
 }finally{pool.dispose()}
})
test('two slots and two instances share only pool leases, replacement/removal/rebuild retain exact sibling',async()=>{
 const f=await fixture(),h=history(f.doc,{load:f.admit,validate:f.admit}),before=snapshot(f.model)
 h.edit(d=>{f.bind(d,1,'material:0','terra');f.bind(d,1,'material:1','vidro',r2);f.bind(d,2,'material:0','terra')})
 const pool=surfacePool({budgetBytes:surfaceBytes(1)*2})
 try{
  let current=host(f,h.document,pool)
  for(const entity of h.document.entities)current.put(entity,null,terrain)
  const [a,b]=[meshes(current.visuals.get(1).root),meshes(current.visuals.get(2).root)]
  assert.equal(a[0].material,b[0].material);assert.notEqual(a[0].material,a[1].material)
  assert.equal(b[1].material,before[1].material);assert.equal(pool.stats.materials,2)
  current.removeObj(current.visuals.get(1));assert.equal(pool.stats.materials,1);assert.ok(b[0].material.map)
  current.removeObj(current.visuals.get(2));assert.equal(pool.stats.materials,0)
  h.edit(d=>{f.bind(d,1,'material:0','vidro',r2);removeImportedSurfaceSelection(d,1,'material:1')})
  current=host(f,h.document,pool)
  for(const entity of h.document.entities)current.put(entity,null,terrain)
  const [aa,bb]=[meshes(current.visuals.get(1).root),meshes(current.visuals.get(2).root)]
  assert.equal(aa[0].material.opacity,r2.opacity);assert.equal(aa[1].material,before[1].material)
  assert.notEqual(aa[0].material,bb[0].material);assertDonorUnchanged(f.model,before)
  for(const visual of current.visuals.values())current.removeObj(visual)
  assert.equal(pool.stats.bytes,0)
 }finally{pool.dispose()}
})
test('invalid slot or duplicate fails before borrowing; budget failure across two recipes restores all original materials',async()=>{
 const f=await fixture(),entity=f.doc.entities[0],instance=instantiateModel(f.model),before=snapshot(f.model)
 let calls=0
 const never={acquire(){calls++;throw Error('unexpected lease')}}
 const link=(anchor,data=r1)=>({kind:'surface',target:1,anchor,data})
 assert.throws(()=>mountImportedSurfaceMaterials(instance,entity,{bindings:[link('material:0'),link('material:99')]},never),/indisponível/)
 assert.throws(()=>mountImportedSurfaceMaterials(instance,entity,{bindings:[link('material:0'),link('material:0')]},never),/repetido/)
 assert.throws(()=>mountImportedSurfaceMaterials(instance,{...entity,wind:true},{bindings:[link('material:0')]},never),/estática/)
 assert.equal(calls,0);assert.deepEqual(meshes(instance.root).map(n=>n.material),before.map(n=>n.material))
 const pool=surfacePool({budgetBytes:surfaceBytes(1)})
 try{
  assert.throws(()=>mountImportedSurfaceMaterials(instance,entity,{bindings:[link('material:0'),link('material:1',r2)]},pool),/Orçamento/)
  assert.equal(pool.stats.bytes,0);assert.deepEqual(meshes(instance.root).map(n=>n.material),before.map(n=>n.material))
  const owned=mountImportedSurfaceMaterials(instance,entity,{bindings:[link('material:0'),link('material:1')]},pool)
  assert.equal(pool.stats.materials,1);assert.equal(meshes(instance.root)[0].material,meshes(instance.root)[1].material)
  owned.dispose();owned.dispose();assert.equal(pool.stats.bytes,0);assert.deepEqual(meshes(instance.root).map(n=>n.material),before.map(n=>n.material));assertDonorUnchanged(f.model,before)
 }finally{pool.dispose()}
})
test('actual rebuild catch releases only newly-owned imported leases when later scene step fails',async()=>{
 const f=await fixture(),doc=f.doc;f.bind(doc,1,'material:0','terra');f.admit(doc)
 const pool=surfacePool({budgetBytes:surfaceBytes(1)*2}),h=host(f,doc,pool)
 try{
  assert.throws(()=>h.rebuild(),/later native scene failure/)
  assert.equal(pool.stats.bytes,0);assert.equal(h.visuals.has(1),false)
  assert.equal(h.visuals.has(2),true);assert.equal(h.objects.children.length,1)
  assert.deepEqual(meshes(h.visuals.get(2).root).map(n=>n.material),meshes(f.model).map(n=>n.material))
 }finally{pool.dispose()}
})
test('actual rebuild recovers prior imported lease when next GLB exceeds pool budget',async()=>{
 const f=await fixture(),doc=f.doc;f.bind(doc,1,'material:0','terra');f.bind(doc,2,'material:0','vidro',r2);f.admit(doc)
 const before=snapshot(f.model),pool=surfacePool({budgetBytes:surfaceBytes(1)}),h=host(f,doc,pool)
 try{
  assert.throws(()=>h.rebuild(),/Orçamento/)
  assert.equal(pool.stats.bytes,0);assert.equal(h.visuals.size,0);assert.equal(h.objects.children.length,0)
  assertDonorUnchanged(f.model,before)
 }finally{pool.dispose()}
})
test('actual serializer, HTML embedded document and reopened native asset consume same slot plan without altering model bytes',async()=>{
 const f=await fixture();f.bind(f.doc,1,'material:1','vidro',r2);f.admit(f.doc)
 const h=history(f.doc,{load:f.admit,validate:f.admit})
 const labSource=readFileSync(new URL('../studio/lab.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
 const serializer=labSource.slice(labSource.indexOf('  function serializeWorld('),labSource.indexOf('  const saveWorld ='))
 const text=Function('edits','validate','assets','requireOperationModelBindings','operationAssets','campaignData','checkCampaign','campaignWorld','encode',serializer+'\nreturn serializeWorld')(
 h,validate,f.assets,requireOperationModelBindings,createOperationAssetResolver(id=>f.assets.get(id)),campaignData,checkCampaign,campaignWorld,bytes=>Buffer.from(bytes).toString('base64'))(true)
 const html=publishedGameHtml({document:text,style:'/* proof */',runtime:'/* proof */',licenses:''})
 const {models,...doc}=JSON.parse(html.match(/id="travessia-world">([^<]*)<\/script>/)[1]);assert.deepEqual(doc,h.document)
 const bytes=Uint8Array.from(Buffer.from(models['glb-1'],'base64'));assert.deepEqual(bytes,f.assets.get('glb-1').bytes)
 const model=await loadGLB(bytes.buffer),assets=new Map([['glb-1',{model,bytes}]])
 validate(doc,assets);checkModels(doc,id=>assets.get(id)?.model)
 const pool=surfacePool({budgetBytes:surfaceBytes(1)}),runtime=host({...f,assets},doc,pool)
 try{
  runtime.put(doc.entities[0],null,terrain);runtime.put(doc.entities[1],null,terrain)
  const a=meshes(runtime.visuals.get(1).root),b=meshes(runtime.visuals.get(2).root),original=meshes(model)
  assert.equal(a[0].material,original[0].material);assert.notEqual(a[1].material,original[1].material)
  assert.equal(a[1].material.opacity,r2.opacity);assert.equal(b[1].material,original[1].material)
  for(const visual of runtime.visuals.values())runtime.removeObj(visual)
  assert.equal(pool.stats.bytes,0)
 }finally{pool.dispose()}
})
