import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareCampaignLink} from '../src/campaign-bridge-state.js'
const seed=234890,seeds=Object.fromEntries(Array.from({length:8},(_,i)=>[i,seed+i]))
const make=(chapter=0)=>new Game({...fresh('Moss authority recovery'),chapter,origin:'fire',seeds:{...seeds}})
const dispose=g=>{g?.disposeMotion();g?.disposeForestVisit()}
function pair(){
 const src=make(4),plan=prepareCampaignLink(src),dst=plan.next,m=dst.mossHabitat
 assert(m&&m.stats.resident>10)
 // Same regional ownership installation as campaign bridge activation.
 src.materialState.activate([src.materialRegion,dst.materialRegion])
 return {src,dst,m}
}
function sync(p,t){p.src.climate.update(t,0,0,t);p.dst.climate.update(t,0,0,t);p.src.materialState.step()}
test('actual prepared Jardim owner resumes after a stale neighboring weather clock, matching the existing missing-observation rule and exact save/reopen',()=>{
 const a=pair(),b=pair();let ra,rb
 try{
  for(const p of [a,b])p.src.climate.update(1,0,0,1)
  assert.equal(a.src.climate.fieldTime,1);assert.equal(a.dst.climate.fieldTime,0)
  const before=a.src.materialState.checkpoint()
  // The physical state must still reject this stale authority.
  assert.throws(()=>a.src.materialState.step(),/weather coverage\/clock/)
  assert.deepEqual(a.src.materialState.checkpoint(),before)
  const real=b.dst.materialRegion.weatherAt
  b.dst.materialRegion.weatherAt=()=>undefined
  const expected=b.m.step(60)
  b.dst.materialRegion.weatherAt=real
  const actual=a.m.step(60)
  assert.equal(actual.visited,10);assert.deepEqual(actual,expected)
  assert.equal(a.m.stats.transientWeatherGaps,10)
  assert.equal(a.m.stats.lastWeatherGap.reason,'Invalid regional material state: weather coverage/clock')
  assert.deepEqual(a.m.checkpoint(60),b.m.checkpoint(60))
  assert.deepEqual(a.m.checkpoint(60).schedule.failed,[])
  const affected=new Set(actual.ids.map(Number))
  assert(a.m.checkpoint(60).rows.filter(r=>affected.has(r[0])).every(r=>r[1]===60&&r[2]===1&&r[4]===1))
  sync(a,1);sync(b,1)
  for(let t=2;t<=25;t++){
   sync(a,t);sync(b,t)
   assert.deepEqual(a.m.step(t*60),b.m.step(t*60))
   assert.deepEqual(a.m.checkpoint(t*60),b.m.checkpoint(t*60))
   assert.deepEqual(a.m.field.factors,b.m.field.factors)
  }
  const final=a.m.checkpoint(1500)
  assert(final.rows.filter(r=>affected.has(r[0])).every(r=>r[1]>60))
  assert(final.rows.some(r=>affected.has(r[0])&&r[2]!==1))
  assert.deepEqual(final.schedule.failed,[])
  a.dst.time=b.dst.time=25;a.dst.save();b.dst.save()
  ra=new Game(structuredClone(a.dst.data));rb=new Game(structuredClone(b.dst.data))
  // The real Jardim host initializes its canonical mouth/owner before use.
  for(const g of [ra,rb]){const plan=prepareCampaignLink(g);dispose(plan.next);g.prepareForestVisit()}
  assert.deepEqual(ra.mossHabitat.checkpoint(1500),rb.mossHabitat.checkpoint(1500))
  assert.deepEqual(ra.mossHabitat.checkpoint(1500),final)
  for(let t=1;t<=12;t++){
   for(const g of [ra,rb]){g.time=t;g.climate.update(t,0,0,25+t);g.materialState.step()}
   assert.deepEqual(ra.mossHabitat.step((25+t)*60),rb.mossHabitat.step((25+t)*60))
   assert.deepEqual(ra.mossHabitat.checkpoint((25+t)*60),rb.mossHabitat.checkpoint((25+t)*60))
  }
 }finally{for(const g of [a.src,a.dst,b.src,b.dst,ra,rb])dispose(g)}
})
function forest(){
 const g=make(),m=g.prepareForestVisit().mossEvolution
 g.climate.update(1,0,0,1);g.materialState.step()
 return {g,m}
}
test('only the three declared transient observation RangeErrors behave exactly like a missing weather sample',()=>{
 for(const reason of ['weather coverage/clock','weather backing clock','weather changed during sample']){
  const a=forest(),b=forest()
  try{
   const fa=a.g.materialRegion.weatherAt,fb=b.g.materialRegion.weatherAt
   let xa=0,xb=0
   a.g.materialRegion.weatherAt=p=>{if(++xa===1)throw new RangeError('Invalid regional material state: '+reason);return fa(p)}
   b.g.materialRegion.weatherAt=p=>++xb===1?undefined:fb(p)
   assert.deepEqual(a.m.step(60),b.m.step(60))
   assert.equal(a.m.stats.transientWeatherGaps,1)
   assert.deepEqual(a.m.checkpoint(60),b.m.checkpoint(60))
   assert.deepEqual(a.m.field.factors,b.m.field.factors)
  }finally{dispose(a.g);dispose(b.g)}
 }
})
test('unexpected errors and physical validation failures remain quarantined, not relabelled as missing weather',()=>{
 const {g,m}=forest()
 const warn=console.warn
 try{
  const weather=g.materialRegion.weatherAt
  let n=0,logged=0
  g.materialRegion.weatherAt=p=>{
   if(++n===1)throw new RangeError('Invalid regional material state: moisture inputs')
   if(n===2)throw new Error('Invalid regional material state: weather backing clock')
   return weather(p)
  }
  console.warn=()=>logged++
  const r=m.step(60)
  assert.equal(r.failures.length,2);assert.equal(logged,1)
  assert.equal(m.stats.transientWeatherGaps,undefined)
  assert.equal(m.checkpoint(60).schedule.failed.length,2)
  g.materialRegion.weatherAt=weather
  for(let t=2;t<=15;t++){g.climate.update(t,0,0,t);g.materialState.step();m.step(t*60)}
  assert.equal(m.checkpoint(900).schedule.failed.length,2)
 }finally{console.warn=warn;dispose(g)}
})
