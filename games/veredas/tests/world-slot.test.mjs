import test from 'node:test'
import assert from 'node:assert/strict'
import {selectWorldSlot} from '../src/world-slot.js'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
const seed=4172,oldKey=`travessia:veredas:2:${seed}`,newKey=`travessia:veredas:3:${seed}:regional-v1`,v1Key=`travessia:veredas:1:${seed}`
const read=(map)=>key=>map.get(key)??null
const choose=(map=new Map(),opts={})=>selectWorldSlot({seed,readSlot:read(map),...opts})

test('ordinary absent v2 creates regional identity, existing v3 resumes, explicit regional URL reopens same slot',()=>{
 const fresh=choose();assert.deepEqual(fresh,{slot:newKey,raw:null,climatologyKey:'regional-v1',accessible:true,importLegacy:false})
 const regional=JSON.stringify(generate(seed,{climatologyKey:fresh.climatologyKey})),map=new Map([[newKey,regional]])
 assert.equal(choose(map).raw,regional);assert.deepEqual(choose(map,{requestedClimatology:'regional-v1'}),choose(map));assert.equal(map.size,1)
})

test('existing edited v2 stays prior and has precedence over regional slot; both worlds reopen exact',async()=>{
 const g=await farm(generate(seed));let old
 try{await g.settle();const w=g.world;w.edit({center:w.top(3,5.25).center,mode:'dig',revision:0,workBudget:1e6});old=JSON.stringify(w.snapshot())}finally{g.world.dispose()}
 const regional=JSON.stringify(generate(seed,{climatologyKey:'regional-v1'})),map=new Map([[oldKey,old],[newKey,regional]])
 const ordinary=choose(map),explicit=choose(map,{requestedClimatology:'regional-v1'})
 assert.equal(ordinary.slot,oldKey);assert.equal(ordinary.climatologyKey,null);assert.equal(ordinary.raw,old)
 assert.equal(explicit.slot,newKey);assert.equal(explicit.raw,regional)
 const a=await farm(JSON.parse(ordinary.raw)),b=await farm(JSON.parse(explicit.raw))
 try{await a.settle();await b.settle();assert.equal(a.world.data.version,2);assert.equal(a.world.land.climatology,undefined);assert.equal(a.world.pages.carried().length,1);assert.equal(b.world.data.version,3);assert.equal(b.world.land.climatology.recipe.version,1);assert.equal(map.get(oldKey),old);assert.equal(map.get(newKey),regional)}finally{a.world.dispose();b.world.dispose()}
})

test('explicit v1 import always targets legacy v2 only; original authored map suffix stays exact',()=>{
 const legacy=JSON.stringify({version:1,seed}),regional=JSON.stringify(generate(seed,{climatologyKey:'regional-v1'})),map=new Map([[v1Key,legacy],[newKey,regional]])
 assert.equal(choose(map).slot,newKey)
 const migration=choose(map,{importMode:'v1'});assert.equal(migration.slot,oldKey);assert.equal(migration.raw,null);assert.equal(migration.climatologyKey,null);assert.equal(migration.importLegacy,true)
 assert.equal(map.get(v1Key),legacy);assert.equal(map.get(newKey),regional)
 const old=JSON.stringify(generate(seed));map.set(oldKey,old);const already=choose(map,{importMode:'v1'});assert.equal(already.raw,old);assert.equal(already.importLegacy,false)
 const edition={title:'Autoral',terrain:{seed},entities:[{kind:'start',x:1,z:1}]},authored=oldKey+':'+JSON.stringify(edition)
 assert.deepEqual(choose(map,{edition}),{slot:authored,raw:null,climatologyKey:null,accessible:true,importLegacy:false})
 map.set(authored,old);assert.equal(choose(map,{edition}).raw,old)
 assert.equal(choose(map,{edition,importMode:'v1'}).importLegacy,false)
 assert.equal(choose(new Map(),{edition,importMode:'v1'}).importLegacy,true)
 assert.throws(()=>choose(map,{edition,requestedClimatology:'regional-v1'}),/indisponível/)
 assert.throws(()=>choose(map,{importMode:'v1',requestedClimatology:'regional-v1'}),/Importação/)
})

test('invalid stored values and unavailable storage fail closed; diagnostic requests remain test-only',()=>{
 for(const raw of ['', '{broken']){const map=new Map([[oldKey,raw],[newKey,'other']]),chosen=choose(map);assert.equal(chosen.raw,raw);assert.equal(chosen.slot,oldKey);assert.throws(()=>JSON.parse(chosen.raw));assert.equal(map.get(newKey),'other')}
 const inaccessible=selectWorldSlot({seed,readSlot:()=>{throw Error('permission')}})
 assert.deepEqual(inaccessible,{slot:newKey,raw:null,climatologyKey:'regional-v1',accessible:false,importLegacy:false})
 const importUnavailable=selectWorldSlot({seed,importMode:'v1',readSlot:()=>{throw Error('permission')}});assert.equal(importUnavailable.slot,oldKey);assert.equal(importUnavailable.importLegacy,false);assert.equal(importUnavailable.accessible,false)
 for(const opts of [{seed:NaN},{seed:-1},{seed:0xffffffff+1},{requestedClimatology:''},{requestedClimatology:'unknown'},{requestedClimatology:'dry-v1'},{importMode:'v2'}])assert.throws(()=>choose(new Map(),opts))
 assert.equal(choose(new Map(),{allowDiagnostics:true,requestedClimatology:'dry-v1'}).slot,`travessia:veredas:3:${seed}:dry-v1`)
})
