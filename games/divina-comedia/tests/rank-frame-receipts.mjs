import assert from 'node:assert/strict'

// The renderer's marker is emitted only after its synchronous PNG capture.
// Do not make subsequent trusted input depend on transporting/writing that
// large PNG over the debugging connection. Require both receipts before PASS.
export function createRankFrameReceipts(id,names,{timeoutMs=30000}={}){
 const prefix='rank-preview-stage:'+id+':',seen=[],written=new Set(),waiters=new Map(),timings=[]
 const started=performance.now()
 const mark=(event,name)=>timings.push({event,name,ms:performance.now()-started})
 let failure
 function observe(message){
  if(!message.startsWith(prefix))return false
  const [name]=message.slice(prefix.length).split(':')
  mark('marker-delivery',name)
  if(name==='done')return true
  if(names[seen.length]!==name){
   failure??=Error('unexpected rank preview stage '+name+'; expected '+names[seen.length])
   for(const waiter of waiters.values())waiter.reject(failure)
   waiters.clear();return true
  }
  seen.push(name);waiters.get(name)?.resolve();waiters.delete(name);return true
 }
 function waitForStage(name){
  mark('wait-start',name)
  if(failure)return Promise.reject(failure)
  if(seen.includes(name))return Promise.resolve()
  assert.ok(names.includes(name)&&!waiters.has(name),'valid unique rank stage waiter')
  return new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>{
    mark('timeout-dispatch',name)
    failure??=Error('rank preview stalled before '+name)
    for(const waiter of waiters.values())waiter.reject(failure)
    waiters.clear()
   },timeoutMs)
   waiters.set(name,{resolve(){clearTimeout(timeout);resolve()},reject(e){clearTimeout(timeout);reject(e)}})
  })
 }
 function recordWrite(name){assert.ok(names.includes(name)&&!written.has(name),'valid unique rank PNG receipt');written.add(name);mark('png-write',name)}
 function assertWritten(expected){
  if(failure)throw failure
  assert.deepEqual(seen,expected,'exact rendered rank stages')
  assert.deepEqual([...written].sort(),[...expected].sort(),'actual PNG writes for every rendered rank stage')
 }
 function diagnostics(){return {id,timeoutMs,seen:[...seen],written:[...written],timings:timings.map(t=>({...t})),failure:failure?.message??null}}
 return {observe,waitForStage,recordWrite,assertWritten,diagnostics}
}
