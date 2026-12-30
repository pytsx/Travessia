import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {gifts,castGift,releaseRankGift} from '../src/dons.js'
const dt=1/60
async function campaign(chapter,fn){
 const events=[]
 const g=new Game({...fresh('Peregrino'),chapter,origin:'fire',seeds:{[chapter]:234890}},(type,data)=>events.push({type,data}))
 try{await g.prepareMotion();g.mode='play';assert.equal(g.alive.length,0);await fn(g,events)}finally{g.disposeMotion();g.disposeForestVisit()}
}
const step=(g,n,input={})=>{for(let i=0;i<n;i++)g.tick(dt,input)}
const casts=events=>events.filter(e=>e.type==='cast')
const near=(a,b,delta=.2)=>assert(Math.abs(a-b)<=delta,JSON.stringify({a,b,delta}))
async function accepted(g,events,id,heavy){
 assert.equal(g.equip(id),true)
 const spec=g.book.current(id),cost=heavy?Math.ceil(spec.cost*1.6):spec.cost,
  progress=structuredClone(g.book.progress(id)),before=g.p.mana,health=g.p.hp,objective=g.trial.point,oldTaken=objective?.taken
 assert.equal(g.p.hp,g.p.max);assert.equal(g.alive.length,0)
 if(heavy){step(g,49,{secondary:true});assert.equal(g.data.spells,0);step(g,2,{secondary:true})}
 else g.action('primary')
 assert.equal(g.data.spells,1,id)
 assert.equal(g.p.castAbility,id);assert.equal(g.p.castVariant,heavy?'hold':'tap')
 assert.equal(casts(events).length,1);assert.equal(casts(events)[0].data,id)
 near(before-g.p.mana,cost)
 near(g.book.remaining(id,g.time),spec.cooldown*(heavy?1.6:1),1e-8)
 assert.equal(g.p.hp,health);assert.equal(g.data.kills,0);assert.equal(g.links.length,0)
 assert.equal(objective?.taken,oldTaken);assert.deepEqual(g.book.progress(id),progress)
 assert.equal(g.playerImpacts.filter(x=>x.type==='cast').length,1)
 assert.equal(g.shots.filter(s=>s.from===g.p).length,id==='fire'?1:0)
 if(id==='gust')assert.equal(events.filter(e=>e.type==='nova'&&e.data.kind==='gust').length,1)
 if(['pull','bolt','drain'].includes(id)){
  const source=events.filter(e=>e.type==='sparks'&&e.data.presentation?.kind===id)
  assert.equal(source.length,1);assert.equal(source[0].data.at,g.p);assert.equal(source[0].data.contact,undefined)
 }
 assert(!g.vegetationResponse,'no forest receiver in naturally unlocked summit')
 const cd=g.book.remaining(id,g.time);g.action('primary');assert.equal(g.data.spells,1);assert.equal(g.book.remaining(id,g.time),cd)
 if(heavy){step(g,55,{secondary:true});assert.equal(g.data.spells,1)}
 console.log('CAST',JSON.stringify({chapter:g.i,id,heavy,cost,cooldown:cd,paid:g.data.spells,links:g.links.length,progress:g.book.progress(id)}))
}
test('all 8 naturally unlocked normal campaign abilities accept tap and charge with no enemy, no fabricated target or objective mastery',async()=>{
 for(const id of Object.keys(gifts))for(const heavy of [false,true])await campaign(7,(g,events)=>accepted(g,events,id,heavy))
})
test('Vendaval naturally unlocked in Esferas, paid empty wave without forest receiver',async()=>{
 for(const heavy of [false,true])await campaign(6,(g,events)=>accepted(g,events,'gust',heavy))
})
test('locked ability cannot equip or spend, and no mana/cancel/cooldown do not emit paid effects',async()=>{
 await campaign(0,(g,events)=>{
  assert.equal(g.book.rank('gust'),0);assert.equal(g.equip('gust'),false);assert.equal(g.data.spells,0)
  assert.equal(casts(events).length,0)
 })
 for(const id of Object.keys(gifts))for(const heavy of [false,true])await campaign(7,(g,events)=>{
  assert(g.equip(id));g.p.mana=0
  if(heavy)step(g,53,{secondary:true});else g.action('primary')
  assert.equal(g.data.spells,0);assert.equal(casts(events).length,0);assert.equal(g.book.remaining(id,g.time),0)
  assert.equal(g.links.length,0);assert.equal(g.playerImpacts.filter(x=>x.type==='cast').length,0)
 })
 await campaign(7,(g,events)=>{
  assert(g.equip('gust'));step(g,40,{secondary:true});step(g,1)
  assert.equal(g.data.spells,0);assert.equal(casts(events).length,0)
  assert.equal(g.book.remaining('gust',g.time),0)
 })
})
test('earned combat-only release still refuses absent targets; no paid cost, nova, links or mastery',async()=>{
 await campaign(7,(g,events)=>{
  for(const id of ['pull','bolt','drain','gust']){
   const before=structuredClone(g.book.progress(id))
   assert.equal(releaseRankGift(g,id,1),false);assert.deepEqual(g.book.progress(id),before)
  }
  assert.equal(g.data.spells,0);assert.equal(g.p.mana,100);assert.equal(g.links.length,0);assert.equal(casts(events).length,0)
  assert.equal(events.filter(e=>e.type==='nova').length,0)
 })
})

