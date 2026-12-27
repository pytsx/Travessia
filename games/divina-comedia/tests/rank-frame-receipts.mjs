import assert from 'node:assert/strict'

// The renderer's marker is emitted only after its synchronous PNG capture.
// Do not make subsequent trusted input depend on transporting/writing that
// large PNG over the debugging connection. Require both receipts before PASS.
export function createRankFrameReceipts(id,names,{timeoutMs=30000}={}){
 const prefix='rank-preview-stage:'+id+':',seen=[],written=new Set(),waiters=new Map()
 let failure
 function observe(message){
  if(!message.startsWith(prefix))return false
  const [name]=message.slice(prefix.length).split(':')
  if(name==='done')return true
  if(names[seen.length]!==name){
   failure=Error('unexpected rank preview stage '+name+'; expected '+names[seen.length])
   for(const waiter of waiters.values())waiter.reject(failure)
   waiters.clear();return true
  }
  seen.push(name);waiters.get(name)?.resolve();waiters.delete(name);return true
 }
 function waitForStage(name){
  if(failure)return Promise.reject(failure)
  if(seen.includes(name))return Promise.resolve()
  assert.ok(names.includes(name)&&!waiters.has(name),'valid unique rank stage waiter')
  return new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>{waiters.delete(name);reject(Error('rank preview stalled before '+name))},timeoutMs)
   waiters.set(name,{resolve(){clearTimeout(timeout);resolve()},reject(e){clearTimeout(timeout);reject(e)}})
  })
 }
 function recordWrite(name){assert.ok(names.includes(name)&&!written.has(name),'valid unique rank PNG receipt');written.add(name)}
 function assertWritten(expected){
  if(failure)throw failure
  assert.deepEqual(seen,expected,'exact rendered rank stages')
  assert.deepEqual([...written].sort(),[...expected].sort(),'actual PNG writes for every rendered rank stage')
 }
 return {observe,waitForStage,recordWrite,assertWritten}
}
