import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {livingCover} from '../src/genesis.js'
import {size} from '../src/land.js'
import {createWorldSlotWriter} from '../src/world-slot.js'

const seed=4172
const residents=g=>[...g.world.active].filter(([,p])=>!p.lod).map(([key])=>key).sort()
function coverRows(g){return residents(g).map(key=>[key,structuredClone(g.cover.at(key))])}
function advance(g,to){while(g.world.data.tick<to){g.world.step(0,0);g.update()}}

test('real Gênese cover preserves resident presentation immediately at settle and exact scheduler progression after reopen',async()=>{
 const game=await farm(generate(seed,{genesis:true}));let copy
 try{
  await game.settle();game.update()
  advance(game,3975)
  assert.equal(residents(game).length,9)
  const before=coverRows(game)
  assert(before.every(([,q])=>q.tick===3600))
  assert(before.some(([,q])=>q.growth!==1))
  const saved=JSON.parse(JSON.stringify(game.world.snapshot()))
  copy=await farm(structuredClone(saved))
  assert.deepEqual(copy.world.snapshot().coverPresentation,saved.coverPresentation,'save before settlement retains admitted metadata')
  await copy.settle()
  assert.deepEqual(coverRows(copy),before,'first settled frame must present already-derived native history')
  assert.deepEqual(copy.world.snapshot().coverPresentation,saved.coverPresentation)
  assert(saved.coverPresentation)
  assert.equal(saved.coverPresentation.owners.length,9)
  for(let tick=3976;tick<=4350;tick++){
   advance(game,tick);advance(copy,tick)
   assert.deepEqual(coverRows(copy),coverRows(game),'native ecological presentation at tick '+tick)
   if(tick%30===0)assert.deepEqual(copy.world.snapshot().coverPresentation,game.world.snapshot().coverPresentation)
  }
 }finally{game.world.dispose();copy?.world.dispose()}
})


test('cover restore admits all native owners atomically; a failed historical read retains prior metadata and retry is exact',async()=>{
 const game=await farm(generate(seed,{genesis:true}));let copy
 try{
  await game.settle();game.update();advance(game,3975)
  const saved=JSON.parse(JSON.stringify(game.world.snapshot()))
  copy=await farm(structuredClone(saved))
  await copy.world.settle()
  let reads=0,fail=true
  const recovering=livingCover(copy.world,(x,z,t)=>{
   if(fail&&++reads===3)throw Error('Injected historical soil read failure')
   return copy.groundMoistureAt(x,z,t)
  },size)
  assert.throws(()=>recovering.restore(),/Injected historical soil read failure/)
  assert.deepEqual(recovering.checkpoint(),saved.coverPresentation)
  assert(residents(copy).every(key=>recovering.at(key)===undefined))
  fail=false;assert.equal(recovering.restore(),true)
  const expected=coverRows(game)
  assert.deepEqual(residents(copy).map(key=>[key,recovering.at(key)]),expected)
  assert.deepEqual(recovering.checkpoint(),saved.coverPresentation)
 }finally{game.world.dispose();copy?.world.dispose()}
})

test('v4 coverage metadata has bounded owner identity and clock; old saves and ordinary worlds remain admissible',async()=>{
 const game=await farm(generate(seed,{genesis:true}));let legacy,ordinary,reopened
 try{
  assert(!Object.hasOwn(game.world.snapshot(),'coverPresentation'))
  await game.settle();game.update();advance(game,1650)
  const save=JSON.parse(JSON.stringify(game.world.snapshot())),prior=JSON.stringify(save)
  const mutations=[
   cp=>cp.version=2,cp=>cp.extra=true,cp=>cp.clock.epoch=Math.floor(save.tick/30)+1,
   cp=>cp.clock.configuration.seed++,cp=>cp.clock.pending=['cover/99,99'],
   cp=>cp.owners.push(cp.owners[0]),cp=>cp.owners[0][0]='-01,-1',
   cp=>cp.owners[0][1]=save.tick+600,cp=>cp.owners[0][1]=1,
   cp=>cp.owners=Array.from({length:26},(_,i)=>[i+',0',0]),
   cp=>cp.owners.reverse()
  ]
  for(const mutate of mutations){
   const bad=structuredClone(save);mutate(bad.coverPresentation);const original=JSON.stringify(bad)
   await assert.rejects(farm(bad),/Apresentação da cobertura|Environmental schedule/)
   assert.equal(JSON.stringify(bad),original)
  }
  assert.equal(JSON.stringify(save),prior)
  const old=structuredClone(save);delete old.coverPresentation
  legacy=await farm(old);await legacy.settle()
  assert(!Object.hasOwn(legacy.world.snapshot(),'coverPresentation'))
  assert(residents(legacy).every(key=>legacy.cover.at(key)===undefined))
  legacy.update()
  assert(legacy.world.snapshot().coverPresentation)
  ordinary=await farm(generate(seed));await ordinary.settle();ordinary.update()
  const plain=JSON.parse(JSON.stringify(ordinary.world.snapshot()))
  assert(!Object.hasOwn(plain,'coverPresentation'))
  reopened=await farm(plain);await reopened.settle()
  assert(!Object.hasOwn(reopened.world.snapshot(),'coverPresentation'))
  await assert.rejects(farm({...plain,coverPresentation:save.coverPresentation}),/requer Gênese/)
 }finally{game.world.dispose();legacy?.world.dispose();ordinary?.world.dispose();reopened?.world.dispose()}
})

