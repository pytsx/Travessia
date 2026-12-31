import test from 'node:test'
import assert from 'node:assert/strict'
import {createEnvironmentalScheduler} from '@travessia/engine/environment-scheduler'
import {createWorld} from '@travessia/engine'
const make=(id,last=0)=>({id,last,amount:0})
const options=(overrides={})=>({seed:4172,budget:10,intervalTicks:6,residentLimit:100,
 readTick:v=>v.last,advance:(v,clock)=>{v.last=clock.toTick;v.amount+=clock.elapsedTicks},...overrides})
const chunk=(objects,k)=>objects.slice(k*10,k*10+10).map(value=>({id:value.id,value}))
test('100 of 1000 actual owners, exactly 10 unique residents per environmental tick and fair complete cycles',()=>{
 const values=Array.from({length:1000},(_,i)=>make('plant/'+i)),s=createEnvironmentalScheduler(options())
 for(let k=0;k<10;k++)s.replaceChunk('chunk/'+k,chunk(values,k))
 const rounds=[]
 for(let round=0;round<2;round++){
  const ids=[]
  for(let i=0;i<10;i++){
   const t=6*(round*10+i+1),r=s.step(t)
   assert.equal(r.visited,10);assert.equal(r.cycle,round+1);assert.equal(r.resident,100)
   assert.equal(s.step(t).visited,0);ids.push(...r.ids)
  }
  assert.equal(new Set(ids).size,100);assert.deepEqual(ids.slice().sort(),values.slice(0,100).map(v=>v.id).sort())
  rounds.push(ids)
 }
 assert.notDeepEqual(rounds[0],rounds[1]);assert(values.slice(100).every(v=>v.last===0&&v.amount===0))
 assert(s.maxDelayTicks===120)
})
test('30/60/120 and irregular render grouping preserve identical schedule and critical native fixed ticks',()=>{
 function run(frames){
  const values=Array.from({length:100},(_,i)=>make('item/'+i)),s=createEnvironmentalScheduler(options()),log=[]
  for(let k=9;k>=0;k--)s.replaceChunk('chunk/'+k,chunk(values,k))
  const critical=[]
  const w=createWorld([{step(_,world){critical.push(world.ticks)}},{step(_,world){if(world.ticks%6===0)log.push(s.step(world.ticks))}}])
  for(const dt of frames)w.step(dt)
  assert.equal(w.ticks,120);assert.equal(critical.length,120);return {log,values,critical,checkpoint:s.checkpoint()}
 }
 const a=run(Array(60).fill(1/30)),b=run(Array(120).fill(1/60)),c=run(Array(240).fill(1/120)),d=run(Array.from({length:40},()=>[1/120,3/120,1/60]).flat())
 assert.deepEqual(a,b);assert.deepEqual(a,c);assert.deepEqual(a,d)
})
test('checkpoint restores remaining cycle, seed and authoritative owner clocks without dependence on registration ordering',()=>{
 const values=Array.from({length:100},(_,i)=>make('id/'+i)),s=createEnvironmentalScheduler(options())
 for(let k=0;k<10;k++)s.replaceChunk('chunk/'+k,chunk(values,k))
 for(let t=6;t<=18;t+=6)s.step(t)
 const persisted=JSON.parse(JSON.stringify({checkpoint:s.checkpoint(),values})),r=createEnvironmentalScheduler(options({checkpoint:persisted.checkpoint}))
 for(let k=9;k>=0;k--)r.replaceChunk('chunk/'+k,chunk(persisted.values,k))
 for(let t=24;t<=144;t+=6)assert.deepEqual(r.step(t),s.step(t))
 assert.deepEqual(values,persisted.values);assert.deepEqual(s.checkpoint(),r.checkpoint())
 assert.throws(()=>createEnvironmentalScheduler(options({seed:111,checkpoint:persisted.checkpoint})),/checkpoint/)
})
test('churn cannot restart a cycle, evaluate removed owners or postpone continuous owners beyond the advertised bound',()=>{
 const values=Array.from({length:100},(_,i)=>make('id/'+i)),s=createEnvironmentalScheduler(options()),seen=new Map(),admissions=[]
 for(let k=0;k<10;k++)s.replaceChunk('chunk/'+k,chunk(values,k))
 for(let t=6;t<=600;t+=6){
  if(t%18===0)s.removeChunk('chunk/9')
  if(t%18===6)s.replaceChunk('chunk/9',chunk(values,9))
  const r=s.step(t);admissions.push(r)
  assert(r.ids.length<=10)
  if(t%18===0)assert(r.ids.every(id=>Number(id.slice(3))<90))
  for(const id of r.ids){
   assert(!seen.has(r.cycle+':'+id),'no duplicate in cycle')
   seen.set(r.cycle+':'+id,t)
  }
 }
 for(let i=0;i<90;i++){
  const times=[...seen].filter(([k])=>k.endsWith(':id/'+i)).map(([,t])=>t)
  assert(times.length>0&&times[0]<=s.maxDelayTicks&&600-times.at(-1)<=s.maxDelayTicks)
  for(let j=1;j<times.length;j++)assert(times[j]-times[j-1]<=s.maxDelayTicks)
 }
 assert.throws(()=>s.replaceChunk('bad',[{id:'id/0',value:make('id/0')}]),/identity/)
 assert.equal(s.resident,100)
})
test('unloaded time never runs; reentry receives bounded historical intervals, no catch-up spike on skipped clock',()=>{
 const v=make('moss/1'),log=[],s=createEnvironmentalScheduler(options({residentLimit:1,budget:1,catchUpTicks:24,
  advance:(v,c)=>{log.push(c);v.last=c.toTick;v.amount+=c.elapsedTicks}}))
 s.replaceChunk('origin',[{id:v.id,value:v}]);s.step(6);s.removeChunk('origin')
 const absent=s.step(600);assert.equal(absent.visited,0);assert.equal(v.last,6)
 s.replaceChunk('origin',[{id:v.id,value:v}]);const resume=s.step(606)
 assert.equal(resume.visited,1);assert.equal(v.last,30)
 assert.equal(log.at(-1).elapsedTicks,24);assert.equal(log.at(-1).remainingTicks,576)
 const jump=s.step(1200);assert.equal(jump.visited,1);assert.equal(v.last,54);assert(jump.skipped>0)
 assert.equal(s.step(1200).visited,0);assert.throws(()=>s.step(10),/clock reversed/)
 const c=s.checkpoint();assert.throws(()=>createEnvironmentalScheduler(options({residentLimit:1,budget:1,catchUpTicks:24,checkpoint:{...c,pending:['x','x']}})),/checkpoint/)
})
test('quota and duplicate admission fail transactionally, callbacks cannot reenter or alter roster',()=>{
 let s
 const a=make('a'),b=make('b')
 s=createEnvironmentalScheduler(options({residentLimit:2,budget:1,advance:(v,c)=>{
  assert.throws(()=>s.removeChunk('a'),/registration/)
  assert.throws(()=>s.step(c.toTick),/reentry/)
  v.last=c.toTick
 }}))
 s.replaceChunk('a',[{id:'a',value:a}])
 assert.throws(()=>s.replaceChunk('b',[{id:'b',value:b},{id:'c',value:make('c')}]),/quota/)
 assert.equal(s.resident,1);assert.equal(s.chunkCount,1)
 s.replaceChunk('b',[{id:'b',value:b}]);assert.equal(s.step(6).visited,1)
 assert.throws(()=>createEnvironmentalScheduler(options({maxDelayTicks:60})),/delay bound/)
})

