import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh,key,save,remember} from '../src/memoria.js'
import {mossCellCenter} from '../src/campaign-moss-evolution.js'
import {prepareCampaignLink} from '../src/campaign-bridge-state.js'
const seed=234890
const base={...fresh('Gênese habitat owner'),origin:'fire',genesis:1,genesisAge:100,genesisWindSeed:seed,seeds:Object.fromEntries(Array.from({length:8},(_,i)=>[i,seed+i]))}
const dispose=g=>{g?.disposeForestVisit();g?.disposeMotion()}
const rows=q=>new Map(q.checkpoint().rows.map(r=>[r[0],r[2]]))
const legacy=record=>{
 const {chapter,formation,weatherSeed,...other}=record
 return {...other,version:1}
}
function baseline(game,model){
 for(const [k,,value,,display] of model.checkpoint().rows){
  const {x,z}=mossCellCenter(k)
  assert.equal(value,.75+.58*game.field.genesis.sampleAt(x,z).moss)
  assert.equal(display,value)
 }
}
function jardim(g){const prepared=prepareCampaignLink(g);dispose(prepared.next);g.prepareForestVisit();return g.mossHabitat}

test('new Gênese Selva owner saves v2 formation; same owner exact, foreign age rejects old habitat values, legacy stays legacy',()=>{
 const old=new Game(structuredClone(base));let freshNew,foreign,reopened,legacyGame,legacyForeign
 try{
  const original=old.prepareForestVisit().mossEvolution
  baseline(old,original)
  old.save();const saved=structuredClone(old.data),record=saved.mossEvolution
  assert.equal(record.version,2)
  assert.deepEqual([record.chapter,record.seed,record.formation,record.weatherSeed],[0,seed,old.formation,seed])
  freshNew=new Game({...structuredClone(base),genesisAge:630})
  // Isolate moss ownership: a foreign physical v2 record correctly disables
  // the material region (and hence its moss consumer). Test that separately.
  const foreignData={...structuredClone(saved),genesisAge:630}
  delete foreignData.regionalMaterialState
  foreign=new Game(structuredClone(foreignData))
  reopened=new Game(structuredClone(saved))
  const normal=freshNew.prepareForestVisit().mossEvolution,imported=foreign.prepareForestVisit().mossEvolution,same=reopened.prepareForestVisit().mossEvolution
  assert.deepEqual(same.checkpoint(),record)
  assert.deepEqual(same.field.factors,original.field.factors)
  assert.notEqual(foreign.formation,old.formation)
  const a=rows(original),b=rows(normal),c=rows(imported)
  const changed=[...b.keys()].filter(k=>a.has(k)&&a.get(k)!==b.get(k))
  assert.equal(changed.length,49,'actual baseline history differs on the shared cells')
  assert.deepEqual(c,b)
  assert.deepEqual(imported.field.factors,normal.field.factors)
  assert.deepEqual(foreign.data.mossEvolution,record,'foreign bytes are not mutated by read')
  baseline(foreign,imported)
  foreign.save();assert.equal(foreign.data.mossEvolution.formation,foreign.formation)
  assert.deepEqual(foreign.data.mossEvolution,normal.checkpoint())
  // Accepted v1 records cannot prove a historical formation. Keep their
  // previous exact serialization and intersection semantics, not a v2 label.
  const oldFormat=legacy(record)
  legacyGame=new Game({...structuredClone(saved),mossEvolution:oldFormat})
  const legacySame=legacyGame.prepareForestVisit().mossEvolution
  assert.deepEqual(legacySame.checkpoint(),oldFormat)
  legacyGame.save();assert.deepEqual(legacyGame.data.mossEvolution,oldFormat)
  legacyForeign=new Game({...structuredClone(foreignData),mossEvolution:oldFormat})
  const legacyImport=legacyForeign.prepareForestVisit().mossEvolution
  assert(changed.every(k=>rows(legacyImport).get(k)===a.get(k)))
  legacyForeign.save();assert.equal(legacyForeign.data.mossEvolution.version,1);assert(!Object.hasOwn(legacyForeign.data.mossEvolution,'formation'))
  console.log('Native moss formation ownership',JSON.stringify({old:old.formation,new:freshNew.formation,changed:changed.length,foreignAdmitted:0,legacyAdmitted:changed.length}))
 }finally{[old,freshNew,foreign,reopened,legacyGame,legacyForeign].forEach(dispose)}
})

