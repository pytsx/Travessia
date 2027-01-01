import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {document,makeGLB,triangle} from './fixtures/studio-glb.mjs'
import {loadGLB,instantiateModel,modelSurfaceSlots} from '@travessia/engine/assets'
import {blank,validate} from '../studio/world.js'
import {history} from '../studio/history.js'
import {applySurfaceSelection,removeImportedSurfaceSelection,materialAsset} from '../studio/material-library.js'
import {compileLibrary,checkModels,saveRecipe,bindRecipe} from '../studio/authoring/library.js'
import {studioAssetAdmission} from '../studio/asset-admission.js'
import {publishedGameHtml} from '../studio/published-game-shell.js'
import ember from '../studio/vfx/ember.json' with {type:'json'}
import {campaignData,campaignWorld,checkCampaign} from '../studio/campaign.js'
import {requireOperationModelBindings,createOperationAssetResolver} from '../studio/operation-model-capabilities.js'
const entry=materialAsset('dry-loam'),recipe=entry.recipe
const entity=(id,asset='glb-1')=>({id,kind:'glb',asset,solid:true,x:id%20,y:0,z:5,yaw:0,scale:1})
function buffer({uv=true,one=false}={}){
 const d=document(),uvs=new Float32Array([0,0,1,0,0,1]),normals=new Float32Array([0,0,1,0,0,1,0,0,1])
 const bytes=new Uint8Array(triangle.byteLength+uvs.byteLength+normals.byteLength);bytes.set(new Uint8Array(triangle.buffer));bytes.set(new Uint8Array(uvs.buffer),triangle.byteLength);bytes.set(new Uint8Array(normals.buffer),triangle.byteLength+uvs.byteLength)
 d.buffers[0].byteLength=bytes.length
 d.bufferViews.push({buffer:0,byteOffset:triangle.byteLength,byteLength:uvs.byteLength},{buffer:0,byteOffset:triangle.byteLength+uvs.byteLength,byteLength:normals.byteLength})
 d.accessors.push({bufferView:1,componentType:5126,count:3,type:'VEC2'},{bufferView:2,componentType:5126,count:3,type:'VEC3'})
 const attrs={POSITION:0,NORMAL:2,...(uv?{TEXCOORD_0:1}:{})}
 d.nodes[0].name='SlotSocket'
 d.materials=[{name:'A',pbrMetallicRoughness:{baseColorFactor:[.2,.4,.6,1]}},{name:'B',pbrMetallicRoughness:{baseColorFactor:[.7,.1,.4,1]}}]
 d.meshes[0].primitives=[{attributes:attrs,material:0},...one?[]:[{attributes:attrs,material:1},{attributes:attrs}]]
 return makeGLB(d,bytes)
}
async function fixture(){
 const raw=buffer(),bad=buffer({uv:false}),single=buffer({one:true})
 const assets=new Map([['glb-1',{model:await loadGLB(raw),bytes:new Uint8Array(raw)}],['glb-2',{model:await loadGLB(bad),bytes:new Uint8Array(bad)}],['glb-3',{model:await loadGLB(single),bytes:new Uint8Array(single)}]])
 const modelFor=id=>assets.get(id)?.model,doc={...blank(),entities:[entity(1),entity(2),entity(3,'glb-2'),entity(4,'glb-3')]}
 const admit=d=>{validate(d,assets);checkModels(d,modelFor);return d}
 const apply=(d,key,id,slot,data=recipe)=>applySurfaceSelection(d,key,data,id,{slot,modelFor})
 const h=history(doc,{load:admit,validate:admit})
 return {assets,modelFor,doc,admit,apply,h}
}
const links=d=>d.studioRecipes?.links??[]
const meshMaterials=root=>{const out=[];root.traverse(o=>{if(o.isMesh)out.push(o.material)});return out}
test('explicit imported material slots bind independently, replace/remove only target-slot, ordinary donor remains unchanged',async()=>{
 const f=await fixture(),original=f.h.document,source=f.modelFor('glb-1'),donor=meshMaterials(source)
 f.h.edit(d=>f.apply(d,'terra',1,'material:0'))
 f.h.edit(d=>f.apply(d,'pedra',1,'material:1'))
 f.h.edit(d=>f.apply(d,'terra',2,'material:0'))
 f.h.edit(d=>f.apply(d,'padrao',1,'primitive:0:2'))
 const independent=f.h.document
 assert.equal(links(independent).length,4)
 assert.deepEqual(compileLibrary(independent).bindings.map(b=>[b.target,b.anchor,b.key]),[[1,'material:0','terra'],[1,'material:1','pedra'],[2,'material:0','terra'],[1,'primitive:0:2','padrao']])
 checkModels(independent,f.modelFor)
 f.h.edit(d=>f.apply(d,'novo',1,'material:0'))
 assert.deepEqual(links(f.h.document).map(b=>[b.target,b.anchor,b.key]),[[1,'material:1','pedra'],[2,'material:0','terra'],[1,'primitive:0:2','padrao'],[1,'material:0','novo']])
 const replaced=f.h.document
 f.h.edit(d=>assert.equal(removeImportedSurfaceSelection(d,1,'material:1'),true))
 assert.equal(links(f.h.document).length,3);assert.ok(f.h.document.studioRecipes.items.some(i=>i.key==='pedra'))
 assert.equal(removeImportedSurfaceSelection(f.h.document,1,'material:1'),false)
 f.h.undo();assert.deepEqual(f.h.document,replaced);f.h.undo();assert.deepEqual(f.h.document,independent);f.h.redo();assert.deepEqual(f.h.document,replaced)
 assert.deepEqual(meshMaterials(source),donor);assert.deepEqual(meshMaterials(instantiateModel(source).root),donor)
 assert.deepEqual(original,f.doc)
})
test('invalid root, unavailable or non-UV slots and wrong asset ownership reject with no partial recipe or history',async()=>{
 const f=await fixture(),before=f.h.document
 for(const [id,slot] of [[1,undefined],[1,'root'],[1,'material:01'],[1,'material:404'],[3,'material:0'],[4,'material:1']]){
  const copy=structuredClone(before);assert.throws(()=>f.apply(copy,'terra',id,slot));assert.deepEqual(copy,before)
  assert.throws(()=>f.h.edit(d=>f.apply(d,'terra',id,slot)));assert.deepEqual(f.h.document,before)
 }
 const copy=structuredClone(before);assert.throws(()=>f.apply(copy,'invalid key',1,'material:0'));assert.deepEqual(copy,before)
 assert.throws(()=>applySurfaceSelection(copy,'terra',recipe,1,{slot:'material:0',modelFor:()=>undefined}));assert.deepEqual(copy,before)
 const windy=structuredClone(before);windy.entities[0].wind=true;const untouched=structuredClone(windy);assert.throws(()=>f.apply(windy,'terra',1,'material:0'));assert.deepEqual(windy,untouched)
 f.h.edit(d=>f.apply(d,'terra',1,'material:1'));const committed=f.h.document
 assert.throws(()=>f.h.edit(d=>{d.entities[0].asset='glb-3'}),/indisponível/)
 assert.deepEqual(f.h.document,committed)
 const forged=structuredClone(committed);forged.studioRecipes.links.push({...forged.studioRecipes.links[0]})
 assert.throws(()=>compileLibrary(forged),/Já existe/)
 const root=structuredClone(committed);root.studioRecipes.links[0].anchor='root';assert.throws(()=>compileLibrary(root))
 const unavailable=structuredClone(committed);unavailable.studioRecipes.links[0].anchor='material:404';assert.doesNotThrow(()=>compileLibrary(unavailable));assert.throws(()=>checkModels(unavailable,f.modelFor))
})
test('the same 12 material, 48 link and 48 recipe budgets remain atomic for native GLB slots',async()=>{
 const f=await fixture(),d={...blank(),entities:Array.from({length:17},(_,i)=>entity(i+1))}
 for(let i=1;i<=12;i++)f.apply(d,'mat'+i,i,'material:0')
 const before=structuredClone(d);assert.throws(()=>f.apply(d,'mat13',13,'material:0'),/12 materiais/);assert.deepEqual(d,before)
 const many={...blank(),entities:d.entities}
 for(let i=1;i<=16;i++)for(const slot of ['material:0','material:1','primitive:0:2'])f.apply(many,'shared',i,slot)
 assert.equal(links(many).length,48);const full=structuredClone(many)
 assert.throws(()=>f.apply(many,'shared',17,'material:0'),/48 receitas/);assert.deepEqual(many,full)
 const catalogue={...blank(),entities:[entity(1)]}
 for(let i=0;i<48;i++)saveRecipe(catalogue,'surface','unused'+i,recipe)
 const fullRecipes=structuredClone(catalogue);assert.throws(()=>f.apply(catalogue,'newkey',1,'material:0'),/48 receitas/);assert.deepEqual(catalogue,fullRecipes)
})
test('real Lab serializer and offline HTML keep per-slot links and exact asset bytes, remapped import resolves native slots',async()=>{
 const f=await fixture()
 f.h.edit(d=>{f.apply(d,'terra',1,'material:0');f.apply(d,'pedra',1,'material:1');f.apply(d,'terra',2,'primitive:0:2')})
 const saved=f.h.document,source=readFileSync(new URL('../studio/lab.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
 const serializer=source.slice(source.indexOf('  function serializeWorld('),source.indexOf('  const saveWorld ='))
 const encode=bytes=>Buffer.from(bytes).toString('base64')
 const text=Function('edits','validate','assets','requireOperationModelBindings','operationAssets','campaignData','checkCampaign','campaignWorld','encode',serializer+'\nreturn serializeWorld')(
 f.h,validate,f.assets,requireOperationModelBindings,createOperationAssetResolver(id=>f.assets.get(id)),campaignData,checkCampaign,campaignWorld,encode)(true)
 const html=publishedGameHtml({document:text,style:'/* proof */',runtime:'/* proof */',licenses:''})
 const {models,...world}=JSON.parse(html.match(/id="travessia-world">([^<]*)<\/script>/)[1])
 assert.deepEqual(world,saved);assert.equal(models['glb-1'],encode(f.assets.get('glb-1').bytes))
 const remapped=new Map(),batch=studioAssetAdmission({assets:remapped,assetId:30,assetBytes:0,limit:12*1024*1024,loadModel:loadGLB,disposeModel(){}})
 const incoming=new Map()
 for(const id of Object.keys(models))incoming.set(id,await batch.admit(Uint8Array.from(Buffer.from(models[id],'base64')),id))
 checkModels(world,id=>incoming.get(id)?.model)
 for(const e of world.entities)e.asset=incoming.get(e.asset).id
 batch.commit()
 validate(world,remapped);checkModels(world,id=>remapped.get(id)?.model)
 assert.deepEqual(links(world),links(saved));assert.notEqual(world.entities[0].asset,saved.entities[0].asset)
 assert.deepEqual(modelSurfaceSlots(remapped.get(world.entities[0].asset).model),modelSurfaceSlots(f.assets.get('glb-1').model))
})
test('primitive root replacement, unrelated VFX recipe shape and generic bind guard retain existing behavior',async()=>{
 const f=await fixture(),d={...blank(),entities:[{id:1,kind:'block',solid:true,x:0,y:0,z:0,scale:1,yaw:0},entity(2)]}
 applySurfaceSelection(d,'old',recipe,1);applySurfaceSelection(d,'new',recipe,1)
 assert.deepEqual(links(d),[{key:'new',target:1,anchor:'root',loop:false}])
 f.apply(d,'new',2,'material:0');assert.equal(links(d).length,2)
 assert.throws(()=>bindRecipe(d,'new',2,'root'))
 assert.equal(links(d).length,2)
 const fx=structuredClone(ember);fx.components[0].socket='SlotSocket'
 saveRecipe(d,'vfx','glb-effect',fx);bindRecipe(d,'glb-effect',2)
 assert.doesNotThrow(()=>checkModels(d,f.modelFor))
 const broken=structuredClone(d);broken.studioRecipes.items.find(i=>i.key==='glb-effect').data.components[0].socket='NoSuchSocket';assert.throws(()=>checkModels(broken,f.modelFor),/Vínculo ausente/)
 const before=structuredClone(d);assert.throws(()=>applySurfaceSelection(d,'new',recipe,1,{slot:'material:0',modelFor:f.modelFor}));assert.deepEqual(d,before)
})
