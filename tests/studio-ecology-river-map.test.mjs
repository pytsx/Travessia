import test from 'node:test'
import assert from 'node:assert/strict'
import {mountEcologyPanel} from '../studio/ecology-panel.js'
import {blank,makeWorld,validate,worldExtent} from '../studio/world.js'
import {territory} from '@travessia/engine/living-environment'
import {environmentDefaults} from '../studio/environment.js'
import {landscape} from '../studio/authoring/landscape.js'

// Existing DOM/canvas port, with actual ImageData captured at the product
// map consumer. Terrain, river, history, stage and re-open are native.
function fixture(doc,field,extent){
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
   return {createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:(image)=>{this.draws++;this.raster=image.data},
    drawImage:()=>this.draws++,beginPath:no,moveTo:no,lineTo:no,stroke:no,fill:no,arc:no,save:no,restore:no,
    translate:no,rotate:no,closePath:no}
  }
 }
 const node=tag=>{const n=new Node(tag);if(tag==='canvas')canvases.push(n);return n}
 globalThis.document={createElement:node,getElementById:k=>nodes.get(k)??null}
 const root=node('div'),main=node('div'),view=node('div'),tool=node('button')
 tool.id='ws-ecology';root.querySelector=s=>s==='.ws-main'?main:view
 const el=k=>nodes.get('eco-'+k)
 
 let edits=0,nextPrepare=()=>Promise.resolve(),allowed=true
 const panel=mountEcologyPanel({doc:()=>doc,terrain:()=>field,extent:()=>extent,prepare:()=>nextPrepare(),allowed:()=>allowed,
  edit:fn=>{edits++;fn(doc)},frame:no,stats:()=>({resident:0,draws:0,triangles:0,textures:0})})
 panel.connect(root,{open:no})
 const [canvas,bed]=canvases
 const context=(key,on)=>{root.toggleAttribute(key,on);panel.contextChanged()}
 function pointer(x=448,z=448,id=7){return {clientX:x,clientY:z,pointerId:id,button:0,preventDefault:no}}
 return {root,tool,el,doc,field,panel,canvas,bed,context,pointer,canvases,get edits(){return edits},
  deferPrepare(fn){nextPrepare=fn},allow(v){allowed=v},restore(){globalThis.document=oldDocument}}
}

const size=896,blue=[71,189,244],iceBlue=[174,212,224],blocks=(size/2)**2
const colorAt=(a,i,j)=>Array.from(a.subarray((j*size+i)*4,(j*size+i)*4+3))
const same=(a,b)=>a.every((v,i)=>v===b[i])
const authored=()=>({...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},
 ecology:{...territory(42),strokes:[{kind:'river',points:[[-29,-6],[2,-8],[22,-4]],radius:2.5,strength:1,softness:.4,erase:false}]}})

