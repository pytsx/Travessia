import test from 'node:test'
import assert from 'node:assert/strict'
import {defaultStudioSessionMenu,validateStudioSessionMenu,studioSessionMenuView,createStudioSessionMenuAuthor} from '../studio/session-menu-profile.js'
import {createSessionMenu} from '../engine/src/session-menu.js'
import {history} from '../studio/history.js'
import {mountStudioSessionMenuPanel} from '../studio/session-menu-panel.js'
import {publishedSessionMenu} from '../studio/session-menu-runtime.js'
const custom={...defaultStudioSessionMenu,title:'Vigília',subtitle:'A noite continua',startLabel:'Entrar',
  replayLabel:'Jogar novamente',help:{label:'Ajuda',text:'WASD para andar',backLabel:'Voltar'}}
test('legacy documents stay opt-out; authored title/labels contain only literal text and bounded fields',()=>{
  assert.equal(validateStudioSessionMenu(undefined),undefined);assert.equal(studioSessionMenuView(undefined),undefined)
  const profile=validateStudioSessionMenu(custom)
  assert.ok(Object.isFrozen(profile)&&Object.isFrozen(profile.help))
  assert.equal(JSON.parse(JSON.stringify(profile)).title,'Vigília')
  for(const p of [{...custom,version:2},{...custom,title:' '},{...custom,subtitle:'x'.repeat(161)},
    {...custom,help:{...custom.help,text:'\n'}},{...custom,script:'unsafe()'},{...custom,help:{...custom.help,action:'anything'}}])
    assert.throws(()=>validateStudioSessionMenu(p))
})
test('native host capabilities are fixed start/help/back; replay is a fresh actual start, not a resume',()=>{
  const home=studioSessionMenuView(custom),replay=studioSessionMenuView(custom,{played:true}),help=studioSessionMenuView(custom,{helpOpen:true})
  assert.equal(home.actions[0].label,'Entrar');assert.equal(replay.actions[0].label,'Jogar novamente')
  assert.equal(home.actions[0].capability,'start');assert.equal(replay.actions[0].capability,'start')
  assert.deepEqual(help.actions.map(a=>a.capability),['back'])
  assert.equal(help.subtitle,'WASD para andar')
  let started=0,opened=0,closed=0
  const runtime=createSessionMenu({start:()=>started++,help:()=>opened++,back:()=>closed++})
  const first=runtime.present(home);first.actions[1].activate()
  runtime.present(help).actions[0].activate()
  runtime.present(replay).actions[0].activate()
  assert.equal(first.actions[0].activate(),false)
  assert.deepEqual([started,opened,closed],[1,1,1])
})
test('authored validation before history; no-op/reset/blocked edits preserve document',()=>{
  let doc={},history=0,canEdit=true
  const author=createStudioSessionMenuAuthor({document:()=>doc,edit:fn=>{fn(doc);history++},canEdit:()=>canEdit})
  assert.equal(author.read(),undefined)
  assert.ok(author.apply({type:'set',profile:custom}));assert.equal(history,1)
  assert.equal(author.apply({type:'set',profile:custom}),false)
  assert.throws(()=>author.apply({type:'set',profile:{...custom,title:''}}))
  assert.equal(history,1);assert.deepEqual(doc.sessionMenu,custom)
  canEdit=false;assert.throws(()=>author.apply({type:'reset'}));assert.equal(history,1)
  canEdit=true;assert.ok(author.apply({type:'reset'}));assert.equal(history,2)
  assert.equal(doc.sessionMenu,undefined)
})

