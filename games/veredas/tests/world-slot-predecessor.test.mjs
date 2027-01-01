import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {selectWorldSlot,createWorldSlotWriter} from '../src/world-slot.js'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'

const seed=4172,legacy='travessia:veredas:2:4172',regional='travessia:veredas:3:4172:regional-v1'
const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
const start=source.indexOf('  function save(){'),end=source.indexOf('  ui=controls(',start)
assert(start>=0&&end>start)
const bind=new Function('writer','world','ui',source.slice(start,end)+'return save')
const storage=(entries=[])=>{
 const map=new Map(entries),writes=[]
 return {map,writes,readSlot:k=>map.get(k)??null,writeSlot(k,v){writes.push([k,v]);map.set(k,v)}}
}
const choose=s=>selectWorldSlot({seed,readSlot:s.readSlot})
const owner=(s,{slot,raw})=>createWorldSlotWriter({slot,raw,readSlot:s.readSlot,writeSlot:s.writeSlot.bind(s)})
const dig=w=>w.edit({center:w.top(3,5.25).center,mode:'dig',revision:w.pages.revision,workBudget:1e6})

test('two actual worlds share raw predecessor; stale save and paid native edit cannot erase newer terrain, new owner reopens and writes',async()=>{
 const s=storage([[legacy,JSON.stringify(generate(seed))]]),loaded=choose(s),a=await farm(JSON.parse(loaded.raw)),b=await farm(JSON.parse(loaded.raw))
 let c
 try{
  await a.settle();await b.settle()
  const warnings=[],saveA=bind(owner(s,loaded),a.world,{message:m=>warnings.push(m)}),saveB=bind(owner(s,loaded),b.world,{message(){}})
  b.world.atomic(()=>dig(b.world),saveB)
  const current=s.readSlot(legacy),before=s.writes.length,prior=a.world.snapshot()
  assert.equal(JSON.parse(current).matter.revision,1);assert.equal(b.world.pages.carried().length,1)
  assert.throws(()=>a.world.atomic(()=>dig(a.world),saveA),/outra sessão/)
  assert.deepEqual(a.world.snapshot(),prior)
  for(let i=0;i<12;i++)assert(a.world.step(.01,0))
  assert.throws(saveA,/outra sessão/)
  assert.equal(warnings.length,2);assert(warnings.every(x=>x.includes('Reabra')))
  assert.equal(s.readSlot(legacy),current);assert.equal(s.writes.length,before)
  c=await farm(JSON.parse(choose(s).raw));await c.settle()
  assert.deepEqual(c.world.snapshot(),b.world.snapshot())
  const saveC=bind(owner(s,choose(s)),c.world,{message(){}})
  assert(c.world.step(.01,0));saveC()
  assert.equal(s.readSlot(legacy),JSON.stringify(c.world.snapshot()))
  assert.equal(JSON.parse(s.readSlot(legacy)).matter.revision,1)
  assert.throws(saveB,/outra sessão/)
 }finally{a.world.dispose();b.world.dispose();c?.world.dispose()}
})

test('valid sequential native save and reopen retain identical legacy and regional JSON bytes',async()=>{
 for(const [slot,climatologyKey] of [[legacy,null],[regional,'regional-v1']]){
  const original=JSON.stringify(generate(seed,{climatologyKey})),s=storage([[slot,original]])
  const loaded=choose(s),g=await farm(JSON.parse(loaded.raw))
  let reopened
  try{
   await g.settle();const save=bind(owner(s,loaded),g.world,{message(){}})
   for(let i=0;i<60;i++)assert(g.world.step(.01,0));save()
   assert.equal(s.readSlot(slot),JSON.stringify(g.world.snapshot()))
   g.world.atomic(()=>dig(g.world),save)
   const expected=JSON.stringify(g.world.snapshot());assert.equal(s.readSlot(slot),expected)
   reopened=await farm(JSON.parse(choose(s).raw));await reopened.settle()
   assert.equal(JSON.stringify(reopened.world.snapshot()),expected)
   bind(owner(s,choose(s)),reopened.world,{message(){}})()
   assert.equal(s.readSlot(slot),expected)
  }finally{g.world.dispose();reopened?.world.dispose()}
 }
})

