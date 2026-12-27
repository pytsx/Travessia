import test from 'node:test'
import assert from 'node:assert/strict'
import {checkpointStorage,checkpointJSON,checkpointChecksum} from '../engine/src/checkpoint-storage.js'
function memory(){
  const entries=new Map(),s={getItem:k=>entries.get(k)??null,setItem(k,v){entries.set(k,String(v))},removeItem:k=>entries.delete(k)}
  return {s,entries}
}
const valid=v=>v&&typeof v==='object'&&Number.isInteger(v.n)
const create=(s,extra={})=>checkpointStorage({storage:()=>s,app:'game',schema:'state',revision:'r1',type:'save',validate:valid,...extra})
test('versioned storage deterministic checksum, revision/type isolation, CAS, corrupt/unknown refusal, explicit migration',()=>{
  const {s,entries}=memory(),a=create(s),b=create(s,{revision:'r2'}),doc=create(s,{type:'document'})
  assert.equal(a.read().status,'missing');assert.equal(entries.size,0)
  const saved=a.write({n:3,other:{b:1,a:2}},{expectedSerial:0})
  assert.equal(saved.status,'ok');assert.equal(saved.serial,1)
  assert.equal(b.read().status,'missing');assert.equal(doc.read().status,'missing')
  assert.equal(a.write({n:9},{expectedSerial:0}).status,'conflict')
  const raw=a.export();assert.equal(JSON.parse(raw).checksum,checkpointChecksum(checkpointJSON(Object.fromEntries(Object.entries(JSON.parse(raw)).filter(([k])=>k!=='checksum')))))
  assert.equal(b.import(raw).status,'corrupt')
  const spare=memory();const imported=create(spare.s);assert.equal(imported.import(raw,{expectedSerial:0}).status,'ok');assert.deepEqual(imported.read().value,saved.value)
  const upgraded=create(s,{version:2,migrate:{1:v=>({...v,n:v.n+1})}})
  assert.equal(upgraded.read().value.n,4);assert.equal(s.getItem(a.key),raw)
  assert.equal(upgraded.write(upgraded.read().value).serial,2)
  assert.equal(a.read().status,'unsupported');assert.equal(a.write({n:10}).status,'unsupported')
  s.setItem(a.key,'broken');assert.equal(upgraded.read().status,'corrupt');assert.equal(upgraded.write({n:2}).status,'corrupt');assert.equal(s.getItem(a.key),'broken')
  assert.equal(checkpointJSON({b:1,a:2}),checkpointJSON({a:2,b:1}))
})
test('legacy exact bytes and keys, raw names/slot transaction; corruption and quota preserve old values',()=>{
  const {s,entries}=memory(),a=create(s,{allowLegacyKey:k=>k.startsWith('old.')})
  s.setItem('old.slot','{"n":2}');s.setItem('old.names','["A"]')
  const names=v=>Array.isArray(v)
  assert.equal(a.readLegacy('old.slot').value.n,2)
  const changes=[{key:'old.slot',value:{n:3}},{key:'old.names',value:['B','A'],validate:names}]
  assert.equal(a.writeLegacy(changes).status,'ok')
  assert.equal(s.getItem('old.slot'),'{"n":3}');assert.equal(s.getItem('old.names'),'["B","A"]');assert.equal(entries.size,2)
  s.setItem('old.names','broken');assert.equal(a.writeLegacy(changes).status,'corrupt');assert.equal(s.getItem('old.slot'),'{"n":3}')
  s.setItem('old.names','["A"]');const before=[...entries]
  const set=s.setItem;let failed=false;s.setItem=(k,v)=>{if(k==='old.names'&&!failed){failed=true;throw Error('quota')}set(k,v)}
  assert.equal(a.writeLegacy([{key:'old.slot',value:{n:6}},changes[1]]).status,'unavailable')
  assert.deepEqual([...entries],before)
})
test('interrupted journal returns previous values without read mutation, explicit recovery restores once',()=>{
  const {s,entries}=memory(),a=create(s,{allowLegacyKey:k=>k.startsWith('old.')})
  s.setItem('old.slot','{"n":2}');s.setItem('old.names','{"n":1}')
  const set=s.setItem;let broken=false
  s.setItem=(k,v)=>{if(k==='old.names')broken=true;if(broken)throw Error('shutdown');set(k,v)}
  assert.equal(a.writeLegacy([{key:'old.slot',value:{n:3}},{key:'old.names',value:{n:4}}]).status,'unavailable')
  const interrupted=[...entries];assert.equal(s.getItem('old.slot'),'{"n":3}')
  assert.equal(a.readLegacy('old.slot').value.n,2);assert.deepEqual([...entries],interrupted)
  s.setItem=set;assert.equal(a.recoverLegacy().status,'ok');assert.equal(a.recoverLegacy().status,'ok')
  assert.equal(s.getItem('old.slot'),'{"n":2}');assert.equal(entries.size,2)
})
