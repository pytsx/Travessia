import test from 'node:test'
import assert from 'node:assert/strict'
import {mountEcologyPanel} from '../studio/ecology-panel.js'

// Small controlled DOM port. Tests the actual panel's allocation, callbacks,
// pointer capture, async admission and cartography calls without a WebGL
// context or mutation of the authoring model by the shell.
function fixture(){
 const nodes=new Map(),canvases=[],oldDocument=globalThis.document
 const no=()=>{}
 class Node{
  constructor(tag='div'){this.tag=tag;this.attrs=new Map();this.style={};this.dataset={};this.children=[];this.parent=null;this.hidden=false;this.textContent='';this.value='';this.draws=0;this.contexts=0;this.capture=null;this.width=tag==='canvas'?300:0;this.height=tag==='canvas'?150:0}
  set id(id){this._id=id;nodes.set(id,this)}
  get id(){return this._id}
  set value(v){this._value=String(v)}
  get value(){return this._value}
  get ownerDocument(){return globalThis.document}
  get options(){return this.children.filter(child=>child.tag==='option')}
  querySelector(tag){
   for(const child of this.children){if(child.tag===tag)return child;const match=child.querySelector(tag);if(match)return match}
   return null
  }
  set innerHTML(html){
   // The native chart header and select options also exist when they have
   // no ID. Preserve actual parent/child structure for the wind projection.
   const stack=[this],voidTags=new Set(['input','br','img','hr','meta','link'])
   for(const match of html.matchAll(/<(\/?)([a-z][\w-]*)\b([^>]*)>/gi)){
    const [,closing,tag,attributes]=match
    if(closing){assert.equal(stack.pop().tag,tag);continue}
    const child=new Node(tag),id=/\bid="([^"]+)"/.exec(attributes)?.[1],parent=stack.at(-1)
    if(id)child.id=id
    child.value=/\bvalue="([^"]*)"/.exec(attributes)?.[1]??''
    parent.append(child)
    if(tag==='option'&&parent.options.length===1)parent.value=child.value
    if(!voidTags.has(tag))stack.push(child)
   }
   assert.equal(stack.length,1)
  }
  append(...children){for(const child of children){child.remove();this.children.push(child);child.parent=this}}
  insertBefore(child,before){child.remove();const i=this.children.indexOf(before);assert(i>=0);this.children.splice(i,0,child);child.parent=this}
  remove(){if(this.parent){this.parent.children.splice(this.parent.children.indexOf(this),1);this.parent=null}}
  setAttribute(k,v){this.attrs.set(k,String(v))}
  getAttribute(k){return this.attrs.get(k)??null}
  hasAttribute(k){return this.attrs.has(k)}
  removeAttribute(k){this.attrs.delete(k)}
  toggleAttribute(k,on){if(on??!this.hasAttribute(k))this.setAttribute(k,'');else this.removeAttribute(k)}
  setPointerCapture(id){this.capture=id}
  hasPointerCapture(id){return this.capture===id}
  releasePointerCapture(id){assert.equal(this.capture,id);this.capture=null;this.onlostpointercapture?.()}
  getBoundingClientRect(){return {left:0,top:0,width:896,height:896}}
  getContext(kind){
   assert.equal(kind,'2d');assert(this.width>0&&this.height>0,'no context for inactive canvas')
   this.contexts++
   return {createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:()=>this.draws++,
    drawImage:()=>this.draws++,beginPath:no,moveTo:no,lineTo:no,stroke:no,fill:no,arc:no,save:no,restore:no,
    translate:no,rotate:no,closePath:no}
  }
 }
 const node=tag=>{const n=new Node(tag);if(tag==='canvas')canvases.push(n);return n}
 globalThis.document={createElement:node,getElementById:k=>nodes.get(k)??null}
 const root=node('div'),main=node('div'),view=node('div'),tool=node('button')
 tool.id='ws-ecology';root.querySelector=s=>s==='.ws-main'?main:view
 const el=k=>nodes.get('eco-'+k)
 const doc={seed:4172,entities:[]},field={height:()=>0}
 let edits=0,nextPrepare=()=>Promise.resolve(),allowed=true
 const panel=mountEcologyPanel({doc:()=>doc,terrain:()=>field,extent:()=>32,prepare:()=>nextPrepare(),allowed:()=>allowed,
  edit:fn=>{edits++;fn(doc)},frame:no,stats:()=>({resident:0,draws:0,triangles:0,textures:0})})
 panel.connect(root,{open:no})
 const [canvas,bed]=canvases
 const context=(key,on)=>{root.toggleAttribute(key,on);panel.contextChanged()}
 function pointer(x=448,z=448,id=7){return {clientX:x,clientY:z,pointerId:id,button:0,preventDefault:no}}
 return {root,tool,el,doc,field,panel,canvas,bed,context,pointer,canvases,get edits(){return edits},
  deferPrepare(fn){nextPrepare=fn},allow(v){allowed=v},restore(){globalThis.document=oldDocument}}
}
const dims=f=>[f.canvas.width,f.canvas.height,f.bed.width,f.bed.height]
const flush=()=>new Promise(resolve=>setImmediate(resolve))
test('map exposure follows explicit Play/document context, releases both backing stores and keeps the selected brush',async()=>{
 const f=fixture()
 try{
  assert.deepEqual(dims(f),[0,0,0,0]);assert.equal(f.canvas.parent,null);assert.equal(f.panel.coversWorld,false)
  f.tool.onclick();assert.equal(f.panel.coversWorld,true);assert.deepEqual(dims(f),[896,896,896,896]);assert.equal(f.canvas.parent,f.el('chart'))
  f.el('meadow').onclick();f.el('radius').value=7;f.el('layer').value='moisture';f.el('layer').onchange()
  f.canvas.onpointerdown(f.pointer(400,450));assert.equal(f.canvas.capture,7);f.canvas.onpointermove(f.pointer(440,450))
  const doc=structuredClone(f.doc),draws=f.canvas.draws+f.bed.draws
  f.context('data-play',true)
  assert.equal(f.canvas.capture,null);assert.equal(f.canvas.parent,null);assert.deepEqual(dims(f),[0,0,0,0]);assert.equal(f.el('chart').hidden,true);assert.equal(f.el('panel').hidden,true);assert.equal(f.panel.coversWorld,false)
  assert.equal(f.tool.getAttribute('aria-pressed'),'true','requested map remains open')
  f.canvas.onpointerup(f.pointer(440,450));f.canvas.onpointerdown(f.pointer());f.canvas.onpointermove(f.pointer());f.panel.sync();f.panel.contextChanged()
  assert.equal(f.edits,0);assert.equal(f.canvas.capture,null);assert.equal(f.canvas.draws+f.bed.draws,draws)
  f.context('data-play',false)
  assert.equal(f.panel.coversWorld,true);assert.equal(f.canvas.parent,f.el('chart'));assert.deepEqual(dims(f),[896,896,896,896])
  assert.equal(f.el('meadow').getAttribute('aria-pressed'),'true');assert.equal(f.el('radius').value,'7');assert.equal(f.el('layer').value,'moisture');assert.deepEqual(f.doc,doc)
  const counts=f.canvas.contexts+f.bed.contexts;f.panel.contextChanged();assert.equal(f.canvas.contexts+f.bed.contexts,counts,'idempotent notifications do not rasterize')
  f.context('data-document',true);assert.deepEqual(dims(f),[0,0,0,0]);assert.equal(f.canvas.parent,null)
  f.context('data-play',true);f.context('data-document',false);assert.deepEqual(dims(f),[0,0,0,0],'either context suspends map')
  f.context('data-play',false);assert.deepEqual(dims(f),[896,896,896,896])
  f.canvas.onpointerdown(f.pointer());f.canvas.onpointerup(f.pointer());await flush()
  assert.equal(f.edits,1);assert.equal(f.doc.ecology.strokes[0].kind,'meadow');assert.equal(f.doc.ecology.strokes[0].radius,7)
  const authored=structuredClone(f.doc)
  f.el('view').onclick();assert.deepEqual(dims(f),[0,0,0,0]);f.context('data-document',true);f.context('data-document',false)
  assert.equal(f.panel.coversWorld,false);assert.equal(f.el('view').getAttribute('aria-pressed'),'true');assert.deepEqual(dims(f),[0,0,0,0]);assert.deepEqual(f.doc,authored)
  f.el('plan').onclick();assert.deepEqual(dims(f),[896,896,896,896]);f.el('close').onclick()
  f.context('data-document',true);f.context('data-document',false)
  assert.deepEqual(dims(f),[0,0,0,0]);assert.equal(f.tool.getAttribute('aria-pressed'),'false');assert.equal(f.canvases.length,2,'same canvas objects reused, no allocation leak')
 }finally{f.restore()}
})
test('asynchronous stroke cannot commit across a context exit/reenter or from a hidden panel',async()=>{
 const f=fixture()
 try{
  f.tool.onclick()
  let unblock;f.deferPrepare(()=>new Promise(resolve=>unblock=resolve))
  f.canvas.onpointerdown(f.pointer());f.canvas.onpointerup(f.pointer());assert(f.el('panel').hasAttribute('aria-busy'))
  f.context('data-document',true);f.context('data-document',false);assert.equal(f.panel.coversWorld,true)
  unblock();await flush()
  assert.equal(f.edits,0);assert.equal(f.doc.ecology,undefined);assert.equal(f.el('panel').hasAttribute('aria-busy'),false)
  assert.match(f.el('message').textContent,/mundo mudou/i)
  f.context('data-play',true)
  f.el('advance').onclick();await flush();assert.equal(f.edits,0)
  f.context('data-play',false);f.deferPrepare(()=>Promise.resolve());f.canvas.onpointerdown(f.pointer());f.canvas.onpointerup(f.pointer());await flush()
  assert.equal(f.edits,1);assert.equal(f.doc.ecology.strokes.length,1)
 }finally{f.restore()}
})
