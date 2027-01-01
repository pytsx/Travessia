import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {blank,validate,worldExtent,makeWorld} from '../studio/world.js'
import {history} from '../studio/history.js'
import {createLocalLightAuthor,mountLocalLightPanel} from '../studio/local-light-panel.js'
import {compileStudioLocalLights} from '../studio/local-light-authoring.js'
import {localLightBudget} from '@travessia/engine/local-lights'
import {publishedGameHtml} from '../studio/published-game-shell.js'
import * as canvasTools from '../studio/workspace/world-canvas.js'

class Element{
 constructor(tag,ownerDocument){this.tagName=tag;this.ownerDocument=ownerDocument;this.children=[];this.value='';this.listeners=new Map();this.capture=null;this.attributes={};this.dataset={};this.style={}}
 append(...items){for(const el of items){el.parent=this;this.children.push(el)}}
 replaceChildren(...items){this.children=[];this.append(...items)}
 setAttribute(k,v){this.attributes[k]=v}
 getAttribute(k){return this.attributes[k]}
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
const dom={createElement:tag=>new Element(tag,dom)}
function full(){
 const h=history({...blank(),relief:'hills',amplitude:4,entities:[{id:1,kind:'block',solid:true,dynamic:false,x:1,y:0,z:1,scale:1,yaw:0}]},{load:validate,validate})
 const a=createLocalLightAuthor({document:()=>h.document,extent:()=>worldExtent(h.document),edit:fn=>h.edit(fn)})
 a.add('point',{x:-2,z:4});a.add('spot',{x:1,z:-3});a.set('light-2','position.y',3.125);a.set('light-2','spot.yaw',123.4)
 a.add('spot',{x:1,z:1});a.set('light-3','anchor','1');a.add('point',{x:0,z:0})
 return h.document
}
function mount(doc=full(),container=dom.createElement('div')){
 const h=history(doc,{load:validate,validate});let calls=0,revision=1,editable=true,selected='',fault=null
 const ports={document:()=>h.document,extent:()=>worldExtent(h.document),edit(fn){h.edit(fn);calls++;revision++;if(fault)throw fault},canEdit:()=>editable}
 const panel=mountLocalLightPanel(container,ports)
 return {h,container,panel,ports,get calls(){return calls},get revision(){return revision},get editable(){return editable},get selected(){return selected},
  edit:v=>editable=v,advance:()=>revision++,select:v=>selected=v,fault:v=>fault=v}
}
function fixture(initial=full()){
 const f=mount(initial),root=dom.createElement('div'),canvas=dom.createElement('canvas'),events=dom.createElement('window')
 let hitInfo={id:'',handle:false,at:{x:3.125,z:-6.75}}
 const messages=[],states=[],owner=kind=>{
  const movement=kind?.startsWith('move:'),port=movement?f.container.localLightMovement:f.container.localLightPlacement
  if(!f.editable||!(movement?port?.available(kind.slice(5)):port?.available()))return null
  return {revision:f.revision,selected:f.selected,port}
 }
 const tool=canvasTools.worldLightPlacement({root,canvas,events,owner,hit:()=>hitInfo,place:(kind,at,port)=>
  kind.startsWith('move:')?port.move(kind.slice(5),at):port.place(kind,at),onState:kind=>states.push(kind),message:s=>messages.push(s)})
 const event=(type,extra={},target=root)=>target.dispatch(type,{target:canvas,button:0,isPrimary:true,pointerId:7,clientX:400,clientY:300,preventDefault(){this.prevented=true},stopImmediatePropagation(){this.stopped=true},...extra})
 return {...f,root,canvas,events,tool,event,messages,states,hit:v=>hitInfo=v,click(){const down=event('pointerdown'),up=event('pointerup');return {down,up,click:event('click')}}}
}
test('mounted native movement port is separate, immutable and retires with actual owner; four-light full still moves',()=>{
 const f=mount(),p=f.container.localLightMovement
 try{
  assert.ok(Object.isFrozen(p));assert.deepEqual(Object.keys(f.container.localLightPlacement),['available','place'])
  const descriptors=p.describe();assert.deepEqual(descriptors.map(x=>[x.id,x.kind,x.anchored]),[['light-1','point',false],['light-2','spot',false],['light-3','spot',true],['light-4','point',false]])
  assert.ok(Object.isFrozen(descriptors)&&descriptors.every(Object.isFrozen));assert.equal(f.container.localLightPlacement.available(),false)
  assert.equal(p.available('light-2'),true);assert.equal(p.available('light-3'),false);assert.equal(p.available('missing'),false)
  const before=f.h.document
  assert.throws(()=>p.move('light-3',{x:1,z:2}),/ancorad/)
  assert.equal(p.move('light-2',{x:-7,z:2}),true)
  const after=f.h.document;assert.deepEqual(after.localLights.lights[1],{...before.localLights.lights[1],position:{x:-7,y:3.125,z:2}})
  assert.equal(p.move('light-2',{x:-7,z:2}),false);assert.equal(f.calls,1);assert.equal(after.localLights.lights.length,localLightBudget)
  f.edit(false);assert.equal(p.available('light-2'),false);assert.throws(()=>p.move('light-2',{x:2,z:2}));f.edit(true)
  const g=mount(full(),f.container)
  try{
   assert.equal(p.available('light-2'),false);assert.deepEqual(p.describe(),[]);assert.throws(()=>p.move('light-2',{x:2,z:2}));assert.equal(g.calls,0)
   f.panel.dispose();assert.equal(f.container.localLightMovement,g.container.localLightMovement)
   assert.notEqual(f.container.localLightMovement,p);assert.equal(f.container.localLightMovement.move('light-1',{x:-5,z:2}),true)
   assert.equal(g.calls,1)
  }finally{g.panel.dispose()}
  assert.equal(f.container.localLightMovement,undefined);assert.equal(p.available('light-1'),false)
 }finally{f.panel.dispose()}
})
test('actual one-shot pointer and native movement port share the same existing canvas ray and history, full budget does not block move',()=>{
 const f=fixture(),before=f.h.document
 try{
  assert.equal(f.tool.arm('point'),false);assert.equal(f.tool.arm('spot'),false);assert.equal(f.tool.arm('move:light-3'),false)
  assert.equal(f.tool.arm('move:light-2'),true)
  const a=f.click();assert.ok(a.down.stopped&&a.up.stopped&&a.click.stopped);assert.equal(f.tool.kind,null);assert.equal(f.canvas.capture,null)
  const moved=f.h.document
  assert.deepEqual(moved.localLights.lights[1],{...before.localLights.lights[1],position:{x:3.125,y:3.125,z:-6.75}})
  assert.deepEqual(moved.localLights.lights.filter(l=>l.id!=='light-2'),before.localLights.lights.filter(l=>l.id!=='light-2'))
  assert.match(f.messages.at(-1),/Luz movida/)
  const ordinary=f.click();assert.equal(ordinary.down.stopped,undefined);assert.equal(ordinary.click.stopped,undefined);assert.deepEqual(f.h.document,moved)
  assert.equal(f.tool.arm('move:light-2'),true);f.click();assert.match(f.messages.at(-1),/já está/);assert.deepEqual(f.h.document,moved)
  f.h.undo();assert.deepEqual(f.h.document,before);f.h.redo();assert.deepEqual(f.h.document,moved)
  const compiled=compileStudioLocalLights(moved,worldExtent(moved),makeWorld(moved).field)
  assert.equal(compiled.lights[1].position.y,3.125+makeWorld(moved).field.height(3.125,-6.75))
  const reopened=history(JSON.parse(JSON.stringify(moved)),{load:validate,validate}).document;assert.deepEqual(reopened,moved)
  const html=publishedGameHtml({document:JSON.stringify(reopened),style:'/* proof */',runtime:'/* proof */',licenses:''})
  assert.deepEqual(JSON.parse(html.match(/id="travessia-world">([^<]*)<\/script>/)[1]),moved)
 }finally{f.panel.dispose()}
})
test('movement cancels or denies stale owner/physical ray/drag/focus/Play without touching the next legitimate input',()=>{
 const cases=[
  f=>f.advance(),f=>f.select('9'),f=>f.edit(false),f=>f.event('pointermove',{clientX:410}),f=>f.event('pointercancel'),
  f=>f.event('lostpointercapture'),f=>f.event('blur',{},f.events),f=>f.event('resize',{},f.events),f=>f.event('wheel'),
  f=>f.event('keydown',{key:'Escape'},f.events),f=>f.event('pointerdown',{pointerId:8,isPrimary:false}),
  f=>f.hit({id:'1',at:{x:1,z:2}}),f=>f.hit({id:'',handle:true,at:{x:1,z:2}}),f=>f.hit({id:'',at:{x:Infinity,z:0}}),
  f=>f.hit({id:'',at:{x:99,z:0}})
 ]
 for(const change of cases){
  const f=fixture(),before=f.h.document
  try{
   assert.equal(f.tool.arm('move:light-1'),true);f.event('pointerdown');change(f);f.event('pointerup');f.event('click')
   assert.deepEqual(f.h.document,before);assert.equal(f.tool.kind,null);assert.equal(f.canvas.capture,null)
   f.edit(true);const next=f.click();assert.equal(next.down.stopped,undefined);assert.equal(next.click.stopped,undefined)
  }finally{f.panel.dispose()}
 }
 const f=fixture(),before=f.h.document
 try{
  f.tool.arm('move:light-1');f.event('pointerdown')
  // Replacement mount can have the same revision and ID. Actual port
  // identity must still invalidate this old click before it reaches new host.
  const g=mount(full(),f.container)
  try{f.event('pointerup');f.event('click');assert.deepEqual(f.h.document,before);assert.deepEqual(g.h.document,full());assert.equal(g.calls,0)}
  finally{g.panel.dispose()}
 }finally{f.panel.dispose()}
})
test('swatch projection shows actual IDs, color and type, anchors disabled without pretending spatial selection',()=>{
 const f=mount(),list=dom.createElement('div'),p=f.container.localLightMovement,chosen=[]
 try{
  const buttons=canvasTools.renderLightMoveChoices(list,p.describe(),{available:id=>p.available(id),armed:'move:light-2',choose:id=>chosen.push(id)})
  assert.equal(buttons.length,4);assert.equal(list.children.length,4)
  assert.equal(buttons[1].dataset.moveLight,'light-2');assert.equal(buttons[1].attributes['aria-pressed'],'true')
  assert.match(buttons[1].title,/Foco.*light-2/);assert.match(buttons[1].style.getPropertyValue?.('--light-color')??buttons[1].style.color??buttons[1].children[0].style.backgroundColor,/^#[a-f0-9]{6}$/i)
  assert.equal(buttons[2].disabled,true);assert.match(buttons[2].title,/ancorada/)
  buttons[1].onclick();assert.deepEqual(chosen,['light-2'])
  f.edit(false);buttons[1].onclick();assert.deepEqual(chosen,['light-2'],'old projected choice rechecks actual availability')
  f.edit(true);const newer=canvasTools.renderLightMoveChoices(list,p.describe(),{available:id=>p.available(id),armed:null,choose:id=>chosen.push(id)})
  buttons[1].onclick();assert.deepEqual(chosen,['light-2'],'detached old row cannot arm same ID');newer[0].onclick();assert.deepEqual(chosen,['light-2','light-1'])
 }finally{f.panel.dispose()}
})
test('native host refresh fault after edit reports committed movement, never false rollback',()=>{
 const f=mount(),p=f.container.localLightMovement
 try{
  f.fault(new Error('renderer fault'))
  assert.throws(()=>p.move('light-1',{x:6,z:3}),/Luz movida; prévia falhou.*renderer fault/)
  assert.equal(f.h.document.localLights.lights[0].position.x,6);assert.equal(f.calls,1)
 }finally{f.panel.dispose()}
})

test('actual workspace source owner and movement sync gates are action-specific and retain native port/revision identity',()=>{
 const source=readFileSync(new URL('../studio/workspace/world-canvas.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
 const cut=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert.ok(i>=0&&j>i);return source.slice(i,j)}
 const f=mount(),root={inert:false,flags:new Set(),hasAttribute(k){return this.flags.has(k)}},api={state:{revision:1,selected:'',voxelWorld:false}}
 const card={hidden:false},lightChoices={hidden:false},map={hidden:true},movement={hidden:true},moveList=dom.createElement('div'),choices=[]
 let editing=true,busy=false
 const build=Function('root','canEdit','card','lightChoices','api','$','lightMount','moveList','renderLightMoveChoices','choose',
  cut('const isLightMove=','export function worldLightPlacement')+'\nlet pending=false,moveKey=null,movePort=null,moveButtons=[];const placement={kind:null,arm:v=>{choose(v);return true}};const lab=()=>({focus(){}});\n'+
  cut('  const placementOwner=','  const placement=worldLightPlacement')+cut('  function syncMovement(){','  const unavailable=')+
  '\nreturn {placementOwner,syncMovement,busy:v=>pending=v}')
 const actual=build(root,()=>editing,card,lightChoices,api,id=>id==='ws-map'?map:movement,f.container,moveList,canvasTools.renderLightMoveChoices,v=>choices.push(v))
 try{
  assert.equal(actual.placementOwner('point'),null,'full budget add must remain denied')
  assert.equal(actual.placementOwner('move:light-3'),null,'anchored must remain denied')
  assert.equal(actual.placementOwner('move:light-2').port,f.container.localLightMovement)
  actual.syncMovement();assert.equal(movement.hidden,false);assert.equal(moveList.children.length,4)
  const old=moveList.children[1];old.onclick();assert.deepEqual(choices,['move:light-2'])
  api.state.revision++;actual.syncMovement();old.onclick();assert.deepEqual(choices,['move:light-2'])
  moveList.children[0].onclick();assert.deepEqual(choices,['move:light-2','move:light-1'])
  for(const change of [
   ()=>{root.inert=true;return()=>root.inert=false},()=>{editing=false;return()=>editing=true},()=>{actual.busy(true);return()=>actual.busy(false)},
   ()=>{card.hidden=true;return()=>card.hidden=false},()=>{lightChoices.hidden=true;return()=>lightChoices.hidden=false},
   ()=>{api.state.voxelWorld=true;return()=>api.state.voxelWorld=false},
   ()=>{root.flags.add('data-ecology');return()=>root.flags.delete('data-ecology')},
   ()=>{root.flags.add('data-adventure');return()=>root.flags.delete('data-adventure')},()=>{map.hidden=false;return()=>map.hidden=true}
  ]){
   const undo=change();assert.equal(actual.placementOwner('move:light-2'),null);undo()
  }
  const stale=moveList.children[1],other=mount(full(),f.container)
  try{actual.syncMovement();stale.onclick();assert.deepEqual(choices,['move:light-2','move:light-1']);assert.equal(other.calls,0)}
  finally{other.panel.dispose()}
 }finally{f.panel.dispose()}
})

test('light subview grid outranks generic world flex row and keeps explicit minimum targets',()=>{
 const css=readFileSync(new URL('../studio/workspace/world-canvas.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
 // The generic world row has 2 IDs + class. The nested subview must win
 // with 3 IDs, otherwise the 4-light swatch group squeezes the edit buttons.
 assert.match(css,/#ws #ws-world-canvas \.wc-row/)
 assert.match(css,/#ws #ws-world-canvas #wc-light-choices\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/)
 assert.match(css,/#ws #ws-world-canvas #wc-light-choices>button\{min-width:28px;min-height:28px\}/)
 assert.match(css,/#ws #wc-light-exact,#ws #wc-light-movement\{grid-column:1\/-1\}/)
 assert.match(css,/#ws #wc-light-moves button\{[^}]*min-width:28px;min-height:28px/)
})
