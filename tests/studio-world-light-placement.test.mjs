import test from 'node:test'
import assert from 'node:assert/strict'
import {worldLightPlacement} from '../studio/workspace/world-canvas.js'
import {blank,validate,worldExtent,makeWorld} from '../studio/world.js'
import {history} from '../studio/history.js'
import {mountLocalLightPanel,placeLocalLight,canPlaceLocalLight} from '../studio/local-light-panel.js'
import {compileStudioLocalLights} from '../studio/local-light-authoring.js'

// Native owner and exact stage1 author in a minimal DOM event fixture. The
// browser proof separately validates actual trusted capture and layout.
class Element{
 constructor(tag,ownerDocument){this.tagName=tag;this.ownerDocument=ownerDocument;this.children=[];this.value='';this.listeners=new Map();this.capture=null}
 append(...items){for(const el of items){el.parent=this;this.children.push(el)}}
 replaceChildren(...items){this.children=[];this.append(...items)}
 setAttribute(){}
 remove(){this.parent.children=this.parent.children.filter(el=>el!==this)}
 get valueAsNumber(){return this.value===''?NaN:Number(this.value)}
 addEventListener(type,fn){const list=this.listeners.get(type)??[];list.push(fn);this.listeners.set(type,list)}
 dispatch(type,event){for(const fn of this.listeners.get(type)??[]){fn(event);if(event.stopped)break}return event}
 getBoundingClientRect(){return {left:0,right:800,top:0,bottom:600}}
 setPointerCapture(id){this.capture=id}
 hasPointerCapture(id){return this.capture===id}
 releasePointerCapture(id){assert.equal(this.capture,id);this.capture=null}
 focus(){}
}
function fixture(){
 const dom={createElement:tag=>new Element(tag,dom)},root=dom.createElement('div'),canvas=dom.createElement('canvas'),events=dom.createElement('window'),container=dom.createElement('div')
 const h=history({...blank(),relief:'hills',amplitude:4},{load:validate,validate})
 let calls=0,revision=1,selected='',editable=true,hitInfo={id:'',handle:false,at:{x:3.125,z:-6.75}},rays=0
 const messages=[],states=[]
 const panel=mountLocalLightPanel(container,{document:()=>h.document,extent:()=>worldExtent(h.document),edit:fn=>{h.edit(fn);calls++;revision++},canEdit:()=>editable})
 const owner=()=>editable&&canPlaceLocalLight(container)?{revision,selected}:null
 const f=worldLightPlacement({root,canvas,events,owner,hit:()=>{rays++;return hitInfo},place:(kind,at)=>placeLocalLight(container,kind,at),onState:kind=>states.push(kind),message:s=>messages.push(s)})
 const event=(type,extra={},target=root)=>target.dispatch(type,{target:canvas,button:0,isPrimary:true,pointerId:7,clientX:400,clientY:300,preventDefault(){this.prevented=true},stopImmediatePropagation(){this.stopped=true},...extra})
 return {h,canvas,root,events,panel,tool:f,event,messages,states,get calls(){return calls},get rays(){return rays},
  editMode:v=>{editable=v;f.check()},advanceRevision:()=>{revision++;f.check()},select:v=>{selected=v;f.check()},hit:v=>{hitInfo=v},
  click(){const down=event('pointerdown'),up=event('pointerup');return {down,up,click:event('click')}}}
}
test('armed native canvas placement commits one real point and spot, consumes only owned click, and persists exact history',()=>{
 const f=fixture(),original=f.h.document
 try{
  const ordinary=f.click();assert.equal(ordinary.down.stopped,undefined);assert.equal(ordinary.up.stopped,undefined);assert.equal(ordinary.click.stopped,undefined);assert.equal(f.rays,0)
  assert.equal(f.tool.arm('point'),true);const a=f.click();assert.ok(a.down.stopped&&a.up.stopped&&a.click.stopped)
  assert.equal(f.calls,1);assert.equal(f.tool.kind,null);assert.equal(f.canvas.capture,null);assert.equal(f.rays,2)
  const point=f.h.document;assert.deepEqual(point.localLights.lights[0].position,{x:3.125,y:1.5,z:-6.75})
  assert.equal(f.tool.arm('spot'),true);f.hit({id:'',handle:false,at:{x:-2.5,z:4.375}});f.event('pointerdown')
  // Minor movement is still a deliberate click; place at current native ray.
  f.hit({id:'',handle:false,at:{x:-2.49,z:4.375}});f.event('pointerup',{clientX:402});f.event('click')
  assert.equal(f.calls,2);const both=f.h.document;assert.deepEqual(both.localLights.lights[1].position,{x:-2.49,y:1.5,z:4.375});assert.deepEqual(both.localLights.lights[0],point.localLights.lights[0])
  const field=makeWorld(both).field,lights=compileStudioLocalLights(both,worldExtent(both),field)
  assert.equal(lights.lights[1].position.y,1.5+field.height(-2.49,4.375))
  f.h.undo();assert.deepEqual(f.h.document,point);f.h.undo();assert.deepEqual(f.h.document,original);f.h.redo();f.h.redo();assert.deepEqual(f.h.document,both)
  assert.deepEqual(history(JSON.parse(JSON.stringify(both)),{load:validate,validate}).document,both)
  const after=f.click();assert.equal(after.down.stopped,undefined);assert.equal(after.click.stopped,undefined);assert.equal(f.calls,2)
 }finally{f.panel.dispose()}
})
test('stale owner, drag, focus loss, pointer cancellation and wrong pointer cannot place or swallow next ordinary gesture',()=>{
 const cases=[
  f=>f.advanceRevision(),f=>f.select('9'),f=>f.editMode(false),f=>f.event('pointermove',{clientX:410}),f=>f.event('pointercancel'),
  f=>f.event('lostpointercapture'),f=>f.event('blur',{},f.events),f=>f.event('resize',{},f.events),f=>f.event('wheel'),
  f=>f.event('keydown',{key:'Escape'},f.events),f=>f.event('pointerdown',{pointerId:8,isPrimary:false})
 ]
 for(const change of cases){
  const f=fixture(),before=f.h.document
  try{
   f.tool.arm('point');assert.ok(f.event('pointerdown').stopped)
   change(f);f.event('pointerup');f.event('click')
   assert.equal(f.calls,0);assert.deepEqual(f.h.document,before);assert.equal(f.tool.kind,null);assert.equal(f.canvas.capture,null)
   f.editMode(true);const next=f.click();assert.equal(next.down.stopped,undefined);assert.equal(next.click.stopped,undefined)
  }finally{f.panel.dispose()}
 }
 const f=fixture()
 try{
  f.tool.arm('point');f.event('pointerdown')
  assert.equal(f.event('pointerup',{pointerId:8}).stopped,undefined);assert.equal(f.calls,0);assert.equal(f.canvas.capture,7)
  f.event('pointerup');f.event('click');assert.equal(f.calls,1)
 }finally{f.panel.dispose()}
})
test('occupied/gizmo/outside/invalid ray and modifiers never submit light; 4-budget denial leaves manual owner intact',()=>{
 const f=fixture(),before=f.h.document
 try{
  for(const info of [null,{id:'1',at:{x:1,z:2}},{id:'',handle:true,at:{x:1,z:2}},{id:'',at:{x:Infinity,z:0}},{id:'',at:{x:99,z:0}}]){
   f.hit(info);f.tool.arm('point');f.click();assert.equal(f.calls,0);assert.deepEqual(f.h.document,before)
  }
  f.hit({id:'',at:{x:1,z:2}})
  for(const extra of [{button:2},{shiftKey:true},{metaKey:true},{isPrimary:false},{target:f.root}]){
   f.tool.arm('point');assert.equal(f.event('pointerdown',extra).stopped,undefined);assert.equal(f.calls,0);assert.equal(f.tool.kind,null)
  }
  f.tool.arm('point');f.event('pointerdown');f.event('pointerup',{clientX:900});assert.equal(f.calls,0)
  for(let i=0;i<4;i++){assert.equal(f.tool.arm('point'),true);f.click()}
  assert.equal(f.tool.arm('spot'),false);assert.equal(f.calls,4);assert.equal(f.h.document.localLights.lights.length,4)
 }finally{f.panel.dispose()}
})
