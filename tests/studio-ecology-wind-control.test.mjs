import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {history} from '../studio/history.js'
import {blank,validate,makeWorld} from '../studio/world.js'
import {environmentDefaults,environmentValues} from '../studio/environment.js'
import {territory} from '@travessia/engine/living-environment'
import {meteorology} from '../engine/src/spatial-climate.js'
import {mountEcologyWindControl,syncWindSelect} from '../studio/ecology-wind-control.js'

// The actual control module, host commit, document/history and native climate.
// Minimal DOM contract for deterministic unit tests, not a browser/layout claim.
class Element{
 constructor(tag,dom){this.tagName=tag.toUpperCase();this.ownerDocument=dom;this.children=[];this.dataset={};this.style={};this.attrs={};this.disabled=false;this.hidden=false;this._value=''}
 append(...nodes){for(const n of nodes){n.parentElement=this;this.children.push(n)}}
 remove(){this.parentElement.children=this.parentElement.children.filter(n=>n!==this)}
 setAttribute(k,v){this.attrs[k]=String(v)} removeAttribute(k){delete this.attrs[k]}
 get options(){return this.children}
 set value(v){this._value=this.tagName==='SELECT'&&!this.options.some(o=>o.value===String(v))?'':String(v)}
 get value(){return this._value}
 walk(){return [this,...this.children.flatMap(n=>n.walk())]}
}
const dom={createElement:t=>new Element(t,dom)}
function selectBox(){
 const select=dom.createElement('select')
 for(const v of ['',0,45,90,135,180,225,270,315]){const o=dom.createElement('option');o.value=v;select.append(o)}
 return select
}
const source=readFileSync(new URL('../studio/ecology-panel.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
const extract=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)))
const commitCode=extract(' async function commit(fn,message){',' function connect(ws,ui){')
const territoryCode=extract(' function ensureTerritory(d){',' async function commit(fn,message){')
const mountCode=extract("  el('wind').onchange=",'  el(\'weather-now\').onchange=')
const initial=bearing=>({...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'procedural',...(bearing===undefined?{}:{windBearing:bearing})},ecology:territory(42)})
function fixture(bearing=123.4){
 const mount=dom.createElement('header'),select=selectBox(),panel=dom.createElement('aside'),h=history(initial(bearing),{load:validate,validate})
 const owner=Function('h','mount','select','panel','mountEcologyWindControl','territory','environmentValues',`
  let root={},plan=true,pending=null,writing=false,visible=true,open=true,allowedState=true,contextVersion=0,world={},windControl,prepareHook=async()=>{},attempts=0,commits=0
  const notes=[],doc=()=>h.document,active=()=>open,allowed=()=>allowedState,terrain=()=>world,
    prepare=()=>{attempts++;return prepareHook()},edit=fn=>{h.edit(fn);commits++;world={}},
    sync=()=>windControl?.sync(),label=s=>notes.push(s),pointer=()=>{}
  const chart={hidden:false,querySelector:k=>mount},el=k=>select
  ${territoryCode}${commitCode}${mountCode}
  return {get control(){return windControl},sync,notes,attempts:()=>attempts,commits:()=>commits,
    busy:v=>{writing=v;sync()},block:v=>{allowedState=v;sync()},visible:v=>{chart.hidden=!v;plan=v;sync()},
    stroke:v=>{pending=v?{}:null;sync()},switchContext:()=>{contextVersion++;world={}},
    prepareHook:fn=>{prepareHook=fn},close:()=>{open=false;contextVersion++;sync()}}
 `)(h,mount,select,panel,mountEcologyWindControl,territory,environmentValues)
 const button=v=>mount.walk().find(n=>n.dataset.windBearing===String(v))
 return {h,mount,select,button,...owner}
}
const arrow=f=>f.mount.walk().find(n=>n.attrs['aria-hidden']==='true')
const label=f=>f.mount.walk().find(n=>n.attrs['aria-live']==='polite')

