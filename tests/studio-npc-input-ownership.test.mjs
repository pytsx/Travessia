import assert from 'node:assert/strict'
import test from 'node:test'
import {npcInput} from '../studio/npc-input.js'

// Mount the actual authoring/offline NPC adapter with minimal DOM and the
// existing clock/save ports. No substitute control/command implementation.
function fixture(){
  const prior={window:globalThis.window,document:globalThis.document}
  const children=new Map(),holds=['front','back','left','right'].map(id=>({
    dataset:{hold:id},attrs:{},captures:[],setAttribute(key,value){this.attrs[key]=value},
    setPointerCapture(id){this.captures.push(id)}
  }))
  for(const id of ['speed','site','force','angle','take','push','surprise'])
    children.set(id,{value:'',nextElementSibling:{value:''},click(){this.onclick()}})
  const box={hidden:false,querySelector:s=>children.get(s.slice(5)),querySelectorAll:()=>holds,remove(){}}
  const listeners=new Map(),docListeners=new Map()
  const attach=map=>(key,fn)=>map.set(key,fn)
  globalThis.window={addEventListener:attach(listeners)}
  globalThis.document={createElement:()=>box,addEventListener:attach(docListeners),hidden:false}
  let tick=1,playing=false,spec,enabled=true
  const receipts=[],clock={get playing(){return playing},seek:()=>tick=0,play:()=>playing=true}
  const input=npcInput({append(){}},clock,{ticks:()=>tick,active:()=>enabled,save:c=>receipts.push(structuredClone(c))})
  function bind(){spec={duration:20,commands:[],npc:{strength:25,direction:'forward'}};input.bind(spec)}
  bind()
  const key=(type,code='KeyW',extra={})=>listeners.get(type)({type,code,target:{closest:()=>null},preventDefault(){},stopPropagation(){},...extra})
  const button=action=>holds.find(x=>x.dataset.hold===action)
  const pointer=(edge,id,action='front')=>button(action)['on'+edge]({button:0,pointerId:id})
  const rows=()=>spec.commands.map(({tick,move,turn})=>[tick,move,turn])
  const at=t=>tick=t
  return {at,key,pointer,button,rows,bind,receipts,input,show:()=>input.show(),blur:()=>listeners.get('blur')(),hide:()=>{document.hidden=true;docListeners.get('visibilitychange')()},enable:v=>enabled=v,close(){input.dispose();globalThis.window=prior.window;globalThis.document=prior.document}}
}
function check(t,fn){const h=fixture();t.after(()=>h.close());fn(h)}

test('keyboard release preserves the same-action pointer until its owner releases',t=>check(t,h=>{
  h.at(2);h.pointer('pointerdown',11)
  h.at(3);h.key('keydown')
  h.at(4);h.key('keyup')
  assert.equal(h.button('front').attrs['aria-pressed'],'true')
  assert.deepEqual(h.rows(),[[2,1,0]])
  h.at(5);h.pointer('pointerup',11)
  assert.deepEqual(h.rows(),[[2,1,0],[5,0,0]])
  assert.equal(h.receipts.length,2);assert.deepEqual(h.button('front').captures,[11])
}))
test('pointer release preserves same-action keyboard and unrelated keyup never releases a pointer',t=>check(t,h=>{
  h.at(2);h.key('keydown')
  h.at(3);h.pointer('pointerdown',12)
  h.at(4);h.pointer('pointercancel',12)
  assert.deepEqual(h.rows(),[[2,1,0]])
  h.at(5);h.key('keyup')
  assert.deepEqual(h.rows(),[[2,1,0],[5,0,0]])
  h.at(6);h.pointer('pointerdown',22)
  h.at(7);h.key('keyup')
  assert.equal(h.button('front').attrs['aria-pressed'],'true')
  assert.deepEqual(h.rows().at(-1),[6,1,0])
  h.at(8);h.pointer('lostpointercapture',22)
  assert.deepEqual(h.rows().at(-1),[8,0,0])
}))
test('two captured pointers have separate ownership; duplicate release events are idempotent',t=>check(t,h=>{
  h.at(2);h.pointer('pointerdown',11)
  h.at(3);h.pointer('pointerdown',12)
  h.at(4);h.pointer('pointerup',11);h.pointer('lostpointercapture',11)
  assert.deepEqual(h.rows(),[[2,1,0]])
  h.at(5);h.pointer('pointercancel',12);h.pointer('lostpointercapture',12)
  assert.deepEqual(h.rows(),[[2,1,0],[5,0,0]])
  assert.equal(h.receipts.length,2)
}))
test('blur and hidden document neutralize all held actions once; stale releases cannot record another edge',t=>check(t,h=>{
  h.at(2);h.key('keydown');h.pointer('pointerdown',11,'left')
  h.at(3);h.blur()
  assert.deepEqual(h.rows().at(-1),[3,0,0]);const count=h.receipts.length
  h.at(4);h.key('keyup');h.pointer('lostpointercapture',11,'left');h.hide()
  assert.equal(h.receipts.length,count)
  h.at(5);h.key('keydown');assert.deepEqual(h.rows().at(-1),[5,1,0])
  h.at(6);h.hide();assert.deepEqual(h.rows().at(-1),[6,0,0])
}))
test('bind and rewind clear source ownership; next valid press works and stale release is ignored',t=>check(t,h=>{
  h.at(2);h.key('keydown');h.pointer('pointerdown',11,'left')
  h.bind();h.at(3);h.key('keyup');h.pointer('pointerup',11,'left')
  assert.deepEqual(h.rows(),[])
  h.at(4);h.key('keydown')
  h.at(7);h.show();h.at(2);h.show() // seek backward
  const before=h.receipts.length
  h.key('keyup');assert.equal(h.receipts.length,before)
  h.at(3);h.key('keydown');assert.deepEqual(h.rows().at(-1),[3,1,0])
  h.at(4);h.key('keyup');assert.deepEqual(h.rows().at(-1),[4,0,0])
}))
test('composing release clears its owned key; inactive release does not write a hidden take',t=>check(t,h=>{
  h.at(2);h.key('keydown')
  h.at(3);h.key('keyup','KeyW',{isComposing:true})
  assert.deepEqual(h.rows().at(-1),[3,0,0])
  h.at(4);h.key('keydown')
  h.enable(false);const before=h.receipts.length
  h.at(5);h.key('keyup');assert.equal(h.receipts.length,before)
  h.enable(true);h.at(6);h.key('keydown')
  assert.deepEqual(h.rows().at(-1),[6,1,0])
  h.at(7);h.key('keyup');assert.deepEqual(h.rows().at(-1),[7,0,0])
}))
test('opposite direction, modifier shortcut and single normal key retain their original behavior',t=>check(t,h=>{
  h.at(2);h.key('keydown','KeyW',{ctrlKey:true})
  assert.deepEqual(h.rows(),[])
  h.key('keydown')
  h.at(3);h.key('keydown','KeyS')
  h.at(4);h.key('keyup','KeyS')
  h.at(5);h.key('keyup')
  assert.deepEqual(h.rows(),[[2,1,0],[3,0,0],[4,1,0],[5,0,0]])
}))
