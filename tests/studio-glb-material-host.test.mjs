import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {loadGLB,instantiateModel,modelSurfaceSlots,modelSurfaceSlotAt} from '@travessia/engine/assets'
import {surfacePool,surfaceBytes} from '@travessia/engine/pbr-surfaces'
import {territory} from '@travessia/engine/living-environment'
import {blank,validate} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {history} from '../studio/history.js'
import {sceneAction} from '../studio/authoring/scene-actions.js'
import {checkModels,saveRecipe,bindRecipe} from '../studio/authoring/library.js'
import {materialAsset} from '../studio/material-library.js'
import {createOperationAssetResolver,requireOperationModelBindings} from '../studio/operation-model-capabilities.js'
import {document,makeGLB,triangle} from './fixtures/studio-glb.mjs'
const source=path=>readFileSync(new URL(path,import.meta.url),'utf8').replace(/\r\n/g,'\n')
const cut=(s,a,b)=>{const start=s.indexOf(a),end=s.indexOf(b,start);assert.ok(start>=0&&end>start);return s.slice(start,end)}
const lab=source('../studio/lab.js'),viewport=source('../studio/viewport.js')
const change=cut(lab,'  const change = editor ? (fn, id = selected) => {','  function transformSelection')
const guard=cut(lab,'    const guard=fn=>','    const placeable=')
const helper=cut(lab,'    const modelFor=id=>assets.get(id)?.model','    const {port,notify}=workspacePort')
const handler=cut(lab,'      sceneAction:guard(async(stamp,action)=>{','      placeAt:guard')
const hit=cut(lab,'      hit:guard((clientX,clientY)=>{','      insertAt:guard')
const slotView=cut(viewport,'  function surfaceSlots(id,expectedAsset){','  let grab')
const leaseView=cut(viewport,'    prepareImportedSurfaceMaterial(recipe){','    startPosePreview(id,action){')
function bytes(name){
 const d=document(),uv=new Float32Array([0,0,1,0,0,1]),normal=new Float32Array([0,0,1,0,0,1,0,0,1])
 const raw=new Uint8Array(triangle.byteLength+uv.byteLength+normal.byteLength)
 raw.set(new Uint8Array(triangle.buffer));raw.set(new Uint8Array(uv.buffer),triangle.byteLength);raw.set(new Uint8Array(normal.buffer),triangle.byteLength+uv.byteLength)
 d.buffers[0].byteLength=raw.length;d.bufferViews.push({buffer:0,byteOffset:triangle.byteLength,byteLength:uv.byteLength},{buffer:0,byteOffset:triangle.byteLength+uv.byteLength,byteLength:normal.byteLength})
 d.accessors.push({bufferView:1,componentType:5126,count:3,type:'VEC2'},{bufferView:2,componentType:5126,count:3,type:'VEC3'})
 d.materials=[{name:name+' A'},{name:name+' B'}]
 d.meshes[0].primitives=d.materials.map((m,i)=>({attributes:{POSITION:0,NORMAL:2,TEXCOORD_0:1},material:i}))
 return makeGLB(d,raw)
}
const action=(patch={})=>({type:'material',target:1,asset:'glb-1',slot:'material:0',key:'dry-loam',...patch})
const restore=()=>({type:'restore-imported-material',target:1,asset:'glb-1',slot:'material:0'})
const links=d=>d.studioRecipes?.links??[]
const entity=(id,asset='glb-1')=>({id,kind:'glb',asset,solid:false,x:id%10,y:0,z:5,yaw:0,scale:1})
async function fixture({count=2,budget=surfaceBytes(1)*2,setup=null}={}){
 const rawA=bytes('Primeiro'),rawB=bytes('Segundo'),assets=new Map([['glb-1',{model:await loadGLB(rawA),bytes:new Uint8Array(rawA)}],['glb-2',{model:await loadGLB(rawB),bytes:new Uint8Array(rawB)}]])
 const modelFor=id=>assets.get(id)?.model,operationAssets=createOperationAssetResolver(id=>assets.get(id))
 const rigid={id:100,kind:'block',solid:true,dynamic:true,x:-4,y:0,z:-4,yaw:0,scale:.25,rigidProperties:{version:1,mass:4,fluid:{version:1,dragCoefficient:.8}}}
 const doc={...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},ecology:territory(42),entities:[...Array.from({length:count},(_,i)=>entity(i+1)),rigid]}
 setup?.(doc);const admit=d=>{validate(d,assets);checkModels(d,modelFor);return d}
 const edits=history(doc,{load:admit,validate:admit}),materials=surfacePool({budgetBytes:budget}),visuals=new Map()
 function visual(id,asset){visuals.get(id)?.instance.dispose?.();const instance=instantiateModel(modelFor(asset));visuals.set(id,{importedModel:{asset,root:instance.root,wind:false},instance});return instance.root}
 visual(1,'glb-1');visual(2,'glb-1')
 const view=Function('materials','visuals','modelSurfaceSlots',slotView+'\nreturn {surfaceSlots,'+leaseView+'}')(materials,visuals,modelSurfaceSlots)
 const actualPrepare=view.prepareImportedSurfaceMaterial
 let detail,handle=false,prepares=0,releases=0,afterPrepare=null,releaseFailure=null
 view.prepareImportedSurfaceMaterial=recipe=>{
  prepares++;const release=actualPrepare(recipe)
  afterPrepare?.()
  return ()=>{releases++;release();if(releaseFailure)throw releaseFailure}
 }
 view.pick=(event,mode)=>{assert.equal(mode,'detail');return detail}
 view.overHandle=()=>handle
 const owner=Function('edits','view','assets','operationAssets','validate','checkModels','requireOperationModelBindings','sceneAction',
  [
  "let doc=edits.document,revision=5,selected=1,allowed=true,active=true,transforming=false,refreshFault=null,refreshHook=null,changes=0",
  "const group=new Set(),posePreview={blocked:false},editor=true,editAllowed=()=>allowed,available=()=>active,endPosePreview=()=>{}",
  "const messages=[],authorPorts={sceneAction},status=(text,error=false)=>messages.push({text,error}),groundPoint=()=>({x:1,z:2})",
  "const collectionOperation=fn=>fn()",
  "function refresh(){doc=edits.document;changes++;refreshHook?.();if(refreshFault)throw refreshFault}",
  change,guard,helper,
  "const handlers={"+handler+hit+"}",
  "return {handlers,messages,state:()=>({revision,selected,changes}),select:v=>selected=v,advance:()=>revision++,mode:v=>allowed=v,active:v=>active=v,group,refreshFault:v=>refreshFault=v,refreshHook:v=>refreshHook=v,undo(){edits.undo();doc=edits.document;revision++},redo(){edits.redo();doc=edits.document;revision++}}"
  ].join('\n'))(edits,view,assets,operationAssets,validate,checkModels,requireOperationModelBindings,sceneAction)
 function detailFor(id,asset,slotId){
  const instance=instantiateModel(modelFor(asset)),root=instance.root,meshes=[]
  root.traverse(m=>{if(m.isMesh)meshes.push(m)})
  const m=meshes.find(mesh=>modelSurfaceSlotAt(root,mesh)?.id===slotId)
  detail={id,asset,slot:modelSurfaceSlotAt(root,m)}
  instance.dispose?.()
 }
 return {doc,edits,materials,view,visual,owner,handlers:owner.handlers,act:(request=action(),stamp=owner.state().revision)=>owner.handlers.sceneAction(stamp,request),
  detailFor,detail:v=>detail=v,handle:v=>handle=v,afterPrepare:fn=>afterPrepare=fn,releaseFailure:v=>releaseFailure=v,
  counts:()=>({prepares,releases}),dispose(){for(const item of visuals.values())item.instance.dispose?.();materials.dispose()}}
}
test('actual host route stages per-slot edit once, borrows real pool through refresh, preserves R34/territory and no-op/restore/history',async()=>{
 const f=await fixture()
 try{
  const original=f.edits.document
  f.owner.refreshHook(()=>assert.equal(f.materials.stats.materials,1))
  assert.equal(await f.act(),true);const first=f.edits.document
  assert.deepEqual(f.owner.state(),{revision:6,selected:1,changes:1});assert.deepEqual(f.counts(),{prepares:1,releases:1});assert.equal(f.materials.stats.bytes,0)
  assert.deepEqual(links(first).map(l=>[l.target,l.anchor]),[[1,'material:0']]);assert.deepEqual(first.entities,original.entities);assert.deepEqual(first.ecology,original.ecology);assert.deepEqual(first.environment,original.environment)
  assert.equal(await f.act(action({slot:'material:1',key:'smoked-glass'})),true);const both=f.edits.document
  f.owner.undo();assert.deepEqual(f.edits.document,first);assert.equal(f.edits.canRedo,true)
  const revision=f.owner.state().revision,counts=f.counts();assert.equal(await f.act(),false);assert.equal(f.owner.state().revision,revision);assert.deepEqual(f.counts(),counts);assert.equal(f.edits.canRedo,true)
  f.owner.redo();assert.deepEqual(f.edits.document,both)
  f.owner.refreshHook(()=>assert.equal(f.materials.stats.bytes,0))
  assert.equal(await f.act(restore()),true);const restored=f.edits.document
  assert.deepEqual(links(restored).map(l=>[l.target,l.anchor]),[[1,'material:1']]);assert.equal(await f.act(restore()),false)
  f.owner.undo();assert.deepEqual(f.edits.document,both);f.owner.redo();assert.deepEqual(f.edits.document,restored)
 }finally{f.dispose()}
})
test('stale selection/revision/asset/group, invalid/native slot, malformed action and budget reject without history or lease',async()=>{
 const f=await fixture({budget:surfaceBytes(1)})
 try{
  const initial=f.edits.document
  for(const [a,stamp] of [[action(),4],[action({asset:'glb-2'}),5]]){
   assert.equal(await f.act(a,stamp),false);assert.deepEqual(f.edits.document,initial)
  }
  f.owner.group.add(2);assert.equal(await f.act(),false);f.owner.group.clear()
  f.owner.mode(false);assert.equal(await f.act(),false);f.owner.mode(true)
  f.owner.active(false);assert.equal(await f.act(),undefined);f.owner.active(true)
  for(const bad of [action({target:2}),action({slot:'material:400'}),action({slot:'root'}),action({key:'invalid'}),action({other:true}),{type:'material',key:'dry-loam'}]){
   await assert.rejects(f.act(bad));assert.deepEqual(f.edits.document,initial)
  }
  assert.equal(f.edits.canUndo,false);assert.deepEqual(f.counts(),{prepares:0,releases:0})
  const prior=f.materials.acquire(materialAsset('smoked-glass').recipe,1)
  await assert.rejects(f.act(),/Orçamento/);assert.deepEqual(f.edits.document,initial);assert.equal(f.edits.canUndo,false);assert.equal(f.materials.stats.materials,1);prior.release()
  f.afterPrepare(()=>f.owner.advance());assert.equal(await f.act(),false);assert.equal(f.materials.stats.bytes,0);assert.deepEqual(f.edits.document,initial)
  assert.deepEqual(f.counts(),{prepares:2,releases:1})
 }finally{f.dispose()}
})
test('actual host distinguishes committed preview/cleanup failure from precommit denial and retains exact undo',async()=>{
 const f=await fixture()
 try{
  const initial=f.edits.document
  f.owner.refreshFault(new Error('renderer preparation fault'))
  await assert.rejects(f.act(),/Material gravado; prévia falhou.*renderer preparation fault/)
  assert.equal(f.edits.canUndo,true);assert.equal(links(f.edits.document).length,1);assert.equal(f.materials.stats.bytes,0);assert.equal(f.owner.messages.at(-1).error,true)
  f.owner.refreshFault(null);f.owner.undo();assert.deepEqual(f.edits.document,initial)
  f.releaseFailure(new Error('retirement failure'))
  await assert.rejects(f.act(),/Material gravado; Falha ao liberar.*retirement failure/)
  assert.equal(links(f.edits.document).length,1);assert.equal(f.materials.stats.bytes,0);assert.equal(f.owner.messages.at(-1).error,true)
 }finally{f.dispose()}
})
test('read-only host hit and fallback deny stale visual asset sharing native slot indices; exact legitimate asset and bound slot only',async()=>{
 const f=await fixture()
 try{
  const initial=f.edits.document
  f.detailFor(1,'glb-1','material:0')
  const h=f.handlers.hit(10,20);assert.deepEqual([h.id,h.at.x,h.at.z,h.surface.id,h.surface.label,h.surface.bound],['1',1,2,'material:0','Primeiro A',false])
  assert.equal(f.handlers.surfaceSlots('2'),null)
  assert.equal(f.handlers.surfaceSlots('1').slots[0].label,'Primeiro A')
  assert.equal(await f.act(),true)
  assert.equal(f.handlers.hit(10,20).surface.bound,true)
  assert.equal(f.handlers.surfaceSlots('1').slots.find(s=>s.id==='material:0').bound,true)
  assert.equal(f.handlers.surfaceSlots('1').slots.find(s=>s.id==='material:1').bound,false)
  f.visual(1,'glb-2');f.detailFor(1,'glb-2','material:0')
  assert.equal(f.handlers.hit(10,20).surface,null)
  assert.deepEqual(f.handlers.surfaceSlots('1').slots,[])
  assert.equal(f.view.surfaceSlots(1)[0].label,'Segundo A')
  assert.equal(f.view.surfaceSlots(1,'glb-2')[0].label,'Segundo A')
  assert.deepEqual(f.view.surfaceSlots(1,'glb-1'),[])
  const edited=f.edits.document
  f.detail({id:100});const primitive=f.handlers.hit(10,20)
  assert.equal(primitive.id,'100');assert.equal(Object.hasOwn(primitive,'surface'),false)
  f.detail(undefined);assert.equal(f.handlers.hit(10,20).id,'')
  f.owner.group.add(2);assert.equal(f.handlers.surfaceSlots('1'),null);f.owner.group.clear()
  assert.deepEqual(f.edits.document,edited);assert.equal(f.owner.state().changes,1)
  f.owner.select(100);assert.equal(await f.act({type:'material',key:'dry-loam'}),true)
  assert.ok(links(f.edits.document).some(l=>l.target===100&&l.anchor==='root'));assert.deepEqual(f.edits.document.entities,initial.entities)
 }finally{f.dispose()}
})
test('12-material library budget denies the new slot before acquiring maps, preserves current document and future',async()=>{
 const f=await fixture({count:13,setup:d=>{
  for(let i=1;i<=12;i++){saveRecipe(d,'surface','mat'+i,materialAsset('smoked-glass').recipe);bindRecipe(d,'mat'+i,i,'material:0',false)}
 }})
 try{
  f.owner.select(13);const before=f.edits.document
  await assert.rejects(f.act(action({target:13})),/12 materiais/)
  assert.deepEqual(f.edits.document,before);assert.equal(f.edits.canUndo,false);assert.deepEqual(f.counts(),{prepares:0,releases:0})
 }finally{f.dispose()}
})