test('native Jardim same formation but another global weather owner rejects historical colony gain; exact same owner reopens',async()=>{
 const initial={...structuredClone(base),chapter:5,genesisAge:630},g=new Game(initial)
 let same,clean,foreign
 try{
  const actual=jardim(g);assert(actual)
  g.mode='play';await g.prepareMotion();g.climate.set('storm')
  for(let i=0;i<600;i++)g.tick(1/60,{})
  g.save();const saved=structuredClone(g.data),record=saved.levels[5].mossEvolution
  assert.deepEqual([record.version,record.chapter,record.seed,record.formation,record.weatherSeed],[2,5,seed+5,g.formation,seed])
  same=new Game(structuredClone(saved));const resumed=jardim(same)
  assert.deepEqual(resumed.checkpoint(),record)
  assert.deepEqual(resumed.field.factors,actual.field.factors)
  const changedWeather={...structuredClone(base),chapter:5,genesisAge:630,seeds:{...base.seeds,0:seed+10},weatherFieldTime:record.at/60}
  clean=new Game(structuredClone(changedWeather))
  foreign=new Game({...structuredClone(changedWeather),levels:{5:{taken:[],dead:[],heard:false,mossEvolution:record}}})
  const baselineNew=jardim(clean),rejected=jardim(foreign)
  assert.equal(g.formation,foreign.formation)
  const a=rows(actual),b=rows(baselineNew),c=rows(rejected)
  const changed=[...b.keys()].filter(k=>a.get(k)!==b.get(k))
  assert.equal(changed.length,74)
  assert.deepEqual(c,b)
  assert.deepEqual(rejected.field.factors,baselineNew.field.factors)
  assert.deepEqual(foreign.level.mossEvolution,record)
  baseline(foreign,rejected)
  foreign.save()
  assert.equal(foreign.level.mossEvolution.weatherSeed,seed+10)
  console.log('Native moss weather ownership',JSON.stringify({formation:g.formation,changed:changed.length,foreignAdmitted:0,tick:record.at}))
 }finally{[g,same,clean,foreign].forEach(dispose)}
})

test('malformed v2 identity, rows or scheduler reject before any native factor is restored; ordinary owner remains v1',()=>{
 const original=new Game(structuredClone(base));let normal,reopened
 try{
  const actual=original.prepareForestVisit().mossEvolution,record=actual.checkpoint()
  const mutations=[
   s=>{delete s.formation},s=>{s.formation=7},s=>{s.chapter=5},s=>{s.seed++},s=>{s.weatherSeed=Infinity},
   s=>{s.extra=true},s=>{s.rows[0][3]=-1},s=>{s.rows.push(s.rows[0])},
   s=>{s.schedule=null},s=>{s.schedule.epoch=1},s=>{s.schedule.configuration.seed++},
   s=>{s.schedule.pending=['999'];s.schedule.cycle=1;s.schedule.epoch=0},
  ]
  for(const mutate of mutations){
   const bad=structuredClone(record)
   bad.rows[0][2]=bad.rows[0][4]=.65 // valid foreign gain, distinct from the actual habitat
   mutate(bad)
   const cp=structuredClone(bad),g=new Game({...structuredClone(base),mossEvolution:bad})
   try{
    const result=g.prepareForestVisit().mossEvolution
    assert.deepEqual(result.checkpoint(),record)
    assert.deepEqual(result.field.factors,actual.field.factors)
    assert.deepEqual(g.data.mossEvolution,cp)
   }finally{dispose(g)}
  }
  normal=new Game({...structuredClone(base),genesis:0})
  const ordinary=normal.prepareForestVisit().mossEvolution;normal.save()
  const plain=structuredClone(normal.data.mossEvolution)
  assert.equal(plain.version,1)
  assert.deepEqual(Object.keys(plain),['version','seed','at','rows','schedule'])
  reopened=new Game(structuredClone(normal.data))
  assert.deepEqual(reopened.prepareForestVisit().mossEvolution.checkpoint(),plain)
 }finally{[original,normal,reopened].forEach(dispose)}
})


test('foreign physical and moss formation records fail closed together, preserving the persisted records on save',()=>{
 const original=new Game(structuredClone(base))
 let foreign,reopened
 const prior=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),entries=new Map()
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,String(v)),removeItem:k=>entries.delete(k)
 }})
 try{
  const habitat=original.prepareForestVisit().mossEvolution
  original.save()
  const saved=structuredClone(original.data),physical=saved.regionalMaterialState,moss=saved.mossEvolution
  assert.equal(physical.version,2);assert.equal(moss.version,2)
  assert.deepEqual(moss,habitat.checkpoint())
  const foreignData={...structuredClone(saved),genesisAge:630},slot=key(saved.name,saved.free)
  assert(save(foreignData))
  const raw=entries.get(slot)
  assert(raw)
  const assertRejected=g=>{
   assert.notEqual(g.formation,original.formation)
   assert.equal(g.materialState,null)
   assert.equal(g.materialRegion,null)
   assert.equal(g.prepareForestVisit().mossEvolution,null)
   assert.deepEqual(g.data.regionalMaterialState,physical)
   assert.deepEqual(g.data.mossEvolution,moss)
  }
  // Exercise the native save event as the host does, through its real store.
  foreign=new Game(remember(slot),(event,data)=>{if(event==='save')assert(save(data))})
  assertRejected(foreign)
  assert.equal(entries.get(slot),raw,'read and failed admission must not write')
  foreign.save()
  assertRejected(foreign)
  const durable=remember(slot)
  assert.deepEqual(durable.regionalMaterialState,physical)
  assert.deepEqual(durable.mossEvolution,moss)
  assert.equal(JSON.stringify(durable.regionalMaterialState),JSON.stringify(physical))
  assert.equal(JSON.stringify(durable.mossEvolution),JSON.stringify(moss))
  reopened=new Game(durable);assertRejected(reopened)
 }finally{
  [original,foreign,reopened].forEach(dispose)
  if(prior)Object.defineProperty(globalThis,'localStorage',prior);else delete globalThis.localStorage
 }
})
