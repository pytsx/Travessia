import test from 'node:test'
import assert from 'node:assert/strict'
import {history} from '../studio/history.js'
import {defaultPlayProfile,validatePlayProfile} from '../studio/play-profile.js'
import {createPlayProfileAuthor,mountPlayProfilePanel} from '../studio/play-profile-panel.js'

function setup(initial={}){
  let editable=true,calls=0
  const codec={load:value=>structuredClone(value),validate:doc=>validatePlayProfile(doc.playProfile)}
  const h=history(initial,codec)
  const ports={document:()=>h.document,edit:fn=>{calls++;h.edit(fn)},canEdit:()=>editable}
  return {h,ports,author:createPlayProfileAuthor(ports),editMode:value=>editable=value,get calls(){return calls}}
}
test('legacy read/no-op creates no history; validated single-field changes and reset use host history',()=>{
  const s=setup({name:'teste'})
  assert.deepEqual(s.author.read(),defaultPlayProfile);assert.equal(s.author.authored,false)
  assert.equal(s.author.update('camera','fov',60),false);assert.equal(s.calls,0)
  assert.equal(s.author.update('camera','startPOV','third'),true)
  assert.equal(s.author.update('camera','fov',75),true)
  assert.equal(s.author.update('input','doubleTapMs',320),true)
  assert.equal(s.calls,3);assert.equal(s.h.document.playProfile.camera.startPOV,'third')
  assert.equal(s.h.document.playProfile.camera.fov,75)
  assert.equal(s.h.document.playProfile.input.doubleTapMs,320)
  assert.equal(s.author.reset(),true);assert.equal(s.h.document.playProfile,undefined)
  s.h.undo();assert.equal(s.h.document.playProfile.input.doubleTapMs,320)
  s.h.redo();assert.equal(s.h.document.playProfile,undefined)
  assert.equal(s.author.reset(),false);assert.equal(s.calls,4)
  assert.equal(s.h.document.name,'teste');assert.equal(s.h.canRedo,false)
})
test('invalid or during-play edits never reach history and do not corrupt future',()=>{
  const s=setup()
  s.author.update('feedback','motion',false);s.h.undo()
  for(const [group,key,value] of [['camera','distance',NaN],['camera','response',0],['camera','startPOV','free'],['input','lookSensitivity',Infinity],['input','doubleTapMs',250.5],['feedback','contact','false'],['hardware','reducedMotion',true]]){
    assert.throws(()=>s.author.update(group,key,value))
  }
  s.editMode(false);assert.throws(()=>s.author.reset());assert.throws(()=>s.author.update('camera','fov',75))
  assert.equal(s.calls,1);assert.equal(s.h.canRedo,true);assert.equal(s.h.document.playProfile,undefined)
  s.h.redo();assert.equal(s.h.document.playProfile.feedback.motion,false)
})
// Minimal DOM contract for panel event routing; actual Studio browser is a
// separate integration gate. This test does not claim a native UI smoke.
class Element{
  constructor(tag,ownerDocument){this.tagName=tag;this.ownerDocument=ownerDocument;this.children=[];this.value=''}
  append(...elements){for(const el of elements){this.children.push(el);el.parent=this}}
  prepend(el){this.children.unshift(el);el.parent=this}
  setAttribute(){}
  remove(){this.parent.children=this.parent.children.filter(el=>el!==this)}
  get valueAsNumber(){return this.value===''?NaN:Number(this.value)}
}
test('modular panel controls sync with host undo/load; hardware only status, invalid values restore previous',()=>{
  const s=setup();let reduced=false
  const dom={createElement:tag=>new Element(tag,dom)},container=dom.createElement('div')
  const panel=mountPlayProfilePanel(container,{...s.ports,hardware:()=>({reducedMotion:reduced})})
  function find(id,node=container){return node.id===id?node:node.children.map(el=>find(id,el)).find(Boolean)}
  const fov=find('lab-play-profile-fov'),pov=find('lab-play-profile-startPOV')
  const reset=find('lab-play-profile-reset'),device=find('lab-play-profile-device'),error=find('lab-play-profile-error')
  assert.equal(fov.value,'60');assert.equal(reset.disabled,true);assert.equal(s.calls,0)
  fov.value='75';fov.onchange();assert.equal(s.h.document.playProfile.camera.fov,75)
  pov.value='third';pov.onchange();assert.equal(s.h.document.playProfile.camera.startPOV,'third')
  fov.value='';fov.onchange();assert.equal(fov.value,'75');assert.match(error.value,/Perfil/)
  const before=s.h.document;reduced=true;panel.sync();assert.match(device.value,/movimento reduzido/);assert.deepEqual(s.h.document,before)
  s.h.undo();panel.sync();assert.equal(pov.value,'first')
  s.editMode(false);panel.sync();assert.equal(reset.disabled,true)
  fov.value='80';fov.onchange();assert.equal(fov.value,'75')
  s.editMode(true);panel.sync();reset.onclick();assert.equal(s.h.document.playProfile,undefined);assert.equal(fov.value,'60')
  panel.dispose();assert.equal(container.children.length,0)
})
test('manual focus author field reports true HDR availability and motion blocks; absent value is zero',()=>{
  const s=setup();let hdrActive=false,reducedMotion=false
  const dom={createElement:tag=>new Element(tag,dom)},container=dom.createElement('div')
  const panel=mountPlayProfilePanel(container,{...s.ports,hardware:()=>({hdrActive,reducedMotion})})
  function find(id,node=container){return node.id===id?node:node.children.map(el=>find(id,el)).find(Boolean)}
  const focus=find('lab-play-profile-focusDistance'),device=find('lab-play-profile-device'),error=find('lab-play-profile-error')
  assert.equal(focus.value,'0');assert.equal(s.calls,0)
  focus.onchange();assert.equal(s.calls,0)
  focus.value='.1';focus.onchange();assert.equal(s.calls,0);assert.equal(focus.value,'0');assert.match(error.value,/Perfil/)
  focus.value='4';focus.onchange();assert.equal(s.calls,1);assert.equal(s.h.document.playProfile.feedback.focusDistance,4)
  assert.match(device.value,/foco indisponível sem HDR ativo/)
  hdrActive=true;panel.syncHardware();assert.match(device.value,/foco disponível ao jogar/)
  reducedMotion=true;panel.syncHardware();assert.match(device.value,/foco bloqueado por redução de movimento/)
  assert.equal(s.calls,1);s.h.undo();panel.sync();assert.equal(focus.value,'0')
  s.h.redo();panel.sync();assert.equal(focus.value,'4')
  panel.dispose()
})
