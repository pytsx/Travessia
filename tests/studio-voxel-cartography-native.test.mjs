import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as T from 'three'
import {mountEcologyPanel} from '../studio/ecology-panel.js'
import {blank,validate,makeWorld,simulate,studioSpec,worldExtent} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {mountStudioVoxelPreview} from '../studio/voxel-preview.js'
import {voxelRecipe} from '../engine/src/voxel-world.js'
import {prepareCharacters} from '../engine/src/character-controller.js'
import {territory} from '../engine/src/living-environment.js'
import {exposedSurface} from '../engine/src/exposed-surface.js'
const digest=array=>createHash('sha256').update(array).digest('hex')
const clone=q=>JSON.parse(JSON.stringify(q))

// Same small Canvas/DOM port as the lifecycle coverage, exercising the
// real panel and its actual pixel buffers, without a parallel renderer.
function panelFixture(doc,field){
 const nodes=new Map(),canvases=[],oldDocument=globalThis.document,noop=()=>{}
 class Node{
  constructor(tag='div'){this.tag=tag;this.attrs=new Map();this.style={};this.dataset={};this.children=[];this.parent=null;this.hidden=false;this.textContent='';this.width=tag==='canvas'?300:0;this.height=tag==='canvas'?150:0;this.clears=0}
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
  getBoundingClientRect(){return {left:0,top:0,width:896,height:896}}
  getContext(kind){
   assert.equal(kind,'2d');assert(this.width>0&&this.height>0)
   return {createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:i=>{this.raster=i.data},clearRect:()=>this.clears++,
    drawImage:noop,beginPath:noop,moveTo:noop,lineTo:noop,stroke:noop,fill:noop,arc:noop,save:noop,restore:noop,translate:noop,rotate:noop,closePath:noop}
  }
 }
 const node=tag=>{const n=new Node(tag);if(tag==='canvas')canvases.push(n);return n}
 globalThis.document={createElement:node,getElementById:k=>nodes.get(k)??null}
 const root=node('div'),main=node('div'),view=node('div'),tool=node('button');tool.id='ws-ecology'
 root.querySelector=s=>s==='.ws-main'?main:view
 const el=k=>nodes.get('eco-'+k),extent=worldExtent(doc)
 const panel=mountEcologyPanel({doc:()=>doc,terrain:()=>field,extent:()=>extent,prepare:()=>Promise.resolve(),allowed:()=>true,
  edit:()=>assert.fail('read-only cartography must not edit'),frame:noop,stats:()=>({resident:0,draws:0,triangles:0,textures:0})})
 panel.connect(root,{open:noop});const [canvas,bed]=canvases
 tool.onclick()
 return {el,canvas,bed,panel,hover(x,z){canvas.onpointermove({clientX:(x/extent+1)*448,clientY:(z/extent+1)*448,pointerId:7});return el('xy').textContent},
  layer(id){el('layer').value=id;el('layer').onchange()},context(key,on){root.toggleAttribute(key,on);panel.contextChanged()},
  dispose(){globalThis.document=oldDocument}}
}
const recipe=voxelRecipe({version:1,seed:318726,chunks:[2,2,2],cellSize:1.25,ground:4.5,relief:1.2,cave:{y:3.5,z:8,radius:2.5},materials:['river-sand','dry-loam']})
const voxelDoc=()=>validate({...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'plain'},playerSpawn:{version:1,x:-7,z:-7,yaw:0},voxelTerrain:{version:1,recipe:clone(recipe)},ecology:{...territory(42),strokes:[]}})
function open(doc,checkpoint=null){
 const terrain=makeWorld(doc,checkpoint),sim=simulate(doc,terrain,new Map()),scene=new T.Scene()
 let native
 try{
  native=mountStudioVoxelPreview({scene,document:terrain.voxel,spec:studioSpec,field:terrain.field,rigidPort:sim.voxelPort,quality:0})
  const spawn=native.resolveSpawn(doc.playerSpawn)
  terrain.field.bindHabitat(native.habitatInput(),spawn);scene.updateMatrixWorld(true)
  return {native,field:terrain.field,scene,dispose(){native.dispose();sim.dispose()}}
 }catch(error){native?.dispose();sim.dispose();throw error}
}
test('actual admitted voxel surface supplies map hover and transparent holes; cache follows same published native surface and reopen',async()=>{
 await prepareCharacters()
 const doc=voxelDoc(),A=open(doc),point={x:0,z:-2.63},hole={x:-8,z:0}
 let B,C,panel
 try{
  const surface=A.field.cartographicSurface
  assert.equal(A.field.height(point.x,point.z),0,'keep KCC datum')
  const y=surface.height(point.x,point.z)
  assert.ok(Math.abs(y-6.22149681074629)<1e-5)
  assert.ok(Math.abs(y-A.field.ecology.sample('height',point.x,point.z))>2,'actual coarse habitat is a different quantity')
  assert.ok(Math.abs(A.native.sample({x:point.x,y:y+.3,z:point.z},1,.3).point.y-y)<.002)
  assert.equal(surface.hasSurface(hole.x,hole.z),false)
  assert.equal(new T.Raycaster(new T.Vector3(hole.x,30,hole.z),new T.Vector3(0,-1,0)).intersectObject(A.native.root,true).length,0)
  // Count exact source queries without changing their output/identity.
  let reads=0,presenceReads=0;const has=surface.hasSurface,height=surface.height
  surface.hasSurface=(...args)=>{reads++;presenceReads++;return has(...args)}
  surface.height=(...args)=>{reads++;return height(...args)}
  const start=performance.now()
  panel=panelFixture(doc,A.field)
  const firstMapMs=performance.now()-start
  assert.equal(panel.hover(point.x,point.z),'X 0.0    Z -2.6   ·   6.2 m')
  assert.equal(panel.hover(hole.x,hole.z),'X -8.0    Z 0.0   ·   Sem superfície')
  const pixels=panel.bed.raster,extent=worldExtent(doc),units=896/(2*extent)
  let holes=0,verified=0
  // For every actual transparent block, independently verify native
  // absence at its precise sample coordinate, and sampled opaque blocks.
  for(let j=0;j<896;j+=2)for(let i=0;i<896;i+=2){
   const alpha=pixels[(j*896+i)*4+3]
   if(alpha===0||i%46===0&&j%46===0){
    const present=has((i+.5)/units-extent,(j+.5)/units-extent)
    assert.equal(alpha,present?255:0);verified++
    if(!present)holes++
   }
  }
  assert.ok(holes>0&&verified>holes,'native holes remain transparent')
  const raster=digest(pixels),calls=reads,clears=panel.canvas.clears,next=performance.now()
  panel.layer('slope')
  const layerMapMs=performance.now()-next
  assert.equal(reads,calls,'layer change reuses existing exact native relief cache')
  assert.ok(panel.canvas.clears>clears,'transparent holes cannot leave stale previous canvas pixels')
  panel.layer('intent');assert.equal(digest(panel.bed.raster),raster)
  panel.dispose();panel=null
  const saved=A.field.ecology.checkpoint()
  B=open(clone(doc),clone(saved))
  assert.deepEqual(B.field.ecology.checkpoint(),saved);assert.notEqual(B.field.cartographicSurface,surface)
  panel=panelFixture(doc,B.field);assert.equal(digest(panel.bed.raster),raster);assert.equal(panel.hover(point.x,point.z),'X 0.0    Z -2.6   ·   6.2 m')
  panel.dispose();panel=null
  const result=B.native.editAuthor({revision:0,mode:'dig',center:[8,5,6],radius:2,material:0})
  assert.equal(result.status,'committed')
  const edited=validate({...clone(doc),voxelTerrain:{...clone(doc.voxelTerrain),snapshot:result.snapshot}})
  C=open(edited)
  const changed=C.field.cartographicSurface;assert.notEqual(changed,surface)
  panel=panelFixture(edited,C.field)
  assert.notEqual(digest(panel.bed.raster),raster,'native edit invalidates relief by exact new source')
  const actual=changed.hasSurface(point.x,point.z)?changed.height(point.x,point.z).toFixed(1)+' m':'Sem superfície'
  assert.ok(panel.hover(point.x,point.z).endsWith(actual))
  assert.equal(C.field.height(point.x,point.z),0)
  console.log({y,editedHeight:actual,nativeRaster:raster,editedRaster:digest(panel.bed.raster),reads:calls,presenceReads,holes,verified,firstMapMs,layerMapMs})
 }finally{panel?.dispose();C?.dispose();B?.dispose();A.dispose()}
})
test('zero sentinel distinguishes a genuine zero-height native triangle from absent and out-of-domain surface',()=>{
 const doc=voxelDoc(),extent=worldExtent(doc),terrain=makeWorld(doc).field
 // Focused contract fixture: the real exposed-surface API permits a
 // zero elevation. The gameplay recipe tested above has positive relief.
 terrain.cartographicSurface=exposedSurface({positions:Float32Array.from([-2,0,-2,-2,0,2,2,0,-2,2,0,2]),
  indices:Uint32Array.from([0,1,2,2,1,3]),revision:0},extent)
 assert.equal(terrain.cartographicSurface.height(0,0),0)
 assert.equal(terrain.cartographicSurface.height(3,0),0)
 assert.equal(terrain.cartographicSurface.hasSurface(0,0),true)
 assert.equal(terrain.cartographicSurface.hasSurface(3,0),false)
 const p=panelFixture(doc,terrain)
 try{
  assert.ok(p.hover(0,0).endsWith('0.0 m'))
  assert.ok(p.hover(3,0).endsWith('Sem superfície'))
  assert.ok(p.hover(extent,0).endsWith('Sem superfície'))
 }finally{p.dispose()}
})
test('unbound voxel map never asserts a false zero floor; painted 64m/256m maps retain native height and layers',()=>{
 const doc=voxelDoc(),field=makeWorld(doc).field,f=panelFixture(doc,field)
 try{
  assert.ok(f.hover(0,0).endsWith('Superfície indisponível'))
  assert.ok(f.bed.raster.every(v=>v===0),'no terrain painted without native binding')
 }finally{f.dispose()}
 for(const side of [64,256]){
  const x=side===64?12:40,z=side===64?10:30
  const stroke=kind=>({kind,points:[[x,z]],radius:side===64?8:16,softness:.45,strength:1,erase:false})
  const d=validate({...blank(),...(side===256?{worldSize:256}:{}),environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},ecology:{...territory(42),strokes:[stroke('forest'),stroke('raise')]}})
  const fld=makeWorld(d).field,p=panelFixture(d,fld)
  try{
   assert.equal(p.el('distance').textContent,side+' × '+side+' m')
   const expected='X '+x.toFixed(1)+'    Z '+z.toFixed(1)+'   ·   '+fld.height(x,z).toFixed(1)+' m'
   assert.equal(p.hover(x,z),expected);assert.equal(fld.height(x,z).toFixed(1),'3.6')
   const before=digest(p.bed.raster);p.layer('slope')
   assert.notEqual(digest(p.bed.raster),before)
   assert.equal(p.hover(x,z),expected+'   ·   '+Math.round(100*fld.ecology.sample('slope',x,z))+'%')
   assert.equal(p.canvas.clears,0,'nonvoxel presentation unchanged')
   const saved=clone(d);p.context('data-play',true);assert.equal(p.bed.width,0);p.context('data-play',false);assert.equal(p.bed.width,896);assert.deepEqual(d,saved)
  }finally{p.dispose()}
 }
})