test('real gathering with rejected durable save restores inventory and cover presentation, then exact retry/reopen',async()=>{
 const game=await farm(generate(seed,{genesis:true}));let copy
 try{
  await game.settle();game.update();advance(game,1650)
  const before=game.world.snapshot(),raw=JSON.stringify(before),slot='cover-native'
  const entries=new Map([[slot,raw]])
  let fail=true
  const writer=createWorldSlotWriter({slot,raw,readSlot:k=>entries.get(k),writeSlot(k,v){
   if(fail)throw Error('Injected write rejection');entries.set(k,v)
  }})
  const gather=()=>game.world.atomic(()=>game.gather('0:0:0'),()=>writer.save(game.world.snapshot()))
  assert.throws(gather,/Gravação falhou/)
  assert.equal(entries.get(slot),raw)
  assert.deepEqual(game.world.snapshot(),before)
  fail=false;gather()
  const durable=JSON.parse(entries.get(slot))
  assert.notDeepEqual(durable.bag,before.bag)
  assert.deepEqual(durable.coverPresentation,before.coverPresentation)
  copy=await farm(durable);await copy.settle()
  assert.deepEqual(coverRows(copy),coverRows(game))
  assert.deepEqual(copy.world.snapshot().coverPresentation,before.coverPresentation)
 }finally{game.world.dispose();copy?.world.dispose()}
})

test('partial native residency change retains matching history and retires absent scheduler owners before snapshot',async()=>{
 const game=await farm(generate(seed,{genesis:true}));let copy
 try{
  await game.settle();game.update();advance(game,3975)
  const saved=JSON.parse(JSON.stringify(game.world.snapshot())),prior=new Map(coverRows(game))
  const observer={x:game.world.player.x+7,z:game.world.player.z}
  await game.world.settle(observer)
  const expectedKeys=residents(game),retained=expectedKeys.filter(k=>prior.has(k)),freshKeys=expectedKeys.filter(k=>!prior.has(k))
  assert(retained.length>0&&freshKeys.length>0)
  game.cover.step()
  copy=await farm(saved);await copy.world.settle(observer)
  assert.equal(copy.cover.restore(),true)
  assert.deepEqual(coverRows(copy),coverRows(game))
  for(const key of retained)assert.deepEqual(copy.cover.at(key),prior.get(key))
  for(const key of freshKeys)assert.equal(copy.cover.at(key).tick,0)
  const presentation=copy.world.snapshot().coverPresentation
  assert.deepEqual(presentation,game.world.snapshot().coverPresentation)
  assert([...presentation.clock.pending,...presentation.clock.failed].every(id=>expectedKeys.includes(id.slice(6))))
 }finally{game.world.dispose();copy?.world.dispose()}
})


test('native cover quarantine survives a same-resident reopen and is retired only when that owner leaves',async()=>{
 const game=await farm(generate(seed,{genesis:true}));let copy,away
 try{
  await game.settle()
  const key='-1,-1',failedID='cover/'+key
  assert(residents(game).includes(key))
  const source=livingCover(game.world,(x,z,t)=>{
   if(x===-.5*size&&z===-.5*size)throw Error('Injected unavailable historical soil owner')
   return game.groundMoistureAt(x,z,t)
  },size)
  source.step()
  while(game.world.data.tick<930){game.world.step(0,0);game.world.update();source.step()}
  const checkpoint=source.checkpoint()
  assert.deepEqual(checkpoint.clock.failed,[failedID])
  assert.equal(source.at(key).tick,0)
  const saved={...game.world.snapshot(),coverPresentation:checkpoint}
  copy=await farm(structuredClone(saved));await copy.settle()
  assert.deepEqual(copy.cover.checkpoint(),checkpoint)
  assert.equal(copy.cover.at(key).tick,0)
  advance(copy,1200)
  assert.deepEqual(copy.cover.checkpoint().clock.failed,[failedID])
  assert.equal(copy.cover.at(key).tick,0)
  away=await farm(structuredClone(saved));await away.world.settle({x:game.world.player.x+15,z:game.world.player.z})
  assert.equal(away.cover.restore(),true)
  assert.equal(away.cover.at(key),undefined)
  assert.deepEqual(away.cover.checkpoint().clock.failed,[])
 }finally{game.world.dispose();copy?.world.dispose();away?.world.dispose()}
})
