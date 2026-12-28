import test from 'node:test'
import assert from 'node:assert/strict'
import {validateStudioHud,studioHudPlan,studioHudProjection,studioHudSnapshot,editStudioHud} from '../studio/hud-profile.js'
import {createHudAuthor,mountStudioHudPanel} from '../studio/hud-panel.js'
import {history} from '../studio/history.js'
import {editStudioOperations,operationConfig,studioOperationActions} from '../studio/operations-authoring.js'
import {authoredOperations} from '../engine/src/authored-operations.js'

const profile=()=>({version:1,widgets:[
  {id:'title',kind:'title',source:'static',label:'Meu mundo',anchor:'top-left'},
  {id:'goal',kind:'label',source:'objective-title',label:'Objetivo',anchor:'top-right'},
  {id:'count',kind:'label',source:'objective-count',label:'Etapas',anchor:'top-right'},
  {id:'bar',kind:'progress',source:'objective-progress',label:'Progresso',anchor:'top-right'},
  {id:'speed',kind:'label',source:'player-speed',label:'Velocidade',anchor:'bottom-left'}
]})
test('optional versioned HUD document roundtrips, constrains authoring and generates safe v1 engine selectors',()=>{
  assert.equal(validateStudioHud(undefined),undefined)
  const raw=profile(),valid=validateStudioHud(raw)
  assert.deepEqual(valid,raw);assert.deepEqual(validateStudioHud(JSON.parse(JSON.stringify(valid))),valid)
  assert(Object.isFrozen(valid)&&Object.isFrozen(valid.widgets)&&valid.widgets.every(Object.isFrozen))
  const plan=studioHudPlan(valid)
  assert.equal(plan.version,1);assert.equal(plan.bindings.length,11)
  assert.deepEqual(plan.bindings.find(b=>b.id==='bar-percent'),{id:'bar-percent',selector:'#studio-hud-bar-fill',kind:'percent'})
  assert.equal(studioHudPlan(undefined),null)
  for(const change of [
    d=>d.version=2,d=>d.widgets.push(d.widgets[0]),d=>d.widgets[0].id='x > body',d=>d.widgets[0].kind='html',
    d=>d.widgets[0].source='player-hp',d=>d.widgets[0].selector='body',d=>d.widgets[0].label='',
    d=>d.widgets[0].anchor='free-form',d=>d.widgets[0].label='x'.repeat(65),d=>d.widgets.length=9
  ]){const d=profile();change(d);assert.throws(()=>validateStudioHud(d))}
})
test('history edits are atomic, stable, reversible, and remove optional configuration when empty',()=>{
  let eligible=true,commits=0
  const h=history({name:'scene'},{load:structuredClone,validate:doc=>validateStudioHud(doc.hud)})
  const author=createHudAuthor({document:()=>h.document,edit:fn=>{commits++;h.edit(fn)},canEdit:()=>eligible})
  assert.equal(author.read(),undefined)
  author.apply({type:'add',kind:'title'});author.apply({type:'add',kind:'progress'})
  const exact=h.document;assert.deepEqual(exact.hud.widgets.map(w=>w.id),['hud-1','hud-2'])
  assert.equal(author.apply({type:'update',id:'hud-1',patch:{label:exact.hud.widgets[0].label}}),false)
  for(const invalid of [
    {type:'update',id:'hud-1',patch:{source:'player-speed'}},{type:'update',id:'hud-1',patch:{selector:'body'}},
    {type:'remove',id:'missing'},{type:'add',kind:'script'}
  ])assert.throws(()=>author.apply(invalid))
  eligible=false;assert.throws(()=>author.apply({type:'reset'}));eligible=true
  assert.equal(commits,2);assert.deepEqual(h.document,exact)
  author.apply({type:'update',id:'hud-2',patch:{anchor:'bottom-right',label:'Meta'}})
  h.undo();assert.deepEqual(h.document,exact);h.redo();assert.equal(h.document.hud.widgets[1].label,'Meta')
  author.apply({type:'remove',id:'hud-1'});author.apply({type:'remove',id:'hud-2'})
  assert.equal(h.document.hud,undefined);h.undo();assert.equal(h.document.hud.widgets[0].id,'hud-2')
  assert.equal(editStudioHud(h.document,{type:'reset'}),undefined)
})
test('no fake HP/goal/progress: unavailable live sources hide; static text still visible',()=>{
  const p=profile(),snap=studioHudSnapshot(p)
  assert.equal(snap['title-text'],'Meu mundo');assert.equal(snap['title-visible'],true)
  for(const id of ['goal','count','bar','speed']){assert.equal(snap[id+'-visible'],false);assert.equal(snap[id+'-text'],'')}
  assert.equal(snap['bar-percent'],0)
  assert.equal(studioHudSnapshot(p,{body:{moving:2.7}})['speed-text'],'2.7 m/s')
  assert.equal(studioHudSnapshot(p,{body:{moving:NaN}})['speed-visible'],false)
})
test('actual authored operations runtime acceptance advances HUD projection, not document/drawing mutation',()=>{
  let doc={worldSize:64,entities:[{id:1,kind:'block',solid:true}]}
  doc.operations=editStudioOperations(doc,{type:'add',step:{kind:'interaction',entityId:1,actionId:'checkpoint-switch',label:'Ativar portão'}}).recipe
  doc.operations=editStudioOperations(doc,{type:'add',step:{kind:'reach',x:0,z:4,radius:.5,label:'Chegar ao marco'}}).recipe
  doc.hud=profile();const before=structuredClone(doc),actor={x:0,y:.9,z:7,yaw:0}
  let switched=false
  const runtime=authoredOperations(doc.operations,{...operationConfig(doc),visit:'hud-test',sourceId:'player',host:{
    actor:()=>actor,position:()=>({x:0,y:.9,z:5.4}),authorize:()=>!switched,visible:()=>true,
    canReach:()=>true,commit:()=>{switched=true;return true}
  }})
  const project=studioHudProjection(doc.hud)
  const snapshot=()=>project({body:{moving:0},operations:{authoring:runtime.authoring,state:runtime.status()}})
  try{
    assert.equal(snapshot()['goal-text'],'Ativar portão');assert.equal(snapshot()['bar-percent'],0)
    assert.ok(runtime.request(1,runtime.resolve()).accepted)
    for(let i=0;i<studioOperationActions['checkpoint-switch'].commitTick-1;i++)runtime.step(runtime.tick+1)
    assert.equal(snapshot()['bar-percent'],0)
    runtime.step(runtime.tick+1);assert.equal(switched,true)
    assert.equal(snapshot()['goal-text'],'Chegar ao marco');assert.equal(snapshot()['bar-percent'],50);assert.equal(snapshot()['count-text'],'1 / 2')
    actor.z=4;runtime.step(runtime.tick+1)
    assert.equal(snapshot()['goal-text'],'Objetivos concluídos');assert.equal(snapshot()['bar-percent'],100);assert.equal(snapshot()['bar-text'],'2 / 2')
    assert.deepEqual(doc,before)
  }finally{runtime.dispose()}
})

