import test from 'node:test'
import assert from 'node:assert/strict'
import {definePublicationPresentation,publicationPresentation,publicationRoles} from '../engine/src/publication-presentation.js'
import {defaultStudioPublicationProfile,createStudioPublicationAuthor} from '../studio/publication-profile.js'
import {publicationObjectiveText} from '../studio/publication-objective.js'
import {operationTrace} from '../studio/operations-authoring.js'
import {history} from '../studio/history.js'
const profile={version:1,title:'Vigília',mode:'clean',showControls:false}
test('optional publication policy leaves legacy absent and bounds immutable literal title',()=>{
  assert.equal(definePublicationPresentation(undefined),undefined)
  assert.equal(publicationPresentation(undefined),undefined)
  const p=definePublicationPresentation({...profile,title:'<b>Texto literal</b>'})
  assert.equal(p.title,'<b>Texto literal</b>');assert.ok(Object.isFrozen(p))
  for(const bad of [{...profile,version:2},{...profile,title:''},{...profile,title:'a\nb'},
    {...profile,title:'x'.repeat(81)},{...profile,mode:'hidden-all'},{...profile,showControls:'true'},{...profile,html:'<script/>'}])
    assert.throws(()=>definePublicationPresentation(bad))
})
test('clean policy suppresses ONLY diagnostics and optionally controls; all essential outputs survive',()=>{
  const clean=publicationPresentation(profile),diagnostic=publicationPresentation({...profile,mode:'diagnostic',showControls:true})
  assert.ok(Object.isFrozen(clean))
  assert.deepEqual(publicationRoles.filter(role=>!clean.allows(role)),['diagnostics','controls'])
  assert.ok(publicationRoles.every(role=>diagnostic.allows(role)))
  assert.equal(publicationPresentation(defaultStudioPublicationProfile).allows('controls'),true)
  assert.throws(()=>clean.allows('invented'))
})
test('invalid, blocked and unchanged edits avoid history, reset restores opt-out and undo restores exact profile',()=>{
  const h=history({},{load:structuredClone,validate:d=>definePublicationPresentation(d.publicationProfile)})
  let commits=0,canEdit=true
  const author=createStudioPublicationAuthor({document:()=>h.document,edit:fn=>{commits++;h.edit(fn)},canEdit:()=>canEdit})
  assert.ok(author.apply({type:'set',profile}));assert.equal(commits,1)
  assert.equal(author.apply({type:'set',profile}),false)
  assert.throws(()=>author.apply({type:'set',profile:{...profile,title:' '}}))
  assert.throws(()=>author.apply({type:'set',profile:undefined}))
  canEdit=false;assert.throws(()=>author.apply({type:'reset'}));assert.equal(commits,1)
  canEdit=true;author.apply({type:'reset'});assert.equal(h.document.publicationProfile,undefined)
  h.undo();assert.deepEqual(h.document.publicationProfile,profile)
})
test('same native objective and accepted facts yield identical diagnostic text and clean status without raw ticks',()=>{
  const authoring={objectives:[{id:'a'},{id:'b'}],targets:[{id:'gate',actionId:'checkpoint-switch',label:'Ativar portão'}]}
  const state={objective:{current:'b',completed:['a']},goal:{kind:'hold'},marker:{label:'Permanecer na área'},hold:{elapsedTicks:45,durationTicks:120,fraction:.375}}
  const accepted=[{phase:'committed',tick:19,targetId:'gate',actionId:'checkpoint-switch'}]
  const trace=operationTrace(authoring,state,accepted)
  const oldText=trace.title+(trace.progress?' · '+trace.progress:'')+
    (trace.hold?' · '+(trace.hold.elapsedTicks/60).toFixed(1)+' / '+(trace.hold.durationTicks/60).toFixed(1)+' s':'')+
    (trace.trace.length?' · '+trace.trace.at(-1).text+' (tick '+trace.trace.at(-1).tick+')':'')
  const oldTitle=trace.trace.map(e=>'Tick '+e.tick+' · '+e.text).join('\n')
  assert.deepEqual(publicationObjectiveText(trace),{text:oldText,title:oldTitle})
  const clean=publicationObjectiveText(trace,{diagnostics:false})
  assert.equal(clean.text,'Permanecer na área · 1 / 2 · 0.8 / 2.0 s');assert.equal(clean.title,'')
  assert.equal(trace.trace[0].tick,19);assert.equal(state.hold.elapsedTicks,45)
})

test('isolated authoring panel seeds the current menu title and keeps diagnostics editor-independent',async()=>{
  const {mountStudioPublicationPanel}=await import('../studio/publication-panel.js')
  class Node{
    constructor(tag,ownerDocument){this.tagName=tag;this.ownerDocument=ownerDocument;this.children=[];this.value=''}
    append(...elements){for(const el of elements){el.parent=this;this.children.push(el)}}
    setAttribute(){}
    remove(){this.parent.children=this.parent.children.filter(el=>el!==this)}
  }
  const dom={createElement:tag=>new Node(tag,dom)},root=dom.createElement('div')
  const doc={sessionMenu:{title:'Vigília'}};let commits=0
  const panel=mountStudioPublicationPanel(root,{document:()=>doc,edit:fn=>{commits++;fn(doc)}})
  const find=(id,node=root)=>node.id===id?node:node.children.map(e=>find(id,e)).find(Boolean)
  find('lab-publication-enable').onclick();assert.equal(doc.publicationProfile.title,'Vigília')
  const title=find('lab-publication-title');title.value='';title.onchange()
  assert.equal(commits,1);assert.equal(title.value,'Vigília')
  const mode=find('lab-publication-mode');mode.value='diagnostic';mode.onchange()
  const controls=find('lab-publication-controls');controls.checked=false;controls.onchange()
  assert.equal(doc.publicationProfile.mode,'diagnostic');assert.equal(doc.publicationProfile.showControls,false)
  panel.sync();assert.equal(find('lab-publication-title'),title)
  find('lab-publication-reset').onclick();assert.equal(doc.publicationProfile,undefined)
  assert.deepEqual(doc.sessionMenu,{title:'Vigília'});panel.dispose();assert.equal(root.children.length,0)
})

test('real Studio validator and history retain publication profile separately from session menu',async()=>{
  const {blank,validate}=await import('../studio/world.js')
  const sessionMenu={version:1,title:'Menu próprio',subtitle:'',startLabel:'Jogar',replayLabel:'Jogar novamente',help:null}
  const initial={...blank(),sessionMenu},h=history(initial,{load:validate,validate})
  const author=createStudioPublicationAuthor({document:()=>h.document,edit:fn=>h.edit(fn)})
  author.apply({type:'set',profile});const serialized=JSON.parse(JSON.stringify(h.document))
  assert.deepEqual(validate(serialized),h.document)
  assert.throws(()=>validate({...serialized,publicationProfile:{...profile,showControls:'false'}}),/publicação/)
  h.undo();assert.deepEqual(h.document,initial)
  h.redo();assert.deepEqual(h.document.publicationProfile,profile)
  author.apply({type:'reset'});assert.deepEqual(h.document,initial)
})
