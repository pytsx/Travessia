import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {loadGLB,modelSurfaceSlots,instantiateModel,modelSurfaceSlotMeshes} from '@travessia/engine/assets'
import {surfacePool,surfaceBytes} from '@travessia/engine/pbr-surfaces'
import {blank,validate} from '../studio/world.js'
import {history} from '../studio/history.js'
import {sceneAction} from '../studio/authoring/scene-actions.js'
import {checkModels,compileLibrary} from '../studio/authoring/library.js'
import {materialAsset} from '../studio/material-library.js'
import {sceneStrip} from '../studio/workspace/scene-strip.js'
import {mountImportedSurfaceMaterials} from '../studio/glb-material-presentation.js'
import {publishedGameHtml} from '../studio/published-game-shell.js'
import {document as glbDocument,makeGLB,triangle} from './fixtures/studio-glb.mjs'

const source=path=>readFileSync(new URL(path,import.meta.url),'utf8').replace(/\r\n/g,'\n')
const cut=(s,a,b)=>{const start=s.indexOf(a),end=s.indexOf(b,start);assert.ok(start>=0&&end>start);return s.slice(start,end)}
const direction=cut(source('../studio/workspace/direction.js'),"        if(entity.kind!=='glb')add('materials'","        add('physics'")
const leaseMethod=cut(source('../studio/viewport.js'),'    prepareImportedSurfaceMaterial(recipe){','    startPosePreview(id,action){')
function bytes(count,shared=false){
 const d=glbDocument(),uv=new Float32Array([0,0,1,0,0,1]),normal=new Float32Array([0,0,1,0,0,1,0,0,1])
 const raw=new Uint8Array(triangle.byteLength+uv.byteLength+normal.byteLength)
 raw.set(new Uint8Array(triangle.buffer));raw.set(new Uint8Array(uv.buffer),triangle.byteLength);raw.set(new Uint8Array(normal.buffer),triangle.byteLength+uv.byteLength)
 d.buffers[0].byteLength=raw.length
 d.bufferViews.push({buffer:0,byteOffset:triangle.byteLength,byteLength:uv.byteLength},{buffer:0,byteOffset:triangle.byteLength+uv.byteLength,byteLength:normal.byteLength})
 d.accessors.push({bufferView:1,componentType:5126,count:3,type:'VEC2'},{bufferView:2,componentType:5126,count:3,type:'VEC3'})
 d.materials=Array.from({length:count},()=>({name:'Duplicado'}))
 d.meshes[0].primitives=d.materials.map((m,i)=>({attributes:{POSITION:0,NORMAL:2,TEXCOORD_0:1},material:i}))
 if(shared){
  const attributes={POSITION:0,NORMAL:2,TEXCOORD_0:1}
  d.meshes.push({primitives:[{attributes,material:0}]},{primitives:[{attributes}]})
  d.nodes.push({mesh:1,translation:[0,0,2]},{mesh:2,translation:[0,0,4]},{mesh:2,translation:[0,0,6]})
  d.scenes[0].nodes=d.nodes.map((_,i)=>i)
 }
 return makeGLB(d,raw)
}
class Element{
 constructor(tag,dom){this.tagName=tag;this.ownerDocument=dom;this.children=[];this.dataset={};this.style={};this.attrs={};this.hidden=false;this.disabled=false;this.textContent=''}
 append(...nodes){this.children.push(...nodes)}
 prepend(...nodes){this.children.unshift(...nodes)}
 replaceChildren(...nodes){this.children=[...nodes]}
 setAttribute(k,v){this.attrs[k]=String(v)}
 walk(){return [this,...this.children.flatMap(n=>n.walk())]}
 contains(n){return this.walk().includes(n)}
 querySelector(q){return q==='header b'?this.children.find(n=>n.tagName==='header')?.children.find(n=>n.tagName==='b'):null}
}
async function fixture(count=29,shared=false){
 const raw=bytes(count,shared),model=await loadGLB(raw),assets=new Map([['glb-1',{model,bytes:new Uint8Array(raw)}]])
 const modelFor=id=>assets.get(id)?.model
 const e=id=>({id,kind:'glb',asset:'glb-1',solid:true,x:id,y:0,z:5,yaw:0,scale:1})
 const doc={...blank(),entities:[e(1),e(2)]},admit=d=>{validate(d,assets);checkModels(d,modelFor);return d}
 const h=history(doc,{load:admit,validate:admit})
 const oldDocument=globalThis.document,oldWindow=globalThis.window
 const dom={createElement:tag=>new Element(tag,dom)},root=dom.createElement('div'),view=dom.createElement('div');root.append(view)
 globalThis.document=dom;globalThis.window={addEventListener(){}}
 const state={revision:1,selected:'1',canEdit:true,group:[]},commands=[],slots=modelSurfaceSlots(model)
 let scene='scene-one',defer=null
 const objects=()=>h.document.entities.map(v=>({...v,id:String(v.id)}))
 const api={state,get selected(){return state.selected},objects,catalog:()=>[{material:'dry-loam',name:'Terra'},{material:'smoked-glass',name:'Vidro'}],
  command(type,...args){
   if(type==='outline')return [{id:scene,active:true}]
   if(type==='sceneInfo')return {title:'',steps:[],warnings:[]}
   if(type==='surfaceSlots'){
    assert.equal(args[0],state.selected)
    return {target:Number(args[0]),asset:'glb-1',slots:slots.map(slot=>({...slot,bound:!!h.document.studioRecipes?.links.some(l=>l.target===Number(args[0])&&l.anchor===slot.id)}))}
   }
   if(type==='materialThumbnail')return 'data:image/png;base64,fixture'
   if(type==='sceneAction'){
    commands.push(args)
    const [rev,action]=args
    const run=()=>{
     if(rev!==state.revision||state.group.length||!state.canEdit)return false
     const staged=h.document
     const changed=sceneAction(staged,action,Number(state.selected),undefined,modelFor)
     if(changed!==true)return false
     h.edit(d=>{d.studioRecipes=staged.studioRecipes});state.revision++;return true
    }
    return defer?new Promise(resolve=>{defer(()=>resolve(run()))}):Promise.resolve(run())
   }
   throw Error('unexpected command '+type)
  }}
 const button=(parent,text,glyph,action,key)=>{const n=dom.createElement('button');n.textContent=text;n.dataset.action=key;n.onclick=action;parent.append(n);return n}
 const strip=sceneStrip({api,root,button,view,graph:{}}),panel=view.children[1]
 const find=(k,v)=>panel.walk().find(n=>n.dataset[k]===v)
 const menu=dom.createElement('div')
 function pop(entity,hitInfo={}){
  menu.replaceChildren()
  const add=(key,name,glyph,fn)=>button(menu,name,glyph,fn,key)
  Function('entity','hitInfo','api','strip','menu','add','catalogue',direction)(entity,hitInfo,api,strip,menu,add,()=>{})
  return menu
 }
 return {h,doc,api,state,slots,strip,panel,find,pop,commands,objects,model,assets,
  scene:v=>scene=v,defer:fn=>defer=fn,dispose(){globalThis.document=oldDocument;globalThis.window=oldWindow}}
}
test('real scene-strip and exact direction branch use native clicked slot, one action, duplicate label ID, restore independent donor sibling',async()=>{
 const f=await fixture(2)
 try{
  const owner=f.objects()[0],menu=f.pop(owner,{surface:f.slots[1]})
  const action=menu.walk().find(n=>n.dataset.action==='imported-material')
  assert.match(action.textContent,/Duplicado · material:1/)
  action.onclick();assert.match(f.panel.querySelector('header b').textContent,/material:1/)
  await f.find('surface','dry-loam').onclick()
  const saved=f.h.document;assert.deepEqual(saved.studioRecipes.links.map(l=>[l.target,l.anchor]),[[1,'material:1']])
  assert.ok(f.panel.hidden);assert.equal(f.commands.length,1);assert.deepEqual(f.commands[0],[1,{type:'material',target:1,asset:'glb-1',slot:'material:1',key:'dry-loam'}])
  const bound={...f.slots[1],bound:true};f.pop(owner,{surface:bound}).walk().find(n=>n.dataset.action==='imported-material').onclick()
  await f.find('surface','dry-loam').onclick();assert.equal(f.state.revision,2);assert.deepEqual(f.h.document,saved)
  assert.equal(f.panel.hidden,false,'no-op feedback remains in current palette')
  await f.find('action','restore-imported-material').onclick();assert.equal(f.h.document.studioRecipes.links.length,0);assert.deepEqual(f.h.document.entities,f.doc.entities)
  f.h.undo();assert.deepEqual(f.h.document,saved);f.h.redo();assert.equal(f.h.document.studioRecipes.links.length,0)
 }finally{f.dispose()}
})
test('keyboard/dock fallback explicitly pages every actual native slot, no implicit default or stale detached page action',async()=>{
 const f=await fixture()
 try{
  const entity=f.objects()[0],fallback=f.pop(entity).walk().find(n=>n.dataset.action==='imported-slots')
  fallback.onclick();assert.equal(f.panel.walk().filter(n=>n.dataset.importedSlot).length,12)
  const old=f.panel.walk().find(n=>n.dataset.importedSlot)
  f.find('action','next-slot-page').onclick();assert.equal(f.panel.walk().filter(n=>n.dataset.importedSlot).length,12)
  old.onclick();assert.match(f.panel.querySelector('header b').textContent,/Escolher superfície/)
  f.find('action','next-slot-page').onclick();const tail=f.panel.walk().filter(n=>n.dataset.importedSlot)
  assert.equal(tail.length,5);assert.equal(f.find('action','next-slot-page').disabled,true)
  const target=tail[4].dataset.importedSlot;tail[4].onclick();assert.match(f.panel.querySelector('header b').textContent,new RegExp(target))
  await f.find('surface','smoked-glass').onclick();assert.deepEqual(f.h.document.studioRecipes.links.map(l=>l.anchor),[target])
  assert.equal(f.commands.length,1)
 }finally{f.dispose()}
})
test('explicit unavailable ray, group, actor, revision, asset and scene changes cannot issue a stale material command',async()=>{
 for(const stale of [f=>f.state.revision++,f=>f.state.selected='2',f=>f.state.group.push('2'),f=>f.state.canEdit=false,f=>f.scene('other')]){
  const f=await fixture(2)
  try{const entity=f.objects()[0],owner=f.strip.surfaceOwner(entity);f.strip.importedMaterial(owner,f.slots[0]);const change=f.find('surface','dry-loam');stale(f);await change.onclick();assert.equal(f.commands.length,0);assert.deepEqual(f.h.document,f.doc)}finally{f.dispose()}
 }
 const f=await fixture(2)
 try{
  const entity=f.objects()[0]
  for(const surface of [null,{...f.slots[0],eligible:false,reasons:['uv0']}]){const menu=f.pop(entity,{surface});assert.equal(menu.walk().some(n=>n.dataset.action==='imported-material'||n.dataset.action==='imported-slots'),false);assert.ok(menu.walk().some(n=>n.attrs.role==='status'))}
  f.state.group.push('2');assert.equal(f.pop(entity,{surface:f.slots[0]}).walk().some(n=>n.dataset.action==='imported-material'),false)
  f.state.group.length=0;assert.equal(f.pop({kind:'block'},{surface:f.slots[0]}).walk().some(n=>n.dataset.action==='materials'),true)
  const bad=f.strip.surfaceOwner({...entity,asset:'glb-2'});assert.equal(f.strip.importedMaterial(bad,f.slots[0]),false);assert.equal(f.commands.length,0)
  const owner=f.strip.surfaceOwner(entity);f.strip.importedMaterial(owner,f.slots[0]);const change=f.find('surface','dry-loam')
  let settle;f.defer(fn=>settle=fn);const running=change.onclick();await f.find('surface','smoked-glass').onclick();assert.equal(f.commands.length,1);f.state.revision++;settle();assert.equal(await running,false);assert.deepEqual(f.h.document,f.doc)
 }finally{f.dispose()}
})
test('exact viewport preflight method holds real scene pool lease, fails budget without touching existing borrower, releases idempotently',()=>{
 const pool=surfacePool({budgetBytes:surfaceBytes(1)}),view=Function('materials','return ({'+leaseMethod+'})')(pool)
 try{
  const prior=pool.acquire(materialAsset('dry-loam').recipe,1)
  const release=view.prepareImportedSurfaceMaterial(materialAsset('dry-loam').recipe)
  assert.equal(pool.stats.materials,1)
  assert.throws(()=>view.prepareImportedSurfaceMaterial(materialAsset('smoked-glass').recipe),/Orçamento/)
  assert.equal(pool.stats.materials,1);assert.ok(prior.material.map)
  prior.release();assert.equal(pool.stats.bytes,surfaceBytes(1));release();release();assert.equal(pool.stats.bytes,0)
  const next=view.prepareImportedSurfaceMaterial(materialAsset('smoked-glass').recipe)
  assert.equal(pool.stats.materials,1);next();assert.equal(pool.stats.bytes,0)
 }finally{pool.dispose()}
})

