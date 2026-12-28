import test from 'node:test'
import assert from 'node:assert/strict'
import {history} from '../studio/history.js'
import {validateRigidProperties} from '../studio/rigid-properties.js'
import {createRigidPropertyAuthor,mountRigidPropertyPanel} from '../studio/rigid-properties-panel.js'
const entities=[{id:1,kind:'block',solid:true,dynamic:true},{id:2,kind:'block',solid:true,dynamic:false},{id:3,kind:'actor',solid:true}]
function setup(){let id=1,editable=true,calls=0;const h=history({entities:structuredClone(entities)},{load:doc=>structuredClone(doc),validate:doc=>doc.entities.forEach(validateRigidProperties)});const ports={document:()=>h.document,selection:()=>id,edit:fn=>{calls++;h.edit(fn)},canEdit:()=>editable};return {h,ports,author:createRigidPropertyAuthor(ports),select:x=>id=x,editMode:x=>editable=x,get calls(){return calls}}}
test('author follows stable selection, atomic existing history, no defaults on open or reset',()=>{
 const s=setup();assert.equal(s.author.read().profile,undefined);assert.equal(s.author.reset(),false);assert.equal(s.calls,0)
 assert.equal(s.author.update('mass',3),true);assert.equal(s.author.update('mass',3),false);s.select(2);assert.throws(()=>s.author.update('mass',3));assert.equal(s.author.update('friction',.2),true);s.h.undo();assert.equal(s.author.read().profile,undefined);assert.equal(s.h.canRedo,true)
 assert.throws(()=>s.author.update('friction',Infinity));assert.equal(s.h.canRedo,true);s.h.redo();assert.equal(s.author.read().profile.friction,.2);s.select(1);assert.equal(s.author.read().profile.mass,3)
 s.editMode(false);assert.throws(()=>s.author.reset());assert.throws(()=>s.author.update('mass',2));assert.equal(s.calls,2);s.editMode(true);assert.equal(s.author.reset(),true);assert.equal(s.author.read().profile,undefined)
})
class Element{constructor(tag,ownerDocument){this.tagName=tag;this.ownerDocument=ownerDocument;this.children=[];this.value=''}append(...items){for(const el of items){el.parent=this;this.children.push(el)}}setAttribute(){}remove(){this.parent.children=this.parent.children.filter(el=>el!==this)}get valueAsNumber(){return this.value===''?NaN:Number(this.value)}}
test('panel displays selected eligibility, clears override, reports invalid values without committing and follows undo',()=>{
 const s=setup(),dom={createElement:tag=>new Element(tag,dom)},container=dom.createElement('div'),panel=mountRigidPropertyPanel(container,s.ports)
 const find=(id,node=container)=>node.id===id?node:node.children.map(el=>find(id,el)).find(Boolean),mass=find('lab-rigid-mass'),friction=find('lab-rigid-friction'),error=find('lab-rigid-properties-error')
 assert.equal(mass.value,'');mass.value='4';mass.onchange();assert.equal(s.author.read().profile.mass,4);mass.value='101';mass.onchange();assert.match(error.value,/Massa/);assert.equal(mass.value,'4');assert.equal(s.calls,1)
 mass.value='';mass.onchange();assert.equal(s.author.read().profile,undefined);s.h.undo();panel.sync();assert.equal(mass.value,'4');s.select(2);panel.sync();assert.equal(mass.disabled,true);friction.value='0';friction.onchange();assert.equal(s.author.read().profile.friction,0)
 s.select(3);panel.sync();assert.equal(panel.element.hidden,true);panel.dispose();assert.equal(container.children.length,0)
})
