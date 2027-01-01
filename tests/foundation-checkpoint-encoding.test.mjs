import test from 'node:test'
import assert from 'node:assert/strict'
import {checkpointStorage} from '../engine/src/checkpoint-storage.js'

// A host may require the presence of a field and accept optional JS values.
// A validated JS object is not necessarily valid after JSON removes or
// converts those values. Actual durable bytes must satisfy the same codec.
const codec=v=>v&&Number.isInteger(v.n)&&Object.hasOwn(v,'flag')
function fixture(){
 const entries=new Map(),writes=[],storage={getItem:k=>entries.get(k)??null,
  setItem(k,v){writes.push(['set',k]);entries.set(k,String(v))},
  removeItem(k){writes.push(['remove',k]);entries.delete(k)}}
 const port=checkpointStorage({storage:()=>storage,app:'fixture',schema:'payload',revision:'r1',type:'slot',validate:codec,allowLegacyKey:k=>k.startsWith('legacy.')})
 return {entries,writes,storage,port}
}
const plain=n=>({n,flag:'kept'})
test('encoded invalid versioned payload is rejected before replacing a valid predecessor, serial retained',()=>{
 const {port,entries,writes}=fixture()
 assert.equal(port.write(plain(1),{expectedSerial:0}).status,'ok')
 const old=port.export(),before=[...entries],count=writes.length
 assert.equal(port.write({n:2,flag:undefined},{expectedSerial:1}).status,'invalid')
 assert.deepEqual([...entries],before);assert.equal(writes.length,count)
 assert.equal(port.export(),old);assert.equal(port.read().serial,1)
 const next=port.write(plain(3),{expectedSerial:1})
 assert.equal(next.status,'ok');assert.equal(next.serial,2);assert.deepEqual(next.value,plain(3))
})
test('legacy single and multiple keys validate every serialized payload before mutating any slot or journal',()=>{
 const {port,entries,writes,storage}=fixture()
 storage.setItem('legacy.one',JSON.stringify(plain(1)));storage.setItem('legacy.two',JSON.stringify(plain(2)))
 const before=[...entries],count=writes.length
 for(const changes of [
   [{key:'legacy.one',value:{n:8,flag:undefined}}],
   [{key:'legacy.one',value:plain(9)},{key:'legacy.two',value:{n:10,flag:undefined}}],
 ]){
   assert.equal(port.writeLegacy(changes).status,'invalid')
   assert.deepEqual([...entries],before);assert.equal(writes.length,count)
 }
 assert.equal(port.writeLegacy([{key:'legacy.one',value:plain(3)},{key:'legacy.two',value:plain(4)}]).status,'ok')
 assert.deepEqual(port.readLegacy('legacy.one').value,plain(3))
 assert.deepEqual(port.readLegacy('legacy.two').value,plain(4))
 assert.equal(entries.size,2)
})
test('unserializable values do not become storage failures, write attempts or journal changes',()=>{
 const {port,entries,writes,storage}=fixture()
 assert.equal(port.write(plain(1)).status,'ok')
 storage.setItem('legacy.one',JSON.stringify(plain(1)))
 const before=[...entries],count=writes.length
 const circular=plain(2);circular.cycle=circular
 for(const value of [circular,{n:2,flag:1n}]){
  assert.equal(port.write(value,{expectedSerial:1}).status,'invalid')
  assert.equal(port.writeLegacy([{key:'legacy.one',value}]).status,'invalid')
  assert.deepEqual([...entries],before);assert.equal(writes.length,count)
 }
})
test('an invalid legacy request cannot consume or disturb an existing interrupted journal; explicit recover still works',()=>{
 const {port,entries,writes,storage}=fixture()
 storage.setItem('legacy.one',JSON.stringify(plain(1)));storage.setItem('legacy.two',JSON.stringify(plain(2)))
 const set=storage.setItem;let shutdown=false
 storage.setItem=(k,v)=>{if(k==='legacy.two')shutdown=true;if(shutdown)throw Error('interrupted');set(k,v)}
 assert.equal(port.writeLegacy([{key:'legacy.one',value:plain(5)},{key:'legacy.two',value:plain(6)}]).status,'unavailable')
 storage.setItem=set
 assert.equal(entries.get('legacy.one'),JSON.stringify(plain(5)))
 assert.equal(port.readLegacy('legacy.one').value.n,1)
 assert.equal([...entries.keys()].filter(k=>k.endsWith('/journal')).length,1)
 const interrupted=[...entries],count=writes.length
 assert.equal(port.writeLegacy([{key:'legacy.two',value:{n:7,flag:undefined}}]).status,'invalid')
 assert.deepEqual([...entries],interrupted);assert.equal(writes.length,count)
 assert.equal(port.recoverLegacy().status,'ok')
 assert.equal(port.recoverLegacy().status,'ok')
 assert.equal(entries.size,2);assert.equal(port.readLegacy('legacy.one').value.n,1);assert.equal(port.readLegacy('legacy.two').value.n,2)
})
