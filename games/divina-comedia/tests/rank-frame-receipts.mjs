import assert from 'node:assert/strict'

// The renderer's marker is emitted only after its synchronous PNG capture.
// Do not make subsequent trusted input depend on transporting/writing that
// large PNG over the debugging connection. Require both receipts before PASS.
export function createRankFrameReceipts(id,names,{timeoutMs=30000}={}){
 const prefix='rank-preview-stage:'+id+':',seen=[],written=new Set(),waiters=new Map(),deadlines=new Map(),timings=[]
 const started=performance.now()
 const mark=(event,name)=>timings.push({event,name,ms:performance.now()-started})
 let failure
 function fail(error){
  failure??=error
  for(const waiter of waiters.values())waiter.reject(failure)
  waiters.clear()
  for(const deadline of deadlines.values())clearTimeout(deadline.timer)
 }
 function timely(name,kind){
  const deadline=deadlines.get(name)
  if(deadline&&performance.now()>deadline.at)fail(Error('rank preview stalled before '+name+' '+kind))
 }
 function finishDeadline(name){
  if(seen.includes(name)&&written.has(name))clearTimeout(deadlines.get(name)?.timer)
 }
 function observe(message){
  if(!message.startsWith(prefix))return false
  const [name]=message.slice(prefix.length).split(':')
  mark('marker-delivery',name)
  if(name==='done')return true
  if(names[seen.length]!==name){
   fail(Error('unexpected rank preview stage '+name+'; expected '+names[seen.length]));return true
  }
  timely(name,'marker');seen.push(name);waiters.get(name)?.resolve();waiters.delete(name);finishDeadline(name);return true
 }
 function waitForStage(name){
  mark('wait-start',name)
  if(failure)return Promise.reject(failure)
  assert.ok(names.includes(name)&&!waiters.has(name)&&!deadlines.has(name),'valid unique rank stage waiter')
  // Same original per-stage wait-start and 30s deadline. The small marker
  // may release trusted input immediately, but PNG delivery is not granted
  // another deadline and cannot pass if late/missing.
  const at=performance.now()+timeoutMs
  const timer=setTimeout(()=>{
   mark('timeout-dispatch',name)
   fail(Error('rank preview stalled before '+name+(seen.includes(name)?' PNG':'')))
  },timeoutMs)
  deadlines.set(name,{at,timer});finishDeadline(name)
  if(seen.includes(name))return Promise.resolve()
  return new Promise((resolve,reject)=>{waiters.set(name,{resolve,reject})})
 }
 function recordWrite(name){assert.ok(names.includes(name)&&!written.has(name),'valid unique rank PNG receipt');timely(name,'PNG');written.add(name);mark('png-write',name);finishDeadline(name)}
 function assertWritten(expected){
  if(failure)throw failure
  assert.deepEqual(seen,expected,'exact rendered rank stages')
  assert.deepEqual([...written].sort(),[...expected].sort(),'actual PNG writes for every rendered rank stage')
 }
 function diagnostics(){return {id,timeoutMs,seen:[...seen],written:[...written],timings:timings.map(t=>({...t})),failure:failure?.message??null}}
 return {observe,waitForStage,recordWrite,assertWritten,diagnostics}
}