test('actual Studio world schema retains optional HUD and rejects invalid world document before history',async()=>{
  const {blank,validate}=await import('../studio/world.js')
  const doc={...blank(),hud:profile()}
  assert.deepEqual(validate(JSON.parse(JSON.stringify(doc))),doc)
  assert.equal(validate(blank()).hud,undefined)
  const invalid=structuredClone(doc);invalid.hud.widgets[0].source='script'
  assert.throws(()=>validate(invalid),/HUD/)
})


// Minimal DOM port for authored controls; actual native editor/export is
// separately covered by hud-authoring-browser.mjs.
class Element{
  constructor(tag,ownerDocument){this.tagName=tag;this.ownerDocument=ownerDocument;this.children=[];this.value=''}
  append(...elements){for(const el of elements){this.children.push(el);el.parent=this}}
  replaceChildren(...elements){this.children=[];this.append(...elements)}
  setAttribute(){}
  remove(){this.parent.children=this.parent.children.filter(el=>el!==this)}
}
test('modular HUD panel preserves focused controls on unchanged sync and restores invalid edits',()=>{
  const dom={createElement:tag=>new Element(tag,dom)},root=dom.createElement('div')
  let editable=true,commits=0
  const h=history({}, {load:structuredClone,validate:d=>validateStudioHud(d.hud)})
  const panel=mountStudioHudPanel(root,{document:()=>h.document,edit:fn=>{commits++;h.edit(fn)},canEdit:()=>editable})
  const find=(id,node=root)=>node.id===id?node:node.children.map(e=>find(id,e)).find(Boolean)
  assert.equal(commits,0);assert.equal(h.document.hud,undefined)
  find('lab-hud-add-title').onclick()
  assert.equal(commits,1)
  const title=find('lab-hud-hud-1-label')
  panel.sync();assert.equal(find('lab-hud-hud-1-label'),title,'unchanged sync must not replace controls')
  title.value='Minha cena';title.onchange()
  assert.equal(h.document.hud.widgets[0].label,'Minha cena')
  const invalid=find('lab-hud-hud-1-label');invalid.value='';invalid.onchange()
  assert.equal(find('lab-hud-hud-1-label').value,'Minha cena');assert.match(find('lab-hud-error').value,/HUD inválido/)
  assert.equal(commits,2)
  editable=false;panel.sync()
  assert.equal(find('lab-hud-add-progress').disabled,true)
  find('lab-hud-add-progress').onclick();assert.equal(commits,2)
  editable=true;panel.sync();find('lab-hud-reset').onclick()
  assert.equal(h.document.hud,undefined);h.undo();panel.sync();assert.equal(find('lab-hud-hud-1-label').value,'Minha cena')
  panel.dispose();assert.equal(root.children.length,0)
})
