import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {selectWorldSlot,createWorldSlotWriter} from '../src/world-slot.js'

const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
const start=source.indexOf('  function save(){'),end=source.indexOf('  ui=controls(',start)
assert.ok(start>=0&&end>start)
const bind=new Function('writer','world','ui',source.slice(start,end)+'return save')
const seed=4172,closed=/Mundo encerrado/

async function native(){
 const game=await farm(generate(seed,{climatologyKey:'regional-v1'}));await game.settle();return game
}
test('the retired native farm cannot craft, advance or write from its disposed visit; fresh owner can continue normally',async()=>{
 const g=await native(),w=g.world
 const storage=new Map(),writes=[],readSlot=k=>storage.get(k)??null,writeSlot=(k,v)=>{writes.push([k,v]);storage.set(k,v)}
 const select=()=>selectWorldSlot({seed,readSlot}),slot=select().slot
 const save=bind(createWorldSlotWriter({...select(),readSlot,writeSlot}),w,{message(){}})
 let reopened,calls=0
 try{
  // Legal actual native initial harvests; no forged inventory/pose.
  for(const id of ['0:0:0','0:0:1'])w.atomic(()=>g.gather(id),save)
  const predecessor=readSlot(slot),before=w.snapshot(),writeCount=writes.length
  assert.deepEqual(before.bag,{twig:3,stone:3})
  assert.equal(w.active.size,25);assert.equal(w.physics.terrainCount,9)
  w.dispose()
  assert.equal(w.active.size,0);assert.equal(w.surface(0,3),null);assert.deepEqual(w.entities(),[])
  let refused
  try{w.atomic(()=>{calls++;g.craft('axe')},save)}catch(error){refused=error}
  console.log('Disposed native authority A/B',JSON.stringify({calls,after:JSON.parse(readSlot(slot)).bag,writes:writes.length-writeCount,refused:refused?.message??null}))
  assert.equal(calls,0,'retired callback must not execute')
  assert.match(refused?.message??'',closed)
  assert.throws(()=>w.step(0,0),closed)
  assert.throws(()=>w.update(),closed)
  assert.throws(()=>w.sync(),closed)
  await assert.rejects(()=>w.settle(),closed)
  assert.throws(()=>w.snapshot(),closed)
  assert.throws(save,closed)
  assert.equal(readSlot(slot),predecessor);assert.equal(writes.length,writeCount);assert.deepEqual(w.data.bag,before.bag)
  w.dispose()
  // The untouched durable predecessor can be admitted again by a new
  // native world and its own exact writer; current ordinary craft remains.
  const next=select();reopened=await farm(JSON.parse(next.raw));await reopened.settle()
  assert.deepEqual(reopened.world.snapshot(),before)
  const saveNext=bind(createWorldSlotWriter({...next,readSlot,writeSlot}),reopened.world,{message(){}})
  reopened.world.atomic(()=>reopened.craft('axe'),saveNext)
  assert.deepEqual(reopened.world.data.bag,{twig:2,stone:2,axe:1})
  assert.equal(JSON.stringify(reopened.world.snapshot()),readSlot(slot))
  assert.equal(writes.length,writeCount+1)
  console.log('Native disposed visit witness',JSON.stringify({prior:before.bag,retiredCallbackCalls:calls,postCloseWrites:0,fresh:reopened.world.data.bag}))
 }finally{w.dispose();reopened?.world.dispose()}
})
test('disposal during actual pending residency cannot readmit terrain or permit a stale save',async()=>{
 const g=await native(),w=g.world
 try{
  const pending=w.settle({x:48,z:48});w.dispose()
  await assert.rejects(pending,closed)
  assert.equal(w.active.size,0);assert.equal(w.surface(0,3),null)
  assert.throws(()=>w.snapshot(),closed);assert.throws(()=>w.atomic(()=>assert.fail('closed callback executed')),closed)
  w.dispose()
 }finally{w.dispose()}
})
test('native disposal exception still closes owner and retires other host references, with no retry of native disposer',async()=>{
 const g=await native(),w=g.world,original=w.physics.dispose,fault=new Error('native release reported after disposal')
 let count=0
 w.physics.dispose=()=>{count++;original();throw fault}
 try{
  assert.throws(()=>w.dispose(),e=>e===fault)
  assert.equal(w.active.size,0);assert.equal(w.surface(0,3),null);assert.deepEqual(w.entities(),[])
  assert.throws(()=>w.snapshot(),closed);assert.throws(()=>w.atomic(()=>assert.fail('closed callback executed')),closed)
  w.dispose();assert.equal(count,1)
 }finally{w.physics.dispose=original;w.dispose()}
})

test('native world disposal during a committing transaction is rejected before releasing the live physics owner',async()=>{
 const g=await native(),w=g.world
 try{
  const before=w.snapshot()
  assert.throws(()=>w.atomic(()=>w.dispose()),/transação/i)
  assert.deepEqual(w.snapshot(),before);assert.equal(w.active.size,25);assert.equal(w.physics.terrainCount,9)
  assert.equal(w.step(0,0),true)
 }finally{w.dispose()}
})