test('custom fractional bearing stays exact in existing select and map arrow, uses native authored climate',()=>{
 const f=fixture();assert.equal(f.select.value,'123.4')
 assert.equal(f.select.options.filter(o=>o.dataset.windExact==='true').length,1)
 assert.equal(arrow(f).style.transform,'rotate(123.4deg)')
 assert.equal(label(f).textContent,'Vento 123,4°')
 assert.equal(f.mount.walk().filter(n=>n.attrs['aria-pressed']==='true').length,0)
 const native=meteorology({seed:42,sky:true,windBearing:f.h.document.environment.windBearing})
 const angle=(Math.atan2(native.advection[0],-native.advection[1])*180/Math.PI+360)%360
 assert.ok(Math.abs(angle-123.4)<1e-9)
 const sample=makeWorld(f.h.document).climate.sampleAt(0,0)
 const opposite=initial(303.4),other=makeWorld(opposite).climate.sampleAt(0,0)
 assert.notDeepEqual([sample.windX,sample.windZ],[other.windX,other.windZ])
 assert.equal(validate(JSON.parse(JSON.stringify(f.h.document))).environment.windBearing,123.4)
})
test('one map choice is one native commit, no-op identical choice and natural preserve exact Undo/Redo',async()=>{
 const f=fixture(),original=f.h.document
 await f.button('90').onclick();assert.equal(f.h.document.environment.windBearing,90)
 assert.equal(f.commits(),1);assert.equal(f.attempts(),1);assert.equal(f.select.value,'90')
 assert.equal(f.select.options.some(o=>o.dataset.windExact==='true'),false)
 assert.equal(f.button('90').attrs['aria-pressed'],'true')
 await f.button('90').onclick();assert.equal(f.commits(),1)
 const east=f.h.document;await f.button('').onclick();assert.equal(Object.hasOwn(f.h.document.environment,'windBearing'),false)
 assert.equal(f.button('').attrs['aria-pressed'],'true');assert.equal(arrow(f).hidden,true)
 f.h.undo();f.sync();assert.deepEqual(f.h.document,east);assert.equal(f.select.value,'90')
 f.h.undo();f.sync();assert.deepEqual(f.h.document,original);assert.equal(f.select.value,'123.4')
 f.h.redo();f.sync();assert.equal(f.select.value,'90')
 const saved=validate(JSON.parse(JSON.stringify(f.h.document)));assert.deepEqual(saved,east)
})
test('existing advanced select uses same owner and exact custom projection without extra commit',async()=>{
 const f=fixture();f.select.value='225';await f.select.onchange()
 assert.equal(f.h.document.environment.windBearing,225);assert.equal(f.commits(),1)
 assert.equal(f.button('225').attrs['aria-pressed'],'true')
 f.visible(false);f.select.value='';await f.select.onchange()
 assert.equal(Object.hasOwn(f.h.document.environment,'windBearing'),false);assert.equal(f.commits(),2)
})
test('busy, hidden map, pointer stroke and changed context reject stale choice without edits',async()=>{
 for(const restrict of [f=>f.busy(true),f=>f.block(false),f=>f.visible(false),f=>f.stroke(true),f=>f.close()]){
  const f=fixture(),before=f.h.document;restrict(f);await f.button('90').onclick()
  assert.deepEqual(f.h.document,before);assert.equal(f.commits(),0);assert.equal(f.attempts(),0)
 }
 const f=fixture(),before=f.h.document
 let finish;f.prepareHook(()=>new Promise(r=>{finish=r}))
 const attempt=f.button('90').onclick()
 await f.button('180').onclick();f.switchContext();finish();await attempt
 assert.deepEqual(f.h.document,before);assert.equal(f.commits(),0);assert.equal(f.attempts(),1)
 assert.match(f.notes.at(-1),/mundo mudou/)
 assert.equal(f.select.value,'123.4')
})
test('sync retains only one exact option and removes it at natural or named bearing',()=>{
 const select=selectBox();syncWindSelect(select,123.4);syncWindSelect(select,123.4)
 assert.equal(select.options.filter(o=>o.dataset.windExact==='true').length,1)
 syncWindSelect(select,271.29);assert.equal(select.value,'271.29')
 assert.equal(select.options.filter(o=>o.dataset.windExact==='true').length,1)
 syncWindSelect(select,undefined);assert.equal(select.value,'');assert.equal(select.options.length,9)
 assert.throws(()=>syncWindSelect(select,Infinity));assert.equal(select.value,'')
})
