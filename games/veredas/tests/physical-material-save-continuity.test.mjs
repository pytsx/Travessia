import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {openWorld,generate} from '../src/world.js'
import {selectWorldSlot,createWorldSlotWriter} from '../src/world-slot.js'
import {materialEditWork,prototypePhysicalMaterials} from '@travessia/engine/physical-materials'

const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
const start=source.indexOf('  function save(){'),end=source.indexOf('  ui=controls(',start)
assert.ok(start>=0&&end>start)
const bindSave=new Function('writer','world','ui',source.slice(start,end)+'return save')
const seed=4172,anchors=[[0,3],[1.5,4.5],[8.25,3]],targets=[[-.75,3],[6,3],[6,4.5]]
const identity=({ticket,...item})=>item
const height=(w,p)=>w.surface(...p).y
const work=(item,mode)=>materialEditWork(prototypePhysicalMaterials[item.material],mode,item.volumeM3)

for(const genesis of [false,true])test('native Veredas '+(genesis?'Gênese':'regional')+' physical material custody, work, quota rollback and exact durable inverse across three materials',async()=>{
 let w,deny=false,save;const map=new Map(),warnings=[]
 const readSlot=k=>map.get(k)??null,writeSlot=(k,v)=>{if(deny)throw Error('quota before mutation');map.set(k,v)}
 const select=()=>selectWorldSlot({seed,genesis,readSlot})
 const initial=select(),slot=initial.slot,raw=()=>readSlot(slot)
 const bind=()=>bindSave(createWorldSlotWriter({...select(),readSlot,writeSlot}),w,{message:m=>warnings.push(m)})
 const reopen=async()=>{
  w?.dispose();w=null
  w=await openWorld(JSON.parse(raw()));await w.settle();save=bind()
  assert.equal(JSON.stringify(w.snapshot()),raw())
 }
 try{
  w=await openWorld(generate(seed,{genesis,climatologyKey:'regional-v1'}));await w.settle()
  for(let i=0;i<60;i++)assert(w.step(0,0))
  save=bind();save()
  const lots=[],originalHeights=anchors.map(p=>height(w,p)),originalDest=targets.map(p=>height(w,p))
  const originalNative=w.pages.snapshot()
  for(const p of anchors){
   const top=w.top(...p),required=work(top,'dig'),request={mode:'dig',center:top.center,revision:w.pages.revision,workBudget:required}
   const before=raw(),terrain=height(w,p)
   assert.throws(()=>w.atomic(()=>w.edit({...request,workBudget:required-1}),save),/Trabalho insuficiente/)
   assert.equal(raw(),before);assert.equal(JSON.stringify(w.snapshot()),before);assert.equal(height(w,p),terrain)
   const lot=w.atomic(()=>w.edit(request),save);lots.push(lot)
   const {center,...expected}=top
   assert.deepEqual(identity(lot),expected)
  }
  assert.deepEqual(lots.map(x=>x.material),['dry-loam','fractured-scree','river-sand'])
  assert.deepEqual(lots.map(x=>x.massKg),[653.90625,928.125,675])
  assert.ok(lots.every(x=>x.volumeM3===.421875))
  const mass=lots.reduce((a,b)=>a+b.massKg,0),volume=lots.reduce((a,b)=>a+b.volumeM3,0)
  assert.equal(mass,2257.03125);assert.equal(volume,1.265625)
  const cutHeights=anchors.map(p=>height(w,p));assert.ok(cutHeights.every((y,i)=>y<originalHeights[i]-.1))
  // Native residency is managed by the real host. Save with edited pages
  // absent, then reopen the same durable slot (no texture/collider fallback).
  await w.settle({x:24,z:24});assert(!w.active.has('0,0'));assert.equal(w.surface(0,3),null);save()
  await reopen();assert.deepEqual(w.pages.carried(),lots);assert.deepEqual(anchors.map(p=>height(w,p)),cutHeights)
  const destination=[],destBefore=targets.map(p=>height(w,p))
  for(const [i,p] of targets.entries()){
   const top=w.top(...p),lot=lots[i],center=[top.center[0],top.center[1]+1,top.center[2]]
   const request={mode:'fill',center,revision:w.pages.revision,ticket:lot.ticket,workBudget:work(lot,'fill')}
   if(i===0){
    const before=raw(),priorHeight=height(w,p);deny=true
    assert.throws(()=>w.atomic(()=>w.edit(request),save),/Gravação falhou/)
    deny=false;assert.equal(raw(),before);assert.equal(JSON.stringify(w.snapshot()),before)
    assert.equal(height(w,p),priorHeight);assert.deepEqual(w.pages.carried(),lots)
    assert.equal(warnings.length,1);assert.match(warnings[0],/Gravação falhou/)
   }
   w.atomic(()=>w.edit(request),save)
   assert.deepEqual(w.pages.read(center),identity(lot));destination.push(center)
  }
  const destAfter=targets.map(p=>height(w,p))
  assert.ok(destAfter.every((y,i)=>y>destBefore[i]+.1))
  assert.equal(w.pages.carried().length,0)
  await reopen();assert.deepEqual(targets.map(p=>height(w,p)),destAfter)
  for(const [i,center] of destination.entries()){
   const item=w.pages.read(center)
   const lot=w.atomic(()=>w.edit({mode:'dig',center,revision:w.pages.revision,workBudget:work(item,'dig')}),save)
   assert.deepEqual(identity(lot),identity(lots[i]))
   w.atomic(()=>w.edit({mode:'fill',center:item.origin,revision:w.pages.revision,ticket:lot.ticket,workBudget:work(lot,'fill')}),save)
  }
  assert.deepEqual(w.pages.snapshot(),{...originalNative,revision:12})
  assert.deepEqual(w.pages.carried(),[]);await reopen()
  assert.deepEqual(anchors.map(p=>height(w,p)),originalHeights)
  assert.deepEqual(targets.map(p=>height(w,p)),originalDest)
  assert.deepEqual(w.pages.snapshot(),{...originalNative,revision:12})
  console.log('Physical material durable inverse',JSON.stringify({slot,mass,volume,tickets:lots.map(x=>[x.material,x.massKg]),
   originals:originalHeights,returned:anchors.map(p=>height(w,p)),destBefore,destAfter,revision:w.pages.revision,bytes:raw().length}))
 }finally{w?.dispose()}
})
