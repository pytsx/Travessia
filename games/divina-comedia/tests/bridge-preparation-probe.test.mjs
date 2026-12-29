import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {recorder} from '../../../engine/src/diagnostics.js'
import {bridgePreparationProbe,bridgePreparationPhases,observeBridgePreparation} from '../src/bridge-preparation-probe.js'
import {proceduralTerrainMaterial} from '@travessia/engine/procedural-terrain'
import {surfacePool,surfaceBytes} from '@travessia/engine/pbr-surfaces'
import {regionalTerrainProfile} from '../src/terrain-regional-profiles.js'

const sum=parts=>Object.values(parts).reduce((a,b)=>a+b,0)
function harness(){let now=0;const f9=recorder(()=>now,64,{detailed:true,environment:{}});return {f9,clock:()=>now,wait:ms=>{now+=ms},begin:()=>f9.begin(now,true,now),end:()=>f9.end(),probe:()=>bridgePreparationProbe({clock:()=>now,active:()=>f9.active,event:(k,v)=>f9.event(k,v),link:'aqueronte-vendaval',chapter:2,quality:2})}}
test('actual F9 recorder: exclusive child sum, multiple slices, longest interval, coarse stage unchanged, no suspension counted',()=>{
 const h=harness(),probe=h.probe();h.begin()
 const it=(function*(){h.wait(2);probe.mark('sky');h.wait(160);probe.mark('pbr-soil');h.wait(3);yield 'first';h.wait(7);probe.mark('terrain-grid');yield 'second';h.wait(1);probe.mark('level-final');return 'animate'})()
 assert.deepEqual(probe.step(()=>it.next()),{done:false,value:'first'});h.f9.mark('ponte: montar destino')
 h.wait(10);h.f9.mark('other-queue')
 assert.deepEqual(probe.step(()=>it.next()),{done:false,value:'second'});h.f9.mark('ponte: montar destino')
 h.end();h.wait(500);h.begin()
 const row=h.f9.report().last,e=row.events
 assert.equal(row.systemsMs['ponte: montar destino'],172);assert.equal(row.systemsMs['other-queue'],10)
 assert.deepEqual(e.ponteMontagemFilhosMs,{sky:2,'pbr-soil':160,unattributed:3,'terrain-grid':7})
 assert.equal(sum(e.ponteMontagemFilhosMs),e.ponteMontagemTotalMs);assert.equal(e.ponteMontagemTotalMs,172)
 assert.equal(e.ponteMontagemSlices,2);assert.equal(e.ponteMontagemMaiorFatiaMs,165);assert.equal(e.ponteMontagemMaiorFilho,'pbr-soil');assert.equal(e.ponteMontagemMaiorFilhoMs,160)
 assert.equal(e.ponteMontagemContexto,'aqueronte-vendaval/2/q2')
 assert.deepEqual(probe.step(()=>it.next()),{done:true,value:'animate'});h.f9.mark('ponte: montar destino');h.end();h.wait(20);h.begin()
 const next=h.f9.report().last.events;assert.deepEqual(next.ponteMontagemFilhosMs,{'level-final':1,unattributed:0});assert.equal(next.ponteMontagemTotalMs,1);assert.equal(next.ponteMontagemSlices,1)
 f9Cleanup(h)
})
function f9Cleanup(h){h.f9.dispose()}
test('inactive loading/monitor-disabled path does not observe, allocate frame receipt, or read clock; actual iterator protocol preserved',()=>{
 let reads=0,events=0,cancelled=0
 const probe=bridgePreparationProbe({clock:()=>{reads++;return 0},active:()=>null,event:()=>events++,link:'none',chapter:0,quality:0})
 function* child(){try{const sent=yield 1;yield sent;return 'animate'}finally{cancelled++}}
 const direct=child();assert.equal(observeBridgePreparation(direct,null,'terrain-grid'),direct)
 const wrapped=observeBridgePreparation(child(),probe,'terrain-grid');assert.equal(wrapped[Symbol.iterator](),wrapped)
 assert.deepEqual(probe.step(()=>wrapped.next()),{done:false,value:1});assert.deepEqual(probe.step(()=>wrapped.next('value')),{done:false,value:'value'})
 assert.deepEqual(wrapped.return('stopped'),{done:true,value:'stopped'});assert.equal(cancelled,1);assert.equal(reads,0);assert.equal(events,0)
 const bad=observeBridgePreparation(child(),probe,'terrain-grid'),error=new Error('original error');bad.next();assert.throws(()=>bad.throw(error),e=>e===error);assert.equal(cancelled,2)
})
test('a throwing production child retains the original failure and exact partial receipt; next slice independent',()=>{
 const h=harness(),probe=h.probe(),error=new Error('native failure');h.begin()
 assert.throws(()=>probe.step(()=>{h.wait(23);probe.mark('flora');h.wait(4);throw error}),e=>e===error)
 assert.equal(probe.step(()=>{h.wait(2);probe.mark('water');return 42}),42);h.end();h.wait(33);h.begin()
 const e=h.f9.report().last.events;assert.equal(e.ponteMontagemTotalMs,29);assert.deepEqual(e.ponteMontagemFilhosMs,{flora:23,unattributed:4,water:2});assert.equal(e.ponteMontagemSlices,2);f9Cleanup(h)
})
test('the actual terrain factory exposes three layer boundaries without changing packed/unpacked maps, shader key or lease lifecycle',()=>{
 const profile=regionalTerrainProfile(2,234892),quality=0,marks=[]
 // Same production ownership mode for both sides: #398 intentionally packs
 // normal/roughness under its owned pool. An external pool is a different mode.
 const plain=proceduralTerrainMaterial({...profile,quality}),actual=proceduralTerrainMaterial({...profile,quality,preparationMark:name=>marks.push(name)})
 const bytes=m=>m.maps.map(t=>createHash('sha256').update(t.image.data).digest('hex'))
 try{assert.deepEqual(marks,['terrain-material','pbr-soil','pbr-trail','pbr-rock']);assert.deepEqual(bytes(actual),bytes(plain));assert.equal(actual.bytes,plain.bytes);assert.equal(actual.material.customProgramCacheKey(),plain.material.customProgramCacheKey());assert.match(actual.material.customProgramCacheKey(),/packed-linear/)}finally{plain.release();actual.release()}
 const pool=surfacePool({budgetBytes:surfaceBytes(quality)*3}),unpacked=proceduralTerrainMaterial({...profile,quality,pool}),unpackedMarks=[]
 const observed=proceduralTerrainMaterial({...profile,quality,pool,preparationMark:name=>unpackedMarks.push(name)})
 try{assert.deepEqual(unpackedMarks,marks);assert.deepEqual(bytes(observed),bytes(unpacked));assert.equal(observed.material.customProgramCacheKey(),unpacked.material.customProgramCacheKey());assert.equal(pool.stats.materials,3)}finally{unpacked.release();observed.release()}
 assert.equal(pool.stats.materials,0);pool.dispose();assert.equal(bridgePreparationPhases.length,24);assert.equal(new Set(bridgePreparationPhases).size,24)
})
