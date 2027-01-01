import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh,key,save,remember} from '../src/memoria.js'
import {prepareCampaignLink,adoptCampaignLink} from '../src/campaign-bridge-state.js'
import {completedCampaignFixture} from './campaign-link-fixtures.mjs'
import {persistPreparedMaterialRegion} from '../src/campaign-material-state.js'
import {formationId} from '../src/campaign-genesis.js'

const seed=234890,dt=1/60
const base={...fresh('Physical formation authority'),origin:'fire',genesis:1,genesisAge:100,genesisWindSeed:seed,seeds:{0:seed,1:seed+1}}
const dispose=g=>{g?.disposeMotion();g?.disposeForestVisit()}
async function play(g){g.mode='play';await g.prepareMotion();g.climate.set('clear')}
function run(g,n){for(let i=0;i<n;i++)g.tick(dt,{})}
const v1=record=>{const {owner,...rest}=record;return {...rest,version:1}}
const rejected=(g,record)=>{assert.equal(g.materialState,null);assert.equal(g.materialRegion,null);g.save();assert.deepEqual(g.data.regionalMaterialState,record)}

test('new physical Gênese checkpoint rejects changed age/wind or known chapter formation without rewriting retained history; legacy remains exact',async()=>{
 const g=new Game(structuredClone(base));let same,foreign,clean,legacyGame,legacyForeign,ordinary
 try{
  await play(g);run(g,60);g.save()
  const saved=structuredClone(g.data),record=saved.regionalMaterialState
  assert.equal(record.version,2);assert.equal(record.moisture.cells.length,144)
  assert.deepEqual(record.owner,{age:100,windSeed:seed,formations:[[0,g.formation],[1,formationId(1,seed+1,100,seed)]]})
  same=new Game(structuredClone(saved));assert.deepEqual(same.materialState.checkpoint(),record)
  foreign=new Game({...structuredClone(saved),genesisAge:630})
  const cleanData={...structuredClone(saved),genesisAge:630};delete cleanData.regionalMaterialState
  clean=new Game(cleanData);assert.notEqual(clean.formation,g.formation)
  const changed=record.moisture.cells.filter(([ix,iz])=>{
   const x=(ix+.5)*10,z=(iz+.5)*10
   return Math.abs(x)<=50&&Math.abs(z)<=50&&g.field.genesis.sampleAt(x,z).moisture!==clean.field.genesis.sampleAt(x,z).moisture
  })
  assert.equal(changed.length,91,'real native formation has changed substrate moisture')
  rejected(foreign,record)
  assert(clean.materialState)
  for(const replacement of [{genesisWindSeed:seed+1},{seeds:{...saved.seeds,1:seed+50}},{genesis:0}]){
   const copy=new Game({...structuredClone(saved),...replacement})
   try{rejected(copy,record)}finally{dispose(copy)}
  }
  // Preserve the exact old physical schema and semantics for real legacy
  // saves, even when the old formation identity cannot be proved.
  const legacy=v1(record)
  legacyGame=new Game({...structuredClone(saved),regionalMaterialState:legacy})
  assert.deepEqual(legacyGame.materialState.checkpoint(),legacy);legacyGame.save()
  assert.deepEqual(legacyGame.data.regionalMaterialState,legacy)
  legacyForeign=new Game({...structuredClone(saved),genesisAge:630,regionalMaterialState:legacy})
  assert.deepEqual(legacyForeign.materialState.checkpoint(),legacy)
  ordinary=new Game({...structuredClone(base),genesis:0})
  await play(ordinary);run(ordinary,15);ordinary.save()
  assert.deepEqual(Object.keys(ordinary.data.regionalMaterialState),['version','seed','moisture','thermal'])
  assert.equal(ordinary.data.regionalMaterialState.version,1)
  console.log('Native physical material formation ownership',JSON.stringify({before:g.formation,after:foreign.formation,changedCells:changed.length,recordVersion:record.version}))
 }finally{[g,same,foreign,clean,legacyGame,legacyForeign,ordinary].forEach(dispose)}
})

