import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {history} from '../studio/history.js'

// Source-bound actual handlers and real history. The async pack and iframe
// boundary are controlled so the race is deterministic, not a browser claim.
const src=readFileSync(new URL('../studio/workspace/adventure.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
const between=(a,b)=>{const start=src.indexOf(a);assert.ok(start>=0);const end=src.indexOf(b,start);assert.ok(end>start);return src.slice(start,end)}
const declarations=src.match(/ let session,score,baseline,idx=0,scene,pose,code,resources,player,pointer,brush,token=0,loading=false[^\n]*/)[0]
const handlers=[
 between(' function sync(){',' const clear=()=>'),
 between(' const stop=()=>{',' function close(){'),
 between(' function close(){',' // Specialized documents'),
 between(' function returnContext(){',' new MutationObserver(returnContext)'),
 between(' async function open(data,created=false){',' async function render(){'),
 between(' function edit(fn,rebuild=false){',' function show(t,xy){'),
 between(' async function play(chapter){',' async function download(publish){'),
 between(" window.addEventListener('keydown',e=>{",' function focus(){')
].join('\n')
function fixture(){
 const run=new Function('history',`
 const el=()=>({disabled:false,value:'',innerHTML:'',open:false,attributes:new Set(),classList:{toggle(){},remove(){}},replaceChildren(){},setAttribute(k){this.attributes.add(k)},removeAttribute(k){this.attributes.delete(k)},hasAttribute(k){return this.attributes.has(k)},toggleAttribute(k,on){on?this.attributes.add(k):this.attributes.delete(k)}});
 const dom=new Map(),get=id=>{if(!dom.has(id))dom.set(id,el());return dom.get(id)};
 const $=get,lab=get,root=el(),panel=el(),host=el(),world=el(),surface=el();
 const frames=[],assembled=[],notes=[],reads=[],alerts=[];let clears=0,handler,renders=0;
 host.hidden=false;host.append=p=>frames.push(p);
 const codec={load:x=>x,validate:x=>x},api={playing:false,state:{canUndo:false,canRedo:false}};
 const data=title=>({title,regions:[{name:'Cena 1'},{name:'Cena 2'}]});
 const note=s=>notes.push(s),clear=()=>clears++,render=async()=>{renders++},safe=x=>x,initial=()=>({}),serialize=JSON.stringify,confirm=()=>true,alert=s=>alerts.push(s),refresh=()=>{};
 const unpack=id=>new Promise((resolve,reject)=>reads.push({id,resolve,reject}));
 const assemble=(score,code,resources,chapter)=>{assembled.push({title:score.title,chapter,code,resources});return 'html'};
 const frame=()=>({removed:false,contentWindow:{focus(){},document:{querySelectorAll:()=>[],body:{}},MutationObserver:class{observe(){}disconnect(){}}},remove(){this.removed=true}});
 const writeFrame=()=>{};
 const window={addEventListener(type,fn){handler=fn}};
 ${declarations}
 let key='';
 session=history(data('Inicial'),codec);session.edit(d=>d.title='Atual aprovado');score=session.document;baseline=serialize(score);
 ${handlers}
 sync();
 return {play,undo,stop,navigate,edit,open,close,returnContext,
   warm:()=>{code='warm';resources={warm:true}},
   markAway:()=>root.setAttribute('data-document'),
   leaveTab:()=>{root.setAttribute('data-document');returnContext()},
   resumeTab:()=>{root.removeAttribute('data-document');returnContext()},
   reads,press:k=>handler({key:k,target:{matches:()=>false},stopImmediatePropagation(){},preventDefault(){}}),
   snapshot:()=>({title:score?.title,idx,opened:frames.length,live:frames.filter(x=>!x.removed).length,assembled:[...assembled],notes:[...notes],clears,renders,alerts:[...alerts],stopDisabled:get('ws-stop').disabled,canUndo:session?.canUndo,canRedo:session?.canRedo})}
 `)(history)
 return run
}
const tick=()=>Promise.resolve()
async function complete(f,readIndex=0){
 f.reads[readIndex].resolve('packed')
 await tick();await tick()
 if(f.reads[readIndex+1]?.id==='adv-resources')f.reads[readIndex+1].resolve('{"fresh":true}')
}
test('cold Play may be canceled via real Esc before asynchronous pack returns',async()=>{
 const f=fixture(),started=f.play(-1)
 assert.equal(f.snapshot().stopDisabled,false)
 f.press('Escape');await complete(f);await started
 assert.equal(f.snapshot().live,0);assert.equal(f.snapshot().opened,0)
 assert.equal(f.snapshot().title,'Atual aprovado');assert.equal(f.snapshot().stopDisabled,true)
})
test('undo/edit/navigation cancel the preparing Play without losing intentional author changes',async()=>{
 for(const [intent,expected] of [[f=>f.undo(),'Inicial'],[f=>f.edit(d=>d.title='Novo'),'Novo'],[f=>f.navigate(1),'Atual aprovado']]){
  const f=fixture(),started=f.play(0);intent(f);await complete(f);await started
  assert.equal(f.snapshot().opened,0);assert.equal(f.snapshot().title,expected)
 }
})
test('concurrent Play has one owner, and late old error cannot clear a superseding valid frame',async()=>{
 const f=fixture(),first=f.play(0);const duplicate=f.play(1)
 assert.equal(f.reads.length,1);await duplicate
 f.stop();const successor=f.play(1)
 assert.equal(f.reads.length,2)
 f.reads[1].resolve('new-code');await tick();await tick()
 assert.equal(f.reads[2].id,'adv-resources');f.reads[2].resolve('{"new":true}')
 await successor
 const before=f.snapshot();assert.equal(before.live,1);assert.equal(before.assembled[0].chapter,1)
 f.reads[0].reject(Error('late old error'));await first
 assert.deepEqual(f.snapshot(),before)
})
test('close/reopen and tab switch invalidate old preparation; warm replay still uses intended chapter',async()=>{
 const f=fixture(),first=f.play(0)
 await f.open({title:'Reaberto',regions:[{name:'A'},{name:'B'}]})
 f.warm();await f.play(1)
 const before=f.snapshot();assert.equal(before.live,1);assert.equal(before.assembled[0].title,'Reaberto')
 f.reads[0].resolve('obsolete');await first;assert.deepEqual(f.snapshot(),before)
 f.stop();await f.play(0);assert.equal(f.snapshot().live,1);assert.equal(f.snapshot().assembled.at(-1).chapter,0)
 const g=fixture(),pending=g.play(-1);g.leaveTab();g.resumeTab();await complete(g);await pending
 assert.equal(g.snapshot().opened,0)
})
test('cold successful Play binds exact intended snapshot; failed current owner is recoverable',async()=>{
 const f=fixture(),started=f.play(1);await complete(f);await started
 assert.equal(f.snapshot().live,1);assert.deepEqual(f.snapshot().assembled,[{title:'Atual aprovado',chapter:1,code:'packed',resources:{fresh:true}}])
 f.stop();assert.equal(f.snapshot().live,0)
 const g=fixture(),failed=g.play(-1);g.reads[0].reject(Error('pack denied'));await failed
 assert.equal(g.snapshot().live,0);assert.equal(g.snapshot().stopDisabled,true);assert.match(g.snapshot().notes.at(-1),/pack denied/)
 g.warm();await g.play(-1);assert.equal(g.snapshot().live,1)
})

test('a late second pack and document attribute change cannot create a hidden frame',async()=>{
 const f=fixture(),old=f.play(0)
 f.reads[0].resolve('first');await tick();await tick()
 assert.equal(f.reads[1].id,'adv-resources')
 f.markAway() // before the real MutationObserver receives the tab change
 f.reads[1].resolve('{"old":true}');await old
 assert.equal(f.snapshot().opened,0)
 f.resumeTab()
 f.warm();await f.play(1);assert.equal(f.snapshot().live,1)
})
test('redo during preparation remains intentional, and stale resource rejection cannot stop the new run',async()=>{
 const f=fixture();f.undo()
 const old=f.play(-1);f.reads[0].resolve('first');await tick();await tick()
 assert.equal(f.reads[1].id,'adv-resources')
 f.undo(true);assert.equal(f.snapshot().title,'Atual aprovado')
 f.warm();await f.play(1);const before=f.snapshot()
 f.reads[1].reject(Error('late resources'));await old
 assert.deepEqual(f.snapshot(),before);assert.equal(before.live,1)
})
