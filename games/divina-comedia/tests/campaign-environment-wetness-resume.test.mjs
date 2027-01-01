import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh,key,save,remember} from '../src/memoria.js'
import {prepareCampaignLink,adoptCampaignLink} from '../src/campaign-bridge-state.js'
import {completedCampaignFixture} from './campaign-link-fixtures.mjs'
import {persistPreparedMaterialRegion} from '../src/campaign-material-state.js'

const dt=1/60
const fixture=(name='Temporal optical wetness')=>({...fresh(name),seeds:{0:1024,1:1025}})
const dispose=(...games)=>{for(const g of games){g?.disposeMotion();g?.disposeForestVisit()}}
async function play(g){g.mode='play';await g.prepareMotion()}
function tick(g,n){
 let expected=g.environment.wet
 for(let i=0;i<n;i++){
  g.tick(dt,{})
  const rain=g.climate.state.rain
  expected+=(rain-expected)*-Math.expm1(-dt*(rain>expected?.75:.15))
  assert.equal(g.environment.wet,expected,'the existing uninterrupted receiver equation stays exact')
 }
}
async function wetThenDry(g){
 g.climate.set('storm');await play(g);tick(g,360)
 g.climate.set('clear');tick(g,180)
 assert.equal(g.climate.state.rain,0);assert.ok(g.environment.wet>.5)
}

test('real normal campaign retains scalar wetness after storm and resumes its native drying without changing physical history',async()=>{
 const g=new Game(fixture());let reopened
 try{
  await wetThenDry(g)
  const point={x:g.p.x,z:g.p.z},before=g.environment.wet,physical=g.materialState.checkpoint()
  g.save()
  const saved=structuredClone(g.data),record=saved.levels[0].props.materialWet
  assert.deepEqual(record,{version:1,chapter:0,seed:1024,formation:null,weatherSeed:1024,tick:540,wet:before})
  assert.deepEqual(saved.levels[0].props.objects,g.environment.snapshot().objects)
  reopened=new Game(saved);assert.notEqual(reopened.environment,g.environment)
  assert.equal(reopened.environment.wet,before)
  assert.deepEqual(reopened.materialState.checkpoint(),physical)
  assert.equal(reopened.environment.moistureAt(point),g.environment.moistureAt(point))
  assert.equal(reopened.climate.state.rain,g.climate.state.rain)
  assert.deepEqual(saved.levels[0].props.materialWet,record)
  await play(reopened)
  for(let i=0;i<120;i++){
   tick(g,1);tick(reopened,1)
   assert.equal(reopened.environment.wet,g.environment.wet)
   assert.equal(reopened.environment.moistureAt(point),g.environment.moistureAt(point))
  }
  assert.ok(g.environment.wet<before)
 }finally{dispose(g,reopened)}
})

test('prepared destination stores its independent actual weather receiver; source and destination reopen without cross-owner transfer',async()=>{
 const g=new Game({...completedCampaignFixture(0),seeds:{0:1024,1:1025}});let next,reopened,preparedAgain,arrived
 try{
  g.climate.set('storm');await play(g);tick(g,360);g.save()
  const plan=prepareCampaignLink(g);next=plan.next
  assert.notEqual(next.environment,g.environment)
  assert.equal(next.environment.wet,0)
  g.climate.set('clear');next.climate.set('storm');await play(next)
  // Different real weather receivers at the same shared field clock.
  for(let i=0;i<180;i++){tick(g,1);tick(next,1)}
  assert.notEqual(g.environment.wet,next.environment.wet)
  assert.equal(Math.round(g.climate.fieldTime*60),Math.round(next.climate.fieldTime*60))
  g.data.levels[1]??={taken:[],dead:[],heard:false}
  g.data.levels[1].customMetadata='preserve'
  persistPreparedMaterialRegion(g,next);g.save()
  const saved=structuredClone(g.data),source=saved.levels[0].props.materialWet,destination=saved.levels[1].props.materialWet
  assert.equal(source.wet,g.environment.wet);assert.equal(source.chapter,0);assert.equal(source.seed,1024)
  assert.equal(destination.wet,next.environment.wet);assert.equal(destination.chapter,1);assert.equal(destination.seed,1025)
  assert.equal(source.tick,destination.tick)
  assert.equal(saved.levels[1].customMetadata,'preserve')
  reopened=new Game(structuredClone(saved));preparedAgain=prepareCampaignLink(reopened).next
  assert.equal(reopened.environment.wet,source.wet)
  assert.equal(preparedAgain.environment.wet,destination.wet)
  assert.notEqual(preparedAgain.environment,reopened.environment)
  // Reentry directly into the saved destination admits only its own owner.
  arrived=new Game({...structuredClone(saved),chapter:1})
  assert.equal(arrived.environment.wet,destination.wet)
  assert.deepEqual(arrived.environment.snapshot().objects,saved.levels[1].props.objects)
  // Actual native adoption joins the prepared receiver, not a copied
  // scalar. This mirrors the existing bridge's arrival owner handoff.
  const receiver=next.environment,arrivalClimate=next.climate
  adoptCampaignLink(g,next,plan.link)
  g.materialRegion=next.materialRegion;g.materialState.activate([g.materialRegion]);g.materialState.visit()
  g.climate=arrivalClimate;g.field=plan.layout.destination;g.obstacles=next.obstacles
  assert.equal(g.environment,receiver)
  assert.equal(g.environment.wet,destination.wet)
  g.save()
  assert.deepEqual(g.data.levels[1].props.materialWet,destination)
  assert.deepEqual(g.data.levels[0].props.materialWet,source)
  dispose(arrived);arrived=new Game(structuredClone(g.data))
  assert.equal(arrived.environment.wet,destination.wet)
 }finally{dispose(g,next,reopened,preparedAgain,arrived)}
})

