import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {history} from '../studio/history.js'
import {blank,validate} from '../studio/world.js'

// Source-bound wiring test: execute the exact product handler and bindings,
// real author history/validator, minimal DOM for panels/shell transport.
// This deliberately does not claim trusted Chromium input or full Play.
// Git may check out source with CRLF on Windows. Normalize only line endings
// before extracting the exact handlers; semantic matching is unchanged.
const source=path=>readFileSync(new URL(path,import.meta.url),'utf8').replace(/\r\n/g,'\n')
const src=source('../studio/lab.js')
const panel=source('../studio/workspace/panels.js')
const shell=source('../studio/workspace/shell.js')
const begin=src.indexOf('  function takeHistory(key)')
const historyBody=src.slice(begin,src.indexOf('  if(editor){',begin))
assert.match(historyBody,/edits\[key\]\(\)/)
const bind=src.match(/for \(const key of \['undo', 'redo'\]\) \$\(key\)\.onclick = \(\) => takeHistory\(key\)/)[0]
const buttonInspect=src.match(/\$\('undo'\)\.disabled = !edits\.canUndo\n    \$\('redo'\)\.disabled = !edits\.canRedo/)[0]
const useBody=panel.slice(panel.indexOf('function use('),panel.indexOf('\nexport function panels'))
const mount=panel.match(/node\('ws-history',use\('undo'.*use\('redo'.*\)\)/)[0]
const transportStart=shell.indexOf('  function transport(){')
const transportBody=shell.slice(transportStart,shell.indexOf("  lab('pose-preview').addEventListener",transportStart))
function fixture(){
 const create=()=>({disabled:false,inert:false,hidden:false,children:[],classList:{toggle(){}},setAttribute(){},toggleAttribute(){},focus(){},querySelector(){return this}})
 const els=new Map(),get=id=>{if(!els.has(id))els.set(id,create());return els.get(id)}
 const $=get,lab=get,icon=()=>'',node=(id,...children)=>{const p=get(id);p.children.push(...children);for(const c of children)c.parent=p}
 const use=new Function('lab','icon',useBody+';return use')(lab,icon)
 new Function('node','use',mount)(node,use)
 const api={playing:false,running:false,posing:false,state:{busy:true,elapsed:0,voxelAuthoringOnly:false,behaviorIds:[]}}
 new Function('api','$','lab','icon','root','behaviorButton','behaviorTrace','ui','ecologyContextChanged','tools','mode',
   "let wasPlaying=false,wasPosing=false,behaviorInspect=false,returnFocus;"+transportBody+";transport()")(
   api,$,lab,icon,create(),create(),{sync(){}},{play(){}},()=>{},()=>{},null)
 const edits=history(blank(),{load:validate,validate}),initial=edits.document.seed
 edits.edit(d=>{d.seed=initial+1})
 const state={active:true,busy:false,body:null,blocked:false},effects={cancel:0,clear:0,refresh:0,status:0}
 const view={cancelTransform(){effects.cancel++}},group={clear(){effects.clear++}}
 const h=new Function('edits','view','group','refresh','status','state',
   "let pending='placement',revision=0;const player={get body(){return state.body}},posePreview={get blocked(){return state.blocked}};let active,busy;"+
   historyBody+";return {takeHistory(key){({active,busy}=state);takeHistory(key)},snapshot:()=>({pending,revision})}")(
   edits,view,group,()=>effects.refresh++,()=>effects.status++,state)
 new Function('$','takeHistory',bind)($,h.takeHistory)
 const inspect=new Function('$','edits',buttonInspect)
 const click=id=>{inspect($,edits);const b=get(id);assert.ok(!b.disabled&&!b.hidden&&!b.parent.inert,'direct mounted history control available');b.onclick()}
 const snapshot=()=>({seed:edits.document.seed,canUndo:edits.canUndo,canRedo:edits.canRedo,...h.snapshot(),effects:{...effects}})
 return {state,api,edits,initial,click,snapshot,h,visible:!get('ws-history').inert}
}
test('mounted direct undo during native preparation state is denied without any author mutation',()=>{
 const f=fixture();assert.equal(f.api.state.busy,true);assert.equal(f.visible,true)
 f.state.busy=true
 const before=f.snapshot()
 f.click('undo')
 assert.deepEqual(f.snapshot(),before)
 // Cancellation clears busy; the original legitimate operation is intact.
 f.state.busy=false;f.click('undo')
 assert.equal(f.edits.document.seed,f.initial)
 assert.equal(f.h.snapshot().revision,1)
 f.click('redo');assert.equal(f.edits.document.seed,f.initial+1)
 assert.equal(f.h.snapshot().revision,2)
})
test('mounted redo during preparation does not consume the future branch',()=>{
 const f=fixture();f.click('undo')
 f.state.busy=true;const before=f.snapshot();f.click('redo')
 assert.deepEqual(f.snapshot(),before)
 f.state.busy=false;f.click('redo');assert.equal(f.edits.document.seed,f.initial+1)
})
test('inactive, physical-player and pose owners reject history before canceling a transform',()=>{
 for(const owner of [{active:false},{body:{}},{blocked:true}]){
  const f=fixture();Object.assign(f.state,owner)
  const before=f.snapshot();f.click('undo');assert.deepEqual(f.snapshot(),before)
 }
})
test('authoring undo/redo still cancels transform, clears pending/group and refreshes once',()=>{
 const f=fixture();f.click('undo')
 assert.equal(f.edits.document.seed,f.initial)
 assert.deepEqual(f.snapshot(),{seed:f.initial,canUndo:false,canRedo:true,pending:undefined,revision:1,effects:{cancel:1,clear:1,refresh:1,status:1}})
 f.click('redo')
 assert.equal(f.edits.document.seed,f.initial+1)
 assert.deepEqual(f.snapshot().effects,{cancel:2,clear:2,refresh:2,status:2})
})
