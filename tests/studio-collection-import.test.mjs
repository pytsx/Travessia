import test from 'node:test'
import assert from 'node:assert/strict'
import {blank} from '../studio/world.js'
import {emptyStudioSceneCollection,editStudioSceneCollectionDraft,studioSceneCollectionCodec} from '../studio/scene-collection-authoring.js'
import {sceneCollectionRegistry} from '../studio/scene-collection-registry.js'
import {mountSceneCollectionPanel} from '../studio/scene-collection-panel.js'

// Panel event wiring with the same minimal DOM contract as the existing
// collection tests, and the real registry/codec. Not a browser claim.
class Element{
 constructor(tag){this.tagName=tag;this.children=[];this.value='';this.disabled=false;this.files=[]}
 append(...items){for(const e of items){this.children.push(e);e.parent=this}if(this.tagName==='select'&&!this.value)this.value=this.children[0]?.value??''}
 replaceChildren(...items){this.children=[];this.value='';this.append(...items)}
 setAttribute(){} remove(){this.parent.children=this.parent.children.filter(e=>e!==this)}
 get valueAsNumber(){return this.value===''?NaN:Number(this.value)}
}
const collection=(title,seed)=>editStudioSceneCollectionDraft(emptyStudioSceneCollection(),{type:'add-scene',title,world:{...blank(),seed}}).draft
function deferred(data){
 let finish,reads=0
 const value=JSON.stringify(data)
 return {file:{size:value.length,text(){reads++;return new Promise(r=>finish=()=>r(value))}},get reads(){return reads},resolve(){finish()}}
}
function fixture(){
 const prior=globalThis.document;globalThis.document={createElement:tag=>new Element(tag)}
 const registry=sceneCollectionRegistry(),initial=collection('Anterior',42)
 registry.commit(initial)
 let editable=true,saved=null,closed=false
 const root=new Element('div'),panel=mountSceneCollectionPanel(root,{read:()=>registry.document,commit:d=>registry.commit(d),currentWorld:()=>blank(),
  saveJson:s=>saved=JSON.parse(s),revision:()=>registry.revision,canEdit:()=>editable,canUndo:()=>registry.canUndo,canRedo:()=>registry.canRedo,undo:()=>registry.undo(),redo:()=>registry.redo()})
 const find=(id,n=root)=>n.id==='lab-collection-'+id?n:n.children.map(c=>find(id,c)).find(Boolean)
 return {initial,registry,panel,find,open(file){const input=find('file');input.files=[file];return input.onchange()},
  editMode(value){editable=value;panel.sync()},get saved(){return saved},
  disposePanel(){if(!closed){panel.dispose();closed=true}},dispose(){if(!closed)panel.dispose();globalThis.document=prior}}
}
test('leitura pendente não sobrescreve edição nova nem revisão que voltou aos mesmos bytes',async()=>{
 for(const aba of [false,true]){
  const f=fixture()
  try{
   const slow=deferred(collection('Importação antiga',43)),task=f.open(slow.file)
   assert.equal(slow.reads,1)
   f.registry.commit(collection('Edição nova',44));f.panel.sync()
   if(aba){f.registry.undo();f.panel.sync()}
   const before=f.registry.document,rev=f.registry.revision,redo=f.registry.canRedo
   slow.resolve();await task
   assert.deepEqual(f.registry.document,before)
   assert.equal(f.registry.revision,rev);assert.equal(f.registry.canRedo,redo)
   assert.match(f.find('error').value,/mudou/)
  }finally{f.dispose()}
 }
})
test('painel bloqueia segundo arquivo e edição enquanto primeira leitura possui a intenção',async()=>{
 const f=fixture()
 try{
  const initial=f.registry.revision,slow=deferred(collection('Primeiro escolhido',43)),task=f.open(slow.file)
  let otherReads=0;const other=collection('Segundo',44)
  await f.open({size:10,async text(){otherReads++;return JSON.stringify(other)}})
  assert.equal(otherReads,0)
  f.find('title').value='Não deve confirmar durante leitura';f.find('rename').onclick();f.find('apply').onclick()
  assert.equal(f.registry.revision,initial)
  slow.resolve();await task
  assert.equal(f.registry.document.documents[0].title,'Primeiro escolhido');assert.equal(f.registry.revision,initial+1)
 }finally{f.dispose()}
})
test('entrar e sair do Play ou desmontar o painel cancela leitura anterior sem commit tardio',async()=>{
 for(const dispose of [false,true]){
  const f=fixture()
  try{
   const slow=deferred(collection('Arquivo antigo',43)),task=f.open(slow.file),rev=f.registry.revision
   if(dispose)f.disposePanel()
   else {f.editMode(false);f.editMode(true)}
   slow.resolve();await task
   assert.equal(f.registry.revision,rev);assert.deepEqual(f.registry.document,f.initial)
  }finally{f.dispose()}
 }
})
test('importação legítima, undo/redo e exportação permanecem exatos; arquivo inválido não altera revisão',async()=>{
 const f=fixture()
 try{
  const next=collection('Importação legítima',43),slow=deferred(next),task=f.open(slow.file)
  slow.resolve();await task
  assert.deepEqual(f.registry.document,next)
  f.find('undo').onclick();assert.deepEqual(f.registry.document,f.initial)
  f.find('redo').onclick();assert.deepEqual(f.registry.document,next)
  f.find('save').onclick();assert.deepEqual(studioSceneCollectionCodec.load(f.saved),next)
  const rev=f.registry.revision
  await f.open({size:1,text:async()=>'{'});assert.equal(f.registry.revision,rev)
  let reads=0;await f.open({size:2*1024*1024+1,text:async()=>{reads++;return '{}'}})
  assert.equal(reads,0);assert.equal(f.registry.revision,rev);assert.deepEqual(f.registry.document,next)
 }finally{f.dispose()}
})
