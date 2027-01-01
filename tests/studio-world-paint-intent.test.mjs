import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {history} from '../studio/history.js'
import {territory,paintTerritory,livingEnvironment,validateTerritory} from '@travessia/engine/living-environment'
import {terrainGrid} from '../engine/src/terrain.js'

// Actual World-card + existing ecology handlers, native territory and
// history. Minimal DOM only; browser pointer/layout remains a separate proof.
const src=path=>readFileSync(new URL(path,import.meta.url),'utf8').replace(/\r\n/g,'\n')
const eco=src('../studio/ecology-panel.js'),world=src('../studio/workspace/world-canvas.js')
const cut=(s,a,b)=>{const start=s.indexOf(a);assert.ok(start>=0);const end=s.indexOf(b,start);assert.ok(end>start);return s.slice(start,end)}
const mode=cut(eco,' function mode(kind){',' function ranges(){')
const erase=cut(eco,"  el('erase').onclick=", "  el('wind').onchange=")
const pointer=cut(eco,'  canvas.onpointerup=e=>{',"  mode('forest');show()")
const cardClick=cut(world,"  card.addEventListener('click',e=>{",'  hour.oninput=')
const river=[[-29,-6],[2,-8],[22,-4]],tributary=[[2,15],[2,3],[2,-8]]
const stroke=(kind,points,radius)=>({kind,points,radius,strength:1,softness:.4,erase:false})
const recipe=kind=>{const d=territory(42);paintTerritory(d,stroke(kind,kind==='river'?river:[[0,0]],kind==='river'?2.5:12));return d}
const grow=d=>livingEnvironment({recipe:d,extent:32,field:terrainGrid(32,128,()=>0)})
function fixture(kind){
 const h=history(recipe(kind),{load:d=>{validateTerritory(d,32);return d},validate:d=>validateTerritory(d,32)})
 const f=new Function('h','paintTerritory',`
 let brush='forest',erase=false,mark=false,strokePending=null,plan=true,ctx={},open=true;
 let pending=false,allowed=true,ownerChangedOnOpen=false,toolClicks=0,eraseClicks=0,brushClicks=0,closeCalls=0;
 const root={},api={state:{revision:1}},canEdit=()=>allowed;
 const palette={forest:[],meadow:[],river:[]},els=new Map(),get=k=>{if(!els.has(k))els.set(k,{value:'100',disabled:false,hidden:false,attrs:new Map(),setAttribute(k,v){this.attrs.set(k,String(v))},getAttribute(k){return this.attrs.get(k)??null},hasAttribute(k){return this.attrs.has(k)},click(){if(!this.disabled)this.onclick?.()}});return els.get(k)};
 const el=get,$=k=>k==='ws-ecology'?get(k):get(k.replace(/^eco-/,''));
 const notes=[];const label=s=>notes.push(s),show=()=>{},ranges=()=>{},sizeM=()=>32;
 const canvas={},active=()=>open;let endpoint;
 const pos=()=>endpoint,cancelPending=()=>{strokePending=null};
 const commit=(fn,msg)=>{h.edit(fn);notes.push(msg)};
 ${mode}
 ${erase}
 ${pointer.replace(/\bpending\b/g,'strokePending')}
 for(const k of Object.keys(palette))el(k).onclick=()=>{brushClicks++;mode(k);plan=true;show()};
 const nativeErase=el('erase').onclick;el('erase').onclick=()=>{eraseClicks++;nativeErase()};
 el('soft').value='40';el('strength').value='100';
 get('ws-ecology').setAttribute('aria-pressed','true');
 get('ws-ecology').onclick=()=>{toolClicks++;open=!open;get('ws-ecology').setAttribute('aria-pressed',open);if(open&&ownerChangedOnOpen)api.state.revision++};
 let onClick;const card={hidden:false,addEventListener(type,fn){onClick=fn}};
 const close=()=>{card.hidden=true;closeCalls++};
 ${cardClick}
 function select(kind,disabled=false){const b={disabled,dataset:{brush:kind}};onClick({target:{closest:()=>b}})}
 function paint(points){strokePending={id:1,points:points.slice(0,-1)};if(!strokePending.points.length)strokePending.points=[points[0]];endpoint=points.at(-1);canvas.onpointerup({pointerId:1})}
 return {prime(kind,eraseBefore=true){mode(kind);if(eraseBefore)el('erase').click();get('ws-ecology').click()},
   select,paint,manualOpen:()=>{if(!open)get('ws-ecology').click()},manualErase:()=>el('erase').click(),manualBrush:k=>el(k).click(),openCard:()=>{card.hidden=false},hidden:()=>{card.hidden=true},
   blocked:()=>{allowed=false},inert:()=>{root.inert=true},busy:()=>{pending=true},busyEco:()=>get('panel').setAttribute('aria-busy','true'),
   noTool:()=>{get('ws-ecology').disabled=true},disableBrush:k=>{el(k).disabled=true},disableErase:()=>{el('erase').disabled=true},
   stale:()=>{ownerChangedOnOpen=true},mark:()=>{mark=true},
   state:()=>({erase,aria:el('erase').getAttribute('aria-pressed'),brush,mark,open,toolClicks,eraseClicks,brushClicks,closeCalls,notes:[...notes]})}
 `)(h,paintTerritory)
 return {h,...f}
}
test('explicit direct Rio paints a real connected tributary instead of deleting the prior river',()=>{
 const f=fixture('river'),before=f.h.document;assert.equal(grow(before).river.courses.length,1)
 f.prime('river');const initial=f.state();assert.equal(initial.erase,true)
 f.select('river')
 assert.equal(f.state().erase,false);assert.equal(f.state().eraseClicks,initial.eraseClicks+1)
 f.paint(tributary)
 const after=f.h.document;assert.equal(after.strokes.length,2);assert.equal(after.strokes[1].erase,false)
 assert.equal(grow(after).river.courses.length,2)
 f.h.undo();assert.deepEqual(f.h.document,before)
 f.h.redo();assert.deepEqual(f.h.document,after)
 const reopened=JSON.parse(JSON.stringify(after));validateTerritory(reopened,32)
 assert.equal(grow(reopened).river.courses.length,2)
})
test('forest and meadow direct paint do not inherit erase, and intentional manual erase remains native',()=>{
 for(const kind of ['forest','meadow']){
  const f=fixture(kind);f.prime(kind);f.select(kind);f.paint([[0,0]])
  assert.equal(f.h.document.strokes.at(-1).erase,false);assert.equal(grow(f.h.document).sample(kind,0,0),1)
  f.manualErase();f.paint([[0,0]])
  assert.equal(f.h.document.strokes.at(-1).erase,true);assert.equal(grow(f.h.document).sample(kind,0,0),0)
 }
 const f=fixture('river');f.prime('river');f.manualOpen();f.manualBrush('river');f.paint([[2,-8]])
 assert.equal(Boolean(grow(f.h.document).river),false,'manual intentional erasing keeps the existing native rule')
})
test('already-painted mode does not toggle the eraser or add another deliberate user action',()=>{
 const f=fixture('forest');f.prime('forest',false);f.mark();const before=f.state();f.select('forest');const after=f.state()
 assert.equal(after.erase,false);assert.equal(after.mark,false)
 assert.equal(after.eraseClicks,before.eraseClicks);assert.equal(after.brushClicks,before.brushClicks+1)
 assert.equal(f.h.canUndo,false,'selecting a brush is not an author document mutation')
})
test('hidden, disabled, busy, or changed author owner cannot reset erase or arm a brush',()=>{
 for(const restrict of [f=>f.hidden(),f=>f.blocked(),f=>f.inert(),f=>f.busy(),f=>f.busyEco(),f=>f.noTool(),f=>f.disableBrush('river'),f=>f.disableErase(),f=>f.stale()]){
  const f=fixture('river');f.prime('river');restrict(f);const before=f.state();f.select('river')
  assert.equal(f.state().eraseClicks,before.eraseClicks);assert.equal(f.state().brushClicks,before.brushClicks)
  assert.equal(f.h.canUndo,false)
 }
 const f=fixture('river');f.prime('river');const before=f.state();f.select('river',true);assert.deepEqual(f.state(),before)
})
