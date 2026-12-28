// Offline standalone embedded IIFE; no external loading or sync fallback.
export function createBrowserVoxelFarFactory(source,env=globalThis){
 if(typeof source!=='string'||!source.length||typeof env.Worker!=='function'||typeof env.Blob!=='function'||typeof env.URL?.createObjectURL!=='function'||typeof env.URL?.revokeObjectURL!=='function')return null
 return ({onMessage,onError})=>{let worker=null,closed=false,pending=null,timer=null,url=null
  function clear(){if(timer!==null){env.clearTimeout(timer);timer=null}pending=null}
  function dispose(){if(closed)return;closed=true;clear();if(worker){worker.removeEventListener('message',message);worker.removeEventListener('error',error);worker.removeEventListener('messageerror',error);worker.terminate()}}
  function fail(reason){if(closed)return;dispose();onError(reason)}
  function error(){fail('worker-error')}
  function message(event){if(closed)return;const r=event.data;if(pending===null||r?.version!==1||r.id!==pending){fail('worker-response');return}clear();onMessage(r)}
  try{url=env.URL.createObjectURL(new env.Blob([source],{type:'text/javascript'}));worker=new env.Worker(url)}catch(e){if(url!==null)env.URL.revokeObjectURL(url);throw e}
  env.URL.revokeObjectURL(url);worker.addEventListener('message',message);worker.addEventListener('error',error);worker.addEventListener('messageerror',error)
  return {send(message){if(closed||pending!==null)throw Error('Far worker unavailable');pending=message.ticket.id;timer=env.setTimeout(()=>fail('worker-timeout'),10000);try{worker.postMessage(message)}catch(e){fail('worker-send')}},dispose}
 }
}