test('missing, legacy import, authored and Genesis slots preserve exact identity and refuse concurrent creation',()=>{
 const v1='travessia:veredas:1:4172',s=storage([[v1,'{"version":1,"seed":4172}']])
 const importSlot=selectWorldSlot({seed,importMode:'v1',readSlot:s.readSlot})
 assert.deepEqual(importSlot,{slot:legacy,raw:null,climatologyKey:null,accessible:true,importLegacy:true})
 const a=owner(s,importSlot),b=owner(s,importSlot),migrated=generate(seed)
 a.save(migrated);assert.equal(s.readSlot(legacy),JSON.stringify(migrated));assert.equal(s.readSlot(v1),'{"version":1,"seed":4172}')
 assert.throws(()=>b.save(migrated),/outra sessão/)
 const edition={title:'Autoral',terrain:{seed},entities:[{kind:'start',x:1,z:1}]}
 const authored=selectWorldSlot({seed,edition,readSlot:s.readSlot}),genesis=selectWorldSlot({seed,genesis:true,readSlot:s.readSlot})
 assert.equal(authored.slot,legacy+':'+JSON.stringify(edition))
 assert.equal(genesis.slot,'travessia:veredas:4:4172:genesis-v1')
 for(const selected of [authored,genesis]){
  assert.equal(selected.raw,null);owner(s,selected).save({proof:selected.slot});assert.equal(s.readSlot(selected.slot),JSON.stringify({proof:selected.slot}))
 }
 assert.equal(s.readSlot(legacy),JSON.stringify(migrated))
 const invalid=storage([[legacy,'{broken']]);assert.throws(()=>JSON.parse(choose(invalid).raw));assert.equal(invalid.writes.length,0)
 const inaccessible=selectWorldSlot({seed,readSlot(){throw Error('denied')}})
 assert.equal(inaccessible.accessible,false)
 assert.match(source,/const writer=accessible\?createWorldSlotWriter\(\{slot,raw,/)
 assert.match(source,/accessible\?save:\(\)=>\{\}/)
})

test('byte identity rather than parsed equivalence; clear/recreate observed conflict locks stale writer',()=>{
 const s=storage([[legacy,'{ "tick": 0 }']]),a=owner(s,choose(s))
 s.map.set(legacy,'{"tick":0}')
 assert.throws(()=>a.save({tick:1}),/outra sessão/)
 s.map.set(legacy,'{ "tick": 0 }')
 assert.throws(()=>a.save({tick:1}),/outra sessão/)
 assert.equal(s.writes.length,0)
 const b=owner(s,choose(s))
 s.map.delete(legacy);assert.throws(()=>b.save({tick:2}),/outra sessão/)
 assert.equal(s.readSlot(legacy),null)
 owner(s,choose(s)).save({tick:2})
 assert.equal(s.readSlot(regional),'{"tick":2}')
})

test('serialization, pre-read unavailability and atomic quota failure preserve predecessor and permit valid retry',()=>{
 const s=storage([[legacy,'{"tick":0}']])
 let failRead=false,failWrite=false
 const writer=createWorldSlotWriter({slot:legacy,raw:s.readSlot(legacy),
  readSlot:k=>{if(failRead)throw Error('unavailable');return s.readSlot(k)},
  writeSlot(k,v){if(failWrite)throw Error('quota');s.writeSlot(k,v)}})
 const broken={};broken.self=broken
 assert.throws(()=>writer.save(broken),/Gravação falhou/)
 assert.throws(()=>writer.save(undefined),/Gravação falhou/)
 failRead=true;assert.throws(()=>writer.save({tick:1}),/indisponível/);failRead=false
 failWrite=true;assert.throws(()=>writer.save({tick:1}),/Gravação falhou/);failWrite=false
 assert.equal(s.readSlot(legacy),'{"tick":0}');assert.equal(s.writes.length,0)
 writer.save({tick:1});writer.save({tick:2})
 assert.equal(s.readSlot(legacy),'{"tick":2}');assert.equal(s.writes.length,2)
})

test('uncertain post-write reads or concurrent readback mismatch fail closed without repair or another write',()=>{
 for(const fault of ['read-error','replacement','write-after-effect']){
  const s=storage([[legacy,'{"tick":0}']]),previous=s.readSlot(legacy)
  let written=false
  const writer=createWorldSlotWriter({slot:legacy,raw:previous,
   readSlot:k=>{if(written&&fault==='read-error')throw Error('read denied');return s.readSlot(k)},
   writeSlot(k,v){s.writeSlot(k,v);written=true;if(fault==='replacement')s.map.set(k,'{"tick":99}');if(fault==='write-after-effect')throw Error('after effect')}})
  assert.throws(()=>writer.save({tick:1}),/não confirmada/)
  const observed=s.readSlot(legacy);assert.equal(observed,fault==='replacement'?'{"tick":99}':'{"tick":1}')
  assert.throws(()=>writer.save({tick:2}),/não confirmada/)
  assert.equal(s.writes.length,1);assert.equal(s.readSlot(legacy),observed)
 }
})
