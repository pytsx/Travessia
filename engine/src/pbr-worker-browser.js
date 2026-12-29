// Build-time embedded offline worker. The main thread owns all Three textures
// and leases. One active request per factory; no worker queue or network.
export function createBrowserPbrWorkerFactory(source,env=globalThis){
  if(typeof source!=='string'||!source.length||typeof env.Worker!=='function'||typeof env.Blob!=='function'||typeof env.URL?.createObjectURL!=='function'||typeof env.URL?.revokeObjectURL!=='function')return null
  let active=null,failed=false,nextId=0
  const metrics={started:0,completed:0,cancelled:0,failures:0,busy:0,workerPaintMs:0,workerWallMs:0,transferredBytes:0}
  const clock=()=>env.performance?.now?.()??Date.now()
  const factory=({recipe,n,packed,onResult,onError})=>{
    if(active||failed){if(active)metrics.busy++;return null}
    const id=++nextId,length=4*n*n,started=clock();metrics.started++
    let worker=null,url=null,timer=null,closed=false
    function close(){
      if(closed)return;closed=true;active=null
      if(timer!==null)env.clearTimeout(timer)
      if(worker){worker.removeEventListener('message',message);worker.removeEventListener('error',error);worker.removeEventListener('messageerror',error);worker.terminate()}
      if(url!==null){env.URL.revokeObjectURL(url);url=null}
    }
    function fail(reason){if(closed)return;failed=true;metrics.failures++;close();onError(reason)}
    function error(){fail('worker-error')}
    function message(event){
      if(closed)return
      const result=event.data
      if(result?.version!==1||result.id!==id||!Number.isFinite(result.paintMs)||result.paintMs<0||!Array.isArray(result.maps)||result.maps.length!==3||result.maps.some(m=>!(m instanceof Uint8Array)||m.byteLength!==length||m.byteOffset!==0||m.buffer.byteLength!==length)||new Set(result.maps.map(m=>m.buffer)).size!==3){fail('worker-response');return}
      metrics.completed++;metrics.workerPaintMs+=result.paintMs;metrics.workerWallMs+=clock()-started;metrics.transferredBytes+=length*3;close();onResult(result.maps)
    }
    active={close}
    try{
      url=env.URL.createObjectURL(new env.Blob([source],{type:'text/javascript'}));worker=new env.Worker(url)
      env.URL.revokeObjectURL(url);url=null
      worker.addEventListener('message',message);worker.addEventListener('error',error);worker.addEventListener('messageerror',error)
      timer=env.setTimeout(()=>fail('worker-timeout'),20000)
      worker.postMessage({version:1,id,recipe,n,packed})
    }catch(e){fail('worker-start')}
    return {cancel(){if(!closed){metrics.cancelled++;close()}}}
  }
  Object.defineProperty(factory,'stats',{get:()=>Object.freeze({...metrics,pending:active?1:0,failed})})
  return factory
}