function readMap(doc,field,layer='intent',countOn=null){
 const extent=worldExtent(doc),f=fixture(doc,field,extent)
 let calls=0,original
 if(countOn){const [obj,key]=countOn;original=obj[key];obj[key]=function(...args){calls++;return original.apply(this,args)}}
 try{
  f.tool.onclick()
  if(layer!=='intent'){calls=0;f.el('layer').value=layer;f.el('layer').onchange()}
  assert.ok(f.bed.raster)
  return {data:f.bed.raster,summary:f.el('summary').textContent,legend:f.el('water-map').textContent,hidden:f.el('water-map').hidden,calls}
 }finally{
  if(countOn)countOn[0][countOn[1]]=original
  f.restore()
 }
}
function compare(data,extent,depth,color,meshAt=null){
 const units=size/(2*extent)
 let wet=0,dry=0
 for(let j=0;j<size;j+=2)for(let i=0;i<size;i+=2){
  const x=(i+1)/units-extent,z=(j+1)/units-extent,d=depth(x,z),expected=Number.isFinite(d)&&d>0
  // The single authoritative sample applies only to its existing 2x2
  // block. No claim of sub-pixel shoreline or molecular flow.
  const found=same(colorAt(data,i,j),color)
  assert.equal(found,expected,JSON.stringify({x,z,d,color:colorAt(data,i,j)}))
  for(const [a,b] of [[i+1,j],[i,j+1],[i+1,j+1]])assert.deepEqual(colorAt(data,a,b),colorAt(data,i,j))
  if(expected){if(meshAt)assert.ok(meshAt(x,z),'wet sample must have native water triangle');wet++}else dry++
 }
 assert.equal(wet+dry,blocks)
 return {wet,dry}
}
function nativeMeshAt(river){
 const triangles=new Set()
 for(let i=0;i<river.triangles.length;i+=3)triangles.add(Array.from(river.triangles.slice(i,i+3)).sort((a,b)=>a-b).join(','))
 return (x,z)=>{
  const u=(x+river.edge)/river.step,v=(z+river.edge)/river.step,i=Math.min(river.n-2,Math.floor(u)),j=Math.min(river.n-2,Math.floor(v)),k=j*river.n+i
  const ids=u-i+v-j<=1?[k,k+1,k+river.n]:[k+river.n+1,k+river.n,k+1]
  return triangles.has(ids.sort((a,b)=>a-b).join(','))
 }
}
test('committed painted river map samples actual depth at every raster block; climate history and reopen match',()=>{
 const doc=authored(),{field}=makeWorld(validate(doc)),e=field.ecology,r=e.river,extent=worldExtent(doc),reports=[]
 const read=(layer='intent')=>{
  const checkpoint=e.checkpoint(),before=field.heights.slice(),p=readMap(doc,field,layer,[r,'sample'])
  assert.equal(p.calls,blocks);assert.match(p.legend,/nível atual/);assert.equal(p.hidden,false);assert.match(p.summary,/1 rio/)
  assert.deepEqual(e.checkpoint(),checkpoint);assert.deepEqual(field.heights,before)
  const stats=compare(p.data,extent,(x,z)=>r.sample(x,z)?.depth,blue,nativeMeshAt(r))
  return {...p,stats,lift:r.lift}
 }
 const start=read();reports.push({lift:start.lift,...start.stats})
 e.advanceDays(30,'dry');const dry=read('moisture');reports.push({lift:dry.lift,...dry.stats})
 e.advanceDays(100,'rain');const wet=read('moisture');reports.push({lift:wet.lift,...wet.stats})
 assert.notEqual(wet.lift,dry.lift);assert.ok(wet.stats.wet>dry.stats.wet)
 const checkpoint=JSON.parse(JSON.stringify(e.checkpoint())),saved=JSON.parse(JSON.stringify(doc))
 const {field:restored}=makeWorld(validate(saved),checkpoint),r2=restored.ecology.river
 assert.equal(r2.lift,r.lift);assert.deepEqual(restored.ecology.checkpoint(),checkpoint)
 const reopened=readMap(saved,restored,'moisture',[r2,'sample'])
 assert.deepEqual(reopened.data,wet.data);assert.equal(reopened.calls,blocks)
 assert.deepEqual(compare(reopened.data,extent,(x,z)=>r2.sample(x,z)?.depth,blue,nativeMeshAt(r2)),wet.stats)
 console.log({reports,blocksPerMap:blocks})
})

test('native valley including ice appears on map; no river is invented for inactive terrain or unknown authority',()=>{
 for(const frozen of [false,true]){
  const doc=blank();landscape(doc,'terrain',{width:6,amplitude:6,biome:'dark-forest'});landscape(doc,'river',{width:6,amplitude:6,biome:'dark-forest'})
  doc.terrainProfile.valley.frozen=frozen;doc.ecology=territory(42)
  const {field}=makeWorld(validate(doc));assert.equal(field.ecology.river,null);assert.ok(field.riverWater)
  const p=readMap(doc,field,'intent',[field,'depth']),stats=compare(p.data,worldExtent(doc),(x,z)=>field.depth(x,z),frozen?iceBlue:blue)
  assert.ok(stats.wet>0);assert.equal(p.calls,blocks);assert.match(p.summary,/1 rio/);assert.match(p.legend,frozen?/congelado/:/nível médio/)
  const saved=JSON.parse(JSON.stringify(doc)),{field:again}=makeWorld(validate(saved))
  assert.deepEqual(readMap(saved,again).data,p.data)
  const inactive=structuredClone(doc);delete inactive.riverCrossing
  const {field:inactiveField}=makeWorld(validate(inactive))
  assert.equal(inactiveField.riverWater,undefined)
  const no=readMap(inactive,inactiveField);assert.equal(no.hidden,true);assert.equal(compare(no.data,worldExtent(inactive),()=>0,frozen?iceBlue:blue).wet,0)
  console.log({frozen,...stats})
 }
 const doc=blank(),{field}=makeWorld(validate(doc))
 const before=readMap(doc,field)
 assert.equal(before.hidden,true);assert.equal(compare(before.data,worldExtent(doc),()=>0,blue).wet,0)
 const unknown={...field,riverWater:{submerged:()=>.5}},after=readMap(doc,unknown)
 assert.equal(after.hidden,false);assert.match(after.legend,/indisponível/);assert.deepEqual(after.data,before.data)
})
