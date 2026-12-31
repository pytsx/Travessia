// Build-time embedded offline worker. The main thread owns all Three textures
// and leases. One active request per factory; no worker queue or network.
// A caller may explicitly scope sequential requests to one worker, retaining
// it only inside that material batch, never across scene lifetimes.
export function createBrowserPbrWorkerFactory(source,env=globalThis){
  if(typeof source!=='string'||!source.length||typeof env.Worker!=='function'||typeof env.Blob!=='function'||typeof env.URL?.createObjectURL!=='function'||typeof env.URL?.revokeObjectURL!=='function')return null
  let active=null,batch=null,failed=false,nextId=0
  const metrics={started:0,completed:0,cancelled:0,failures:0,busy:0,workerPaintMs:0,workerWallMs:0,transferredBytes:0,workersCreated:0,workersReused:0,workersTerminated:0}
  const clock=()=>env.performance?.now?.()??Date.now()
  function retire(worker,owner){
    if(!worker)return
    if(owner?.worker===worker)owner.worker=null
    worker.terminate();metrics.workersTerminated++
  }
  const getStats=()=>Object.freeze({...metrics,pending:active?1:0,failed})
  function request({recipe,n,packed,onResult,onError},owner=null){
    if(owner?.closed)return null
    if(active||failed||(batch&&batch!==owner)){if(active||(batch&&batch!==owner))metrics.busy++;return null}
    const id=++nextId,length=4*n*n,started=clock();metrics.started++
    let worker=owner?.worker??null,url=null,timer=null,closed=false
    function close(retain=false){
      if(closed)return;closed=true;active=null
      if(timer!==null)env.clearTimeout(timer)
      if(worker){
        worker.removeEventListener('message',message);worker.removeEventListener('error',error);worker.removeEventListener('messageerror',error)
        if(!retain||!owner||owner.closed)retire(worker,owner)
        worker=null
      }
      if(url!==null){env.URL.revokeObjectURL(url);url=null}
    }
    function fail(reason){if(closed)return;failed=true;metrics.failures++;close();onError(reason)}
    function error(){fail('worker-error')}
    function message(event){
      if(closed)return
      const result=event.data
      if(result?.version!==1||result.id!==id||!Number.isFinite(result.paintMs)||result.paintMs<0||!Array.isArray(result.maps)||result.maps.length!==3||result.maps.some(m=>!(m instanceof Uint8Array)||m.byteLength!==length||m.byteOffset!==0||m.buffer.byteLength!==length)||new Set(result.maps.map(m=>m.buffer)).size!==3){fail('worker-response');return}
      metrics.completed++;metrics.workerPaintMs+=result.paintMs;metrics.workerWallMs+=clock()-started;metrics.transferredBytes+=length*3
      close(true);onResult(result.maps)
    }
    function cancel(notify=false){if(closed)return;metrics.cancelled++;close();if(notify)onError('worker-batch-closed')}
    active={owner,cancel}
    try{
      if(worker)metrics.workersReused++
      else{
        url=env.URL.createObjectURL(new env.Blob([source],{type:'text/javascript'}));worker=new env.Worker(url);metrics.workersCreated++
        if(owner)owner.worker=worker
        env.URL.revokeObjectURL(url);url=null
      }
      worker.addEventListener('message',message);worker.addEventListener('error',error);worker.addEventListener('messageerror',error)
      timer=env.setTimeout(()=>fail('worker-timeout'),20000)
      worker.postMessage({version:1,id,recipe,n,packed})
    }catch(e){fail('worker-start')}
    return {cancel(){cancel()}}
  }
  const factory=options=>request(options)
  Object.defineProperty(factory,'stats',{get:getStats})
  // Scope only an explicitly owned finite batch. Other calls cannot use the
  // retained worker or launch a second worker while this batch owns it.
  Object.defineProperty(factory,'beginBatch',{value:()=>{
    if(active||batch||failed)return null
    const owner={worker:null,closed:false};batch=owner
    const scoped=options=>request(options,owner)
    Object.defineProperty(scoped,'stats',{get:getStats})
    Object.defineProperty(scoped,'close',{value:()=>{
      if(owner.closed)return
      owner.closed=true
      try{
        if(active?.owner===owner)active.cancel(true)
        else retire(owner.worker,owner)
      }finally{if(batch===owner)batch=null}
    }})
    return scoped
  }})
  return factory
}