test('shared native index discloses scope before swatches without extra action; duplicate name, default primitive, sibling and export remain independent',async()=>{
 const f=await fixture(2,true),pool=surfacePool({budgetBytes:surfaceBytes(1)*2})
 const a=instantiateModel(f.model),b=instantiateModel(f.model)
 const meshes=root=>{const rows=[];root.traverse(o=>{if(o.isMesh)rows.push(o)});return rows}
 const donor=meshes(f.model),am=meshes(a.root),bm=meshes(b.root),before=donor.map(m=>m.material)
 let presentation
 try{
  const shared=f.slots.find(s=>s.id==='material:0'),single=f.slots.find(s=>s.id==='material:1'),primitive=f.slots.find(s=>s.id==='primitive:2:0')
  assert.deepEqual([shared.meshCount,single.meshCount,primitive.meshCount],[2,1,2]);assert.equal(shared.label,single.label)
  const click=slot=>f.pop(f.objects()[0],{surface:slot}).walk().find(n=>n.dataset.action==='imported-material').onclick()
  const notice=()=>f.panel.walk().find(n=>n.dataset.sharedSurface!==undefined)
  click(single);assert.equal(notice(),undefined,'single native mesh does not add a notice')
  const oneCount=f.panel.walk().filter(n=>n.tagName==='button').length
  click(shared);const scope=notice()
  assert.ok(scope);assert.equal(scope.textContent,'Este material é compartilhado por 2 partes deste objeto.')
  assert.equal(f.panel.walk().filter(n=>n.tagName==='button').length,oneCount,'disclosure adds no button or click')
  const swatches=f.panel.children.find(n=>n.className==='ws-places');assert.ok(f.panel.children.indexOf(scope)<f.panel.children.indexOf(swatches))
  assert.equal(f.commands.length,0,'read-only notice has no mutation')
  await f.find('surface','dry-loam').onclick()
  const saved=f.h.document;assert.equal(f.commands.length,1);assert.deepEqual(saved.studioRecipes.links.map(l=>[l.target,l.anchor]),[[1,'material:0']])
  presentation=mountImportedSurfaceMaterials(a,saved.entities[0],compileLibrary(saved),pool)
  const targets=modelSurfaceSlotMeshes(a.root,'material:0');assert.equal(targets.length,2)
  assert.equal(am.filter((m,i)=>m.material!==before[i]).length,2);assert.ok(targets.every(m=>m.material===targets[0].material&&m.material.map))
  assert.ok(am.filter(m=>!targets.includes(m)).every(m=>m.material===before[am.indexOf(m)]))
  assert.deepEqual(donor.map(m=>m.material),before);assert.deepEqual(bm.map(m=>m.material),before)
  presentation.dispose();presentation=null;assert.deepEqual(am.map(m=>m.material),before)
  // Explicit keyboard/dock list converges on the same material palette.
  f.pop(f.objects()[0]).walk().find(n=>n.dataset.action==='imported-slots').onclick()
  f.panel.walk().find(n=>n.dataset.importedSlot===primitive.id).onclick()
  assert.equal(notice().textContent,'Esta superfície é usada por 2 partes deste objeto.')
  assert.equal(f.commands.length,1)
  click({...shared,bound:true});assert.match(notice().textContent,/2 partes deste objeto/);await f.find('action','restore-imported-material').onclick()
  assert.equal(f.h.document.studioRecipes.links.length,0);f.h.undo();assert.deepEqual(f.h.document,saved)
  const reopened=history(JSON.parse(JSON.stringify(saved)),{load:d=>{validate(d,f.assets);checkModels(d,id=>f.assets.get(id)?.model);return d},validate:d=>validate(d,f.assets)}).document
  assert.deepEqual(reopened,saved)
  const html=publishedGameHtml({document:JSON.stringify(reopened),style:'/* proof */',runtime:'/* proof */',licenses:''})
  assert.deepEqual(JSON.parse(html.match(/id="travessia-world">([^<]*)<\/script>/)[1]),saved)
  f.h.redo();assert.equal(f.h.document.studioRecipes.links.length,0)
 }finally{presentation?.dispose();a.dispose();b.dispose();pool.dispose();f.dispose()}
})
