import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,worldExtent} from '../studio/world.js'
import {history} from '../studio/history.js'
import {createNpcPatrolAuthor,mountNpcPatrolPanel} from '../studio/authoring/moving-npc-panel.js'
import {saveRecipe,bindRecipe} from '../studio/authoring/library.js'
import {postureRecipe} from '../studio/authoring/behavior.js'
const actor=(id,x=-3)=>({id,kind:'actor',x,z:0,y:0,yaw:0,scale:1,solid:true})
const source=()=>({...blank(),entities:[actor(1),actor(2,4),{...actor(3,8),kind:'block'}]})
function fixture(doc=source()){
 let id=1,editable=true,calls=0
 const h=history(doc,{load:validate,validate}),ports={document:()=>h.document,selection:()=>id,extent:worldExtent,edit:fn=>{h.edit(fn);calls++},canEdit:()=>editable}
 return {h,ports,author:createNpcPatrolAuthor(ports),select:x=>id=x,editMode:x=>editable=x,get calls(){return calls}}
}
test('typed patrol author uses existing history, exact identity, one atomic Apply and removal, no opt-in on open',()=>{
 const t=fixture(),base=t.h.document
 assert.equal(t.author.read().eligible,true);assert.equal(t.author.read().profile,undefined);assert.deepEqual(t.h.document,base);assert.equal(t.calls,0)
 assert.equal(t.author.enable(),true);assert.equal(t.author.enable(),false)
 let a=t.author.read().profile,next=structuredClone(a)
 next.points=[{x:-3,z:0},{x:3,z:0},{x:3,z:2}];next.speed=1.7;next.range=6;next.halfAngle=1.5;next.memory=.6
 assert.equal(t.author.apply(1,a,next),true);assert.deepEqual(t.author.read().profile,next)
 assert.equal(t.author.apply(1,next,next),false);assert.equal(t.calls,2)
 t.select(2);assert.throws(()=>t.author.apply(1,next,next),/seleção mudou/);assert.equal(t.author.enable(),true)
 const saved=t.h.document;assert.equal(saved.npcPatrols.actors.length,2)
 t.h.undo();assert.deepEqual(t.h.document.npcPatrols.actors,[next]);assert.equal(t.h.canRedo,true)
 t.h.redo();assert.deepEqual(t.h.document,saved)
 t.select(1);assert.equal(t.author.remove(1,next),true);assert.equal(t.h.document.npcPatrols.actors[0].actorId,2)
 t.select(2);assert.equal(t.author.remove(2,t.author.read().profile),true);assert.equal(t.h.document.npcPatrols,undefined)
 assert.deepEqual(t.h.document,base);t.h.undo();assert.equal(t.h.document.npcPatrols.actors[0].actorId,2)
})
test('invalid fields, stale edit, unsupported mode, owner conflict and edit lock do not enter history',()=>{
 const t=fixture();t.author.enable();const a=t.author.read().profile,b=structuredClone(a);b.speed=1.8;t.author.apply(1,a,b);t.h.undo()
 const prior=t.h.document
 for(const edit of [p=>p.speed=Infinity,p=>p.points[0].x=31,p=>p.points[1]=p.points[0],p=>p.points.pop(),p=>p.memory=-1,p=>p.range=0,p=>p.halfAngle=0,p=>p.points=Array(9).fill({x:0,z:0})]){
  const invalid=structuredClone(a);edit(invalid);assert.throws(()=>t.author.apply(1,a,invalid),/Patrulha/);assert.deepEqual(t.h.document,prior);assert.equal(t.h.canRedo,true)
 }
 assert.throws(()=>t.author.apply(1,b,a),/modificada/)
 t.editMode(false);assert.throws(()=>t.author.remove(1,a),/Saia/);assert.equal(t.calls,2)
 for(const [doc,reason] of [[{...source(),worldSize:256},/64 m/],[{...source(),entities:[{...actor(1),scale:2}]},/escala 1/]]){
  const q=fixture(doc);assert.equal(q.author.read().eligible,false);assert.match(q.author.read().reason,reason);assert.throws(q.author.enable,reason);assert.equal(q.calls,0)
 }
 const conflict=source();saveRecipe(conflict,'behavior','vigia',postureRecipe({range:5,halfAngle:1.3,memory:1,hold:0,priority:1,rest:'idle',alert:'talk'}));bindRecipe(conflict,'vigia',1)
 const q=fixture(conflict);assert.equal(q.author.read().eligible,false);assert.throws(q.author.enable,/competir/);assert.equal(q.calls,0)
 const max={...blank(),entities:[1,2,3,4,5].map(i=>actor(i,i*2))},m=fixture(max);for(let i=1;i<=4;i++){m.select(i);m.author.enable()}m.select(5);assert.equal(m.author.read().eligible,false);assert.throws(m.author.enable,/quatro/);assert.equal(m.calls,4)
})
class Element{
 constructor(tag,ownerDocument){this.tagName=tag;this.ownerDocument=ownerDocument;this.children=[];this.value=''}
 append(...items){for(const el of items){el.parent=this;this.children.push(el)}}
 replaceChildren(...items){this.children=[];this.append(...items)}
 setAttribute(){}
 remove(){this.parent.children=this.parent.children.filter(el=>el!==this)}
 get valueAsNumber(){return this.value===''?NaN:Number(this.value)}
}
test('mounted actor inspector uses draft, bounded point controls, error without commit, undo and disabled world',()=>{
 const t=fixture(),dom={createElement:tag=>new Element(tag,dom)},container=dom.createElement('div'),panel=mountNpcPatrolPanel(container,t.ports)
 const find=(id,node=container)=>node.id===id?node:node.children.map(child=>find(id,child)).find(Boolean)
 const btn=id=>find('lab-npc-patrol-'+id),set=(id,v)=>{const input=btn(id);input.value=String(v);input.oninput()}
 assert.equal(btn('enable').disabled,false);btn('enable').onclick();assert.equal(t.calls,1);assert.equal(btn('enable').hidden,true)
 set('point-1-x',3);set('speed',1.7);set('range',6);set('halfAngle',90);set('memory',.6);btn('add').onclick()
 assert.equal(t.calls,1);assert.equal(t.author.read().profile.points.length,2);set('point-2-z',2)
 btn('apply').onclick();assert.equal(t.calls,2);assert.equal(t.author.read().profile.points.length,3);assert.equal(t.author.read().profile.halfAngle,Math.PI/2)
 set('speed',3);btn('apply').onclick();assert.match(btn('error').value,/Patrulha/);assert.equal(t.calls,2)
 set('speed',1.7);for(let i=0;i<5;i++)btn('add').onclick();assert.equal(btn('add').disabled,true)
 for(let i=7;i>=2;i--)btn('point-'+i+'-remove').onclick();assert.equal(btn('point-0-remove').disabled,true)
 t.editMode(false);panel.sync();btn('apply').onclick();assert.match(btn('error').value,/Saia/);assert.equal(t.calls,2)
 t.editMode(true);panel.sync();t.h.undo();panel.sync();assert.equal(btn('speed').value,'1.4')
 t.select(3);panel.sync();assert.equal(panel.element.hidden,true);t.select(1);panel.sync();btn('remove').onclick();assert.equal(t.h.document.npcPatrols,undefined)
 panel.dispose();assert.equal(container.children.length,0)
})
