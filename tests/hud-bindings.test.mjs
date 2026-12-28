import test from 'node:test'
import assert from 'node:assert/strict'
import {createHudBindings,defineHudBindings} from '../engine/src/hud-bindings.js'

const spec={version:1,bindings:[
  {id:'name',selector:'#label',kind:'text'},
  {id:'show',selector:'#label',kind:'visible'},
  {id:'active',selector:'#label',kind:'class',className:'active'},
  {id:'bar',selector:'#bar',kind:'percent'}
]}
const model=(name='message',show=true,active=true,bar=41.333333333)=>({name,show,active,bar})
function element(){
  let text='',hidden=true,width='',writes=0
  const classes=new Set()
  return {
    get textContent(){return text},set textContent(v){writes++;text=v},childElementCount:0,
    get hidden(){return hidden},set hidden(v){writes++;hidden=v},
    classList:{contains:key=>classes.has(key),toggle(key,value){writes++;if(value)classes.add(key);else classes.delete(key)}},
    style:{get width(){return width},set width(v){writes++;width=Number.parseFloat(v).toFixed(4).replace(/0+$/,'').replace(/\.$/,'')+'%'}},
    get writes(){return writes}
  }
}
function fixture(){
  const label=element(),bar=element()
  const root={querySelectorAll:s=>s==='#label'?[label]:s==='#bar'?[bar]:[],contains:el=>el===label||el===bar}
  return {root,label,bar,writes:()=>label.writes+bar.writes,snapshot:()=>[label.textContent,label.hidden,label.classList.contains('active'),bar.style.width]}
}

test('versioned declarative plan roundtrips through JSON and freezes without mutating source',()=>{
  const copy=defineHudBindings(JSON.parse(JSON.stringify(spec)))
  assert.deepEqual(copy,spec)
  assert(Object.isFrozen(copy)&&Object.isFrozen(copy.bindings)&&copy.bindings.every(Object.isFrozen))
  assert.notEqual(copy.bindings,spec.bindings)
  for(const invalid of [
    null,{...spec,version:2},{...spec,bindings:[]},{...spec,bindings:Array(1)},{...spec,extra:true},
    {...spec,bindings:[...spec.bindings,spec.bindings[0]]},
    {version:1,bindings:[{id:42,selector:'#a',kind:'text'}]},
    {version:1,bindings:[{id:'value',selector:'#a',kind:'html'}]},
    {version:1,bindings:[{id:'value',selector:'#a',kind:'text',className:'x'}]},
    {version:1,bindings:[{id:'value',selector:'#a',kind:'class',className:'invalid class'}]},
    {version:1,bindings:Array.from({length:129},(_,i)=>({id:'field'+i,selector:'#a',kind:'text'}))}
  ])assert.throws(()=>defineHudBindings(invalid))
})
test('compiles exactly one stable target per declared field and fails before writing',()=>{
  const f=fixture(),second=element()
  for(const invalid of [
    {...spec,bindings:[...spec.bindings,{id:'missing',selector:'#none',kind:'text'}]},
    {...spec,bindings:[...spec.bindings,{id:'duplicate',selector:'#label',kind:'text'}]}
  ])assert.throws(()=>createHudBindings(f.root,invalid))
  assert.throws(()=>createHudBindings({querySelectorAll:()=>[f.label,second],contains:()=>true},spec))
  assert.equal(f.writes(),0)
  f.label.childElementCount=1
  assert.throws(()=>createHudBindings(f.root,spec),/element/)
  assert.equal(f.writes(),0)
})
test('partial, invalid or foreign snapshots fail closed without partial DOM mutation',()=>{
  const f=fixture(),view=createHudBindings(f.root,spec)
  view.apply(model());const before=f.snapshot(),writes=f.writes()
  for(const invalid of [
    {name:'wrong',show:false,active:false},
    {...model('wrong'),extra:0},model('wrong',true,false,101),model('wrong',true,false,-.1),
    model('wrong',true,false,NaN),model('wrong',true,false,Infinity),model('wrong','false'),model(null),
    model('x'.repeat(4097)),Object.create(model('wrong')),
  ])assert.throws(()=>view.apply(invalid))
  assert.deepEqual(f.snapshot(),before)
  assert.equal(f.writes(),writes)
  f.root.contains=el=>el===f.label
  assert.throws(()=>view.apply(model('wrong')),/target changed/)
  assert.deepEqual(f.snapshot(),before);assert.equal(f.writes(),writes)
})
test('exact semantic DOM diffs skip unchanged writes and CSS normalization; external edits repair',()=>{
  const f=fixture(),view=createHudBindings(f.root,spec)
  assert.deepEqual(view.apply(model()),{writes:4,unchanged:0})
  assert.deepEqual(f.snapshot(),['message',false,true,'41.3333%'])
  assert.deepEqual(view.apply(model()),{writes:0,unchanged:4})
  assert.equal(f.writes(),4)
  assert.deepEqual(view.apply(model('<em>plain text</em>',false,true,41.333333333)),{writes:2,unchanged:2})
  assert.deepEqual(f.snapshot(),['<em>plain text</em>',true,true,'41.3333%'])
  f.bar.style.width='9%';f.label.classList.toggle('active',false)
  assert.deepEqual(view.apply(model('<em>plain text</em>',false,true,41.333333333)),{writes:2,unchanged:2})
  assert.deepEqual(f.snapshot(),['<em>plain text</em>',true,true,'41.3333%'])
  assert.deepEqual(view.apply(model('<em>plain text</em>',false,true,41.333333333)),{writes:0,unchanged:4})
})
test('independently bound views share a serializable contract without sharing state',()=>{
  const a=fixture(),b=fixture(),first=createHudBindings(a.root,spec),second=createHudBindings(b.root,JSON.parse(JSON.stringify(first.plan)))
  first.apply(model('first',true,false,90));second.apply(model('second',false,true,15))
  assert.deepEqual(a.snapshot(),['first',false,false,'90%'])
  assert.deepEqual(b.snapshot(),['second',true,true,'15%'])
  assert.deepEqual(first.apply(model('first',true,false,90)),{writes:0,unchanged:4})
})
