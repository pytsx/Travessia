import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from '@travessia/engine/three'
import {loadGLB,instantiateModel,modelSurfaceSlots,modelSurfaceSlotAt} from '@travessia/engine/assets'
import {document,makeGLB,triangle} from './fixtures/studio-glb.mjs'
import {blank,validate} from '../studio/world.js'
import {sceneAction} from '../studio/authoring/scene-actions.js'
import {checkModels,saveRecipe,bindRecipe} from '../studio/authoring/library.js'
import {materialAsset} from '../studio/material-library.js'
import {history} from '../studio/history.js'

function buffer(){
 const d=document(),uv=new Float32Array([0,0,1,0,0,1]),normal=new Float32Array([0,0,1,0,0,1,0,0,1])
 const bytes=new Uint8Array(triangle.byteLength+uv.byteLength+normal.byteLength)
 bytes.set(new Uint8Array(triangle.buffer));bytes.set(new Uint8Array(uv.buffer),triangle.byteLength);bytes.set(new Uint8Array(normal.buffer),triangle.byteLength+uv.byteLength)
 d.buffers[0].byteLength=bytes.length
 d.bufferViews.push({buffer:0,byteOffset:triangle.byteLength,byteLength:uv.byteLength},{buffer:0,byteOffset:triangle.byteLength+uv.byteLength,byteLength:normal.byteLength})
 d.accessors.push({bufferView:1,componentType:5126,count:3,type:'VEC2'},{bufferView:2,componentType:5126,count:3,type:'VEC3'})
 d.materials=[{name:'A'},{name:'B'}]
 d.meshes=[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1,NORMAL:2},material:0}]},{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1,NORMAL:2},material:1}]}]
 d.nodes=[{mesh:0},{mesh:1,translation:[3,0,0]}];d.scenes=[{nodes:[0,1]}]
 return makeGLB(d,bytes)
}
const entity=(id,asset='glb-1')=>({id,kind:'glb',asset,solid:true,x:id,y:0,z:5,yaw:0,scale:1})
async function fixture(){
 const bytes=new Uint8Array(buffer()),model=await loadGLB(bytes.buffer),assets=new Map([['glb-1',{model,bytes}],['glb-2',{model:await loadGLB(bytes.buffer),bytes}]])
 const modelFor=id=>assets.get(id)?.model,doc={...blank(),entities:[entity(1),entity(2),entity(3,'glb-2')]}
 const admit=d=>{validate(d,assets);checkModels(d,modelFor);return d}
 return {doc,assets,model,modelFor,admit,act:(d,a,id=1)=>sceneAction(d,a,id,undefined,modelFor)}
}
const action=(patch={})=>({type:'material',target:1,asset:'glb-1',slot:'material:0',key:'dry-loam',...patch})
const links=d=>d.studioRecipes?.links??[]
test('real native ray identifies exact visual instance and primitive slot, with unchanged ground/object modes',async()=>{
 const f=await fixture(),source=readFileSync(new URL('../studio/viewport.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
 const start=source.indexOf('  function pick(event, mode)'),end=source.indexOf('  let grab',start)
 const objects=new T.Group(),visuals=new Map(),canvas={getBoundingClientRect:()=>({left:0,top:0,width:1000,height:1000})}
 const cam=new T.OrthographicCamera(-2,14,6,-4,.1,100);cam.position.set(0,0,10);cam.updateProjectionMatrix();cam.updateMatrixWorld()
 const first=instantiateModel(f.model),second=instantiateModel(f.model)
 for(const [id,instance,x] of [[1,first,0],[2,second,7]]){
  const root=new T.Group();root.userData.id=id;root.position.x=x;root.add(instance.root);objects.add(root)
  visuals.set(id,{root,importedModel:{root:instance.root,asset:'glb-1',wind:false}})
 }
 objects.updateMatrixWorld(true)
 const ground={kind:'ground'},h=Function('canvas','mouse','ray','cam','objects','visuals','pickGround','modelSurfaceSlotAt','modelSurfaceSlots',source.slice(start,end)+'\nreturn {pick,surfaceSlots}')(
  canvas,new T.Vector2(),new T.Raycaster(),cam,objects,visuals,()=>ground,modelSurfaceSlotAt,modelSurfaceSlots)
 const event=(x,y=.06)=>{const p=new T.Vector3(x,y,0).project(cam);return {clientX:(p.x+1)*500,clientY:(1-p.y)*500}}
 for(const [id,x,slot] of [[1,-.44,'material:0'],[1,.16,'material:1'],[2,6.56,'material:0'],[2,7.16,'material:1']]){
  assert.equal(h.pick(event(x),'object'),id)
  const detail=h.pick(event(x),'detail')
  assert.deepEqual([detail.id,detail.asset,detail.slot.id,detail.slot.eligible],[id,'glb-1',slot,true])
  assert.ok(Object.isFrozen(detail.slot))
 }
 assert.equal(h.pick(event(-.44),'ground'),ground);assert.equal(h.pick(event(-1),'detail'),undefined)
 assert.deepEqual(h.surfaceSlots(9),[]);assert.deepEqual(h.surfaceSlots(1).map(s=>s.id),['material:0','material:1'])
 visuals.get(1).importedModel.wind=true
 assert.equal(h.pick(event(-.44),'detail').slot.eligible,false);assert.equal(h.surfaceSlots(1).every(s=>!s.eligible),true)
 visuals.get(1).root.visible=false
 assert.equal(h.pick(event(-.44),'object'),undefined);assert.equal(h.pick(event(-.44),'detail'),undefined)
})
test('explicit scene command changes only targeted native slot; verifies owner, stale asset, restore and history',async()=>{
 const f=await fixture(),original=structuredClone(f.doc),h=history(f.doc,{load:f.admit,validate:f.admit})
 h.edit(d=>assert.equal(f.act(d,action()),true));h.edit(d=>f.act(d,action({slot:'material:1',key:'smoked-glass'})))
 h.edit(d=>f.act(d,action({target:2}),2))
 const saved=h.document;assert.deepEqual(links(saved).map(l=>[l.target,l.anchor]),[[1,'material:0'],[1,'material:1'],[2,'material:0']])
 const same=structuredClone(saved);assert.equal(f.act(same,action()),false);assert.deepEqual(same,saved)
 for(const bad of [action({target:2}),action({asset:'glb-2'}),action({slot:'material:88'}),action({slot:'root'}),action({key:'invalid'}),action({target:'1'}),action({type:'restore-imported-material',asset:'glb-2'})]){
  const d=structuredClone(saved);assert.throws(()=>f.act(d,bad));assert.deepEqual(d,saved)
 }
 assert.throws(()=>f.act(structuredClone(saved),action(),2));assert.throws(()=>sceneAction(structuredClone(saved),action(),1))
 h.edit(d=>assert.equal(f.act(d,action({type:'restore-imported-material'})),true))
 const restored=h.document;assert.deepEqual(links(restored).map(l=>[l.target,l.anchor]),[[1,'material:1'],[2,'material:0']])
 const no=structuredClone(restored);assert.equal(f.act(no,action({type:'restore-imported-material'})),false);assert.deepEqual(no,restored)
 h.undo();assert.deepEqual(h.document,saved);h.redo();assert.deepEqual(h.document,restored)
 assert.deepEqual(history(JSON.parse(JSON.stringify(saved)),{load:f.admit,validate:f.admit}).document,saved)
 assert.deepEqual(f.doc,original)
})
test('explicit material command respects library budget atomically, and primitive path remains root-only',async()=>{
 const f=await fixture(),doc={...blank(),entities:Array.from({length:13},(_,i)=>entity(i+1))}
 for(let i=1;i<=12;i++){
  saveRecipe(doc,'surface','mat'+i,materialAsset('smoked-glass').recipe)
  bindRecipe(doc,'mat'+i,i,'material:0',false)
 }
 const original=structuredClone(doc)
 assert.throws(()=>f.act(doc,action({target:13}),13),/12 materiais/);assert.deepEqual(doc,original)
 const primitive={...blank(),entities:[{id:1,kind:'block',x:0,y:0,z:0,yaw:0,scale:1,solid:true}]}
 sceneAction(primitive,{type:'material',key:'dry-loam'},1)
 assert.deepEqual(links(primitive).map(l=>[l.target,l.anchor]),[[1,'root']])
 const before=structuredClone(primitive)
 assert.throws(()=>f.act(primitive,action()));assert.deepEqual(primitive,before)
})