test('readTick registration cannot reenter same chunk or leave orphan owners; throw preserves checkpoint exactly',()=>{
 let s,mode='normal'
 const a=make('a'),b=make('b'),outer=make('outer'),orphan=make('orphan')
 s=createEnvironmentalScheduler(options({residentLimit:3,budget:1,readTick:v=>{
  if(mode==='reenter'&&v===outer){
   assert.throws(()=>s.replaceChunk('A',[{id:'orphan',value:orphan}]),/reentry/)
   assert.throws(()=>s.removeChunk('A'),/reentry/)
   assert.throws(()=>s.step(12),/reentry/)
   assert.throws(()=>s.checkpoint(),/during callback/)
  }
  if(mode==='throw'&&v===b)throw Error('owner read failed')
  return v.last
 }}))
 s.replaceChunk('A',[{id:'a',value:a},{id:'b',value:b}]);s.step(6)
 const before=s.checkpoint(),resident=s.resident,chunks=s.chunkCount
 mode='throw'
 assert.throws(()=>s.replaceChunk('A',[{id:'outer',value:outer},{id:'b',value:b}]),/owner read failed/)
 assert.deepEqual(s.checkpoint(),before);assert.equal(s.resident,resident);assert.equal(s.chunkCount,chunks)
 mode='reenter';s.replaceChunk('A',[{id:'outer',value:outer}])
 assert.equal(s.resident,1);assert.equal(s.chunkCount,1)
 mode='normal';s.removeChunk('A')
 assert.equal(s.resident,0);assert.equal(s.chunkCount,0);assert.equal(s.step(12).visited,0);assert.equal(orphan.last,0)
})
test('a failed callback is isolated, no starvation or automatic duplicate; quarantine survives checkpoint',()=>{
 let fail=true,failedId
 const values=Array.from({length:3},(_,i)=>make('owner/'+i))
 const o=options({residentLimit:3,budget:2,advance:(v,c)=>{
  if(fail){fail=false;failedId=v.id;throw Error('owner rejected before effect')}
  v.last=c.toTick;v.amount+=c.elapsedTicks
 }})
 const s=createEnvironmentalScheduler(o)
 s.replaceChunk('a',values.map(value=>({id:value.id,value})))
 const first=s.step(6)
 assert.equal(first.visited,2);assert.equal(first.advanced,1)
 assert.deepEqual(first.failures,[{id:failedId,chunk:'a',reason:'owner rejected before effect'}])
 assert.equal(s.pending,1);assert.deepEqual(s.checkpoint().failed,[failedId])
 assert.equal(s.step(6).visited,0)
 assert.equal(s.step(12).visited,1);assert.equal(s.cycle,1)
 assert(values.filter(v=>v.id!==failedId).every(v=>v.last>0))
 assert.equal(values.find(v=>v.id===failedId).last,0)
 const checkpoint=JSON.parse(JSON.stringify(s.checkpoint())),saved=structuredClone(values),r=createEnvironmentalScheduler({...o,checkpoint})
 r.replaceChunk('a',saved.map(value=>({id:value.id,value})))
 const next=s.step(18);assert.deepEqual(r.step(18),next)
 assert.equal(next.cycle,2);assert.equal(next.visited,2);assert(!next.ids.includes(failedId))
 assert.equal(values.find(v=>v.id===failedId).last,0);assert.deepEqual(saved,values)
 assert.throws(()=>r.resume('not-failed'),/resume/)
 r.resume(failedId);s.resume(failedId)
 assert.deepEqual(s.step(24),r.step(24))
 assert.deepEqual(saved,values);assert(values.every(v=>v.last===v.amount))
})
test('nine failing owners cannot delay a valid resident beyond its admission guarantee',()=>{
 const values=Array.from({length:10},(_,i)=>make('id/'+i))
 const s=createEnvironmentalScheduler(options({residentLimit:10,budget:5,maxDelayTicks:24,advance:(v,c)=>{
  if(v.id!=='id/9')throw Error('consumer failed')
  v.last=c.toTick;v.amount+=c.elapsedTicks
 }}))
 s.replaceChunk('a',values.map(value=>({id:value.id,value})))
 const a=s.step(6),b=s.step(12)
 assert.equal(a.visited+b.visited,10);assert.equal(a.failures.length+b.failures.length,9)
 assert(values[9].last>0&&values[9].last<=12)
 for(let t=18;t<=60;t+=6){const r=s.step(t);assert.deepEqual(r.ids,['id/9']);assert.equal(r.failures.length,0)}
 assert.equal(values[9].last,60);assert.equal(values[9].amount,60)
 assert(values.slice(0,9).every(v=>v.last===0&&v.amount===0))
})