test('actual world validator roundtrips optional menu and history rejects invalid and restores exact legacy',async()=>{
  const {blank,validate}=await import('../studio/world.js')
  const before=blank(),h=history(before,{load:validate,validate})
  const author=createStudioSessionMenuAuthor({document:()=>h.document,edit:fn=>h.edit(fn)})
  author.apply({type:'set',profile:custom})
  assert.deepEqual(validate(JSON.parse(JSON.stringify(h.document))),h.document)
  assert.throws(()=>validate({...h.document,sessionMenu:{...custom,help:{...custom.help,backLabel:''}}}),/Menu/)
  assert.throws(()=>author.apply({type:'set',profile:undefined}))
  h.undo();assert.deepEqual(h.document,before)
  h.redo();assert.deepEqual(h.document.sessionMenu,custom)
})
class Element{
  constructor(tag,ownerDocument){this.tagName=tag;this.ownerDocument=ownerDocument;this.children=[];this.value='';this.dataset={};this.attrs={};this.hidden=false;this.disabled=false}
  append(...elements){for(const el of elements){this.children.push(el);el.parent=this}}
  replaceChildren(...elements){this.children=[];this.append(...elements)}
  setAttribute(k,v){this.attrs[k]=v}
  focus(){this.ownerDocument.activeElement=this}
  remove(){this.parent.children=this.parent.children.filter(el=>el!==this)}
}
const fakeDom=()=>{const dom={createElement:tag=>new Element(tag,dom)};return {dom,root:dom.createElement('div')}}
const find=(id,node)=>node.id===id?node:node.children.map(el=>find(id,el)).find(Boolean)
test('menu panel keeps valid fields and focus, rejects blank labels before history, toggles help and legacy reset',()=>{
  const {root}=fakeDom(),h=history({},{load:structuredClone,validate:d=>validateStudioSessionMenu(d.sessionMenu)})
  const panel=mountStudioSessionMenuPanel(root,{document:()=>h.document,edit:fn=>h.edit(fn)})
  find('lab-session-menu-enable',root).onclick()
  const title=find('lab-session-menu-title',root);panel.sync();assert.equal(find('lab-session-menu-title',root),title)
  title.value='Vigília';title.onchange()
  title.value='';title.onchange()
  assert.equal(title.value,'Vigília');assert.match(find('lab-session-menu-error',root).value,/Menu inválido|Menu do jogo inválido/)
  const help=find('lab-session-menu-help-enabled',root);help.checked=true;help.onchange()
  assert.equal(h.document.sessionMenu.help.label,'Como jogar')
  find('lab-session-menu-reset',root).onclick();assert.equal(h.document.sessionMenu,undefined)
  h.undo();panel.sync();assert.equal(h.document.sessionMenu.title,'Vigília')
  panel.dispose();assert.equal(root.children.length,0)
})
test('published menu pending start never invokes host twice; help/back and failure retry preserve runtime truth',async()=>{
  const {root,dom}=fakeDom();let calls=0,resolve
  const runtime=publishedSessionMenu(root,{profile:custom,start:()=>{calls++;return new Promise(r=>resolve=r)}})
  runtime.show();assert.equal(root.dataset.menuState,'home');assert.equal(dom.activeElement.id,'lab-session-action-play')
  find('lab-session-action-help',root).onclick();assert.equal(root.dataset.menuState,'help')
  find('lab-session-action-back',root).onclick();assert.equal(root.dataset.menuState,'home')
  const first=find('lab-session-action-play',root);first.onclick();first.onclick()
  assert.equal(calls,1);assert.equal(runtime.starting,true);assert.equal(find('lab-session-action-play',root).disabled,true)
  resolve(false);await Promise.resolve();await Promise.resolve()
  assert.equal(runtime.visible,true);assert.equal(runtime.starting,false);assert.match(find('lab-session-menu-feedback',root).value,/Não foi possível/)
  find('lab-session-action-play',root).onclick();resolve(true);await Promise.resolve();await Promise.resolve()
  assert.equal(runtime.visible,false);assert.equal(root.hidden,true);assert.equal(calls,2)
  runtime.show(true);assert.equal(root.dataset.menuState,'replay')
  assert.equal(find('lab-session-action-play',root).textContent,'Jogar novamente')
})