test('paid release does not reach an occluded actor in either variant',()=>{
 for(const id of ['pull','ice','bolt','drain','gust','heal','ward'])for(const heavy of [false,true]){
  const events=[],g=new Game(fresh('Occlusion',true),(type,data)=>events.push({type,data}))
  try{
   // Explicit isolated obstruction oracle; normal native campaign inputs
   // and non-synthetic flora are covered separately.
   g.field={height:()=>0};g.obstacles=[{x:0,z:-2,r:1}];g.mobs=[];g.friends=[];g.trial=null;g.mode='play'
   Object.assign(g.p,{x:0,z:0,y:0,yaw:0,pitch:-.1})
   const m=g.enemy('guarda',0,-4,7);m.hp=m.max=500;g.mobs.push(m)
   assert.equal(g.canSee(g.p,m),false);assert(g.equip(id))
   const progress=structuredClone(g.book.progress(id)),before=[m.hp,m.stun,m.boundUntil,m.pulling,m.push]
   if(heavy)castGift(g,id,true);else g.action('primary')
   assert.equal(g.data.spells,1);assert.equal(casts(events).length,1);assert.equal(g.links.length,0)
   assert.deepEqual([m.hp,m.stun,m.boundUntil,m.pulling,m.push],before)
   assert.deepEqual(g.book.progress(id),progress)
  }finally{g.disposeMotion();g.disposeForestVisit()}
 }
})


for(const charged of [false,true])test(`changing equipped gift during a ${charged?'spent':'partial'} hold retires the old input`,async()=>{
 await campaign(7,(g,events)=>{
  assert(g.equip('fire'))
  step(g,charged?52:22,{secondary:true})
  const paid=Number(charged)
  assert.equal(g.data.spells,paid)
  assert(g.equip('gust'))
  step(g,100,{secondary:true})
  assert.equal(g.data.spells,paid)
  assert.equal(g.book.remaining('gust',g.time),0)
  assert.equal(g.p.charge,0)
  assert(g.equip('sword'));step(g,10,{secondary:true})
  assert(g.equip('gust'));step(g,100,{secondary:true})
  assert.equal(g.data.spells,paid)
  assert.equal(g.book.remaining('gust',g.time),0)
  assert.equal(casts(events).length,paid)
  assert.equal(events.filter(e=>e.type==='nova'&&e.data.kind==='gust').length,0)
  step(g,1) // actual release, then a distinct press
  step(g,50,{secondary:true})
  assert.equal(g.data.spells,paid)
  const before=g.p.mana
  step(g,1,{secondary:true})
  assert.equal(g.data.spells,paid+1)
  assert.equal(casts(events).filter(e=>e.data==='gust').length,1)
  assert.equal(events.filter(e=>e.type==='nova'&&e.data.kind==='gust').length,1)
  near(before-g.p.mana,Math.ceil(g.book.current('gust').cost*1.6)-6.7*dt,1e-8)
  assert(g.book.remaining('gust',g.time)>0)
 })
})