test('actual prepared and adopted next chapter appends a known formation while retaining material clocks and reopens both physical histories',async()=>{
 const initial={...completedCampaignFixture(0),genesis:1,genesisAge:100,genesisWindSeed:seed,seeds:{0:seed}}
 const original=new Game(initial);let g,next,restored
 try{
  await play(original);run(original,60);original.save()
  const first=structuredClone(original.data.regionalMaterialState)
  assert.deepEqual(first.owner.formations,[[0,original.formation]])
  // A new destination's seed is legitimately appended, not a replacement.
  const data={...structuredClone(original.data),seeds:{0:seed,1:seed+1}}
  g=new Game(data);const current=g.materialState.checkpoint()
  assert.deepEqual(current.moisture,first.moisture);assert.deepEqual(current.thermal,first.thermal)
  assert.deepEqual(current.owner.formations,[[0,original.formation],[1,formationId(1,seed+1,100,seed)]])
  const plan=prepareCampaignLink(g);next=plan.next
  assert(next.materialRegion);assert.equal(next.formation,current.owner.formations[1][1])
  // The two real region clocks supply the existing shared physical store.
  g.mode='play';next.climate.update(0,0,0,g.climate.fieldTime)
  g.materialState.activate([g.materialRegion,next.materialRegion])
  for(let i=0;i<15;i++){
   g.time+=dt;g.climate.update(g.time-g.arrival,g.p.x,g.p.z,g.weatherEpoch+g.time)
   next.climate.update(0,0,0,g.climate.fieldTime);g.materialState.step()
  }
  persistPreparedMaterialRegion(g,next)
  g.save()
  const bridge=structuredClone(g.data.regionalMaterialState)
  assert.equal(bridge.moisture.tick,75);assert.equal(bridge.thermal.tick,75)
  assert.ok(bridge.moisture.cells.length>first.moisture.cells.length)
  assert.deepEqual(bridge.owner,current.owner)
  // Native adoption mirrors the existing campaign bridge's receiver handoff.
  adoptCampaignLink(g,next,plan.link)
  g.materialRegion=next.materialRegion;g.materialState.activate([g.materialRegion]);g.materialState.visit()
  g.climate=next.climate;g.field=plan.layout.destination;g.obstacles=next.obstacles
  g.save()
  const saved=structuredClone(g.data);assert.equal(saved.chapter,1)
  restored=new Game(saved)
  assert.deepEqual(restored.materialState.checkpoint(),g.materialState.checkpoint())
  assert.equal(restored.formation,bridge.owner.formations[1][1])
  const before=structuredClone(g.materialState.checkpoint())
  g.data.seeds[0]=seed+99
  assert.throws(()=>g.materialState.checkpoint(),/Material formation owner changed/)
  g.data.seeds[0]=seed
  assert.deepEqual(g.materialState.checkpoint(),before)
  // A malformed v2 must not be able to omit a retained thermal owner.
  const missing=structuredClone(saved);missing.regionalMaterialState.owner.formations.shift()
  const invalid=new Game(missing)
  try{rejected(invalid,missing.regionalMaterialState)}finally{dispose(invalid)}
  console.log('Native physical material chapter append',JSON.stringify({owners:bridge.owner.formations,cells:bridge.moisture.cells.length,tick:bridge.moisture.tick}))
 }finally{[original,g,next,restored].forEach(dispose)}
})

test('malformed v2 owner fails closed and preserves bytes; durable save failure restores preceding physical checkpoint before exact retry',async()=>{
 const prior=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),entries=new Map()
 let failKey=null
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:k=>entries.get(k)??null,setItem(k,v){if(k===failKey){failKey=null;throw Error('injected write failure')}entries.set(k,String(v))},
  removeItem:k=>entries.delete(k)
 }})
 const g=new Game({...structuredClone(base),name:'Physical formation journal'});let reopened
 try{
  await play(g);run(g,60);g.save();assert(save(g.data))
  const slot=key(g.data.name,false),first=remember(slot),raw=entries.get(slot),record=first.regionalMaterialState
  const changes=[
   s=>delete s.owner,s=>s.owner.age=101,s=>s.owner.windSeed=Infinity,s=>s.owner.extra=true,
   s=>s.owner.formations=[],s=>s.owner.formations.push(s.owner.formations[0]),
   s=>s.owner.formations.reverse(),s=>s.owner.formations[0][1]='foreign formation',
   s=>s.owner.formations.push([7,'foreign unknown chapter']),s=>s.owner.formations.shift(),
   s=>s.seed++,s=>delete s.thermal
  ]
  for(const mutate of changes){
   const bad=structuredClone(first);mutate(bad.regionalMaterialState)
   const expected=structuredClone(bad.regionalMaterialState),copy=new Game(bad)
   try{rejected(copy,expected)}finally{dispose(copy)}
  }
  assert(save(fresh('Other physical profile')))
  const names=entries.get('comedia.names')
  run(g,60);g.save();const candidate=structuredClone(g.data.regionalMaterialState)
  assert.notDeepEqual(candidate.moisture,record.moisture);assert.deepEqual(candidate.owner,record.owner)
  failKey='comedia.names';assert.equal(save(g.data),false)
  assert.equal(entries.get(slot),raw);assert.equal(entries.get('comedia.names'),names)
  assert.deepEqual(remember(slot),first)
  assert(save(g.data))
  assert.deepEqual(remember(slot).regionalMaterialState,candidate)
  reopened=new Game(remember(slot));assert.deepEqual(reopened.materialState.checkpoint(),candidate)
 }finally{dispose(g);dispose(reopened);if(prior)Object.defineProperty(globalThis,'localStorage',prior);else delete globalThis.localStorage}
})
