import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,validate,makeWorld,worldExtent} from '../studio/world.js'
import {history} from '../studio/history.js'
import {compileStudioLocalLights} from '../studio/local-light-authoring.js'
import {createLocalLightAuthor,mountLocalLightPanel,canPlaceLocalLight,placeLocalLight} from '../studio/local-light-panel.js'
import {localLightBudget} from '@travessia/engine/local-lights'
import {publishedGameHtml} from '../studio/published-game-shell.js'

function setup(doc=blank()){
 let calls=0,editable=true
 const h=history(doc,{load:validate,validate})
 const ports={document:()=>h.document,extent:()=>worldExtent(h.document),edit:fn=>{calls++;h.edit(fn)},canEdit:()=>editable}
 return {h,ports,author:createLocalLightAuthor(ports),mode:v=>editable=v,get calls(){return calls}}
}
class Element{
 constructor(tag,ownerDocument){this.tagName=tag;this.ownerDocument=ownerDocument;this.children=[];this.value=''}
 append(...items){for(const el of items){el.parent=this;this.children.push(el)}}
 replaceChildren(...items){this.children=[];this.append(...items)}
 setAttribute(){}
 remove(){this.parent.children=this.parent.children.filter(el=>el!==this)}
 get valueAsNumber(){return this.value===''?NaN:Number(this.value)}
}
function mount(s){
 const dom={createElement:tag=>new Element(tag,dom)},container=dom.createElement('div'),panel=mountLocalLightPanel(container,s.ports)
 const find=(id,node=container)=>node.id===id?node:node.children.map(el=>find(id,el)).find(Boolean)
 return {container,panel,field:id=>find('lab-light-'+id)}
}
test('manual point/spot byte exact to old native contract, no legacy materialized',()=>{
 const s=setup(),before=s.h.document
 assert.equal(s.calls,0);assert.equal(before.localLights,undefined)
 s.author.add('point');s.author.add('spot')
 const expected={version:1,lights:[
  {id:'light-1',kind:'point',color:0xffad52,intensity:8,range:4,position:{x:0,y:1.5,z:0}},
  {id:'light-2',kind:'spot',color:0xffad52,intensity:8,range:4,position:{x:0,y:1.5,z:0},spot:{yaw:0,pitch:-45,halfAngle:30,penumbra:.3}}
 ]}
 assert.equal(JSON.stringify(s.h.document.localLights),JSON.stringify(expected));assert.equal(s.calls,2)
 s.h.undo();s.h.undo();assert.deepEqual(s.h.document,before)
})
test('mounted native author places point and spot once each on actual sloped generated terrain; exact history and published JSON',()=>{
 const s=setup({...blank(),relief:'hills',amplitude:4}),{container,panel,field}=mount(s)
 try{
  assert.equal(canPlaceLocalLight(container),true)
  const initial=s.h.document,at={x:3.125,z:-6.75}
  assert.equal(placeLocalLight(container,'point',at),'light-1')
  const first=s.h.document;assert.equal(s.calls,1);assert.equal(field('select').value,'light-1')
  assert.deepEqual(first.localLights.lights[0].position,{x:3.125,y:1.5,z:-6.75})
  assert.equal(placeLocalLight(container,'spot',{x:-4.25,z:2.875}),'light-2')
  const second=s.h.document;assert.equal(s.calls,2);assert.equal(field('select').value,'light-2');assert.equal(field('position-x').value,'-4.25')
  assert.deepEqual(second.localLights.lights[1].position,{x:-4.25,y:1.5,z:2.875});assert.deepEqual(second.localLights.lights[0],first.localLights.lights[0])
  const terrain=makeWorld(second).field,compiled=compileStudioLocalLights(second,worldExtent(second),terrain)
  for(const [i,l] of second.localLights.lights.entries()){
   const {x,z}=l.position;assert.equal(compiled.lights[i].position.y,1.5+terrain.height(x,z))
   assert.equal(compiled.lights[i].position.x,x);assert.equal(compiled.lights[i].position.z,z)
  }
  assert.ok(compiled.lights.some(l=>l.position.y!==1.5))
  s.h.undo();panel.sync();assert.deepEqual(s.h.document,first);assert.equal(field('select').value,'light-1')
  s.h.undo();panel.sync();assert.deepEqual(s.h.document,initial)
  s.h.redo();s.h.redo();panel.sync();assert.deepEqual(s.h.document,second)
  const reopened=history(JSON.parse(JSON.stringify(second)),{load:validate,validate}).document;assert.deepEqual(reopened,second)
  const html=publishedGameHtml({document:JSON.stringify(reopened),style:'/* proof */',runtime:'/* proof */',licenses:''})
  assert.deepEqual(JSON.parse(html.match(/id="travessia-world">([^<]*)<\/script>/)[1]),second)
 }finally{panel.dispose()}
})
test('invalid coordinates, absent/cancelled point, wrong owner, edit denial and four-light budget preserve exact document and future',()=>{
 const s=setup(),{container,panel,field}=mount(s),other=setup(),second=mount(other)
 try{
  placeLocalLight(container,'point',{x:1,z:2});placeLocalLight(container,'spot',{x:2,z:3});s.h.undo();panel.sync()
  const saved=s.h.document,calls=s.calls
  for(const point of [undefined,null,{}, {x:0},{x:1,z:2,y:0},{x:'1',z:2},{x:Infinity,z:2},{x:1,z:NaN},{x:worldExtent(saved)+1,z:0},Object.create({x:1,z:2})]){
   assert.throws(()=>placeLocalLight(container,'point',point));assert.deepEqual(s.h.document,saved);assert.equal(s.calls,calls);assert.equal(s.h.canRedo,true)
  }
  assert.throws(()=>placeLocalLight(container,'bad',{x:1,z:2}));assert.deepEqual(s.h.document,saved)
  assert.throws(()=>placeLocalLight({},'point',{x:1,z:2}));assert.deepEqual(s.h.document,saved)
  assert.equal(other.calls,0);assert.equal(canPlaceLocalLight(second.container),true)
  s.mode(false);assert.equal(canPlaceLocalLight(container),false)
  assert.throws(()=>placeLocalLight(container,'point',{x:1,z:2}));assert.deepEqual(s.h.document,saved);assert.equal(s.h.canRedo,true);assert.equal(s.calls,calls)
  s.mode(true);s.h.redo();panel.sync()
  while(s.author.read().lights.length<localLightBudget)placeLocalLight(container,'point',{x:0,z:0})
  assert.equal(localLightBudget,4);assert.equal(canPlaceLocalLight(container),false);assert.equal(field('add-point').disabled,true)
  const full=s.h.document,fullCalls=s.calls;assert.throws(()=>placeLocalLight(container,'spot',{x:0,z:0}));assert.deepEqual(s.h.document,full);assert.equal(s.calls,fullCalls)
  panel.dispose();assert.equal(canPlaceLocalLight(container),false)
  assert.throws(()=>placeLocalLight(container,'point',{x:1,z:2}));assert.equal(s.calls,fullCalls)
 }finally{panel.dispose();second.panel.dispose()}
})

test('ready-element host port is frozen, old/replaced/disposed owners cannot author another project',()=>{
 const first=setup(),second=setup(),{container,panel}=mount(first)
 const old=container.localLightPlacement
 assert.ok(Object.isFrozen(old));assert.deepEqual(Object.keys(old),['available','place'])
 assert.equal(old.available(),true);assert.equal(old.place('point',{x:1,z:2}),'light-1')
 const next=mountLocalLightPanel(container,second.ports),current=container.localLightPlacement
 try{
  assert.notEqual(old,current);assert.equal(old.available(),false);assert.throws(()=>old.place('spot',{x:2,z:3}))
  assert.equal(first.calls,1);assert.equal(second.calls,0)
  panel.dispose();assert.equal(container.localLightPlacement,current)
  assert.equal(current.place('spot',{x:-2,z:3}),'light-1');assert.equal(second.calls,1)
  next.dispose();assert.equal(container.localLightPlacement,undefined);assert.equal(current.available(),false)
  assert.throws(()=>current.place('point',{x:1,z:2}));assert.equal(second.calls,1)
 }finally{panel.dispose();next.dispose()}
})
