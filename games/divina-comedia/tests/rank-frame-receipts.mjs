import assert from 'node:assert/strict'

// 30s remains the existing deadline for the submitted native rank frame.
// Windows #485 and #488 had valid frame submission after 24.9/26.4s, then
// synchronous framebuffer readback/PNG work for 13.6/10.8s. Bound that
// distinct work at 20s, and PNG transport/write at 5s (both required).
// A submitted marker never releases input. PNG transport is still required before PASS.
export function createRankFrameReceipts(id,names,{timeoutMs=30000,encodeTimeoutMs=20000,writeTimeoutMs=5000,
 clock={now:()=>performance.now(),setTimeout,clearTimeout}}={}){
 const prefix='rank-preview-stage:'+id+':',renderPrefix='rank-preview-rendered:'+id+':'
 const rendered=[],seen=[],written=new Set(),renderReceipts=new Map(),waited=new Set(),waiters=new Map(),writeWaiters=new Set(),deadlines=new Map(),timings=[]
 const started=clock.now()
 const mark=(event,name)=>timings.push({event,name,ms:clock.now()-started})
 let failure
 function fail(error){
  failure??=error
  for(const waiter of waiters.values())waiter.reject(failure)
  waiters.clear()
  for(const waiter of writeWaiters)waiter.reject(failure)
  writeWaiters.clear()
  for(const deadline of deadlines.values())clock.clearTimeout(deadline.timer)
 }
 function deadlineKey(name,kind){return kind+':'+name}
 function checkDeadline(name,kind){
  const deadline=deadlines.get(deadlineKey(name,kind))
  if(deadline&&!deadline.finished&&clock.now()>deadline.at)fail(Error('rank preview stalled before '+name+' '+kind))
 }
 function completeDeadline(name,kind){
  const deadline=deadlines.get(deadlineKey(name,kind))
  if(deadline){checkDeadline(name,kind);deadline.finished=true;clock.clearTimeout(deadline.timer)}
 }
 function startDeadline(name,kind,ms){
  if(failure)return
  const key=deadlineKey(name,kind)
  assert(!deadlines.has(key),'unique rank phase deadline')
  const at=clock.now()+ms
  const timer=clock.setTimeout(()=>{mark('timeout-'+kind,name);fail(Error('rank preview stalled before '+name+' '+kind))},ms)
  deadlines.set(key,{at,timer,finished:false})
 }
 const numeric=s=>typeof s==='string'&&s.trim()!==''&&Number.isFinite(Number(s))&&Number(s)>=0
 const validElapsed=s=>s==='resumed'||numeric(s)
 function resolveWrites(){
  if(failure)return
  for(const waiter of writeWaiters)if(waiter.expected.every(n=>written.has(n))){writeWaiters.delete(waiter);waiter.resolve()}
 }
 function observe(message){
  if(message.startsWith(renderPrefix)){
   const [name,elapsed,rawStart,...rest]=message.slice(renderPrefix.length).split(':')
   mark('render-delivery',name)
   if(names[rendered.length]!==name||rendered.length!==seen.length||!validElapsed(elapsed)||!numeric(rawStart)||rest.length){
    fail(Error('unexpected or invalid rank rendered stage '+name+'; expected '+names[rendered.length]));return true
   }
   completeDeadline(name,'render');rendered.push(name);renderReceipts.set(name,{elapsed,start:Number(rawStart)})
   startDeadline(name,'encode',encodeTimeoutMs)
   return true
  }
  if(!message.startsWith(prefix))return false
  const [name,elapsed,rawStart,rawDone,rawMarker,...rest]=message.slice(prefix.length).split(':')
  mark('marker-delivery',name)
  if(name==='done')return true
  const render=renderReceipts.get(name)
  const start=Number(rawStart),done=Number(rawDone),marker=Number(rawMarker)
  if(names[seen.length]!==name||!render||render.elapsed!==elapsed||
   ![rawStart,rawDone,rawMarker].every(numeric)||rest.length||start!==render.start||done<start||marker<done){
   fail(Error('unexpected or invalid rank preview stage '+name+'; expected '+names[seen.length]));return true
  }
  // Browser time catches a slow encode even if delivery of the two console
  // events was compressed or reordered in the debugging connection.
  if(done-start>encodeTimeoutMs)fail(Error('rank preview stalled before '+name+' encode'))
  completeDeadline(name,'encode');seen.push(name)
  if(!written.has(name))startDeadline(name,'PNG',writeTimeoutMs)
  if(!failure){waiters.get(name)?.resolve();waiters.delete(name)}
  finishDeadlineIfWritten(name)
  return true
 }
 function finishDeadlineIfWritten(name){if(seen.includes(name)&&written.has(name))completeDeadline(name,'PNG')}
 function waitForStage(name){
  mark('wait-start',name)
  if(failure)return Promise.reject(failure)
  assert.ok(names.includes(name)&&!waited.has(name),'valid unique rank stage waiter');waited.add(name)
  if(!renderReceipts.has(name))startDeadline(name,'render',timeoutMs)
  if(seen.includes(name))return Promise.resolve()
  return new Promise((resolve,reject)=>{waiters.set(name,{resolve,reject})})
 }
 function recordWrite(name){
  assert.ok(names.includes(name)&&!written.has(name),'valid unique rank PNG receipt')
  checkDeadline(name,'PNG');written.add(name);mark('png-write',name);finishDeadlineIfWritten(name);resolveWrites()
 }
 function waitForWrites(expected){
  if(failure)return Promise.reject(failure)
  assert(expected.every(n=>seen.includes(n)),'only captured rank stages may await PNG writes')
  if(expected.every(n=>written.has(n)))return Promise.resolve()
  return new Promise((resolve,reject)=>writeWaiters.add({expected:[...expected],resolve,reject}))
 }
 function assertWritten(expected){
  if(failure)throw failure
  assert.deepEqual(rendered,expected,'exact submitted native rank stages')
  assert.deepEqual(seen,expected,'exact captured rank stages')
  assert.deepEqual([...written].sort(),[...expected].sort(),'actual PNG writes for every rendered rank stage')
 }
 function diagnostics(){return {id,timeoutMs,encodeTimeoutMs,writeTimeoutMs,rendered:[...rendered],seen:[...seen],written:[...written],timings:timings.map(t=>({...t})),failure:failure?.message??null}}
 return {observe,waitForStage,waitForWrites,recordWrite,assertWritten,diagnostics}
}