test('legacy/malformed or foreign optional wetness restores dry without mutating saved props; zero and free mode remain valid',async()=>{
 const g=new Game(fixture('Wetness admission'));let legacy
 try{
  await wetThenDry(g);g.save()
  const saved=structuredClone(g.data),record=saved.levels[0].props.materialWet
  const checks=[undefined,null,[],{...record,version:2},{...record,chapter:1},{...record,seed:1025},
   {...record,weatherSeed:99},{...record,formation:'other'},{...record,tick:record.tick+1},
   {...record,tick:-1},{...record,tick:.5},{...record,wet:NaN},{...record,wet:Infinity},
   {...record,wet:-.1},{...record,wet:1.1},{...record,wet:'0.5'},{...record,extra:0}]
  for(const value of checks){
   const copy=structuredClone(saved),p=copy.levels[0].props
   if(value===undefined)delete p.materialWet
   else p.materialWet=value
   const prior=structuredClone(p)
   const next=new Game(copy)
   try{
    assert.equal(next.environment.wet,0)
    assert.deepEqual(copy.levels[0].props,prior)
    assert.deepEqual(next.environment.snapshot().objects,prior.objects)
   }finally{dispose(next)}
  }
  const zero=structuredClone(saved);zero.levels[0].props.materialWet.wet=0
  legacy=new Game(zero);assert.equal(legacy.environment.wet,0);dispose(legacy);legacy=null
  // Non-spatial legacy/free saves retain the old prop format and ignore the
  // normal campaign's optional scalar, even if an owner record was copied.
  const free={...structuredClone(saved),free:true}
  legacy=new Game(free);assert.equal(legacy.environment.wet,0)
  legacy.storeProps();assert.deepEqual(legacy.level.props,legacy.environment.snapshot())
 }finally{dispose(g,legacy)}
})

test('real Gênese formation identity rejects a previous age even when chapter and seed still match',async()=>{
 const data={...fixture('Formation wetness'),genesis:1,genesisAge:630,genesisWindSeed:1024}
 const g=new Game(data);let reopened,foreign
 try{
  await wetThenDry(g);g.save()
  const saved=structuredClone(g.data),record=saved.levels[0].props.materialWet
  assert.equal(record.formation,g.formation)
  assert.equal(typeof record.formation,'string')
  reopened=new Game(structuredClone(saved));assert.equal(reopened.environment.wet,g.environment.wet)
  foreign=new Game({...structuredClone(saved),genesisAge:631})
  assert.notEqual(foreign.formation,record.formation)
  assert.equal(foreign.seed,g.seed)
  assert.equal(foreign.environment.wet,0)
  assert.deepEqual(foreign.level.props.materialWet,record)
 }finally{dispose(g,reopened,foreign)}
})

test('failed durable campaign save retains preceding wetness bytes, then exact retry publishes the new observation',async()=>{
 const prior=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),entries=new Map()
 let failKey=null
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem:k=>entries.get(k)??null,setItem(k,v){if(k===failKey){failKey=null;throw Error('injected write failure')}entries.set(k,String(v))},
  removeItem:k=>entries.delete(k)
 }})
 const g=new Game(fixture('Wetness durable'));let reopened
 try{
  await wetThenDry(g);g.save();assert(save(g.data))
  const slot=key(g.data.name,false),first=remember(slot),previous=entries.get(slot)
  assert.equal(first.levels[0].props.materialWet.wet,g.environment.wet)
  // Change profile order so the next save uses the actual legacy journal.
  assert(save(fresh('Other profile')))
  const names=entries.get('comedia.names')
  tick(g,120);g.save()
  assert.ok(g.environment.wet<first.levels[0].props.materialWet.wet)
  failKey='comedia.names'
  assert.equal(save(g.data),false)
  assert.equal(entries.get(slot),previous)
  assert.equal(entries.get('comedia.names'),names)
  assert.deepEqual(remember(slot),first)
  assert(save(g.data))
  const final=remember(slot)
  assert.equal(final.levels[0].props.materialWet.wet,g.environment.wet)
  reopened=new Game(final);assert.equal(reopened.environment.wet,g.environment.wet)
 }finally{
  dispose(g,reopened)
  if(prior)Object.defineProperty(globalThis,'localStorage',prior)
  else delete globalThis.localStorage
 }
})
